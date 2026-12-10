function qmParticipationUsesIndependentFb_() { return typeof managementIndependentFbEnabled_ === 'function' && managementIndependentFbEnabled_(); }
function qmParticipationAward_(p,review,analysis,id) {
  const plan=qmParticipationPlan_(p,review);
  return {uid:p.actorUid,category:'PERFORMANCE',modality:p.modality,creditScopeId:'qmentum-'+p.unitId+'-'+analysis.year+'-Q'+analysis.quarter+'-'+analysis.indicatorId,version:1,points:plan.points,
      activityId:'qmentum-'+analysis.indicatorId,areaId:'area-coordenacao-clinica',sourceType:'QMENTUM_PARTICIPATION',sourceId:id,sourceFingerprint:p.signature,
      approvedByUid:review?review.actorUid:'',reason:p.modality==='ACKNOWLEDGEMENT'?'Ciência da análise crítica QMENTUM':'Sugestão QMENTUM aprovada',
      evidence:{unitId:p.unitId,analysisId:p.analysisId,signature:p.signature,year:analysis.year,quarter:analysis.quarter,indicatorId:analysis.indicatorId}};
}
/* FC source. Browser records a request; trusted transactions decide credits.
 * No new timer, AI call, private key or billing dependency is introduced. */
function qmParticipationPlan_(participation, review) {
  if (!participation || ['ACKNOWLEDGEMENT','SUGGESTION','PRE_ANALYSIS'].indexOf(participation.modality)<0) throw Error('QMENTUM_PARTICIPATION_INVALID');
  if (participation.modality==='ACKNOWLEDGEMENT'||participation.modality==='PRE_ANALYSIS') return {status:'CONFIRMED',points:1};
  if (!review) return {status:'AWAITING_APPROVAL',points:0};
  if (review.actorUid===participation.actorUid || ['APPROVE','REJECT'].indexOf(review.decision)<0) throw Error('QMENTUM_SUGGESTION_REVIEW_DENIED');
  return {status:review.decision==='APPROVE'?'APPROVED':'REJECTED',points:review.decision==='APPROVE'?1:0};
}
function qmParticipationProfile_(uid,tx) {
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid||'') || !tx)throw Error('QMENTUM_PARTICIPATION_ACCESS_REVOKED');
  // The FB ledger validates its own beneficiary separately. Source access
  // always uses the FC profile, including while an FB award is being planned.
  const response=firestoreRequest_(evaluationDocumentsUrl_(':batchGet',SAHMT_EVALUATION_FC),{method:'post',contentType:'application/json',
    payload:JSON.stringify({documents:['projects/'+SAHMT_EVALUATION_FC+'/databases/(default)/documents/users/'+uid],transaction:evaluationReadTransaction_(tx,SAHMT_EVALUATION_FC)})});
  const document=(Array.isArray(response)?response:[response]).find(function(item){return item.found;});
  return document?evaluationDocument_(document.found):null;
}
function qmParticipationIdentity_(uid,unit,tx,manager) {
  const profile=qmParticipationProfile_(uid,tx),grant=evaluationGet_('qmentumAccess',uid,tx);
  if (!evaluationActiveProfile_(profile,uid) || !grant || grant.uid!==uid || grant.active!==true || !Array.isArray(grant.units) || grant.units.indexOf(unit)<0 ||
    (manager ? grant.role!=='manager' : ['collector','reviewer','manager'].indexOf(grant.role)<0)) throw Error('QMENTUM_PARTICIPATION_ACCESS_REVOKED');
}
function qmParticipationAnalysis_(p,tx) {
  const config=evaluationGet_('qmentumConfig','current',tx),unit=evaluationGet_('qmentumUnits',p.unitId,tx);
  if (!config || config.enabled!==true || !unit || unit.active!==true) throw Error('QMENTUM_CONFIG_REQUIRED');
  const a=evaluationGet_('qmentumUnits/'+p.unitId+'/quarterlyAnalyses',p.analysisId,tx);
  const allowedStatus=p.modality==='PRE_ANALYSIS'?['GENERATED_PENDING_REVIEW','REVIEWED']:['REVIEWED'];
  if (!a || !allowedStatus.includes(a.status) || (a.status==='REVIEWED'&&a.reviewed!==true) ||
      a.signature!==p.signature || a.unitId!==p.unitId ||
      (p.modality==='PRE_ANALYSIS'&&a.reviewed===true&&(!(p.createdAt instanceof Date)||p.createdAt.getTime()>a.reviewedAt)))
    throw Error('QMENTUM_ANALYSIS_UNAVAILABLE');
  const periods=[{year:a.year,quarter:a.quarter},{year:a.quarter===1?a.year-1:a.year,quarter:a.quarter===1?4:a.quarter-1}],rows=[],definitions={};
  periods.forEach(function(period){[1,2,3].forEach(function(i){const m=(period.quarter-1)*3+i,key=period.year+'-'+('0'+m).slice(-2),r=evaluationGet_('qmentumUnits/'+p.unitId+'/months',key,tx);
    if(r){if(!definitions[r.definitionVersion])definitions[r.definitionVersion]=evaluationGet_('qmentumDefinitions',String(r.definitionVersion),tx);
      r.results=QmentumCore.calculateMonth(r.inputs,definitions[r.definitionVersion],{inputVersion:r.version,calculatedAt:null});rows.push(r);}
  });});
  const facts=QmentumCore.quarterFacts({rows:rows,indicatorId:a.indicatorId,year:a.year,quarter:a.quarter});
  if(QmentumCore.analysisInputSignature(facts,sha256Hex_)!==p.signature)throw Error('QMENTUM_ANALYSIS_OBSOLETE');
  return a;
}
function qmProcessParticipation_(id,reviewMode) {
  evaluationAssertOperator_(true);
  if(!/^[a-f0-9]{64}_[A-Za-z0-9_-]{1,128}_(ACKNOWLEDGEMENT|SUGGESTION|PRE_ANALYSIS)$/.test(id))throw Error('QMENTUM_PARTICIPATION_INVALID');
  return evaluationRunTransaction_(function(tx){
    const p=evaluationGet_('qmentumParticipations',id,tx),review=reviewMode?evaluationGet_('qmentumParticipationReviews',id,tx):null;
    if(!p || (!reviewMode && p.status!=='PENDING') || (reviewMode && (!review || review.status!=='PENDING' || p.status!=='AWAITING_APPROVAL')))return {writes:[],result:{code:'QMENTUM_PARTICIPATION_DUPLICATE'}};
    if(id!==p.analysisId+'_'+p.actorUid+'_'+p.modality || !/^[A-Za-z0-9_-]{1,80}$/.test(p.unitId) || !/^[a-f0-9]{64}$/.test(p.signature) ||
       typeof p.suggestion!=='string' || (p.modality==='SUGGESTION'?p.suggestion.trim().length<8||p.suggestion.length>2000:p.suggestion!==''))throw Error('QMENTUM_PARTICIPATION_INVALID');
    qmParticipationIdentity_(p.actorUid,p.unitId,tx,false);const analysis=qmParticipationAnalysis_(p,tx);
    if(review){if(review.participationId!==id || review.unitId!==p.unitId || typeof review.reason!=='string' || review.reason.trim().length<8)throw Error('QMENTUM_SUGGESTION_REVIEW_DENIED');qmParticipationIdentity_(review.actorUid,p.unitId,tx,true);}
    const plan=qmParticipationPlan_(p,review),writes=[];
    let points=plan.points;
    if(p.modality==='PRE_ANALYSIS'){
      const scoreId='pre_'+qmScoreCycleId_(analysis)+'_'+p.actorUid;
      if(!evaluationGet_('qmentumScoreEvents',scoreId,tx))
        qmAddScoreEvent_(writes,scoreId,p.actorUid,'indicator-pre',analysis.indicatorId,p.createdAt);
    }else if(plan.points){const award=qmParticipationAward_(p,review,analysis,id);
      if (qmParticipationUsesIndependentFb_()) {
        writes.push(evaluationWrite_('qmentumScoreOutbox',id,{participationId:id,status:'PENDING',fingerprint:sha256Hex_(evaluationDeliveryCanonical_(award))},null,['createdAt']));
      } else {
        const applied=evaluationApplyAwards_([award],{transaction:tx});if(applied.status==='NEEDS_REVIEW')throw Error('QMENTUM_SCORE_REVIEW_REQUIRED');
        points=applied.awards[0].points;
        writes.push.apply(writes,applied.writes);
      }
    }
    const external=p.modality!=='PRE_ANALYSIS'&&qmParticipationUsesIndependentFb_();
    writes.push(evaluationWrite_('qmentumParticipations',id,{status:plan.status,confirmedPoints:external||p.modality==='PRE_ANALYSIS'?0:points,scoreStatus:external&&plan.points?'PENDING':'CONFIRMED'},p,['processedAt']));
    if(review)writes.push(evaluationWrite_('qmentumParticipationReviews',id,{status:'CONFIRMED'},review,['processedAt']));
    return {writes:writes,result:{code:'QMENTUM_PARTICIPATION_PROCESSED',points:points,status:plan.status}};
  }, {projectId:SAHMT_EVALUATION_FC});
}
function processarParticipacoesQmentumV1(){
  if(SAHMT_V2_CONFIG.databaseId!=='(default)')throw Error('QMENTUM_FC_REQUIRED');
  const config=evaluationGet_('qmentumConfig','current');if(!config || config.enabled!==true)return {code:'QMENTUM_PARTICIPATION_DISABLED'};
  const result={code:'QMENTUM_PARTICIPATIONS_PROCESSED',processed:0,pending:0};
  ['qmentumParticipations','qmentumParticipationReviews'].forEach(function(collection,index){
    evaluationQuery_(collection,[firestoreFilter_('status','EQUAL',{stringValue:'PENDING'})],[],10).forEach(function(request){
      try{qmProcessParticipation_(request.id,index===1);result.processed++;}catch(error){
        if(/^QMENTUM_(PARTICIPATION_INVALID|PARTICIPATION_ACCESS_REVOKED|ANALYSIS_UNAVAILABLE|ANALYSIS_OBSOLETE|SUGGESTION_REVIEW_DENIED)$/.test(error.message||'')){
          try{evaluationRunTransaction_(function(tx){const live=evaluationGet_(collection,request.id,tx);return {writes:live&&live.status==='PENDING'?[evaluationWrite_(collection,request.id,{status:'BLOCKED',safeCode:error.message},live,['processedAt'])]:[],result:{code:'QMENTUM_PARTICIPATION_BLOCKED'}};}, {projectId:SAHMT_EVALUATION_FC});}catch(_){result.pending++;}
        }else result.pending++;
      } // No raw diagnostics or identity in logs.
    });
  });
  if (qmParticipationUsesIndependentFb_()) {
    evaluationQuery_('qmentumScoreOutbox',[firestoreFilter_('status','EQUAL',{stringValue:'PENDING'})],[],10).forEach(function(event){try{qmDeliverFbParticipation_(event.id);}catch(_){result.pending++;}});
  }
  return result;
}
