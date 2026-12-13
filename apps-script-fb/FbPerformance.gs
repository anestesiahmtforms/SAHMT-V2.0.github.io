const FB_PERFORMANCE=Object.freeze({project:'sahmt-gestao-5ae66',executor:'anestesiahmtforms2@gmail.com',folder:'1SiIvED7gjlsA0tA5SqGAUE3U3jCHRuSj'});
function fbPerformanceIdentity_(){if(Session.getEffectiveUser().getEmail().toLowerCase()!==FB_PERFORMANCE.executor)throw Error('FB_EXECUTOR_MISMATCH');}
function fbPerformanceDecode_(v){if(v.nullValue!==undefined)return null;if(v.stringValue!==undefined)return v.stringValue;if(v.booleanValue!==undefined)return v.booleanValue;if(v.integerValue!==undefined)return Number(v.integerValue);if(v.doubleValue!==undefined)return v.doubleValue;if(v.timestampValue!==undefined)return Date.parse(v.timestampValue);if(v.arrayValue)return (v.arrayValue.values||[]).map(fbPerformanceDecode_);if(v.mapValue)return fbPerformanceFields_(v.mapValue.fields||{});throw Error('FB_VALUE_INVALID');}
function fbPerformanceFields_(fields){return Object.fromEntries(Object.keys(fields).map(k=>[k,fbPerformanceDecode_(fields[k])]));}
function fbPerformanceEncode_(v){if(v===null)return {nullValue:null};if(typeof v==='string')return {stringValue:v};if(typeof v==='boolean')return {booleanValue:v};if(typeof v==='number'&&isFinite(v))return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(Array.isArray(v))return {arrayValue:{values:v.map(fbPerformanceEncode_)}};if(v&&typeof v==='object')return {mapValue:{fields:fbPerformanceEncodeFields_(v)}};throw Error('FB_VALUE_INVALID');}
function fbPerformanceEncodeFields_(o){return Object.fromEntries(Object.keys(o).map(k=>[k,fbPerformanceEncode_(o[k])]));}
function fbPerformanceHttp_(suffix,body){
 fbPerformanceIdentity_();
 if(!['/runtimePolicy/folders','/htmlTrainingSettings/folders'].includes(suffix)&&!/^\/(?:fbPerformanceRuntime\/current|fbPerformanceReference\/team|fbPerformanceControl\/centralCutover)$/.test(suffix)&&![':runQuery',':commit'].includes(suffix))throw Error('FB_HTTP_SCOPE_DENIED');
 const response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+FB_PERFORMANCE.project+'/databases/(default)/documents'+suffix,{method:body===undefined?'get':'post',contentType:'application/json',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true,...(body===undefined?{}:{payload:JSON.stringify(body)})});
 const status=response.getResponseCode();if(status===404&&body===undefined)return null;
 if(status!==200)throw Error('FB_FIRESTORE_HTTP_'+status);
 return JSON.parse(response.getContentText());
}
function fbPerformanceRequireFolders_(){
 const control=fbPerformanceHttp_('/runtimePolicy/folders');
 if(control){
  const policy=fbPerformanceFields_(control.fields||{});
  if(policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||
     !Array.isArray(policy.disabled)||policy.disabled.some(id=>typeof id!=='string'||!id))throw Error('FB_FOLDER_POLICY_INVALID');
  if(policy.disabled.some(id=>['desempenho','desempenho/fb','gestao'].includes(id)||id.indexOf('gestao/')===0))throw Error('FB_FOLDER_DISABLED');
 }
 const training=fbPerformanceHttp_('/htmlTrainingSettings/folders');
 if(!training)return;
 const access=fbPerformanceFields_(training.fields||{});
 if(!Number.isSafeInteger(access.version)||access.version<0||!Array.isArray(access.disabled))throw Error('FB_FOLDER_POLICY_INVALID');
 if(access.disabled.length)throw Error('FB_FOLDER_DISABLED');
}
function fbPerformanceRead_(collection,maximum,readTime,references){
 fbPerformanceRequireFolders_();
 const projection={htmlTrainings:['__name__'],htmlTrainingStates:['uid','trainingId','version','attempts','suggestionDecision'],users:['uid','active','access'],evaluationAwards:['uid','category','modality','points','originalPoints','awardVersion','lastLedgerId','creditScopeId','activityId','areaId','version','updatedAt','sourceType','sourceId','evidence','approvedByUid'],evaluationLedger:['awardId','uid','category','modality','creditScopeId','activityId','version','points','originalPoints','correctedPoints','pointsBefore','awardVersion','correctsId','createdAt','sourceType','sourceId','evidence','approvedByUid'],evaluationFormConfigs:['creditScopeId','version'],scores:['uid','sourceType','ruleId','originProjectId','points','createdAt'],evaluationParticipations:['uid','activityId','creditScopeId','version','status','responseId','submittedAt']};
 if(!Object.prototype.hasOwnProperty.call(projection,collection))throw Error('FB_COLLECTION_DENIED');
 const query={from:[{collectionId:collection}],select:{fields:projection[collection].map(fieldPath=>({fieldPath:fieldPath}))},limit:maximum+1};
 const read=where=>fbPerformanceHttp_(':runQuery',{...(readTime?{readTime:readTime}:{}),structuredQuery:{...query,...(where?{where:where}:{})}})
  .filter(row=>row.document).map(row=>Object.assign({id:row.document.name.split('/').pop()},fbPerformanceFields_(row.document.fields||{})));
 const rows=[];
 if(references===undefined)rows.push(...read());
 else{
  if(!['htmlTrainings','evaluationFormConfigs','scores'].includes(collection)||!Array.isArray(references))throw Error('FB_REFERENCE_SCOPE_DENIED');
  const ids=Array.from(new Set(references.filter(id=>typeof id==='string'&&id&&!id.includes('/')&&id!=='.'&&id!=='..')));
  // Keep the old bounded scan for large catalogs rather than multiplying HTTP calls.
  if(ids.length>60)rows.push(...read());
  else for(let i=0;i<ids.length;i+=10){
   if(i)fbPerformanceRequireFolders_();
   const values=ids.slice(i,i+10).map(id=>({referenceValue:'projects/'+FB_PERFORMANCE.project+'/databases/(default)/documents/'+collection+'/'+id}));
   rows.push(...read({fieldFilter:{field:{fieldPath:'__name__'},op:'IN',value:{arrayValue:{values:values}}}}));
  }
 }
 if(rows.length>maximum)throw Error('FB_BOUNDED_READ_EXCEEDED');return rows;
}
function fbPerformanceWrite_(collection,id,value){
 if(!['fbPerformanceRuntime','fbPerformanceReference','fbPerformanceAwards','fbPerformanceLedger','fbPerformanceSummaries'].includes(collection)||!/^[A-Za-z0-9_.@+:%-]{1,512}$/.test(id))throw Error('FB_WRITE_SCOPE_DENIED');
 return {update:{name:'projects/'+FB_PERFORMANCE.project+'/databases/(default)/documents/'+collection+'/'+id,fields:fbPerformanceEncodeFields_(value)}};
}
function prepararDesempenhoFbV1(){
 fbPerformanceIdentity_();const old=fbPerformanceHttp_('/fbPerformanceRuntime/current');
 const report={code:'FB_PERFORMANCE_PREPARED',projectId:FB_PERFORMANCE.project,enabled:old?fbPerformanceFields_(old.fields).enabled===true:false,automaticExternalSync:false,historyImported:0};console.log(JSON.stringify(report));return report;
}
function ativarDesempenhoFbV1(){
 fbPerformanceIdentity_();const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('FB_BUSY');
 try{
  const old=fbPerformanceHttp_('/fbPerformanceRuntime/current');
  if(old){const r=fbPerformanceFields_(old.fields);if(r.schemaVersion!==1||r.projectId!==FB_PERFORMANCE.project||r.mode!=='FB_ONLY'||r.enabled!==true||!isFinite(Date.parse(r.effectiveFrom)))throw Error('FB_RUNTIME_CONFLICT');return {code:'FB_ALREADY_ACTIVE',effectiveFrom:r.effectiveFrom};}
  const cutoverDocument=fbPerformanceHttp_('/fbPerformanceControl/centralCutover'),cutover=cutoverDocument&&fbPerformanceFields_(cutoverDocument.fields||{});
  if(!cutover||cutover.schemaVersion!==1||cutover.status!=='ACTIVE'||cutover.mode!=='FB_ONLY'||!isFinite(Date.parse(cutover.activateNotBefore)))throw Error('FB_CENTRAL_CUTOVER_REQUIRED');
  const runtime={schemaVersion:1,projectId:FB_PERFORMANCE.project,mode:'FB_ONLY',enabled:true,effectiveFrom:new Date(Math.max(Date.now()+1000,Date.parse(cutover.activateNotBefore))).toISOString(),historyImported:0,automaticExternalSync:false};
  const write=fbPerformanceWrite_('fbPerformanceRuntime','current',runtime);write.currentDocument={exists:false};fbPerformanceHttp_(':commit',{writes:[write]});
  const report={code:'FB_PERFORMANCE_ACTIVE',effectiveFrom:runtime.effectiveFrom,triggers:0,historyImported:0,automaticExternalSync:false};console.log(JSON.stringify(report));return report;
 }finally{lock.releaseLock();}
}
function instalarDesempenhoFbV1(){
 fbPerformanceIdentity_();
 const script=DriveApp.getFileById(ScriptApp.getScriptId()),folder=DriveApp.getFolderById(FB_PERFORMANCE.folder);
 if(script.getOwner().getEmail().toLowerCase()!==FB_PERFORMANCE.executor||folder.getOwner().getEmail().toLowerCase()!==FB_PERFORMANCE.executor)throw Error('FB_DRIVE_OWNER_MISMATCH');
 script.moveTo(folder);
 const parents=script.getParents();let found=false;while(parents.hasNext())if(parents.next().getId()===FB_PERFORMANCE.folder)found=true;
 if(!found)throw Error('FB_SCRIPT_FOLDER_MISMATCH');
 const result=ativarDesempenhoFbV1();
 const report=Object.assign({},result,{code:'FB_PERFORMANCE_INSTALLED',scriptId:ScriptApp.getScriptId(),folderId:FB_PERFORMANCE.folder,historyImported:0});
 console.log(JSON.stringify(report));return report;
}
function executarDesempenhoFbV1(){
 fbPerformanceIdentity_();const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{return fbPerformanceCalculate_();}
 finally{lock.releaseLock();}
}
function fbPerformanceCalculate_(cache){
  fbPerformanceIdentity_();
  fbPerformanceRequireFolders_();
  const raw=fbPerformanceHttp_('/fbPerformanceRuntime/current'),runtime=raw&&fbPerformanceFields_(raw.fields||{});
  const effectiveFrom=Date.parse(runtime&&runtime.effectiveFrom);
  if(!runtime||runtime.enabled!==true||runtime.projectId!==FB_PERFORMANCE.project||runtime.mode!=='FB_ONLY'||!isFinite(effectiveFrom)||Date.now()<effectiveFrom)throw Error('FB_NOT_ACTIVE');
  // Pin every input collection to the same committed Firestore snapshot.
  const readTime=new Date(Date.now()-(cache?0:1000)).toISOString(),read=(collection,maximum,refs)=>fbPerformanceRead_(collection,maximum,readTime,refs);
  const awards=read('evaluationAwards',10000),ledger=read('evaluationLedger',20000),htmlStates=read('htmlTrainingStates',10000);
  // Corrected awards depend on the evidence in the first ledger entry.
  const originals=awards.concat(ledger.filter(row=>row.awardVersion===1));
  const formIds=originals.filter(row=>row.sourceType==='GOOGLE_FORM').map(row=>row.activityId);
  const scoreIds=originals.filter(row=>row.sourceType==='VALIDATED_FB_SCORE').map(row=>row.sourceId);
  const participations=read('evaluationParticipations',10000);
  if(originals.some(row=>row.sourceType==='SUGGESTION_REVIEW'))
   participations.forEach(row=>formIds.push(row.activityId));
  const projection=FbPerformanceDomain.projectFbPerformance({
   awards:awards,ledger:ledger,profiles:read('users',400),participations:participations,
   configs:read('evaluationFormConfigs',500,formIds),scores:read('scores',10000,scoreIds),
   htmlStates:htmlStates,htmlTrainings:read('htmlTrainings',500,htmlStates.map(row=>row.trainingId)),effectiveFrom:effectiveFrom
  });
  const previous=fbPerformanceHttp_('/fbPerformanceReference/team'),revision=(previous&&fbPerformanceFields_(previous.fields).revision||0)+1,now=Date.now();
  const properties=cache&&PropertiesService.getScriptProperties();
  const fingerprint=properties&&fbPerformanceDigest_([runtime.effectiveFrom,projection.totals,projection.awards,projection.ledger]);
  if(properties&&previous){
   const ref=fbPerformanceFields_(previous.fields);
   if(ref.status==='CONFIRMED'&&ref.eligibleCount===projection.eligibleCount&&ref.maxPerformance===projection.maxPerformance&&
      properties.getProperty('FB_CONFIRMED_OUTPUT')===ref.revision+'|'+fingerprint){
    cache.put('fb-demand-complete',String(Date.parse(readTime)),60);
    return {code:'FB_PERFORMANCE_UNCHANGED',revision:ref.revision};
   }
  }
  const writes=[];
  projection.awards.forEach(row=>writes.push(fbPerformanceWrite_('fbPerformanceAwards',row.id,Object.assign({},row,{revision:revision}))));
  projection.ledger.forEach(row=>writes.push(fbPerformanceWrite_('fbPerformanceLedger',row.id,Object.assign({},row,{revision:revision}))));
  Object.keys(projection.totals).forEach(uid=>writes.push(fbPerformanceWrite_('fbPerformanceSummaries',uid,{uid:uid,total:projection.totals[uid],revision:revision,updatedAt:now})));
  // Rows use stable IDs, so hide the reference before any row is overwritten.
  fbPerformanceHttp_(':commit',{writes:[fbPerformanceWrite_('fbPerformanceReference','team',{status:'PENDING',revision:revision,startedAt:now})]});
  for(let offset=0;offset<writes.length;offset+=300){const state=fbPerformanceFields_(fbPerformanceHttp_('/fbPerformanceRuntime/current').fields);if(state.enabled!==true)throw Error('FB_ACTIVATION_CHANGED');fbPerformanceHttp_(':commit',{writes:writes.slice(offset,offset+300)});}
  const finalRuntime=fbPerformanceFields_(fbPerformanceHttp_('/fbPerformanceRuntime/current').fields);
  if(finalRuntime.enabled!==true||finalRuntime.mode!==runtime.mode||finalRuntime.projectId!==runtime.projectId||finalRuntime.effectiveFrom!==runtime.effectiveFrom)throw Error('FB_ACTIVATION_CHANGED');
  fbPerformanceRequireFolders_();
  fbPerformanceHttp_(':commit',{writes:[fbPerformanceWrite_('fbPerformanceReference','team',{status:'CONFIRMED',revision:revision,maxPerformance:projection.maxPerformance,eligibleCount:projection.eligibleCount,confirmedAt:now})]});
  if(properties){
   properties.setProperty('FB_CONFIRMED_OUTPUT',revision+'|'+fingerprint);
   cache.put('fb-demand-complete',String(Date.parse(readTime)),60);
  }
  const report={code:'FB_PERFORMANCE_CYCLE',projectId:FB_PERFORMANCE.project,revision:revision,awards:projection.awards.length,summaries:Object.keys(projection.totals).length,externalOrHistoricalExcluded:projection.excluded};console.log(JSON.stringify(report));return report;
}

