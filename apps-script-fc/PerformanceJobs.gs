// Bounded rotating scans prevent a failed/legacy request from starving new work.
// No trigger is installed by this file or by an HTTP request.
function fcPerformancePendingPage_(collection, status, cursorKey, process) {
  const runtime=fcPerformanceRuntime_(),cursor=runtime[cursorKey]||null;
  if(cursor && (!Array.isArray(cursor.values)||cursor.values.length!==2||
      typeof cursor.values[0].timestampValue!=='string'||typeof cursor.values[1].referenceValue!=='string'||
      cursor.values[1].referenceValue.indexOf('projects/'+FC_PERFORMANCE_PROJECT_+'/databases/(default)/documents/'+collection+'/')!==0))
    throw Error('FC_PERFORMANCE_CURSOR_INVALID');
  const rows=evaluationQuery_(collection,[firestoreFilter_('status','EQUAL',{stringValue:status}),
    firestoreFilter_('createdAt','GREATER_THAN_OR_EQUAL',{timestampValue:runtime.effectiveFrom.toISOString()})],
    [{fieldPath:'createdAt',direction:'ASCENDING'},{fieldPath:'__name__',direction:'ASCENDING'}],5,['createdAt'],null,cursor);
  const result={processed:0,pending:0,excluded:0};
  if(!rows.length&&!cursor)return result;
  rows.forEach(function(row){try{process(row);result.processed++;}catch(error){
    if(error.message==='FC_PERFORMANCE_SOURCE_BEFORE_ACTIVATION')result.excluded++;else result.pending++;
  }});
  const last=rows[rows.length-1],next=rows.length===5?{values:[{timestampValue:last.createdAt.toISOString()},
    {referenceValue:evaluationDocumentName_(collection,last.id)}],before:false}:null;
  evaluationRunTransaction_(function(tx){const live=fcPerformanceRuntime_(tx),patch={};patch[cursorKey]=next;
    return {writes:[evaluationWrite_('evaluationRuntime','state',patch,live,['lastScanAt'])],result:true};});
  return result;
}
function processarParticipacoesQmentumV1(){
  evaluationAssertOperator_();
  const config=evaluationGet_('qmentumConfig','current');
  if(!config||config.enabled!==true)return {code:'QMENTUM_PARTICIPATION_DISABLED'};
  return {code:'FC_QMENTUM_PARTICIPATIONS_PROCESSED',
    participation:fcPerformancePendingPage_('qmentumParticipations','PENDING','participationScanCursor',function(row){qmProcessParticipation_(row.id,false);}),
    reviews:fcPerformancePendingPage_('qmentumParticipationReviews','PENDING','reviewScanCursor',function(row){qmProcessParticipation_(row.id,true);})};
}
function fcOccurrencePoolDeadline_(first) {
  const offset=3*60*60*1000,local=new Date(first.getTime()-offset);
  const year=local.getUTCFullYear(),month=local.getUTCMonth()+3;
  const day=Math.min(local.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate());
  return Date.UTC(year,month,day,local.getUTCHours(),local.getUTCMinutes(),local.getUTCSeconds(),local.getUTCMilliseconds())+offset;
}

function fcOccurrencePoolShares_(reporters) {
  const authors=Object.keys(reporters).sort();
  if(!authors.length||authors.some(uid=>!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||
      !/^[A-Fa-f0-9-]{36}$/.test(reporters[uid])))throw Error('FC_OCCURRENCE_POOL_ROSTER_INVALID');
  const precision=authors.length<=300?100:1000000,total=3*precision;
  const base=Math.floor(total/authors.length),remainder=total%authors.length;
  return authors.map((uid,index)=>({uid,reportId:reporters[uid],points:(base+(index<remainder?1:0))/precision}));
}

