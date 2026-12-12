import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {watchFbPerformance,readFbPerformance} from '../src/fb-performance-client.js';
import {setOperationalFolderSession} from '../src/operational-folder-runtime.js';
import {FB_PROJECT,projectFbPerformance} from '../fb-performance/domain.js';

function session(t) {
  const user={uid:'reader',email:'reader@example.invalid',emailVerified:true,getIdToken:async()=>'fixture'};
  setOperationalFolderSession({user,status:'signed-in',profile:{uid:user.uid,email:user.email,active:true,access:true,role:'administrador_app'}});
  t.after(()=>setOperationalFolderSession(null));
  return {currentUser:user,app:{options:{projectId:'sahmt-gestao-5ae66'}}};
}

test('leaving the FB report aborts its in-flight HTTP request',async t=>{
  const auth=session(t);
  let signal;
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    signal=options.signal;
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  });
  const stop=watchFbPerformance({auth,subjectUid:'reader',isCurrent:()=>true,onData:assert.fail,onError:assert.fail});
  t.after(stop);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(signal.aborted,false);
  stop();
  assert.equal(signal.aborted,true);
});

test('FB discards a response if the account changed while decoding it',async t=>{
  const auth=session(t);
  const fetchImpl=async()=>({ok:true,json:async()=>{
    auth.currentUser=null;
    return {sourceProjectId:'sahmt-gestao-5ae66',summary:{uid:'reader'},awards:[],ledger:[]};
  }});
  await assert.rejects(readFbPerformance({auth,subjectUid:'reader',fetchImpl}),/FB_PERFORMANCE_SESSION_CHANGED/);
});

test('FB requests only document names for the training catalog and only the required score fields',()=>{
  const context=vm.createContext({});
  vm.runInContext(readFileSync(new URL('../apps-script-fb/FbPerformance.gs',import.meta.url),'utf8'),context);
  const queries=[];
  context.fbPerformanceHttp_=(path,body)=>{
    if(path==='/runtimePolicy/folders'||path==='/htmlTrainingSettings/folders')return null;
    assert.equal(path,':runQuery');
    queries.push(body);
    return [{document:{name:'projects/fb/databases/(default)/documents/htmlTrainings/course'}}];
  };
  const stamp='2026-12-12T00:00:00Z';
  const catalog=context.fbPerformanceRead_('htmlTrainings',500,stamp);
  context.fbPerformanceRead_('scores',10000,stamp);
  assert.throws(()=>context.fbPerformanceRead_('constructor',1,stamp),/FB_COLLECTION_DENIED/);
  assert.equal(queries.length,2);
  assert.equal(queries[0].readTime,stamp);
  assert.equal(queries[0].structuredQuery.limit,501);
  const fields=q=>Array.from(q.structuredQuery.select.fields,x=>x.fieldPath);
  assert.deepEqual(fields(queries[0]),['__name__']);
  assert.deepEqual(fields(queries[1]),['uid','sourceType','ruleId','originProjectId','points','createdAt']);
  const result=projectFbPerformance({effectiveFrom:100,awards:[],configs:[],scores:[],participations:[],ledger:[],
    profiles:[{id:'member',uid:'member',active:true,access:true}],htmlTrainings:catalog,
    htmlStates:[{trainingId:'course',uid:'member',version:1,attempts:[{acknowledgedAt:110,completedAt:120,score:4}]}]});
  assert.equal(result.totals.member,5);
});

test('FB still requires a matching form response and verifies legacy credit by score document ID',()=>{
  const shared={uid:'member',activityId:'form',creditScopeId:'cycle',version:1,category:'PERFORMANCE'};
  const form={...shared,id:'exam',modality:'TEST',sourceType:'GOOGLE_FORM',sourceId:'ref',points:3,evidence:{formId:'form',responseId:'ref'}};
  const legacy={...shared,id:'old',modality:'TRAINING_COMPLETION',sourceType:'VALIDATED_FB_SCORE',sourceId:'s',points:1,
    evidence:{sourceProjectId:FB_PROJECT,scoreId:'s'}};
  const awards=[form,legacy];
  const fixture={effectiveFrom:100,awards,configs:[{id:'form',creditScopeId:'cycle',version:1}],
    scores:[{id:'s',uid:'member',originProjectId:FB_PROJECT,sourceType:'trainingCompletion',ruleId:'training-completion-v1',points:1,createdAt:110}],
    ledger:awards.map(a=>({awardVersion:1,awardId:a.id,category:'PERFORMANCE',createdAt:110})),
    profiles:[{id:'member',uid:'member',active:true,access:true}]};
  const response={...shared,id:'r',responseId:'ref',submittedAt:110};
  assert.equal(projectFbPerformance({...fixture,participations:[response]}).totals.member,4);
  assert.equal(projectFbPerformance({...fixture,participations:[{...response,responseId:'other'}]}).totals.member,1);
  assert.equal(projectFbPerformance({...fixture,participations:[],scores:[]}).totals.member,0);
});

test('FK applies the Central rule in force for the FB attempt, preserving earlier and non-HTML scores',()=>{
  const context=vm.createContext({});
  vm.runInContext(readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8'),context);
  const rules=new Map([['document-exam',[{at:120,points:10},{at:150,points:20}]],['document-read',[{at:120,points:2}]]]);
  const state={trainingId:'demo',uid:'member',version:1,attempts:[
    {acknowledgedAt:110,completedAt:115,score:2,maxScore:5},{acknowledgedAt:122,completedAt:125,score:4,maxScore:5}]};
  const snapshot=projectFbPerformance({effectiveFrom:100,awards:[],configs:[],scores:[],participations:[],ledger:[],
    profiles:[{id:'member',uid:'member',active:true,access:true}],htmlTrainings:[{id:'demo'}],htmlStates:[state]});
  const points=value=>context.fkConfiguredPoints_('FB',{value},{},rules);
  const exam=snapshot.awards.find(a=>a.modality==='TEST');
  assert.equal(points(snapshot.awards.find(a=>a.modality==='ACKNOWLEDGEMENT')),1);
  assert.equal(points(exam),8);
  assert.equal(points({...exam,creditScopeId:'legacy'}),4);
  assert.equal(snapshot.totals.member,5);
});
