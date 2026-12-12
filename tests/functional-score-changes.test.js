import {functionalDeploymentConfig} from './helpers/functional-deployment-config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createFunctionalAuthWorker} from '../worker-functional-auth/worker.js';

const gateway=readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');

test('worker checks for score changes separately from the unconditional recovery',async()=>{
  const actions=[];
  const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
    actions.push(JSON.parse(JSON.parse(body).payload).action);
    return Response.json({code:'FK_PERFORMANCE_ALREADY_CURRENT'});
  }});
  const env={APPS_SCRIPT_URL:'https://example.test',FK_HMAC_SECRET:'x'.repeat(32)};
  for(const cron of ['*/2 * * * *','0 5 * * *','50 2 * * SUN'])await worker.scheduled({cron},env);
  assert.deepEqual(actions,['SYNC_CHANGED_SCORES','SYNC_TEAM_PERFORMANCE']);
});

test('score check skips unchanged sources and retries until a changed snapshot commits',()=>{
  let changes=false,attempts=0,locked=false;
  const scope={LockService:{getUserLock:()=>({tryLock:()=>{locked=true;return true;},releaseLock:()=>{locked=false;}})},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>String(Date.now()-60_000)})}};
  vm.runInNewContext(gateway,scope);scope.fkConfig_=functionalDeploymentConfig;
  scope.fkScoresChanged_=()=>changes;
  scope.consolidateTeamPerformance_=(force,cutoff)=>{
    assert.equal(locked,true);assert.equal(force,true);assert.ok(Number.isSafeInteger(cutoff));
    if(++attempts===1)throw Error('FK_PERFORMANCE_FC_PENDING');
    return {code:'FK_PERFORMANCE_SYNCED'};
  };
  assert.equal(scope.syncChangedScores_().code,'FK_PERFORMANCE_ALREADY_CURRENT');
  changes=true;
  assert.throws(()=>scope.syncChangedScores_(),/FK_PERFORMANCE_FC_PENDING/);
  assert.equal(locked,false);
  assert.equal(scope.syncChangedScores_().code,'FK_PERFORMANCE_SYNCED');
  assert.equal(attempts,2);
});

test('Firestore markers detect committed revisions, including changes without a positive total',()=>{
  const before=Date.parse('2026-12-01T15:00:00.000Z');
  const cutoff=before+120_000;
  let changedProject,changedCollection,manualGrade=false,unavailable=false,initialPublication=false,updatesIncluded=true,proofLimit=1;
  const scope={UrlFetchApp:{fetch:()=>({getResponseCode:()=>initialPublication?404:200,getContentText:()=>JSON.stringify({fields:{vaccinationUpdatesIncluded:{booleanValue:updatesIncluded},proofPointsPerTheme:{integerValue:String(proofLimit)},occurrenceRegistrationPolicy:{stringValue:"MONTHLY_2_AUTO_REGISTRATIONS_V4"},publishedAt:{timestampValue:new Date(before).toISOString()}}})}),fetchAll:requests=>requests.map(request=>{
    const input=JSON.parse(request.payload);
    assert.equal(input.readTime,new Date(cutoff).toISOString());
    if(input.structuredQuery?.from[0].collectionId==='feVaccinationUpdatedPerformanceAwards')
      assert.equal(input.structuredQuery.where.fieldFilter.value.integerValue,String(before));
    const rows=input.documents?.map(name=>{
      const changed=name.includes('/'+changedProject+'/')&&name.endsWith('/rankingSignals/current');
      if(changed||!name.endsWith('/rankingSignals/current'))
        return {found:{name,updateTime:new Date(changed?before+1:before).toISOString()}};
      return {missing:name};
    }) ?? ((manualGrade&&input.structuredQuery.from[0].collectionId==='functionalContributionTotals')||
      input.structuredQuery.from[0].collectionId===changedCollection
      ?[{document:{name:'confirmed'}}]:[{readTime:input.readTime}]);
    return {getResponseCode:()=>unavailable?403:200,getContentText:()=>JSON.stringify(rows)};
  })}};
  vm.runInNewContext(gateway,scope);scope.fkConfig_=functionalDeploymentConfig;
  scope.getFkSnapshotAccessToken_=()=> 'synthetic';
  assert.equal(scope.fkScoresChanged_(before,cutoff),false);
  assert.equal(scope.fkScoresChanged_(Date.parse('2026-12-31T23:00:00-03:00'),Date.parse('2027-01-01T00:00:10-03:00')),true);
  updatesIncluded=false;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  updatesIncluded=true;
  proofLimit=0;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  proofLimit=1;
  initialPublication=true;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  initialPublication=false;
  for(const project of ['fixture-fc','fixture-fe','fixture-fg','fixture-fj']){
    changedProject=project;
    assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  }
  changedProject=undefined;
  for(const collection of ['qmentumScoreEvents','fgPerformanceLedger','occurrenceAudit','occurrenceRegistrationReviews','occurrenceRegistrationExceptions','feVaccinationUpdatedPerformanceAwards']){
    changedCollection=collection;
    assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  }
  changedCollection=undefined;
  manualGrade=true;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  unavailable=true;
  assert.throws(()=>scope.fkScoresChanged_(before,cutoff),/FK_SCORE_SIGNAL_UNAVAILABLE/);
});

test('measures only eligible records newly captured in this ranking cutoff',()=>{
  const scope={};
  vm.runInNewContext(gateway,scope);
  const entry=(uid,sourceCommittedAt)=>({value:{uid,points:1},sourceCommittedAt});
  const sample=scope.fkRankingBatchSamples_([{source:'FG',rows:[entry('eligible',99),entry('eligible',102),
    entry('eligible',105),entry('other',108),entry('eligible',111)]}],['eligible'],100,110,{});
  assert.deepEqual(JSON.parse(JSON.stringify(sample)),{FG:{count:2,oldestAt:102,newestAt:105,batch:110}});
});
