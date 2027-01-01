import {participationKey} from '../src/activity-eligibility.js';
import {projectFbPerformance} from '../fb-performance/domain.js';
import {summarizeActivityScore} from '../src/functional-activity-ranking.js';
import {functionalDeploymentConfig} from './helpers/functional-deployment-config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createFunctionalAuthWorker} from '../worker-functional-auth/worker.js';

const source=readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');

test('FK reads the FA authentication key from project settings before contacting Firebase',()=>{
 let key=null,lookup;
 const scope={
  PropertiesService:{getScriptProperties:()=>({getProperty(name){assert.equal(name,'FA_API_KEY');return key;}})},
  UrlFetchApp:{fetch(url){lookup=new URL(url);return {getResponseCode:()=>403};}}
 };
 vm.runInNewContext(source,scope);scope.fkConfig_=functionalDeploymentConfig;
 assert.throws(()=>scope.authorizeFaUser_('x'.repeat(120)),/FK_CONFIG_UNAVAILABLE/);
 assert.equal(lookup,undefined);
 key='fixture + key';
 assert.throws(()=>scope.authorizeFaUser_('x'.repeat(120)),/FK_AUTH_DENIED/);
 assert.equal(lookup.searchParams.get('key'),key);
 assert.doesNotMatch(source,/AIza[0-9A-Za-z_-]{35}/);
});

test('FK loads deployment identities from private settings and rejects missing configuration',()=>{
 let configuration=null;
 const scope={PropertiesService:{getScriptProperties:()=>({getProperty(name){
  assert.equal(name,'FK_DEPLOYMENT_CONFIG');
  return configuration;
 }})}};
 vm.runInNewContext(source,scope);
 assert.throws(()=>scope.fkSetting_('fkProject'),/FK_CONFIG_UNAVAILABLE/);
 configuration=JSON.stringify(functionalDeploymentConfig);
 assert.equal(scope.fkSetting_('fkProject'),'fixture-fk');
 assert.throws(()=>scope.fkSetting_('unknown'),/FK_CONFIG_UNAVAILABLE/);
 assert.equal(scope.fkIsSharedMailbox_('shared6@example.invalid'),true);
 assert.equal(scope.fkIsSharedMailbox_('shared7@example.invalid'),false);
});

test('activity ranking enforces group scope before reading any score document',()=>{
 const scope={};vm.runInNewContext(source,scope);scope.fkConfig_=functionalDeploymentConfig;
 for(const affiliation of ['resident','substitute']){
  scope.authorizeFaUser_=(_token,activityRanking)=>{assert.equal(activityRanking,true);return {uid:'member',affiliation};};
  scope.getFkSnapshotAccessToken_=()=>{throw Error('SCORE_STORE_REACHED');};
  for(const group of ['team','resident','substitute']){
   const error=group===affiliation?/SCORE_STORE_REACHED/:/FK_AUTH_DENIED/;
   assert.throws(()=>scope.readActivityRanking_({group}),error);
   assert.throws(()=>scope.readActivityRanking_({group,subjectUid:'member'}),error);
   assert.throws(()=>scope.readActivityRanking_({group,subjectUid:'other'}),/FK_AUTH_DENIED/);
  }
 }
 scope.authorizeFaUser_=()=>({affiliation:'team'});
 for(const group of ['team','resident','substitute'])
  assert.throws(()=>scope.readActivityRanking_({group}),/SCORE_STORE_REACHED/);
});

test('a single group refresh publishes a private shared catalogue without rereading the roster or returning other totals',()=>{
 for(const group of ['resident','substitute','team']){
  const response=value=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(value)});
  const calls=[],writes=[];
  const scope={Utilities:{newBlob:s=>({getBytes:()=>Buffer.from(s)})}};
  vm.runInNewContext(source,scope);
  scope.fkConfig_=functionalDeploymentConfig;
  scope.authorizeFaUser_=()=>({uid:'own',affiliation:group});
  scope.getFkSnapshotAccessToken_=()=> 'fixture';
  scope.syncChangedScores_=()=>{};
  scope.fkRankingCheckState_=()=>({checkedAt:Date.now()});
  const packed=JSON.stringify([{uid:'own',updatedAt:17,institutionalGroup:group,total:7,obligationCredits:[]}]);
  scope.UrlFetchApp={fetch(url,options){
    if(url.endsWith('/runtimePolicy/scoredParticipation'))return response({fields:{}});
    if(url.endsWith(':commit')){writes.push(...JSON.parse(options.payload).writes);return response({});}
    assert.ok(url.endsWith('/functionalPerformanceRuntime/current'));
    return response({updateTime:'v1',fields:scope.toFirestoreFields_({updatedAt:17,[group+'Rows']:packed})});
   },fetchAll(reqs){return reqs.map(req=>{
    const collection=JSON.parse(req.payload).structuredQuery.from[0].collectionId;
    calls.push(collection);
    return response(collection==='functionalContributionTotals'?['own','other'].map(uid=>({
     document:{name:collection+'/'+uid,fields:scope.toFirestoreFields_({uid,cents:101})}})):[]);
   });}};
  const result=scope.readActivityRanking_({group});
  assert.deepEqual(calls,['functionalScoringRules','functionalContributionTotals']);
  assert.deepEqual(Array.from(result.totals,row=>row.uid),['own']);
  assert.equal(writes.length,1);
  assert.equal(writes[0].currentDocument.updateTime,'v1');
  assert.equal(JSON.parse(writes[0].update.fields.rankingView.stringValue).totals.length,2);
  assert.deepEqual(writes[0].updateMask.fieldPaths,[group+'Rows','rankingView']);
 }
});

test('activity ranking keeps rules reachable across catalogue pages',()=>{
 const requests=[];
 const scope={UrlFetchApp:{fetch(_url,options){
  const structured=options?.payload&&JSON.parse(options.payload).structuredQuery;
  if(!structured)return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({fields:{}})};
  const collection=structured.from[0].collectionId;
  let rows=[];
  if(collection==='functionalScoringRules'){
   requests.push(structured);
   const ids=structured.startAt?['TRAINING-new~2']:Array.from({length:400},(_,i)=>'SURVEY-fixture'+String(i).padStart(3,'0'));
   rows=ids.map(id=>({document:{name:'projects/fixture-fk/databases/(default)/documents/functionalScoringRules/'+id,
    fields:{points:{integerValue:'2'}}}}));
  }
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(rows)};
 }}};
 vm.runInNewContext(source,scope);
 scope.fkConfig_=functionalDeploymentConfig;
 scope.authorizeFaUser_=()=>({uid:'member',affiliation:'team'});
 const credentials=[],batches=[];
 scope.getFkSnapshotAccessToken_=principal=>{credentials.push(principal);return 'fixture-token';};
 scope.UrlFetchApp.fetchAll=items=>{
   batches.push(items.map(r=>JSON.parse(r.payload).structuredQuery.from[0].collectionId));
   return items.map(r=>scope.UrlFetchApp.fetch(r.url,r));
 };
 const result=scope.readActivityRanking_({group:'team'});
 assert.deepEqual(credentials,[functionalDeploymentConfig.reader]);
 assert.deepEqual(Array.from(batches[0]),['functionalScoringRules','functionalContributionTotals','functionalPerformance']);
 assert.equal(batches.length,1);
 assert.deepEqual(requests[0].select.fields.map(f=>f.fieldPath),['points','updatedAt','version','revisions']);
 assert.equal(result.rules.length,401);
 assert.equal(result.rules.at(-1).documentId,'TRAINING-new~2');
 assert.equal(requests[1].startAt.before,false);
 assert.match(requests[1].startAt.values[0].referenceValue,/functionalScoringRules\/SURVEY-fixture399$/);
});

test('ranking history reads more than 400 contributions at a single Firestore snapshot',()=>{
 const readTime='2026-12-11T17:00:00Z';
 const requests=[];
 const response=value=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(value)});
 const scope={UrlFetchApp:{fetch(url,options){
  if(url.endsWith('/runtimePolicy/scoredParticipation'))return response({fields:{}});
  if(url.endsWith('/functionalPerformanceRuntime/current'))return response({fields:{updatedAt:{integerValue:'17'}}});
  if(url.endsWith('/functionalPerformance/member'))return response({fields:{uid:{stringValue:'member'},
   institutionalGroup:{stringValue:'team'},updatedAt:{integerValue:'17'}}});
  if(url.endsWith('/functionalActivityDetails/member'))return response({fields:{updatedAt:{integerValue:'17'},sections:{arrayValue:{values:[]}}}});
  const body=JSON.parse(options.payload);
  requests.push(body);
  assert.equal(body.structuredQuery.where.fieldFilter.value.stringValue,'member');
  const offset=body.structuredQuery.startAt?400:0;
  return response(Array.from({length:offset?5:400},(_,i)=>({readTime,document:{
    name:'projects/fixture-fk/databases/(default)/documents/functionalContributionScores/id-'+(offset+i),
    fields:{source:{stringValue:'occurrences'},title:{stringValue:'Registro '+(offset+i)},cents:{integerValue:'100'}}
  }})));
 }}};
 vm.runInNewContext(source,scope);
 scope.fkConfig_=functionalDeploymentConfig;
 scope.authorizeFaUser_=()=>({uid:'member',affiliation:'team'});
 scope.getFkSnapshotAccessToken_=()=>'fixture-token';
 const batches=[];
 scope.UrlFetchApp.fetchAll=items=>{
   batches.push(Array.from(items,r=>r.url.split('/documents').pop()));
   return items.map(r=>scope.UrlFetchApp.fetch(r.url,r));
 };
 const result=scope.readActivityRanking_({group:'team',subjectUid:'member'});
 assert.deepEqual(batches,[['/functionalPerformanceRuntime/current','/functionalPerformance/member'],['/functionalActivityDetails/member',':runQuery']]);
 assert.deepEqual(requests[0].structuredQuery.select.fields.map(f=>f.fieldPath),['source','title','activityAt','updatedAt','cents']);
 assert.equal(result.sections[0].entries.length,405);
 assert.equal(result.sections[0].entries.at(-1).label,'Registro 404');
 assert.equal(requests[1].readTime,readTime);
 assert.match(requests[1].structuredQuery.startAt.values[0].referenceValue,/id-399$/);
 assert.equal(requests[1].structuredQuery.startAt.before,false);
});

test('only the configured administrator with an active administrator profile can inspect another member',()=>{
 const config={...functionalDeploymentConfig,adminEmail:'wx2064@gmail.com'};
 const options={email:config.adminEmail,role:'administrador_app',permissions:{},active:true,access:true,emailVerified:true,affiliation:null};
 const uid='viewer';
 const scope={
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>'FA fixture key'})},
  UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({users:[{localId:uid,email:options.email,emailVerified:options.emailVerified}]})})}
 };
 vm.runInNewContext(source,scope);
 scope.fkConfig_=config;
 scope.sha256Hex_=()=> 'category';
 scope.readFaDocuments_=(_token,paths)=>{
   assert.deepEqual(Array.from(paths),['users/viewer','userCategories/category']);
   return [{uid,...options},null];
 };
 scope.fkInstitutionalGroup_=()=>options.affiliation;
 scope.getFkSnapshotAccessToken_=()=>{throw Error('SCORE_STORE_REACHED');};
 const read=(group,subjectUid)=>scope.readActivityRanking_({faIdToken:'x'.repeat(120),group,subjectUid});
 for(const group of ['team','resident','substitute'])assert.throws(()=>read(group,'other'),/SCORE_STORE_REACHED/);
 options.role='member';options.permissions={admin:true};
 assert.throws(()=>read('team','other'),/SCORE_STORE_REACHED/);
 options.email='other@example.invalid';options.affiliation='team';
 assert.throws(()=>read('team','other'),/FK_AUTH_DENIED/);
 assert.throws(()=>read('team',uid),/SCORE_STORE_REACHED/);
 options.email=config.adminEmail;options.permissions={};
 assert.throws(()=>read('team','other'),/FK_AUTH_DENIED/);
 options.role='administrador_app';options.active=false;
 assert.throws(()=>read('team','other'),/FK_AUTH_DENIED/);
 options.active=true;options.emailVerified=false;
 assert.throws(()=>read('team','other'),/FK_AUTH_DENIED/);
});

