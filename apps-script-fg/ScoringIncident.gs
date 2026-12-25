function fgIncidentNow_(){return new Date();}

function fgIncidentCheckActor_(actorUid,tx){
  const p=evaluationGet_('users',actorUid,tx);
  if(!p||p.uid!==actorUid||p.active!==true||p.access!==true||String(p.email||'').trim().toLowerCase()!=='wx2064@gmail.com'||
     !(p.role==='administrador_app'||p.permissions?.admin===true||p.permissions?.checklistManage===true))
    throw Error('FG_INCIDENT_ACCESS_DENIED');
}

function fgIncidentView_(incident){
  if(!incident)return null;
  return {day:incident.day,kind:incident.kind,status:incident.status,outcome:incident.outcome,
    reviewReason:incident.reviewReason||'',name:incident.responsibleName||'',ruleVersion:incident.ruleVersion,
    reason:incident.reason,recordedBy:incident.recordedBy,recordedAt:incident.recordedAt,
    correctionReason:incident.correctionReason||'',correctedBy:incident.correctedBy||'',correctedAt:incident.correctedAt||null};
}

function fgIncidentResult_(writes,data){return {writes:writes,result:{code:'FG_SCORING_INCIDENT',data:data}};}

function fgIncidentSchedule_(day,tx){
  try{return readTrustedChecklistSnapshot_(day,tx,{eventRotation:true,responsibilityOnly:true});}
  catch(error){if(error.status)throw error;return null;}
}

function fgIncidentLedgerWrites_(day,ruleVersion,entries,tx){
  return fgPerformancePlanWrites_({changed:true,deadlineOnly:true,receipt:{
    day:day,rule:'FG_DAILY_ACKNOWLEDGEMENT_V4',ruleVersion:ruleVersion},entries:entries},tx);
}

function fgIncidentApply_(candidate,previous,rule,tx){
  const day=candidate.day;
  const receipt=evaluationGet_('fgPerformanceReceipts',day,tx);
  const debit=evaluationGet_('fgPerformanceLedger',day+'_debit',tx);
  const signatures=evaluationQuery_('checklistSignatures',[firestoreFilter_('date','EQUAL',{stringValue:day})],[],1,null,tx);
  const requests=evaluationQuery_('checklistSignatureRequests',[firestoreFilter_('day','EQUAL',{stringValue:day})],[],201,['status'],tx);
  const signed=receipt||signatures.length||requests.some(function(row){return row.status==='VALIDATED';});
  if(signed&&!previous)throw Error('FG_INCIDENT_ALREADY_SIGNED');
  const schedule=fgIncidentSchedule_(day,tx),responsible=schedule?.responsible;
  const uid=responsible?.responsibleUid;
  let changes={},entries=[];
  if(signed)changes.outcome='ALREADY_SETTLED';
  else if(requests.length>=201||requests.some(function(row){return ['PENDING_VALIDATION','NEEDS_REVIEW'].includes(row.status);}))
    changes.reviewReason='SIGNATURE_PENDING';
  else if(!uid)changes.reviewReason='SCHEDULE_UNAVAILABLE';
  else if((candidate.uid&&candidate.uid!==uid)||(debit&&debit.uid!==uid))
    changes.reviewReason='SCHEDULE_CHANGED';
  else if(debit)changes.reviewReason='EXISTING_DEBIT';
  else{
    const exemption=checklistScoringDayExemption(day,rule);
    changes.outcome=exemption?'EXEMPT':rule.debit===0?'ZERO':'DEBIT_RECORDED';
    if(exemption)changes.exemption=exemption;
    if(changes.outcome==='DEBIT_RECORDED')entries.push({id:day+'_debit',uid:uid,day:day,
      points:-rule.debit,reason:'CHECKLIST_INCIDENT',incidentId:day,ruleVersion:rule.version});
  }
  if(!candidate.uid&&uid)Object.assign(changes,{uid:uid,responsibleName:responsible.responsibleName||'',
    scheduleReference:{day:day,revision:schedule.revision,sigla:responsible.sigla,position:responsible.position}});
  changes.outcome=changes.outcome||'PENDING_REVIEW';
  changes.reviewReason=changes.reviewReason||'';
  const record=Object.assign({},candidate,changes);
  if(previous&&changes.outcome===previous.outcome&&changes.reviewReason===previous.reviewReason&&record.uid===previous.uid)
    return fgIncidentResult_([],{incident:fgIncidentView_(previous)});
  const writes=fgIncidentLedgerWrites_(day,rule.version,entries,tx);
  writes.push(evaluationWrite_('fgScoringIncidents',day,previous?changes:record,previous,['updatedAt']));
  return fgIncidentResult_(writes,{incident:fgIncidentView_(record)});
}

