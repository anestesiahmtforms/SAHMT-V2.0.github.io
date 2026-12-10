/** Called only inside the trusted signature acceptance transaction. */
function evaluationApplyChecklistTransfer_(day,responsibleUid,signerUid,signatureId,options){
  const transaction=options&&options.transaction;if(!transaction)throw Error('FG_PERFORMANCE_TRANSACTION_REQUIRED');
  const previous=evaluationGet_('fgPerformanceReceipts',day,transaction),signer=evaluationGet_('users',signerUid,transaction),scheduled=evaluationGet_('users',responsibleUid,transaction);
  const rule=fgScoringRuleForDay_(day,transaction);
  const email=String(signer&&signer.email||'').trim().toLowerCase();
  const assignment=signerUid!==responsibleUid&&!checklistScoringDayExemption(day,rule)?evaluationGet_('userCategories',sha256Hex_(JSON.stringify(email)),transaction):null;
  const plan=planChecklistDailyPerformance({day:day,signatureId:signatureId,signer:signer,scheduled:scheduled,assignment:assignment,acknowledgedAt:options.acknowledgedAt,previous:previous,rule:rule});
  if(plan.changed&&rule&&options.responsible){
    const responsible=options.responsible;
    plan.receipt.scheduleReference={sigla:responsible.sigla,position:responsible.position,revision:options.revision};
  }
  if(plan.changed&&!rule&&options.legacyScoringRule===true)plan.receipt.rule='FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2';
  if(plan.changed && !checklistScoringDayExemption(day,rule)){
    const debit=evaluationGet_('fgPerformanceLedger',day+'_debit',transaction);
    if(rule) fgApplyExistingChecklistDebit_(plan,debit,transaction);
    else if(debit && debit.reason==='PRECEPTOR_DEADLINE'){
      if(debit.uid!==responsibleUid)throw Error('FG_SCHEDULE_CHANGED_AFTER_DEADLINE');
      plan.entries=plan.entries.filter(function(entry){return entry.points>0;});
      if(plan.receipt.outcome==='SCHEDULED_LATE_NEUTRAL')plan.entries.push({id:day+'_credit',uid:signerUid,points:1,day:day,signatureId:signatureId});
    }
  }
  return {status:!plan.changed?'DUPLICATE':plan.entries.length?'APPLIED':'ZERO',
    credit:plan.entries.find(function(e){return e.points>0;})?.points||0,
    debit:plan.entries.find(function(e){return e.points<0;})?.points||0,
    versioned:Boolean(rule),writes:fgPerformancePlanWrites_(plan,transaction)};
}

function fgApplyExistingChecklistDebit_(plan,debit,transaction){
  const {day,scheduledUid,signatureId,outcome,ruleVersion}=plan.receipt;
  const incident=evaluationGet_('fgScoringIncidents',day,transaction);
  if(incident?.status==='ACTIVE'&&incident.uid&&incident.uid!==scheduledUid ||
      debit&&debit.uid!==scheduledUid)throw Error('FG_SCHEDULE_CHANGED_AFTER_DEADLINE');
  if(!debit)return;
  if(!Number.isInteger(debit.delta)||debit.delta>=0||debit.delta< -1000||
      (debit.reason!=='PRECEPTOR_DEADLINE'&&debit.ruleVersion!==ruleVersion)){
    throw Error('FG_EXISTING_DEBIT_INVALID');
  }
  const reversal=evaluationGet_('fgPerformanceLedger',day+'_incident_reversal',transaction);
  if(reversal&&(reversal.uid!==scheduledUid||reversal.delta!==-debit.delta))throw Error('FG_EXISTING_DEBIT_INVALID');
  const debitEntry=plan.entries.find(function(entry){return entry.points<0;});
  if(debitEntry){
    if(reversal){debitEntry.id=day+'_substitution_debit';debitEntry.reason='CHECKLIST_SUBSTITUTION';}
    else plan.entries=plan.entries.filter(function(entry){return entry!==debitEntry;});
  }
  if(outcome==='SCHEDULED_LATE_NEUTRAL'&&!reversal){
    plan.entries.push({id:day+'_credit',uid:scheduledUid,points:-debit.delta,day,signatureId,reason:'CHECKLIST_LATE_COMPENSATION'});
  }
}
function fgPerformancePlanWrites_(plan,transaction){
  if(!plan.changed)return [];
  const day=plan.receipt.day;
  const writes=plan.deadlineOnly?[]:[evaluationWrite_('fgPerformanceReceipts',day,plan.receipt,null,['createdAt'])];
  plan.entries.forEach(function(entry){
    const old=evaluationGet_('fgPerformanceSummaries',entry.uid,transaction);
    if(old&&(old.uid!==entry.uid||!Number.isSafeInteger(old.points)||!Number.isSafeInteger(old.days)||old.days<0))throw Error('FG_PERFORMANCE_SUMMARY_INVALID');
    const points=(old?old.points:0)+entry.points,days=(old?old.days:0)+1;
    if(!Number.isSafeInteger(points)||!Number.isSafeInteger(days))throw Error('FG_PERFORMANCE_SUMMARY_LIMIT');
    writes.push(evaluationWrite_('fgPerformanceLedger',entry.id,Object.assign({},entry,{delta:entry.points,sourceType:'CHECKLIST',sourceProjectId:SAHMT_V2_CONFIG.projectId,rule:plan.receipt.rule,
      ruleVersion:plan.receipt.ruleVersion}),null,['createdAt']));
    writes.push(evaluationWrite_('fgPerformanceSummaries',entry.uid,{uid:entry.uid,points:points,days:days,lastDay:day},old,['updatedAt']));
  });
  return writes;
}

