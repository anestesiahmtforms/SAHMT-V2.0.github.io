import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {checklistScoringDayExemption} from '../src/checklist-calendar.js';

// Exercise the planner actually deployed to FG. Normalize arrays returned across VM realms.
const fg=vm.createContext({Date,Utilities:{parseDate:value=>new Date(value.replace(' ','T')+'-03:00')}});
for(const file of ['PerformancePlan','ScoringRules']){
  vm.runInContext(readFileSync(new URL('../apps-script-fg/'+file+'.gs',import.meta.url),'utf8'),fg);
}
const planChecklistDailyPerformance=args=>structuredClone(fg.planChecklistDailyPerformance(args));
const planChecklistDailyAbsence=args=>structuredClone(fg.planChecklistDailyAbsence(args));

const signer = {uid:'signer',email:'signer@example.test',active:true,access:true};
const scheduled = {uid:'scheduled',email:'scheduled@example.test',active:true,access:true};
const assignment = {schemaVersion:1,identityStatus:'LINKED',uid:signer.uid,email:signer.email,memberCategories:['EFETIVO']};
const input = () => ({day:'2026-11-06',signatureId:'accepted-signature',signer,scheduled,assignment});
const closing=()=>({day:'2026-11-06',closedThroughDay:'2026-11-06',eligibleFromDay:'2026-11-06',scheduled});

test('weekends and national holidays prohibit both transfers and absence debits with a scheduled person',()=>{
  for(const [day,exemption] of [['2026-11-07','WEEKEND'],['2026-11-08','WEEKEND'],['2026-11-20','NATIONAL_HOLIDAY'],
    ['2025-08-15','LOCAL_HOLIDAY'],['2026-12-08','LOCAL_HOLIDAY'],['2026-04-03','NATIONAL_HOLIDAY'],['2027-03-26','NATIONAL_HOLIDAY'],['2026-12-25','NATIONAL_HOLIDAY']]){
    assert.equal(checklistScoringDayExemption(day),exemption);
    const acknowledged=planChecklistDailyPerformance({...input(),day,assignment:null});
    assert.equal(acknowledged.receipt.outcome,'NON_SCORING_DAY');
    assert.deepEqual(acknowledged.entries,[]);
    assert.deepEqual(planChecklistDailyAbsence({...closing(),day,closedThroughDay:day,eligibleFromDay:day}).entries,[]);
  }
});
test('Checklist por demanda de 24/12/2026 a 03/01/2027 sem transferências ou créditos',()=>{
 // Deployments 3 and 4 of the Checklist rules, effective in São Paulo.
 const normal={version:2,ownCredit:0,substituteCredit:1,debit:1,ownCutoff:'11:00:00',closeTime:'23:59',
   exemptWeekends:true,exemptNational:true,extraHolidays:['08-15','12-08']};
 const rule={...normal,version:3,extraHolidays:[...normal.extraHolidays,'12-24','12-28','12-29','12-30','12-31']};
 for(let i=0;i<11;i++){
  const day=new Date(Date.UTC(2026,11,24+i)).toISOString().slice(0,10);
  assert.ok(checklistScoringDayExemption(day),day);
  assert.ok(fg.checklistScoringDayExemption(day,rule),day);
  for(const who of [scheduled,signer]){
   const plan=planChecklistDailyPerformance({...input(),day,signer:who,rule,acknowledgedAt:new Date(day+'T10:00:00-03:00')});
   assert.equal(plan.receipt.outcome,'NON_SCORING_DAY',day);
   assert.deepEqual(plan.entries,[],day);
  }
 }
 for(const day of ['2026-12-23','2027-01-04','2025-12-24','2027-12-28']){
  assert.equal(checklistScoringDayExemption(day),null,day);
  const rule=day>='2027-01-04'?{...normal,version:4}:normal;
  assert.equal(fg.checklistScoringDayExemption(day,rule),null,day);
  assert.deepEqual(planChecklistDailyPerformance({...input(),day,rule,acknowledgedAt:new Date(day+'T10:00:00-03:00')}).entries.map(e=>e.points),[1,-1],day);
 }
});

test('Carnaval and Corpus Christi are optional observances in the federal calendar',()=>{
  for(const day of ['2026-02-17','2026-06-04','2026-11-06']){
    assert.equal(checklistScoringDayExemption(day),null);
    assert.equal(planChecklistDailyPerformance({...input(),day}).entries.length,2);
  }
});

test('no acknowledgement creates only the scheduled users single daily debit',()=>{
  const plan=planChecklistDailyAbsence(closing());
  assert.equal(plan.receipt.outcome,'NO_ACKNOWLEDGEMENT');assert.deepEqual(plan.entries.map(e=>[e.id,e.uid,e.points]),[['2026-11-06_debit','scheduled',-1]]);
  assert.equal(planChecklistDailyAbsence({...closing(),previous:plan.receipt}).changed,false);
});
test('absence cannot penalize an open day, a historical day before FG, or an unresolved scheduled identity',()=>{
  assert.throws(()=>planChecklistDailyAbsence({...closing(),closedThroughDay:'2026-11-05'}),/FG_DAY_NOT_CLOSED/);
  assert.throws(()=>planChecklistDailyAbsence({...closing(),eligibleFromDay:'2026-11-07'}),/FG_DAY_OUTSIDE_RELEASE/);
  assert.throws(()=>planChecklistDailyAbsence({...closing(),scheduled:null}),/FG_SCHEDULED_USER_REQUIRED/);
  assert.equal(planChecklistDailyAbsence({...closing(),acknowledgementPresent:true}).changed,false);
});
test('an acknowledged day, including a zero-point receipt, never receives an absence debit',()=>{
  for(const args of [input(),{...input(),scheduled:signer},{...input(),assignment:{...assignment,memberCategories:['RESIDENTE_1']}}]){
    const acknowledged=planChecklistDailyPerformance(args);
    assert.equal(planChecklistDailyAbsence({...closing(),previous:acknowledged.receipt}).changed,false);
  }
});

