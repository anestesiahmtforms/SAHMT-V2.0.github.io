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
 scope.getFkSnapshotAccessToken_=()=>'fixture-token';
 const result=scope.readActivityRanking_({group:'team'});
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
 scope.fkPreviewAccount_=()=>false;
 scope.getFkSnapshotAccessToken_=()=>'fixture-token';
 const result=scope.readActivityRanking_({group:'team',subjectUid:'member'});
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
 scope.readFaDocument_=(_token,path)=>path.startsWith('users/')?{uid,...options}:null;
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

test('FK consolidates daily at 02:00 Brasília and ignores the retired weekly trigger',async()=>{
 const config=readFileSync(new URL('../worker-functional-auth/wrangler.toml',import.meta.url),'utf8');
 const [daily,changes]=JSON.parse(config.match(/^crons = (\[.+\])$/m)[1]);
 assert.equal(changes,'*/2 * * * *');
 assert.equal(daily,'0 5 * * *');
 let calls=0;
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
  calls++;
  assert.equal(JSON.parse(JSON.parse(body).payload).action,'SYNC_TEAM_PERFORMANCE');
  return Response.json({code:'FK_PERFORMANCE_SYNCED'});
 }});
 const env={FK_HMAC_SECRET:'x'.repeat(32),APPS_SCRIPT_URL:'https://example.test/script'};
 await worker.scheduled({cron:'50 2 * * SUN'},env);
 assert.equal(calls,0);
 await worker.scheduled({cron:daily},env);
 assert.equal(calls,1);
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
   return json((data[target]||[]).map(([id,value])=>{
    if(pooledOccurrences&&target==='fcPerformanceAwards'&&!select.fields.some(field=>field.fieldPath==='evidence.poolId')){
     const {poolId,...evidence}=value.evidence;
     value={...value,evidence};
    }
    return {document:document(prefix+target+'/'+id,value)};
   }));
  }
  const collection=url.split('/documents/')[1].split('/')[0];
  const runtime={projectId:project,enabled:true,effectiveFrom:'2026-11-01T00:00:00.000Z'};
  const result={
   fbPerformanceRuntime:{...runtime,mode:'FB_ONLY'},fcPerformanceRuntime:{...runtime,mode:'FC_ONLY',performanceDirty:false,performanceRevision:4},
   fePerformanceRuntime:{...runtime,mode:'FE_ONLY'},fgPerformanceRuntime:{...runtime,status:'ACTIVE',rule:fgRule},
   fbPerformanceReference:{status:'CONFIRMED',revision:3,eligibleCount:1},
   fcPerformanceReference:{performanceStatus:'CONFIRMED',performanceRevision:4,eligibleCount:data.fcPerformanceSummaries.length},fePerformanceReference:{eligibleCount:1}
  }[collection];
  return json({fields:env.toFirestoreFields_(result)});
 }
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
 assert.equal(requests.some(({body})=>body?.structuredQuery?.select?.fields.some(field=>field.fieldPath==='evidence.poolId')),true);
});

test('two identified records automatically earn eight points and annulment reverses the credit',()=>{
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
 assert.equal(find('/functionalPerformance/member').occurrencePoints,4);
 assert.equal(find('/functionalPerformance/second-reporter').occurrencePoints,-4);
 const entries=find('/functionalActivityDetails/member').sections.find(section=>section.source==='FC').entries;
 assert.deepEqual(entries.filter(entry=>entry.occurrenceMonth).map(({points,occurrenceCount,occurrenceMonth})=>[points,occurrenceCount,occurrenceMonth]),
  [[-4,2,'2026-12'],[8,2,'2026-12']]);
 assert.doesNotMatch(JSON.stringify(entries),/00000000-0000|Registro de ocorrência/);
 const total=new Map([['member',0]]),ledger={rows:[],totals:new Map()};
 const days=[audit(7,'2027-01-01T02:00:00.000Z'),audit(8,'2027-01-01T02:59:59.999Z'),
  audit(9,'2027-01-01T03:00:00.000Z'),audit(10,'2027-01-02T12:00:00.000Z')];
 const decisions=[];
 const toRecords=rows=>rows.map(([id,value])=>({id,value}));
 const cutoff=Date.parse('2027-01-10T12:00:00.000Z');
 env.fkAddMonthlyOccurrencePoints_(ledger,toRecords(days),decisions,total,new Map(),cutoff);
 assert.equal(total.get('member'),8);
 assert.deepEqual(ledger.rows.map(row=>[row.value.points,row.value.occurrenceMonth]),[[-4,'2026-12'],[8,'2026-12'],[-4,'2027-01'],[8,'2027-01']]);
 decisions.push({id:days[1][0],value:{status:'ANNULLED',updatedAt:'2027-01-03T12:00:00.000Z'}});
 const recalc=new Map([['member',0]]),reviewedLedger={rows:[],totals:new Map()};
 env.fkAddMonthlyOccurrencePoints_(reviewedLedger,toRecords(days),decisions,recalc,new Map(),cutoff);
 assert.equal(recalc.get('member'),0);
 assert.deepEqual(reviewedLedger.rows.map(row=>row.value.points),[-4,-4,8]);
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
 assert.deepEqual(score([]),[['2026-12',-4,2],['2026-12',8,2]]);
 assert.deepEqual(score([{id:ids[0],value:{status:'ANNULLED'}}]),[['2026-12',-4,1]]);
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

test('daily consolidation ranks all three groups and publishes individual performance only for effective members',()=>{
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

test('FK reads FB awards and referenced metadata only once',()=>{
 const f=performanceFixture({fgRule:'FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2'});
 assert.equal(f.env.syncTeamPerformance_().code,'FK_PERFORMANCE_SYNCED');
 const queries=f.requests.flatMap(({body})=>body?.structuredQuery?.from?.map(({collectionId})=>collectionId)||[]);
 assert.deepEqual(queries.filter(name=>name==='fbPerformanceAwards'),['fbPerformanceAwards']);
 assert.deepEqual(queries.filter(name=>['occurrenceFollowups','occurrenceScoreClaims','htmlTrainings'].includes(name)),[]);
 const names=f.requests.flatMap(({body})=>body?.documents??[]).map(name=>name.split('/documents/')[1])
   .filter(name=>!name.startsWith('functionalScoringRules/')).sort();
 assert.deepEqual(names,['htmlTrainings/train','occurrenceFollowups/case','occurrenceScoreClaims/claim']);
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