function fcSettleOccurrenceThemePool_(id,now) {
  if(!/^[A-Fa-f0-9-]{36}$/.test(id))throw Error('FC_OCCURRENCE_POOL_INVALID');
  return evaluationRunTransaction_(function(tx){
    const pool=evaluationGet_('occurrenceThemePools',id,tx);
    if(!pool||pool.settledAt)return {writes:[],result:'settled'};
    const {theme,startedAt,reporters}=pool;
    if(!/^(F(?:0[1-9]|10)|ATRASOS|DOCUMENTACAO)$/.test(theme)||
      !(startedAt instanceof Date)||!reporters||Array.isArray(reporters))throw Error('FC_OCCURRENCE_POOL_INVALID');
    const deadline=fcOccurrencePoolDeadline_(startedAt);
    if(now<deadline)return {writes:[],result:'open'};
    const shares=fcOccurrencePoolShares_(reporters);
    const hash=sha256Hex_(JSON.stringify(shares)),cursor=pool.settlementCursor??0;
    if(!Number.isSafeInteger(cursor)||cursor<0||cursor>=shares.length||
      (pool.settlementRosterHash&&pool.settlementRosterHash!==hash))throw Error('FC_OCCURRENCE_POOL_ROSTER_CHANGED');
    const page=shares.slice(cursor,cursor+12),nextCursor=cursor+page.length;
    const reportWrites=[],scope='fc-occurrence-pool-'+id;
    const changes=page.map(({uid,reportId,points})=>{
      const report=evaluationGet_('occurrenceReports',reportId,tx,
        ['id','formId','anonymous','createdAt','scorePoolId','scoreTheme','pointsStatus','pointsClaimed']);
      const audit=evaluationGet_('occurrenceAudit',reportId,tx,['reportId','uid','formId','anonymous','createdAt']);
      const time=report?.createdAt?.getTime();
      if(!report||report.id!==reportId||report.anonymous!==false||report.pointsClaimed!==0||report.pointsStatus!=='POOL_PENDING'||
        report.scorePoolId!==id||report.scoreTheme!==theme||!/^F(?:0[1-9]|10)$/.test(report.formId)||
        !Number.isFinite(time)||time<startedAt.getTime()||time>=deadline||
        !audit||audit.reportId!==reportId||audit.uid!==uid||audit.anonymous!==false||audit.formId!==report.formId||
        audit.createdAt?.getTime()!==time||evaluationGet_('occurrenceScoreClaims',reportId,tx,['id']))
        throw Error('FC_OCCURRENCE_POOL_EVIDENCE_INVALID');
      reportWrites.push(evaluationWrite_('occurrenceReports',reportId,{pointsClaimed:points,pointsStatus:'VALIDATED'},report,[]));
      return {uid,category:'PERFORMANCE',modality:'OCCURRENCE',creditScopeId:scope,activityId:scope,areaId:'',
        version:1,points,sourceType:'FC_OCCURRENCE_VERIFIED',sourceId:reportId,
        sourceFingerprint:sha256Hex_(JSON.stringify([scope,uid,reportId,hash])),
        evidence:{sourceProjectId:FC_PERFORMANCE_PROJECT_,reportId,formId:report.formId,poolId:id,theme}};
    });
    const plan=evaluationApplyAwards_(changes,{transaction:tx,verifiedOccurrencePool:true});
    if(plan.status==='NEEDS_REVIEW')throw Error('FC_OCCURRENCE_POOL_REVIEW_REQUIRED');
    const done=nextCursor===shares.length;
    const patch={settlementRosterHash:hash,settlementCursor:nextCursor,...(done?{settleAt:null}:{})};
    const progress=evaluationWrite_('occurrenceThemePools',id,patch,pool,done?['settledAt']:[]);
    return {writes:plan.writes.concat(reportWrites,[progress]),result:done?'settled':'partial'};
  });
}

function fcRecoverOccurrenceThemePools_(){
  const now=Date.now(),state=fcPerformanceRuntime_(),key='occurrencePoolScanCursor';
  const cursor=state[key]||null;
  const order=[{fieldPath:'settleAt',direction:'ASCENDING'},{fieldPath:'__name__',direction:'ASCENDING'}];
  const rows=evaluationQuery_('occurrenceThemePools',[
    firestoreFilter_('settleAt','GREATER_THAN_OR_EQUAL',{timestampValue:state.effectiveFrom.toISOString()}),
    firestoreFilter_('settleAt','LESS_THAN_OR_EQUAL',{timestampValue:new Date(now).toISOString()})
  ],order,4,['settleAt'],null,cursor);
  if(!rows.length&&!cursor)return {processed:0,pending:0};
  const result={processed:0,pending:0};
  rows.forEach(row=>{
    try{
      const state=fcSettleOccurrenceThemePool_(row.id,now);
      result[state==='settled'?'processed':'pending']++;
    }catch(error){result.pending++;}
  });
  const last=rows.at(-1);
  const next=rows.length===4?{values:[{timestampValue:last.settleAt.toISOString()},
    {referenceValue:evaluationDocumentName_('occurrenceThemePools',last.id)}],before:false}:null;
  evaluationRunTransaction_(tx=>({writes:[evaluationWrite_('evaluationRuntime','state',{[key]:next},fcPerformanceRuntime_(tx),[])],result:true}));
  return result;
}

