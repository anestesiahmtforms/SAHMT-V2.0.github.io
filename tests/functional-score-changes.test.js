import {gzipSync,gunzipSync} from 'node:zlib';
import {functionalDeploymentConfig} from './helpers/functional-deployment-config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createFunctionalAuthWorker} from '../worker-functional-auth/worker.js';

const gateway=readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');

test('a personal view can request a guarded check without forcing an administrative rebuild',async()=>{
 const worker=createFunctionalAuthWorker({fetchImpl:async(_url,{body})=>{
   assert.equal(JSON.parse(JSON.parse(body).payload).action,'CHECK_TEAM_PERFORMANCE');
   return Response.json({code:'FK_PERFORMANCE_ALREADY_CURRENT'});
 }});
 const origin='https://example.test';
 const res=await worker.fetch(new Request(origin+'/v1/functional/ranking-refresh',{method:'POST',headers:{Origin:origin},
   body:JSON.stringify({faIdToken:'a'.repeat(120),checkOnly:true})}),{FK_AUTH_ORIGIN:origin,APPS_SCRIPT_URL:origin,FK_HMAC_SECRET:'x'.repeat(32)});
 assert.equal(res.status,200);
});

test('score check skips unchanged sources and retries until a changed snapshot commits',()=>{
  let changes=false,attempts=0,locked=false;
  const scope={LockService:{getUserLock:()=>({tryLock:()=>{locked=true;return true;},releaseLock:()=>{locked=false;}})},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>String(Date.now()-60_000)})}};
  vm.runInNewContext(gateway,scope);scope.fkConfig_=functionalDeploymentConfig;
  scope.fkRefreshSources_=()=>Date.now();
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
  const scope={UrlFetchApp:{fetch:()=>({getResponseCode:()=>initialPublication?404:200,getContentText:()=>JSON.stringify({fields:{vaccinationHistoryPointsPerPerson:{integerValue:updatesIncluded?"1":"0"},proofPointsPerTheme:{integerValue:String(proofLimit)},rosterPolicy:{stringValue:"LINKED_ACTIVE_GROUPS_V3"},occurrenceRegistrationPolicy:{stringValue:"MONTHLY_FIRST_PLUS_EXTRAS_V5"},publishedAt:{timestampValue:new Date(before).toISOString()}}})}),fetchAll:requests=>requests.map(request=>{
    const input=JSON.parse(request.payload);
    assert.equal(input.readTime,new Date(cutoff).toISOString());
    if(input.structuredQuery?.from[0].collectionId==='occupationalVaccinations')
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
  const rosterPolicy=scope.FK_ROSTER_POLICY_;
  scope.FK_ROSTER_POLICY_='NEXT_ROSTER';
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  scope.FK_ROSTER_POLICY_=rosterPolicy;
  assert.equal(scope.fkScoresChanged_(Date.parse('2026-12-31T23:00:00-03:00'),Date.parse('2027-01-01T00:00:10-03:00')),true);
  updatesIncluded=false;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  updatesIncluded=true;
  proofLimit=0;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  proofLimit=1;
  scope.fkConfig_={...functionalDeploymentConfig,centralScoringFrom:new Date(cutoff+1).toISOString()};
  assert.equal(scope.fkScoresChanged_(before,cutoff),false);
  scope.fkConfig_.centralScoringFrom=new Date(cutoff).toISOString();
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  scope.fkConfig_=functionalDeploymentConfig;
  initialPublication=true;
  assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  initialPublication=false;
  for(const project of ['fixture-fc','fixture-fe','fixture-fg','fixture-fj']){
    changedProject=project;
    assert.equal(scope.fkScoresChanged_(before,cutoff),true);
  }
  changedProject=undefined;
  for(const collection of ['qmentumScoreEvents','fgPerformanceLedger','occurrenceAudit','occurrenceRegistrationReviews','occurrenceRegistrationExceptions','occupationalVaccinations']){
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

test('FK checks consecutive requests and can recover immediately after a failed check',()=>{
 const now=Date.parse('2026-12-12T15:00:00Z');
 let previous=now-60000,changed=false,checks=0;
 const scope={Date:class extends Date{static now(){return now;}},
  LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='FK_PERFORMANCE_UPDATED_AT'?String(previous):'{"stage":"ok","checkedAt":'+now+'}',setProperty(){}})}};
 vm.runInNewContext(gateway,scope);
 scope.fkRefreshSources_=()=>now;
 scope.fkScoresChanged_=()=>{checks++;return changed;};
 scope.consolidateTeamPerformance_=()=>{previous=now;return {code:'FK_PERFORMANCE_SYNCED'};};
 assert.equal(scope.syncChangedScores_().code,'FK_PERFORMANCE_ALREADY_CURRENT');
 changed=true;
 assert.equal(scope.syncChangedScores_().code,'FK_PERFORMANCE_SYNCED');
 assert.equal(checks,2);
 scope.syncChangedScores_();assert.equal(checks,2);
 previous=now-1000;
 scope.fkRefreshSources_=()=>{throw Error('PENDING');};
 assert.throws(()=>scope.syncChangedScores_(),/PENDING/);
 scope.fkRefreshSources_=()=>now;
 assert.equal(scope.syncChangedScores_().code,'FK_PERFORMANCE_SYNCED');
});

test('FK caches only authorized group batches and picks up changes to totals and rules',()=>{
 const cache=new Map(),time=Date.parse('2026-12-12T14:00:00Z'),bounds=[],lifetimes=[];
 let now=time;
 let batch=17,full=0,delta=0,allowed=true,checks=0;
 const response=x=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(x)});
 const scope={Date:class extends Date{static now(){return now;}},
 Utilities:{newBlob:value=>Buffer.from(value),gzip:buf=>({getBytes:()=>gzipSync(buf)}),
  ungzip:buf=>({getDataAsString:()=>gunzipSync(buf).toString()}),
  base64Encode:buf=>buf.toString('base64'),base64Decode:value=>Buffer.from(value,'base64')},
 CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v,ttl)=>{cache.set(k,v);lifetimes.push(ttl);}})},
 UrlFetchApp:{fetch(url,options){
   if(url.endsWith('/runtimePolicy/scoredParticipation'))return response({fields:{}});
   if(url.endsWith('/functionalPerformanceRuntime/current'))return response({fields:{updatedAt:{integerValue:String(batch)}}});
   const q=JSON.parse(options.payload).structuredQuery,name=q.from[0].collectionId;
   const incremental=q.where?.fieldFilter?.op==='GREATER_THAN_OR_EQUAL';
   if(incremental){delta++;bounds.push(Date.parse(q.where.fieldFilter.value.timestampValue));}else full++;
   const value=incremental?'5':'1';
   const fields=name==='functionalScoringRules'?{points:{integerValue:value}}:
     {uid:{stringValue:'member'},updatedAt:{integerValue:String(batch)},cents:{integerValue:value}};
   if(name==='functionalPerformance')fields.unused={stringValue:'x'.repeat(33000)};
   if(name==='functionalScoringRules')fields.metadata={stringValue:'a'.repeat(50000)};
   if(incremental&&now>time+120000)return response([{readTime:new Date(now).toISOString()}]);
   return response([{readTime:new Date(now).toISOString(),document:{name:name+'/'+(name==='functionalScoringRules'?'TRAINING':'member'),fields}}]);
 }}};
 vm.runInNewContext(gateway,scope);scope.fkConfig_=functionalDeploymentConfig;
 scope.getFkSnapshotAccessToken_=()=> 'fixture';
 scope.authorizeFaUser_=()=>({affiliation:allowed?'team':'resident'});
 const batches=[];
 scope.UrlFetchApp.fetchAll=items=>{
   batches.push(items.length);
   return items.map(r=>scope.UrlFetchApp.fetch(r.url,r));
 };
 scope.syncChangedScores_=()=>{checks++;};
 const open=()=>scope.readActivityRanking_({group:'team'});
 assert.equal(open().totals[0].cents,1);
 const key=name=>[...cache.keys()].find(k=>k.endsWith(':'+batch+':0:'+name));
 assert.ok(cache.get(key('team')).length<200);
 assert.ok(cache.get(key('functionalScoringRules')).startsWith('gz:'));
 now+=120000;const again=open();
 assert.equal(again.rules[0].points,5);assert.equal(again.totals[0].cents,5);
 assert.equal(full,3);assert.equal(delta,2);
 assert.deepEqual(batches,[3,2]);
 allowed=false;assert.throws(open,/FK_AUTH_DENIED/);assert.equal(checks,2);
 allowed=true;now+=120000;
 const merged=open();
 assert.equal(merged.rules[0].points,5);assert.equal(merged.totals[0].cents,5);
 assert.deepEqual(bounds,[time-60000,time-60000,time+60000,time+60000]);
 assert.deepEqual(lifetimes.slice(-2),[660,660]);
 now=time+900000;open();assert.equal(full,5);
 batch++;open();assert.equal(full,8);
 cache.set(key('functionalScoringRules'),'gz:invalid');
 assert.equal(open().rules[0].points,1);assert.equal(full,9);
 cache.clear();open();assert.equal(full,12);
});

