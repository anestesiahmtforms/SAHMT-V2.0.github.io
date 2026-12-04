function qmTeamAdmin_(profile) {
  return profile.role === 'administrador_app' || profile.permissions?.admin === true;
}

function qmTeamRoster_() {
  const profiles = firestoreRequest_(qmServerUrl_(':runQuery'), {
    method:'post', contentType:'application/json', payload:JSON.stringify({structuredQuery:{
      from:[{collectionId:'users'}], select:{fields:['uid','active','access'].map(fieldPath=>({fieldPath:fieldPath}))},
      where:{compositeFilter:{op:'AND',filters:['active','access'].map(fieldPath=>({fieldFilter:{field:{fieldPath:fieldPath},op:'EQUAL',value:{booleanValue:true}}}))}},
      limit:241
    }})
  }).filter(row=>row.document).map(row=>evaluationDocument_(row.document));
  if (profiles.length>240) throw Error('QMENTUM_TEAM_ROSTER_LIMIT');
  const uids=profiles.filter(p=>p.uid===p.id&&p.active===true&&p.access===true).map(p=>p.uid).sort();
  if(!uids.length)throw Error('QMENTUM_TEAM_ROSTER_EMPTY');
  return {uids,guards:profiles};
}

function qmTeamAiReady_(config, now) {
  let proof;
  try{proof=JSON.parse(config.proof||'null');}catch(_){return false;}
  return !!config.key&&/^gemini-[a-z0-9.-]{3,60}$/.test(config.model||'')&&
    !!proof&&proof.projectId===QMENTUM_DATA_PROJECT_&&proof.billingEnabled===false&&
    proof.termsAccepted===true&&proof.accountModelVerified===true&&
    Number.isSafeInteger(proof.expiresAt)&&proof.expiresAt>now&&proof.model===config.model;
}

function qmTeamGenerate_(job, previous) {
  const c=qmServerConfig_();
  if(!qmTeamAiReady_(c,Date.now()))throw Error('QMENTUM_FREE_TIER_REQUIRED');
  const snapshot=qmServerFacts_(job);
  const prior=previous?.result?{...previous.meta,unitId:job.unitId,
    action:previous.result.choices.action?.text??null,completed:previous.result.action?.completed===true}:null;
  const prompt=QmentumCore.teamAnalysisPrompt({unitId:job.unitId,facts:snapshot.facts,previousFinal:prior});
  const day=Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyy-MM-dd');
  const quotaPath='qmentumQuarterlyQuota/'+day,quota=qmServerGet_(quotaPath);
  if((quota?.calls||0)>=6)throw Error('QMENTUM_AI_QUOTA');
  qmServerCommit_([qmServerWrite_(quotaPath,{calls:(quota?.calls||0)+1,day:day},quota)]);
  const response=UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/'+c.model+':generateContent',{
    method:'post',contentType:'application/json',headers:{'x-goog-api-key':c.key},muteHttpExceptions:true,followRedirects:false,
    payload:JSON.stringify({
      systemInstruction:{parts:[{text:prompt.instruction}]},
      contents:[{parts:[{text:JSON.stringify(prompt.data)}]}],
      generationConfig:{temperature:0.1,maxOutputTokens:3500,responseMimeType:'application/json'}
    })
  });
  if(response.getResponseCode()===429)throw Error('QMENTUM_AI_QUOTA');
  if(response.getResponseCode()!==200)throw Error('QMENTUM_AI_UNAVAILABLE');
  let output;
  try {
    const raw=JSON.parse(response.getContentText());
    output=JSON.parse(raw.candidates[0].content.parts.map(p=>p.text||'').join(''));
  } catch(_) { throw Error('QMENTUM_TEAM_CONTENT_INVALID'); }
  const fresh=qmServerFacts_(job);
  if(!QmentumCore.sameAnalysisFacts(snapshot.facts,fresh.facts))throw Error('QMENTUM_VERSION_CONFLICT');
  const target=[...new Set(fresh.facts.months.filter(m=>m.result?.targetValidated).map(m=>m.result.target))];
  const periods=[{year:job.year,quarter:job.quarter},job.quarter===1?{year:job.year-1,quarter:4}:{year:job.year,quarter:job.quarter-1}];
  const guards=periods.flatMap(period=>[1,2,3].map(offset=>{
    const month=(period.quarter-1)*3+offset;
    const existing=fresh.rows.find(r=>r.year===period.year&&r.month===month);
    if(existing)return qmTeamGuard_(existing);
    return {verify:qmServerUrl_('/qmentumUnits/'+job.unitId+'/months/'+QmentumCore.periodKey(period.year,month)).split('/v1/')[1],
      currentDocument:{exists:false}};
  }));
  if(previous)guards.push(qmTeamGuard_(previous));
  const analysis=QmentumCore.validateTeamAnalysis(output);
  if(prior?.action)analysis.effectiveness='Ação registrada no trimestre anterior: '+prior.action+'\n'+analysis.effectiveness;
  return {analysis:analysis,target:target.length===1?target[0]:null,guards:guards};
}

function qmTeamGuard_(doc) {
  return {verify:doc._name,currentDocument:{updateTime:doc._updateTime}};
}

