import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {checklistScoringDayExemption,validateDemandCalendar} from '../src/checklist-calendar.js';
import {demandIssue} from '../src/checklist-demand.js';
import {demandToday} from '../worker-checklist-fg/demand.js';
import {shouldNotifyChecklist} from '../worker-communication/checklist-conference-schedule.js';
import {encodeFields} from '../worker-training/firestore.js';

const rule={version:1,effectiveDay:'2026-12-01',extraHolidays:['08-15','12-08'],ownCredit:0,substituteCredit:1,
  debit:1,ownCutoff:'11:00:00',closeTime:'23:59',exemptNational:true,exemptWeekends:true};
const admin={uid:'admin',active:true,access:true,email:'admin@example.test',permissions:{admin:true}};
const control='fgScoringControl/checklist-daily-conference',publicDoc='fgScoringPublic/checklist-demand';
const start='2027-01-05',end='2027-01-07',period={start,end};
function fixture(){
  const c=vm.createContext({Utilities:{parseDate:value=>new Date(value.replace(' ','T')+'-03:00')}});
  for(const file of ['Config','Firestore','PerformancePlan','ScoringRules','ScoringIncident']){
    vm.runInContext(readFileSync(new URL('../apps-script-fg/'+file+'.gs',import.meta.url),'utf8'),c);
  }
  const rows=new Map([['users/admin',admin],[control,{_updateTime:'revision',version:1,firstDay:rule.effectiveDay,latestDay:rule.effectiveDay,
      effectiveDays:[rule.effectiveDay],revision:2,draft:{debit:5}}],['fgScoringVersions/'+rule.effectiveDay,rule]]);
  c.checklistSaoPauloDay_=()=> '2027-01-04';
  c.evaluationGet_=(coll,id)=>rows.get(coll+'/'+id)||null;
  c.checklistSourceTransaction_=fn=>{
    const {writes,result}=fn('tx');
    if(writes.length)assert.deepEqual(Array.from(writes,w=>w.update.name.split('/documents/')[1]),[control,publicDoc]);
    for(const write of writes){
      const path=write.update.name.split('/documents/')[1];
      rows.set(path,{...rows.get(path),_updateTime:'updated',...structuredClone(c.firestoreFieldsToJs_(write.update.fields))});
    }
    return structuredClone(result);
  };
  const cmd=(action,data={})=>c.fgDemandCommand_('rules-demand-'+action,'admin',admin.email,data);
  const save=(patch={})=>cmd('save',{original:null,revision:0,start,end,...patch});
  return {c,rows,cmd,save};
}
test('FG exige administrador ativo e não aceita alterar a pontuação pelo calendário',()=>{
  const {rows,save,cmd}=fixture();
  for(const patch of [{active:false},{access:false},{uid:'another'},{permissions:{checklistManage:true}},{email:'other@example.test'}]){
    rows.set('users/admin',{...admin,...patch});
    assert.equal(save().code,'FG_WEBHOOK_DENIED');
    assert.equal(cmd('read').code,'FG_WEBHOOK_DENIED');
  }
  rows.set('users/admin',admin);
  assert.equal(save({debit:0}).code,'FG_RULE_INVALID');
  assert.equal(save({start:'2027-02-29'}).code,'FG_RULE_INVALID');
  assert.equal(save({end:'2027-01-04'}).code,'FG_RULE_INVALID');
  assert.equal(save({start:'2027-01-02'}).code,'FG_RULE_DATE');
  assert.equal(rows.has(publicDoc),false);
});
test('vigência inclusiva, não recorrente, preserva a regra, o rascunho e os pontos anteriores',()=>{
  const {c,save,cmd,rows}=fixture();
  assert.equal(save().code,'FG_DEMAND_SAVED');
  assert.deepEqual(rows.get(control).draft,{debit:5});
  assert.equal(rows.get(control).revision,2);
  const calendar=cmd('read').data;
  assert.deepEqual(calendar.periods,[period]);
  assert.deepEqual(rows.get(publicDoc).periods,calendar.periods);
  assert.deepEqual(Object.keys(rows.get(publicDoc)).sort(),['_updateTime','periods','revision']);
  for(const day of ['2027-01-04',start,'2027-01-06',end,'2027-01-08','2028-01-05']){
    const active=c.fgScoringRuleForDay_(day,'tx');
    const on=day>=start&&day<=end;
    assert.equal(checklistScoringDayExemption(day,calendar.periods),on?'ON_DEMAND':null);
    const signer={...admin,uid:'signer'};
    const result=c.planChecklistDailyPerformance({day,signatureId:'accepted',scheduled:admin,signer,rule:active,
      acknowledgedAt:day+'T09:00:00-03:00',assignment:{...signer,schemaVersion:1,identityStatus:'LINKED',memberCategories:['EFETIVO']}});
    assert.equal(result.entries.length,on?0:2);
    if(on)assert.equal(result.receipt.exemption,'ON_DEMAND');
  }
  c.checklistSaoPauloDay_=()=>end;
  c.fgIncidentCheckActor_=()=>{};
  for(const action of ['incident-read','incident-record']){
    const r=c.fgScoringIncidentCommand_(action,'admin',action==='incident-read'?{day:start}:{day:start,kind:'ABSENCE',reason:'Sem resposta'});
    assert.equal(r.data.onDemand,true);assert.deepEqual(r.data.allowedKinds,[]);
  }
});
test('edição e cancelamento preservam o passado e bloqueiam conflitos e duplicidades',()=>{
  const {save,cmd,c}=fixture();
  assert.equal(save().code,'FG_DEMAND_SAVED');
  assert.equal(save().code,'FG_RULE_CONFLICT');
  assert.equal(save({revision:1,start:end}).code,'FG_RULE_OVERLAP');
  assert.equal(save({revision:1,start:end,end,original:start}).code,'FG_DEMAND_SAVED');
  assert.equal(cmd('remove',{revision:2,original:end}).code,'FG_DEMAND_SAVED');
  assert.equal(save({revision:3}).code,'FG_DEMAND_SAVED');
  c.checklistSaoPauloDay_=()=> '2027-01-06';
  assert.equal(cmd('remove',{revision:4,original:start}).code,'FG_RULE_DATE');
  assert.equal(save({revision:4,original:start,end:start}).code,'FG_RULE_DATE');
  assert.equal(save({revision:4,original:start,end:'2027-01-06'}).code,'FG_DEMAND_SAVED');
  assert.equal(c.fgScoringRuleForDay_(end,'tx').onDemand,undefined);
  assert.equal(c.fgScoringRuleForDay_(start,'tx').onDemand,true);
});
test('hoje só começa sem apuração existente e o calendário permite virar o ano',()=>{
  for(const coll of ['fgPerformanceReceipts','fgScoringIncidents']){
    const {rows,save}=fixture();
    rows.set(coll+'/2027-01-04',{});
    assert.equal(save({start:'2027-01-04'}).code,'FG_RULE_DAY_SETTLED');
  }
  const {save,cmd}=fixture();
  assert.equal(save({start:'2027-12-28',end:'2028-01-03'}).code,'FG_DEMAND_SAVED');
  const data=cmd('read').data;
  assert.equal(demandIssue({start,end:start},data),'');
  assert.match(demandIssue({start:'2028-01-03',end:'2028-02-01'},data),/Já existe/);
  assert.throws(()=>validateDemandCalendar({revision:1,periods:[{start,end:'2027-01-01'}]}));
});
test('a Comunicação só recebe a decisão do dia, sem identidade, e suspende o aviso na dúvida',async()=>{
  const env={CHECKLIST_NOTICE_KEY:'x'.repeat(43),MODULE_CUTOVER_ACTIVE:'true',MODULE_PROJECT_ID:'sahmt-checklist-fg',MODULE_SERVICE_ACCOUNT_JSON:'{}'};
  let date=start,disabled=false;
  const options={now:()=>new Date(date+'T11:00:00Z'),createService:()=>({accessToken:async()=> 'test'}),
    fetchImpl:async url=>{const name=url.split('/v1/')[1];return Response.json({name,fields:encodeFields(name.endsWith(publicDoc)?
      {revision:1,periods:[period]}:{schemaVersion:1,revision:1,disabled:disabled?['operacao/checklist']:[]})});}};
  const api=async(url,opts)=>{
    const res=await demandToday(new Request(url,opts),env,options);
    assert.deepEqual(Object.keys(await res.clone().json()),['day','notify']);
    return res;
  };
  assert.equal((await demandToday(new Request('https://example.test'),env,options)).status,403);
  assert.equal(await shouldNotifyChecklist(start,env,api),false);
  await assert.rejects(shouldNotifyChecklist('2027-01-08',env,api));
  date='2027-01-08';
  assert.equal(await shouldNotifyChecklist(date,env,api),true);
  disabled=true;
  assert.equal(await shouldNotifyChecklist(date,env,api),false);
  await assert.rejects(shouldNotifyChecklist(date,env,async()=>new Response('',{status:503})));
  let redirect;
  await assert.rejects(shouldNotifyChecklist(date,env,async(_,options)=>{
    redirect=options.redirect;
    return new Response(null,{status:302});
  }),/COMM_CHECKLIST_CALENDAR_UNAVAILABLE/);
  assert.equal(redirect,'manual');
});

