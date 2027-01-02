import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {birthdayTime} from '../src/birthday-time.js';
import {birthdayAdminSummary,birthdayWhatsApp,closeManualCard,manualCardWhatsApp,publishManualCard,saveBirthdaySettings,todayBirthdays,todayCardFeed} from '../worker-fc-integration/birthdays.js';
import {createFcRegistrationHandler} from '../worker-fc-integration/registration.js';
import {createFirestoreStore,encodeFields} from '../worker-training/firestore.js';
import {REGISTRATION_PROJECT} from '../worker-training/google-auth.js';
import {REGISTRATION_CYCLE} from '../src/registration-domain.js';

const birthdayStart=Date.parse('2026-12-14T03:01:00Z');
const row=(uid,fullName,birthDate='1991-12-14',email=uid+'@example.org')=>({
 id:uid+'_'+REGISTRATION_CYCLE,uid,email,cycle:REGISTRATION_CYCLE,answers:{fullName,birthDate,phone:'(31) 99999-0000'}
});
const profile=uid=>({uid,email:uid+'@example.org',access:true,active:true});
test('Home mantém o mesmo pedido da FC ao redesenhar e cancela na saída ou troca de conta',async()=>{
 const code=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 const start=code.indexOf('let homeBirthdayBanner;');
 const lifecycle=code.slice(start,code.indexOf('async function render() {',start))
  .replace("import('./birthday-banner.js')",'Promise.resolve(banner)');
 const beforeRender=code.slice(code.indexOf('async function render() {',start),code.indexOf('globalThis.communicationHomeBannerCleanup?.();',start));
 const user={uid:'a',emailVerified:true};
 const session={status:'signed-in',profile:profile('a'),user};
 let route='home',mounts=0,cancels=0,active;
 const host=vm.runInNewContext(lifecycle+beforeRender+'}\n({render,showHomeBirthdays})',{
  deployment:{target:'FA'},fcProfessionalRegistrationEnabled:true,currentRoute:()=>route,session,
  banner:{mountBirthdayBanner({isCurrent}){mounts++;active=isCurrent;return ()=>{cancels++;};}}
 });
 let first=true;
 await host.showHomeBirthdays(()=>first);
 first=false;await host.render();await host.showHomeBirthdays(()=>true);
 assert.deepEqual([mounts,cancels,active()],[1,0,true]);
 const old=active;session.user={uid:'b',emailVerified:true};session.profile=profile('b');
 await host.render();await host.showHomeBirthdays(()=>true);
 assert.deepEqual([mounts,cancels,old(),active()],[2,1,false,true]);
 route='people';await host.render();assert.equal(active(),false);assert.equal(cancels,2);
});
test('FC recupera falha temporária de identidade antes de ler para os três grupos',async t=>{
 t.mock.method(Date,'now',()=>birthdayStart);
 for(const group of ['team','resident','substitute']){
  let attempts=0,reads=0;
  const actor={...profile(group),institutionalGroup:group};
  const store={get:async()=>{reads++;return actor;},transaction:cb=>cb({get:async()=>{
   reads++;return {day:birthdayTime(birthdayStart).day,names:['Nome de teste'],recipients:[]};
  }})};
  const handler=createFcRegistrationHandler({verify:async()=>{
   if(!attempts++)throw Object.assign(Error(),{code:'TRAINING_SESSION_UNAVAILABLE',status:503});
   return {...actor,emailVerified:true,provider:'google.com'};
  },build:()=>({store})});
  const path='/v1/professional-registration';
  const response=await handler(new Request('https://example.org'+path,{method:'POST',
   headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
   body:JSON.stringify({action:'BIRTHDAYS_TODAY',input:{}})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
  assert.deepEqual([response.status,attempts,reads],[200,2,2]);
  assert.deepEqual((await response.json()).birthdayCard.names,['Nome de teste']);
 }
});
test('FC só repete a autenticação transitória e nunca repete leitura, recusa ou gravação',async()=>{
 for(const [code,status,attempts] of [['TRAINING_SERVICE_AUTH_UNAVAILABLE',503,2],['TRAINING_STORE_UNAVAILABLE',503,1],['REGISTRATION_FORBIDDEN',403,1]]){
  let calls=0;
  const handler=createFcRegistrationHandler({verify:async()=>({...profile('a'),emailVerified:true,provider:'google.com'}),
   build:()=>({store:{get:async()=>{calls++;throw Object.assign(Error(),{code,status});}}})});
  const path='/v1/professional-registration';
  const call=action=>handler(new Request('https://example.org'+path,{method:'POST',
   headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
   body:JSON.stringify({action,input:{}})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
  assert.equal((await call('BIRTHDAYS_TODAY')).status,status);
  assert.equal(calls,attempts);calls=0;
  assert.equal((await call('MANUAL_CARD_PUBLISH')).status,status);
  assert.equal(calls,1);
 }
});
test('Brasília, início às 00:01, disponibilidade até 23:59 e ano bissexto',()=>{
 assert.equal(birthdayTime(birthdayStart-1).open,false);
 assert.equal(birthdayTime(birthdayStart).open,true);
 assert.equal(birthdayTime(birthdayStart).day,'2026-12-14');
 const finalMinute=birthdayStart+23*3600_000+58*60_000;
 assert.equal(birthdayTime(finalMinute).day,'2026-12-14');
 assert.equal(birthdayTime(finalMinute).open,true);
 assert.equal(birthdayTime(finalMinute+59_999).open,true);
 assert.equal(birthdayTime(finalMinute+60_000).open,false);
 assert.equal(birthdayTime(Date.parse('2028-02-29T03:01:00Z')).day,'2028-02-29');
});
test('uma lista diária, sem duplicar pessoas ou divulgar outros campos',async()=>{
 let cache,lists=0,writes=0;
 const store={transaction:async cb=>cb({
  get:async()=>cache,set:(_,id,value)=>{assert.equal(id,'current');writes++;cache=value;},
  birthdayCandidates:async()=>{lists++;return [
   row('a','Zélia Alves'),row('a','Zélia Alves'),row('b','Ana Martins'),
   row('c','Outro Dia','1991-12-13'),row('d','Inativo'),row('e','Sem acesso'),
   row('f','Divergente'),row('g','Teste',undefined,'wx2901@gmail.com'),row('h','Inválido','123')
  ];},
  getMany:async(_,ids)=>ids.map(uid=>({...profile(uid),active:uid!=='d',access:uid!=='e',...(uid==='f'?{email:'other@example.org'}:{})}))
 })};
 assert.deepEqual((await todayBirthdays(store,birthdayStart-1)).names,[]);
 assert.equal(lists,0);
 const expectedNames=['Ana Martins','Zélia Alves'];
 for(const value of await Promise.all([todayBirthdays(store,birthdayStart),todayBirthdays(store,birthdayStart)])){
  assert.deepEqual(value.names,expectedNames);
  assert.deepEqual(value.recipients.map(person=>person.name),expectedNames);
  assert.ok(value.recipients.every(person=>/^[\w-]{16,64}$/.test(person.token)));
  assert.ok(value.recipients.every(person=>!Object.hasOwn(person,'uid')));
 }
 assert.deepEqual((await todayBirthdays(store,birthdayStart+1_000)).names,expectedNames);
 assert.deepEqual([lists,writes],[1,1]);
 assert.deepEqual((await todayBirthdays(store,birthdayStart+86400_000)).names,[]);
 assert.deepEqual([lists,writes],[2,2]);
});
test('FC limita o aviso ao próprio dia e exige um perfil ativo com Google verificado',async t=>{
 t.mock.method(Date,'now',()=>birthdayStart);
 let identity={...profile('a'),provider:'google.com',emailVerified:true};
 const notice={day:birthdayTime(birthdayStart).day,names:[],recipients:[]};
 const store={get:async()=>profile('a'),transaction:cb=>cb({get:async()=>notice}),readOnly:cb=>cb({get:async()=>notice})};
 const handler=createFcRegistrationHandler({verify:async()=>identity,build:()=>({store})});
 const path='/v1/professional-registration';
 const call=input=>handler(new Request('https://example.org'+path,{method:'POST',
  headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
  body:JSON.stringify({action:'BIRTHDAYS_TODAY',input})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
 assert.equal((await call({day:'2027-01-01'})).status,400);
 assert.equal((await call({})).status,200);
 assert.equal((await handler(new Request('https://example.org'+path,{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'BIRTHDAY_WHATSAPP',input:{token:'bad'}})}),{FC_BIRTHDAYS_ENABLED:'true'},path)).status,403);
 const token='birthday-token-4321';
 const records={
  'fcBirthdayNotices/current':{day:'2026-12-14',recipients:[{uid:'a',name:'Ana Teste',token}]},
  ['professionalRegistrations/a_'+REGISTRATION_CYCLE]:row('a','Ana Teste'),
  'users/a':profile('a')
 };
 store.readOnly=callback=>callback({get:async(collection,id)=>records[collection+'/'+id]||null});
 const direct=await handler(new Request('https://example.org'+path,{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'BIRTHDAY_WHATSAPP',input:{token}})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
 assert.equal(direct.status,200);
 assert.deepEqual(await direct.json(),{day:'2026-12-14',name:'Ana Teste',phone:'5531999990000'});
 identity.emailVerified=false;assert.equal((await call({})).status,401);
 identity.emailVerified=true;store.get=async()=>({...profile('a'),active:false});assert.equal((await call({})).status,403);
});
test('telefone só é consultado após clique e apenas para um aniversariante vigente',async()=>{
 const token='birthday-token-1234',notice={day:'2026-12-14',recipients:[{uid:'a',name:'Maria Teste',token}]};
 const records={
  'fcBirthdayNotices/current':notice,
  ['professionalRegistrations/a_'+REGISTRATION_CYCLE]:row('a','Maria Teste'),
  'users/a':profile('a')
 };
 const reads=[];
 const store={readOnly:callback=>callback({get:async(collection,id)=>{reads.push(collection+'/'+id);return records[collection+'/'+id]||null;}})};
 assert.deepEqual(await birthdayWhatsApp(store,token,birthdayStart),{day:'2026-12-14',name:'Maria Teste',phone:'5531999990000'});
 assert.equal(reads.length,3);
 await assert.rejects(()=>birthdayWhatsApp(store,'other-token-12345',birthdayStart),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE'});
 await assert.rejects(()=>birthdayWhatsApp(store,token,birthdayStart-1),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE'});
 assert.equal(reads.length,4);
});
test('Firestore projeta apenas quatro campos e não altera cadastros nem pontuação',async()=>{
 const root='projects/'+REGISTRATION_PROJECT+'/databases/(default)/documents/';
 let write;
 const document=(path,data)=>({name:root+path,fields:encodeFields(data)});
 const store=createFirestoreStore({projectId:REGISTRATION_PROJECT,getAccessToken:async()=>'fixture',fetchImpl:async(url,options)=>{
  const body=options.body&&JSON.parse(options.body);
  if(url.endsWith(':beginTransaction'))return Response.json({transaction:'fixture'});
  if(url.includes('/fcBirthdayNotices/current?'))return new Response('',{status:404});
  if(url.endsWith(':runQuery')){
   assert.deepEqual(body.structuredQuery.select.fields.map(f=>f.fieldPath),['uid','email','answers.birthDate','answers.fullName']);
   const {id,...data}=row('a','Maria Teste');
   return Response.json([{document:document('professionalRegistrations/'+id,data)}]);
  }
  if(url.endsWith(':batchGet'))return Response.json([{found:document('users/a',profile('a'))}]);
  if(url.endsWith(':commit')){write=body.writes;return Response.json({});}
  throw Error('Unexpected request');
 }});
 const result=await todayBirthdays(store,birthdayStart);
 assert.deepEqual(result.names,['Maria Teste']);
 assert.deepEqual(result.recipients.map(person=>person.name),['Maria Teste']);
 assert.ok(!JSON.stringify(result).includes('31999990000'));
 assert.deepEqual(write.map(w=>w.update.name),[root+'fcBirthdayNotices/current']);
 assert.ok(!JSON.stringify(write).includes('31999990000'));
});

function communityCardStore(){
 const data=new Map();let candidateReads=0,writes=0;
 const key=(collection,id)=>collection+'/'+id,clone=value=>value===undefined?null:structuredClone(value);
 const store={
  seed(collection,id,value){data.set(key(collection,id),clone(value));},
  async get(collection,id){return clone(data.get(key(collection,id)));},
  async getMany(collection,ids){return ids.map(id=>clone(data.get(key(collection,id))));},
  async readOnly(callback){return callback({get:async(c,id)=>clone(data.get(key(c,id))),getMany:async(c,ids)=>ids.map(id=>clone(data.get(key(c,id))))});},
  async transaction(callback){
   const updates=[];
   const tx={get:async(c,id)=>clone(data.get(key(c,id))),getMany:async(c,ids)=>ids.map(id=>clone(data.get(key(c,id)))),
    birthdayCandidates:async cycle=>{candidateReads++;return [...data.entries()].filter(([path,row])=>path.startsWith('professionalRegistrations/')&&row.cycle===cycle).map(([path,row])=>({id:path.split('/')[1],...clone(row)}));},
    set:(c,id,value)=>updates.push([c,id,clone(value)])};
   const result=await callback(tx);for(const [c,id,value] of updates){data.set(key(c,id),value);writes++;}return result;
  },
  metrics:()=>({candidateReads,writes})
 };
 return store;
}

test('agenda administrativa mostra os próximos aniversários sem expor telefones e configurações são versionadas',async()=>{
 const store=communityCardStore(),address='a@example.org';
 store.seed('professionalRegistrations','a_'+REGISTRATION_CYCLE,{uid:'a',email:address,cycle:REGISTRATION_CYCLE,answers:{fullName:'Ana Exemplo',birthDate:'1991-12-16',phone:'31999990000'}});
 store.seed('users','a',{uid:'a',email:address,active:true,access:true});
 const summary=await birthdayAdminSummary(store,Date.parse('2026-12-15T15:00:00Z'));
 assert.deepEqual(summary.upcoming[0],{date:'2026-12-16',names:['Ana Exemplo']});
 assert.deepEqual(summary.roster,[{uid:'a',name:'Ana Exemplo'}]);
 assert.doesNotMatch(JSON.stringify(summary),/31999990000/);
 const result=await saveBirthdaySettings(store,{expectedVersion:0,enabled:false,templateId:'solidarity-soft',message:'Mensagem revisada.'},{uid:'admin'},123);
 assert.equal(result.settings.version,1);assert.equal(result.settings.enabled,false);
 await assert.rejects(saveBirthdaySettings(store,{expectedVersion:0,enabled:true,templateId:'birthday-blue',message:'Outra mensagem.'},{uid:'admin'},124),{code:'REGISTRATION_BIRTHDAY_CONFLICT'});
});

test('cartões manuais só aparecem após publicação, preservam o botão de WhatsApp e podem ser encerrados',async()=>{
 const store=communityCardStore(),address='a@example.org';
 store.seed('professionalRegistrations','a_'+REGISTRATION_CYCLE,{uid:'a',email:address,cycle:REGISTRATION_CYCLE,answers:{fullName:'Ana Exemplo',birthDate:'1991-12-16',phone:'(31) 99999-0000'}});
 store.seed('users','a',{uid:'a',email:address,active:true,access:true});
 store.seed('fcBirthdayNotices','current',{birthdaySettings:{enabled:false,templateId:'birthday-blue',message:'Mensagem atual.',version:1}});
 const now=Date.parse('2026-12-15T03:00:30Z'),before=await todayCardFeed(store,now);
 assert.equal(before.early,true);assert.equal(before.manualCard,null);assert.equal(before.birthdayCard,null);
 const published=await publishManualCard(store,{kind:'SOLIDARITY',templateId:'solidarity-soft',title:'Estamos com você',
  message:'Conte com a nossa equipe.',honoreeUids:['a'],replaceId:''},{uid:'admin'},now);
 assert.equal(published.published,true);assert.deepEqual(published.manualCard.names,['Ana Exemplo']);
 const feed=await todayCardFeed(store,now);
 assert.deepEqual(feed.manualCard.names,['Ana Exemplo']);assert.equal(feed.birthdayCard,null);
 const person=feed.manualCard.recipients[0];
 assert.deepEqual(await manualCardWhatsApp(store,{cardId:feed.manualCard.id,token:person.token},now),
  {cardId:feed.manualCard.id,name:'Ana Exemplo',phone:'5531999990000'});
 await assert.rejects(publishManualCard(store,{kind:'PRIDE',templateId:'pride-colors',title:'Nosso orgulho',message:'Obrigado.',honoreeUids:['a'],replaceId:''},{uid:'admin'},now),{code:'REGISTRATION_BIRTHDAY_CONFLICT'});
 await closeManualCard(store,{id:feed.manualCard.id},{uid:'admin'},now+1);
 assert.equal((await todayCardFeed(store,now)).manualCard,null);
 await assert.rejects(manualCardWhatsApp(store,{cardId:feed.manualCard.id,token:person.token},now),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE'});
});

test('ações de agenda e cartões recusam quem não é administrador',async()=>{
 const store=communityCardStore(),user={uid:'member',email:'member@example.org',provider:'google.com',emailVerified:true};
 store.seed('users','member',{uid:user.uid,email:user.email,active:true,access:true,role:'anestesiologista'});
 const handler=createFcRegistrationHandler({verify:async()=>user,build:()=>({store})}),path='/v1/professional-registration';
 const response=await handler(new Request('https://example.org'+path,{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'BIRTHDAY_ADMIN_SUMMARY',input:{}})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
 assert.equal(response.status,403);assert.equal((await response.json()).code,'REGISTRATION_FORBIDDEN');
 assert.equal(store.metrics().candidateReads,0);
});

test('Private praise requires exact account, team mode and valid time',async()=>{
 const {privateTeamCard}=await import('../worker-fi-control/worker.js');
 const viewer={uid:'one',profile:{permissions:{admin:true}}};
 const db={get:async(_,key)=>({uid:'one',mode:'team',kind:key==='privateTeamBirthday'?'BIRTHDAY':'PRIDE',sentAt:10,expiresAt:20,cardId:'private-praise-1234'})};
 assert.equal((await privateTeamCard(db,viewer,12,'team')).card.id,'private-praise-1234');
 assert.equal((await privateTeamCard(db,viewer,12,'team')).birthday.templateId,'birthday-blue');
 for(const [actor,time,mode] of [[viewer,12,'administrator'],[viewer,20,'team'],[viewer,9,'team'],[{...viewer,uid:'two'},12,'team'],[{uid:'one'},12,'team']]){
  assert.deepEqual(await privateTeamCard(db,actor,time,mode),{card:null,birthday:null});
 }
});

test('contato de aniversário isolado por UID, com versão, restauração e acesso administrativo',async()=>{
 const store=communityCardStore(),now=Date.parse('2026-12-16T15:00:00Z');
 for(const uid of ['a','b']){
  store.seed('users',uid,profile(uid));
  store.seed('professionalRegistrations',uid+'_'+REGISTRATION_CYCLE,{uid,email:profile(uid).email,cycle:REGISTRATION_CYCLE,
   answers:{fullName:'Pessoa '+uid,birthDate:'1991-12-16',phone:'31999990000'}});
 }
 const feed=await todayCardFeed(store,now);
 const [first,second]=feed.birthdayCard.recipients;
 const path='/v1/professional-registration', identity={...profile('a'),emailVerified:true,provider:'google.com'};
 const handler=createFcRegistrationHandler({verify:async()=>identity,build:()=>({store})});
 const call=(action,input)=>handler(new Request('https://example.org'+path,{method:'POST',
  headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
  body:JSON.stringify({action,input})}),{FC_BIRTHDAYS_ENABLED:'true'},path);
 const save=(phone,expectedVersion=0)=>call('BIRTHDAY_CONTACT_SAVE',{uid:'a',phone,expectedVersion});
 assert.equal((await save('31999990001')).status,403);
 assert.equal((await call('BIRTHDAY_CONTACT',{uid:'a'})).status,403);
 store.seed('users','a',{...profile('a'),permissions:{admin:true}});
 assert.equal((await save('123')).status,422);
 assert.equal((await save('(31) 99999-0001')).status,200);
 assert.equal((await save('31999990002')).status,409);
 assert.equal((await (await call('BIRTHDAY_CONTACT',{uid:'a'})).json()).phone,'5531999990001');
 assert.equal((await birthdayWhatsApp(store,first.token,now)).phone,'5531999990001');
 assert.equal((await birthdayWhatsApp(store,second.token,now)).phone,'5531999990000');
 assert.doesNotMatch(JSON.stringify(await todayCardFeed(store,now)),/31999990001/);
 assert.equal((await save('',1)).status,200);
 assert.equal((await birthdayWhatsApp(store,first.token,now)).phone,'5531999990000');
});