test('the worker forwards only the authorized activity group and selected profile',async()=>{
 const origin='https://example.test';
 let sent,reply={code:'FK_ACTIVITY_DETAILS',group:'resident',uid:'ana',sections:[]};
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
  sent=JSON.parse(JSON.parse(body).payload);
  return Response.json(reply);
 }});
 const env={FK_AUTH_ORIGIN:origin,APPS_SCRIPT_URL:origin+'/script',FK_HMAC_SECRET:'x'.repeat(32)};
 const faIdToken='t'.repeat(110);
 const read=(input)=>worker.fetch(new Request(origin+'/v1/functional/activity-ranking',{method:'POST',
  headers:{Origin:origin},body:JSON.stringify({faIdToken,...input})}),env);
 assert.equal((await read({group:'resident',subjectUid:'ana'})).status,200);
 assert.deepEqual(sent,{action:'READ_ACTIVITY_RANKING',faIdToken,group:'resident',subjectUid:'ana'});
 reply={code:'FK_ACTIVITY_DETAILS',group:'substitute',uid:'ana',sections:[]};
 assert.equal((await read({group:'resident',subjectUid:'ana'})).status,503);
 reply={code:'FK_AUTH_DENIED'};
 assert.equal((await read({group:'team'})).status,403);
 assert.equal((await read({group:'resident',subjectUid:'../x'})).status,400);
});

test('FK details reproduce the consolidated ledger and keep occurrence contents out of the profile',()=>{
 const env={};vm.runInNewContext(source,env);env.fkConfig_=functionalDeploymentConfig;
 const uid='member',date='2026-11-24T16:45:00.000Z',submittedAt=Date.parse(date);
 const row=(id,fields)=>({id,value:{uid,...fields}});
 const occurrence=row('award-one',{category:'PERFORMANCE',sourceType:'FC_OCCURRENCE_VERIFIED',sourceId:'original',
  points:3,evidence:{reportId:'case-one',formId:'F08',clinicalDescription:'protected-content'}});
 const anonymous=row('award-two',{...occurrence.value,points:0});
 const module=(source,total,rows)=>({source,totals:new Map([[uid,total]]),rows,revision:4});
 const details=env.fkPerformanceDetails_([uid],[
   module('FC',3,[occurrence,anonymous]),
   module('FB',1,[row('html_train_member_ACKNOWLEDGEMENT',{activityId:'train',creditScopeId:'html_train',category:'PERFORMANCE',revision:4,modality:'ACKNOWLEDGEMENT',points:1})]),
   module('FJ',-0.5,[row('shift',{date:'2026-11-10',type:'atraso',points:-0.5})]),
   module('FG',1,null)
 ],{claim:new Map([['original',{uid,createdAt:date}]]),occurrence:new Map([['case-one',{origin:'app',sequence:7}]]),training:new Map([['train','Treinamento oficial']])});
 const actual=JSON.parse(JSON.stringify(details.get(uid)));
 assert.deepEqual(actual[0],{source:'FC',total:3,complete:true,entries:[{label:'Registro de ocorrência',points:3,when:submittedAt,reference:'GRA 007'}]});
 assert.deepEqual(actual[1].entries[0].credit,{kind:'TRAINING',activityId:'train'});
 assert.equal(actual[1].entries[0].reference,'Treinamento oficial');
 assert.equal(actual[2].entries[0].points,-0.5);
 assert.equal(actual[3].complete,false);
 assert.doesNotMatch(JSON.stringify(actual),/protected-content|case-one|award-two/);
});

test('FK cron signs only the three São Paulo slots and exposes no schedule route',async()=>{
 const config=readFileSync(new URL('../worker-functional-auth/wrangler.toml',import.meta.url),'utf8');
 const cron='30 3,15,21 * * *';
 assert.ok(config.includes('crons = ["'+cron+'"]'));
 const env={FK_AUTH_ORIGIN:'https://example.test',APPS_SCRIPT_URL:'https://script.google.com/test',FK_HMAC_SECRET:'x'.repeat(32),FK_PUBLICATION_KEY:'test'};
 const calls=[];
 const worker=createFunctionalAuthWorker({fetchImpl:async(url,request)=>{
  if(url.endsWith('/internal/fixed-ranking')){
   assert.equal(request.headers.Authorization,'Bearer test');
   assert.equal(Number(request.headers['X-FK-Cutoff']),calls.at(-1).slot);
   return Response.json({code:'PUBLISHED',cutoff:calls.at(-1).slot});
  }
  assert.equal(url,env.APPS_SCRIPT_URL);
  const signed=JSON.parse(request.body);
  assert.match(signed.signature,/^[a-f0-9]{64}$/);
  calls.push(JSON.parse(signed.payload));
  return Response.json({code:'FK_PERFORMANCE_SYNCED'});
 }});
 for(const hour of [0,12,18]){
  const slot=Date.UTC(2027,0,1,hour+3,30);
  await worker.scheduled({cron,scheduledTime:slot+200},env);
  assert.deepEqual(calls.at(-1),{action:'PUBLISH_FK_SLOT',slot});
 }
 const res=await worker.fetch(new Request(env.FK_AUTH_ORIGIN+'/v1/functional/ranking-refresh',{method:'POST',
  headers:{Origin:env.FK_AUTH_ORIGIN},body:JSON.stringify(calls[0])}),env);
 assert.equal(res.status,400);
 assert.equal(calls.length,3);
 await assert.rejects(worker.scheduled({cron:'* * * * *',scheduledTime:0},env),/CONFIG/);
});
test('FK signed slots are bounded and never repeat or publish invalid sources',()=>{
 const slot=Date.UTC(2027,0,1,3,30);
 let time=slot+500,attempts=0,locked=false;
 const data=new Map();
 const env={Date:class extends Date{static now(){return time}},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>data.get(k),setProperty:(k,v)=>data.set(k,v)})},
  LockService:{getUserLock:()=>({tryLock:()=>{locked=true;return true;},releaseLock:()=>{locked=false;}})}};
 vm.runInNewContext(source,env);
 env.consolidateTeamPerformance_=(confirmed,cutoff)=>{
  assert.ok(locked&&confirmed);assert.equal(cutoff,time);
  if(++attempts===2)throw Error('FK_PERFORMANCE_FC_PENDING');
  return {code:'FK_PERFORMANCE_SYNCED'};
 };
 assert.throws(()=>env.fkScheduledPublication_(slot-60000),/INVALID/);
 assert.throws(()=>env.fkScheduledPublication_(slot-21600000),/INVALID/);
 time=slot+21600000+500;
 assert.throws(()=>env.fkScheduledPublication_(slot+21600000),/INVALID/);
 for(const i of [0,2,3,4]){
  const t=slot+i*21600000;time=t+500;
  if(i===2)assert.throws(()=>env.fkScheduledPublication_(t),/FC_PENDING/);
  else assert.equal(env.fkScheduledPublication_(t).code,'FK_PERFORMANCE_SYNCED');
  assert.equal(env.fkScheduledPublication_(t).code,'FK_PERFORMANCE_ALREADY_CURRENT');
  assert.equal(locked,false);
 }
 assert.equal(attempts,4);
});

