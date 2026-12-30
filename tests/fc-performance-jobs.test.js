import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../apps-script-fc/PerformanceJobs.gs',import.meta.url),'utf8');
function fixture(rows){const queries=[],writes=[],state={effectiveFrom:new Date('2026-11-01T21:00:00Z')},project='indicadores---sahmt';
 const c=vm.createContext({Date,FC_PERFORMANCE_PROJECT_:project,fcPerformanceRuntime_:()=>state,evaluationGet_:()=>({enabled:true}),evaluationAssertOperator_:()=>{},
  firestoreFilter_:(field,op,value)=>({field,op,value}),evaluationDocumentName_:(col,id)=>`projects/${project}/databases/(default)/documents/${col}/${id}`,
  evaluationQuery_:(...args)=>{queries.push(args);return rows;},evaluationRunTransaction_:fn=>{const p=fn('transaction');writes.push(...p.writes);Object.assign(state,p.writes[0].changes);},evaluationWrite_:(collection,id,changes)=>({collection,id,changes})});
 vm.runInContext(source,c);return{c,state,queries,writes};}
test('FC recovery queries only pending sources after cutoff and rotates a bounded page after failures',()=>{
 const rows=Array.from({length:5},(_,i)=>({id:'row-'+i,createdAt:new Date('2026-11-02T00:00:00Z')})),f=fixture(rows);
 const result=f.c.fcPerformancePendingPage_('occurrenceScoreClaims','PENDING_VALIDATION','occurrenceScanCursor',()=>{throw Error('TEMPORARY');});
 assert.equal(result.pending,5);const q=f.queries[0];assert.equal(q[3],5);assert.equal(q[1][0].value.stringValue,'PENDING_VALIDATION');assert.equal(q[1][1].op,'GREATER_THAN_OR_EQUAL');assert.equal(q[1][1].value.timestampValue,f.state.effectiveFrom.toISOString());
 assert.equal(f.state.occurrenceScanCursor.values[1].referenceValue.endsWith('/row-4'),true);assert.equal(f.state.occurrenceScanCursor.before,false);
 const next=f.state.occurrenceScanCursor;f.c.fcPerformancePendingPage_('occurrenceScoreClaims','PENDING_VALIDATION','occurrenceScanCursor',()=>{});assert.equal(f.queries[1][6],next);
});
test('FC scan resets an exhausted page and does not rewrite an excluded historical source',()=>{
 const f=fixture([{id:'review',createdAt:new Date()}]);f.state.reviewScanCursor={values:[{timestampValue:new Date().toISOString()},{referenceValue:'projects/indicadores---sahmt/databases/(default)/documents/qmentumParticipationReviews/prior'}],before:false};
 const result=f.c.fcPerformancePendingPage_('qmentumParticipationReviews','PENDING','reviewScanCursor',()=>{throw Error('FC_PERFORMANCE_SOURCE_BEFORE_ACTIVATION');});
 assert.equal(result.excluded,1);assert.equal(f.state.reviewScanCursor,null);assert.equal(f.writes.length,1);assert.equal(f.writes[0].collection,'evaluationRuntime');
});

test('the on-demand FC cycle validates and publishes accepted indicator points with the scoring scope',()=>{
 const {c}=fixture([]);
 const events=[];
 let indicatorScoring=false;
 const step=label=>()=>{
  assert.equal(indicatorScoring,true,label);
  events.push(label);
  return {code:'CONFIRMED'};
 };
 Object.assign(c,{
  console:{log:()=>{}},fcRuntimeCode_:()=>null,sahmtV2Properties_:()=>({getProperty:()=> 'true'}),
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
  recuperarPontuacoesOcorrenciasFcV1:()=>({code:'OCCURRENCES_PROCESSED'}),
  fcRunQmentumScoring_:work=>{
   indicatorScoring=true;
   try{return work();}finally{indicatorScoring=false;}
  },
  evaluationAssertOperator_:step('authorize'),
  validarRevisoesQmentumV1:step('reviews'),
  processarParticipacoesQmentumV1:step('participations'),
  evaluationPublishCategorySummary_:step('publish')
 });
 assert.equal(c.executarDesempenhoFcV1().code,'FC_PERFORMANCE_CYCLE');
 assert.deepEqual(events,['authorize','reviews','authorize','participations','publish']);
});

