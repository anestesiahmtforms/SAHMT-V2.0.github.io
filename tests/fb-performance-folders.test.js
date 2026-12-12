import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {projectFbPerformance} from '../fb-performance/domain.js';
import {readFileSync} from 'node:fs';
import {createFbPerformanceWorker} from '../worker-fb-performance/worker.js';
import {encodeFields} from '../worker-training/firestore.js';

test('FB administrator reads performance across disabled dependencies',async()=>{
 const worker=createFbPerformanceWorker({
  verifyIdentity:async()=>({uid:'admin',email:'admin@example.test'}),
  getStore:()=>({get:async collection=>{
   if(collection==='users')return {uid:'admin',email:'admin@example.test',active:true,access:true,role:'administrador_app'};
   if(collection==='fbPerformanceRuntime')return {enabled:true,projectId:'sahmt-gestao-5ae66',schemaVersion:1,mode:'FB_ONLY',effectiveFrom:'2026-01-01'};
   if(collection==='fbPerformanceReference')return {status:'CONFIRMED',revision:1,maxPerformance:3};
   if(collection==='fbPerformanceSummaries')return {revision:1,total:3};
   assert.fail('Unexpected policy or content read '+collection);
  },list:async()=>[]})
 });
 const request=new Request('https://test.invalid/v1/fb-performance',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'GET_PERFORMANCE',input:{subjectUid:'admin'}})});
 const response=await worker.fetch(request,{FB_PERFORMANCE_ENABLED:'true'});
 assert.equal(response.status,200);
 assert.equal((await response.json()).summary.performanceTotal,3);
});

const policies=[
 {global:{schemaVersion:1,revision:1,disabled:['desempenho/fb']},training:null},
 {global:{schemaVersion:1,revision:1,disabled:['gestao/area-gestao-da-qualidade']},training:null},
 {global:null,training:{version:1,disabled:['["Protocolos"]']}}
];
for(const [index,policy] of policies.entries())test('FB aggregate stops before content for disabled dependency '+index,async()=>{
 const reads=[];
 const worker=createFbPerformanceWorker({
  verifyIdentity:async()=>({uid:'member',email:'member@example.test'}),
  getStore:()=>({get:async collection=>{
   reads.push(collection);
   if(collection==='users')return {uid:'member',email:'member@example.test',active:true,access:true};
   if(collection==='runtimePolicy')return policy.global;
   if(collection==='htmlTrainingSettings')return policy.training;
   assert.fail('Unexpected content read '+collection);
  }})
 });
 const request=new Request('https://test.invalid/v1/fb-performance',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'GET_PERFORMANCE',input:{subjectUid:'member'}})});
 const response=await worker.fetch(request,{FB_PERFORMANCE_ENABLED:'true'});
 assert.equal(response.status,403);
 assert.equal((await response.json()).code,'FB_PERFORMANCE_FOLDER_DISABLED');
 assert.ok(reads.every(collection=>['users','runtimePolicy','htmlTrainingSettings'].includes(collection)));

 const context=vm.createContext({});
 vm.runInContext(readFileSync(new URL('../apps-script-fb/FbPerformance.gs',import.meta.url),'utf8'),context);
 context.fbPerformanceHttp_=path=>{
  const data=path==='/runtimePolicy/folders'?policy.global:path==='/htmlTrainingSettings/folders'?policy.training:assert.fail('Unexpected Apps Script content read');
  return data===null?null:{fields:encodeFields(data)};
 };
 assert.throws(()=>context.fbPerformanceRead_('evaluationAwards',100),/FB_FOLDER_DISABLED/);
});

