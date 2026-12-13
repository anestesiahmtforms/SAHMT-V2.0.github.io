import test from 'node:test';
import assert from 'node:assert/strict';
import {loadFgPerformance} from '../src/fg-performance-data.js';
import {fgPerformanceMarkup} from '../src/fg-performance-ui.js';
function fixture({active=true,incomplete=false,rule='FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2',configured=null,ledger=[]}={}){
  const database={station:'FG'},reads=[];
  const rows=values=>({docs:values.map(value=>({id:value.uid||value.id,data:()=>value}))});
  const sdk={doc:(db,path,id)=>{assert.equal(db,database);return {path,id};},collection:(db,path)=>{assert.equal(db,database);return {path};},query:(ref,...filters)=>({...ref,filters}),where:(...args)=>args,orderBy:(...args)=>args,limit:n=>n,
    getDoc:async ref=>{
      reads.push(ref.path);
      if(ref.path==='users')return {exists:()=>ref.id==='u',data:()=>({uid:'u',displayName:'Member',active:true,access:true})};
      if(ref.path==='fgPerformanceSummaries')return {exists:()=>ref.id==='v',data:()=>({uid:'v',points:2})};
      return {exists:()=>active,data:()=>({status:'ACTIVE',projectId:'sahmt-checklist-fg',rule,activatedAt:'2026-11-07T19:00:00Z'})};
    },
    getDocs:async ref=>{
      reads.push(ref.path+'[]');
      if(ref.path==='users')return rows([{uid:'u',displayName:'Member <script>',active:true,access:true},{uid:'v',displayName:'Outro integrante',active:true,access:true},
        ...(incomplete?Array.from({length:399},(_,n)=>({uid:'extra'+n,active:true,access:true})):[])]);
      if(ref.path==='fgPerformanceLedger')return rows(ledger);
      if(ref.path==='fgScoringPublic')return rows(configured?[configured]:[]);
      throw Error('UNEXPECTED_COLLECTION');
    }};
  return {database,sdk,reads};
}
test('inactive FG never invents a confirmed zero or loads identities',async()=>{
  const f=fixture({active:false});await assert.rejects(loadFgPerformance({...f,uid:'u'}),/aguardando confirmação/);assert.deepEqual(f.reads,['fgPerformanceRuntime']);
});
test('active FG reads its own ledger and preserves a confirmed zero without source fallback',async()=>{
  const f=fixture(),data=await loadFgPerformance({...f,uid:'u'});assert.equal(data.summary.total,0);assert.equal(data.ledger.length,0);assert.ok(f.reads.every(path=>!path.startsWith('faPerformance')));
  const html=fgPerformanceMarkup(data);assert.match(html,/Desempenho FG/);assert.match(html,/Member &lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
  assert.match(html,/Regra vigente indisponível/);
  assert.doesNotMatch(html,/11h|23h59|perde 1 ponto/);
});
test('incomplete directories and changed sessions reject the result',async()=>{
  await assert.rejects(loadFgPerformance({...fixture({incomplete:true}),uid:'u'}),/aguardando confirmação/);
  let calls=0;await assert.rejects(loadFgPerformance({...fixture(),uid:'u',isCurrent:()=>++calls===1}),/aguardando confirmação/);
});
test('FG accepts the current daily rule and changing the selected person avoids directory and summary collection queries',async()=>{
  const f=fixture({rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'});
  const first=await loadFgPerformance({...f,uid:'u'});
  assert.deepEqual(f.reads,['fgPerformanceRuntime','users[]','fgPerformanceSummaries','fgPerformanceLedger[]','fgScoringPublic[]']);
  f.reads.length=0;
  const next=await loadFgPerformance({...f,uid:'u',subjectUid:'v',directory:first.team});
  assert.equal(next.summary.total,2);
  assert.deepEqual(f.reads,['fgPerformanceRuntime','fgPerformanceSummaries','fgPerformanceLedger[]','fgScoringPublic[]']);
});

test('FG shows a configured adjustment and the published rule instead of legacy values',async()=>{
  const configured={version:1,effectiveDay:'2026-11-08',ownCredit:3,substituteCredit:2,debit:4,ownCutoff:'10:00:00',closeTime:'23:59',
    exemptWeekends:true,exemptNational:false,extraHolidays:[]};
  const ledger=[{uid:'u',day:'2026-11-09',delta:4,sourceType:'CHECKLIST',sourceProjectId:'sahmt-checklist-fg',
    reason:'CHECKLIST_LATE_COMPENSATION',ruleVersion:1,rule:'FG_DAILY_ACKNOWLEDGEMENT_V4'}];
  const data=await loadFgPerformance({...fixture({configured,ledger}),uid:'u'});
  assert.equal(data.ledger[0].delta,4);
  const html=fgPerformanceMarkup(data);
  assert.match(html,/Compensação por conferência tardia/);
  assert.match(html,/10:00:00/);
  assert.doesNotMatch(html,/Se ninguém der ciência/);
});

test('FG own summary needs only one profile and loads the team only on request',async()=>{
 const f=fixture();
 const result=await loadFgPerformance({...f,uid:'u',personalOnly:true});
 assert.equal(result.team.length,1);assert.equal(result.team[0].uid,'u');
 assert.deepEqual(f.reads,['fgPerformanceRuntime','users','fgPerformanceSummaries','fgPerformanceLedger[]','fgScoringPublic[]']);
 assert.match(fgPerformanceMarkup({...result,personalOnly:true}),/data-fg-directory/);
 await assert.rejects(loadFgPerformance({...f,uid:'u',subjectUid:'v',personalOnly:true}),/indisponível/);
});
