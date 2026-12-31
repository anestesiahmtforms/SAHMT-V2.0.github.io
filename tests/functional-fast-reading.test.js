import test from 'node:test';
import assert from 'node:assert/strict';
import {readActivity,activityStore} from '../worker-fi-control/activity-reading.js';
import {generateKeyPairSync} from 'node:crypto';
import {createFiServiceToken} from '../worker-fi-control/identity.js';
import {serviceToken} from '../worker-communication/google.js';
import {FF} from '../communication/domain.js';

test('ranking reuses only completed service grants for the same project, key and scope',async()=>{
 const key=()=>generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
 const first=key(),next=key();
 for(const station of ['FF','FI']){
  let calls=0,time=Date.now();
  const fetchImpl=async()=>Response.json({access_token:'grant-'+(++calls),expires_in:3600});
  const project=station==='FF'?FF.projectId:'sahmt-operacional-fi';
  const issue=(private_key,ranking=true,other=false)=>{
   const credentials={project_id:project,client_email:(station==='FF'?'communication-worker':'fi-control-worker')+'@'+project+'.iam.gserviceaccount.com',private_key};
   return station==='FF'?serviceToken(credentials,fetchImpl,{ranking,history:other})():
    createFiServiceToken({credentials,fetchImpl,ranking,now:()=>time,scope:other?'https://www.googleapis.com/auth/identitytoolkit':undefined})();
  };
  assert.equal(await issue(first),'grant-1');
  assert.equal(await issue(first),'grant-1');
  assert.equal(await issue(first,false),'grant-2');
  assert.equal(await issue(first,true,true),'grant-3');
  if(station==='FI'){
   const control=()=>createFiServiceToken({credentials:{project_id:project,client_email:'fi-control-worker@'+project+'.iam.gserviceaccount.com',private_key:first},fetchImpl,control:true,now:()=>time})();
   assert.equal(await control(),'grant-4');
   assert.equal(await control(),'grant-4');
   assert.equal(await issue(first),'grant-1');
   time+=600001;
   assert.equal(await control(),'grant-5');
   assert.equal(await issue(next),'grant-6');
   continue;
  }
  assert.equal(await issue(next),'grant-4');

 }
});
const actor={uid:'tester',email:'test@example.org',profile:{active:true,access:true}};
test('FI · nomes da classificação vêm do cadastro ativo, sem acessar mensagens ou revelar e-mails',async()=>{
 const {institutionalAssignmentKey}=await import('../src/institutional-group.js');
 const assignment=async(uid,kind)=>({uid,email:uid+'@example.org',id:await institutionalAssignmentKey(uid+'@example.org'),
  schemaVersion:1,identityStatus:'LINKED',memberCategories:[kind]});
 const rows=await Promise.all(['a','inactive','revoked'].map(uid=>assignment(uid,'EFETIVO')));
 const people={get:async()=>({...await assignment('tester','EFETIVO'),email:actor.email}),list:async()=>rows};
 const profiles={getMany:async keys=>keys.map(([,uid])=>({uid,email:uid+'@example.org',displayName:'Equipe',
  active:uid!=='inactive',access:uid!=='revoked'}))};
 const input={group:'team',directory:true};
 const result=await readActivity(actor,input,people,null,profiles);
 assert.deepEqual(result.people,[{uid:'a',name:'Equipe',institutionalGroup:'team'}]);
 await assert.rejects(readActivity(actor,{...input,subjectUid:'a'},people,null,profiles),/INVALID/);
 people.get=async()=>({...await assignment('tester','RESIDENTE'),email:actor.email});
 await assert.rejects(readActivity(actor,input,people,null,profiles),/DENIED/);
});
const member={uid:actor.uid,institutionalGroup:'team',updatedAt:1,total:10};
function fixture(age=0){
 const requests=[];
 const runtime={updatedAt:1,teamRows:JSON.stringify([member]),teamView:JSON.stringify({at:Date.now()-age,
  rankingMonitor:{cutoff:1,checkedAt:Date.now()},totals:[],rules:[]})};
 const records={'functionalPerformanceRuntime/current':runtime,'functionalPerformance/tester':member,
  'functionalActivityDetails/tester':{updatedAt:1,sections:[]}};
 const db={documents:async paths=>{requests.push(...paths);return paths.map(path=>records[path]);}};
 const people={get:async name=>{requests.push(name);return {uid:actor.uid,email:actor.email,identityStatus:'LINKED',schemaVersion:1,memberCategories:['EFETIVO']};}};
 const read=input=>readActivity(actor,{group:'team',...input},people,db);
 return {read,requests,runtime,records};
}
test('ANE validates a current summary without returning other participants or reading their totals',async()=>{
 const {read,requests,runtime}=fixture();
 const view=JSON.parse(runtime.teamView);view.rankingMonitor.stage='ok';runtime.teamView=JSON.stringify(view);
 assert.deepEqual(await read({summaryAt:view.at}),{code:'ANE_CURRENT',group:'team',uid:actor.uid,cutoff:1});
 assert.deepEqual(requests,['userCategories','functionalPerformanceRuntime/current']);
 await assert.rejects(read({summaryAt:view.at,subjectUid:'tester'}));
 await assert.rejects(read({summaryAt:-1}));
});
test('Checklist confirmado entra no histórico e na soma uma só vez, inclusive enquanto a FK consolida',async()=>{
 const {runtime,records}=fixture();
 const people={get:async()=>({uid:actor.uid,email:actor.email,identityStatus:'LINKED',schemaVersion:1,memberCategories:['EFETIVO']})};
 const db={documents:async paths=>paths.map(p=>records[p]),
  liveTotals:async ids=>ids.map(uid=>({uid,cents:75})),
  checklistSince:async()=>[{uid:'tester',day:'2026-12-23',delta:1,createdAt:2},{uid:'other',day:'2026-12-23',delta:2,createdAt:2}]};
 const read=subjectUid=>readActivity(actor,{group:'team',subjectUid},people,db);
 const first=await read();
 assert.equal(first.rows[0].total,11);
 assert.equal(first.totals[0].cents,75);
 const detail=await read('tester');
 assert.equal(detail.sections[0].entries.length,1);
 assert.equal(detail.sections[0].entries[0].points,1);
 runtime.updatedAt=2;
 runtime.teamRows=JSON.stringify([{...member,total:11,updatedAt:2}]);
 const view=JSON.parse(runtime.teamView);
 view.rankingMonitor.cutoff=2;
 runtime.teamView=JSON.stringify(view);
 records['functionalPerformance/tester']={...member,total:11,updatedAt:2};
 records['functionalActivityDetails/tester']={updatedAt:2,sections:detail.sections};
 assert.equal((await read()).rows[0].total,11);
 assert.equal((await read('tester')).sections.length,1);
});
test('team uses a single FK read plus FA affiliation, never reads individual data',async()=>{
 const {requests,read}=fixture();
 const result=await read();
 assert.deepEqual(requests,['userCategories','functionalPerformanceRuntime/current']);
 assert.deepEqual(result.rows,[member]);assert.equal(result.refreshNeeded,false);
 assert.equal(result.canInspectAllActivityScores,false);
});
test('one FK document for each group, with no totals or access to statements from another group',async()=>{
 for(const [group,category] of [['team','EFETIVO'],['resident','RESIDENTE'],['substitute','SUBSTITUTO']]){
  const {runtime,records}=fixture(),calls=[];
  runtime[group+'Rows']=JSON.stringify([{...member,institutionalGroup:group}]);
  runtime.rankingView=JSON.stringify({...JSON.parse(runtime.teamView),totals:[{uid:actor.uid,cents:300},{uid:'other',cents:400}]});
  let batches=0;
  const db={documents:async paths=>{batches++;calls.push(...paths);return paths.map(p=>records[p]);}};
  const people={get:async()=>({uid:actor.uid,email:actor.email,identityStatus:'LINKED',schemaVersion:1,memberCategories:[category]})};
  const read=input=>readActivity(actor,{group,...input},people,db);
  const result=await read();
  assert.equal(result.group,group);
  assert.deepEqual(result.totals,[{uid:actor.uid,cents:300}]);
  assert.deepEqual(calls,['functionalPerformanceRuntime/current']);
  await assert.rejects(read({subjectUid:'other'}),/DENIED/);
  if(group!=='team')await assert.rejects(read({group:'team'}),/DENIED/);
  assert.equal(calls.length,1);
  records['functionalPerformance/tester']={...member,institutionalGroup:group};
  assert.equal((await read({subjectUid:actor.uid})).code,'FK_ACTIVITY_DETAILS');
  assert.equal(calls.length,4);
  assert.equal(batches,2);
  runtime[group+'Rows']=JSON.stringify([{...member,institutionalGroup:'wrong'}]);
  assert.equal((await read()).code,'FK_ACTIVITY_RELOAD');
 }
});