function fbCycle(records){
 const requests=[],commits=[],ctx=vm.createContext({
  Session:{getEffectiveUser:()=>({getEmail:()=>'anestesiahmtforms2@gmail.com'})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  FbPerformanceDomain:{projectFbPerformance}
 });
 vm.runInContext(readFileSync(new URL('../apps-script-fb/FbPerformance.gs',import.meta.url),'utf8'),ctx);
 ctx.fbPerformanceHttp_=(path,body)=>{
  if(path==='/runtimePolicy/folders'||path==='/htmlTrainingSettings/folders'||path==='/fbPerformanceReference/team')return null;
  if(path==='/fbPerformanceRuntime/current')return {fields:encodeFields({enabled:true,projectId:'sahmt-gestao-5ae66',mode:'FB_ONLY',effectiveFrom:'2026-01-01'})};
  if(path===':commit'){commits.push(body);return {}}
  assert.equal(path,':runQuery');requests.push(body);
  const q=body.structuredQuery,collection=q.from[0].collectionId;
  const prefix='projects/sahmt-gestao-5ae66/databases/(default)/documents/'+collection+'/';
  let rows=records[collection]||[];
  if(q.where){
   const f=q.where.fieldFilter;
   assert.equal(f.op,'IN');assert.equal(f.field.fieldPath,'__name__');
   const refs=f.value.arrayValue.values.map(v=>v.referenceValue);
   assert.ok(refs.length>0&&refs.length<=10&&refs.every(r=>r.startsWith(prefix)));
   rows=rows.filter(r=>refs.includes(prefix+r.id));
  }
  return rows.map(({id,...data})=>({document:{name:prefix+id,fields:encodeFields(data)}}));
 };
 const result=ctx.executarDesempenhoFbV1();
 return {requests,commits,result,queries:c=>requests.filter(r=>r.structuredQuery.from[0].collectionId===c)};
}
test('FB skips unused reference collections and pins all reads to one snapshot',()=>{
 const run=fbCycle({});
 for(const name of ['htmlTrainings','evaluationFormConfigs','scores'])assert.equal(run.queries(name).length,0);
 assert.equal(new Set(run.requests.map(r=>r.readTime)).size,1);
 assert.equal(run.result.awards,0);
});
test('FB reads only distinct referenced training IDs across batches and ignores missing catalog entries',()=>{
 const at=Date.parse('2026-02-01'),htmlTrainings=Array.from({length:13},(_,i)=>({id:'t'+i}));
 const htmlTrainingStates=htmlTrainings.slice(0,12).map(({id})=>({id,uid:'member',trainingId:id,version:1,attempts:[{acknowledgedAt:at,completedAt:at,score:2}]}));
 htmlTrainingStates.push({id:'dup',trainingId:'t0'},{id:'missing',trainingId:'unknown'},{id:'bad',trainingId:'x/y'});
 const run=fbCycle({htmlTrainings,htmlTrainingStates,users:[{id:'member',uid:'member',active:true,access:true}]});
 assert.equal(run.queries('htmlTrainings').length,2);
 assert.equal(run.result.awards,24);
 assert.equal(run.commits.at(-1).writes[0].update.fields.maxPerformance.integerValue,'36');
});
test('FB keeps original form and score evidence after corrections and preserves approved suggestions',()=>{
 const at=Date.parse('2026-02-01'),base={uid:'member',category:'PERFORMANCE',version:1,awardVersion:1,creditScopeId:'scope',points:2,createdAt:at};
 const originals=[
  {...base,id:'a',activityId:'form',sourceType:'GOOGLE_FORM',modality:'TEST',sourceId:'r',evidence:{formId:'form',responseId:'r'}},
  {...base,id:'b',activityId:'task',sourceType:'VALIDATED_FB_SCORE',modality:'MANAGEMENT_TASK',sourceId:'s',evidence:{sourceProjectId:'sahmt-gestao-5ae66',scoreId:'s'}},
  {...base,id:'c',activityId:'suggestion',sourceType:'SUGGESTION_REVIEW',modality:'SUGGESTION',sourceId:'p',approvedByUid:'other'}
 ];
 const run=fbCycle({
  evaluationLedger:originals.map(r=>({...r,awardId:r.id})),
  evaluationAwards:originals.map(({sourceId,evidence,...r})=>({...r,sourceType:'ADMIN_CORRECTION',awardVersion:2,points:1})),
  evaluationFormConfigs:['form','suggestion','unused'].map(id=>({id,creditScopeId:'scope',version:1})),
  evaluationParticipations:[{...base,id:'r1',activityId:'form',responseId:'r',submittedAt:at},{...base,id:'p',activityId:'suggestion',status:'APPROVED',submittedAt:at}],
  scores:[{id:'s',uid:'member',originProjectId:'sahmt-gestao-5ae66',sourceType:'MANAGEMENT_TASK_COMPLETION',ruleId:'management-task-completion-v1',points:2,createdAt:at}]
 });
 assert.equal(run.result.awards,3);
 for(const c of ['scores','evaluationFormConfigs'])assert.ok(run.queries(c)[0].structuredQuery.where);
});

test('FB keeps the bounded catalog scan for more than sixty distinct references',()=>{
 const records=Array.from({length:61},(_,i)=>({id:'s'+i,trainingId:'course'+i}));
 const run=fbCycle({htmlTrainingStates:records});
 const queries=run.queries('htmlTrainings');
 assert.equal(queries.length,1);
 assert.equal(queries[0].structuredQuery.where,undefined);
 assert.equal(queries[0].structuredQuery.limit,501);
});
test('FB stops when a folder closes between reference batches and retains the collection limits',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('../apps-script-fb/FbPerformance.gs',import.meta.url),'utf8'),ctx);
 let queries=0;
 ctx.fbPerformanceHttp_=path=>{
  if(path==='/runtimePolicy/folders'&&queries>0)return {fields:encodeFields({schemaVersion:1,revision:1,disabled:['desempenho']})};
  if(path!==':runQuery')return null;
  queries++;
  return [{document:{name:'projects/fb/databases/(default)/documents/htmlTrainings/a'}}];
 };
 const refs=Array.from({length:11},(_,i)=>'t'+i);
 assert.throws(()=>ctx.fbPerformanceRead_('users',400,'stamp',refs),/FB_REFERENCE_SCOPE_DENIED/);
 assert.throws(()=>ctx.fbPerformanceRead_('htmlTrainings',500,'stamp',refs),/FB_FOLDER_DISABLED/);
 assert.equal(queries,1);
 queries=0;
 assert.throws(()=>ctx.fbPerformanceRead_('htmlTrainings',0,'stamp',['a']),/FB_BOUNDED_READ_EXCEEDED/);
});