function performanceFixture({fbOverflow=false,fgRule='FG_DAILY_ACKNOWLEDGEMENT_V3',adjusted=false,indicatorEvents=false,indicatorRounds=false,proofs=false,moreOccurrences=false,allGroups=false,fkSurveys=false,versionedChecklist=false,versionedSchedule=false,pooledOccurrences=false,checklistTimes=false}={}){
 const requests=[],writes=[];
 const uid='member',email='member@example.test',updatedAt='2026-11-26T15:00:00.000Z';
 const scriptProperties=new Map();
 const env={
  Date:class extends Date{static now(){return Date.parse('2026-11-28T18:00:00.000Z');}},
  console:{warn(){}},
  Utilities:{newBlob:text=>({getBytes:()=>Buffer.from(text)})},
  PropertiesService:{getScriptProperties:()=>({getProperty:key=>scriptProperties.get(key),setProperty:(key,value)=>scriptProperties.set(key,value)})},
  LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},
  UrlFetchApp:{fetchAll:input=>input.map(({url,...options})=>respond(url,options)),fetch:respond}
 };
 vm.runInNewContext(source,env);env.fkConfig_=functionalDeploymentConfig;
 env.getFkSnapshotAccessToken_=()=> 'synthetic';
 env.sha256Hex_=value=>value===JSON.stringify(email)?'assignment-id':createHash('sha256').update(value).digest('hex');
 const document=(name,value)=>({name,createTime:updatedAt,fields:env.toFirestoreFields_(value)});
 const fbAward={uid,activityId:'train',creditScopeId:'html_train',category:'PERFORMANCE',modality:'ACKNOWLEDGEMENT',points:1,revision:3};
 const fcAward={uid,category:'PERFORMANCE',sourceType:'FC_OCCURRENCE_VERIFIED',sourceId:'claim',points:3,evidence:{reportId:'case',formId:'F08'}};
 const data={users:[[uid,{uid,email,active:true,access:true}]],userCategories:[['assignment-id',{uid,email,schemaVersion:1,identityStatus:'LINKED',memberCategories:['EFETIVO']}]],
  fbPerformanceSummaries:[[uid,{uid,total:1,revision:3}]],fcPerformanceSummaries:[[uid,{uid,performanceTotal:3,performanceRevision:4,status:'CONFIRMED'}]],
  fePerformanceSummaries:[[uid,{uid,total:1}]],fgPerformanceSummaries:[[uid,{uid,points:1}]],fjPerformanceSummaries:[[uid,{uid,total:-1}]],
  fbPerformanceAwards:[['html_train_member_ACKNOWLEDGEMENT',fbAward]],fcPerformanceAwards:[['award',fcAward]],
  fePerformanceAwards:[['member_climate_2026',{uid,survey:'climate',cycle:'2026',category:'PERFORMANCE',points:1}]],
  fgPerformanceLedger:[['check',{uid,delta:1,day:'2026-11-23'}]],fjPerformanceLedger:[['late',{uid,points:-1,type:'atraso',date:'2026-11-23'}]],
  occurrenceFollowups:[['case',{origin:'app',sequence:8}],['unused-case',{origin:'app',sequence:9}]],
  occurrenceScoreClaims:[['claim',{uid,createdAt:updatedAt}],['unused-claim',{uid,createdAt:updatedAt}]],
  htmlTrainings:[['train',{title:'Treinamento'}],['unused-training',{title:'Treinamento não referenciado'}]],
  functionalScoringRules:[],functionalContributionScores:[],qmentumScoreEvents:[],professionalRegistrationFiles:[],feVaccinationProofs:[]
 };
 if(moreOccurrences){
  data.fcPerformanceAwards.push(['award-two',{...fcAward,sourceId:'claim-two',points:2}],
    ['award-analysis',{...fcAward,sourceType:'FC_OCCURRENCE_ANALYSIS',sourceId:'claim-analysis',points:1}]);
  data.fcPerformanceSummaries[0][1].performanceTotal=6;
 }
 if(checklistTimes){
  const date='2026-11-23', signatureId=date+'_'+ 'a'.repeat(64);
  data.fgPerformanceLedger[0][1].signatureId=signatureId;
  data.fgPerformanceLedger.push(['absence',{uid,delta:-1,day:'2026-11-24',reason:'PRECEPTOR_DEADLINE'}]);
  data.fgPerformanceSummaries[0][1].points=0;
  data.checklistSignatures=[[signatureId,{date,snapshotValid:true,acknowledgedAt:'2026-11-23T13:21:00Z',signedAt:'2026-11-23T13:23:15Z'}]];
 }
 if(pooledOccurrences){
  const poolId='10000000-0000-4000-8000-000000000001';
  const reportId='10000000-0000-4000-8000-000000000002';
  const second='second-reporter',secondEmail=second+'@example.test';
  data.users.push([second,{uid:second,email:secondEmail,active:true,access:true}]);
  data.userCategories.push([env.sha256Hex_(JSON.stringify(secondEmail)),{
   uid:second,email:secondEmail,schemaVersion:1,identityStatus:'LINKED',memberCategories:['EFETIVO']
  }]);
  const scoringRule=points=>({points,version:1,updatedAt:'2026-11-01T00:00:00Z',revisions:[]});
  data.functionalScoringRules.push(['event-report',scoringRule(3)],['event-pre',scoringRule(2)],['event-final',scoringRule(0)]);
  data.fcPerformanceSummaries[0][1].performanceTotal=3.5;
  data.fcPerformanceSummaries.push([second,{uid:second,performanceTotal:1.5,performanceRevision:4,status:'CONFIRMED'}]);
  data.fcPerformanceAwards=[
   ['member-share',{...fcAward,points:1.5,updatedAt,evidence:{...fcAward.evidence,poolId}}],
   ['second-share',{...fcAward,uid:second,sourceId:'claim-two',points:1.5,updatedAt,evidence:{...fcAward.evidence,poolId}}],
   ['member-reply',{...fcAward,sourceType:'FC_OCCURRENCE_ANALYSIS',sourceId:'analysis',updatedAt,points:1,
    evidence:{...fcAward.evidence,reportId}}],
   ['member-ack',{...fcAward,sourceType:'FC_OCCURRENCE_ACKNOWLEDGEMENT',sourceId:'ack',updatedAt,points:1,
    evidence:{...fcAward.evidence,reportId}}]
  ];
 }
 if(allGroups){
  for(const [id,memberCategories,points] of [['resident',['RESIDENTE_2'],9],['substitute',['SUBSTITUTO','GESTOR'],2],['ambiguous',['RESIDENTE','SUBSTITUTO'],3]]){
   const email=id+'@example.test';
   data.users.push([id,{uid:id,email,active:true,access:true}]);
   data.userCategories.push([env.sha256Hex_(JSON.stringify(email)),{uid:id,email,schemaVersion:1,identityStatus:'LINKED',memberCategories}]);
   data.fcPerformanceSummaries.push([id,{uid:id,performanceTotal:points,performanceRevision:4,status:'CONFIRMED'}]);
   data.fcPerformanceAwards.push(['award-'+id,{...fcAward,uid:id,sourceId:'claim-'+id,points}]);
  }
 }
 if(proofs){
  const savedAt=Date.parse(updatedAt);
  const vaccination={uid,digest:'a'.repeat(64),uploadedAt:savedAt,name:'arquivo-sensível.pdf',year:2026,subject:'mmr'};
  const professional={uid,digest:'b'.repeat(64),status:'STORED',uploadedAt:savedAt+1000,subject:'documento'};
  data.feVaccinationProofs=[
   ['proof-distinct-year-and-vaccine',{...vaccination,digest:'e'.repeat(64),year:2027,subject:'tetanus',uploadedAt:savedAt+3000}],
   ['proof-original',vaccination],
   ['proof-duplicate',{...vaccination,uploadedAt:savedAt+2000}],
   ['unrelated-account',{...vaccination,uid:'substitute'}]
  ];
  data.professionalRegistrationFiles=[
   ['profession-distinct',{...professional,digest:'c'.repeat(64),uploadedAt:savedAt+3000}],
   ['profession-original',professional],
   ['pending',{...professional,status:'PENDING',digest:'d'.repeat(64),uploadedAt:null}]
  ];
 }
 if(indicatorEvents){
  data.qmentumScoreEvents=[
   ['input_one',{uid,rule:'indicator-input',reference:'2026-11',createdAt:updatedAt}],
   ['analysis_one',{uid,rule:'indicator-analysis',reference:'I01',createdAt:updatedAt}],
   ['pre_one',{uid,rule:'indicator-pre',reference:'I01',createdAt:updatedAt}]
  ];
  data.functionalScoringRules=[
   ['indicator-analysis',{points:4,version:2,revisions:[],updatedAt:'2026-11-25T00:00:00Z'}],
   ['indicator-final',{points:2,version:1,revisions:[],updatedAt:'2026-11-25T00:00:00Z'}]
  ];
  data.fcPerformanceAwards.push(
   ['indicator-ack',{uid,category:'PERFORMANCE',sourceType:'QMENTUM_PARTICIPATION',modality:'ACKNOWLEDGEMENT',points:1,updatedAt}],
   ['indicator-suggestion',{uid,category:'PERFORMANCE',sourceType:'QMENTUM_PARTICIPATION',modality:'SUGGESTION',points:1,updatedAt}]
  );
  data.fcPerformanceSummaries[0][1].performanceTotal+=2;
 }
 if(indicatorRounds)data.qmentumScoreEvents.push(
  ['team_credit',{recipientUids:[uid],rule:'indicator-team-team-credit',reference:'2026_1_QM01',createdAt:updatedAt}],
  ['ack_debit',{recipientUids:[uid,'different-user'],rule:'indicator-team-ack-debit',reference:'2026_1_QM01',createdAt:updatedAt}]
 );
 if(versionedChecklist){
  data.fgPerformanceSummaries[0][1].points=4;
  data.fgPerformanceLedger[0][1]={uid,delta:4,day:'2026-11-23',rule:'FG_DAILY_ACKNOWLEDGEMENT_V4',
   ruleVersion:1,reason:'CHECKLIST_LATE_COMPENSATION',createdAt:updatedAt};
  data.functionalScoringRules.push(['check-credit',{points:2,version:1,updatedAt:'2026-11-22T00:00:00Z',revisions:[]}]);
 }
 if(versionedSchedule){
  const base={uid,type:'atraso',date:'2026-11-23',eventVersion:2,createdAt:updatedAt};
  const current={...base,rule:'FJ_DAILY_EVENTS_V1',ruleVersion:1,scoredAt:'2026-11-27T18:30:00Z'};
  data.fjPerformanceSummaries[0][1].total=-10;
  data.fjPerformanceLedger=[
   ['legacy',{...base,points:-1}],['delay',{...current,points:-2}],['absence',{...current,type:'falta',points:-7}],
   ['cancelled',{...current,points:0}]
  ];
  data.functionalScoringRules.push(['delay-debit',{points:3,version:1,updatedAt:'2026-11-22T00:00:00Z',revisions:[]}]);
 }
 if(adjusted){
   const key=['indicators','qmentumParticipations/part',0];
   data.functionalContributionScores.push([env.sha256Hex_(JSON.stringify(key)),{uid,source:'indicators',cents:0}]);
   const documentKey=['documents','htmlTrainingStates/train_member',1];
   data.functionalContributionScores.push([env.sha256Hex_(JSON.stringify(documentKey)),{uid,source:'documents',cents:250}]);
   const completedAt=Date.parse(updatedAt);
   data.fbPerformanceAwards.push(['html_train_member_SUGGESTION',{...fbAward,modality:'SUGGESTION',points:2,updatedAt:completedAt}]);
   data.fbPerformanceSummaries[0][1].total=3;
   data.htmlTrainingStates=[['train_member',{uid,trainingId:'train',
     attempts:[{score:4,suggestion:'Primeira',acknowledgedAt:completedAt-1000,completedAt:completedAt-500},
      {score:5,suggestion:'Segunda',acknowledgedAt:completedAt-500,completedAt}],
     suggestionDecision:{points:2,decidedByUid:'admin',decidedAt:completedAt+1000}}]];
   data.fcPerformanceAwards.push(['suggestion',{uid,category:'PERFORMANCE',sourceType:'QMENTUM_PARTICIPATION',
     sourceId:'part',modality:'SUGGESTION',points:2}],['distinct-suggestion',{uid,category:'PERFORMANCE',
     sourceType:'QMENTUM_PARTICIPATION',sourceId:'other',modality:'SUGGESTION',points:2}]);
   data.fcPerformanceSummaries[0][1].performanceTotal=7;
   data.functionalScoringRules.push(
     ['event-report',{points:9,version:2,updatedAt:'2026-11-27T23:00:00.000Z',
       revisions:[{points:6,version:1,updatedAt:'2026-11-25T23:00:00.000Z'}]}],
     ['check-credit',{points:8,version:1,updatedAt:'2026-11-28T23:00:00.000Z',revisions:[]}]);
 }
 if(fkSurveys)data.functionalPerformanceAwards=['climate','stress'].map(survey=>[
  [uid,survey,'2026'].join('_'),{uid,survey,cycle:'2026',category:'SURVEYS',points:1}
 ]);
 function respond(url,options){
  const body=options.payload?JSON.parse(options.payload):null;requests.push({url,body});
  const project=url.split('/projects/')[1].split('/')[0];
  const prefix='projects/'+project+'/databases/(default)/documents/';
  const json=(value,status=200)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(value)});
  if(url.endsWith('/runtimePolicy/scoredParticipation'))return json({fields:env.toFirestoreFields_({members:data.participation??{}})});
  if(url.endsWith(':commit')){writes.push(...body.writes);return json({});}
  if(url.endsWith(':batchGet'))return json(body.documents.map(name=>{
   const [collection,id]=name.slice(prefix.length).split('/');
   const row=data[collection]?.find(entry=>entry[0]===id);
   return row?{found:document(name,row[1])}:{missing:name};
  }));
  if(body?.structuredQuery){
   const {from,where,select}=body.structuredQuery,target=from[0].collectionId;
   if(fbOverflow&&target==='fbPerformanceAwards'&&where.fieldFilter)return json(Array.from({length:4001},(_,i)=>({document:document(prefix+target+'/'+i,fbAward)})));
   assert.ok(select.fields.length);
   if(!data[target]?.length)return json([{readTime:new Date().toISOString()}]);
   return json((data[target]||[]).map(([id,value])=>{
    if(pooledOccurrences&&target==='fcPerformanceAwards'&&!select.fields.some(field=>field.fieldPath==='evidence.poolId')){
     const {poolId,...evidence}=value.evidence;
     value={...value,evidence};
    }
    const result=document(prefix+target+'/'+id,value);
    if(target==='functionalPerformanceAwards'&&data.nativeReceiptTime)result.createTime=data.nativeReceiptTime;
    return {document:result};
   }));
  }
  const collection=url.split('/documents/')[1].split('/')[0];
  const runtime={projectId:project,enabled:true,effectiveFrom:'2026-11-01T00:00:00.000Z'};
  const result={
   fbPerformanceRuntime:{...runtime,mode:'FB_ONLY'},fcPerformanceRuntime:{...runtime,mode:'FC_ONLY',performanceDirty:false,performanceRevision:4},
   fePerformanceRuntime:{...runtime,mode:'FE_ONLY'},fgPerformanceRuntime:{...runtime,status:'ACTIVE',rule:fgRule},
   fbPerformanceReference:{status:'CONFIRMED',revision:3,eligibleCount:1,confirmedAt:data.fbConfirmedAt??Date.parse(updatedAt)},
   fcPerformanceReference:{performanceStatus:'CONFIRMED',performanceRevision:4,eligibleCount:data.fcPerformanceSummaries.length},fePerformanceReference:{eligibleCount:1}
  }[collection];
  return json({fields:env.toFirestoreFields_(result)});
 }
 env.fkRefreshSources_=()=>env.Date.now()-10000;
 return {env,requests,writes,data};
}