test('a team member acknowledging another scheduled user receives +1 and transfers -1 atomically',()=>{
  const plan = planChecklistDailyPerformance(input());
  assert.deepEqual(plan.entries.map(entry=>[entry.uid,entry.points]),[['signer',1],['scheduled',-1]]);
  assert.equal(plan.receipt.outcome,'TRANSFER');
  assert.equal(plan.entries.reduce((sum,entry)=>sum+entry.points,0),0);
});

test('the scheduled user acknowledgement closes the day without awarding anyone points',()=>{
  const plan = planChecklistDailyPerformance({...input(),scheduled:signer});
  assert.equal(plan.receipt.outcome,'SCHEDULED_USER_ACKNOWLEDGEMENT');
  assert.deepEqual(plan.entries,[]);
  const replay = planChecklistDailyPerformance({...input(),scheduled:signer,previous:plan.receipt});
  assert.equal(replay.changed,false);
  assert.deepEqual(replay.entries,[]);
});

test('retries do not award twice and another acknowledgement cannot replace the accepted daily receipt',()=>{
  const first = planChecklistDailyPerformance(input());
  assert.equal(planChecklistDailyPerformance({...input(),previous:first.receipt}).changed,false);
  assert.throws(()=>planChecklistDailyPerformance({...input(),signatureId:'different-signature',previous:first.receipt}),/FG_DAILY_PERFORMANCE_ALREADY_SETTLED/);
});

test('administrator role and team presentation do not replace institutional membership',()=>{
  for(const categories of [[],['ADMINISTRADOR'],['SUBSTITUTO'],['RESIDENTE_1']]){
    const plan = planChecklistDailyPerformance({...input(),signer:{...signer,role:'administrador_app',accountMode:'team'},assignment:{...assignment,memberCategories:categories}});
    assert.equal(plan.receipt.outcome,'AUTHOR_OUTSIDE_TEAM');
    assert.deepEqual(plan.entries,[]);
  }
});

test('identity mismatches, inactive profiles and an unresolved scheduled user cannot create points',()=>{
  assert.throws(()=>planChecklistDailyPerformance({...input(),scheduled:null}),/FG_SCHEDULED_USER_REQUIRED/);
  assert.throws(()=>planChecklistDailyPerformance({...input(),signer:{...signer,active:false}}),/FG_SIGNER_INVALID/);
  assert.throws(()=>planChecklistDailyPerformance({...input(),assignment:{...assignment,uid:'other'}}),/FG_TEAM_IDENTITY_UNVERIFIED/);
  assert.throws(()=>planChecklistDailyPerformance({...input(),day:'2026-02-30'}),/FG_PERFORMANCE_DAY_INVALID/);
});

test('scheduled signer earns credit through 11:00 and nets zero afterwards',()=>{
  for(const [time,points] of [['10:59:59.999',1],['11:00:00.000',1],['11:00:00.001',0],['23:59:59.999',0]]){
    const plan=planChecklistDailyPerformance({...input(),scheduled:signer,acknowledgedAt:dayTime(time)});
    assert.equal(plan.entries.reduce((sum,row)=>sum+row.points,0),points);
  }
  function dayTime(time){return new Date(input().day+'T'+time+'-03:00');}
});

test('FG aplica a versão do dia, inclusive o segundo limite e o último minuto de conferência',()=>{
 const rule={version:3,ownCredit:5,substituteCredit:7,debit:4,ownCutoff:'09:30:00',closeTime:'19:45',
   exemptNational:false,exemptWeekends:false,extraHolidays:[]};
 const plan=(time,self,changes={})=>planChecklistDailyPerformance({...input(),signer:self?scheduled:signer,
    rule:{...rule,...changes},acknowledgedAt:new Date(input().day+'T'+time+'-03:00')});
 assert.equal(plan('09:30:00',true).entries[0].points,5);
 assert.equal(plan('09:30:00.001',true).entries.length,0);
 const transfer=plan('19:45:59.999',false);
 assert.equal(transfer.receipt.ruleVersion,3);
 assert.deepEqual(transfer.entries.map(r=>r.points),[7,-4]);
 assert.equal(plan('19:46:00',false).entries.length,0);
 assert.equal(plan('15:00:00',false,{substituteCredit:0,debit:0}).entries.length,0);
 assert.equal(plan('15:00:00',false,{extraHolidays:['11-06']}).receipt.exemption,'LOCAL_HOLIDAY');
});