// The caller can request a refresh only. No participant, source or score is accepted.
function doPost(event) {
 const reply=code=>ContentService.createTextOutput(JSON.stringify({code:code})).setMimeType(ContentService.MimeType.JSON);
 try {
  const raw=event&&event.postData&&event.postData.contents;
  if(typeof raw!=='string'||raw.length>512)return reply('DENIED');
  const body=JSON.parse(raw);
  if(!body||Object.keys(body).sort().join()!=='at,caller,nonce,signature'||!['FB','FK'].includes(body.caller)||
     !Number.isSafeInteger(body.at)||Math.abs(Date.now()-body.at)>60000||
     !/^[a-f0-9-]{36}$/.test(body.nonce)||!/^[A-Za-z0-9_-]{43}$/.test(body.signature))return reply('DENIED');
  const key=PropertiesService.getScriptProperties().getProperty('FB_DEMAND_'+body.caller);
  if(!key||key.length!==64)return reply('DENIED');
  const msg=['FB_PERFORMANCE_V1',body.caller,body.at,body.nonce].join('|');
  const signature=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(msg,key,Utilities.Charset.UTF_8)).replace(/=+$/,'');
  let diff=0;
  for(let i=0;i<signature.length;i++)diff|=signature.charCodeAt(i)^body.signature.charCodeAt(i);
  if(diff)return reply('DENIED');
  const arrival=Date.now(),lock=LockService.getScriptLock();
  if(!lock.tryLock(12000))return reply('BUSY');
  try{
   const cache=CacheService.getScriptCache(),nonce='fb-demand-'+body.nonce;
   if(cache.get(nonce))return reply('DENIED');
   cache.put(nonce,'1',150);
   const last=Number(cache.get('fb-demand-complete'));
   // Share an overlapping request only if its input snapshot covers this request.
   if(!Number.isFinite(last)||last<=arrival)fbPerformanceCalculate_(cache);
   return reply('FB_CONFIRMED');
  }finally{lock.releaseLock();}
 }catch(_){return reply('FB_PENDING');}
}
function fbPerformanceDigest_(value){
 return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(value),Utilities.Charset.UTF_8));
}
