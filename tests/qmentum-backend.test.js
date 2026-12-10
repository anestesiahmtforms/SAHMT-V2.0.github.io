import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const wrapper=readFileSync(new URL('../apps-script-v2/QmentumQuarterly.gs',import.meta.url),'utf8');
const write=readFileSync(new URL('../apps-script-v2/QmentumWrite.gs',import.meta.url),'utf8');
const core=readFileSync(new URL('../apps-script-v2/QmentumCore.gs',import.meta.url),'utf8');
const team=readFileSync(new URL('../apps-script-v2/QmentumTeamAnalysis.gs',import.meta.url),'utf8');
test('Apps Script starts disabled, with no trigger or external call on file loading or disabled execution',()=>{
 let calls=0;const context=vm.createContext({Intl,URL,Date,Map,Set,TextEncoder,SAHMT_V2_CONFIG:{projectId:'sahmt-17a16',databaseId:'(default)'},sahmtV2Properties_:()=>({getProperty:()=>null}),UrlFetchApp:{fetch:()=>{calls++;throw Error('NO_NETWORK');}}});
 vm.runInContext(core+'\n'+wrapper,context);
 for(const name of ['reconciliarAnalisesQmentumV1','processarFilaQmentumV1','executarCicloQmentumV1'])assert.equal(context[name]().code,'QMENTUM_QUARTERLY_DISABLED');
 assert.equal(calls,0);
});
test('human review stays gated by FC config and needs no external AI, key or scheduler',()=>{
 for(const enabled of [false,true]){let queries=0;const c=vm.createContext({Date,QMENTUM_DATA_PROJECT_:'indicadores---sahmt',SAHMT_V2_CONFIG:{projectId:'sahmt-17a16',databaseId:'(default)'},sahmtV2Properties_:()=>({getProperty:()=>null}),LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},firestoreRequest_:()=>{queries++;return[];},UrlFetchApp:{fetch:()=>{throw Error('EXTERNAL_AI_FORBIDDEN');}}});vm.runInContext(wrapper,c);c.qmServerGet_=()=>({enabled});const r=c.validarRevisoesQmentumV1();assert.equal(r.code,enabled?'QMENTUM_REVIEWS_VALIDATED':'QMENTUM_CONFIG_REQUIRED');assert.equal(queries,enabled?1:0);}
 const code=readFileSync(new URL('../apps-script-v2/FormsEvaluation.gs',import.meta.url),'utf8');
 assert.doesNotMatch(code,/function reconciliarAvaliacaoSahmtV2\s*\(/);
});
test('human approval still requires a pending request, fresh grant and current factual signature',()=>{
 for(const scenario of ['APPROVE','REVOKED','STALE','DISABLED','UNIT_INACTIVE']){
  const commits=[],signature='b'.repeat(64),id='a'.repeat(64),actor='synthetic-admin',request={id:'synthetic-request',analysisId:id,unitId:'sahmt',signature,actorUid:actor,reason:'Revisão humana expressa dos dados.'};let gates=0;
  const c=vm.createContext({Date,QMENTUM_DATA_PROJECT_:'indicadores---sahmt',SAHMT_V2_CONFIG:{projectId:'sahmt-17a16',databaseId:'(default)'},sahmtV2Properties_:()=>({getProperty:()=>null}),LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},firestoreRequest_:()=>[{document:request}],evaluationDocument_:d=>d,UrlFetchApp:{fetch:()=>{throw Error('AI_FORBIDDEN');}},sha256Hex_:x=>x,QmentumCore:{analysisInputSignature:()=>scenario==='STALE'?'c'.repeat(64):signature}});vm.runInContext(wrapper,c);
  c.qmServerGet_=path=>{const meta={_name:path,_updateTime:'synthetic-t1'};if(path==='qmentumConfig/current')return{...meta,enabled:scenario!=='DISABLED'||++gates===1};if(path.startsWith('users/'))return{...meta,uid:actor,active:true,access:true};if(path.startsWith('qmentumAccess/'))return{...meta,uid:actor,active:scenario!=='REVOKED',role:'manager',units:['sahmt']};if(path==='qmentumUnits/sahmt')return{...meta,unitId:'sahmt',active:scenario!=='UNIT_INACTIVE'};return{...meta,id,signature,year:2026,quarter:1,status:'GENERATED_PENDING_REVIEW',reviewed:false};};
  vm.runInContext(write.replace("const QMENTUM_DATA_PROJECT_='indicadores---sahmt';",''),c);
  const originalRead=c.qmServerGet_;
  c.qmServerGet_=path=>path.startsWith('qmentumScoreEvents/')?null:originalRead(path);
  c.qmServerFacts_=()=>({facts:{},rows:[]});c.qmServerWrite_=(path,data)=>({path,data});c.qmServerCommit_=writes=>commits.push(writes);
  const result=c.validarRevisoesQmentumV1();assert.equal(result.reviewed,scenario==='APPROVE'?1:0);
  if(scenario==='APPROVE'){assert.equal(commits.length,1);assert.equal(commits[0][0].data.status,'REVIEWED');assert.equal(commits[0][0].data.reviewedBy,actor);assert.ok(commits[0].some(w=>w.verify==='users/'+actor));assert.ok(commits[0].some(w=>w.verify==='qmentumUnits/sahmt'));assert.equal(commits[0].filter(w=>w.currentDocument?.exists===false).length,6);}
  else if(scenario==='DISABLED')assert.equal(commits.length,0);
  else{assert.equal(commits.length,1);assert.equal(commits[0][0].path,'qmentumAnalysisReviewRequests/'+request.id);assert.equal(commits[0][0].data.status,scenario==='STALE'?'OBSOLETE':'REJECTED');}
 }
});
test('backend rejects a different database before any write',()=>{
 for(const config of [{projectId:'sahmt-17a16',databaseId:'named'},{projectId:'indicadores---sahmt',databaseId:'named'}]){
  const c=vm.createContext({SAHMT_V2_CONFIG:config});vm.runInContext(core+'\n'+wrapper,c);assert.throws(()=>c.qmServerConfig_(),/FC_REQUIRED/);
 }
});
test('generated V8 core contains the same deterministic 18-indicator calculator',()=>{
 const c=vm.createContext({Intl,Date,Map,Set});vm.runInContext(core,c);assert.equal(typeof c.QmentumCore.calculateMonth,'function');assert.equal(typeof c.QmentumCore.quarterlyPlan,'function');
 assert.equal(c.QmentumCore.saoPauloPeriod(Date.parse('2027-01-01T01:00:00Z')).year,2026);
});
test('new team generation persists the adopted reference without changing source facts',()=>{
 const result={N:3,D:100,ratio:.03,status:'VALID',target:.95,targetValidated:true,targetSource:'WORKSHEET'};
 const facts={indicatorId:'QM05',year:2026,quarter:3,months:[7,8,9].map(month=>({month,result:{...result}})),
  aggregate:{...result,N:9,D:300},previous:null,comparison:null};
 const before=structuredClone(facts),writes=[];
 const c=vm.createContext({Intl,Date,Map,Set,sha256Hex_:()=> 'synthetic-directory'});
 vm.runInContext(core+'\n'+team,c);
 c.qmServerFacts_=()=>({facts,rows:[]});
 c.qmServerUrl_=suffix=>'https://firestore.googleapis.com/v1/projects/synthetic/databases/(default)/documents'+suffix;
 const unit={unitId:'synthetic-unit',active:true,name:'Unidade sintética',_name:'units/synthetic',_updateTime:'t1'};
 c.qmServerGet_=path=>path==='qmentumUnits/synthetic-unit'?unit:null;
 c.qmTeamRoster_=()=>({uids:['synthetic-admin'],guards:[]});
 c.qmServerWrite_=(path,data)=>({path,data});
 c.qmServerCommit_=items=>writes.push(...items);
 c.qmServerClean_=value=>({...value});
 const profile={uid:'synthetic-admin',role:'administrador_app',_name:'users/admin',_updateTime:'t1'};
 const grant={uid:'synthetic-admin',active:true,role:'manager',units:['synthetic-unit'],_name:'access/admin',_updateTime:'t1'};
 const config={teamAnalysisEnabled:true,_name:'config/current',_updateTime:'t1'};
 const request={status:'PENDING',payload:{unitId:'synthetic-unit',indicatorId:'QM05',year:2026,quarter:3,command:'GENERATE'}};
 assert.equal(c.qmWriteTeamAnalysis_('synthetic-request',request,'synthetic-admin',profile,grant,config),1);
 const saved=writes.find(write=>write.path?.endsWith('/private/state')).data;
 assert.equal(saved.meta.target,.03);
 assert.equal(saved.meta.targetInclusive,false);
 assert.ok(saved.meta.reference,'a referência usada deve ser armazenada com a análise');
 assert.equal(saved.meta.reference.referenceVersion,'international-targets-2026-12-07');
 assert.equal(saved.meta.reference.adoptedOn,'2026-12-07');
 assert.equal(saved.meta.reference.targetInclusive,false);
 assert.ok(saved.meta.reference.sources.some(source=>source.url.includes('DossieValor2025')));
 assert.match(saved.analysis.analysis,/inferior a 3,00% \(não atingida\)/);
 const publicView=writes.find(write=>write.path==='qmentumUnits/synthetic-unit/teamAnalyses/2026_3_QM05').data;
 assert.deepEqual(publicView.meta,saved.meta);
 assert.deepEqual(facts,before);
});

