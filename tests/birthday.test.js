import test from 'node:test';
import assert from 'node:assert/strict';
import {birthdayTime} from '../src/birthday-time.js';
import {birthdayWhatsApp,todayBirthdays} from '../worker-fc-integration/birthdays.js';
import {createFcRegistrationHandler} from '../worker-fc-integration/registration.js';
import {createFirestoreStore,encodeFields} from '../worker-training/firestore.js';
import {REGISTRATION_PROJECT} from '../worker-training/google-auth.js';
import {REGISTRATION_CYCLE} from '../src/registration-domain.js';

const seven=Date.parse('2026-12-14T10:00:00Z');
const row=(uid,fullName,birthDate='1991-12-14',email=uid+'@example.org')=>({
 id:uid+'_'+REGISTRATION_CYCLE,uid,email,cycle:REGISTRATION_CYCLE,answers:{fullName,birthDate,phone:'(31) 99999-0000'}
});
const profile=uid=>({uid,email:uid+'@example.org',access:true,active:true});
test('Brasília, sete horas, meia-noite e ano bissexto',()=>{
 assert.equal(birthdayTime(seven-1).open,false);
 assert.equal(birthdayTime(seven).open,true);
 assert.equal(birthdayTime(seven+17*3600_000-1).day,'2026-12-14');
 assert.equal(birthdayTime(seven+17*3600_000).open,false);
 assert.equal(birthdayTime(Date.parse('2028-02-29T10:00:00Z')).day,'2028-02-29');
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
 assert.deepEqual((await todayBirthdays(store,seven-1)).names,[]);
 assert.equal(lists,0);
 const expectedNames=['Ana Martins','Zélia Alves'];
 for(const value of await Promise.all([todayBirthdays(store,seven),todayBirthdays(store,seven)])){
  assert.deepEqual(value.names,expectedNames);
  assert.deepEqual(value.recipients.map(person=>person.name),expectedNames);
  assert.ok(value.recipients.every(person=>/^[\w-]{16,64}$/.test(person.token)));
  assert.ok(value.recipients.every(person=>!Object.hasOwn(person,'uid')));
 }
 assert.deepEqual((await todayBirthdays(store,seven+1_000)).names,expectedNames);
 assert.deepEqual([lists,writes],[1,1]);
 assert.deepEqual((await todayBirthdays(store,seven+86400_000)).names,[]);
 assert.deepEqual([lists,writes],[2,2]);
});
test('FC limita o aviso ao próprio dia e exige um perfil ativo com Google verificado',async t=>{
 t.mock.method(Date,'now',()=>seven);
 let identity={...profile('a'),provider:'google.com',emailVerified:true};
 const notice={day:birthdayTime(seven).day,names:[],recipients:[]};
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
 assert.deepEqual(await birthdayWhatsApp(store,token,seven),{day:'2026-12-14',name:'Maria Teste',phone:'5531999990000'});
 assert.equal(reads.length,3);
 await assert.rejects(()=>birthdayWhatsApp(store,'other-token-12345',seven),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE'});
 await assert.rejects(()=>birthdayWhatsApp(store,token,seven-1),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE'});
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
 const result=await todayBirthdays(store,seven);
 assert.deepEqual(result.names,['Maria Teste']);
 assert.deepEqual(result.recipients.map(person=>person.name),['Maria Teste']);
 assert.ok(!JSON.stringify(result).includes('31999990000'));
 assert.deepEqual(write.map(w=>w.update.name),[root+'fcBirthdayNotices/current']);
 assert.ok(!JSON.stringify(write).includes('31999990000'));
});