test('the administrator refresh consolidates distinct occurrence credits once and keeps the recent snapshot on retry',()=>{
 const {env,requests,writes}=performanceFixture({moreOccurrences:true});
 env.authorizeFaUser_=token=>({administrator:token==='admin'});
 assert.throws(()=>env.refreshTeamPerformance_('member'),/FK_AUTH_DENIED/);
 assert.equal(requests.length,0);
 assert.equal(env.refreshTeamPerformance_('admin').code,'FK_PERFORMANCE_SYNCED');
 const score=env.decodeFirestoreFields_(writes.find(row=>row.update.name.endsWith('/functionalPerformance/member')).update.fields);
 assert.equal(score.total,3);
 assert.equal(score.occurrencePoints,0);
 const completedRequests=requests.length;
 assert.equal(env.refreshTeamPerformance_('admin').code,'FK_PERFORMANCE_ALREADY_CURRENT');
 assert.equal(requests.length,completedRequests);
});

test('FK removes both legacy pool shares and preserves analysis participation and acknowledgement',()=>{
 const {env,requests,writes}=performanceFixture({pooledOccurrences:true});
 assert.equal(env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const summaries=writes.filter(row=>row.update.name.includes('/functionalPerformance/'))
  .map(row=>env.decodeFirestoreFields_(row.update.fields));
 assert.equal(summaries.reduce((total,person)=>total+person.occurrencePoints,0),0);
 assert.deepEqual(summaries.map(person=>[person.uid,person.occurrencePoints]),[['member',0],['second-reporter',0]]);
 const detail=writes.find(row=>row.update.name.endsWith('/functionalActivityDetails/member'));
 const occurrence=env.decodeFirestoreFields_(detail.update.fields).sections.find(section=>section.source==='FC');
 assert.deepEqual(Array.from(occurrence.entries,entry=>[entry.label,entry.points]),[
  ['Análise pela equipe',1],['Ciência da análise final',1]
 ]);
 assert.equal(requests.some(({body})=>body?.structuredQuery?.select?.fields.some(field=>field.fieldPath==='evidence.poolId')),false);
});

test('first identified report earns ten points, each extra adds 0.2 and annulment recalculates the monthly balance',()=>{
 const {env,data,writes}=performanceFixture({pooledOccurrences:true});
 const audit=(n,createdAt,{uid='member',anonymous=false}={})=>{
  const id='00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  return [id,{uid,reportId:id,formId:'F01',anonymous,createdAt}];
 };
 data.occurrenceAudit=[
  audit(1,'2026-12-01T03:00:00.000Z'),audit(2,'2026-12-02T12:00:00.000Z'),
  audit(3,'2026-12-03T12:00:00.000Z'),audit(4,'2026-12-04T12:00:00.000Z',{anonymous:true}),
  audit(5,'2026-12-05T13:00:00.000Z',{uid:'second-reporter'}),
  audit(6,'2026-12-05T14:00:00.000Z',{uid:'second-reporter'})
 ];
 const annul=entry=>[entry[0],{status:'ANNULLED',updatedAt:'2026-12-07T12:00:00.000Z'}];
 data.occurrenceRegistrationReviews=[annul(data.occurrenceAudit[2]),annul(data.occurrenceAudit[5])];
 assert.equal(env.consolidateTeamPerformance_(true,Date.parse('2026-12-11T18:00:00.000Z')).code,'FK_PERFORMANCE_SYNCED');
 const find=path=>JSON.parse(JSON.stringify(env.decodeFirestoreFields_(writes.find(row=>row.update.name.endsWith(path)).update.fields)));
 assert.equal(find('/functionalPerformance/member').occurrencePoints,5.2);
 assert.equal(find('/functionalPerformance/second-reporter').occurrencePoints,5);
 const entries=find('/functionalActivityDetails/member').sections.find(section=>section.source==='FC').entries;
 assert.deepEqual(entries.filter(entry=>entry.occurrenceMonth).map(({points,occurrenceCount,occurrenceMonth})=>[points,occurrenceCount,occurrenceMonth]),
  [[-5,2,'2026-12'],[10.2,2,'2026-12']]);
 assert.doesNotMatch(JSON.stringify(entries),/00000000-0000|Registro de ocorrência/);
 const total=new Map([['member',0]]),ledger={rows:[],totals:new Map()};
 const days=[audit(7,'2027-01-01T02:00:00.000Z'),audit(8,'2027-01-01T02:59:59.999Z'),
  audit(9,'2027-01-01T03:00:00.000Z'),audit(10,'2027-01-02T12:00:00.000Z')];
 const decisions=[];
 const toRecords=rows=>rows.map(([id,value])=>({id,value}));
 const cutoff=Date.parse('2027-01-10T12:00:00.000Z');
 env.fkAddMonthlyOccurrencePoints_(ledger,toRecords(days),decisions,total,new Map(),cutoff);
 assert.equal(total.get('member'),10.4);
 assert.deepEqual(ledger.rows.map(row=>[row.value.points,row.value.occurrenceMonth]),[[-5,'2026-12'],[10.2,'2026-12'],[-5,'2027-01'],[10.2,'2027-01']]);
 decisions.push({id:days[1][0],value:{status:'ANNULLED',updatedAt:'2027-01-03T12:00:00.000Z'}});
 const recalc=new Map([['member',0]]),reviewedLedger={rows:[],totals:new Map()};
 env.fkAddMonthlyOccurrencePoints_(reviewedLedger,toRecords(days),decisions,recalc,new Map(),cutoff);
 assert.equal(recalc.get('member'),10.2);
 assert.deepEqual(reviewedLedger.rows.map(row=>row.value.points),[-5,10,-5,10.2]);
});

test('approved November exceptions count in December and respect annulments',()=>{
 const {env}=performanceFixture();
 const uid='member',ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
 const records=ids.map(id=>({id,value:{uid,reportId:id,formId:'F01',anonymous:false,createdAt:'2026-12-01T00:45:13Z'},
   exception:{uid,reportId:id,month:'2026-12',updatedAt:'2026-12-11T19:00:00Z'}}));
 const cutoff=Date.parse('2026-12-11T20:00:00Z');
 const score=reviews=>{
  const ledger={rows:[],totals:new Map()},total=new Map([[uid,0]]);
  env.fkAddMonthlyOccurrencePoints_(ledger,records,reviews,total,new Map(),cutoff);
  return Array.from(ledger.rows,({value})=>[value.occurrenceMonth,value.points,value.occurrenceCount]);
 };
 assert.deepEqual(score([]),[['2026-12',-5,2],['2026-12',10.2,2]]);
 assert.deepEqual(score([{id:ids[0],value:{status:'ANNULLED'}}]),[['2026-12',-5,1],['2026-12',10,1]]);
});

test('Checklist history shows the recorded acknowledgement time and keeps date-only entries without a signature',()=>{
 const {env,writes}=performanceFixture({checklistTimes:true});
 assert.equal(env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=writes.find(row=>row.update.name.endsWith('/functionalActivityDetails/member'));
 const checklist=env.decodeFirestoreFields_(detail.update.fields).sections.find(section=>section.source==='FG');
 assert.deepEqual(Array.from(checklist.entries,row=>[row.points,row.when]),[
  [1,Date.parse('2026-11-23T13:21:00Z')],[-1,'2026-11-24']
 ]);
});

test('the ranking worker forwards the administrator refresh with the caller token and surfaces pending FC scores',async()=>{
 const origin='https://example.test',token='x'.repeat(100);
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
  assert.deepEqual(JSON.parse(JSON.parse(body).payload),{action:'REFRESH_TEAM_PERFORMANCE',faIdToken:token});
  return Response.json({code:'FK_PERFORMANCE_FC_PENDING'});
 }});
 const response=await worker.fetch(new Request(origin+'/v1/functional/ranking-refresh',{
  method:'POST',headers:{Origin:origin},body:JSON.stringify({faIdToken:token})
 }),{FK_AUTH_ORIGIN:origin,FK_HMAC_SECRET:'x'.repeat(32),APPS_SCRIPT_URL:origin+'/script'});
 assert.equal(response.status,409);
 assert.deepEqual(await response.json(),{code:'FK_PERFORMANCE_FC_PENDING'});
});

test('on-demand consolidation ranks all three groups and publishes individual performance only for effective members',()=>{
 const {env,writes}=performanceFixture({allGroups:true});
 assert.equal(env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(env.syncTeamPerformance_().code,'FK_PERFORMANCE_ALREADY_CURRENT');
 const scores=writes.filter(row=>row.update.name.includes('/functionalPerformance/'))
  .map(row=>env.decodeFirestoreFields_(row.update.fields));
 assert.deepEqual(scores.map(row=>[row.uid,row.institutionalGroup,row.total,row.percentage,row.occurrencePoints]),[
  ['member','team',2,100,0],['resident','resident',0,undefined,0],['substitute','substitute',0,undefined,0]
 ]);
 assert.deepEqual(writes.filter(row=>row.update.name.includes('/functionalPerformanceDetails/')).map(row=>row.update.name.split('/').pop()),['member']);
 assert.ok(writes.at(-1).update.name.endsWith('/functionalPerformanceRuntime/current'));
 assert.equal(env.decodeFirestoreFields_(writes.at(-1).update.fields).updatedAt,scores[0].updatedAt);
});

test('FK counts a native survey once when two modules recorded the same participation',()=>{
 const {env,writes}=performanceFixture({fkSurveys:true});
 assert.equal(env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const result=env.decodeFirestoreFields_(writes.find(row=>row.update.name.endsWith('/functionalPerformance/member')).update.fields);
 assert.equal(result.total,3);
 assert.deepEqual(Array.from(result.obligationCredits).filter(row=>row.kind==='SURVEY').map(row=>row.activityId),['climate','stress']);
});

test('FK reads FB metadata once and skips discarded native occurrence references',()=>{
 const f=performanceFixture({fgRule:'FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2'});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const queries=f.requests.flatMap(({body})=>body?.structuredQuery?.from?.map(({collectionId})=>collectionId)||[]);
 assert.deepEqual(queries.filter(name=>name==='fbPerformanceAwards'),['fbPerformanceAwards']);
 assert.deepEqual(queries.filter(name=>['occurrenceFollowups','occurrenceScoreClaims','htmlTrainings'].includes(name)),[]);
 const names=f.requests.flatMap(({body})=>body?.documents??[]).map(name=>name.split('/documents/')[1])
   .filter(name=>!name.startsWith('functionalScoringRules/')).sort();
 assert.deepEqual(names,['htmlTrainings/train']);
 const find=(path)=>f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith(path)).update.fields);
 const summary=JSON.parse(JSON.stringify(find('/functionalPerformance/member')));
 assert.equal(summary.total,2);
 assert.deepEqual(summary.obligationCredits.map(row=>row.activityId),['climate','train']);
 const detail=JSON.parse(JSON.stringify(find('/functionalPerformanceDetails/member')));
 assert.ok(detail.sections.every(section=>section.complete===true));
 assert.equal(detail.sections[1].entries.length,0);
 assert.equal(detail.sections[0].entries[0].reference,'Treinamento');
});

