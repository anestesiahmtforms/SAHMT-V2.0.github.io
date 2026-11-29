import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createFunctionalAuthWorker} from '../worker-functional-auth/worker.js';

const source=readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');

test('FK details reproduce the consolidated ledger and keep occurrence contents out of the profile',()=>{
 const env={};vm.runInNewContext(source,env);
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

test('FK consolidates only when the weekly trigger fires',async()=>{
 const config=readFileSync(new URL('../worker-functional-auth/wrangler.toml',import.meta.url),'utf8');
 const weekly=config.match(/^crons = \["([^"]+)"\]$/m)?.[1];
 assert.equal(weekly,'50 2 * * SUN');
 let calls=0;
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
  calls++;
  assert.equal(JSON.parse(JSON.parse(body).payload).action,'SYNC_TEAM_PERFORMANCE');
  return Response.json({code:'FK_PERFORMANCE_SYNCED'});
 }});
 const env={FK_HMAC_SECRET:'x'.repeat(32),APPS_SCRIPT_URL:'https://example.test/script'};
 await worker.scheduled({cron:'17 * * * *'},env);
 assert.equal(calls,0);
 await worker.scheduled({cron:weekly},env);
 assert.equal(calls,1);
});

test('FK administrative lookup checks the actor and active effective assignment before reading a single profile',()=>{
 const requests=[];
 const env={UrlFetchApp:{fetchAll(input){return input.map(({url,...options})=>this.fetch(url,options));},fetch(url,options){
  requests.push([url,options.method]);
  if(url.includes('/functionalPerformance/'))return {getResponseCode:()=>404};
  if(url.includes('/functionalRecognition/'))return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({fields:{uid:{stringValue:'person'},message:{stringValue:'Mensagem individual'},teamJoinedOn:{stringValue:'2019-09-01'}}})};
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({fields:{uid:{stringValue:'person'},schemaVersion:{integerValue:'1'},
   updatedAt:{integerValue:'1'},sources:{mapValue:{fields:{}}}}})};
 }}};
 vm.runInNewContext(source,env);
 env.getFkSnapshotAccessToken_=()=> 'synthetic';
 env.sha256Hex_=()=> 'roster-id';
 env.readFaDocument_=(_token,path)=>path==='users/person'?{uid:'person',email:'person@example.test',active:true,access:true}:assignment;
 let assignment={schemaVersion:1,identityStatus:'LINKED',uid:'person',email:'person@example.test',memberCategories:['EFETIVO']};
 for(const group of ['EQUIPE','GESTOR','ADMINISTRADOR']){
  env.authorizeFaUser_=()=>({group,administrator:false});
  assert.throws(()=>env.readTeamOverview_('login','person'),/FK_AUTH_DENIED/);
 }
 env.authorizeFaUser_=()=>({group:'ADMINISTRADOR',administrator:true});
 for(const categories of [['RESIDENTE_1'],['SUBSTITUTO'],['EFETIVO','SUBSTITUTO']]){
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
