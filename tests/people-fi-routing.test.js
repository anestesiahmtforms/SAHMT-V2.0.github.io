import test from 'node:test';
import {combinePeople,mountPeopleDirectory} from '../src/people-directory.js';
import {participationDetails,surveyLabels,showSurveyParticipation} from '../src/functional-survey-participation.js';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {canEnterModule} from '../worker-operational-domain/identity.js';
import {createOperationalDomainWorker} from '../worker-operational-domain/worker.js';
const source=readFileSync(new URL('../src/data.js',import.meta.url),'utf8');
test('Pessoas groups the directory in display order and keeps contacts without a group visible',()=>{
 const host={querySelectorAll:()=>[]};
 const contacts=[
  {sigla:'ZZ',name:'Zélia',role:'R3'},
  {sigla:'BB',name:'Bruno',role:'Residente R3',email:'bruno@example.test',phone:'(00) 90000-0001'},
  {sigla:'AA',name:'Ana',role:'Substituto',email:'ana@example.test',phone:'(00) 90000-0002'},
  {sigla:'CC',name:'Caio',role:'Residente'}
 ];
 const profiles=[
  {uid:'ana',email:'ana@example.test',memberCategories:['EFETIVO','GESTOR']},
  {uid:'davi',email:'davi@example.test',phone:'(00) 90000-0003',displayName:'Davi',memberCategories:['SUBSTITUTO']},
  {uid:'elio',email:'elio@example.test',displayName:'Élio',memberCategories:['RESIDENTE_2']}
 ];
 mountPeopleDirectory(host,{contacts,profiles,roleLabel:role=>role});
 assert.deepEqual([...host.innerHTML.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map(match=>match[1]),
  ['Efetivos','Residentes','Substitutos']);
 assert.deepEqual([...host.innerHTML.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match=>match[1]),
  ['Ana','Bruno','Caio','Élio','Zélia','Davi']);
 const cards=host.innerHTML.match(/<li\b[\s\S]*?<\/li>/g);
 const htmlFor=name=>cards.find(card=>card.includes(`<strong>${name}</strong>`));
 assert.doesNotMatch(htmlFor('Ana'),/E-mail|Telefone|ana@example\.test|90000-0002/);
 assert.match(htmlFor('Bruno'),/<dt>E-mail<\/dt><dd>bruno@example\.test<\/dd>/);
 assert.match(htmlFor('Bruno'),/<dt>Telefone<\/dt><dd>\(00\) 90000-0001<\/dd>/);
 assert.match(htmlFor('Davi'),/<dt>E-mail<\/dt><dd>davi@example\.test<\/dd>/);
 assert.match(htmlFor('Davi'),/<dt>Telefone<\/dt><dd>\(00\) 90000-0003<\/dd>/);
 assert.match(htmlFor('Élio'),/<dt>E-mail<\/dt><dd>elio@example\.test<\/dd>/);
 assert.match(htmlFor('Élio'),/<dt>Telefone<\/dt><dd>Não informado<\/dd>/);
 assert.match(htmlFor('Zélia'),/<dt>E-mail<\/dt><dd>Não informado<\/dd>/);
});
const names=['listContactCatalog','syncEventMemberDirectory','saveContact','updateContactRegistrationFields'];
test('Cada conta tem apenas Gerenciar usuário, sem consultar participações nem vigiar cadastros',()=>{
 const host={};
 const profiles=['EFETIVO','RESIDENTE_1','SUBSTITUTO','ADMINISTRADOR'].map((group,i)=>({
  uid:'account'+i,email:i+'@example.test',displayName:'Nome '+i,memberCategories:[group]
 }));
 const fail=()=>assert.fail('A tela Pessoas não consulta atividades');
 mountPeopleDirectory(host,{contacts:[],profiles,registrationRequest:fail,
  participationReaders:{vaccination:fail,epidemiological:fail,climate:fail,stress:fail},
  renderAccountActions:(_profile,contactInfo)=>'<details><summary>Gerenciar usuário</summary>'+contactInfo+'</details>'});
 assert.equal((host.innerHTML.match(/<summary>Gerenciar usuário<\/summary>/g)||[]).length,4);
 assert.equal((host.innerHTML.match(/<details\b/g)||[]).length,8);
 assert.doesNotMatch(host.innerHTML,/data-person-registration|data-person-participation|data-people-activity|Consultando|Cadastro Profissional|Histórico Vacinal/);
 assert.match(host.innerHTML,/<summary>Gerenciar usuário<\/summary><dl class="people-fields">/);
 assert.doesNotMatch(host.innerHTML,/<div class="people-card-body"><dl/);
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replaceAll('\r','');
 const people=main.slice(main.indexOf("if (route === 'people') {\n    const uid="),main.indexOf('async function loadChecklistView('));
 assert.match(people,/mountPeopleDirectory/);
 assert.doesNotMatch(people,/ADMIN_PARTICIPATION|registrationRequest|registration-client|vaccination-client|institutional-survey-client/);
});

test('Pesquisas apresenta apenas o estado, o ciclo e a data do comprovante selecionado',()=>{
 const receipt=participationDetails({status:'complete',cycle:'2026',completedAt:'18/12/2026, 09:10:11',answers:'privado',uid:'outro'});
 assert.deepEqual(receipt,{state:'complete',label:'Completo',cycle:'2026',date:'18/12/2026, 09:10:11'});
 assert.equal(participationDetails({status:'unanswered',completedAt:'18/12/2026, 09:10:11'}).date,'');
 assert.equal(participationDetails({status:'incomplete'}).label,'Incompleto');
 assert.equal(participationDetails(null).label,'Status indisponível');
 assert.equal(participationDetails({status:'invalid',cycle:'<em>'}).cycle,'');
 assert.equal(Object.keys(surveyLabels).length,5);
});

test('Uma consulta encerrada não exibe respostas atrasadas nem lê tópicos desativados',async()=>{
 const rows=new Map(),calls=[];
 const host={dataset:{},setAttribute(){},contains:row=>row===rows.get(row.key),querySelector(selector){
  const key=selector.split('"')[1];
  const row={key,dataset:{},querySelector:()=>assert.fail('Resposta após a saída')};
  rows.set(key,row);return row;
 }};
 let current=true;
 const pending=showSurveyParticipation(host,{allowed:key=>key!=='stress',current:()=>current,
  read:async key=>{calls.push(key);return {status:'complete',cycle:2026};}});
 current=false;
 await pending;
 assert.equal(calls.length,4);
 assert.ok(!calls.includes('stress'));
 assert.ok(!host.innerHTML.includes('Estresse'));
});
const code=names.map(name=>{const start=source.indexOf('export async function '+name+'(');const end=source.indexOf('\nexport ',start+1);return source.slice(start,end).replace('export ','');}).join('\n');
function fixture({deny=false,missing=false,failCommit=false}={}){
 const calls=[],reads=[],writes=[],mirrors=[],fi={project:'FJ'},fa={project:'FA'};
 const current={sigla:'AA',name:'Anterior',active:true,createdByUid:'original',createdAt:'original-time',role:'staff',phone:'',email:'',whatsAppLink:'',crm:'',entryDate:''};
 const snap={id:'AA',exists:()=>!missing,data:()=>current};
 const ref=(db,collection,id)=>({db,collection,id});
 const check=db=>{assert.equal(db,fi,'no FA access');};
 const ctx=vm.createContext({db:fa,console,Set,Map,Date,JSON,Math,Number,
  assertOnlineOperation(){},globalThis:{sahmtMirrorConfirmedSource:p=>mirrors.push(p)},
  getOperationalModuleDatabase:async(station,uid)=>{calls.push({station,uid});if(deny)throw Error('MODULE_ACCESS_DENIED');return fi;},
  operationalModuleEnabled:()=>true,operationalDatabase:async()=>{throw Error('LEGACY_HELPER_FORBIDDEN');},
  doc:ref,collection:(db,name)=>({db,collection:name}),query:(r,...clauses)=>({...r,clauses}),orderBy:()=>null,limit:n=>n,
  serverTimestamp:()=> 'server-time',
  getDocsFromServer:async q=>{check(q.db);reads.push(q);return {docs:[snap]};},
  getDocFromServer:async r=>{check(r.db);reads.push(r);return snap;},
  writeBatch:db=>{check(db);const pending=[];return {set:(r,v)=>{check(r.db);pending.push({r,v});},commit:async()=>{if(failCommit)throw Error('COMMIT_FAILED');writes.push(...pending);}};},
  runTransaction:async(db,fn)=>{check(db);const pending=[];await fn({get:async r=>{check(r.db);reads.push(r);return snap;},set:(r,v)=>{check(r.db);pending.push({r,v});}});if(failCommit)throw Error('COMMIT_FAILED');writes.push(...pending);}
 });vm.runInContext(code,ctx);return {ctx,calls,reads,writes,mirrors,current};
}
const input={sigla:'AA',name:'Atual',active:true,email:'person@example.test',phone:'123',whatsAppLink:''};
test('Pessoas reads its full contact fields from FJ with the current actor',async()=>{
 const f=fixture();const rows=await f.ctx.listContactCatalog({uid:'actor'});
 assert.equal(rows[0].id,'AA');assert.equal(rows[0].createdByUid,'original');
 assert.deepEqual(f.calls,[{station:'FJ',uid:'actor'}]);
});
test('saveContact writes contact and event directory only in FJ and preserves original authorship',async()=>{
 const f=fixture();await f.ctx.saveContact(input,'actor');
 assert.deepEqual(f.calls,[{station:'FJ',uid:'actor'}]);assert.equal(f.writes.length,2);
 assert.deepEqual(f.writes.map(w=>w.r.collection),['contacts','eventMembers']);
 assert.equal(f.writes[0].v.createdByUid,'original');assert.equal(f.writes[0].v.createdAt,'original-time');assert.equal(f.writes[0].v.updatedByUid,'actor');assert.equal(f.mirrors.length,0);
});
test('registration import updates the two FJ collections in one transaction and missing contact aborts all',async()=>{
 const f=fixture();await f.ctx.updateContactRegistrationFields([input],'actor');
 assert.equal(f.writes.length,2);assert.equal(f.writes[0].v.role,'staff');assert.equal(f.writes[0].v.createdAt,'original-time');
 const absent=fixture({missing:true});await assert.rejects(absent.ctx.updateContactRegistrationFields([input],'actor'));assert.equal(absent.writes.length,0);
});
test('directory sync reads FJ contacts and writes only FJ eventMembers',async()=>{
 const f=fixture();assert.equal(await f.ctx.syncEventMemberDirectory('actor'),1);
 assert.equal(f.writes.length,1);assert.equal(f.writes[0].r.collection,'eventMembers');assert.equal(f.writes[0].v.updatedByUid,'actor');assert.equal(f.mirrors.length,0);
});
test('FJ denial and commit errors cannot fall back, mirror or claim success',async()=>{
 for(const invoke of [c=>c.listContactCatalog({uid:'actor'}),c=>c.saveContact(input,'actor'),c=>c.updateContactRegistrationFields([input],'actor'),c=>c.syncEventMemberDirectory('actor')]){
  const f=fixture({deny:true});await assert.rejects(invoke(f.ctx),/MODULE_ACCESS_DENIED/);assert.equal(f.reads.length,0);assert.equal(f.writes.length,0);assert.equal(f.mirrors.length,0);
 }
 for(const invoke of [c=>c.saveContact(input,'actor'),c=>c.updateContactRegistrationFields([input],'actor'),c=>c.syncEventMemberDirectory('actor')]){
  const f=fixture({failCommit:true});await assert.rejects(invoke(f.ctx),/COMMIT_FAILED/);assert.equal(f.writes.length,0);assert.equal(f.mirrors.length,0);
 }
});
test('FJ accepts only an active matching local profile with peopleManage, never an unrelated grant',()=>{
 const actor={uid:'actor',email:'person@example.test'},profile={...actor,active:true,access:true,permissions:{peopleManage:true}};
 assert.equal(canEnterModule(profile,actor,'FJ'),true);
 for(const patch of [{active:false},{access:false},{uid:'other'},{permissions:{usersManage:true}}])assert.equal(canEnterModule({...profile,...patch},actor,'FJ'),false);
 assert.equal(canEnterModule(profile,actor,'FH'),false);
});

test('invalid contact and import inputs perform no destination lookup or writes',async()=>{
 for(const invoke of [c=>c.saveContact({...input,sigla:'invalid'},'actor'),c=>c.saveContact(input,''),c=>c.updateContactRegistrationFields([input,input],'actor'),c=>c.syncEventMemberDirectory('')]){
  const f=fixture();await assert.rejects(invoke(f.ctx));assert.equal(f.calls.length,0);assert.equal(f.writes.length,0);
 }
});

test('FJ session endpoint admits a people-only local grant after checking the current FA access gate',async()=>{
 const urls=[],actor={uid:'actor',email:'person@example.test'};
 const worker=createOperationalDomainWorker({verify:async()=>actor,createService:()=>({accessToken:async()=>'synthetic',customToken:()=> 'synthetic-custom-token'}),
 fetchImpl:async url=>{urls.push(url);return Response.json({name:url.replace('https://firestore.googleapis.com/v1/',''),fields:{uid:{stringValue:actor.uid},email:{stringValue:actor.email},active:{booleanValue:true},access:{booleanValue:true},permissions:{mapValue:{fields:{peopleManage:{booleanValue:true}}}}}});}});
 const response=await worker.fetch(new Request('https://worker.test/v1/session',{method:'POST',headers:{Origin:'https://example.test',Authorization:'Bearer synthetic-proof','Content-Type':'application/json'},body:'{}'}),
 {MODULE_STATION:'FJ',MODULE_PROJECT_ID:'sahmt-escala-fj',MODULE_CUTOVER_ACTIVE:'true',ALLOWED_ORIGINS:'https://example.test',MODULE_SERVICE_ACCOUNT_JSON:'{}'});
 assert.equal(response.status,200);assert.equal((await response.json()).uid,actor.uid);
 assert.equal(urls.length,2);assert.match(urls[0],/projects\/sahmt-17a16\/.*\/users\/actor$/);assert.match(urls[1],/projects\/sahmt-escala-fj\/.*\/users\/actor$/);
});

test('Pessoas links contact and user by unique identifiers and leaves inconsistent identities separate',()=>{
 const accounts=[
  {uid:'lia',sigla:'LM',email:'lia@example.invalid',displayName:'Lia Machado'},
  {uid:'ana',sigla:'AN',email:'ana@example.invalid',displayName:'Ana Silva'},
  {uid:'paulo',sigla:'PA',email:'other@example.invalid',displayName:'Paulo Lima'},
  {uid:'roster-only',email:'beatriz@example.invalid',displayName:'Beatriz Souza'}
 ];
 const contacts=[
  {sigla:'LM',email:' LIA@example.invalid ',name:'Lia Machado'},
  {sigla:'AN',email:'',name:'Ana Silva'},
  {sigla:'PA',email:'paulo@example.invalid',name:'Paulo Lima'}
 ];
 const rows=combinePeople(contacts,accounts);
 assert.deepEqual(rows.map(row=>row.name),['Ana Silva','Beatriz Souza','Lia Machado','Paulo Lima','Paulo Lima']);
 assert.equal(rows[0].profile.uid,'ana');
 assert.equal(rows[2].profile.uid,'lia');
 assert.equal(rows[3].profile,undefined);
 assert.equal(rows[1].contact,null);
 assert.equal(rows[1].canLinkProfessional,true);
 const ambiguous=combinePeople(contacts,[...accounts,{uid:'duplicate',email:'lia@example.invalid',displayName:'Outra conta'}]);
 assert.ok(ambiguous.filter(row=>row.email==='lia@example.invalid').every(row=>!row.canLinkProfessional));
 const wrongSigla=combinePeople([{sigla:'ZZ',name:'Paulo Lima',email:'other@example.invalid'}],accounts);
 assert.ok(wrongSigla.filter(row=>row.email==='other@example.invalid').every(row=>!row.canLinkProfessional));
});