test('FK accepts confirmed FG V3 summaries and ledger entries',()=>{
 const f=performanceFixture();
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/functionalPerformanceDetails/member')).update.fields);
 const fg=detail.sections.find(section=>section.source==='FG');
 assert.equal(fg.total,1);
 assert.equal(fg.complete,true);
 assert.equal(fg.entries[0].points,1);
});

test('FK keeps the applied versioned Checklist value and its reason even with a legacy Central override',()=>{
 const f=performanceFixture({versionedChecklist:true});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/functionalPerformanceDetails/member')).update.fields);
 const fg=detail.sections.find(section=>section.source==='FG');
 assert.equal(fg.total,4);
 assert.equal(fg.complete,true);
 assert.equal(fg.entries[0].points,4);
 assert.match(fg.entries[0].label,/Compensação/);
});

test('FK applies the historical schedule multiplier only to legacy entries and keeps the revised event once',()=>{
 const f=performanceFixture({versionedSchedule:true});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/functionalPerformanceDetails/member')).update.fields);
 const fj=detail.sections.find(section=>section.source==='FJ');
 assert.equal(fj.total,-12);
 assert.equal(fj.complete,true);
 assert.equal(fj.entries.length,3);
 const delay=fj.entries.find(entry=>entry.points===-2),absence=fj.entries.find(entry=>entry.points===-7);
 assert.equal(delay.label,'Atraso na escala');
 assert.equal(absence.label,'Ausência na escala');
 assert.equal(delay.when,Date.parse('2026-11-27T18:30:00Z'));
 assert.equal(fj.entries.find(entry=>entry.points===-3).when,'2026-11-23');
 const query=f.requests.map(row=>row.body?.structuredQuery).find(q=>q?.from[0].collectionId==='fjPerformanceLedger');
 const fields=query.select.fields.map(row=>row.fieldPath);
 for(const key of ['rule','ruleVersion','scoredAt'])assert.ok(fields.includes(key),key);
});

test('FK publishes each individual indicator credit in the Activity Performance total and history',()=>{
 const f=performanceFixture({indicatorEvents:true});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const find=path=>f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith(path)).update.fields);
 assert.equal(find('/functionalPerformance/member').total,11);
 const fc=find('/functionalPerformanceDetails/member').sections.find(section=>section.source==='FC');
 assert.equal(fc.total,9);
 assert.equal(fc.complete,true);
 const activities=find('/functionalActivityDetails/member').sections.find(section=>section.source==='FC');
 assert.deepEqual(Object.fromEntries(Array.from(activities.entries,row=>[row.label,row.points])),{
  'Entrada de dados de indicador':1,'Análise crítica de indicador':4,
  'Participação na pré-análise de indicador':1,'Ciência de análise de indicador':2,'Contribuição em indicador':1
 });
});

test('FK applies a round’s signed score only to its listed recipients',()=>{
 const f=performanceFixture({indicatorRounds:true});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const row=f.writes.find(write=>write.update.name.endsWith('/functionalPerformanceDetails/member'));
 const fc=f.env.decodeFirestoreFields_(row.update.fields).sections.find(section=>section.source==='FC');
 assert.deepEqual(Array.from(fc.entries.filter(entry=>entry.reference==='2026_1_QM01'),entry=>entry.points).sort(),[-1,1]);
});

test('FK awards one point for the first vaccination history and one for the first proof across years',()=>{
 const f=performanceFixture({proofs:true});
 f.data.occupationalVaccinations=[
  ['member_2027',{uid:'member',year:2027,version:1,createdAt:Date.parse('2026-11-27T16:00:00Z')}],
  ['member_2026',{uid:'member',year:2026,version:3,createdAt:Date.parse('2026-11-26T16:00:00Z')}]
 ];
 f.data.feVaccinationUpdatedPerformanceAwards=[['member_vaccination_2026_mmr',{
  uid:'member',survey:'vaccination',cycle:'2026',category:'PERFORMANCE',vaccine:'mmr',points:1,
  createdAt:Date.parse('2026-11-26T16:00:00Z')
 }]];
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const find=path=>JSON.parse(JSON.stringify(f.env.decodeFirestoreFields_(
   f.writes.find(row=>row.update.name.endsWith(path)).update.fields)));
 const summary=find('/functionalPerformance/member');
 assert.equal(summary.total,5);
 assert.deepEqual(summary.obligationCredits.map(row=>row.activityId),['climate','train']);
 const details=find('/functionalPerformanceDetails/member');
 const professional=details.sections.find(section=>section.source==='FC');
 const vaccination=details.sections.find(section=>section.source==='FE');
 assert.equal(professional.total,1);
 assert.equal(vaccination.total,3);
 assert.equal(professional.complete,true);
 assert.equal(vaccination.complete,true);
 assert.deepEqual(professional.entries.filter(row=>row.label==='Comprovante do Cadastro Profissional'),
  [{label:'Comprovante do Cadastro Profissional',points:1,when:Date.parse('2026-11-26T15:00:01.000Z')}]);
 assert.deepEqual(vaccination.entries.filter(row=>row.label==='Comprovante do Histórico Vacinal'),
  [{label:'Comprovante do Histórico Vacinal',points:1,when:Date.parse('2026-11-26T15:00:00.000Z')}]);
 assert.equal(find('/functionalPerformanceRuntime/current').proofPointsPerTheme,1);
 assert.deepEqual(vaccination.entries.filter(row=>row.label==='Meu Histórico Vacinal'),
  [{label:'Meu Histórico Vacinal',points:1,when:Date.parse('2026-11-26T16:00:00.000Z')}]);
 assert.doesNotMatch(JSON.stringify(details),/arquivo-sensível|digest|proof-original|mmr|documento/);
 for(const {body} of f.requests){
  const query=body?.structuredQuery;
  const collection=query?.from[0].collectionId;
  if(collection==='professionalRegistrationFiles')assert.deepEqual(query.select.fields.map(row=>row.fieldPath),['uid','digest','status','uploadedAt']);
  if(collection==='feVaccinationProofs')assert.deepEqual(query.select.fields.map(row=>row.fieldPath),['uid','digest','uploadedAt']);
 }
});

test('FK keeps the rule in force at the event and removes only the exact native suggestion replaced by a manual zero',()=>{
 const f=performanceFixture({adjusted:true});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const find=path=>f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith(path)).update.fields);
 const detail=find('/functionalPerformanceDetails/member');
 assert.equal(find('/functionalPerformance/member').total,4);
 assert.equal(detail.sections.find(section=>section.source==='FG').total,1);
 assert.equal(detail.sections.find(section=>section.source==='FB').total,1);
 const fc=detail.sections.find(section=>section.source==='FC');
 assert.equal(fc.total,2);
 assert.equal(fc.complete,true);
 assert.equal(fc.entries.length,1);
 assert.equal(fc.entries[0].points,2);
});

test('FK restores required FB credits with a narrow fallback when its optional ledger exceeds the limit',()=>{
 const f=performanceFixture({fbOverflow:true,fgRule:'FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2'});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const queries=f.requests.flatMap(({body})=>body?.structuredQuery?.from?.map(({collectionId})=>collectionId)||[]);
 assert.equal(queries.filter(name=>name==='fbPerformanceAwards').length,2);
 const summary=f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/functionalPerformance/member')).update.fields);
 assert.equal(summary.total,2);
 assert.equal(summary.obligationCredits.length,2);
 const detail=f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/functionalPerformanceDetails/member')).update.fields);
 assert.equal(detail.sections[0].complete,false);
 assert.equal(detail.sections[0].entries.length,0);
});

test('FK rejects an unrecognized FG rule before optional lookups or publication',()=>{
 const f=performanceFixture({fgRule:'UNKNOWN'});
 assert.throws(()=>f.env.syncTeamPerformance_(),/FK_PERFORMANCE_FG_PENDING/);
 assert.equal(f.writes.length,0);
 assert.equal(f.requests.some(({url})=>url.endsWith(':batchGet')),false);
});

test('FK administrative lookup checks the actor and linked institutional affiliation before reading a single profile',()=>{
 const requests=[];
 const env={UrlFetchApp:{fetchAll(input){return input.map(({url,...options})=>this.fetch(url,options));},fetch(url,options){
  requests.push([url,options.method]);
  if(url.includes('/functionalPerformance/'))return {getResponseCode:()=>404};
  if(url.includes('/functionalRecognition/'))return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({fields:{uid:{stringValue:'person'},message:{stringValue:'Mensagem individual'},teamJoinedOn:{stringValue:'2019-09-01'}}})};
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({fields:{uid:{stringValue:'person'},schemaVersion:{integerValue:'1'},
   updatedAt:{integerValue:'1'},sources:{mapValue:{fields:{}}}}})};
 }}};
 vm.runInNewContext(source,env);env.fkConfig_=functionalDeploymentConfig;
 env.getFkSnapshotAccessToken_=()=> 'synthetic';
 env.sha256Hex_=()=> 'roster-id';
 env.readFaDocument_=(_token,path)=>path==='users/person'?{uid:'person',email:'person@example.test',active:true,access:true}:assignment;
 let assignment={schemaVersion:1,identityStatus:'LINKED',uid:'person',email:'person@example.test',memberCategories:['EFETIVO']};
 for(const group of ['EQUIPE','GESTOR','ADMINISTRADOR']){
  env.authorizeFaUser_=()=>({group,administrator:false});
  assert.throws(()=>env.readTeamOverview_('login','person'),/FK_AUTH_DENIED/);
 }
 env.authorizeFaUser_=()=>({group:'ADMINISTRADOR',administrator:true});
 for(const categories of [[],['GESTOR'],['EFETIVO','SUBSTITUTO']]){
  assignment.memberCategories=categories;
  assert.throws(()=>env.readTeamOverview_('login','person'),/FK_TEAM_MEMBER_DENIED/);
 }
 assert.equal(requests.length,0);
 assignment.memberCategories=['EFETIVO'];
 const overview=env.readTeamOverview_('login','person');
 assert.equal(overview.snapshot.uid,'person');
 assert.equal(overview.recognition,'Mensagem individual');
 assert.equal(overview.teamJoinedOn,'2019-09-01');
 assert.deepEqual(requests.map(([url,method])=>[url.split('/documents/').at(-1),method]),
  [['functionalProfiles/person','get'],['functionalRecognition/person','get'],['functionalPerformance/person','get']]);
 for(const categories of [['RESIDENTE'],['RESIDENTE_1'],['SUBSTITUTO']]){
  assignment.memberCategories=categories;
  assert.equal(env.readTeamOverview_('login','person').snapshot.uid,'person');
 }
});

