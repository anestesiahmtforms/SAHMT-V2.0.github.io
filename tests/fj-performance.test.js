import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fjPublishedRule,fjScoringConfigId} from '../src/fj-scoring-policy.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import {fjEventPoints,reconcileFjPerformance} from '../worker-operational-domain/fj-performance.js';

test('FJ scores only active delays and absences',()=>{
  for (let n=0;n<=6;n++) assert.equal(fjEventPoints({active:true,eventType:'ATRASO',delayMultiple:n}),n ? -n : 0);
  assert.equal(fjEventPoints({active:true,eventType:'Ausência'}),0);
  assert.equal(fjEventPoints({active:true,eventType:'Falta'}),0);
  assert.equal(fjEventPoints({active:true,eventType:'Saúde'}),0);
  assert.equal(fjEventPoints({active:false,eventType:'Ausência'}),0);
  assert.equal(fjEventPoints({active:true,status:'CANCELLED',eventType:'Falta'}),0);
  assert.throws(()=>fjEventPoints({active:true,eventType:'ATRASO',delayMultiple:null}),{code:'DOMAIN_FJ_DELAY_INVALID'});
});

test('FJ reconciles retries, edits, reassignments and cancellations without double counting',async()=>{
  const history=new Map();
  const documents = new Map([
    ['contacts/AA',{sigla:'AA',email:'first@example.test'}],
    ['contacts/BB',{sigla:'BB',email:'second@example.test'}]
  ]);
  const tx = {
    async get(collection,id){const data=documents.get(collection+'/'+id);return data?{data}:null;},
    async findFjUsers(email){const id=email.split('@')[0];return [{id,data:{uid:id,active:true,access:true}}];},
    setFjPerformance(collection,id,data){documents.set(collection+'/'+id,data);},
    appendFjScoreChange(id,data){assert.equal(history.has(id),false);history.set(id,data);}
  };
  const store = {transaction:fn=>fn(tx)};
  const event = {active:true,date:'2026-11-13',memberSigla:'AA',eventType:'ATRASO',delayMultiple:1};
  const reconcile = async patch => {
    documents.set('events/event',{...event,...patch});
    await reconcileFjPerformance(store,'event');
  };
  const total = uid => documents.get('fjPerformanceSummaries/'+uid).total;
  await reconcile({});
  await reconcile({});
  assert.equal(total('first'),-1);
  await reconcile({delayMultiple:3});
  assert.equal(total('first'),-3);
  await reconcile({memberSigla:'BB',eventType:'Ausência',version:1});
  assert.equal(documents.has('fjPerformanceSummaries/second'),false);
  documents.set('absenceScoreReviews/event',{memberSigla:'BB',date:event.date,eventVersion:1,points:-9});
  await reconcile({memberSigla:'BB',eventType:'Ausência',version:1});
  assert.equal(total('first'),0);
  assert.equal(total('second'),-9);
  await reconcile({active:false});
  assert.equal(total('second'),0);
  assert.equal(documents.get('fjPerformanceLedger/event').points,0);

  documents.set('fjScoringConfig/schedule-events',{versions:[
    {version:1,effectiveDay:'2026-12-10',delayDebit:2,absenceDebit:12},
    {version:2,effectiveDay:'2026-12-20',delayDebit:4,absenceDebit:15}
  ]});
  await reconcile({version:2,date:'2026-12-11',delayMultiple:3});
  assert.equal(total('first'),-6);
  assert.equal(documents.get('fjPerformanceLedger/event').ruleVersion,1);
  await reconcile({version:3,date:'2026-12-20',delayMultiple:3});
  assert.equal(total('first'),-12);
  assert.equal(documents.get('fjPerformanceLedger/event').ruleVersion,2);
  await reconcile({version:4,date:'2026-12-09',delayMultiple:3});
  assert.equal(total('first'),-3);
  assert.equal(documents.get('fjPerformanceLedger/event').ruleVersion,undefined);
  documents.set('absenceScoreReviews/event',{memberSigla:'BB',date:'2026-12-20',eventVersion:5,points:0,reviewerUid:'admin'});
  const revised={version:5,date:'2026-12-20',memberSigla:'BB',eventType:'Ausência'};
  await reconcile(revised);
  await reconcile(revised);
  assert.equal(total('first'),0);
  assert.equal(documents.get('fjPerformanceLedger/event').ruleVersion,2);
  assert.equal(history.get('event-5-review').reviewerUid,'admin');
  assert.equal(history.get('event-5-review').applied.points,0);
  const config=documents.get('fjScoringConfig/schedule-events');
  config.versions.push({version:3,effectiveDay:'2026-12-25',delayDebit:0,absenceDebit:0});
  const zero={date:'2026-12-25',version:6,delayMultiple:4};
  await reconcile(zero);
  await reconcile(zero);
  assert.equal(history.get('event-6').applied.points,0);
  assert.equal(history.get('event-6').applied.ruleVersion,3);
  documents.delete('fjScoringConfig/schedule-events');
  await assert.rejects(reconcile({...zero,version:7}),{code:'DOMAIN_FJ_RULE_UNAVAILABLE'});
  assert.equal(documents.get('fjPerformanceLedger/event').eventVersion,6);
  documents.set('fjScoringConfig/schedule-events',config);
  await reconcile({version:7,date:'2026-12-10',delayMultiple:2});
  assert.equal(total('first'),-4);
  await reconcile({version:8,date:'2026-12-10',status:'CANCELLED'});
  await reconcile({version:8,date:'2026-12-10',status:'CANCELLED'});
  assert.equal(total('first'),0);
  assert.equal(history.get('event-8').applied,null);
});