function fgNextDay_(day){return new Date(new Date(day+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);}
function fgAcknowledgementOnTime_(request,day,cutoff){
  return request&&request.id===day&&request.day===day&&request.recordKind==='ACKNOWLEDGEMENT'&&
    request.declaration===true&&request.acknowledgedAt instanceof Date&&request.acknowledgedAt<cutoff&&
    Utilities.formatDate(request.acknowledgedAt,'America/Sao_Paulo','yyyy-MM-dd')===day;
}
/** Only the day represented by this scheduled cutoff can be charged. */
function apurarDiaEncerradoChecklistFG_(day,cutoff,deadlineOnly){
  if(!isValidDateKey(day)||!(cutoff instanceof Date)||!Number.isFinite(cutoff.getTime())||
      Utilities.formatDate(cutoff,'America/Sao_Paulo','yyyy-MM-dd HH:mm:ss')!==(deadlineOnly?day+' 11:00:01':fgNextDay_(day)+' 00:00:00'))throw Error('FG_DAY_NOT_ELIGIBLE_FOR_CLOSURE');
  const exemption=checklistScoringDayExemption(day);
  if(exemption)return {day:day,outcome:'NON_SCORING_DAY',exemption:exemption};
  return checklistSourceTransaction_(function(transaction){
    const activation=checklistScienceAssertOperator_(transaction);
    if(fgScoringRuleForDay_(day,transaction))return {writes:[],result:{day:day,outcome:'REGISTERED_INCIDENT_REQUIRED'}};
    if(activation.activatedAt>=cutoff)return {writes:[],result:{day:day,outcome:'OUTSIDE_RELEASE'}};
    if(evaluationGet_('fgPerformanceReceipts',day,transaction))return {writes:[],result:{day:day,outcome:'ALREADY_SETTLED'}};
    const request=evaluationGet_('checklistSignatureRequests',day,transaction);
    const signatures=request?[]:evaluationQuery_('checklistSignatures',[firestoreFilter_('date','EQUAL',{stringValue:day})],[],1,null,transaction);
    if(fgAcknowledgementOnTime_(request,day,cutoff)||signatures.length)return {writes:[],result:{day:day,outcome:'ACKNOWLEDGEMENT_PRESENT'}};
    const priorDebit=evaluationGet_('fgPerformanceLedger',day+'_debit',transaction);
    if(priorDebit && deadlineOnly)return {writes:[],result:{day:day,outcome:'DEADLINE_ALREADY_RECORDED'}};
    let snapshot;
    try{snapshot=readTrustedChecklistSnapshot_(day,transaction,{eventRotation:true,responsibilityOnly:true});}
    catch(error){if(error.status)throw error;return {writes:[],result:{day:day,outcome:'NEEDS_REVIEW'}};}
    const scheduled=evaluationGet_('users',snapshot.responsible.responsibleUid,transaction);
    const plan=planChecklistDailyAbsence({day:day,closedThroughDay:day,eligibleFromDay:Utilities.formatDate(activation.activatedAt,'America/Sao_Paulo','yyyy-MM-dd'),scheduled:scheduled});
    if(deadlineOnly){
      plan.deadlineOnly=true;
      plan.entries[0].reason='PRECEPTOR_DEADLINE';
    }else if(priorDebit){
      if(priorDebit.uid!==scheduled.uid)return {writes:[],result:{day:day,outcome:'NEEDS_REVIEW'}};
      plan.entries=[];
    }
    plan.receipt.responsible=snapshot.responsible;
    return {writes:fgPerformancePlanWrites_(plan,transaction),result:{day:day,outcome:plan.receipt.outcome}};
  });
}