test('FK worker signs the selected UID and rejects a mismatched result',async()=>{
 const origin='https://anestesiahmtforms.github.io', token='x'.repeat(120);
 const env={FK_AUTH_ORIGIN:origin,FK_HMAC_SECRET:'y'.repeat(32),APPS_SCRIPT_URL:'https://example.test/script'};
 let result={code:'FK_TEAM_OVERVIEW',uid:'person',snapshot:{uid:'someone-else'}};
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,options)=>{
  const envelope=JSON.parse(options.body);
  assert.match(envelope.signature,/^[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(envelope.payload),{action:'READ_TEAM_OVERVIEW',faIdToken:token,subjectUid:'person'});
  return Response.json(result);
 }});
 const call=(input)=>worker.fetch(new Request('https://example.test/v1/functional/team-overview',{method:'POST',headers:{Origin:origin},body:JSON.stringify(input)}),env);
 assert.equal((await call({faIdToken:token,subjectUid:'person',admin:true})).status,400);
 assert.equal((await call({faIdToken:token,subjectUid:'person'})).status,503);
 result={code:'FK_AUTH_DENIED'};
 assert.equal((await call({faIdToken:token,subjectUid:'person'})).status,403);
 result={code:'FK_TEAM_OVERVIEW',uid:'person',snapshot:null,recognition:'Mensagem individual',teamJoinedOn:'2019-09-01'};
 assert.deepEqual(await (await call({faIdToken:token,subjectUid:'person'})).json(),{uid:'person',snapshot:null,recognition:'Mensagem individual',performance:null,teamJoinedOn:'2019-09-01'});
 result.teamJoinedOn='2019-02-29';
 assert.equal((await (await call({faIdToken:token,subjectUid:'person'})).json()).teamJoinedOn,null);
});

const switchAt='2026-11-25T15:00:00.000Z';
function centralTrainingFixture(options){
 const f=performanceFixture(options);
 f.env.fkConfig_={...functionalDeploymentConfig,centralScoringFrom:switchAt};
 const at=Date.parse(switchAt),date=offset=>new Date(at+offset).toISOString();
 for(const [id,points] of Object.entries({'event-pre':2,'event-final':5,'indicator-pre':0,'indicator-final':6,'indicator-input':3,'indicator-analysis':4})){
  f.data.functionalScoringRules.push([id,{points,version:1,updatedAt:date(-5000),revisions:[]}]);
 }
 for(const id of ['fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack','TRAINING','SURVEY','obligation-monthly','obligation-late','obligation-self','participation-climate','participation-stress','participation-epidemiological','professional-proof','vaccination-history','vaccination-proof']){
  f.data.functionalScoringRules.push([id,{points:1,version:1,updatedAt:date(-5000),revisions:[]}]);
 }
 const ack=f.data.fbPerformanceAwards[0][1];
 Object.assign(ack,{scoredAt:at,updatedAt:at+2000});
 f.data.fbPerformanceAwards.push(['html_train_member_TEST',{...ack,modality:'TEST',points:4,maxScore:5,scoredAt:at+1000}]);
 f.data.fbPerformanceSummaries[0][1].total=5;
 f.data.functionalScoringRules.unshift(
  ['document-read',{points:3,version:2,updatedAt:date(-5000),revisions:[]}],
  ['document-exam',{points:0,version:4,updatedAt:date(2000),revisions:[
    {points:7,version:2,updatedAt:date(-5000)},{points:10,version:3,updatedAt:date(1000)}]}]);
 f.result=path=>f.env.decodeFirestoreFields_(f.writes.find(row=>row.update.name.endsWith('/'+path)).update.fields);
 return f;
}

test('Central FB uses the first acknowledgement, best attempt and rule in force, then replaces only the acknowledgement',()=>{
 const f=centralTrainingFixture(),at=Date.parse(switchAt);
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const base=f.result('functionalPerformance/member');
 const detail=f.result('functionalActivityDetails/member').sections.find(s=>s.source==='FB');
 assert.deepEqual(Array.from(detail.entries,e=>[e.points,e.when,e.ruleId,e.ruleVersion]),
  [[3,at,'document-read',2],[8,at+1000,'document-exam',3]]);
 assert.equal(base.total,12);
 const row={kind:'TRAINING',activityId:'train',edition:2,status:'COMPLETED',completedAt:at+2500};
 const rules=new Map([['TRAINING',{points:1}],['TRAINING-train~2',{points:2,version:1,updatedAt:at+100,revisions:[]}]]);
 const combined=summarizeActivityScore(base,[row,row],rules);
 assert.equal(combined.total,11);
 assert.equal(combined.replacedCredits.size,1);
 assert.equal(f.result('functionalPerformanceRuntime/current').centralScoringFrom,at);
});

test('Central FB accepts an explicit zero and restores missing maximum from confirmed attempt evidence',()=>{
 const f=centralTrainingFixture(),at=Date.parse(switchAt);
 const exam=f.data.fbPerformanceAwards[1][1];delete exam.maxScore;
 exam.scoredAt=at+2000;
 f.data.htmlTrainingStates=[['train_member',{uid:'member',trainingId:'train',attempts:[
  {acknowledgedAt:at-50,completedAt:at,score:2,maxScore:5},
  {acknowledgedAt:at+100,completedAt:at+2000,score:4,maxScore:5}]}]];
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(f.result('functionalPerformance/member').total,4);
 const detail=f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FB');
 assert.equal(detail.complete,true);
 assert.equal(detail.total,3);
 assert.equal(detail.entries.find(e=>e.ruleId==='document-exam').points,0);
});

test('Central FB rejects gaps before committing anything and never silently resumes native scoring',()=>{
 for(const change of [
  f=>f.data.functionalScoringRules.splice(1,1),
  f=>delete f.data.functionalScoringRules[0][1].revisions,
  f=>f.data.functionalScoringRules[1][1].revisions.reverse(),
  f=>f.data.functionalScoringRules[1][1].revisions.splice(1,1),
  f=>f.data.functionalScoringRules[0][1].updatedAt='2026-11-26T00:00:00Z',
  f=>delete f.data.fbPerformanceAwards[1][1].maxScore,
  f=>delete f.data.fbPerformanceAwards[0][1].scoredAt,
  f=>f.data.fbPerformanceAwards[1][1].scoredAt=Date.parse(switchAt)+3000,
  f=>f.data.fbPerformanceAwards[1][0]='unlinked',
  f=>f.data.fbPerformanceSummaries[0][1].total=6,
  f=>f.data.fbConfirmedAt=Date.parse(switchAt)-1,
  f=>f.env.fkConfig_.centralScoringFrom='invalid'
 ]){
  const f=centralTrainingFixture();change(f);
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_/,String(change));
  assert.equal(f.writes.length,0);
 }
});

test('Central FB keeps the previously applied historical behavior before the cutover and while disabled',()=>{
 for(const value of [undefined,'2027-01-01T00:00:00.000Z',switchAt]){
  const f=centralTrainingFixture();
  if(value)f.env.fkConfig_.centralScoringFrom=value;else delete f.env.fkConfig_.centralScoringFrom;
  const exam=f.data.fbPerformanceAwards[1][1];
  exam.scoredAt=Date.parse(switchAt)-10000;delete exam.maxScore;
  assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
  assert.equal(f.result('functionalPerformance/member').total,8);
 }
});

test('FB → FK with two attempts across activation keeps the original grade, uses the best attempt time and reconciles duplicates',()=>{
 const f=centralTrainingFixture(),at=Date.parse(switchAt),uid='member';
 const snapshot=projectFbPerformance({effectiveFrom:at-10000,profiles:[{id:uid,uid,active:true,access:true}],
  awards:[],scores:[],ledger:[],configs:[],participations:[],htmlTrainings:[{id:'train'}],
  htmlStates:[{uid,trainingId:'train',version:2,attempts:[
   {acknowledgedAt:at-7000,completedAt:at-6000,score:2,maxScore:5},
   {acknowledgedAt:at,completedAt:at+1000,score:4,maxScore:5}]}]});
 assert.equal(snapshot.totals.member,5);
 f.data.fbPerformanceAwards=snapshot.awards.map(({id,...award})=>[id,{...award,revision:3}]);
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FB');
 assert.deepEqual(Array.from(detail.entries,e=>[e.points,e.ruleVersion]),[[1,undefined],[8,3]]);
 assert.equal(detail.total,9);
 assert.equal(f.result('functionalPerformance/member').total,10);
 assert.equal(f.data.fbPerformanceAwards[1][1].points,4);
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_ALREADY_CURRENT');
 assert.equal(f.writes.filter(w=>w.update.name.endsWith('/functionalPerformance/member')).length,1);
});

test('a new Central rule cannot double an FB credit or accept a stale score even if a supplied total matches',()=>{
 for(const duplicate of [true,false]){
  const f=centralTrainingFixture();
  if(duplicate){
    f.data.fbPerformanceAwards.push(f.data.fbPerformanceAwards[0]);
    f.data.fbPerformanceSummaries[0][1].total++;
  }else{
    f.data.fbPerformanceAwards[0][1].scoredAt=Date.parse(switchAt)-1;
    f.data.fbPerformanceAwards[0][1].updatedAt=Date.parse(switchAt)-5000;
  }
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_FB_/);
  assert.equal(f.writes.length,0);
 }
});

test('Central FC aplica as seis regras pela data do evento e conserva GRA, rodadas e sugestões',()=>{
 const f=centralTrainingFixture(),d=f.data,at=Date.parse(switchAt),uid='member';
 const iso=n=>new Date(at+n).toISOString();
 d.functionalScoringRules.find(([id])=>id==='indicator-analysis')[1]={
  points:9,version:2,updatedAt:iso(10),revisions:[{points:4,version:1,updatedAt:iso(-1)}]};
 d.qmentumScoreEvents=[
  ['input',{uid,rule:'indicator-input',reference:'2026-11',createdAt:iso(0)}],
  ['analysis',{uid,rule:'indicator-analysis',reference:'QM01',createdAt:iso(5)}],
  ['pre',{uid,rule:'indicator-pre',reference:'QM01',createdAt:iso(10)}],
  ['round',{recipientUids:[uid],rule:'indicator-team-ack-credit',reference:'QM01',createdAt:iso(10)}]
 ];
 for(const [kind,prefix] of [['ANALYSIS','analysis'],['ACKNOWLEDGEMENT','ack']]){
  const sourceId=prefix+'-gr-2_'+uid;
  d.occurrenceScoreClaims.push([sourceId,{uid,createdAt:iso(20)}]);
  d.fcPerformanceAwards.push([prefix,{uid,category:'PERFORMANCE',points:1,modality:'OCCURRENCE',sourceId,
    sourceType:'FC_OCCURRENCE_'+kind,evidence:{reportId:'gr-2'}}]);
 }
 d.fcPerformanceAwards.push(
  ['gra',{uid,category:'PERFORMANCE',points:1,sourceType:'FC_OCCURRENCE_ANALYSIS',sourceId:'gra',evidence:{reportId:'10000000-0000-4000-8000-000000000001'}}],
  ['ack-qm',{uid,category:'PERFORMANCE',sourceType:'QMENTUM_PARTICIPATION',modality:'ACKNOWLEDGEMENT',sourceId:'p',points:1}],
  ['review',{uid,category:'PERFORMANCE',sourceType:'QMENTUM_PARTICIPATION',modality:'SUGGESTION',sourceId:'s',points:1}]);
 d.fcPerformanceSummaries[0][1].performanceTotal=8;
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FC');
 assert.equal(detail.complete,true);
 assert.equal(detail.total,3+4+0+6+2+5+3);
 assert.deepEqual(Object.fromEntries(Array.from(detail.entries).filter(e=>e.ruleId).map(e=>[e.ruleId,[e.points,e.ruleVersion]])),{
   'indicator-input':[3,1],'indicator-analysis':[4,1],'indicator-pre':[0,1],'indicator-final':[6,1],'event-pre':[2,1],'event-final':[5,1]
 });
 assert.equal(detail.entries.find(e=>e.ruleId==='event-pre').when,at+20);
 const slim=f.result('functionalActivityDetails/member').sections.find(s=>s.source==='FC');
 assert.equal(slim.entries.filter(e=>e.ruleVersion===1).length,6);
 assert.equal(f.result('functionalPerformance/member').total,12+detail.total);
});