test('an administrator opening a different member still verifies membership before reading private entries',async()=>{
 const admin={...actor,email:'wx2064@gmail.com',profile:{...actor.profile,role:'administrador_app'}};
 const batches=[];
 const db={documents:async paths=>{batches.push(paths);return [{updatedAt:1},{...member,uid:'another'}];}};
 await assert.rejects(readActivity(admin,{group:'resident',subjectUid:'another'},null,db),/DENIED/);
 assert.deepEqual(batches,[['functionalPerformanceRuntime/current','functionalPerformance/another']]);
});

test('stale list requests revalidation and mixed batches are never served',async()=>{
 const {read,runtime}=fixture(910000);
 assert.equal((await read()).refreshNeeded,true);
 runtime.updatedAt=2;
 assert.equal((await read()).code,'FK_ACTIVITY_RELOAD');
});
test('private statement keeps the three FK reads and rejects another person before reading',async()=>{
 const {requests,read,records}=fixture();
 await assert.rejects(read({subjectUid:'other'}),/DENIED/);
 assert.equal(requests.length,0);
 assert.deepEqual((await read({subjectUid:'tester'})).sections,[]);
 assert.equal(requests.length,4);
 records['functionalActivityDetails/tester'].updatedAt=3;
 await assert.rejects(read({subjectUid:'tester'}),/UNAVAILABLE/);
});
test('batchGet is read-only and restores document order, including missing entries',async()=>{
 const db=activityStore(async(url,{body,redirect})=>{
  assert.equal(redirect,'manual');
  assert.match(url,/:batchGet$/);
  const {documents}=JSON.parse(body);
  return Response.json([{missing:documents[1]},{found:{name:documents[0],fields:{total:{integerValue:'1'}}}}]);
 },async()=>'fixture');
 assert.deepEqual(await db.documents(['a/b','a/c']),[{total:1},null]);
});

