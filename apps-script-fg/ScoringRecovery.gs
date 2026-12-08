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