test('Central FC bloqueia regras ausentes, lançamentos repetidos e análises sem comprovante antes da gravação',()=>{
 for(const change of [
  d=>d.functionalScoringRules.splice(d.functionalScoringRules.findIndex(([id])=>id==='indicator-pre'),1),
  d=>d.qmentumScoreEvents.push(d.qmentumScoreEvents[0]),
  d=>d.fcPerformanceSummaries[0][1].performanceTotal++,
  d=>{d.fcPerformanceAwards.push(d.fcPerformanceAwards[0]);d.fcPerformanceSummaries[0][1].performanceTotal+=3;},
  d=>d.qmentumScoreEvents[0][1].createdAt='2027-12-01T00:00:00Z',
  d=>{d.fcPerformanceAwards.push(['miss',{uid:'member',category:'PERFORMANCE',sourceType:'FC_OCCURRENCE_ANALYSIS',sourceId:'analysis-gr-1_member',points:1,evidence:{reportId:'gr-1'}}]);d.fcPerformanceSummaries[0][1].performanceTotal++;}
 ]){
  const f=centralTrainingFixture();
  f.data.qmentumScoreEvents=[['input',{uid:'member',rule:'indicator-input',reference:'QM01',createdAt:switchAt}]];
  change(f.data);
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_/);
  assert.equal(f.writes.length,0);
 }
});

test('Central FC separa a data da resposta do processamento posterior e respeita a desativação',()=>{
 for(const enabled of [true,false]){
  const f=centralTrainingFixture(),d=f.data,at=Date.parse(switchAt),uid='member';
  if(!enabled)delete f.env.fkConfig_.centralScoringFrom;
  const sourceId='analysis-gr-12_member';
  d.occurrenceScoreClaims.push([sourceId,{uid,createdAt:new Date(at-1).toISOString()}]);
  d.fcPerformanceAwards.push(['prior',{uid,category:'PERFORMANCE',sourceType:'FC_OCCURRENCE_ANALYSIS',sourceId,points:1,evidence:{reportId:'gr-12'}}]);
  d.fcPerformanceSummaries[0][1].performanceTotal++;
  d.qmentumScoreEvents=[['at-cut',{uid,rule:'indicator-input',reference:'QM01',createdAt:switchAt}]];
  assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
  const section=f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FC');
  assert.equal(section.total,5);
  assert.equal(section.entries.find(e=>e.when===at-1).ruleVersion,undefined);
  assert.equal(section.entries.find(e=>e.when===at).ruleVersion,enabled?1:undefined);
 }
});

test('FA fornece identidade ao ranking e não soma registros históricos em paralelo à FC',()=>{
 const f=centralTrainingFixture(),d=f.data;
 d.faPerformanceAwards=[['history',{uid:'member',category:'PERFORMANCE',points:100}]];
 d.faPerformanceSummaries=[['member',{uid:'member',total:100}]];
 d.fcPerformanceAwards.push(['legacy',{...d.fcPerformanceAwards[0][1],sourceType:'FA_OCCURRENCE_VERIFIED',points:2}]);
 d.fcPerformanceSummaries[0][1].performanceTotal+=2;
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(f.result('functionalPerformance/member').total,12);
 assert.equal(f.result('functionalPerformanceDetails/member').sections.some(s=>s.source==='FA'),false);
 const calls=JSON.stringify(f.requests);
 assert.doesNotMatch(calls,/faPerformance|checklistScoreOutbox|evaluationChecklistTransfers/);
 for(const name of ['users','userCategories'])assert.ok(f.requests.some(r=>r.body?.structuredQuery?.from[0].collectionId===name&&r.url.includes('/projects/'+functionalDeploymentConfig.faProject+'/')));
});

test('Central recusa cópia de Checklist ou ocorrência no saldo FB mesmo quando a soma fecha',()=>{
 for(const modality of ['CHECKLIST','OCCURRENCE']){
  const f=centralTrainingFixture(),d=f.data;
  d.fbPerformanceAwards.push(['duplicate',{uid:'member',category:'PERFORMANCE',revision:3,points:1,modality}]);
  d.fbPerformanceSummaries[0][1].total++;
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_FB_EXTERNAL_CREDIT/);
  assert.equal(f.writes.length,0);
 }
});

test('Central usa o vínculo confirmado na FA e exclui contas sem autorização do ranking',()=>{
 const f=centralTrainingFixture(),d=f.data;
 for(const [uid,profile,assignment] of [['inactive',{active:false},{}],['blocked',{access:false},{}],
   ['wrong-user',{},{uid:'other'}],['pending',{},{identityStatus:'PENDING'}],
   ['conflict',{},{memberCategories:['RESIDENTE','EFETIVO']}],['substitute',{email:'sahmtbh@gmail.com'},{memberCategories:['SUBSTITUTO']}],['resident',{email:'wx2901@gmail.com'},{memberCategories:['RESIDENTE']}]]){
  const email=profile.email||uid+'@example.test';
  d.users.push([uid,{uid,email,active:true,access:true,...profile}]);
  d.userCategories.push([f.env.sha256Hex_(JSON.stringify(email)),{uid,email,schemaVersion:1,identityStatus:'LINKED',memberCategories:['EFETIVO'],...assignment}]);
 }
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const scores=f.writes.map(row=>row.update?.name).filter(path=>path?.includes('/functionalPerformance/'));
 assert.deepEqual(Array.from(scores,path=>path.split('/').pop()).sort(),['member','resident','substitute']);
});

test('Central mantém os valores versionados de FG e FJ uma única vez na presença do histórico FA',()=>{
 const f=centralTrainingFixture({versionedChecklist:true,versionedSchedule:true}),d=f.data;
 d.faPerformanceAwards=[
  ['check',{uid:'member',sourceType:'CHECKLIST',sourceId:'2026-11-23',points:1}],
  ['delay',{uid:'member',sourceType:'ATRASO',sourceId:'delay',points:-2}]
 ];
 d.faPerformanceSummaries=[['member',{uid:'member',total:-1}]];
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const sections=f.result('functionalPerformanceDetails/member').sections;
 assert.deepEqual(Array.from(sections.find(s=>s.source==='FG').entries,e=>e.points),[4]);
 assert.deepEqual(Array.from(sections.find(s=>s.source==='FJ').entries,e=>e.points).sort((a,b)=>a-b),[-7,-3,-2]);
 assert.equal(f.result('functionalPerformance/member').total,12+4-12);
 assert.doesNotMatch(JSON.stringify(f.requests),/faPerformance/);
});

test('FD não fornece saldo, lote diário ou ajuste manual para o ranking FK na virada da Central',()=>{
 for(const enabled of [false,true]){
  const f=centralTrainingFixture(),d=f.data;
  if(!enabled)delete f.env.fkConfig_.centralScoringFrom;
  d.fdPerformanceAwards=[['legacy',{uid:'member',points:200}]];
  d.sahmtPerformanceSummaries=[['member',{uid:'member',total:200}]];
  d.sahmtPerformanceManual=[['manual',{uid:'member',points:200}]];
  assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
  const sections=f.result('functionalPerformanceDetails/member').sections;
  assert.equal(sections.some(section=>section.source==='FD'),false);
  assert.equal(f.result('functionalPerformance/member').total,12);
  assert.doesNotMatch(JSON.stringify(f.requests),/rotinas-8a617|fdPerformance|sahmtPerformance|sahmtDaily/);
 }
});

test('Central FE concilia os dois canais, usa a primeira entrega e preserva o recibo de zero para a convocação',()=>{
 const f=centralTrainingFixture({fkSurveys:true,proofs:true}),d=f.data,uid='member',at=Date.parse('2026-11-26T15:00:00Z');
 d.fePerformanceAwards.push(['member_epidemiological_2026',{uid,survey:'epidemiological',cycle:'2026',category:'PERFORMANCE',points:1}]);
 d.fePerformanceSummaries[0][1].total=2;
 d.occupationalVaccinations=[2027,2026].map(year=>[uid+'_'+year,{uid,year,version:1,createdAt:at+year-2026}]);
 for(const [id,points] of Object.entries({'participation-climate':3,'participation-stress':0,'participation-epidemiological':4,
   'vaccination-history':6,'vaccination-proof':7,'professional-proof':8})){
  const rule=d.functionalScoringRules.find(([name])=>name===id)[1];
  Object.assign(rule,{points:99,version:2,updatedAt:new Date(at+1500).toISOString(),revisions:[{...rule,points}]});
 }
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const base=f.result('functionalPerformance/member'),sections=f.result('functionalActivityDetails/member').sections;
 assert.equal(base.total,11+3+4+6+7+8);
 const runtime=f.result('functionalPerformanceRuntime/current');
 assert.equal(runtime.feScoringPolicy,'CENTRAL_FE_V1');
 assert.equal(runtime.proofPointsPerTheme,undefined);
 assert.equal(runtime.vaccinationHistoryPointsPerPerson,undefined);
 const entries=sections.flatMap(s=>s.entries).filter(e=>e.ruleId&&/^(participation-|vaccination-|professional-)/.test(e.ruleId));
 assert.equal(entries.length,6);
 assert.deepEqual(Object.fromEntries(entries.map(e=>[e.ruleId,[e.points,e.ruleVersion]])),{
  'participation-climate':[3,1],'participation-stress':[0,1],'participation-epidemiological':[4,1],
  'vaccination-history':[6,1],'vaccination-proof':[7,1],'professional-proof':[8,1]});
 assert.equal(base.obligationCredits.filter(c=>c.kind==='SURVEY').length,3);
 const row={kind:'SURVEY',activityId:'climate',edition:'2026',deadlineAt:at+100,status:'COMPLETED',completedAt:at};
 const stress={...row,activityId:'stress',status:'OVERDUE',completedAt:null};
 const merged=summarizeActivityScore(base,[row,row,stress],new Map([['SURVEY',{points:2,version:1,updatedAt:at-1}]]));
 assert.equal(merged.total,base.total-3+2+2);
 assert.equal(merged.replacedCredits.size,2);
 assert.doesNotMatch(JSON.stringify(f.requests),/feVaccinationUpdatedPerformance|climateResponses|stressResponses|epidemiologicalResponses/);
});

test('Central FE mantém valores históricos antes do corte e aplica a revisão no instante exato',()=>{
 const f=centralTrainingFixture({proofs:true}),at=Date.parse(switchAt);
 f.data.feVaccinationProofs[1][1].uploadedAt=at-1;
 f.data.professionalRegistrationFiles[1][1].uploadedAt=at;
 for(const [id,d] of f.data.functionalScoringRules)if(id.endsWith('-proof'))d.points=5;
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(f.result('functionalPerformance/member').total,12+1+5);
});

