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

  const clock=instalarApuracaoChecklistFG_();
  const recovered=recuperarConferenciasPendentesFG_();
  const report=Object.assign({code:'FG_SCORING_REPAIRED',rule:'FG_DAILY_ACKNOWLEDGEMENT_V3',
    ruleUpdated:result.changed,intervalMinutes:clock.intervalMinutes},recovered);
  console.log(JSON.stringify(report));
  return report;
}

function recuperarConferenciasPendentesFG_(){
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
  let retried=0;
  batch.forEach(function(request){
    // Keep the original rule for submissions made before the 11h rule went live.
    const legacyRule=request.acknowledgedAt<new Date('2026-11-28T21:53:28.257Z');
    try{
      const outcome=validateChecklistSignatureRequest_({id:request.id},{scienceOnly:true,legacyScoringRule:legacyRule});
      outcomes[outcome]=(outcomes[outcome]||0)+1;
    }catch(error){
      retried++;
      const code=String(error?.message||'');
      console.warn(JSON.stringify({code:/^[A-Z0-9_]+$/.test(code)?code:'FG_VALIDATION_RETRY',day:request.day}));
    }
  });
  return {processed:batch.length-retried,remaining:eligible.length-batch.length+retried,outcomes:outcomes};
}