function fgIncidentCorrect_(incident,actorUid,reason,tx){
  if(!incident)throw Error('FG_INCIDENT_NOT_FOUND');
  if(incident.status==='CORRECTED')return fgIncidentResult_([],{incident:fgIncidentView_(incident)});
  const day=incident.day,entries=[];
  if(incident.outcome==='DEBIT_RECORDED'){
    const debit=evaluationGet_('fgPerformanceLedger',day+'_debit',tx);
    const receipt=evaluationGet_('fgPerformanceReceipts',day,tx);
    const credit=evaluationGet_('fgPerformanceLedger',day+'_credit',tx);
    if(debit?.uid!==incident.uid||debit.reason!=='CHECKLIST_INCIDENT'||!(debit.delta<0)||
       (receipt&&receipt.scheduledUid!==incident.uid))throw Error('FG_INCIDENT_LEDGER_REVIEW');
    const reimbursed=receipt?.outcome==='SCHEDULED_LATE_NEUTRAL'&&credit?.reason==='CHECKLIST_LATE_COMPENSATION';
    if(reimbursed&&(credit.uid!==debit.uid||credit.delta!==-debit.delta))throw Error('FG_INCIDENT_LEDGER_REVIEW');
    if(receipt?.outcome!=='TRANSFER'&&!reimbursed)entries.push({id:day+'_incident_reversal',uid:debit.uid,day:day,
      points:-debit.delta,reason:'CHECKLIST_INCIDENT_REVERSAL',incidentId:day,reverses:day+'_debit',ruleVersion:incident.ruleVersion});
  }
  const changes={status:'CORRECTED',previousOutcome:incident.outcome,outcome:'CORRECTED',reviewReason:'',
    correctedBy:actorUid,correctedAt:fgIncidentNow_(),correctionReason:reason};
  const writes=fgIncidentLedgerWrites_(day,incident.ruleVersion,entries,tx);
  writes.push(evaluationWrite_('fgScoringIncidents',day,changes,incident,['updatedAt']));
  return fgIncidentResult_(writes,{incident:fgIncidentView_(Object.assign({},incident,changes))});
}

function fgScoringIncidentCommand_(action,actorUid,data){
  const fields={'incident-read':['day'],'incident-record':['day','kind','reason'],'incident-correct':['day','reason']}[action];
  if(!fields||!data||Object.keys(data).length!==fields.length||!fields.every(function(k){return Object.hasOwn(data,k);})||
     !isValidDateKey(data.day)||data.day>checklistSaoPauloDay_())throw Error('FG_INCIDENT_INVALID');
  const reason=typeof data.reason==='string'?data.reason.trim():'';
  if(action!=='incident-read'&&(reason.length<8||reason.length>500))throw Error('FG_INCIDENT_REASON_INVALID');
  if(action==='incident-record'&&!['LATE','ABSENCE'].includes(data.kind))throw Error('FG_INCIDENT_INVALID');
  return checklistSourceTransaction_(function(tx){
    fgIncidentCheckActor_(actorUid,tx);
    const day=data.day,incident=evaluationGet_('fgScoringIncidents',day,tx);
    if(action==='incident-correct')return fgIncidentCorrect_(incident,actorUid,reason,tx);
    if(action==='incident-record'&&incident){
      if(incident.kind!==data.kind||incident.reason!==reason||incident.recordedBy!==actorUid)
        throw Error('FG_INCIDENT_ALREADY_EXISTS');
      return fgIncidentResult_([],{incident:fgIncidentView_(incident)});
    }
    const rule=fgScoringRuleForDay_(day,tx);
    if(rule?.onDemand&&!incident)return fgIncidentResult_([],{available:true,onDemand:true,allowedKinds:[]});
    if(action==='incident-read'){
      const schedule=!incident&&rule?fgIncidentSchedule_(day,tx):null;
      const now=fgIncidentNow_();
      const alreadySigned=Boolean(!incident&&rule&&(evaluationGet_('fgPerformanceReceipts',day,tx)||
        evaluationQuery_('checklistSignatures',[firestoreFilter_('date','EQUAL',{stringValue:day})],[],1,null,tx).length));
      const allowedKinds=!rule||incident||alreadySigned?[]:now>=fgScoringCutoff_(day,rule,true)?['ABSENCE']:
        now>fgScoringCutoff_(day,rule,false)?['LATE']:[];
      return fgIncidentResult_([],{available:!!rule,allowedKinds:allowedKinds,incident:fgIncidentView_(incident),
        alreadySigned:alreadySigned,name:incident?.responsibleName||schedule?.responsible.responsibleName||''});
    }
    if(!rule)throw Error('FG_INCIDENT_RULE_UNAVAILABLE');
    const now=fgIncidentNow_(),own=fgScoringCutoff_(day,rule,false),close=fgScoringCutoff_(day,rule,true);
    if(data.kind==='LATE'?(now<=own||now>=close):now<close)throw Error('FG_INCIDENT_OUTSIDE_WINDOW');
    return fgIncidentApply_({day:day,uid:null,kind:data.kind,status:'ACTIVE',reason:reason,recordedBy:actorUid,
      recordedAt:now,ownCutoff:own,closeTime:close,ruleVersion:rule.version},null,rule,tx);
  });
}

function fgScoringRetryIncident_(day){
  return checklistSourceTransaction_(function(tx){
    const incident=evaluationGet_('fgScoringIncidents',day,tx);
    if(!incident||incident.status!=='ACTIVE'||incident.outcome!=='PENDING_REVIEW')
      return fgIncidentResult_([],{incident:fgIncidentView_(incident)});
    fgIncidentCheckActor_(incident.recordedBy,tx);
    const rule=fgScoringRuleForDay_(day,tx);
    if(!rule||rule.version!==incident.ruleVersion)throw Error('FG_INCIDENT_RULE_UNAVAILABLE');
    return fgIncidentApply_(incident,incident,rule,tx);
  });
}