test('FK restringe a vigência desta publicação à produção e respeita a reversão explícita',()=>{
 const at=Date.parse('2026-12-12T19:25:00.000Z');
 const scope={ScriptApp:{getScriptId:()=>'1j2gEzrWUxS5ktin4e38LG_ocLG2bHeP_vHl0lIua2aYA-pX1n2iz5hQr'}};
 vm.runInNewContext(gateway,scope);
 scope.fkConfig_={...functionalDeploymentConfig};
 assert.equal(scope.fkCentralScoringFrom_(at),null);
 scope.fkConfig_.fkProject='sahmt-funcional-fk';
 assert.equal(scope.fkCentralScoringFrom_(at-1),null);
 assert.equal(scope.fkCentralScoringFrom_(at),at);
 scope.fkConfig_.centralScoringFrom=false;
 assert.equal(scope.fkCentralScoringFrom_(at),null);
 scope.fkConfig_.centralScoringFrom=new Date(at-200).toISOString();
 assert.equal(scope.fkCentralScoringFrom_(at),at-200);
 delete scope.fkConfig_.centralScoringFrom;
 scope.ScriptApp.getScriptId=()=>'development';
 assert.equal(scope.fkCentralScoringFrom_(at),null);
});

test('sync diagnostics discard raw exceptions and throttle identical failures',()=>{
 const values=new Map(),writes=[];
 const scope=vm.createContext({PropertiesService:{getScriptProperties:()=>({
   getProperty:k=>values.get(k),setProperty:(k,v)=>values.set(k,v)})},
   UrlFetchApp:{fetch:(_,options)=>{writes.push(JSON.parse(options.payload));return {getResponseCode:()=>200};}}});
 vm.runInContext(gateway,scope);
 scope.getFkSnapshotAccessToken_=()=> 'unused';
 scope.fkSetting_=()=> 'fixture';
 const failure={message:'private text',stack:'Error: private text at Gateway.gs:123'};
 scope.fkRecordSyncFailure_(failure);
 scope.fkRecordSyncFailure_(failure);
 assert.equal(writes.length,1);
 assert.equal(writes[0].writes[0].update.fields.code.stringValue,'UNEXPECTED');
 assert.equal(writes[0].writes[0].update.fields.lines.stringValue,'123');
 assert.doesNotMatch(JSON.stringify(writes),/private text/);
});