function qmWriteTeamAnalysis_(id, request, uid, profile, grant, config) {
  const p=request.payload;
  if(config.teamAnalysisEnabled!==true)throw Error('QMENTUM_TEAM_DISABLED');
  if(!p||!/^[A-Za-z0-9_-]{1,80}$/.test(p.unitId||'')||
     !/^QM(?:0[1-9]|1[0-8])$/.test(p.indicatorId||'')||!Number.isInteger(p.year)||p.year<2026||p.year>2200||
     ![1,2,3,4].includes(p.quarter))throw Error('QMENTUM_INPUT_INVALID');
  const unit=qmServerGet_('qmentumUnits/'+p.unitId);
  if(unit?.unitId!==p.unitId||unit.active!==true)throw Error('QMENTUM_PERMISSION_DENIED');
  const member=['VOTE','ACK'].includes(p.command);
  if(!member&&(grant?.uid!==uid||grant.active!==true||!Array.isArray(grant.units)||!grant.units.includes(p.unitId)))throw Error('QMENTUM_PERMISSION_DENIED');
  if(request.status==='CONFIRMED')return request.confirmedVersion;
  if(request.status!=='PENDING')throw Error('QMENTUM_REQUEST_STATE_INVALID');
  const admin=qmTeamAdmin_(profile),manager=grant?.role==='manager',now=new Date();
  const key=p.year+'_'+p.quarter+'_'+p.indicatorId, base='qmentumUnits/'+p.unitId;
  const summaryPath=base+'/teamAnalyses/'+key, privatePath=summaryPath+'/private/state';
  const previous=qmServerGet_(privatePath), summary=qmServerGet_(summaryPath);
  const managementPath=summaryPath+'/private/management', management=qmServerGet_(managementPath);
  const receiptPath=summaryPath+'/receipts/'+uid;
  const writes=[profile,member?null:grant,unit,config].filter(Boolean).map(qmTeamGuard_);
  let state,scores=[];
  if(p.command==='GENERATE'){
    if(!admin)throw Error('QMENTUM_PERMISSION_DENIED');
    if(previous)throw Error('QMENTUM_TEAM_PHASE_INVALID');
    const roster=qmTeamRoster_();
    roster.guards.forEach(row=>writes.push(qmTeamGuard_(row)));
    const priorYear=p.quarter===1?p.year-1:p.year,priorQuarter=p.quarter===1?4:p.quarter-1;
    const prior=qmServerGet_(base+'/teamAnalyses/'+priorYear+'_'+priorQuarter+'_'+p.indicatorId);
    const generated=qmTeamGenerate_(p,prior);
    writes.push(...generated.guards);
    state=QmentumCore.startTeamAnalysis({analysis:generated.analysis,
      meta:{indicatorId:p.indicatorId,year:p.year,quarter:p.quarter,target:generated.target},roster:roster.uids,uid:uid,now:now});
  }else{
    if(!previous||!summary)throw Error('QMENTUM_TEAM_PHASE_INVALID');
    if(p.command==='OPEN_ACK'&&!admin&&!manager)throw Error('QMENTUM_PERMISSION_DENIED');
    const roster=p.command==='OPEN_ACK'?qmTeamRoster_():null;
    if(roster)roster.guards.forEach(row=>writes.push(qmTeamGuard_(row)));
    const result=QmentumCore.applyTeamOperation({current:qmServerClean_(previous), uid:uid,
      admin:admin,manager:manager,command:p.command,payload:p,roster:roster?.uids,now:now});
    state=result.state;scores=result.scores;
  }
  delete state.id;
  const projection=QmentumCore.projectTeamState(state);
  writes.push(qmServerWrite_(privatePath,state,previous));
  // Submissions update the private state and personal receipt without rewriting the public banner.
  const submitted=['VOTE','ACK'].includes(p.command);
  if(!submitted){
    writes.push(qmServerWrite_(summaryPath,projection.publicView,summary));
    writes.push(qmServerWrite_(managementPath,projection.management,management));
    const directoryPath='qmentumTeamDirectory/'+sha256Hex_(summaryPath);
    const directory=qmServerGet_(directoryPath);
    writes.push(qmServerWrite_(directoryPath,{...state.meta,unitId:p.unitId,unitName:unit.name,
      phase:state.phase,updatedAt:now},directory));
  }else{
    const receipt=qmServerGet_(receiptPath);
    writes.push(qmServerWrite_(receiptPath,{voted:Object.hasOwn(state.ballots,uid),
      acknowledged:state.acknowledgements.includes(uid)},receipt));
  }
  for(const points of [1,-1]){
    const matching=scores.filter(score=>score.points===points);
    if(!matching.length)continue;
    const rule='indicator-team-'+matching[0].stage+(points===1?'-credit':'-debit');
    const eventId=sha256Hex_(JSON.stringify([p.unitId,key,rule]));
    writes.push(qmServerWrite_('qmentumScoreEvents/'+eventId,{recipientUids:matching.map(score=>score.uid),
      rule:rule,reference:key,createdAt:now},null));
  }
  if(scores.length)writes.push({update:{name:'projects/'+QMENTUM_DATA_PROJECT_+'/databases/(default)/documents/rankingSignals/current',fields:{}},
    updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]});
  const confirmed=Object.assign(qmServerClean_(request),{status:'CONFIRMED',confirmedVersion:state.version,confirmedAt:now});
  delete confirmed.id;
  writes.push(qmServerWrite_('qmentumWriteRequests/'+id,confirmed,request));
  try{qmServerCommit_(writes);}catch(error){
    if(error.status===409||error.status===412||error.message==='QMENTUM_VERSION_CONFLICT')throw Error('QMENTUM_VERSION_CONFLICT');
    throw Error('QMENTUM_WRITE_UNAVAILABLE');
  }
  return state.version;
}
