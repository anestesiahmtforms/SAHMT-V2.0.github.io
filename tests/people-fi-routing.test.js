import test from 'node:test';
import {combinePeople,mountPeopleDirectory} from '../src/people-directory.js';
import {announceRegistrationChange} from '../src/registration-refresh.js';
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
test('Pessoas shows per-account participation with a date within the cycle card and retries each source',async()=>{
 const makePanels=()=>['0','1'].map(participationPerson=>{
  const status={},target={},documents={hidden:true};
  return {dataset:{participationPerson},status,target,documents,open:false,
   querySelector:selector=>selector==='[data-registration-status]'?status:selector==='[data-documents-pending]'?documents:target,
   addEventListener(event,handler){if(event==='toggle')this.toggle=handler;}};
 });
 const sources=Object.fromEntries(['epidemiological','vaccination','climate','stress'].map(kind=>[kind,makePanels()]));
 const panels=sources.epidemiological;
 const cards=[1,0].map(index=>{
  const label={};
  return {dataset:{peopleCard:String(index)},label,querySelector:()=>label,
   querySelectorAll:()=>Object.values(sources).map(panels=>panels[index])};
 });
 const host={querySelectorAll:selector=>selector==='[data-people-card]'?cards:sources[/^\[data-person-participation="(\w+)"\]$/.exec(selector)?.[1]]||[]};
 let completedUids=['ana'],unavailable=false,pendingDocumentUids=['bia'];
 let vaccinatedUids=['bia'],climateUids=[],stressUids=['ana'];
 mountPeopleDirectory(host,{contacts:[],profiles:[
  {uid:'ana',email:'ana@example.test',displayName:'Ana'},
  {uid:'bia',email:'bia@example.test',displayName:'Bia'}
 ],isCurrent:()=>true,roleLabel:role=>role,
 participationReaders:{
  epidemiological:async()=>{
   if(unavailable)throw Error('offline');
   return {cycle:'2026',completedUids,completionDates:{ana:'01/12/2026, 22:59:55'}};
  },
  vaccination:async()=>({cycle:'2026',completedUids:vaccinatedUids,completionDates:{bia:'15/11/2026, 12:30:16'},pendingDocumentUids}),
  climate:async()=>({cycle:'2026',completedUids:climateUids,completionDates:{}}),
  stress:async()=>({cycle:'2026',completedUids:stressUids,completionDates:{ana:'01/11/2026, 10:54:10'}})
 }});
 const settled=()=>new Promise(resolve=>setImmediate(resolve));
 await settled();
 assert.match(host.innerHTML,/Cadastro Epidemiológico/);
 for(const label of ['Meu Histórico Vacinal','Pesquisa de Clima Organizacional','Avaliação de Estresse e Fadiga'])assert.ok(host.innerHTML.includes(label));
 assert.deepEqual(panels.map(({dataset})=>dataset.registrationState),['complete','unanswered']);
 assert.deepEqual(sources.vaccination.map(({dataset})=>dataset.registrationState),['unanswered','incomplete']);
 assert.deepEqual(sources.vaccination.map(({documents})=>documents.hidden),[true,false]);
 assert.ok(sources.stress.every(({documents})=>documents.hidden));
 assert.deepEqual(sources.climate.map(({dataset})=>dataset.registrationState),['unanswered','unanswered']);
 assert.equal(sources.stress[0].status.textContent,'Completo');
 assert.deepEqual(cards.map(card=>card.dataset.peopleActivityState),['unanswered','unanswered']);
 assert.match(host.innerHTML,/>Incompleto<\/span>/);
 panels[0].open=true;
 panels[0].toggle();
 await settled();
 assert.match(panels[0].target.innerHTML,/<dt>Ciclo<\/dt><dd>2026<\/dd><dd>01\/12\/2026, 22:59:55<\/dd>/);
 assert.match(sources.vaccination[1].target.innerHTML,/2026.*15\/11\/2026, 12:30:16/);
 assert.doesNotMatch(sources.climate[0].target.innerHTML,/Data e hora indisponíveis|Registro de participação/);
 unavailable=true;
 panels[0].toggle();
 await settled();
 assert.deepEqual(panels.map(({dataset})=>dataset.registrationState),['unknown','unknown']);
 assert.equal(sources.vaccination[1].dataset.registrationState,'incomplete');
 const vaccination=sources.vaccination[1];
 vaccination.open=true;
 pendingDocumentUids=null;
 vaccination.toggle();
 await settled();
 assert.equal(vaccination.dataset.registrationState,'unknown');
 assert.equal(vaccination.documents.hidden,true);
 pendingDocumentUids=[];
 vaccination.toggle();
 await settled();
 assert.equal(vaccination.dataset.registrationState,'complete');
 assert.equal(vaccination.documents.hidden,true);
 unavailable=false;
 completedUids=['ana','bia'];
 panels[0].toggle();
 await settled();
 assert.deepEqual(panels.map(({dataset})=>dataset.registrationState),['complete','complete']);
 assert.match(panels[1].target.innerHTML,/Data e hora indisponíveis/);
 vaccinatedUids=climateUids=stressUids=['ana','bia'];
 pendingDocumentUids=['bia'];
 for(const kind of ['vaccination','climate','stress']){
  sources[kind][0].open=true;
  sources[kind][0].toggle();
 }
 await settled();
 assert.deepEqual(cards.map(card=>card.dataset.peopleActivityState),['incomplete','complete']);
 assert.deepEqual(cards.map(card=>card.label.textContent),['Atividades incompletas','Todas as atividades completas']);
 unavailable=true;
 panels[0].toggle();
 await settled();
 assert.deepEqual(cards.map(card=>card.dataset.peopleActivityState),['unknown','unknown']);
});
test('Cadastro Profissional displays only status and cycle with completion time',async()=>{
 const professionalFields={},calls=[];
 const panel=(dataset,target)=>{
  const status={};
  const details={dataset,status,open:true,querySelector:selector=>selector==='[data-registration-status]'?status:target};
  details.addEventListener=(event,handler)=>{if(event==='toggle')details.toggle=handler;};
  return details;
 };
 const professional=panel({personRegistration:'0'},professionalFields);
 const pending=panel({personRegistration:'1'},{});
 const ambiguous=panel({personRegistration:'2'},{});
 let poll;
 const appWindow=Object.assign(new EventTarget(),{Event,setInterval:callback=>{poll=callback;return 1;},clearInterval(){}});
 const ownerDocument=Object.assign(new EventTarget(),{defaultView:appWindow,visibilityState:'visible'});
 const host={isConnected:true,ownerDocument,querySelectorAll:selector=>({'[data-person-registration]':[professional,pending,ambiguous]})[selector]||[]};
 const email='ana@example.test';
 let completedAt='01/12/2026, 10:22:03',documentsPending=true;
 mountPeopleDirectory(host,{
  contacts:[{sigla:'AA',name:'Ana',phone:'111',email},
   {sigla:'BB',name:'Bia',email:'bia@example.test'},
   {sigla:'CC',name:'Caio',email:'caio@example.test'}],
  profiles:[{uid:'ana',email,active:true,access:true}],
  registrationRequest:async(action,input)=>{
   calls.push([action,input]);
   if(action==='LIST')return {cycle:'2026',rows:[{uid:'record-ana',email,completedAt,documentsPending},
    {uid:'caio-1',email:'caio@example.test'},{uid:'caio-2',email:'caio@example.test'}]};
   assert.fail('Pessoas must never request professional details or documents');
  },
  isCurrent:()=>true,roleLabel:role=>role
 });
 assert.match(host.innerHTML,/<summary class="people-card-name" aria-describedby="people-activity-label-0"><strong>Ana<\/strong><\/summary>/);
 assert.match(host.innerHTML,/<summary>Cadastro Profissional /);
 assert.doesNotMatch(host.innerHTML,/Entrada na equipe|Informações pessoais|ana@example\.test|111/);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[['LIST',{includeDocumentStatus:true}]]);
 assert.deepEqual([professional,pending,ambiguous].map(({dataset,status})=>[dataset.registrationState,status.textContent]),
  [['incomplete',''],['unanswered','Não realizado'],['unknown','Vínculo ambíguo']]);
 await professional.toggle();
 assert.deepEqual(calls,[['LIST',{includeDocumentStatus:true}],['LIST',{includeDocumentStatus:true}]]);
 assert.match(professionalFields.innerHTML,/<dt>Ciclo<\/dt><dd>2026<\/dd><dd>01\/12\/2026, 10:22:03<\/dd>/);
 assert.doesNotMatch(professionalFields.innerHTML,/111|Entrada na equipe|Diploma/);
 completedAt='01/12/2026, 10:33:03';
 documentsPending=false;
 announceRegistrationChange(appWindow);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(professionalFields.innerHTML,/10:33:03/);
 assert.equal(professional.dataset.registrationState,'complete');
 assert.equal(professional.status.textContent,'Completo');
 completedAt='01/12/2026, 10:44:04';
 await poll();
 assert.match(professionalFields.innerHTML,/10:44:04/);
 completedAt='01/12/2026, 10:45:04';
 await professional.toggle();
 assert.match(professionalFields.innerHTML,/10:45:04/);
 host.isConnected=false;
 completedAt='01/12/2026, 10:55:05';
 announceRegistrationChange(appWindow);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(professionalFields.innerHTML,/10:45:04/);
});
test('Cadastro Profissional applies participation colors to residents and substitutes without a document requirement',async()=>{
 const profiles=[
  ['Ana','RESIDENTE',true],
  ['Bia','SUBSTITUTO',true],
  ['Caio','EFETIVO',true],
  ['Davi','SUBSTITUTO',false]
 ].map(([displayName,category,completed],index)=>({
  uid:String(index),email:displayName.toLowerCase()+'@example.test',displayName,memberCategories:[category],completed
 }));
 const cards=profiles.map((_,index)=>{
  const label={},status={},target={},documents={hidden:true};
  const panel={dataset:{personRegistration:String(index)},querySelector:selector=>({
   '[data-registration-status]':status,'[data-person-fc]':target,'[data-documents-pending]':documents
  })[selector],addEventListener(){}};
  return {dataset:{peopleCard:String(index)},panel,label,querySelector:()=>label,querySelectorAll:()=>[panel]};
 });
 const host={querySelectorAll:selector=>({
  '[data-people-card]':cards,'[data-person-registration]':cards.map(card=>card.panel)
 })[selector]||[]};
 mountPeopleDirectory(host,{contacts:[],profiles,isCurrent:()=>true,
  registrationRequest:async()=>({cycle:'2026',rows:profiles.filter(profile=>profile.completed).map(({uid,email})=>({uid,email}))})});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(cards.map(card=>card.dataset.peopleActivityState),['complete','complete','unknown','unanswered']);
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
