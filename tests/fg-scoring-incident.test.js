import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function setup(now='2027-01-04T16:00:00Z',day='2027-01-04'){
 const records=new Map(), rule={version:2,debit:3};
 const key=(c,id)=>c+'/'+id;
 const set=(c,id,value)=>records.set(key(c,id),value);
 set('users','admin',{uid:'admin',email:'wx2064@gmail.com',active:true,access:true,permissions:{admin:true}});
 const context={Date,isValidDateKey:value=>value===day,checklistSaoPauloDay_:()=>day,
  fgScoringRuleForDay_:()=>rule,fgScoringCutoff_:(_day,_rule,close)=>new Date(close?'2027-01-05T03:00:00Z':'2027-01-04T14:00:00Z'),
  checklistScoringDayExemption:()=>null,firestoreFilter_:(field,op,value)=>({field,value}),
  evaluationQuery_:(c,filters)=>[...records].filter(([k,v])=>k.startsWith(c+'/')&&filters.every(f=>v[f.field]===f.value.stringValue)).map(([,v])=>v),
  readTrustedChecklistSnapshot_:()=>({revision:'rev',responsible:{responsibleUid:'scheduled',responsibleName:'Ana',sigla:'AA',position:4}}),
  evaluationGet_:(c,id)=>records.get(key(c,id)),evaluationWrite_:(c,id,data)=>({c,id,data}),
  fgPerformancePlanWrites_:plan=>plan.entries.map(e=>({c:'fgPerformanceLedger',id:e.id,data:{...e,delta:e.points}})),
  checklistSourceTransaction_:fn=>{const p=fn('tx');for(const {c,id,data} of p.writes)set(c,id,{...records.get(key(c,id)),...data});return p.result;}};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(new URL('../apps-script-fg/ScoringIncident.gs',import.meta.url),'utf8'),context);
 context.fgIncidentNow_=()=>new Date(now);
 const run=(action,data={})=>context.fgScoringIncidentCommand_('incident-'+action,'admin',{day,...data}).data;
 const submit=(kind='LATE')=>run('record',{kind,reason:'Registro administrativo'});
 const correct=()=>run('correct',{reason:'Correção administrativa'});
 return {records,set,run,submit,correct,context,rule,day};
}

test('record and correct once with original amount and audit',()=>{
 const h=setup();h.submit();h.submit();h.rule.debit=6;h.correct();h.correct();
 const values=[...h.records.values()];
 assert.deepEqual(values.filter(v=>v.delta).map(v=>v.delta),[-3,3]);
 const incident=h.records.get('fgScoringIncidents/'+h.day);
 assert.equal(incident.status,'CORRECTED');assert.equal(incident.recordedBy,'admin');assert.equal(incident.correctedBy,'admin');
});

test('substitution or a prior late compensation preserves existing ledger on correction',()=>{
 for(const outcome of ['TRANSFER','SCHEDULED_LATE_NEUTRAL']){
  const h=setup();h.submit();h.set('fgPerformanceReceipts',h.day,{outcome,scheduledUid:'scheduled'});
  if(outcome==='SCHEDULED_LATE_NEUTRAL')h.set('fgPerformanceLedger',h.day+'_credit',{uid:'scheduled',reason:'CHECKLIST_LATE_COMPENSATION',delta:3});
  h.correct();assert.equal(h.records.has('fgPerformanceLedger/'+h.day+'_incident_reversal'),false);
 }
});

