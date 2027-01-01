import {readReminderAlerts} from '../src/schedule-reminders.js';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {createOperationalDomainWorker} from '../worker-operational-domain/worker.js';
import {encodeFields,decodeFields} from '../worker-training/firestore.js';

const date='2027-01-01',origin='https://example.test';
const managerKey=uid=>createHash('sha256').update(JSON.stringify([uid,uid+'@example.test'])).digest('hex');
function fixture(days){
 let actor,profile,stored,group,disabled=[];
 const env={MODULE_STATION:'FJ',MODULE_PROJECT_ID:'sahmt-escala-fj',MODULE_CUTOVER_ACTIVE:'true',
  MODULE_SERVICE_ACCOUNT_JSON:'{}',ALLOWED_ORIGINS:origin,FJ_REMINDER_MANAGERS:['one','two'].map(managerKey).join(',')};
 const doc=(name,data)=>({name,fields:encodeFields(data),updateTime:'v1'});
 const worker=createOperationalDomainWorker({verify:async()=>actor,createService:()=>({accessToken:async()=>'service'}),
  fetchImpl:async(url,options)=>{
   const name=url.split('/v1/')[1];
   if(name.includes('/users/'))return Response.json(doc(name,profile));
   if(name.includes('/userCategories/')){
    assert.equal(options.headers.Authorization,'Bearer user');
    return Response.json(doc(name,{...actor,memberCategories:[group],schemaVersion:1,identityStatus:'LINKED'}));
   }
   const body=JSON.parse(options.body);
   assert.equal(options.headers.Authorization,'Bearer service');
   if(url.endsWith(':batchGet'))return Response.json(body.documents.map(path=>{
    if(path.endsWith('/folders'))return {found:doc(path,{schemaVersion:1,disabled})};
    if(path.includes('/contacts/'))return {found:doc(path,{sigla:path.split('/').pop(),email:'member@example.test',active:path.endsWith('/AB')})};
    return stored?{found:doc(path,stored)}:{missing:path};
   }));
   if(url.endsWith(':runQuery')){
    const q=body.structuredQuery;
    assert.equal(q.from[0].collectionId,'scheduleReminders');
    assert.equal(q.orderBy[0].direction,'ASCENDING');
    if(days){
     const overdue=q.orderBy[0].field.fieldPath==='pendingDate';
     const today=localDateKey();
     assert.equal(q.endAt.before,overdue);
     const start=overdue?q.startAt?.values[0].stringValue:q.startAt.values[0].referenceValue.split('/').pop();
     const end=overdue?q.endAt.values[0].stringValue:q.endAt.values[0].referenceValue.split('/').pop();
     assert.equal(end,overdue?today:shiftDateKey(today,3));
     if(!overdue)assert.equal(start,today);
     return Response.json(days.filter(d=>overdue?d.pendingDate&&(!start||d.date>start)&&d.date<end:
      d.date>=start&&d.date<=end).slice(0,q.limit).map(d=>({document:doc(name.split(':')[0]+'/scheduleReminders/'+d.date,d)})));
    }
    assert.equal(q.startAt.before,true);
    assert.equal(q.endAt.before,false);
    const path=q.startAt.values[0].referenceValue;
    return Response.json([{document:doc(path,stored)}]);
   }
   assert.ok(url.endsWith(':commit'));
   assert.deepEqual(body.writes[0].currentDocument,stored?{updateTime:'v1'}:{exists:false});
   stored=decodeFields(body.writes[0].update.fields);assert.equal(stored.pendingDate,stored.notes.some(n=>n.pending)?date:undefined);return Response.json({});
  }});
 return {disable:()=>{disabled=['operacao/escala'];},async run(uid,data,category='EFETIVO'){
   actor={uid,email:uid+'@example.test',emailVerified:true};group=category;
   profile={...actor,access:true,active:true,permissions:{scheduleRead:true,admin:uid==='other-admin'}};
   const response=await worker.fetch(new Request(origin+'/v1/schedule-reminders',{method:'POST',headers:{Origin:origin,Authorization:'Bearer user','Content-Type':'application/json'},body:JSON.stringify({date,action:'read',...data})}),env);
   return {status:response.status,...await response.json()};
 }};
}
const note=(scope,id=crypto.randomUUID())=>({action:'save',own:'AB',text:'Lembrete '+scope,scope,id});
test('FJ filtra lembretes e marcas antes de enviar ao navegador',async()=>{
 const {run}=fixture();
 for(const scope of ['personal','public','management'])assert.equal((await run('member',note(scope))).status,200);
 for(const uid of ['member','one','two','other-admin','resident']){
  const r=await run(uid,{},uid==='resident'?'RESIDENTE':'EFETIVO');
  const expected=uid==='other-admin'?['personal','public','management']:uid==='member'?['personal','public']:['one','two'].includes(uid)?['public','management']:['public'];
  assert.deepEqual(r.notes.map(n=>n.scope),expected);
  assert.ok(r.notes.every(n=>!n.uid&&!!n.id===(uid==='member')));
 }
});
test('FJ recusa adulteração de autor, grupo, sigla, data, audiência e pasta desativada',async()=>{
 const {run,disable}=fixture(),n=note('public');
 for(const group of ['RESIDENTE','RESIDENTE_1','SUBSTITUTO'])assert.equal((await run('member',n,group)).status,403);
 for(const uid of ['one','two','other-admin','different'])assert.equal((await run(uid,n)).status,403);
 assert.equal((await run('member',{...n,own:'XY'})).status,403);
 for(const bad of [{uid:'different'},{scope:'all'},{date:'2026-02-29'},{text:'   '},{text:'a'.repeat(601)}])
  assert.equal((await run('member',{...n,...bad})).status,400);
 disable();assert.equal((await run('member',n)).status,403);
});
test('reenvio não duplica e remoção é exclusiva do autor',async()=>{
 const {run}=fixture(),n=note('personal'),remove={action:'remove',own:'AB',id:n.id};
 await run('member',n);assert.equal((await run('member',n)).notes.length,1);
 assert.equal((await run('one',remove)).status,403);
 assert.deepEqual((await run('member',remove)).notes,[]);
});