test('confirming the selected action records its administrative source in the same commit',()=>{
 const commits=[],base='qmentumUnits/sahmt/teamAnalyses/2026_4_QM01',description='Verificar a completude dos registros';
 const seed={version:2,phase:'TALLY',_name:base+'/private/state',_updateTime:'1'};
 const c=vm.createContext({Date,sha256Hex_:()=> 'stable-key',QMENTUM_DATA_PROJECT_:'indicadores---sahmt',
  QmentumCore:{applyTeamOperation:()=>({state:{version:3,phase:'ACTION_PENDING',choices:{action:{text:description}},
   action:{deadline:'2026-12-20'},meta:{}},scores:[]}),projectTeamState:()=>({publicView:{},management:{}})}});
 vm.runInContext(team,c);
 c.qmServerGet_=path=>path==='qmentumUnits/sahmt'?{unitId:'sahmt',active:true,_name:path,_updateTime:'1'}:
  path.startsWith('qmentumUnits/sahmt/teamAnalyses')?seed:null;
 c.qmServerClean_=row=>({...row});
 c.qmServerWrite_=(path,data,previous)=>({path,data,previous});
 c.qmServerCommit_=writes=>commits.push(writes);
 const profile={uid:'admin',role:'administrador_app'},grant={uid:'admin',active:true,units:['sahmt'],role:'manager'};
 const payload={unitId:'sahmt',year:2026,quarter:4,indicatorId:'QM01',command:'CONFIRM_TALLY'};
 assert.equal(c.qmWriteTeamAnalysis_('proposal',{status:'PENDING',payload},'admin',profile,grant,{teamAnalysisEnabled:true}),3);
 assert.equal(commits.length,1);
 const proposal=commits[0].find(write=>write.path==='qmentumImprovementActions/stable-key');
 assert.equal(proposal.previous,null);
 assert.equal(proposal.data.description,description);
 assert.equal(proposal.data.dueDate,'2026-12-20');
 assert.ok(commits[0].some(write=>write.path==='qmentumWriteRequests/proposal'&&write.data.status==='CONFIRMED'));
 assert.equal(c.qmWriteTeamAnalysis_('proposal',{status:'CONFIRMED',confirmedVersion:3,payload},'admin',profile,grant,{teamAnalysisEnabled:true}),3);
 assert.equal(commits.length,1);
});