test('cutoffs, signature and pending guards',()=>{
 assert.throws(()=>setup('2027-01-04T14:00:00Z').submit());
 assert.throws(()=>setup().submit('ABSENCE'));
 const h=setup('2027-01-05T03:00:00Z');h.submit('ABSENCE');assert.ok(h.records.has('fgPerformanceLedger/'+h.day+'_debit'));
 const p=setup();p.set('checklistSignatureRequests','alt',{day:p.day,status:'PENDING_VALIDATION'});
 p.submit();assert.equal(p.records.get('fgScoringIncidents/'+p.day).outcome,'PENDING_REVIEW');
 assert.equal(p.records.has('fgPerformanceLedger/'+p.day+'_debit'),false);
 p.set('checklistSignatureRequests','alt',{day:p.day,status:'NEEDS_REVIEW'});
 p.context.fgScoringRetryIncident_(p.day);
 assert.equal(p.records.get('fgScoringIncidents/'+p.day).outcome,'PENDING_REVIEW');
 assert.equal(p.records.has('fgPerformanceLedger/'+p.day+'_debit'),false);
 const s=setup();s.set('checklistSignatures','some',{date:s.day});assert.throws(()=>s.submit());
 assert.equal(s.run('read').alreadySigned,true);
 assert.equal(s.run('read').allowedKinds.length,0);
});

test('a regra 3 dispensa todos os débitos mesmo se uma tela antiga enviar atraso ou ausência',()=>{
 for(let i=0;i<11;i++){
  const day=new Date(Date.UTC(2026,11,24+i)).toISOString().slice(0,10);
  for(const kind of ['LATE','ABSENCE']){
   const h=setup(undefined,day);
   Object.assign(h.rule,{version:3,debit:1,exemptWeekends:true,exemptNational:true,
    extraHolidays:['08-15','12-08','12-24','12-28','12-29','12-30','12-31']});
   vm.runInContext(fs.readFileSync(new URL('../apps-script-fg/PerformancePlan.gs',import.meta.url),'utf8'),h.context);
   h.context.fgScoringCutoff_=(_,rule,close)=>new Date(Date.parse(day+'T00:00:00-03:00')+(close?24:11)*3600000);
   h.context.fgIncidentNow_=()=>new Date(Date.parse(day+'T00:00:00-03:00')+(kind==='ABSENCE'?25:15)*3600000);
   assert.equal(h.submit(kind).incident.outcome,'EXEMPT',day);
   assert.equal(h.records.has('fgPerformanceLedger/'+day+'_debit'),false,day);
  }
 }
});

test('o período por demanda não oferece registro de atraso ou ausência na Central',async()=>{
 const {mountFgScoringIncident}=await import('../src/fg-scoring-incident.js');
 for(const day of ['2026-12-24','2026-12-28','2026-12-31','2027-01-03']){
  const host={};
  mountFgScoringIncident(host,'admin',day,()=>assert.fail('consulta desnecessária'),()=>true);
  assert.match(host.textContent,/Checklist por demanda/);
  assert.equal(host.innerHTML,undefined);
 }
});

test('permission, altered payload and exempt/zero days',()=>{
 const h=setup();h.set('users','admin',{uid:'admin',active:true,access:true});assert.throws(()=>h.submit());
 const alternate=setup();assert.throws(()=>alternate.run('record',{kind:'LATE',reason:'Motivo válido',uid:'other'}));
 for(const exempt of [true,false]){
  const e=setup();if(exempt)e.context.checklistScoringDayExemption=()=> 'WEEKEND';else e.rule.debit=0;
  e.submit();assert.equal(e.records.has('fgPerformanceLedger/'+e.day+'_debit'),false);
 }
});

test('administrator form escapes audit text and closes an already corrected case',async()=>{
 const {incidentFormHtml}=await import('../src/fg-scoring-incident.js');
 const html=incidentFormHtml({available:true,incident:{kind:'LATE',status:'CORRECTED',outcome:'CORRECTED',name:'A < B',
  reason:'<script>bad()</script>',correctionReason:'Justificado'}});
 assert.match(html,/Justificado/);assert.doesNotMatch(html,/<script>|<form/);
 const active=incidentFormHtml({available:true,name:'Ana',allowedKinds:['LATE']});
 assert.match(active,/Atraso/);assert.doesNotMatch(active,/value="ABSENCE"/);
});