import {createStore} from '../worker-communication/store.js';
test('FF ranking reserves its two quota records once, even if batchGet returns them reversed',async()=>{
 const methods=[];
 const store=createStore({getToken:async()=>'fixture',fetchImpl:async(url,{body})=>{
  const request=JSON.parse(body);
  methods.push(url.split(':').pop());
  if(url.endsWith(':batchGet')){
   assert.deepEqual(request.newTransaction,{readWrite:{}});
   assert.equal(request.documents.length,2);
   return Response.json([{transaction:'tx'},{missing:request.documents[1]},{found:{name:request.documents[0],fields:{requests:{integerValue:'9'}}}}]);
  }
  assert.equal(request.transaction,'tx');assert.equal(request.writes.length,2);
  return Response.json({});
 }});
 await store.transaction(async tx=>{
  const usage=await tx.get('communicationBudgets','day');
  assert.equal(usage.requests,9);
  assert.equal(await tx.get('communicationRateLimits','key'),null);
  tx.set('communicationBudgets','day',{requests:10});
  tx.set('communicationRateLimits','key',{count:1});
 },{day:'day',key:'key'});
 assert.deepEqual(methods,['batchGet','commit']);
});

test('Current live totals do not force a second batch until the published view ages',async()=>{
 const {runtime,records}=fixture();
 const view=JSON.parse(runtime.teamView);
 view.rankingMonitor.stage='ok';
 const db={documents:async paths=>paths.map(p=>records[p]),liveTotals:async ids=>ids.map(uid=>({uid,cents:250}))};
 const admin={...actor,email:'wx2064@gmail.com',profile:{...actor.profile,role:'administrador_app'}};
 const read=()=>{runtime.teamView=JSON.stringify(view);return readActivity(admin,{group:'team'},{},db);};
 const fresh=await read();
 assert.equal(fresh.refreshNeeded,false);
 assert.equal(fresh.totals[0].cents,250);
 view.rankingMonitor.stage='waiting';
 assert.equal((await read()).refreshNeeded,true);
 view.rankingMonitor.stage='ok';
 view.at-=61000;
 assert.equal((await read()).refreshNeeded,true);
});