test('FC divides a closed theme window once among distinct authors, including a remainder',()=>{
 const ids=Array.from({length:7},(_,index)=>'10000000-0000-4000-8000-'+String(index+1).padStart(12,'0'));
 const first=new Date('2026-08-31T15:14:00Z'),deadline=Date.parse('2026-11-30T15:14:00Z');
 const reporters=Object.fromEntries(ids.map((id,index)=>['uid-'+index,id]));
 const pool={theme:'ATRASOS',startedAt:first,reporters},id=ids[0],awards=[];
 const docs=new Map([['occurrenceThemePools/'+id,pool]]);
 for(const [uid,reportId] of Object.entries(reporters)){
  docs.set('occurrenceReports/'+reportId,{id:reportId,formId:'F10',anonymous:false,createdAt:first,
   scorePoolId:id,scoreTheme:'ATRASOS',pointsStatus:'POOL_PENDING',pointsClaimed:0});
  docs.set('occurrenceAudit/'+reportId,{reportId,uid,formId:'F10',anonymous:false,createdAt:first});
 }
 const {c}=fixture([]);
 Object.assign(c,{
  evaluationGet_:(collection,id)=>docs.get(collection+'/'+id),
  sha256Hex_:s=>s,
  evaluationApplyAwards_:(changes,options)=>{
   assert.equal(options.verifiedOccurrencePool,true);
   awards.push(...changes);
   return {status:'APPLIED',writes:[]};
  },
  evaluationWrite_:(collection,id,changes,prior,stamps)=>({collection,id,changes,stamps}),
  evaluationRunTransaction_:work=>{
   const plan=work('tx');
   for(const {collection,id,changes,stamps} of plan.writes){
    const row=docs.get(collection+'/'+id);
    Object.assign(row,changes);
    for(const stamp of stamps)row[stamp]=new Date(deadline);
   }
   return plan.result;
  }
 });
 assert.equal(c.fcSettleOccurrenceThemePool_(id,deadline-1),'open');
 assert.equal(awards.length,0);
 assert.equal(c.fcSettleOccurrenceThemePool_(id,deadline),'settled');
 assert.equal(c.fcSettleOccurrenceThemePool_(id,deadline),'settled');
 assert.equal(awards.length,7);
 assert.equal(awards.reduce((sum,item)=>sum+Math.round(item.points*100),0),300);
 assert.deepEqual(awards.map(item=>item.points),[0.43,0.43,0.43,0.43,0.43,0.43,0.42]);
 assert.equal(docs.get('occurrenceReports/'+id).pointsStatus,'VALIDATED');
 assert.equal(pool.settleAt,null);
});

test('as filas FC buscam só a data do cursor e uma fila vazia sem cursor não grava no runtime',()=>{
 const f=fixture([]);
 const result=f.c.fcPerformancePendingPage_('occurrenceScoreClaims','PENDING_VALIDATION','occurrenceScanCursor',assert.fail);
 assert.equal(result.processed,0);assert.deepEqual(Array.from(f.queries[0][4]||[]),['createdAt']);
 assert.equal(f.writes.length,0);
});