function recuperarPontuacoesOcorrenciasFcV1(){
  return fcRunOccurrenceScoring_(function(){
    evaluationOccurrenceAssertOperator_();
    return {code:'FC_OCCURRENCE_SCORE_RECOVERY',result:fcPerformancePendingPage_('occurrenceScoreClaims','PENDING_VALIDATION',
      'occurrenceScanCursor',function(row){evaluationDeliverOccurrence_(row.id);}),pools:fcRecoverOccurrenceThemePools_()};
  });
}
function executarDesempenhoFcV1(){
  if(fcRuntimeCode_()||sahmtV2Properties_().getProperty('FC_PERFORMANCE_ENABLED')!=='true')return {code:'FC_PERFORMANCE_DISABLED'};
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {code:'FC_PERFORMANCE_BUSY'};
  let occurrences,analysisReviews;
  try{occurrences=recuperarPontuacoesOcorrenciasFcV1();}
  catch(error){if(error.message!=='FC_PERFORMANCE_FOLDER_DISABLED')throw error;occurrences={code:error.message};}
  finally{lock.releaseLock();}
  try{
    analysisReviews=fcRunQmentumScoring_(function(){
      evaluationAssertOperator_();
      return validarRevisoesQmentumV1();
    });
  }catch(error){
    if(error.message!=='FC_PERFORMANCE_FOLDER_DISABLED')throw error;
    return {code:'FC_PERFORMANCE_CYCLE',occurrences:occurrences,qmentum:{code:error.message}};
  }
  if(!lock.tryLock(1000))return {code:'FC_PERFORMANCE_BUSY',occurrences:occurrences};
  let result;
  try{
    result=fcRunQmentumScoring_(function(){
      evaluationAssertOperator_();
      return {code:'FC_PERFORMANCE_CYCLE',analysisReviews:analysisReviews,occurrences:occurrences,
        qmentum:processarParticipacoesQmentumV1(),summary:evaluationPublishCategorySummary_('PERFORMANCE',{reuseEligibilityAudit:true})};
    });
  }finally{lock.releaseLock();}
  console.log(JSON.stringify(result));return result;
}
function executarCicloQmentumFcV1(){
  if(fcRuntimeCode_())return {code:'FC_INTEGRATION_DISABLED'};
  evaluationAssertOperator_();return executarCicloQmentumV1();
}

// Signed requests only wake the existing bounded cycle. Scores and actors
// always come from the committed source records, never from this envelope.
function fcDemandHttp_(event){
  const reply=code=>ospJson_({code:code});
  try{
    const raw=event&&event.postData&&event.postData.contents;
    if(typeof raw!=='string'||raw.length>512)return reply('FC_DENIED');
    const body=JSON.parse(raw);
    if(!body||Object.keys(body).sort().join()!=='at,caller,nonce,signature'||
       !['FC','FK'].includes(body.caller)||!Number.isSafeInteger(body.at)||Math.abs(Date.now()-body.at)>90000||
       typeof body.nonce!=='string'||!/^[a-f0-9-]{36}$/.test(body.nonce)||
       typeof body.signature!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.signature))return reply('FC_DENIED');
    const props=sahmtV2Properties_(),key=props.getProperty(body.caller==='FK'?'FC_DEMAND_FK':'SAHMT_OPERATIONAL_PUSH_HMAC_SECRET');
    if(!key||key.length!==(body.caller==='FK'?64:43))return reply('FC_DENIED');
    const message=['FC_PERFORMANCE_V1',body.caller,body.at,body.nonce].join('|');
    const signature=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(message,key,Utilities.Charset.UTF_8)).replace(/=+$/,'');
    let diff=0;
    for(let i=0;i<signature.length;i++)diff|=signature.charCodeAt(i)^body.signature.charCodeAt(i);
    if(diff)return reply('FC_DENIED');
    const lock=LockService.getUserLock(),arrival=Date.now();
    if(!lock.tryLock(12000))return reply('FC_BUSY');
    try{
      const cache=CacheService.getScriptCache(),nonce='fc-demand-'+body.nonce;
      if(cache.get(nonce))return reply('FC_DENIED');
      cache.put(nonce,'1',200);
      if(Number(cache.get('fc-demand-finished'))>arrival)return reply('FC_CONFIRMED');
      const started=Date.now(),result=executarDesempenhoFcV1();
      if(result.code!=='FC_PERFORMANCE_CYCLE'||!['CONFIRMED','DUPLICATE'].includes(result.summary?.status)||
        result.analysisReviews?.code==='QMENTUM_BUSY')return reply('FC_PENDING');
      const pages=[result.occurrences?.result,result.occurrences?.pools,result.qmentum?.participation,result.qmentum?.reviews];
      if(pages.some(p=>p&&p.pending>0))return reply('FC_PENDING');
      cache.put('fc-demand-finished',String(started),60);
      return reply('FC_CONFIRMED');
    }finally{lock.releaseLock();}
  }catch(_){return reply('FC_PENDING');}
}