async function reviewFixture({date='2026-12-13',rule=true,reviewed=false,empty=false}={}){
 const code=readFileSync(new URL('../src/absence-score-review.js',import.meta.url),'utf8')
  .replace(/^import .*;$/gm,'').replace('export async function','async function')
  .replace("import('./fj-score-dispatch.js')",'Promise.resolve({dispatchFjScore:async()=>null})');
 const forms=[],reads=[],writes=[],leases=[],status={},more={};
 const host={querySelector:key=>key==='[data-rows]'?{append:f=>forms.push(f),get childElementCount(){return forms.length;}}:key==='[data-more]'?more:status};
 const event={memberSigla:'AA',version:3,date,active:true,status:'OPEN',eventType:'Falta'};
 const row={id:'one',ref:'event',data:()=>event};
 const versions=rule?[{version:1,effectiveDay:'2026-12-10',delayDebit:1,absenceDebit:7}]:[];
 const context=vm.createContext({fjPublishedRule,fjScoringConfigId,esc:s=>s,
  getOperationalModuleDatabase:async(station,uid)=>{leases.push([station,uid]);return 'db';},
  waitForGoogleProjectSession:async()=>true,getFunctionalFirestore:()=>'fk',
  document:{createElement(){const button={};return {querySelector:()=>button,remove(){},elements:{points:{},reason:{value:'conferido'}}};}},
  collection:(_,id)=>id,doc:(_,c,id)=>c+'/'+id,query:key=>key,
  where:()=>null,orderBy:()=>null,documentId:()=>null,limit:()=>null,
  getDocsFromServer:async key=>{
   const docs=key==='events'?(empty?[]:[row]):reviewed?[{id:row.id,data:()=>({eventVersion:3})}]:[];
   return {docs,size:docs.length};
  },
  getDocFromServer:async key=>{reads.push(key);return {data:()=>key.startsWith('fjScoringConfig/')?{versions}:{points:8}};},
  serverTimestamp:()=>1,runTransaction:async(_,fn)=>fn({get:async ref=>ref==='event'?row:{data:()=>null},set:(path,data)=>writes.push([path,data])})
 });
 vm.runInContext(code,context);
 await context.openAbsenceReview(host,'admin',()=>true);
 return {forms,reads,writes,leases,status};
}
test('FJ applies the published absence suggestion and reacquires the session on confirmation',async()=>{
 const {forms,reads,writes,leases}=await reviewFixture();
 assert.equal(forms.length,1);
 assert.equal(forms[0].elements.points.value,-7);
 assert.deepEqual(reads,['fjScoringConfig/schedule-events']);
 forms[0].elements.points.valueAsNumber=0;
 await forms[0].onsubmit({preventDefault(){}});
 assert.deepEqual(leases,[['FJ','admin'],['FJ','admin']]);
 assert.equal(writes[0][1].points,0);
 assert.equal(writes[1][0],'eventProjectionOutbox/one-3-absence-score');
});
test('FJ reserves the prior rule for historical dates and skips configuration on empty or reviewed pages',async()=>{
 const legacy=await reviewFixture({date:'2026-12-09'});
 assert.equal(legacy.forms[0].elements.points.value,-8);
 const invalid=await reviewFixture({rule:false});
 assert.equal(invalid.forms.length,0);
 assert.equal(invalid.reads.length,1);
 assert.match(invalid.status.textContent,/regra/i);
 for(const options of [{empty:true},{reviewed:true}])assert.deepEqual((await reviewFixture(options)).reads,[]);
});