import {relayFcPerformance} from '../worker-fc-integration/performance.js';
import {requestFcPerformance} from '../src/fc-performance-demand.js';
test('FC agrupa aberturas passivas sem suprimir alterações ou consultas explícitas',async()=>{
 let calls=0;
 const user={uid:'u',getIdToken:async()=>'test'};
 const auth={currentUser:user,app:{options:{projectId:'indicadores---sahmt'}}};
 const invoke=(passive,access='qmentum')=>requestFcPerformance({auth,uid:'u',access,passive,isCurrent:()=>true,
  endpoint:'https://sahmt-fc-integration.anestesiahmtforms3.workers.dev/v1/performance/refresh',
  fetchImpl:async()=>{calls++;return Response.json({code:'FC_CONFIRMED'});}});
 await Promise.all([invoke(true),invoke(true)]);
 await invoke(true);assert.equal(calls,1);
 await invoke(false);await invoke(false);assert.equal(calls,3);
 await invoke(true,'occurrences');assert.equal(calls,4);
 auth.currentUser={...user};await invoke(true);assert.equal(calls,5);
});
import {randomUUID,createHmac} from 'node:crypto';
const fcUrl='https://sahmt-fc-integration.anestesiahmtforms3.workers.dev/v1/performance/refresh';
const utility={Charset:{UTF_8:'utf8'},getUuid:randomUUID,computeHmacSha256Signature:(text,k)=>createHmac('sha256',k).update(text).digest(),base64EncodeWebSafe:v=>v.toString('base64url')};
function demandFixture(){
 const cache=new Map(),key='x'.repeat(43),fk='b'.repeat(64);
 const c=vm.createContext({Utilities:utility,ospJson_:v=>v,sahmtV2Properties_:()=>({getProperty:k=>k==='FC_DEMAND_FK'?fk:key}),
  LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})}});
 vm.runInContext(source,c);let cycles=0;
 c.executarDesempenhoFcV1=()=>{cycles++;return {code:'FC_PERFORMANCE_CYCLE',summary:{status:'DUPLICATE'}}};
 return {c,key,fk,cycles:()=>cycles,post:contents=>c.fcDemandHttp_({postData:{contents}})};
}
test('authorized FC navigation wakes a bounded cycle once, without client score data or replay',async()=>{
 const f=demandFixture(),uid='member',email='member@example.test';
 let denied=true,posted,released=0;
 const env={OPERATIONAL_SHEETS_HMAC_SECRET:f.key,FC_MODULE_SCRIPT_URL:'https://script.google.com/macros/s/test/exec'};
 const auth={app:{options:{projectId:'indicadores---sahmt'}},currentUser:{uid,getIdToken:async()=>'synthetic'}};
 const fetchImpl=(url,opts)=>relayFcPerformance(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://anestesiahmtforms.github.io'}}),env,{
  verify:async()=>({uid,email}),store:()=>({get:async col=>col==='users'?{uid,email,active:true,access:true}:col==='runtimePolicy'?{schemaVersion:1,revision:1,disabled:denied?['registros']:[]}:null}),
  admitRequest:async()=>({allowed:true,release:async()=>released++}),
  fetchImpl:async(url,opts)=>{assert.ok(url.endsWith('?action=fc-performance-v1'));posted=opts.body;return Response.json(f.post(posted));}
 });
 const refresh=()=>requestFcPerformance({uid,auth,endpoint:fcUrl,access:'occurrences',isCurrent:()=>true,fetchImpl});
 assert.equal(await refresh(),false);assert.equal(f.cycles(),0);denied=false;
 assert.equal(await refresh(),true);assert.equal(released,1);assert.equal(f.cycles(),1);
 assert.equal(f.post(posted).code,'FC_DENIED');
 assert.equal(f.post(JSON.stringify({...JSON.parse(posted),points:10})).code,'FC_DENIED');assert.equal(f.cycles(),1);
 auth.currentUser=null;assert.equal(await refresh(),false);
});
test('FK waits for both sources and refuses stale output if FC is busy or has unfinished scores',async()=>{
 const f=demandFixture(),gateway=await readFile(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');
 const scope={Utilities:utility,PropertiesService:{getScriptProperties:()=>({getProperty:k=>k.endsWith('URL')?'https://script.google.com/macros/s/test/exec':f.fk})},
  UrlFetchApp:{fetchAll:requests=>requests.map((r,i)=>{const result=i?f.post(r.payload):{code:'FB_CONFIRMED'};return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(result)}})}};
 vm.runInNewContext(gateway,scope);
 scope.fkFbPaused_=()=>false;
 assert.ok(scope.fkRefreshSources_()>0);assert.equal(f.cycles(),1);
 for(const result of [{code:'FC_PERFORMANCE_BUSY'},{code:'FC_PERFORMANCE_CYCLE',summary:{status:'CONFIRMED'},occurrences:{pools:{pending:1}}}]){
  f.c.executarDesempenhoFcV1=()=>result;
  assert.throws(()=>scope.fkRefreshSources_(),/FK_PERFORMANCE_FC_PENDING/);
 }
});

test('FC accepts an empty edge stream without accepting caller data',async()=>{
 for(const [body,expected] of [['',401],['{}',400]]){
  const req=new Request(fcUrl,{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','X-FC-Access':'occurrences'},body});
  const res=await relayFcPerformance(req,{},{});assert.equal(res.status,expected);
 }
});