test('FB paused keeps the confirmed revision, still checks FC and rejects invalid reference or policy',()=>{
 const policy={revision:140,schemaVersion:1,disabled:['gestao/area-gestao-de-documentos']};
 const training={version:0,disabled:[]},ref={revision:631,status:'CONFIRMED',eligibleCount:62,confirmedAt:123};
 const docs=new Map([['runtimePolicy/folders',policy],['htmlTrainingSettings/folders',training],
   ['fbPerformanceReference/team',ref],['fbPerformanceRuntime/current',{enabled:true,projectId:'FB',mode:'FB_ONLY'}]]);
 const called=[];
 const scope=vm.createContext({UrlFetchApp:{fetchAll:stations=>stations.map(id=>{
   called.push(id);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({code:id+'_CONFIRMED'})};
 })}});
 vm.runInContext(gateway,scope);
 scope.fkReadScoreDocuments_=()=>docs;scope.getFkSnapshotAccessToken_=()=>'';scope.fkSetting_=()=> 'FB';
 scope.fkPerformanceRequest_=id=>id;
 scope.fkRefreshSources_();assert.deepEqual(called,['FC']);
 ref.status='PENDING';assert.throws(()=>scope.fkRefreshSources_(),/FB_PENDING/);
 ref.status='CONFIRMED';policy.disabled=['indicadores'];scope.fkRefreshSources_();
 assert.deepEqual(called,['FC','FB','FC']);
 training.disabled=['area'];assert.equal(scope.fkFbPaused_(),true);
 policy.disabled=null;assert.throws(()=>scope.fkRefreshSources_(),/POLICY_INVALID/);
});
