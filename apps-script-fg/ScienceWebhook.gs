const FG_SCIENCE_SECRET_PROPERTY='FG_SCIENCE_HMAC_SECRET';
const FG_SCIENCE_ADMIN_ACTIONS_=['recover-scoring','rules-demand-read','rules-demand-save','rules-demand-remove','rules-read','rules-draft','rules-publish','rules-preview','incident-read','incident-record','incident-correct'];

function fgPrepareConference_(day,uid){
  checklistScienceAssertOperator_();
  sahmtRequireFolders_(['operacao/checklist']);
  if(day!==checklistSaoPauloDay_())return 'OUTSIDE_RELEASE';
  const signer=evaluationGet_('users',uid);
  if(!evaluationActiveProfile_(signer,uid)||!hasChecklistSignPermission_(signer))return 'FG_WEBHOOK_DENIED';
  const window=fgConferenceProjection_(day);
  const now=Date.now();
  if(now>=window.signatureCloseBefore.getTime())return 'OUTSIDE_RELEASE';
  if(now>window.signatureOwnUntil.getTime()){
    const snapshot=readTrustedChecklistSnapshot_(day,null,{eventRotation:true,responsibilityOnly:true});
    if(snapshot.responsible.responsibleUid===uid)return 'FG_CONFERENCE_SCHEDULED';
    return fgEffectiveConferenceSigner_(signer)?'FG_CONFERENCE_ALTERNATE':'FG_WEBHOOK_DENIED';
  }
  return checklistSourceTransaction_(function(tx){
    const profile=evaluationGet_('users',uid,tx);
    if(!evaluationActiveProfile_(profile,uid)||!hasChecklistSignPermission_(profile))return {writes:[],result:'FG_WEBHOOK_DENIED'};
    const snapshot=readTrustedChecklistSnapshot_(day,tx,{eventRotation:true,responsibilityOnly:true});
    if(snapshot.responsible.responsibleUid!==uid)return {writes:[],result:'FG_CONFERENCE_WAIT'};
    const prior=evaluationGet_('checklistResponsibilities',day,tx);
    const {sigla,position}=snapshot.responsible;
    const projection=evaluationWrite_('checklistResponsibilities',day,{day,signatureResponsible:{uid,sigla,position}},prior,['signatureCheckedAt']);
    return {writes:[projection],result:'FG_CONFERENCE_SCHEDULED'};
  });
}

function fgConferenceProjection_(day){
  const hasWindow=function(row){
    return row?.signatureOwnUntil instanceof Date&&row.signatureCloseBefore instanceof Date;
  };
  const existing=evaluationGet_('checklistResponsibilities',day);
  if(hasWindow(existing))return existing;
  return checklistSourceTransaction_(function(tx){
    const prior=evaluationGet_('checklistResponsibilities',day,tx);
    if(hasWindow(prior))return {writes:[],result:prior};
    const window=fgConferenceWindow_(day,tx);
    return {writes:[evaluationWrite_('checklistResponsibilities',day,{day,...window},prior,[])],result:window};
  });
}

function fgScienceAdministrativeReply_(request,secret){
  const recovery=request.action==='recover-scoring',demand=request.action.startsWith('rules-demand-');
  if(!/^[^/\s\x00-\x1f]{1,128}$/.test(request.uid||'')||(!recovery&&!demand&&request.email!=='wx2064@gmail.com')||
    !request.data||typeof request.data!=='object'||Array.isArray(request.data))return ospReply_(request.nonce,'FG_WEBHOOK_DENIED',secret);
  const profile=evaluationGet_('users',request.uid),permissions=profile?.permissions||{};
  if(!evaluationActiveProfile_(profile,request.uid)||String(profile.email||'').toLowerCase()!==request.email||
    !(profile.role==='administrador_app'||permissions.admin===true||(!recovery&&!demand&&permissions.checklistManage===true))||(recovery&&Object.keys(request.data).length))return ospReply_(request.nonce,'FG_WEBHOOK_DENIED',secret);
  let result;
  try{
    const activation=checklistScienceAssertOperator_();
    sahmtRequireFolders_(['operacao/checklist/desempenho']);
    if(recovery){
      const work=fgRecoverOnDemand_(activation);
      result={code:work.code,data:{retry:work.retry,more:!!work.more}};
    }else if(demand)result=fgDemandCommand_(request.action,request.uid,request.email,request.data);
    else result=request.action.indexOf('rules-')===0
      ?fgScoringRulesCommand_(request.action,request.uid,request.data)
      :fgScoringIncidentCommand_(request.action,request.uid,request.data);
  }catch(error){
    if(!['FG_INCIDENT_INVALID','FG_INCIDENT_REASON_INVALID','FG_INCIDENT_ALREADY_EXISTS','FG_INCIDENT_ALREADY_SIGNED',
      'FG_INCIDENT_OUTSIDE_WINDOW','FG_INCIDENT_NOT_FOUND','FG_INCIDENT_LEDGER_REVIEW','FG_INCIDENT_ACCESS_DENIED',
      'FG_INCIDENT_RULE_UNAVAILABLE','FG_RULE_UNAVAILABLE','FG_NOT_ACTIVE','CONTROLE_PASTA_DESATIVADA'].includes(error.message))throw error;
    result={code:error.message,data:null};
  }
  if(!result||!/^[A-Z_]{4,40}$/.test(result.code||''))throw Error('FG_SCORING_RESULT');
  const payload=Utilities.base64EncodeWebSafe(JSON.stringify({v:1,nonce:request.nonce,action:request.action,code:result.code,data:result.data??null}),Utilities.Charset.UTF_8).replace(/=+$/,'');
  if(payload.length>130000)throw Error('FG_SCORING_RESULT_LIMIT');
  return ospJson_({payload:payload,mac:ospMac_(payload,secret)});
}