test('ANE consulta só lembretes permitidos dos últimos três meses',async()=>{
 const {run,disable}=fixture(),date=localDateKey(),data={action:'recent',date};
 for(const scope of ['personal','public','management'])await run('member',note(scope));
 for(const [uid,expected] of [['member',['personal','public']],['one',['public','management']],['resident',['public']],['other-admin',['personal','public','management']]]){
  const r=await run(uid,data);
  assert.equal(r.status,200);
  assert.deepEqual(r.notes.map(n=>n.scope),expected);
  assert.ok(r.notes.every(n=>n.date===r.from&&!n.uid&&!!n.id===(uid==='member')));
  assert.equal((await run(uid,{...data,cursor:shiftDateKey(r.from,-1)})).status,400);
  assert.equal((await run(uid,{...data,cursor:shiftDateKey(date,1)})).status,400);
  const future={...data,includeFuture:true};
  const result=await run(uid,future);
  const anniversary=(Number(date.slice(0,4))+1)+date.slice(4);
  assert.equal(result.to,date.endsWith('-02-29')?anniversary.slice(0,-2)+'28':anniversary);
  const last=await run(uid,{...future,cursor:result.to});
  assert.deepEqual(last.notes.map(n=>n.scope),expected);
  assert.ok(last.notes.every(n=>n.date===result.to));
  assert.equal((await run(uid,{...future,cursor:shiftDateKey(result.to,1)})).status,400);
 }
 disable();
 assert.equal((await run('member',data)).status,403);
});

test('Somente o autor efetivo pode atualizar a situação, sem alterar texto ou público',async()=>{
 const {run}=fixture(),n={...note('personal'),pending:true};
 assert.equal((await run('member',n)).notes[0].pending,true);
 const change={action:'status',id:n.id,own:'AB',pending:false};
 assert.equal((await run('other-admin',change)).status,403);
 assert.equal((await run('member',{...change,pending:'false'})).status,400);
 assert.equal((await run('member',{...change,scope:'public'})).status,400);
 assert.equal((await run('member',change,'RESIDENTE')).status,403);
 const r=await run('member',change);
 assert.equal(r.notes[0].pending,false);
 assert.equal(r.notes[0].text,n.text);
 assert.equal((await run('resident',{})).notes.length,0);
 assert.equal((await run('other-admin',{})).notes[0].pending,false);
 assert.equal((await run('member',{...change,pending:true})).notes[0].pending,true);
});

test('Alertas de hoje até D+3 e só pendentes anteriores, inclusive além de três meses',async()=>{
 const date=localDateKey(),data={date,action:'alerts'};
 const days=[-400,-2,-1,0,1,2,3,4].map(offset=>{
  const d=shiftDateKey(date,offset);
  const notes=['personal','management','public'].flatMap(scope=>[false,true].map(pending=>({
   scope,pending,uid:'member',sigla:'AB',text:'Teste',id:crypto.randomUUID(),at:1
  })));
  return {date:d,pendingDate:d,notes};
 });
 const {run}=fixture(days);
 for(const [uid,scopes] of [['resident',['public']],['member',['personal','public']],['one',['management','public']],['other-admin',['personal','management','public']]]){
  const r=await run(uid,data);
  assert.equal(r.status,200);
  for(const d of days){
   const notes=r.notes.filter(n=>n.date===d.date);
   assert.equal(notes.length,d.date>r.through?0:scopes.length*(d.date<date?1:2));
   assert.ok(notes.every(n=>scopes.includes(n.scope)&&(d.date>=date||n.pending)));
  }
 }
 assert.equal((await run('member',{...data,cursor:date})).status,400);
 assert.equal((await run('member',{...data,date:shiftDateKey(date,1)})).status,400);
});

test('Paginação não duplica a janela nem as pendências antigas',async()=>{
 const date=localDateKey();
 const days=Array.from({length:20},(_,i)=>{
  const d=shiftDateKey(date,i-16);
  return {date:d,pendingDate:d,notes:[{pending:true,scope:'public',sigla:'AB',uid:'member',text:'Teste'}]};
 });
 const {run}=fixture(days);
 const r=await readReminderAlerts('resident',date,(uid,input)=>run(uid,input));
 assert.equal(r.notes.length,20);
 assert.equal(new Set(r.notes.map(n=>n.date)).size,20);
});