test('Central FE interrompe a publicação antes de escrever se faltar histórico, identidade, recibo ou conciliação',()=>{
 for(const change of [
  d=>d.functionalScoringRules.splice(d.functionalScoringRules.findIndex(([id])=>id==='vaccination-proof'),1),
  d=>d.fePerformanceAwards[0][0]='invalido',
  d=>d.fePerformanceAwards.push(d.fePerformanceAwards[0]),
  d=>d.fePerformanceSummaries[0][1].total++,
  d=>d.fePerformanceAwards[0][1].survey='unknown',
  d=>d.functionalPerformanceAwards[1][1].points=3
 ]){
  const f=centralTrainingFixture({fkSurveys:true});change(f.data);
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_(FE_|RULE_REQUIRED)/);
  assert.equal(f.writes.length,0);
 }
});

test('Central FE usa a primeira confirmação entre FE e FK e dispensa regras novas antes da ativação',()=>{
 for(const active of [false,true]){
  const f=centralTrainingFixture({fkSurveys:true});
  if(!active)delete f.env.fkConfig_.centralScoringFrom;
  f.data.nativeReceiptTime='2026-11-24T15:00:00.000Z';
  f.data.functionalScoringRules.find(([id])=>id==='participation-climate')[1].points=9;
  assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
  const credits=f.result('functionalPerformance/member').obligationCredits.filter(c=>c.activityId==='climate');
  assert.equal(credits.length,1);
  assert.equal(credits[0].points,1);
  assert.equal(credits[0].earnedAt,Date.parse(active?f.data.nativeReceiptTime:'2026-11-26T15:00:00.000Z'));
  assert.equal(JSON.stringify(f.requests).includes('functionalScoringRules/participation-climate'),active);
 }
});

test('FK exige as regras FF na ativação e aceita o valor já salvo antes do versionamento',()=>{
 const f=centralTrainingFixture();
 const defaults=f.data.functionalScoringRules.filter(([id])=>['TRAINING','SURVEY'].includes(id));
 defaults.forEach(([,r])=>{delete r.revisions;r.version=3;});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(f.result('functionalPerformance/member').centralScoringFrom,Date.parse(switchAt));
 assert.equal(f.result('functionalPerformanceRuntime/current').ffScoringPolicy,'CENTRAL_FF_V1');
 for(const key of ['TRAINING','SURVEY','obligation-late','obligation-self','obligation-monthly']){
  const missing=centralTrainingFixture();
  missing.data.functionalScoringRules=missing.data.functionalScoringRules.filter(([id])=>id!==key);
  assert.throws(()=>missing.env.syncTeamPerformance_(),/FK_SCORING_RULE_REQUIRED/);
  assert.equal(missing.writes.length,0);
 }
});

test('Central FG exige versão e valor válido desde o dia de serviço da ativação, antes de gravar o FK',()=>{
 for(const patch of [{rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'},{ruleVersion:null},{ruleVersion:0},{ruleVersion:1.5},{day:'2026-11-31'}]){
  const f=centralTrainingFixture({versionedChecklist:true});
  Object.assign(f.data.fgPerformanceLedger[0][1],{day:'2026-11-25'},patch);
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_FG_EVIDENCE_REQUIRED/);
  assert.equal(f.writes.length,0);
 }
 const f=centralTrainingFixture({versionedChecklist:true});
 f.data.fgPerformanceLedger[0][1].day='2026-11-25';
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FG').total,4);
});

test('FK exige as quatro regras FI antes da ativação conjunta',()=>{
 for(const key of ['fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack']){
  const f=centralTrainingFixture();
  f.data.functionalScoringRules=f.data.functionalScoringRules.filter(([id])=>id!==key);
  assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_RULE_REQUIRED/);
  assert.equal(f.writes.length,0);
 }
});

test('FJ exige a versão após a virada, preserva meio ponto histórico e não multiplica o débito novamente',()=>{
 const prepare=()=>{
  const f=centralTrainingFixture({versionedSchedule:true});
  const rows=f.data.fjPerformanceLedger;
  Object.assign(rows[0][1],{points:-0.5,date:'2026-11-10'});
  for(const [,entry] of rows.slice(1))entry.date='2026-11-25';
  f.data.fjPerformanceSummaries[0][1].total=-9.5;
  return f;
 };
 const f=prepare();
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const detail=f.result('functionalPerformanceDetails/member').sections.find(s=>s.source==='FJ');
 assert.equal(detail.total,-9.5);
 assert.deepEqual(Array.from(detail.entries,e=>e.points).sort((a,b)=>a-b),[-7,-2,-0.5]);
 for(const patch of [{ruleVersion:0},{rule:null},{eventVersion:0},{date:'2026-11-31'}]){
  const invalid=prepare();
  Object.assign(invalid.data.fjPerformanceLedger[1][1],patch);
  assert.throws(()=>invalid.env.syncTeamPerformance_(),/FK_SCORING_FJ_EVIDENCE_REQUIRED/);
  assert.equal(invalid.writes.length,0);
 }
});

test('Central FA a FK valida as 13 regras propostas e os três grupos antes de publicar',async()=>{
 const {scoringSections}=await import('../src/scoring-sections.js');
 const keys=['participation-climate','participation-stress','participation-epidemiological','professional-proof',
   'vaccination-history','vaccination-proof','obligation-self','obligation-late','obligation-monthly',
   'fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack'];
 const items=scoringSections.flatMap(section=>section.items||[]);
 function prepare(){
   const f=centralTrainingFixture({allGroups:true});
   for(const key of keys){
     assert.equal(items.filter(([id])=>id===key).length,1,key);
     const rule=f.data.functionalScoringRules.find(([id])=>id===key)[1];
     rule.points=key.endsWith('-minimum')?2:1;
   }
   return f;
 }
 for(const key of keys){
   const f=prepare();
   f.data.functionalScoringRules=f.data.functionalScoringRules.filter(([id])=>id!==key);
   assert.throws(()=>f.env.syncTeamPerformance_(),/FK_SCORING_RULE_REQUIRED/,key);
   assert.equal(f.writes.length,0,key);
 }
 const f=prepare();
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 for(const [uid,group] of [['member','team'],['resident','resident'],['substitute','substitute']]){
   const summary=f.result('functionalPerformance/'+uid);
   assert.equal(summary.institutionalGroup,group);
   assert.equal(summary.centralScoringFrom,Date.parse(switchAt));
   const sections=f.result('functionalActivityDetails/'+uid).sections;
   assert.equal(sections.flatMap(row=>row.entries).reduce((sum,row)=>sum+row.points,0),summary.total);
 }
 assert.equal(f.writes.some(row=>row.update.name.endsWith('/functionalPerformance/ambiguous')),false);
 const written=f.writes.length;
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_ALREADY_CURRENT');
 assert.equal(f.writes.length,written);
});

test('monthly V5 resets for all groups, rejects duplicate protocols and restores debit after annulment',()=>{
 const {env}=performanceFixture({allGroups:true});
 const users=['member','resident','substitute'];
 const records=Array.from({length:11},(_,i)=>{
  const id='00000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
  return {id,value:{uid:'member',reportId:id,formId:'F01',anonymous:false,createdAt:'2026-12-04T16:00:00Z'}};
 });
 const check=(rows,decisions=[])=>{
  const ledger={rows:[],totals:new Map()},totals=new Map(users.map(uid=>[uid,0]));
  env.fkAddMonthlyOccurrencePoints_(ledger,rows,decisions,totals,new Map(),Date.parse('2026-12-13T20:00:00Z'));
  assert.equal(new Set(ledger.rows.map(r=>r.id)).size,ledger.rows.length);
  return Array.from(totals.values());
 };
 for(const [n,value] of [[0,-5],[1,5],[2,5.2],[3,5.4],[11,7]]){
  assert.deepEqual(check(records.slice(0,n)),[value,-5,-5]);
 }
 assert.deepEqual(check(records.slice(0,3).map((r,i)=>({...r,value:{...r.value,uid:users[i]}}))),[5,5,5]);
 assert.deepEqual(check(records.slice(0,1),[{id:records[0].id,value:{status:'ANNULLED'}}]),[-5,-5,-5]);
 assert.throws(()=>check([records[0],records[0]]),/RECORD_INVALID/);
});

test('Perfis suspensos ou reativados não recuperam os lançamentos antigos na consolidação',()=>{
 for(const disabled of [true,false]){
  const {env,writes,data}=performanceFixture({moreOccurrences:true});
  data.participation={[participationKey('member')]:{disabled,since:Date.now()+864000000000,version:2}};
  env.syncTeamPerformance_();
  const fields=kind=>env.decodeFirestoreFields_(writes.find(row=>row.update.name.endsWith('/'+kind)).update.fields);
  assert.equal(fields('functionalPerformance/member').total,0);
  assert.equal(fields('functionalActivityDetails/member').sections.flatMap(s=>s.entries).length,0);
  assert.equal(JSON.parse(fields('functionalPerformanceRuntime/current').teamRows).some(r=>r.uid==='member'),!disabled);
 }
});

test('FK · atividade voluntária privada só inclui créditos posteriores e preserva a dispensa',()=>{
 const {env,writes,data}=performanceFixture();
 const key=participationKey('member'),since=Date.parse('2026-11-24T00:00:00Z');
 env.fkVoluntaryKey_=id=>id===key;
 data.participation={[key]:{disabled:false,version:2,since,privateScore:true}};
 assert.equal(env.fkParticipation_('member',data.participation).evaluationInactive,true);
 env.syncTeamPerformance_();
 const fields=kind=>env.decodeFirestoreFields_(writes.find(row=>row.update.name.endsWith('/'+kind)).update.fields);
 const entries=fields('functionalActivityDetails/member').sections.flatMap(s=>s.entries);
 assert.ok(entries.length>0);
 assert.ok(entries.every(row=>row.points>0&&(Number(row.when)||Date.parse(row.when))>since));
 assert.equal(fields('functionalPerformance/member').total,entries.reduce((sum,r)=>sum+r.points,0));
 const ranking={rows:JSON.parse(fields('functionalPerformanceRuntime/current').teamRows),totals:[{uid:'member',cents:100}]};
 for(const viewer of ['member','other']){
  const visible=env.fkVisibleRanking_(ranking,viewer);
  assert.equal(visible.rows.some(r=>r.uid==='member'),viewer==='member');
  assert.equal(env.fkVisibleRanking_(ranking,viewer,true).rows.length,1);
  assert.equal(visible.totals.length,viewer==='member'?1:0);
 }
 const ledger={rows:[],totals:new Map()},totals=new Map([['member',0]]);
 const at=Date.parse('2026-12-10T12:00Z');
 const reports=[at-1,at,at+1].map((createdAt,i)=>{
  const id='00000000-0000-4000-8000-00000000000'+i;
  return {id,value:{uid:'member',anonymous:false,reportId:id,formId:'F01',createdAt}};
 });
 env.fkAddMonthlyOccurrencePoints_(ledger,reports,[],totals,new Map(),at+10,{[key]:{disabled:false,since:at,privateScore:true}});
 assert.equal(totals.get('member'),10);
 assert.equal(ledger.rows.length,1);
 assert.equal(ledger.rows[0].value.occurrenceCount,1);
});