function configurarRecepcaoCienciaFG_(){
  fgNativeOwner_();
  const config=getFirestoreDocument_('migrationControl','fg-scoring-webhook');
  if(config?.projectId!=='sahmt-checklist-fg'||!/^[A-Za-z0-9_-]{43}$/.test(config.secret||''))throw Error('FG_SCIENCE_WEBHOOK_CONFIG_REQUIRED');
  sahmtV2Properties_().setProperty(FG_SCIENCE_SECRET_PROPERTY,config.secret);
}

function fgScienceHttp_(event){
  const secret=sahmtV2Properties_().getProperty(FG_SCIENCE_SECRET_PROPERTY);
  const raw=event?.postData?.contents;
  if(!/^[A-Za-z0-9_-]{43}$/.test(secret||'')||typeof raw!=='string'||raw.length>25000)return ospJson_({code:'FG_WEBHOOK_DENIED'});
  let request;
  try{
    const envelope=JSON.parse(raw);
    if(!/^[A-Za-z0-9_-]{1,24576}$/.test(envelope?.payload||'')||!ospEqual_(ospMac_(envelope.payload,secret),envelope.mac))throw Error('FG_WEBHOOK_MAC');
    request=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(envelope.payload)).getDataAsString('UTF-8'));
    const now=Date.now();
    if(request.v!==1||request.aud!=='fg-science'||!/^[a-f0-9]{32}$/.test(request.nonce||'')||
        !Number.isSafeInteger(request.issuedAt)||request.issuedAt>now+5000||request.issuedAt<=now-60000)throw Error('FG_WEBHOOK_WINDOW');
  }catch(_){return ospJson_({code:'FG_WEBHOOK_DENIED'});}
  try{
    fgNativeOwner_();
    if(request.action==='probe')return ospReply_(request.nonce,'FG_WEBHOOK_CALENDAR_READY',secret);
    if(FG_SCIENCE_ADMIN_ACTIONS_.includes(request.action))return fgScienceAdministrativeReply_(request,secret);
    if(request.action==='prepare-conference'&&isValidDateKey(request.day)&&/^[^/\s\x00-\x1f]{1,128}$/.test(request.uid||'')){
      return ospReply_(request.nonce,fgPrepareConference_(request.day,request.uid),secret);
    }
    if(request.action!=='settle'||!isValidDateKey(request.day)||!/^[^/\s\x00-\x1f]{1,128}$/.test(request.uid||''))throw Error('FG_WEBHOOK_SCOPE');
    const activation=checklistScienceAssertOperator_();
    const day=request.day;
    if(day>checklistSaoPauloDay_())return ospReply_(request.nonce,'OUTSIDE_RELEASE',secret);
    const cutoff=fgConferenceWindow_(day).signatureCloseBefore;
    const acknowledgement=evaluationGet_('checklistSignatureRequests',day);
    if(!fgAcknowledgementOnTime_(acknowledgement,day,cutoff)||acknowledgement.signerUid!==request.uid||
        acknowledgement.acknowledgedAt<activation.activatedAt)return ospReply_(request.nonce,'FG_WEBHOOK_DENIED',secret);
    const result=acknowledgement.status==='PENDING_VALIDATION'
      ?validateChecklistSignatureRequest_(acknowledgement,{scienceOnly:true}):acknowledgement.status;
    return ospReply_(request.nonce,result,secret);
  }catch(_){return ospReply_(request.nonce,'FG_WEBHOOK_RETRY',secret);}
}
