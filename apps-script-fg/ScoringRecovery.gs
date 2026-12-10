/** Repairs only the active Checklist scoring rule and pending acknowledgements. */
function corrigirPontuacaoChecklistFG(){
  fgNativeOwner_();
  checklistScienceAssertOperator_();
  const result=checklistSourceTransaction_(function(transaction){
    const current=evaluationGet_('fgPerformanceRuntime','state',transaction);
    if(!current||current.status!=='ACTIVE'||current.projectId!==SAHMT_V2_CONFIG.projectId||
        current.release!==FG_NATIVE_RELEASE||!['FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2','FG_DAILY_ACKNOWLEDGEMENT_V3'].includes(current.rule)){
      throw Error('FG_PERFORMANCE_RUNTIME_INVALID');
    }
    const writes=current.rule==='FG_DAILY_ACKNOWLEDGEMENT_V3'?[]:[evaluationWrite_('fgPerformanceRuntime','state',
      {rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'},current,['updatedAt'])];
    return {writes:writes,result:{previousRule:current.rule,changed:current.rule!=='FG_DAILY_ACKNOWLEDGEMENT_V3'}};
  });

  const clock=fgScoringRuleForDay_(checklistSaoPauloDay_())?fgInstallScoringRecovery_():instalarApuracaoChecklistFG_();
  const activation=checklistScienceAssertOperator_();
  const pending=evaluationQuery_('checklistSignatureRequests',
    [firestoreFilter_('status','EQUAL',{stringValue:'PENDING_VALIDATION'})],[],1001,
    ['recordKind','day','acknowledgedAt']);
  if(pending.length>1000)throw Error('FG_SCORING_RECOVERY_LIMIT');
  const eligible=pending.filter(function(request){
    return request.id===request.day&&request.recordKind==='ACKNOWLEDGEMENT'&&
      request.acknowledgedAt instanceof Date&&request.acknowledgedAt>=activation.activatedAt;
  }).sort(function(a,b){return a.day.localeCompare(b.day);});
  const batch=eligible.slice(0,20),outcomes={};
  batch.forEach(function(request){
    // Keep the original rule for submissions made before the 11h rule went live.
    const legacyRule=request.acknowledgedAt<new Date('2026-11-28T21:53:28.257Z');
    const outcome=validateChecklistSignatureRequest_({id:request.id},{scienceOnly:true,legacyScoringRule:legacyRule});
    outcomes[outcome]=(outcomes[outcome]||0)+1;
  });
  const remaining=eligible.length-batch.length;
  console.log(JSON.stringify({code:'FG_SCORING_REPAIRED',rule:'FG_DAILY_ACKNOWLEDGEMENT_V3',
    ruleUpdated:result.changed,clockDueAt:clock.dueAt,processed:batch.length,remaining:remaining,outcomes:outcomes}));
  return {code:'FG_SCORING_REPAIRED',rule:'FG_DAILY_ACKNOWLEDGEMENT_V3',ruleUpdated:result.changed,
    clockDueAt:clock.dueAt,processed:batch.length,remaining:remaining,outcomes:outcomes};
}

function fgInstallScoringRecovery_(){
  fgNativeOwner_();
  const lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try{
    const name='recuperarPendenciasPontuacaoChecklistFG';
    const matches=ScriptApp.getProjectTriggers().filter(function(trigger){return trigger.getHandlerFunction()===name;});
    const active=matches[0]||ScriptApp.newTrigger(name).timeBased().everyHours(1).create();
    matches.slice(1).forEach(function(trigger){ScriptApp.deleteTrigger(trigger);});
    return {triggerUid:String(active.getUniqueId()),intervalMinutes:60};
  }finally{lock.releaseLock();}
}

function fgRetireLegacyScoringClock_(){
  fgNativeOwner_();
  ScriptApp.getProjectTriggers().filter(function(trigger){return trigger.getHandlerFunction()==='validarCienciaChecklistFG';})
    .forEach(function(trigger){ScriptApp.deleteTrigger(trigger);});
  sahmtV2Properties_().deleteProperty(FG_SCORE_CLOCK_PROPERTY);
}

function recuperarPendenciasPontuacaoChecklistFG(){
  const activation=checklistScienceAssertOperator_();
  const lock=LockService.getUserLock();
  lock.waitLock(10000);
  try{
    const result={code:'FG_SCORING_RECOVERY_COMPLETE',acknowledgements:0,incidents:0,retry:0};
    fgRetryScoringBatch_('checklistSignatureRequests','status','PENDING_VALIDATION',['recordKind','day','acknowledgedAt'],function(row){
      if(row.id!==row.day||row.recordKind!=='ACKNOWLEDGEMENT'||!(row.acknowledgedAt instanceof Date)||
        row.acknowledgedAt<activation.activatedAt)return;
      const legacy=row.acknowledgedAt<new Date('2026-11-28T21:53:28.257Z');
      validateChecklistSignatureRequest_({id:row.id},{scienceOnly:true,legacyScoringRule:legacy});
      result.acknowledgements++;
    },result);
    fgRetryScoringBatch_('fgScoringIncidents','outcome','PENDING_REVIEW',['status','day'],function(row){
      if(row.id===row.day&&row.status==='ACTIVE'){fgScoringRetryIncident_(row.day);result.incidents++;}
    },result);
    console.log(JSON.stringify(result));
    return result;
  }finally{lock.releaseLock();}
}

function fgRetryScoringBatch_(collection,field,status,fields,process,result){
  const properties=sahmtV2Properties_();
  const key='FG_SCORING_CURSOR_'+collection;
  const batch=evaluationQuery_(collection,[firestoreFilter_(field,'EQUAL',{stringValue:status})],
    [{fieldPath:'__name__',direction:'ASCENDING'}],20,fields,null,properties.getProperty(key)||null);
  batch.forEach(function(row){
    try{process(row);}catch(_){result.retry++;}
  });
  if(batch.length===20)properties.setProperty(key,batch[batch.length-1].id);
  else properties.deleteProperty(key);
}