test('encurtar e prorrogar o recesso original preserva os dias encerrados e a regra da versão 3',()=>{
 const {c,rows,save}=fixture();
 const original='2026-12-24';
 c.checklistSaoPauloDay_=()=> '2026-12-25';
 Object.assign(rows.get(control),{version:3,latestDay:original,effectiveDays:[rule.effectiveDay,'2026-12-18',original]});
 rows.set('fgScoringVersions/'+original,{...rule,effectiveDay:original,version:3,extraHolidays:['12-08','12-28','12-29','12-30','12-31']});
 const change=(end,revision=0)=>save({original,start:original,end,revision});
 assert.equal(change(original).code,'FG_RULE_DATE');
 const result=change('2026-12-27');
 assert.equal(result.code,'FG_DEMAND_SAVED');
 assert.equal(c.fgScoringRuleForDay_(original).onDemand,true);
 const day='2026-12-28';
 assert.equal(c.checklistScoringDayExemption(day,c.fgScoringRuleForDay_(day)),null);
 assert.equal(checklistScoringDayExemption(day,validateDemandCalendar(result.data).periods),null);
 assert.equal(change('2027-01-06',1).code,'FG_DEMAND_SAVED');
 assert.equal(c.fgScoringRuleForDay_('2027-01-06').onDemand,true);
 assert.equal(c.fgScoringRuleForDay_('2027-01-07').onDemand,undefined);
});
