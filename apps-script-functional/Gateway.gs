/** Standalone FK writer and FA-authorized functional snapshot gateway. */
var FK_ALLOWED_SOURCES_ = ['performance','professionalRegistration','epidemiological','fe','climateSurvey',
  'stressFatigue','biosafetyManual','vaccination','dosimetry'];

var fkConfig_;

function fkSetting_(name) {
  if (!fkConfig_) {
    try { fkConfig_ = JSON.parse(PropertiesService.getScriptProperties().getProperty('FK_DEPLOYMENT_CONFIG')); }
    catch (_) { throw new Error('FK_CONFIG_UNAVAILABLE'); }
  }
  var value = fkConfig_ && Object.hasOwn(fkConfig_, name) ? fkConfig_[name] : null;
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value) throw new Error('FK_CONFIG_UNAVAILABLE');
  return value;
}

function fkIsSharedMailbox_(email) {
  var prefix = fkSetting_('sharedMailboxPrefix'), domain = fkSetting_('sharedMailboxDomain');
  return email === prefix + domain || ['2','3','4','5','6'].some(function(n) { return email === prefix + n + domain; });
}

function doPost(event) {
  try {
    var envelope = JSON.parse((event && event.postData && event.postData.contents) || '{}');
    var payload = verifyEnvelope_(envelope);
    if (payload.action === 'PUBLISH_FK_SLOT' && Object.keys(payload).length===2)
      return json_(fkScheduledPublication_(payload.slot));
    if (payload.action === 'READ_ACTIVITY_RANKING') return json_(readActivityRanking_(payload));
    if (payload.action === 'CHECK_TEAM_PERFORMANCE' && Object.keys(payload).length === 2) {
      authorizeFaUser_(payload.faIdToken,true);
      return json_(syncChangedScores_());
    }
    if (payload.action === 'REFRESH_TEAM_PERFORMANCE' && Object.keys(payload).length === 2) return json_(refreshTeamPerformance_(payload.faIdToken));
    if (payload.action === 'SYNC_OVERVIEW') return json_(syncOwnOverview_(payload.faIdToken));
    if (payload.action === 'READ_TEAM_OVERVIEW') return json_(readTeamOverview_(payload.faIdToken, payload.subjectUid));
    if (payload.action === 'FUNCTIONAL_FOLDER_POLICY') return json_(functionalFolderPolicy_(payload.faIdToken,payload.operation,payload.input));
    if (payload.action === 'FUNCTIONAL_DOSIMETRY_IMPORT' && Object.keys(payload).length === 3) return json_(functionalDosimetryImport_(payload.faIdToken, payload.input));
    if (payload.action === 'FUNCTIONAL_DOSIMETRY' && Object.keys(payload).length === 3) return json_(functionalDosimetry_(payload.faIdToken, payload.input));
    if (payload.action === 'FUNCTIONAL_EVALUATION' && Object.keys(payload).length === 3) return json_(functionalEvaluation_(payload.faIdToken, payload.input));
    if (payload.action === 'FUNCTIONAL_SURVEY_SUBMIT') return json_(submitFunctionalSurvey_(payload));
    throw new Error('FK_ACTION_INVALID');
  } catch (error) {
    return json_({ code: /^FK_[A-Z0-9_]+$/.test(String(error && error.message)) ? String(error.message) : 'FK_REQUEST_UNAVAILABLE' });
  }
}

var FK_FUNCTIONAL_FOLDERS_=['funcional','funcional/desempenho','funcional/cadastro-profissional','funcional/cadastro-epidemiologico',
  'funcional/pesquisas-institucionais','funcional/pesquisas-institucionais/clima','funcional/pesquisas-institucionais/estresse-fadiga',
  'funcional/biosseguranca','funcional/biosseguranca/manual','funcional/biosseguranca/vacinacao','funcional/biosseguranca/dosimetria'];

function functionalFolderPolicy_(idToken,operation,input) {
  if(!['INSPECT','PUBLISH'].includes(operation)||!input||Array.isArray(input)||typeof input!=='object')throw new Error('FK_FOLDER_POLICY_INPUT');
  var access=authorizeFaUser_(idToken);
  if(access.administrator!==true)throw new Error('FK_FOLDER_POLICY_FORBIDDEN');
  var path='https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/runtimePolicy/folders';
  var token=getFkSnapshotAccessToken_();
  function read(){
    var response=UrlFetchApp.fetch(path,{method:'get',headers:{Authorization:'Bearer '+token},muteHttpExceptions:true});
    if(response.getResponseCode()===404)return null;
    if(response.getResponseCode()!==200)throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
    var document=JSON.parse(response.getContentText());
    if(typeof document.updateTime!=='string')throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
    return {value:decodeFirestoreFields_(document.fields||{}),updateTime:document.updateTime};
  }
  function valid(policy){
    if(!policy||policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||!Array.isArray(policy.disabled)||
      new Set(policy.disabled).size!==policy.disabled.length||policy.disabled.some(function(id){return typeof id!=='string'||FK_FUNCTIONAL_FOLDERS_.indexOf(id)<0;}))
      throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
    return policy;
  }
  var record=read(),current=record?valid(record.value):{schemaVersion:1,revision:0,disabled:['funcional']};
  if(operation==='INSPECT'){
    if(Object.keys(input).length)throw new Error('FK_FOLDER_POLICY_INPUT');
    return {code:'FK_FOLDER_POLICY_READY',revision:current.revision,disabled:current.disabled,initialized:!!record,pending:false};
  }
  var initialize=input.initialize===true&&input.revision===0&&Object.keys(input).length===2;
  var change=Object.keys(input).length===3&&typeof input.id==='string'&&FK_FUNCTIONAL_FOLDERS_.indexOf(input.id)>=0&&typeof input.enabled==='boolean'&&Number.isSafeInteger(input.revision);
  if(!initialize&&!change)throw new Error('FK_FOLDER_POLICY_INPUT');
  if(initialize){if(record)throw new Error('FK_FOLDER_POLICY_CONFLICT');}
  else if(!record||input.revision!==current.revision||current.revision>=Number.MAX_SAFE_INTEGER)throw new Error('FK_FOLDER_POLICY_CONFLICT');
  var disabled=new Set(initialize?['funcional']:current.disabled);
  if(change){
    if(input.enabled)enableFunctionalFolderBranch_(disabled,input.id);else disabled.add(input.id);
  }
  var next={schemaVersion:1,revision:initialize?1:current.revision+1,disabled:Array.from(disabled).sort()};
  if(!initialize&&JSON.stringify(next.disabled)===JSON.stringify(current.disabled))return {code:'FK_FOLDER_POLICY_UPDATED',revision:current.revision,initialized:true,pending:false};
  var url=path+(record?'?currentDocument.updateTime='+encodeURIComponent(record.updateTime):'?currentDocument.exists=false');
  var write=UrlFetchApp.fetch(url,{method:'patch',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify({fields:toFirestoreFields_(next)}),muteHttpExceptions:true});
  if([409,412].indexOf(write.getResponseCode())>=0)throw new Error('FK_FOLDER_POLICY_CONFLICT');
  if(write.getResponseCode()!==200)throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
  var saved=read();if(!saved||saved.value.revision!==next.revision||JSON.stringify(saved.value.disabled)!==JSON.stringify(next.disabled))throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
  return {code:'FK_FOLDER_POLICY_UPDATED',revision:next.revision,initialized:true,pending:false};
}

function enableFunctionalFolderBranch_(disabled,id) {
  var parts=id.split('/'),ancestors=[];
  for(var length=1;length<parts.length;length++)ancestors.push(parts.slice(0,length).join('/'));
  disabled.delete(id);var openingPath=false;
  ancestors.forEach(function(ancestor){
    if(disabled.delete(ancestor))openingPath=true;
    if(!openingPath)return;
    var branch=ancestor+'/'+id.slice(ancestor.length+1).split('/')[0];
    FK_FUNCTIONAL_FOLDERS_.forEach(function(sibling){
      if(sibling!==branch&&sibling.indexOf(ancestor+'/')===0&&!sibling.slice(ancestor.length+1).includes('/'))disabled.add(sibling);
    });
  });
}

function authorizeFaUser_(idToken, activityRanking) {
  if (typeof idToken !== 'string' || idToken.length < 100 || idToken.length > 10000) throw new Error('FK_AUTH_DENIED');
  var faApiKey = PropertiesService.getScriptProperties().getProperty('FA_API_KEY');
  if (!faApiKey || !faApiKey.trim()) throw new Error('FK_CONFIG_UNAVAILABLE');
  var identityResponse = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(faApiKey.trim()), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true
  });
  if (identityResponse.getResponseCode() !== 200) throw new Error('FK_AUTH_DENIED');
  var identity = JSON.parse(identityResponse.getContentText()).users;
  if (!Array.isArray(identity) || identity.length !== 1) throw new Error('FK_AUTH_DENIED');
  var authUser = identity[0], uid = authUser.localId, email = normalizeEmail_(authUser.email);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid || '') || !email || authUser.emailVerified !== true || authUser.disabled === true)
    throw new Error('FK_AUTH_DENIED');

  var accessDocuments = activityRanking ? readFaDocuments_(idToken, [
    'users/' + uid, 'userCategories/' + sha256Hex_(JSON.stringify(email))
  ]) : null;
  var profile = accessDocuments ? accessDocuments[0] : readFaDocument_(idToken, 'users/' + uid);
  if (!profile || profile.uid !== uid || normalizeEmail_(profile.email) !== email || profile.active !== true || profile.access !== true)
    throw new Error('FK_AUTH_DENIED');
  var administrator = email === fkSetting_('adminEmail') &&
    (profile.role === 'administrador_app' || (profile.permissions || {}).admin === true);
  if(activityRanking){
    var assignment=accessDocuments[1];
    var affiliation=fkInstitutionalGroup_(assignment,uid,email);
    if (activityRanking === 'evaluation') {
      if (fkIsSharedMailbox_(email)) throw Error('FK_AUTH_DENIED');
      return {uid:uid, email:email, affiliation:affiliation, administrator:administrator};
    }
    if(!affiliation&&!administrator)throw Error('FK_AUTH_DENIED');
    return {uid:uid,email:email,affiliation:affiliation,administrator:administrator};
  }

  var permissions, group;
  if (email === fkSetting_('adminEmail')) {
    group = 'ADMINISTRADOR';
    permissions = FK_ALLOWED_SOURCES_;
  } else if (email === fkSetting_('managerEmail') && profile.role === 'gestor') {
    group = 'GESTOR';
    var managerPermissions = profile.permissions || {};
    var allowed = [];
    if (managerPermissions.managementIndicatorsRead === true || managerPermissions.managementRead === true) allowed.push('performance');
    if (managerPermissions.peopleManage === true || managerPermissions.usersManage === true) {
      allowed.push('professionalRegistration', 'epidemiological', 'biosafetyManual');
    }
    permissions = allowed;
  } else {
    var categoryId = sha256Hex_(JSON.stringify(email));
    var assignment = readFaDocument_(idToken, 'userCategories/' + categoryId);
    if (!isEffectiveAssignment_(assignment, uid, email)) throw new Error('FK_AUTH_DENIED');
    group = 'EQUIPE';
    permissions = [];
  }
  return {code:'FK_AUTH_READY', uid:uid, email:email, group:group, permissions:permissions,
    administrator:administrator};
}

function isEffectiveAssignment_(assignment, uid, email) {
  return fkInstitutionalGroup_(assignment, uid, email) === 'team';
}

function fkParticipationKey_(uid){
  if(typeof uid!=='string'||!uid)return false;
  let a=2166136261,b=5381;
  for(const ch of uid){
    a=Math.imul(a^ch.charCodeAt(0),16777619);
    b=Math.imul(b,33)^ch.charCodeAt(0);
  }
  return 'p'+(a>>>0).toString(16)+'_'+(b>>>0).toString(16);
}

function fkVoluntaryKey_(key){
  return ['p66d5a155_3fdaf7cf','p40abc76a_ce0e9d22','pdb105841_27176261'].includes(key);
}

function fkPrivateActivityScore_(uid){
  var key=fkParticipationKey_(uid);
  return key==='p3623178b_5cfc44f1'||fkVoluntaryKey_(key);
}

function fkCanReadActivity_(uid,viewerUid,inspect){
  return uid===viewerUid||!fkPrivateActivityScore_(uid)||inspect===true&&fkVoluntaryKey_(fkParticipationKey_(uid));
}

function fkVisibleRanking_(ranking,viewerUid,inspect){
  // Filter only the response. The shared cache must not depend on the last viewer.
  var visible=function(row){return fkCanReadActivity_(row.uid,viewerUid,inspect);};
  return {...ranking,rows:ranking.rows.filter(visible),totals:ranking.totals.filter(visible)};
}

function fkParticipation_(uid,policy){
  const key=fkParticipationKey_(uid);
  var rule=policy?.[key]??{disabled:false,version:0,since:0};
  if(!fkVoluntaryKey_(key))return rule;
  var active=rule.privateScore===true&&rule.disabled===false&&Number.isSafeInteger(rule.since)&&rule.since>0;
  return {...rule,optional:true,disabled:!active,unscored:!active,evaluationInactive:true};
}

function fkScoredPolicy_(token){
  var response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/runtimePolicy/scoredParticipation',{
    headers:{Authorization:'Bearer '+token},muteHttpExceptions:true});
  if(response.getResponseCode()===404)return {};
  if(response.getResponseCode()!==200)throw Error('FK_ACTIVITY_UNAVAILABLE');
  return decodeFirestoreFields_(JSON.parse(response.getContentText()).fields).members||{};
}

function readActivityRanking_(input) {
  if(!['team','resident','substitute'].includes(input.group)||
     (input.subjectUid!==undefined&&!/^[A-Za-z0-9_-]{1,128}$/.test(input.subjectUid||'')))
    throw Error('FK_ACTIVITY_INPUT_INVALID');
  var access=authorizeFaUser_(input.faIdToken,true);
  var canInspectAllActivityScores=access.administrator===true;
  if(!canInspectAllActivityScores&&access.affiliation!=='team'&&access.affiliation!==input.group)throw Error('FK_AUTH_DENIED');
  if(input.subjectUid!==undefined&&input.subjectUid!==access.uid&&
     (!canInspectAllActivityScores||!fkCanReadActivity_(input.subjectUid,access.uid,canInspectAllActivityScores)))throw Error('FK_AUTH_DENIED');
  // Only an authorized group request can initiate a check. Individual statements use the published batch.
  var checkFailed=false;
  if(!input.subjectUid){
    try{syncChangedScores_();}catch(_){checkFailed=true;}
  }
  // Both direct reads and queries use the read-only FK identity for this request.
  var token=getFkSnapshotAccessToken_(fkSetting_('reader'));
  var root='https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents';
  var options={headers:{Authorization:'Bearer '+token},muteHttpExceptions:true};
  function documentRequest(path){return Object.assign({url:root+'/'+path},options);}
  function documentResult(response){
    if(response.getResponseCode()===404)return null;
    if(response.getResponseCode()!==200)throw Error('FK_ACTIVITY_UNAVAILABLE');
    return decodeFirestoreFields_(JSON.parse(response.getContentText()).fields||{});
  }
  var projection={
    functionalPerformance:['uid','email','total','institutionalGroup','updatedAt','obligationCredits'],
    functionalContributionScores:['source','title','activityAt','updatedAt','cents'],
    functionalContributionTotals:['uid','cents','updatedAt'],
    functionalScoringRules:['points','updatedAt','version','revisions']
  };
  function queryRequest(collection,where,limit,after,snapshot){
    var fields=projection[collection].map(function(fieldPath){return {fieldPath:fieldPath};});
    return Object.assign({url:root+':runQuery'},options,{method:'post',contentType:'application/json',
      payload:JSON.stringify({...(snapshot?.readTime?{readTime:snapshot.readTime}:{}),structuredQuery:{from:[{collectionId:collection}],select:{fields:fields},where:where,limit:limit,
        ...(after?{startAt:{values:[{referenceValue:root.split('/v1/')[1]+'/'+collection+'/'+after}],before:false}}:{})}})});
  }
  function queryResult(response,snapshot){
    if(response.getResponseCode()!==200)throw Error('FK_ACTIVITY_UNAVAILABLE');
    var rows=JSON.parse(response.getContentText());
    if(!Array.isArray(rows)||rows.some(function(row){return row.error;}))throw Error('FK_ACTIVITY_UNAVAILABLE');
    if(snapshot&&!snapshot.readTime) snapshot.readTime=rows[0]?.readTime;
    return rows.filter(function(row){return row.document;})
      .map(function(row){return Object.assign(decodeFirestoreFields_(row.document.fields||{}),
        {documentId:row.document.name.split('/').pop()});});
  }
  function query(collection,where,limit,after,snapshot){
    var request=queryRequest(collection,where,limit,after,snapshot);
    var url=request.url;
    delete request.url;
    return queryResult(UrlFetchApp.fetch(url,request),snapshot);
  }
  function equal(field,value){return {fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:{stringValue:value}}};}
  var runtimePath='functionalPerformanceRuntime/current',watermark;
  var scoredPolicy=fkScoredPolicy_(token);
  if(fkParticipation_(input.subjectUid,scoredPolicy).disabled)throw Error("FK_AUTH_DENIED");
  if(input.subjectUid){
    var metadata=UrlFetchApp.fetchAll([documentRequest(runtimePath),documentRequest('functionalPerformance/'+input.subjectUid)]);
    watermark=documentResult(metadata[0]);
    var person=documentResult(metadata[1]);
    if(!person||person.uid!==input.subjectUid||person.institutionalGroup!==input.group)throw Error('FK_AUTH_DENIED');
    if(person.updatedAt!==watermark?.updatedAt)throw Error('FK_ACTIVITY_UNAVAILABLE');
    // Read private data only after checking the subject, group and published revision.
    var historyFilter=equal('uid',input.subjectUid);
    var statements=UrlFetchApp.fetchAll([documentRequest('functionalActivityDetails/'+input.subjectUid),
      queryRequest('functionalContributionScores',historyFilter,400)]);
    var detail=documentResult(statements[0]);
    var sections=detail&&detail.updatedAt===person.updatedAt?detail.sections:[];
    if(detail&&detail.updatedAt===person.updatedAt&&detail.pageCount){
      if(!Number.isSafeInteger(detail.pageCount)||detail.pageCount>100)throw Error('FK_ACTIVITY_UNAVAILABLE');
      var pages=Array.from({length:detail.pageCount},function(_,index){
        return Object.assign({url:root+'/functionalActivityDetails/'+input.subjectUid+'/pages/'+index},options);
      });
      UrlFetchApp.fetchAll(pages).forEach(function(response){
        if(response.getResponseCode()!==200)throw Error('FK_ACTIVITY_UNAVAILABLE');
        var page=decodeFirestoreFields_(JSON.parse(response.getContentText()).fields||{});
        if(page.updatedAt!==detail.updatedAt)throw Error('FK_ACTIVITY_UNAVAILABLE');
        sections.push({source:page.source,entries:page.entries});
      });
    }
    var contributions=[],historyCursor,historySnapshot={};
    for(var i=0;i<25;i++){
      var historyPage=i===0?queryResult(statements[1],historySnapshot):
        query('functionalContributionScores',historyFilter,400,historyCursor,historySnapshot);
      contributions=contributions.concat(historyPage);
      if(historyPage.length<400)break;
      var nextHistory=historyPage[historyPage.length-1].documentId;
      if(historyCursor===nextHistory||!historySnapshot.readTime||i===24)throw Error('FK_ACTIVITY_UNAVAILABLE');
      historyCursor=nextHistory;
    }
    var byTopic={CONTRIBUTION:[],CLINICAL_EDUCATION:[],ADMINISTRATIVE_ADJUSTMENT:[]};
    var since=fkParticipation_(input.subjectUid,scoredPolicy).since;
    contributions.forEach(function(row){
      if(since&&!(fkScoreDate_(row.updatedAt)>since))return;
      var adjustment=row.source==='checklist-adjustment'||row.source==='administrative-adjustment';
      var activityAt=adjustment?fkScoreDate_(row.activityAt):null;
      var topic=adjustment?'ADMINISTRATIVE_ADJUSTMENT':/^clinical-ead-\d{4}$/.test(row.source)?'CLINICAL_EDUCATION':'CONTRIBUTION';
      byTopic[topic].push({label:row.title,when:activityAt||row.updatedAt,points:row.cents/100});
    });
    Object.keys(byTopic).forEach(function(topic){
      if(byTopic[topic].length)sections.push({source:topic,entries:byTopic[topic]});
    });
    return {code:'FK_ACTIVITY_DETAILS',group:input.group,uid:input.subjectUid,sections:sections};
  }
  // A published batch is immutable. Never cache access decisions or personal statements.
  var runtimeResponse=UrlFetchApp.fetch(root+'/'+runtimePath,options);
  watermark=documentResult(runtimeResponse);
  var batch=watermark?.updatedAt;
  var prefix='fk-ranking-v2:'+fkSetting_('fkProject')+':'+batch+':'+Object.keys(scoredPolicy).reduce(function(n,k){return n+scoredPolicy[k].version;},0)+':';
  function cached(key){
    if(!Number.isSafeInteger(batch))return null;
    try{
      var value=CacheService.getScriptCache().get(prefix+key);
      if(!value)return null;
      if(value.startsWith('gz:')){
        var blob=Utilities.newBlob(Utilities.base64Decode(value.slice(3)),'application/x-gzip');
        value=Utilities.ungzip(blob).getDataAsString();
      }
      return JSON.parse(value);
    }catch(_){return null;}
  }
  function remember(key,value,ttl){
    if(!Number.isSafeInteger(batch))return;
    try{
      var json=JSON.stringify(value);
      // Small UTF-8 values fit directly. Bound larger entries by their ASCII encoded size.
      if(json.length>=32000){
        json='gz:'+Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json)).getBytes());
        if(json.length>98000)return;
      }
      CacheService.getScriptCache().put(prefix+key,json,ttl||900);
    }catch(_){}
  }
  // Fetch each catalogue's first page alongside the group on a cache miss.
  function plan(name,maxPages){
    var previous=cached(name),now=Date.now();
    var incremental=previous&&previous.expiresAt>now&&Array.isArray(previous.rows)&&Number.isFinite(Date.parse(previous.at));
    var filter=incremental?{fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',
      value:{timestampValue:new Date(Date.parse(previous.at)-60000).toISOString()}}}:undefined;
    return {previous:previous,incremental:incremental,now:now,name:name,maxPages:maxPages,
      request:queryRequest(name,filter,incremental||maxPages===1?401:400)};
  }
  var rows=cached(input.group),rowKey=input.group+'Rows';
  if(!Array.isArray(rows)&&watermark?.[rowKey]){
    try{
      var packed=JSON.parse(watermark[rowKey]);
      if(Array.isArray(packed)&&packed.length<=400&&packed.every(function(row){
        return row.updatedAt===batch&&row.institutionalGroup===input.group;
      }))rows=packed;
    }catch(_){}
  }
  var rulePlan=plan('functionalScoringRules',8),totalPlan=plan('functionalContributionTotals',1);
  var requests=[rulePlan.request,totalPlan.request];
  if(!Array.isArray(rows))requests.push(queryRequest('functionalPerformance',equal('institutionalGroup',input.group),401));
  var results=UrlFetchApp.fetchAll(requests);
  if(!Array.isArray(rows)){
    rows=queryResult(results[2])
      .filter(function(row){return row.updatedAt===batch;})
      .map(function(row){
        return {uid:row.uid,total:row.total,institutionalGroup:row.institutionalGroup,
          updatedAt:row.updatedAt,obligationCredits:row.obligationCredits};
      });
    if(rows.length>400)throw Error('FK_ACTIVITY_UNAVAILABLE');
    remember(input.group,rows);
  }
  // Rules and totals are mutable, with no deletes. Check for edits on each request.
  // Overlap a minute for FI writers that timestamp just before committing.
  function catalogue(plan,first){
    var previous=plan.previous,name=plan.name,maxPages=plan.maxPages,now=plan.now,snapshot={},all=[],cursor;
    if(plan.incremental){
      var delta=queryResult(first,snapshot);
      if(delta.length<401&&snapshot.readTime){
        var merged=new Map(previous.rows.map(function(row){return [row.documentId,row];}));
        delta.forEach(function(row){merged.set(row.documentId,row);});
        if(merged.size>(maxPages===1?400:400*maxPages-1))throw Error('FK_ACTIVITY_UNAVAILABLE');
        all=Array.from(merged.values());
        // Advance the overlap window without extending the original full snapshot's lifetime.
        var remaining=Math.floor((previous.expiresAt-Date.now())/1000);
        if(remaining>0&&Date.parse(snapshot.readTime)>Date.parse(previous.at))
          remember(name,{rows:all,at:snapshot.readTime,expiresAt:previous.expiresAt},remaining);
        return all;
      }
      snapshot={};
    }
    for(var i=0;i<maxPages;i++){
      var limit=maxPages===1?401:400;
      var page=i===0&&!plan.incremental?queryResult(first,snapshot):query(name,undefined,limit,cursor,snapshot);
      all=all.concat(page);
      if(page.length<limit)break;
      var next=page[page.length-1].documentId;
      if(cursor===next||i===maxPages-1)throw Error('FK_ACTIVITY_UNAVAILABLE');
      cursor=next;
    }
    if(snapshot.readTime)remember(name,{rows:all,at:snapshot.readTime,expiresAt:now+900000});
    return all;
  }
  var rules=catalogue(rulePlan,results[0]);
  var totals=catalogue(totalPlan,results[1]);
  rows=rows.filter(function(member){return !fkParticipation_(member.uid,scoredPolicy).disabled;});
  var ranking={scoredPolicy:scoredPolicy,code:'FK_ACTIVITY_RANKING',group:input.group,centralScoringFrom:watermark?.centralScoringFrom??null,rankingMonitor:{
    cutoff:watermark?.updatedAt??null,publishedAt:watermark?.publishedAt??null,samples:watermark?.rankingSamples||{},
    ...fkRankingCheckState_(),...(checkFailed?{stage:'error'}:{})
  },canInspectAllActivityScores:canInspectAllActivityScores,rows:rows.map(function(row){
    return {uid:row.uid,total:row.total,institutionalGroup:row.institutionalGroup,updatedAt:row.updatedAt,obligationCredits:row.obligationCredits};
  }),rules:rules.filter(function(row){
    return /^(TRAINING|SURVEY)(-|$)/.test(row.documentId)||FK_FF_CENTRAL_RULE_IDS_.includes(row.documentId);
  }).map(function(row){
    var result={documentId:row.documentId,points:row.points,updatedAt:row.updatedAt,version:row.version};
    if(Array.isArray(row.revisions)){
      result.revisions=row.revisions.map(function(entry){
        return {points:entry.points,version:entry.version,updatedAt:entry.updatedAt,baseline:entry.baseline===true};
      });
    }
    return result;
  }),
  totals:totals.filter(function(row){return rows.some(function(member){return member.uid===row.uid;});})
    .map(function(row){return {uid:row.uid,cents:row.cents,updatedAt:row.updatedAt};})};
  // Keep the last confirmed list private and bound to the same published batch.
  // No extra reads, access decisions, names or personal statements in the view.
  if(Number.isSafeInteger(batch)&&!checkFailed){
    try{
      var version=JSON.parse(runtimeResponse.getContentText()).updateTime;
      // The private runtime shares rules and the already-read catalogue. FI
      // filters totals to this batch's authorized group before returning them.
      var view=JSON.stringify({at:rulePlan.now,rankingMonitor:ranking.rankingMonitor,rules:ranking.rules,
        totals:totals.map(function(row){return {uid:row.uid,cents:row.cents,updatedAt:row.updatedAt};})});
      var packedRows=JSON.stringify(ranking.rows);
      if(version&&Utilities.newBlob(JSON.stringify({...watermark,[rowKey]:packedRows,rankingView:view})).getBytes().length<900000){
        var write={update:{name:root.split('/v1/')[1]+'/'+runtimePath,fields:{
          [rowKey]:{stringValue:packedRows},rankingView:{stringValue:view}}},
          updateMask:{fieldPaths:[rowKey,'rankingView']},currentDocument:{updateTime:version}};
        UrlFetchApp.fetch(root+':commit',{method:'post',contentType:'application/json',
          headers:{Authorization:'Bearer '+getFkSnapshotAccessToken_()},payload:JSON.stringify({writes:[write]}),muteHttpExceptions:true});
      }
    }catch(_){/* A conflicting publication wins. The original response is still valid. */}
  }
  return fkVisibleRanking_(ranking,access.uid,canInspectAllActivityScores);
}

function fkInstitutionalGroup_(assignment, uid, email) {
  var categories = assignment && assignment.memberCategories;
  if (!assignment || assignment.schemaVersion !== 1 || assignment.identityStatus !== 'LINKED' ||
    assignment.uid !== uid || assignment.email !== email || !Array.isArray(categories) ||
    new Set(categories).size !== categories.length) return null;
  var groups = {EFETIVO:'team',RESIDENTE:'resident',RESIDENTE_1:'resident',RESIDENTE_2:'resident',RESIDENTE_3:'resident',SUBSTITUTO:'substitute'};
  var affiliations = categories.filter(function(category) { return Object.hasOwn(groups,category); });
  if (affiliations.length !== 1 || categories.some(function(category) {
    return category !== 'ADMINISTRADOR' && category !== 'GESTOR' && !Object.hasOwn(groups,category);
  })) return null;
  return groups[affiliations[0]];
}

function submitFunctionalSurvey_(payload) {
  var allowed = payload && ['climate','stress','epidemiological'].indexOf(payload.survey) !== -1;
  if (!allowed || payload.cycle !== '2026' || typeof payload.faIdToken !== 'string') throw new Error('FK_SURVEY_INPUT_INVALID');
  var access = authorizeFaUser_(payload.faIdToken);
  if (access.group !== 'EQUIPE' && access.group !== 'ADMINISTRADOR') throw new Error('FK_SURVEY_ACCESS_DENIED');
  var rule=fkParticipation_(access.uid,fkScoredPolicy_(getFkSnapshotAccessToken_(fkSetting_('reader'))));
  if(rule.disabled&&!rule.unscored)throw Error('FK_SURVEY_ACCESS_DENIED');
  var surveyFolder={climate:'funcional/pesquisas-institucionais/clima',stress:'funcional/pesquisas-institucionais/estresse-fadiga',epidemiological:'funcional/cadastro-epidemiologico'}[payload.survey];
  assertFunctionalFolderEnabled_(access,surveyFolder);
  var response = validateFunctionalSurveyResponse_(payload.survey, payload.response);
  var uid = access.uid, survey = payload.survey, cycle = payload.cycle;
  var participationId = uid + '_' + survey + '_' + cycle;
  var documentRoot = 'projects/' + fkSetting_('fkProject') + '/databases/(default)/documents/';
  var writes = [];
  writes.push(createOnlyWrite_(documentRoot + 'surveyParticipation/' + participationId, {
    uid:uid, survey:survey, cycle:cycle, completed:true
  }));
  // Keep the personal completion receipt outside anonymous results and awards.
  if(!rule.unscored){
    var responseFields = {survey_cycle:cycle, survey_version:response.survey_version, group:'team', answers:response.answers};
    if (response.stress_rating !== undefined) responseFields.stress_rating = response.stress_rating;
    writes.push(createOnlyWrite_(documentRoot + response.collection + '/' + response.submissionId, responseFields));
    if (survey === 'climate' && Object.keys(response.comments || {}).length || survey === 'epidemiological' && response.comments) {
      var commentId = Utilities.getUuid().replace(/-/g, '').toLowerCase();
      if (!/^[a-f0-9]{32}$/.test(commentId) || commentId === response.submissionId) throw new Error('FK_SURVEY_RANDOM_ID_INVALID');
      writes.push(createOnlyWrite_(documentRoot + (survey === 'climate' ? 'climateComments/' : 'epidemiologicalComments/') + commentId,
        {survey_cycle:cycle, comments:response.comments}));
    }
    writes.push(createOnlyWrite_(documentRoot + 'functionalPerformanceAwards/' + participationId, {
      uid:uid, source:'FK', category:'SURVEYS', points:1, survey:survey, cycle:cycle, createdAt:Date.now()
    }));
    writes.push({update:{name:documentRoot+'rankingSignals/current',fields:{}},
      updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]});
  }
  var result = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + fkSetting_('fkProject')
    + '/databases/(default)/documents:commit', {
      method:'post', contentType:'application/json',
      headers:{Authorization:'Bearer ' + getFkSnapshotAccessToken_()},
      payload:JSON.stringify({writes:writes}), muteHttpExceptions:true
    });
  if (result.getResponseCode() >= 200 && result.getResponseCode() < 300)
    return {code:'FK_SURVEY_SAVED', uid:uid, survey:survey, alreadyResponded:false};
  var body = result.getContentText();
  if (result.getResponseCode() === 409 || /ALREADY_EXISTS|FAILED_PRECONDITION/i.test(body))
    return {code:'FK_SURVEY_SAVED', uid:uid, survey:survey, alreadyResponded:true};
  throw new Error('FK_SURVEY_WRITE_FAILED');
}

/** FK owns this gate; the FA runtime policy is never consulted for FK activities. */
function assertFunctionalFolderEnabled_(access,folderId,token) {
  if(access&&access.administrator)return;
  var response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/runtimePolicy/folders',{
    method:'get',headers:{Authorization:'Bearer '+(token||getFkSnapshotAccessToken_())},muteHttpExceptions:true});
  if(response.getResponseCode()===404)throw new Error('FK_FOLDER_DISABLED');
  if(response.getResponseCode()!==200)throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
  var policy=decodeFirestoreFields_(JSON.parse(response.getContentText()).fields||{});
  if(policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||!Array.isArray(policy.disabled)||
    policy.disabled.some(function(id){return typeof id!=='string'||id!=='funcional'&&!id.startsWith('funcional/');}))throw new Error('FK_FOLDER_POLICY_UNAVAILABLE');
  var parts=folderId.split('/');
  for(var length=1;length<=parts.length;length++)if(policy.disabled.indexOf(parts.slice(0,length).join('/'))!==-1)throw new Error('FK_FOLDER_DISABLED');
}

function validateFunctionalSurveyResponse_(survey, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('FK_SURVEY_INPUT_INVALID');
  var answers = input.answers, comments = {}, allowedAnswers = {}, version, collection, submissionId;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('FK_SURVEY_INPUT_INVALID');
  submissionId = input.submission_id;
  if (typeof submissionId !== 'string' || !/^[a-f0-9]{32}$/.test(submissionId)
      || input.survey_cycle !== '2026' || input.group && input.group !== 'team') throw new Error('FK_SURVEY_INPUT_INVALID');
  if (survey === 'climate') {
    var allowedFields = ['survey_version','survey_cycle','submission_id','consent','answers','comments','group'];
    if (Object.keys(input).some(function(key) { return allowedFields.indexOf(key) < 0; })
        || input.survey_version !== '1.4' || input.consent !== true) throw new Error('FK_SURVEY_INPUT_INVALID');
    for (var i = 1; i <= 32; i++) allowedAnswers['Q' + ('0' + i).slice(-2)] = true;
    for (var j = 1; j <= 5; j++) allowedAnswers['T' + ('0' + j).slice(-2)] = true;
    if (!Object.keys(answers).length || !Object.keys(answers).some(function(key) { return /^Q\d{2}$/.test(key); }))
      throw new Error('FK_SURVEY_INPUT_INVALID');
    Object.keys(answers).forEach(function(key) {
      var value = answers[key];
      if (!allowedAnswers[key] || !(value === 'NA' || Number.isInteger(value) && value >= 1 && value <= 5))
        throw new Error('FK_SURVEY_INPUT_INVALID');
    });
    if (input.comments !== undefined) {
      var allowedComments = {O01:true,O02:true,O03:true,O04:true,O05:true};
      if (!input.comments || typeof input.comments !== 'object' || Array.isArray(input.comments)) throw new Error('FK_SURVEY_INPUT_INVALID');
      Object.keys(input.comments).forEach(function(key) {
        var value = input.comments[key];
        if (!allowedComments[key] || typeof value !== 'string' || value.length > 1500) throw new Error('FK_SURVEY_INPUT_INVALID');
        if (value.trim()) comments[key] = value.trim();
      });
    }
    version = '1.4'; collection = 'climateResponses';
  } else if (survey === 'stress') {
    var stressFields = ['survey_version','survey_cycle','submission_id','group','answers','stress_rating'];
    if (Object.keys(input).some(function(key) { return stressFields.indexOf(key) < 0; }) || input.survey_version !== '1.2')
      throw new Error('FK_SURVEY_INPUT_INVALID');
    if (Object.keys(answers).length !== 30) throw new Error('FK_SURVEY_INPUT_INVALID');
    for (var k = 1; k <= 30; k++) {
      var question = 'S' + ('0' + k).slice(-2), score = answers[question];
      if (!Number.isInteger(score) || score < 0 || score > 5) throw new Error('FK_SURVEY_INPUT_INVALID');
      allowedAnswers[question] = true;
    }
    Object.keys(answers).forEach(function(key) { if (!allowedAnswers[key]) throw new Error('FK_SURVEY_INPUT_INVALID'); });
    if (input.stress_rating !== undefined && (!Number.isInteger(input.stress_rating) || input.stress_rating < 0 || input.stress_rating > 10))
      throw new Error('FK_SURVEY_INPUT_INVALID');
    version = '1.2'; collection = 'stressResponses';
  } else {
    var epiFields = ['ageBand','bmiBand','exercise','routineCare','diet','sleep','sleepHours','weeklyRest',
      'conditions','medication','familyHistory','tobacco','alcohol','exhaustion','pressure','pauses',
      'ergonomics','program','priorities'];
    var choices = {
      ageBand:['0','1','2','3','4','5','6','7'], bmiBand:['LOW','MID','UPPER','B30','B35','B40'],
      exercise:['0','1','2','3'], routineCare:['0','1','2','3','4','5'], diet:['0','1','2','3','4'],
      sleep:['0','1','2'], sleepHours:['0','1','2','3','4'], weeklyRest:['0','1','2','3'],
      conditions:['NONE','CARDIO','ENDO','RESP','MUSC','NEURO','RENAL','OTHER'], medication:['NO','YES'],
      familyHistory:['NONE','DIAB','HYPER','CARDIO','CANCER','RENAL','MENTAL','UNKNOWN'],
      tobacco:['0','1','2','3','4'], alcohol:['0','1','2','3'],
      exhaustion:['NEVER','RARELY','SOMETIMES','OFTEN','ALWAYS'], pressure:['NEVER','RARELY','SOMETIMES','OFTEN','ALWAYS'],
      pauses:['NEVER','RARELY','SOMETIMES','OFTEN','ALWAYS'], ergonomics:['NEVER','RARELY','SOMETIMES','OFTEN','ALWAYS'],
      program:['0','1','2'], priorities:['REST','FOOD','ACTIVITY','MENTAL','PREVENTION','ERGONOMICS','PAUSES']
    };
    var requiredEpi = ['survey_version','survey_cycle','submission_id','group','consent','answers','comments'];
    if (Object.keys(input).some(function(key) { return requiredEpi.indexOf(key) < 0; })
        || input.survey_version !== '1.0' || input.consent !== true || input.group !== 'team'
        || Object.keys(answers).some(function(key) { return epiFields.indexOf(key) < 0; })
        || typeof input.comments !== 'string' || input.comments.length > 1500)
      throw new Error('FK_SURVEY_INPUT_INVALID');
    var answered = false;
    epiFields.forEach(function(key) {
      var value = answers[key];
      if (key === 'conditions' || key === 'familyHistory' || key === 'priorities') {
        if (!Array.isArray(value) || value.some(function(item) { return choices[key].indexOf(item) < 0; })
            || new Set(value).size !== value.length || (key === 'conditions' && value.indexOf('NONE') !== -1 && value.length > 1)
            || (key === 'familyHistory' && value.indexOf('NONE') !== -1 && value.length > 1)
            || (key === 'familyHistory' && value.indexOf('UNKNOWN') !== -1 && value.length > 1))
          throw new Error('FK_SURVEY_INPUT_INVALID');
        if (value.length) answered = true;
      } else {
        if (typeof value !== 'string' || value !== 'NI' && choices[key].indexOf(value) < 0)
          throw new Error('FK_SURVEY_INPUT_INVALID');
        if (value !== 'NI') answered = true;
      }
    });
    if (Object.keys(answers).length !== epiFields.length || !answered) throw new Error('FK_SURVEY_INPUT_INVALID');
    version = '1.0'; collection = 'epidemiologicalResponses';
  }
  return {survey_version:version, collection:collection, submissionId:submissionId, answers:answers, comments:comments,
    ...(input.stress_rating !== undefined ? {stress_rating:input.stress_rating} : {}),
    ...(survey === 'epidemiological' ? {comments:String(input.comments || '').trim()} : {})};
}

function createOnlyWrite_(name, fields) {
  return {update:{name:name, fields:toFirestoreFields_(fields)}, currentDocument:{exists:false}};
}

function syncOwnOverview_(idToken) {
  var access = authorizeFaUser_(idToken, false), uid = access.uid;
  var canRead = access.group === 'EQUIPE' || access.group === 'ADMINISTRADOR';
  var permitted = access.permissions || [];
  var surveys = {state:'PREPARING'};
  var professional = {state:'PREPARING'};
  var sources = {};
  var effective = access.group === 'EQUIPE' || isEffectiveAssignment_(
    readFaDocument_(idToken,'userCategories/' + sha256Hex_(JSON.stringify(access.email))),uid,access.email);
  if (effective) sources.performance = {state:'PREPARING'};
  if (canRead || permitted.indexOf('professionalRegistration') !== -1) sources.professionalRegistration = professional;
  if (canRead || permitted.indexOf('fe') !== -1) sources.fe = surveys;
  if (canRead || permitted.indexOf('climateSurvey') !== -1) sources.climateSurvey = surveys.state === 'READY' ? {state:'READY',data:{participated:surveys.data.participation.climate > 0}} : surveys;
  if (canRead || permitted.indexOf('stressFatigue') !== -1) sources.stressFatigue = surveys.state === 'READY' ? {state:'READY',data:{participated:surveys.data.participation.stress > 0}} : surveys;
  if (canRead || permitted.indexOf('epidemiological') !== -1) sources.epidemiological = surveys.state === 'READY' ? {state:'READY',data:{participated:surveys.data.participation.epidemiological > 0}} : surveys;
  if (canRead || permitted.indexOf('biosafetyManual') !== -1) sources.biosafetyManual = {state:'PREPARING'};
  if (canRead || permitted.indexOf('vaccination') !== -1) sources.vaccination = {state:'PREPARING'};
  if (canRead || permitted.indexOf('dosimetry') !== -1) sources.dosimetry = {state:'PREPARING'};
  var snapshot = {schemaVersion:1, uid:uid, updatedAt:Date.now(), sources:sources};
  writeOwnSnapshot_(snapshot);
  return {code:'FK_SNAPSHOT_SAVED', uid:uid, snapshot:snapshot};
}

function readTeamOverview_(idToken, subjectUid) {
  var access = authorizeFaUser_(idToken);
  if (!access.administrator || typeof subjectUid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(subjectUid))
    throw new Error('FK_AUTH_DENIED');

  var subject = readFaDocument_(idToken, 'users/' + subjectUid);
  var email = normalizeEmail_(subject && subject.email);
  if (!subject || subject.uid !== subjectUid || !email || subject.active !== true || subject.access !== true)
    throw new Error('FK_TEAM_MEMBER_DENIED');
  var assignment = readFaDocument_(idToken, 'userCategories/' + sha256Hex_(JSON.stringify(email)));
  if (!fkInstitutionalGroup_(assignment, subjectUid, email)) throw new Error('FK_TEAM_MEMBER_DENIED');

  var root = 'https://firestore.googleapis.com/v1/projects/' + fkSetting_('fkProject') + '/databases/(default)/documents/';
  var options = {method:'get', headers:{Authorization:'Bearer ' + getFkSnapshotAccessToken_()}, muteHttpExceptions:true};
  var responses = UrlFetchApp.fetchAll([
    Object.assign({url:root + 'functionalProfiles/' + encodeURIComponent(subjectUid)}, options),
    Object.assign({url:root + 'functionalRecognition/' + encodeURIComponent(subjectUid)}, options),
    ...(fkCanReadActivity_(subjectUid,access.uid,access.administrator)
      ?[Object.assign({url:root + 'functionalPerformance/' + encodeURIComponent(subjectUid)}, options)]:[])
  ]);
  var response = responses[0], recognitionResponse = responses[1];
  var recognition = recognitionResponse.getResponseCode() === 200
    ? decodeFirestoreFields_(JSON.parse(recognitionResponse.getContentText()).fields || {}) : null;
  var message = recognition && recognition.uid === subjectUid && typeof recognition.message === 'string'
    ? recognition.message : null;
  var teamJoinedOn = recognition && recognition.uid === subjectUid && typeof recognition.teamJoinedOn === 'string'
    ? recognition.teamJoinedOn : null;
  var scoreResponse = responses[2];
  var performance = scoreResponse?.getResponseCode() === 200
    ? decodeFirestoreFields_(JSON.parse(scoreResponse.getContentText()).fields || {}) : null;
  if (performance && performance.uid !== subjectUid) performance = null;
  var status = response.getResponseCode();
  if (status === 404) return {code:'FK_TEAM_OVERVIEW', uid:subjectUid, snapshot:null, recognition:message, performance:performance, teamJoinedOn:teamJoinedOn};
  if (status !== 200) throw new Error('FK_TEAM_OVERVIEW_UNAVAILABLE');
  var snapshot = decodeFirestoreFields_(JSON.parse(response.getContentText()).fields || {});
  if (snapshot.uid !== subjectUid) throw new Error('FK_SNAPSHOT_INVALID');
  validateSnapshot_(snapshot);
  return {code:'FK_TEAM_OVERVIEW', uid:subjectUid, snapshot:snapshot, recognition:message, performance:performance, teamJoinedOn:teamJoinedOn};
}

function writeOwnSnapshot_(snapshot) {
  validateSnapshot_(snapshot);
  var root='projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/';
  var response = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+
    '/databases/(default)/documents:commit',{method:'post',contentType:'application/json',
      headers:{Authorization:'Bearer '+getFkSnapshotAccessToken_()},
      payload:JSON.stringify({writes:[{update:{name:root+'functionalProfiles/'+encodeURIComponent(snapshot.uid),
        fields:toFirestoreFields_(snapshot)}}]}),muteHttpExceptions:true});
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error('FK_FIRESTORE_WRITE_FAILED');
}

function faDocumentUrl_(path) {
  return 'https://firestore.googleapis.com/v1/projects/' + fkSetting_('faProject')
    + '/databases/(default)/documents/' + path.split('/').map(encodeURIComponent).join('/');
}

function decodeFaDocument_(response) {
  if (response.getResponseCode() !== 200) return null;
  var document = JSON.parse(response.getContentText());
  return decodeFirestoreFields_(document.fields || {});
}

function readFaDocument_(idToken, path) {
  return decodeFaDocument_(UrlFetchApp.fetch(faDocumentUrl_(path), {
    method:'get', headers:{Authorization:'Bearer ' + idToken}, muteHttpExceptions:true
  }));
}

function readFaDocuments_(idToken, paths) {
  return UrlFetchApp.fetchAll(paths.map(function(path) {
    return {url:faDocumentUrl_(path), method:'get', headers:{Authorization:'Bearer ' + idToken}, muteHttpExceptions:true};
  })).map(decodeFaDocument_);
}

function signFkJwt_(payload, principal) {
  var signUrl = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'
    + encodeURIComponent(principal || fkSetting_('writer')) + ':signJwt';
  var signed;
  try {
    signed = UrlFetchApp.fetch(signUrl, {method:'post', contentType:'application/json',
      headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken()},
      payload:JSON.stringify({payload:JSON.stringify(payload)}), muteHttpExceptions:true});
  } catch (_) {
    throw new Error('FK_AUTH_SIGNING_UNAVAILABLE');
  }
  var signingCode = signed.getResponseCode();
  if (signingCode !== 200) {
    var reason = 'UNKNOWN';
    try {
      var errorBody = JSON.parse(signed.getContentText()).error || {};
      var details = Array.isArray(errorBody.details) ? errorBody.details : [];
      var legacy = Array.isArray(errorBody.errors) ? errorBody.errors : [];
      var info = details.filter(function(item) { return item && item['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo'; })[0];
      reason = (info && info.reason) || (legacy[0] && legacy[0].reason) || errorBody.status || reason;
    } catch (_) {}
    reason = String(reason).toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 64) || 'UNKNOWN';
    throw new Error('FK_AUTH_SIGNING_HTTP_' + signingCode + '_' + reason);
  }
  var signedJwt = JSON.parse(signed.getContentText()).signedJwt;
  if (typeof signedJwt !== 'string' || signedJwt.length < 100 || signedJwt.length > 12000)
    throw new Error('FK_AUTH_SIGNING_RESPONSE_INVALID');
  return signedJwt;
}

/** FK snapshot operations use the narrowly scoped service account. */
function getFkSnapshotAccessToken_(principal) {
  var now = Math.floor(Date.now() / 1000);
  var assertion = signFkJwt_({iss:principal || fkSetting_('writer'), scope:'https://www.googleapis.com/auth/datastore',
    aud:'https://oauth2.googleapis.com/token', iat:now, exp:now + 3600}, principal);
  var response = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method:'post', contentType:'application/x-www-form-urlencoded',
    payload:{grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion:assertion},
    muteHttpExceptions:true
  });
  if (response.getResponseCode() !== 200) throw new Error('FK_FIRESTORE_WRITER_AUTH_FAILED');
  var token = JSON.parse(response.getContentText());
  if (typeof token.access_token !== 'string' || !Number.isInteger(Number(token.expires_in)) || Number(token.expires_in) < 60)
    throw new Error('FK_FIRESTORE_WRITER_AUTH_FAILED');
  return token.access_token;
}

function decodeFirestoreFields_(fields) {
  var result = {};
  Object.keys(fields).forEach(function(key) { result[key] = decodeFirestoreValue_(fields[key]); });
  return result;
}
function decodeFirestoreValue_(value) {
  if (value.stringValue !== undefined) return value.stringValue;
  if (value.timestampValue !== undefined) return value.timestampValue;
  if (value.booleanValue !== undefined) return value.booleanValue;
  if (value.integerValue !== undefined) return Number(value.integerValue);
  if (value.doubleValue !== undefined) return value.doubleValue;
  if (value.nullValue !== undefined) return null;
  if (value.arrayValue) return (value.arrayValue.values || []).map(decodeFirestoreValue_);
  if (value.mapValue) return decodeFirestoreFields_(value.mapValue.fields || {});
  return null;
}
function normalizeEmail_(value) { return String(value || '').trim().toLowerCase(); }
function sha256Hex_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)
    .map(function(b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function verifyEnvelope_(envelope) {
  if (!envelope || typeof envelope !== 'object' || typeof envelope.timestamp !== 'string' ||
      !/^\d{13}$/.test(envelope.timestamp) || Math.abs(Date.now() - Number(envelope.timestamp)) > 5 * 60 * 1000 ||
      typeof envelope.nonce !== 'string' || !/^[0-9a-f-]{36}$/i.test(envelope.nonce) ||
      typeof envelope.payload !== 'string' || envelope.payload.length > 500000 ||
      typeof envelope.signature !== 'string' || !/^[0-9a-f]{64}$/.test(envelope.signature)) throw new Error('FK_ENVELOPE_INVALID');
  var key = 'fk_nonce_' + envelope.nonce;
  var payload;
  try { payload = JSON.parse(envelope.payload); } catch (_) { throw new Error('FK_ENVELOPE_INVALID'); }
  var properties=PropertiesService.getScriptProperties(),secret;
  secret=properties.getProperty('FK_HMAC_SECRET');
  if (!secret || secret.length < 32) throw new Error('FK_SECRET_NOT_CONFIGURED');
  var message = envelope.timestamp + '\n' + envelope.nonce + '\n' + envelope.payload;
  var bytes = Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8);
  var expected = bytes.map(function(b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
  if (!constantTimeEqual_(expected, envelope.signature)) throw new Error('FK_SIGNATURE_INVALID');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('FK_REPLAY_GUARD_BUSY');
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get(key)) throw new Error('FK_REPLAY_DENIED');
    cache.put(key, '1', 600);
  } finally { lock.releaseLock(); }
  return payload;
}
function validateSnapshot_(s) {
  if (!s || s.schemaVersion !== 1 || typeof s.uid !== 'string' || !/^[A-Za-z0-9_.@+:%-]{1,128}$/.test(s.uid) ||
      !s.sources || typeof s.sources !== 'object' ||
      !Number.isSafeInteger(s.updatedAt) || Object.keys(s.sources).some(function(k) { return !FK_ALLOWED_SOURCES_.includes(k); }))
    throw new Error('FK_SNAPSHOT_INVALID');
}
function toFirestoreFields_(value) {
  var fields = {};
  Object.keys(value).forEach(function(key) { fields[key] = toFirestoreValue_(value[key]); });
  return fields;
}
function toFirestoreValue_(value) {
  if (value === null) return {nullValue:null};
  if (typeof value === 'boolean') return {booleanValue:value};
  if (typeof value === 'number') return Number.isInteger(value) ? {integerValue:String(value)} : {doubleValue:value};
  if (typeof value === 'string') return {stringValue:value};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(toFirestoreValue_)}};
  if (value && typeof value === 'object') return {mapValue:{fields:toFirestoreFields_(value)}};
  throw new Error('FK_SNAPSHOT_INVALID');
}
function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var mismatch = 0;
  for (var i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function fkSurveyReceipt_(row,cutoff){
  var d=row.value,at=Date.parse(row.createdAt);
  if(!['climate','stress','epidemiological'].includes(d.survey)||typeof d.cycle!=='string'||!/^20\d{2}$/.test(d.cycle)||
     row.id!==[d.uid,d.survey,d.cycle].join('_')||d.points!==1||!Number.isSafeInteger(at)||at<=0||at>cutoff)
    throw Error('FK_SCORING_FE_RECEIPT_INVALID');
  return at;
}

function fkObligationCredits_(team, surveyRows, trainingRows, fbRevision, cutoff) {
  var credits = new Map(team.map(function(uid){return [uid,[]];}));
  surveyRows.forEach(function(row){
    var value=row.value,earnedAt=Date.parse(row.createdAt),own=credits.get(value.uid);
    if(!own||!['climate','stress','epidemiological'].includes(value.survey)||value.category!=='PERFORMANCE'||
       !/^20\d{2}$/.test(value.cycle)||row.id!==[value.uid,value.survey,value.cycle].join('_')||
       !Number.isFinite(value.points)||value.points<0||value.points===0&&!value.ruleId||!Number.isSafeInteger(earnedAt)||earnedAt>cutoff)return;
    own.push({kind:'SURVEY',activityId:value.survey,edition:value.cycle,points:value.points,earnedAt:earnedAt});
  });
  trainingRows.forEach(function(row){
    var value=row.value,own=credits.get(value.uid);
    if(!own||value.revision!==fbRevision||value.category!=='PERFORMANCE'||value.modality!=='ACKNOWLEDGEMENT'||
       value.creditScopeId!=='html_'+value.activityId||row.id!==['html',value.activityId,value.uid,'ACKNOWLEDGEMENT'].join('_')||
       !Number.isFinite(value.points)||value.points<=0)return;
    own.push({kind:'TRAINING',activityId:value.activityId,points:value.points});
  });
  return credits;
}

function fkScoreDate_(value) {
  if (typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  var time=typeof value==='number'?value:Date.parse(value);
  return Number.isSafeInteger(time)&&time>0?time:null;
}

var FK_OCCURRENCE_MONTHLY_FROM_='2026-12-01T03:00:00.000Z';
var FK_OCCURRENCE_MONTHLY_DEBIT_=-5;
var FK_OCCURRENCE_MONTHLY_POINTS_=10;
var FK_OCCURRENCE_EXTRA_CENTS_=20;
var FK_OCCURRENCE_MONTHLY_DEBIT_LABEL_='Débito mensal por registros de ocorrências';
var FK_ROSTER_POLICY_='LINKED_ACTIVE_GROUPS_V3';
var FK_OCCURRENCE_MONTHLY_POLICY_='MONTHLY_FIRST_PLUS_EXTRAS_V5';
var FK_OCCURRENCE_MONTHLY_LABEL_='Ganho mensal por registros de ocorrências';
var FK_OCCURRENCE_SCORE_LABELS_={FC_OCCURRENCE_VERIFIED:'Registro de ocorrência',FA_OCCURRENCE_VERIFIED:'Registro de ocorrência',
  FC_OCCURRENCE_ANALYSIS:'Análise pela equipe',FC_OCCURRENCE_ACKNOWLEDGEMENT:'Ciência da análise final'};

var FK_INDICATOR_RULES_={
  'indicator-input':{points:1,label:'Entrada de dados de indicador'},
  'indicator-analysis':{points:2,label:'Análise crítica de indicador'},
  'indicator-pre':{points:1,label:'Participação na pré-análise de indicador'}
};
var FK_TEAM_INDICATOR_RULES_={
  'indicator-team-team-credit':{points:1,label:'Participação na análise do indicador'},
  'indicator-team-team-debit':{points:-1,label:'Ausência na análise do indicador'},
  'indicator-team-ack-credit':{points:1,label:'Ciência da análise final do indicador'},
  'indicator-team-ack-debit':{points:-1,label:'Ciência pendente da análise final do indicador'}
};
var FK_FB_CENTRAL_RULE_IDS_=['document-read','document-exam'];
var FK_FC_CENTRAL_RULE_IDS_=['event-pre','event-final','indicator-final'].concat(Object.keys(FK_INDICATOR_RULES_));
var FK_FE_CENTRAL_RULE_IDS_=['participation-climate','participation-stress','participation-epidemiological',
  'vaccination-history','vaccination-proof','professional-proof'];
var FK_FI_CENTRAL_RULE_IDS_=['fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack'];
var FK_FF_CENTRAL_RULE_IDS_=['TRAINING','SURVEY','obligation-self','obligation-late','obligation-monthly'];
var FK_CONSOLIDATED_RULE_IDS_=['check-credit','check-debit','delay-debit'].concat(FK_FB_CENTRAL_RULE_IDS_,FK_FC_CENTRAL_RULE_IDS_);

// Coordinated release time only. Point values always come from the Central.
function fkCentralScoringFrom_(cutoff) {
  var project=fkSetting_('fkProject');
  var value=fkConfig_.centralScoringFrom;
  if(!Object.hasOwn(fkConfig_,'centralScoringFrom')){
    // This release applies only to the verified production script and database.
    if(project!=='sahmt-funcional-fk'||typeof ScriptApp==='undefined'||
       ScriptApp.getScriptId()!=='1j2gEzrWUxS5ktin4e38LG_ocLG2bHeP_vHl0lIua2aYA-pX1n2iz5hQr')return null;
    value='2026-12-12T19:25:00.000Z';
  }
  if(value===false)return null;
  var at=Date.parse(value);
  if(!Number.isSafeInteger(at)||at<=0||new Date(at).toISOString()!==value)
    throw Error('FK_SCORING_CUTOVER_INVALID');
  return at<=cutoff?at:null;
}

function fkValidateCentralRules_(rules,from,cutoff){
  FK_FB_CENTRAL_RULE_IDS_.concat(FK_FC_CENTRAL_RULE_IDS_,FK_FE_CENTRAL_RULE_IDS_,FK_FF_CENTRAL_RULE_IDS_,FK_FI_CENTRAL_RULE_IDS_).forEach(function(id){
    var history=rules.get(id);
    if(!history||!history.length||history[0].at>from)throw Error('FK_SCORING_RULE_REQUIRED');
    history.forEach(function(entry,i){
      if((FK_FI_CENTRAL_RULE_IDS_.includes(id)&&entry.points<1)||entry.at>cutoff||(i>0&&(entry.at<history[i-1].at||entry.version!==history[i-1].version+1)))
        throw Error('FK_SCORING_REVISION_INVALID');
    });
  });
}

function fkValidateCentralTraining_(ledger,from,confirmedAt,cutoff,totals){
  if(!Number.isSafeInteger(confirmedAt)||confirmedAt<from||confirmedAt>cutoff)
    throw Error('FK_SCORING_FB_REFERENCE_PENDING');
  fkValidateCentralLedger_(ledger,totals,function(row){
    var d=row.value;
    // The FB projection excludes Checklist and occurrence credits. Reject stale parallel imports.
    if(d.modality==='CHECKLIST'||d.modality==='OCCURRENCE')throw Error('FK_SCORING_FB_EXTERNAL_CREDIT');
    if(d.modality!=='TEST'&&d.modality!=='ACKNOWLEDGEMENT')return;
    var expected=['html',d.activityId,d.uid,d.modality].join('_');
    if(d.creditScopeId!=='html_'+d.activityId&&row.id!==expected)return;
    // Old snapshots can lack the attempt timestamp. A pre-cutover last update
    // proves that no attempt in this row belongs to the new scoring period.
    if(Number.isSafeInteger(d.updatedAt)&&d.updatedAt>0&&d.updatedAt<from&&
       d.scoredAt==null)return;
    if(!d.activityId||row.id!==expected||d.creditScopeId!=='html_'+d.activityId||
       !Number.isSafeInteger(d.scoredAt)||d.scoredAt<=0||!Number.isSafeInteger(d.updatedAt)||
       d.scoredAt>d.updatedAt||d.updatedAt>confirmedAt)throw Error('FK_SCORING_FB_EVIDENCE_REQUIRED');
    if(d.scoredAt<from)return;
    if(d.points<=0||(d.modality==='TEST'&&(!Number.isFinite(d.maxScore)||d.maxScore<d.points)))
      throw Error('FK_SCORING_FB_EVIDENCE_REQUIRED');
  });
}

// Validate native totals before applying Central values or adding external credits.
function fkValidateCentralLedger_(ledger,totals,validateRow){
  if(!ledger.rows)throw Error('FK_SCORING_LEDGER_UNAVAILABLE');
  var sums=new Map(),seen=new Set();
  ledger.rows.forEach(function(row){
    var d=row.value;
    if(!totals.has(d.uid)||d.category!=='PERFORMANCE'||ledger.source==='FB'&&d.revision!==ledger.revision)return;
    if(!ledger.totals.has(d.uid)||!Number.isFinite(d.points)||seen.has(row.id))
      throw Error('FK_SCORING_'+ledger.source+'_LEDGER_INVALID');
    seen.add(row.id);
    sums.set(d.uid,(sums.get(d.uid)||0)+d.points);
    if(validateRow)validateRow(row);
  });
  ledger.totals.forEach(function(total,uid){
    if(Math.abs((sums.get(uid)||0)-total)>0.000001)throw Error('FK_SCORING_'+ledger.source+'_TOTAL_MISMATCH');
  });
}

function fkScoringRevisions_(documents,ids) {
  var rules=new Map();
  (ids||FK_CONSOLIDATED_RULE_IDS_).forEach(function(id){
    var d=documents.get('functionalScoringRules/'+id);
    // A saved pre-versioning default keeps its original value until its first revision.
    var baseline=(id==='SURVEY'||id==='TRAINING')&&d&&!Object.hasOwn(d,'revisions');
    if(!baseline&&!Array.isArray(d?.revisions))return;
    var history=(baseline?[]:d.revisions).concat(d).map(function(revision){
      var at=Date.parse(revision.updatedAt);
      if(!Number.isSafeInteger(revision.version)||revision.version<1||!Number.isFinite(at)||
         !Number.isInteger(revision.points)||revision.points<0||revision.points>1000)
        throw new Error('FK_SCORING_REVISION_INVALID');
      return {at:at,version:revision.version,points:revision.points};
    });
    rules.set(id,history);
  });
  return rules;
}

function fkReadScoreDocuments_(project,paths,fieldPaths,token,readTime){
  if(!paths.length)return new Map();
  var root='projects/'+project+'/databases/(default)/documents/',requests=[],documents=new Map();
  for(var i=0;i<paths.length;i+=150)requests.push({
    url:'https://firestore.googleapis.com/v1/'+root.slice(0,-1)+':batchGet',method:'post',
    headers:{Authorization:'Bearer '+token},contentType:'application/json',muteHttpExceptions:true,
    payload:JSON.stringify({readTime:readTime,documents:paths.slice(i,i+150).map(function(path){return root+path;}),
      mask:{fieldPaths:fieldPaths}})
  });
  fkBatchReads_(requests).forEach(function(response,index){
    if(response.getResponseCode()!==200)throw new Error('FK_SCORING_INPUT_UNAVAILABLE');
    var rows=JSON.parse(response.getContentText()),expected=new Set(paths.slice(index*150,index*150+150).map(function(path){return root+path;}));
    if(!Array.isArray(rows)||rows.length!==expected.size)throw new Error('FK_SCORING_INPUT_INVALID');
    rows.forEach(function(row){
      var name=row.found?.name||row.missing;
      if(!expected.delete(name))throw new Error('FK_SCORING_INPUT_INVALID');
      if(row.found)documents.set(name.slice(root.length),decodeFirestoreFields_(row.found.fields||{}));
    });
  });
  return documents;
}

function fkRestoreFbScoreEvidence_(ledger,totals,rules,token,readTime,effectiveFrom,from){
  var candidates=[],paths=new Set();
  (ledger.rows||[]).forEach(function(row){
    var d=row.value,html=d.creditScopeId==='html_'+d.activityId,path;
    if(!totals.has(d.uid)||!d.points||d.category!=='PERFORMANCE'||d.revision!==ledger.revision)return;
    if(html&&row.id===['html',d.activityId,d.uid,d.modality].join('_')&&
      (d.modality==='SUGGESTION'&&!d.contributionPath||
       from&&d.modality==='TEST'&&d.scoredAt>=from&&(!Number.isFinite(d.maxScore)||d.maxScore<d.points)||
       !Number.isFinite(d.scoredAt)&&(d.modality==='TEST'&&rules.has('document-exam')||
         d.modality==='ACKNOWLEDGEMENT'&&rules.has('document-read')))){
      path='htmlTrainingStates/'+d.activityId+'_'+d.uid;
    }else if(!html&&d.modality==='SUGGESTION'&&!d.contributionPath)path='evaluationAwards/'+row.id;
    if(path){paths.add(path);candidates.push({row:row,path:path,html:html});}
  });
  if(!paths.size)return;
  var docs=fkReadScoreDocuments_(fkSetting_('fbProject'),Array.from(paths),
    ['activityId','uid','trainingId','attempts','suggestionDecision','sourceType','sourceId','points'],token,readTime);
  candidates.forEach(function(item){
    var d=item.row.value, evidence=docs.get(item.path);
    if(evidence?.uid!==d.uid)return;
    if(!item.html){
      if(evidence.activityId===d.activityId&&evidence.sourceType==='SUGGESTION_REVIEW'&&evidence.points===d.points&&
        typeof evidence.sourceId==='string'&&evidence.sourceId&&!evidence.sourceId.includes('/'))
        d.contributionPath='evaluationParticipations/'+evidence.sourceId;
      return;
    }
    if(evidence.trainingId!==d.activityId||!Array.isArray(evidence.attempts))return;
    var attempts=evidence.attempts.filter(function(a){
      return Number.isFinite(a.score)&&a.score>=0&&fkScoreDate_(a.completedAt)>=effectiveFrom&&
        fkScoreDate_(a.acknowledgedAt)>=effectiveFrom&&fkScoreDate_(a.completedAt)<=d.updatedAt;
    });
    if(!attempts.length)return;
    if(d.modality==='ACKNOWLEDGEMENT')d.scoredAt=Math.min.apply(null,attempts.map(function(a){return fkScoreDate_(a.completedAt);}));
    if(d.modality==='TEST'){
      var best=attempts.reduce(function(a,b){return b.score>a.score?b:a;});
      if(best.score===d.points&&Number.isFinite(best.maxScore)&&best.maxScore>=best.score&&
         (!from||!Number.isFinite(d.scoredAt)||d.scoredAt===fkScoreDate_(best.completedAt))){
        d.scoredAt=fkScoreDate_(best.completedAt);d.maxScore=best.maxScore;
      }
    }
    if(d.modality==='SUGGESTION'){
      var review=evidence.suggestionDecision,decidedAt=fkScoreDate_(review?.decidedAt);
      if(review?.points!==d.points||decidedAt<effectiveFrom||review.decidedByUid===d.uid)return;
      var suggestion=attempts.filter(function(a){return typeof a.suggestion==='string'&&a.suggestion.trim()&&
        fkScoreDate_(a.completedAt)<=decidedAt;}).pop();
      if(suggestion){
        d.contributionPath=item.path;d.contributionIndex=evidence.attempts.indexOf(suggestion);
      }
    }
  });
}

function fkContributionGrades_(ledgers,totals,token,readTime){
  var ids=new Set();
  ledgers.slice(0,2).forEach(function(ledger){
    (ledger.rows||[]).forEach(function(row){
      var d=row.value;
      if(!totals.has(d.uid)||!d.points||d.category!=='PERFORMANCE'||
        ledger.source==='FB'&&d.revision!==ledger.revision)return;
      var key=fkContributionKey_(ledger.source,d);
      if(key)ids.add(sha256Hex_(JSON.stringify(key)));
    });
  });
  var documents=fkReadScoreDocuments_(fkSetting_('fkProject'),Array.from(ids,function(id){return 'functionalContributionScores/'+id;}),
    ['uid','source','cents'],token,readTime);
  var grades=new Map();
  ids.forEach(function(id){
    var value=documents.get('functionalContributionScores/'+id);
    if(value)grades.set(id,value);
  });
  return grades;
}

function fkContributionKey_(source,d) {
  if(d.modality!=='SUGGESTION')return null;
  if(source==='FC'&&d.sourceType==='QMENTUM_PARTICIPATION'&&typeof d.sourceId==='string'&&d.sourceId)
    return ['indicators','qmentumParticipations/'+d.sourceId,0];
  if(source!=='FB'||typeof d.contributionPath!=='string')return null;
  if(/^evaluationParticipations\/[^/]+$/.test(d.contributionPath))return ['evaluations',d.contributionPath,0];
  if(/^htmlTrainingStates\/[^/]+$/.test(d.contributionPath)&&[0,1].includes(d.contributionIndex))
    return ['documents',d.contributionPath,d.contributionIndex];
  return null;
}

function fkVersionedScheduleEntry_(value) {
  return value.rule==='FJ_DAILY_EVENTS_V1'&&Number.isSafeInteger(value.ruleVersion)&&value.ruleVersion>0;
}

function fkFcScoringEvent_(row,refs,from,cutoff,seen){
  var d=row.value,id,key=d.sourceId,at=fkScoreDate_(d.createdAt)||fkScoreDate_(row.createdAt);
  if(d.sourceType==='QMENTUM_SCORE_EVENT'&&Object.hasOwn(FK_INDICATOR_RULES_,d.rule)){
    id=d.rule;key=row.id;
  }else if(d.sourceType==='QMENTUM_PARTICIPATION'&&d.modality==='ACKNOWLEDGEMENT'){
    id='indicator-final';
  }else if(['FC_OCCURRENCE_ANALYSIS','FC_OCCURRENCE_ACKNOWLEDGEMENT'].includes(d.sourceType)){
    var report=d.evidence?.reportId;
    if(/^[A-Fa-f0-9-]{36}$/.test(report||''))return null;
    var analysis=d.sourceType==='FC_OCCURRENCE_ANALYSIS',claim=refs.claim.get(key);
    id=analysis?'event-pre':'event-final';
    var claimedAt=claim&&claim.uid===d.uid?fkScoreDate_(claim.createdAt):null;
    at=claimedAt||at;
    if(from&&at>=from&&(!Number.isSafeInteger(claimedAt)||!/^gr-[1-9]\d{0,11}$/.test(report||'')||
        key!==(analysis?'analysis-':'ack-')+report+'_'+d.uid))throw Error('FK_SCORING_FC_EVIDENCE_REQUIRED');
  }else return null;
  if(from){
    if(!Number.isSafeInteger(at)||at>cutoff)throw Error('FK_SCORING_FC_EVIDENCE_REQUIRED');
    if(at>=from){
      if(typeof key!=='string'||!key||!Number.isFinite(d.points)||d.points<=0)throw Error('FK_SCORING_FC_EVIDENCE_REQUIRED');
      var eventKey=JSON.stringify([d.uid,id,key]);
      if(seen.has(eventKey))throw Error('FK_SCORING_FC_DUPLICATE');
      seen.add(eventKey);
    }
  }
  return {id:id,at:at};
}

function fkConfiguredPoints_(source,row,fcEvent,rules,decision,participation) {
  var d=row.value,original=source==='FG'?d.delta:d.points;
  if(!Number.isFinite(original)||!original)return original;
  var id,scale=1,at=fkScoreDate_(d.scoredAt)||fkScoreDate_(d.createdAt)||fkScoreDate_(row.createdAt);
  if(participation){
    id=participation.id;at=participation.at;
  }else if(source==='FG'){
    if(d.rule==='FG_DAILY_ACKNOWLEDGEMENT_V4'&&Number.isSafeInteger(d.ruleVersion)&&d.ruleVersion>0)return original;
    id=original>0?'check-credit':'check-debit'; scale=original>0?1:-1;
  }else if(source==='FJ'&&d.type==='atraso'&&Number.isInteger(d.eventVersion)&&Number.isInteger(original)&&original>=-6&&original<0){
    if(fkVersionedScheduleEntry_(d))return original;
    id='delay-debit'; scale=original;
  }else if(source==='FC'){
    if(['FC_OCCURRENCE_VERIFIED','FA_OCCURRENCE_VERIFIED'].includes(d.sourceType))return 0;
    if(!fcEvent)return original;
    id=fcEvent.id;at=fcEvent.at;
  }else if(source==='FB'&&d.creditScopeId==='html_'+d.activityId&&Number.isFinite(d.scoredAt)){
    if(d.modality==='ACKNOWLEDGEMENT')id='document-read';
    if(d.modality==='TEST'&&Number.isFinite(d.maxScore)&&d.maxScore>0&&original<=d.maxScore){
      id='document-exam'; scale=original/d.maxScore;
    }
  }
  if(!id||typeof at!=='number')return original;
  var history=rules.get(id)||[];
  for(var i=history.length-1;i>=0;i--)if(history[i].at<=at){
    if(decision){decision.ruleId=id;decision.ruleVersion=history[i].version;}
    return Math.round(history[i].points*scale*100)/100;
  }
  if(decision)throw Error('FK_SCORING_RULE_REQUIRED');
  return original;
}

function fkReconcileScoreRows_(ledgers,refs,rules,grades,totals,from,cutoff) {
  var matched=new Set(),fcSeen=new Set();
  // FG and FJ bind the entire service day to one version, even on a later retry.
  var serviceCutoverDay=from?new Date(from-3*3600000).toISOString().slice(0,10):null;
  ledgers.forEach(function(ledger){
    ledger.rows=(ledger.rows||null)?.map(function(row){
      var d=row.value,uid=d.uid;
      if(!totals.has(uid)||ledger.source==='FB'&&d.revision!==ledger.revision||
        ['FB','FC','FE'].includes(ledger.source)&&d.category!=='PERFORMANCE')return row;
      if(serviceCutoverDay&&ledger.source==='FG'){
        var serviceDate=Date.parse(d.day+'T00:00:00Z');
        if(!Number.isFinite(serviceDate)||new Date(serviceDate).toISOString().slice(0,10)!==d.day||
          (d.day>=serviceCutoverDay||d.rule==='FG_DAILY_ACKNOWLEDGEMENT_V4')&&
          (d.rule!=='FG_DAILY_ACKNOWLEDGEMENT_V4'||!Number.isSafeInteger(d.ruleVersion)||d.ruleVersion<1||
           !Number.isInteger(d.delta)||!d.delta||Math.abs(d.delta)>1000))throw Error('FK_SCORING_FG_EVIDENCE_REQUIRED');
      }
      if(serviceCutoverDay&&ledger.source==='FJ'&&d.points!==0){
        var day=d.date||d.day,instant=Date.parse(day+'T00:00:00Z');
        if(!Number.isFinite(instant)||new Date(instant).toISOString().slice(0,10)!==day||
          (day>=serviceCutoverDay||d.rule==='FJ_DAILY_EVENTS_V1')&&
          (!fkVersionedScheduleEntry_(d)||!Number.isSafeInteger(d.eventVersion)||d.eventVersion<1||
           !['atraso','falta','ausencia'].includes(d.type)||!Number.isInteger(d.points)||d.points>0||
           d.points<(d.type==='atraso'?-6000:-1000)))throw Error('FK_SCORING_FJ_EVIDENCE_REQUIRED');
      }
      var field=ledger.source==='FG'?'delta':'points',original=d[field];
      var decision=from&&ledger.source==='FB'&&d.creditScopeId==='html_'+d.activityId&&d.scoredAt>=from&&
        (d.modality==='ACKNOWLEDGEMENT'||d.modality==='TEST')?{}:null;
      var fcEvent=ledger.source==='FC'?fkFcScoringEvent_(row,refs,from,cutoff,fcSeen):null;
      if(from&&fcEvent&&fcEvent.at>=from)decision={};
      var participation=null;
      if(from&&(ledger.source==='FE'||ledger.source==='FC'&&d.sourceType==='PROFESSIONAL_REGISTRATION_PROOF')){
        var id=d.sourceType==='PROFESSIONAL_REGISTRATION_PROOF'?'professional-proof':
          d.sourceType==='VACCINATION_PROOF'?'vaccination-proof':
          d.sourceType==='VACCINATION_HISTORY'?'vaccination-history':null;
        var at=id?d.createdAt:fkSurveyReceipt_(row,cutoff);
        if(at>=from){
          participation={id:id||'participation-'+d.survey,at:at};
          decision={createdAt:at};
        }
      }
      var points=fkConfiguredPoints_(ledger.source,row,fcEvent,rules,decision,participation);
      if(decision&&!decision.ruleId)throw Error('FK_SCORING_'+ledger.source+'_EVIDENCE_REQUIRED');
      if(original&&grades.size){
        var key=fkContributionKey_(ledger.source,d),id=key&&sha256Hex_(JSON.stringify(key)),grade=id&&grades.get(id);
        if(grade?.uid===uid&&grade.source===key[0]&&Number.isInteger(grade.cents)&&grade.cents>=0&&grade.cents<=100000){
          if(matched.has(id))throw new Error('FK_CONTRIBUTION_NATIVE_DUPLICATE');
          matched.add(id);
          points=0;
        }
      }
      if(!Number.isFinite(points)||(points===original&&!decision))return row;
      var delta=points-original;
      ledger.totals.set(uid,(ledger.totals.get(uid)||0)+delta);
      totals.set(uid,totals.get(uid)+delta);
      return Object.assign({},row,{value:Object.assign({},d,decision,{[field]:points})});
    })||null;
  });
}

function fkChecklistSignatureTime_(signature,day) {
  if(signature?.snapshotValid!==true||signature.date!==day||!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return null;
  var start=Date.parse(day+'T00:00:00-03:00');
  var acknowledged=fkScoreDate_(signature.acknowledgedAt),signed=fkScoreDate_(signature.signedAt);
  function onDay(time){return typeof time==='number'&&time>=start&&time<start+86400000;}
  return onDay(acknowledged)?acknowledged:onDay(signed)?signed:null;
}

function fkScoreEntry_(source,row,refs) {
  var value=row.value,points=source==='FG'?value.delta:value.points;
  var centralRule=(source==='FB'&&FK_FB_CENTRAL_RULE_IDS_.includes(value.ruleId)||
    source==='FC'&&(FK_FC_CENTRAL_RULE_IDS_.includes(value.ruleId)||value.ruleId==='professional-proof')||
    source==='FE'&&FK_FE_CENTRAL_RULE_IDS_.includes(value.ruleId))&&Number.isSafeInteger(value.ruleVersion)&&value.ruleVersion>0;
  if(!Number.isFinite(points)||(points===0&&!centralRule))return null;
  var evidence=value.evidence||{},kind=value.modality,credit=null,reference='';
  var when=fkScoreDate_(value.createdAt)||fkScoreDate_(row.createdAt)||fkScoreDate_(value.updatedAt),label;
  if((source==='FC'&&value.sourceType==='PROFESSIONAL_REGISTRATION_PROOF')||
     (source==='FE'&&value.sourceType==='VACCINATION_PROOF')){
    label=source==='FC'?'Comprovante do Cadastro Profissional':'Comprovante do Histórico Vacinal';
  }else if(source==='FE'&&value.sourceType==='VACCINATION_HISTORY'){
    label='Meu Histórico Vacinal';
  }else if(source==='FB'){
    label={ACKNOWLEDGEMENT:'Ciência de material',TEST:'Avaliação de conteúdo',SUGGESTION:'Contribuição em Gestão',
      TRAINING_ACCESS:'Acesso a treinamento',TRAINING_COMPLETION:'Conclusão de treinamento',MANAGEMENT_TASK:'Atividade de Gestão'}[kind]||'Atividade de Gestão';
    if(refs.training.has(value.activityId))reference=refs.training.get(value.activityId);
    if(kind==='ACKNOWLEDGEMENT'&&value.creditScopeId==='html_'+value.activityId&&
       row.id===['html',value.activityId,value.uid,'ACKNOWLEDGEMENT'].join('_'))credit={kind:'TRAINING',activityId:value.activityId};
    when=centralRule?value.scoredAt:fkScoreDate_(value.updatedAt)||when;
  }else if(source==='FC'){
    if(value.sourceType==='FC_OCCURRENCE_MONTHLY')return {label:points<0?FK_OCCURRENCE_MONTHLY_DEBIT_LABEL_:FK_OCCURRENCE_MONTHLY_LABEL_,points:points,when:when,
      occurrenceMonth:value.occurrenceMonth,occurrenceCount:value.occurrenceCount};
    label=FK_OCCURRENCE_SCORE_LABELS_[value.sourceType];
    if(label){
      var occurrence=refs.occurrence.get(evidence.reportId),claim=refs.claim.get(value.sourceId);
      if(claim&&claim.uid===value.uid)when=fkScoreDate_(claim.createdAt)||when;
      if(occurrence?.origin==='app'&&Number.isSafeInteger(occurrence.sequence)&&occurrence.sequence>0){
        var category={F01:'1A',F02:'1B',F03:'1C',F04:'1D',F05:'1E',F06:'1F',F07:'1G',F08:'2',F09:'3',F10:'4'}[occurrence.formId];
        var classified=category&&Number.isSafeInteger(occurrence.categorySequence)&&occurrence.categorySequence>0;
        reference='GRA'+(classified?category:'')+' '+String(classified?occurrence.categorySequence:occurrence.sequence).padStart(3,'0');
      }else if(occurrence?.origin==='hospital'&&/^gr-[1-9]\d{0,11}$/.test(evidence.reportId||'')){
        reference='GR '+evidence.reportId.slice(3).padStart(3,'0');
      }else if(/^F(?:0[1-9]|10)$/.test(evidence.formId||''))reference=evidence.formId;
    }else if(value.sourceType==='QMENTUM_SCORE_EVENT'){
      label=(FK_INDICATOR_RULES_[value.rule]||FK_TEAM_INDICATOR_RULES_[value.rule]).label;reference=value.reference;
    }else if(value.sourceType==='QMENTUM_PARTICIPATION'){
      label=kind==='SUGGESTION'?'Contribuição em indicador':'Ciência de análise de indicador';
      if(typeof evidence.indicatorId==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(evidence.indicatorId))reference=evidence.indicatorId;
    }else label='Lançamento em Registros';
  }else if(source==='FE'){
    label={epidemiological:'Cadastro Epidemiológico SAHMT',climate:'Pesquisa de Clima Organizacional',
      stress:'Avaliação de Estresse e Fadiga'}[value.survey]||'Pesquisa respondida';
    if(['epidemiological','climate','stress'].includes(value.survey)&&/^20\d{2}$/.test(value.cycle)&&
       row.id===[value.uid,value.survey,value.cycle].join('_'))credit={kind:'SURVEY',activityId:value.survey,edition:value.cycle};
  }else if(source==='FG'){
    label={CHECKLIST_LATE_COMPENSATION:'Compensação por conferência tardia do escalado',
      CHECKLIST_INCIDENT_REVERSAL:'Estorno de ausência ou atraso no Checklist',
      CHECKLIST_INCIDENT:'Ausência ou atraso registrado no Checklist',
      CHECKLIST_SUBSTITUTION:'Conferência do Checklist por outro integrante',
      PRECEPTOR_DEADLINE:'Conferência do Checklist fora do prazo'}[value.reason]||
      (points>0?'Conferência do Checklist':'Pendência de conferência do Checklist');
    when=fkChecklistSignatureTime_(refs.checklist?.get('checklistSignatures/'+value.signatureId),value.day)||fkScoreDate_(value.day)||when;
  }else{
    label={atraso:'Atraso na escala',falta:'Ausência na escala',ausencia:'Ausência na escala'}[value.type]||'Lançamento de escala';
    when=fkScoreDate_(value.date)||fkScoreDate_(value.day)||when;
    if(fkVersionedScheduleEntry_(value))when=fkScoreDate_(value.scoredAt)||when;
  }
  return Object.assign({label:label,points:points,when:when},centralRule?{ruleId:value.ruleId,ruleVersion:value.ruleVersion}:{},reference?{reference:reference}:{},credit?{credit:credit}:{});
}

function fkOccurrenceMonth_(when) {
  // The policy starts after Brazil ended daylight saving time.
  return new Date(when-3*60*60*1000).toISOString().slice(0,7);
}

function fkAddMonthlyOccurrencePoints_(ledger,records,reviews,totals,joinedAt,cutoff,scoredPolicy) {
  if(!ledger.rows)throw Error('FK_SCORING_LEDGER_UNAVAILABLE');
  var monthGroups=new Map(),seen=new Set(),begin=Date.parse(FK_OCCURRENCE_MONTHLY_FROM_);
  var decisions=new Map(reviews.map(function(row){return [row.id,row.value];}));
  records.forEach(function(row){
    var d=row.value;
    if(d.anonymous!==false||!totals.has(d.uid))return;
    var when=fkScoreDate_(d.createdAt),exception=row.exception;
    if(!/^[A-Fa-f0-9-]{36}$/.test(row.id)||d.reportId!==row.id||
       !/^F(?:0[1-9]|10)$/.test(d.formId)||!Number.isFinite(when)||(!exception&&when<begin)||when>cutoff||seen.has(row.id))
      throw Error('FK_MONTHLY_OCCURRENCE_RECORD_INVALID');
    seen.add(row.id);
    var participation=fkParticipation_(d.uid,scoredPolicy);
    if(participation.optional&&(participation.disabled||when<=participation.since))return;
    var decision=decisions.get(row.id);
    if(decision?.status==='ANNULLED')return;
    var month=fkOccurrenceMonth_(when);
    if(exception){
      var exceptionAt=fkScoreDate_(exception.updatedAt);
      if(exception.uid!==d.uid||exception.reportId!==row.id||!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(exception.month)||
         exception.month<=month||exception.month<fkOccurrenceMonth_(begin)||
         exception.month>fkOccurrenceMonth_(cutoff)||!Number.isFinite(exceptionAt)||exceptionAt<when||exceptionAt>cutoff)
        throw Error('FK_MONTHLY_OCCURRENCE_EXCEPTION_INVALID');
      month=exception.month;
      when=Math.max(when,Date.parse(month+'-01T03:00:00.000Z'),exceptionAt);
    }
    var key=d.uid+':'+month;
    var dates=monthGroups.get(key)||[];
    dates.push(when);
    monthGroups.set(key,dates);
  });
  function add(uid,month,points,when,count) {
    ledger.rows.push({id:'occurrence-month:'+uid+':'+month+':'+(points>0?'credit':'debit'),sourceCommittedAt:when,
      value:{uid:uid,category:'PERFORMANCE',points:points,createdAt:when,
        sourceType:'FC_OCCURRENCE_MONTHLY',occurrenceMonth:month,occurrenceCount:count}});
    ledger.totals.set(uid,Number(((ledger.totals.get(uid)||0)+points).toFixed(6)));
    totals.set(uid,Number((totals.get(uid)+points).toFixed(6)));
  }
  if(cutoff<begin)return;
  var lastMonth=fkOccurrenceMonth_(cutoff);
  totals.forEach(function(_,uid){
    var from=fkOccurrenceMonth_(Math.max(begin,joinedAt.get(uid)||begin));
    var start=new Date(from+'-01T00:00:00.000Z');
    for(var cursor=start.getTime();new Date(cursor).toISOString().slice(0,7)<=lastMonth;){
      var month=new Date(cursor).toISOString().slice(0,7),dates=monthGroups.get(uid+':'+month)||[];
      if(!fkParticipation_(uid,scoredPolicy).optional)add(uid,month,FK_OCCURRENCE_MONTHLY_DEBIT_,cursor+10800000,dates.length);
      if(dates.length){
        // One stable credit per month. Recompute from distinct, non-annulled reports.
        var creditCents=100*FK_OCCURRENCE_MONTHLY_POINTS_+(dates.length-1)*FK_OCCURRENCE_EXTRA_CENTS_;
        add(uid,month,creditCents/100,Math.min.apply(null,dates),dates.length);
      }
      var date=new Date(cursor);
      cursor=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1);
    }
  });
}

function fkAddProofPoints_(ledger,receipts,totals,cutoff) {
  var professional=ledger.source==='FC';
  var sourceType=professional?'PROFESSIONAL_REGISTRATION_PROOF':'VACCINATION_PROOF';
  // Each invocation handles one document theme. Keep its earliest confirmed upload for each member.
  var firstByMember=new Map();
  receipts.forEach(function(row){
    var receipt=row.value,uploadedAt=receipt.uploadedAt;
    if(!totals.has(receipt.uid)||professional&&receipt.status!=='STORED')return;
    if(!/^[a-f0-9]{64}$/.test(receipt.digest||'')||!Number.isSafeInteger(uploadedAt)||
       uploadedAt<=0||uploadedAt>cutoff)throw new Error('FK_PROOF_RECEIPT_INVALID');
    var first=firstByMember.get(receipt.uid);
    if(!first||uploadedAt<first.value.uploadedAt)firstByMember.set(receipt.uid,row);
  });
  if(firstByMember.size&&!ledger.rows)throw new Error('FK_SCORING_LEDGER_UNAVAILABLE');
  firstByMember.forEach(function(row,uid){
    ledger.rows.push({id:'proof:'+sourceType+':'+uid,sourceCommittedAt:row.sourceCommittedAt,
      value:{uid:uid,category:'PERFORMANCE',points:1,createdAt:row.value.uploadedAt,sourceType:sourceType}});
    ledger.totals.set(uid,(ledger.totals.get(uid)||0)+1);
    totals.set(uid,totals.get(uid)+1);
  });
}

function fkAddVaccinationHistoryPoints_(ledger,records,totals,cutoff) {
  var firstByMember=new Map();
  records.forEach(function(row){
    var value=row.value,when=fkScoreDate_(value.createdAt)||fkScoreDate_(row.createdAt);
    if(!totals.has(value.uid))return;
    if(row.id!==value.uid+'_'+value.year||!Number.isSafeInteger(value.version)||value.version<1||
       !Number.isFinite(when)||when<=0||when>cutoff)throw Error('FK_VACCINATION_HISTORY_INVALID');
    var first=firstByMember.get(value.uid);
    if(!first||when<first.when)firstByMember.set(value.uid,{when:when,sourceCommittedAt:row.sourceCommittedAt});
  });
  firstByMember.forEach(function(record,uid){
    ledger.rows.push({id:'vaccination-history:'+uid,sourceCommittedAt:record.sourceCommittedAt,
      value:{uid:uid,category:'PERFORMANCE',points:1,createdAt:record.when,sourceType:'VACCINATION_HISTORY'}});
    ledger.totals.set(uid,(ledger.totals.get(uid)||0)+1);
    totals.set(uid,totals.get(uid)+1);
  });
}

function fkPerformanceDetails_(team,inputs,refs,scoredPolicy) {
  var details=new Map(team.map(function(uid){return [uid,[]];}));
  inputs.forEach(function(input){
    var entries=new Map(team.map(function(uid){return [uid,[]];}));
    (input.rows||[]).forEach(function(row){
      var list=entries.get(row.value.uid);
      if(!list||input.source==='FB'&&row.value.revision!==input.revision||
        ['FB','FC','FE'].includes(input.source)&&row.value.category!=='PERFORMANCE')return;
      // A reversal of a waived debit cannot become a bonus.
      var entry=fkScoreEntry_(input.source,row,refs);
      if(entry&&fkParticipation_(row.value.uid,scoredPolicy).optional&&
        (input.source==='FJ'||input.source==='FG'&&['CHECKLIST_INCIDENT_REVERSAL','CHECKLIST_LATE_COMPENSATION'].includes(row.value.reason)))entry.waived=true;
      if(entry)list.push(entry);
    });
    team.forEach(function(uid){
      var list=entries.get(uid),expected=input.totals.get(uid)||0;
      var sum=list.reduce(function(total,entry){return total+entry.points;},0);
      details.get(uid).push({source:input.source,entries:list,total:expected,
        complete:input.rows!==null&&Math.abs(expected-sum)<0.005});
    });
  });
  return details;
}

function fkPerformanceReferences_(team,fbRows,fcRows,fbRevision,headers,readTime) {
  var refs={occurrence:new Map(),claim:new Map(),training:new Map()};
  var eligible=new Set(team),occurrences=new Map(),claims=new Map(),training=new Map(),batches=[];
  function reference(group,collection,id,key,limit) {
    if(group.size<limit&&typeof id==='string'&&/^[A-Za-z0-9_.@+:%-]{1,180}$/.test(id)&&id!=='.'&&id!=='..')
      group.set(collection+'/'+id,{key:key,id:id});
  }
  (fbRows||[]).forEach(function(row){
    var value=row.value;
    if(eligible.has(value.uid)&&value.category==='PERFORMANCE'&&value.revision===fbRevision&&Number.isFinite(value.points)&&value.points!==0&&
       value.creditScopeId==='html_'+value.activityId)
      reference(training,'htmlTrainings',value.activityId,'training',1000);
  });
  (fcRows||[]).forEach(function(row){
    var value=row.value;
    if(!eligible.has(value.uid)||value.category!=='PERFORMANCE'||!Number.isFinite(value.points)||value.points===0||
       !['FC_OCCURRENCE_ANALYSIS','FC_OCCURRENCE_ACKNOWLEDGEMENT'].includes(value.sourceType))return;
    reference(occurrences,'occurrenceFollowups',value.evidence?.reportId,'occurrence',1000);
    reference(claims,'occurrenceScoreClaims',value.sourceId,'claim',4000);
  });
  function enqueue(project,paths,fieldPaths) {
    var prefix='projects/'+project+'/databases/(default)/documents',entries=Array.from(paths);
    for(var i=0;i<entries.length;i+=400){
      var names=new Map(entries.slice(i,i+400).map(function(entry){return [prefix+'/'+entry[0],entry[1]];}));
      batches.push({names:names,request:{url:'https://firestore.googleapis.com/v1/'+prefix+':batchGet',method:'post',headers:headers,
        muteHttpExceptions:true,contentType:'application/json',payload:JSON.stringify({documents:Array.from(names.keys()),mask:{fieldPaths:fieldPaths},readTime:readTime})}});
    }
  }
  enqueue(fkSetting_('fbProject'),training,['title']);
  enqueue(fkSetting_('fcProject'),[...occurrences,...claims],['origin','formId','sequence','categorySequence','uid','createdAt']);
  if(!batches.length)return refs;
  try {
    var responses=fkBatchReads_(batches.map(function(batch){return batch.request;}));
    batches.forEach(function(batch,index){
      var response=responses[index];
      if(response.getResponseCode()!==200)return;
      var rows=JSON.parse(response.getContentText());
      if(!Array.isArray(rows))return;
      rows.forEach(function(row){
        var doc=row.found,target=batch.names.get(doc?.name);
        if(!target)return;
        var value=decodeFirestoreFields_(doc.fields||{});
        if(target.key!=='training')refs[target.key].set(target.id,value);
        else if(typeof value.title==='string'&&value.title.trim())refs.training.set(target.id,value.title.trim().slice(0,180));
      });
    });
  }catch{console.warn('FK_PERFORMANCE_REFERENCES_UNAVAILABLE');}
  return refs;
}

// Count document reads in the existing responses. No extra Firestore requests.
// This is not a billing counter (index entries and other clients are excluded).
var fkSlotMeter_=null;
function fkBatchReads_(requests){
  var responses=UrlFetchApp.fetchAll(requests);
  if(fkSlotMeter_)try{
    requests.forEach(function(request,i){
      var project=request.url.split('/projects/')[1].split('/')[0];
      var station=['FA','FB','FC','FE','FG','FJ','FK'].find(function(id){
        return fkSetting_(id.toLowerCase()+'Project')===project;
      });
      if(!station)throw Error('FK_METER_PROJECT');
      var n=1;
      if(request.url.endsWith(':batchGet'))n=JSON.parse(request.payload).documents.length;
      if(request.url.endsWith(':runQuery')){
        var rows=JSON.parse(responses[i].getContentText());
        n=Math.max(1,rows.filter(function(row){return !!row.document;}).length);
      }
      fkSlotMeter_.reads[station]=(fkSlotMeter_.reads[station]||0)+n;
    });
  }catch(_){fkSlotMeter_.partial=true;}
  return responses;
}

// Only the signed FK cron calls this. Reuse confirmed snapshots without
// starting extra source processing jobs. All publication checks still apply.
function fkScheduledPublication_(slot){
  var when=new Date(slot),age=Date.now()-slot;
  if(!Number.isSafeInteger(slot)||slot%60000!==0||when.getUTCMinutes()!==30||
     ![3,15,21].includes(when.getUTCHours())||age<0||age>30*60000)
    throw Error('FK_SLOT_INVALID');
  var lock=LockService.getUserLock();
  if(!lock.tryLock(10000))throw Error('FK_PERFORMANCE_SYNC_BUSY');
  try{
    var props=PropertiesService.getScriptProperties();
    if(Number(props.getProperty('FK_LAST_SCHEDULED_SLOT')||0)>=slot||
       Number(props.getProperty('FK_PERFORMANCE_UPDATED_AT')||0)>=slot)
      return {code:'FK_PERFORMANCE_ALREADY_CURRENT'};
    // Never re-run a large read after an ambiguous timeout or a failed source.
    props.setProperty('FK_LAST_SCHEDULED_SLOT',String(slot));
    fkSlotMeter_={slot:slot,reads:{},writes:0,partial:false,code:'FAILED'};
    var result=consolidateTeamPerformance_(true,Date.now(),true);
    fkSlotMeter_.code=result.code;
    return result;
  }catch(error){
    fkRecordSyncFailure_(error);
    throw error;
  }finally{
    if(fkSlotMeter_){
      try{
        var summary=JSON.stringify(fkSlotMeter_);
        console.log(summary);
        props.setProperty('FK_SLOT_USAGE_'+(Math.floor(slot/21600000)%28),summary);
      }catch(_){}
      fkSlotMeter_=null;
    }
    lock.releaseLock();
  }
}

function refreshTeamPerformance_(idToken) {
  if (!authorizeFaUser_(idToken).administrator) throw new Error('FK_AUTH_DENIED');
  return syncTeamPerformance_(true);
}

function syncTeamPerformance_(fixed) {
  // The web app runs as its deploying owner. Keep the HMAC replay lock independent.
  var lock = LockService.getUserLock();
  if (!lock.tryLock(0)) throw new Error('FK_PERFORMANCE_SYNC_BUSY');
  try { return consolidateTeamPerformance_(false,undefined,fixed); }
  finally { lock.releaseLock(); }
}

function fkRankingCheckState_(){
  try{return JSON.parse(PropertiesService.getScriptProperties().getProperty('FK_RANKING_CHECK')||'{}');}
  catch(_){return {};}
}

function fkRecordRankingCheck_(stage,sources,centralFrom){
  try{
    var properties=PropertiesService.getScriptProperties(),previous=fkRankingCheckState_();
    properties.setProperty('FK_RANKING_CHECK',JSON.stringify({checkedAt:Date.now(),stage:stage,centralScoringFrom:centralFrom??null,
      rosterPolicy:FK_ROSTER_POLICY_,occurrenceRegistrationPolicy:FK_OCCURRENCE_MONTHLY_POLICY_,
      pending:sources||previous.pending||{}}));
  }catch(_){console.warn('FK_RANKING_MONITOR_WRITE_FAILED');}
}

function fkRankingBatchSamples_(ledgers,team,previous,cutoff,samples){
  var eligible=new Set(team);
  ledgers.forEach(function(ledger){
    if(!ledger.rows||!previous)return;
    var observed=ledger.rows.flatMap(function(row){
      var at=fkScoreDate_(row.sourceCommittedAt);
      return eligible.has(row.value.uid)&&Number.isFinite(row.value.delta??row.value.points)&&at>previous&&at<=cutoff?[at]:[];
    });
    if(observed.length)samples[ledger.source]={count:observed.length,oldestAt:Math.min.apply(null,observed),
      newestAt:Math.max.apply(null,observed),batch:cutoff};
  });
  return samples;
}

// Read small commit markers at the same consistent time as the ensuing rebuild.
// Corrections and reversals change the marker even when the net total is zero.
function fkScoresChanged_(previous,cutoff) {
  if(fkOccurrenceMonth_(previous)!==fkOccurrenceMonth_(cutoff))return true;
  var readTime=new Date(cutoff).toISOString();
  var sources=[
    [fkSetting_('fbProject'),['fbPerformanceReference/team']],
    [fkSetting_('fcProject'),['fcPerformanceReference/team','rankingSignals/current']],
    [fkSetting_('feProject'),['fePerformanceReference/current','rankingSignals/current']],
    [fkSetting_('fgProject'),['rankingSignals/current']],
    [fkSetting_('fjProject'),['rankingSignals/current']],
    [fkSetting_('fkProject'),['rankingSignals/current']]
  ];
  var writer=getFkSnapshotAccessToken_();
  var runtimeUrl='https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+
    '/databases/(default)/documents/functionalPerformanceRuntime/current?readTime='+encodeURIComponent(readTime);
  var runtimeResult=UrlFetchApp.fetch(runtimeUrl,{headers:{Authorization:'Bearer '+writer},muteHttpExceptions:true});
  if(runtimeResult.getResponseCode()===404)return true;
  if(runtimeResult.getResponseCode()!==200)throw Error('FK_SCORE_SIGNAL_UNAVAILABLE_RUNTIME');
  var runtime=decodeFirestoreFields_(JSON.parse(runtimeResult.getContentText()).fields||{});
  if((runtime.centralScoringFrom??null)!==fkCentralScoringFrom_(cutoff))return true;
  if(runtime.centralScoringFrom?runtime.feScoringPolicy!=='CENTRAL_FE_V1'||runtime.ffScoringPolicy!=='CENTRAL_FF_V1':
     runtime.vaccinationHistoryPointsPerPerson!==1||runtime.proofPointsPerTheme!==1)return true;
  if(runtime.rosterPolicy!==FK_ROSTER_POLICY_||runtime.occurrenceRegistrationPolicy!==FK_OCCURRENCE_MONTHLY_POLICY_||!runtime.publishedAt)return true;
  var reader=getFkSnapshotAccessToken_(fkSetting_('reader'));
  function request(root,method,body,access) {
    return {url:'https://firestore.googleapis.com/v1/'+root+':'+method,method:'post',
      headers:{Authorization:'Bearer '+access},contentType:'application/json',muteHttpExceptions:true,
      payload:JSON.stringify(Object.assign({readTime:readTime},body))};
  }
  var probes=sources.map(function(source){
    var root='projects/'+source[0]+'/databases/(default)/documents';
    return request(root,'batchGet',{documents:source[1].map(function(path){return root+'/'+path;}),
      mask:{fieldPaths:['updatedAt']}},source[0]===fkSetting_('fkProject')?writer:reader);
  });
  ['functionalScoringRules','functionalContributionTotals','functionalContributionScores'].forEach(function(collection){
    probes.push(request('projects/'+fkSetting_('fkProject')+'/databases/(default)/documents','runQuery',{structuredQuery:{
      from:[{collectionId:collection}],select:{fields:[{fieldPath:'__name__'}]},limit:1,
      orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'}],
      where:{fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN',value:{timestampValue:new Date(previous).toISOString()}}}
    }},reader));
  });
  // Older producers already timestamp their confirmed ledger entries.
  [[fkSetting_('fcProject'),'qmentumScoreEvents'],[fkSetting_('fgProject'),'fgPerformanceLedger'],
    [fkSetting_('fcProject'),'occurrenceAudit'],[fkSetting_('fcProject'),'occurrenceRegistrationReviews','updatedAt'],
    [fkSetting_('fcProject'),'occurrenceRegistrationExceptions','updatedAt']].forEach(function(source){
    var field=source[2]||'createdAt';
    probes.push(request('projects/'+source[0]+'/databases/(default)/documents','runQuery',{structuredQuery:{
      from:[{collectionId:source[1]}],select:{fields:[{fieldPath:'__name__'}]},limit:1,
      orderBy:[{field:{fieldPath:field},direction:'ASCENDING'}],
      where:{fieldFilter:{field:{fieldPath:field},op:'GREATER_THAN',value:{timestampValue:new Date(previous).toISOString()}}}
    }},reader));
  });
  // The vaccination service writes updatedAt as integer milliseconds.
  probes.push(request('projects/'+fkSetting_('feProject')+'/databases/(default)/documents','runQuery',{structuredQuery:{
    from:[{collectionId:'occupationalVaccinations'}],select:{fields:[{fieldPath:'__name__'}]},limit:1,
    orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'}],
    where:{fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN',value:{integerValue:String(previous)}}}
  }},reader));
  var changed=false,pending={};
  function mark(module,at){
    changed=true;
    if(Number.isFinite(at))pending[module]=Math.min(at,pending[module]??at);
  }
  var modules=['FB','FC','FE','FG','FJ','FK','FK','FK','FK','FC','FG','FC','FC','FC','FE'];
  var labels=['FB','FC','FE','FG','FJ','FK','RULES','TOTALS','GRADES','QMENTUM','CHECKLIST','OCCURRENCE_AUDIT','OCCURRENCE_REVIEW','OCCURRENCE_EXCEPTION','VACCINATION_HISTORY'];
  UrlFetchApp.fetchAll(probes).forEach(function(response,index){
    if(response.getResponseCode()!==200)
      throw Error('FK_SCORE_SIGNAL_UNAVAILABLE_'+labels[index]+(response.getResponseCode()===403?'_FORBIDDEN':''));
    var rows=JSON.parse(response.getContentText());
    if(!Array.isArray(rows)||!rows.length)throw Error('FK_SCORE_SIGNAL_INVALID');
    if(index<sources.length && rows.length!==sources[index][1].length)throw Error('FK_SCORE_SIGNAL_INVALID');
    rows.forEach(function(row){
      if(row.error)throw Error('FK_SCORE_SIGNAL_UNAVAILABLE');
      if(index>=sources.length){
        if(row.document)mark(modules[index],Date.parse(row.document.updateTime||row.document.createTime));
        else if(!row.readTime)throw Error('FK_SCORE_SIGNAL_INVALID');
      }else if(row.found){
        var at=Date.parse(row.found.updateTime);
        if(!Number.isFinite(at))throw Error('FK_SCORE_SIGNAL_INVALID');
        if(at>previous)mark(modules[index],at);
      }else if(!row.missing || !row.missing.endsWith('/rankingSignals/current'))throw Error('FK_SCORE_SIGNAL_INVALID');
    });
  });
  fkRecordRankingCheck_(changed?'waiting':'ok',pending,runtime.centralScoringFrom);
  return changed;
}

// Only a permitted, uncached ranking request reaches FB. The response has no participant data.
function fkPerformanceRequest_(station){
  var props=PropertiesService.getScriptProperties(),url=props.getProperty(station+'_DEMAND_URL'),key=props.getProperty(station+'_DEMAND_KEY');
  if(!['FB','FC'].includes(station)||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url||'')||
     !/^[a-f0-9]{64}$/.test(key||''))throw Error('FK_'+station+'_DEMAND_CONFIG');
  var at=Date.now(),nonce=Utilities.getUuid();
  var message=[station+'_PERFORMANCE_V1','FK',at,nonce].join('|');
  var signature=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(message,key,Utilities.Charset.UTF_8)).replace(/=+$/,'');
  return {url:url+(station==='FC'?'?action=fc-performance-v1':''),method:'post',contentType:'application/json',muteHttpExceptions:true,
    payload:JSON.stringify({at:at,caller:'FK',nonce:nonce,signature:signature})};
}

// Mirror the FB producer's two folder gates. A pause preserves only an
// already confirmed publication. The rebuild still verifies revision and roster.
function fkFbPaused_(){
  var docs=fkReadScoreDocuments_(fkSetting_('fbProject'),
    ['runtimePolicy/folders','htmlTrainingSettings/folders','fbPerformanceReference/team','fbPerformanceRuntime/current'],
    ['disabled','revision','schemaVersion','version','status','confirmedAt','eligibleCount','enabled','projectId','mode'],
    getFkSnapshotAccessToken_(fkSetting_('reader')),new Date().toISOString());
  var policy=docs.get('runtimePolicy/folders'),training=docs.get('htmlTrainingSettings/folders');
  function valid(list){return Array.isArray(list)&&list.every(function(id){return typeof id==='string'&&id.length>0;});}
  if(policy&&(policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||!valid(policy.disabled))||
    training&&(!Number.isSafeInteger(training.version)||training.version<0||!valid(training.disabled)))
    throw Error('FK_FB_FOLDER_POLICY_INVALID');
  var paused=policy?.disabled.some(function(id){
    return ['desempenho','desempenho/fb','gestao'].includes(id)||id.indexOf('gestao/')===0;
  })||training?.disabled.length>0;
  if(!paused)return false;
  var ref=docs.get('fbPerformanceReference/team'),runtime=docs.get('fbPerformanceRuntime/current');
  if(!runtime?.enabled||runtime.enabled!==true||runtime.projectId!==fkSetting_('fbProject')||runtime.mode!=='FB_ONLY'||
     ref?.status!=='CONFIRMED'||!Number.isSafeInteger(ref.revision)||ref.revision<1||
     !Number.isSafeInteger(ref.eligibleCount)||ref.eligibleCount<0||!Number.isSafeInteger(ref.confirmedAt)||ref.confirmedAt<=0||ref.confirmedAt>Date.now())
    throw Error('FK_PERFORMANCE_FB_PENDING');
  return true;
}

function fkRefreshSources_(){
  var stations=fkFbPaused_()?['FC']:['FB','FC'],results=UrlFetchApp.fetchAll(stations.map(fkPerformanceRequest_));
  stations.forEach(function(station,i){
    if(results[i]?.getResponseCode()!==200||JSON.parse(results[i].getContentText()).code!==station+'_CONFIRMED')
      throw Error('FK_PERFORMANCE_'+station+'_PENDING');
  });
  return Date.now();
}

// Keep the last failure private. Never persist raw messages, URLs, payloads or identities.
function fkRecordSyncFailure_(error){
  try{
    var message=String(error?.message||''),code=/^FK_[A-Z0-9_]{2,70}$/.test(message)?message:
      /quota|too many times|limit exceeded/i.test(message)?'SERVICE_LIMIT':
      /permission|authorized/i.test(message)?'SERVICE_ACCESS':'UNEXPECTED';
    var frames=String(error?.stack||'').match(/(?:Gateway|Código|Code)(?:\.gs)?:\d+/g)||[];
    var lines=frames.slice(0,5).map(function(frame){return frame.split(':').pop();}).join(',');
    var props=PropertiesService.getScriptProperties(),key='FK_LAST_ERROR_DIAGNOSTIC';
    var stamp=code+'|'+lines+'|'+Math.floor(Date.now()/300000);
    if(props.getProperty(key)===stamp)return;
    var project=fkSetting_('fkProject'),root='projects/'+project+'/databases/(default)/documents';
    var doc={name:root+'/functionalPerformanceRuntime/lastFailure',fields:{code:{stringValue:code},lines:{stringValue:lines}}};
    var result=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/'+root+':commit',{method:'post',
      headers:{Authorization:'Bearer '+getFkSnapshotAccessToken_()},contentType:'application/json',muteHttpExceptions:true,
      payload:JSON.stringify({writes:[{update:doc,updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}]}]})});
    if(result.getResponseCode()===200)props.setProperty(key,stamp);
  }catch(_){/* A failed diagnostic must not mask the original error. */}
}

function syncChangedScores_() {
  // Only coalesce requests whose confirmed snapshot covers the time of arrival.
  var requested=Date.now(),lock=LockService.getUserLock();
  if(!lock.tryLock(10000))throw new Error('FK_PERFORMANCE_SYNC_BUSY');
  try {
    var previous=Number(PropertiesService.getScriptProperties().getProperty('FK_PERFORMANCE_UPDATED_AT')||0);
    var state=fkRankingCheckState_();
    if(previous>=requested&&state.stage==='ok')return {code:'FK_PERFORMANCE_ALREADY_CURRENT'};
    var cutoff=fkRefreshSources_();
    // Recover missed signals and roster changes on first use after a day.
    if(!previous||cutoff-previous>=86400000)return consolidateTeamPerformance_(true,cutoff);
    if(previous>=cutoff || (previous>0 && !fkScoresChanged_(previous,cutoff)))
      return {code:'FK_PERFORMANCE_ALREADY_CURRENT'};
    return consolidateTeamPerformance_(true,cutoff);
  } catch(error){
    fkRecordRankingCheck_('error');
    fkRecordSyncFailure_(error);
    throw error;
  } finally {lock.releaseLock();}
}

// FI can retrieve a named document, but cannot enumerate FK collections.
function fkFixedInput_(cutoff,writer){
  var spec=[
    ['functionalScoringRules',['points','updatedAt','version','revisions'],3200],
    ['functionalContributionScores',['uid','cents','title','source','activityAt','updatedAt'],4000],
    ['functionalContributionTotals',['uid','cents','updatedAt'],400]
  ];
  var root='projects/'+fkSetting_('fkProject')+'/databases/(default)/documents';
  var results=fkBatchReads_(spec.map(function(item){
    return {url:'https://firestore.googleapis.com/v1/'+root+':runQuery',method:'post',
      contentType:'application/json',headers:{Authorization:'Bearer '+writer},muteHttpExceptions:true,
      payload:JSON.stringify({readTime:new Date(cutoff).toISOString(),structuredQuery:{
        from:[{collectionId:item[0]}],select:{fields:item[1].map(function(fieldPath){return {fieldPath:fieldPath};})},limit:item[2]+1
      }})};
  })).map(function(response,i){
    if(response.getResponseCode()!==200)throw Error('FK_FIXED_SOURCE_INVALID');
    var rows=JSON.parse(response.getContentText());
    if(!Array.isArray(rows)||!rows.length||rows.some(function(r){return r.error||!r.document&&!r.readTime;}))throw Error('FK_FIXED_SOURCE_INVALID');
    var values=rows.filter(function(r){return r.document;}).map(function(r){
      var row=decodeFirestoreFields_(r.document.fields||{});
      if(i===0)row.id=r.document.name.split('/').pop();
      if(i===1&&typeof row.updatedAt==='string')row.updatedAt=Date.parse(row.updatedAt);
      return row;
    });
    if(values.length>spec[i][2])throw Error('FK_FIXED_SOURCE_LIMIT');
    return values;
  });
  var packed=JSON.stringify({catalog:results[0],entries:results[1],totals:results[2]});
  if(Utilities.newBlob(packed).getBytes().length>950000)throw Error('FK_FIXED_SOURCE_LIMIT');
  return {update:{name:root+'/functionalPerformanceRuntime/fixed-input',fields:toFirestoreFields_({cutoff:cutoff,packed:packed})}};
}

function consolidateTeamPerformance_(confirmed,cutoff,fixed) {
  var lastRun = Number(PropertiesService.getScriptProperties().getProperty('FK_PERFORMANCE_UPDATED_AT') || 0);
  if (!confirmed && Date.now() - lastRun < 50 * 60 * 1000) return {code:'FK_PERFORMANCE_ALREADY_CURRENT'};
  if(!cutoff)cutoff=fkRefreshSources_();
  var token = getFkSnapshotAccessToken_(fkSetting_('reader'));
  var headers = {Authorization:'Bearer ' + token};
  var readTime = new Date(cutoff).toISOString();
  var sources = [
    [fkSetting_('fbProject'),'fbPerformance','total','current','team'],
    [fkSetting_('fcProject'),'fcPerformance','performanceTotal','state','team'],
    [fkSetting_('feProject'),'fePerformance','total','current','current'],
    [fkSetting_('fgProject'),'fgPerformance','points','state',null],
    [fkSetting_('fjProject'),'fjPerformance','total',null,null]
  ];
  var requests = [];
  function base(project) {
    return 'https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents';
  }
  function queryRequest(project, collection, fields, extra) {
    return {url:base(project)+':runQuery',method:'post',headers:headers,muteHttpExceptions:true,contentType:'application/json',
      payload:JSON.stringify({readTime:readTime,structuredQuery:Object.assign({from:[{collectionId:collection}],select:{fields:fields.map(function(fieldPath){return {fieldPath:fieldPath};})},limit:401},extra)})};
  }
  function query(project, collection, fields, extra) {
    return requests.push(queryRequest(project,collection,fields,extra))-1;
  }
  function metadata(project, path) {
    requests.push({url:base(project)+'/'+path+'?readTime='+encodeURIComponent(readTime),method:'get',headers:headers,muteHttpExceptions:true});
    return requests.length-1;
  }
  query(fkSetting_('faProject'),'users',['uid','email','active','access','createdAt']);
  query(fkSetting_('faProject'),'userCategories',['uid','email','schemaVersion','identityStatus','memberCategories']);
  var inputs = sources.map(function(source){
    var project=source[0], prefix=source[1], rows=requests.length;
    query(project,prefix+'Summaries',['uid',source[2],'revision','status','performanceRevision']);
    return {project:project, field:source[2], rows:rows, totals:new Map(),
      runtime:source[3]?metadata(project,prefix+'Runtime/'+source[3]):null,
      reference:source[4]?metadata(project,prefix+'Reference/'+source[4]):null};
  });
  var feAwards=requests.length;
  query(sources[2][0],'fePerformanceAwards',['uid','survey','cycle','category','points','createdAt'],{limit:2001});
  var fkWriter=getFkSnapshotAccessToken_();
  var fkSurveyAwards=requests.length;
  var fkAwardRequest=queryRequest(fkSetting_('fkProject'),'functionalPerformanceAwards',
    ['uid','survey','cycle','category','points'],{limit:2001});
  requests.push(fkAwardRequest);
  var performanceFilter={fieldFilter:{field:{fieldPath:'category'},op:'EQUAL',value:{stringValue:'PERFORMANCE'}}};
  var ledgerInputs=[
    query(sources[0][0],'fbPerformanceAwards',['uid','activityId','creditScopeId','category','modality','points','revision','updatedAt',
      'scoredAt','maxScore','contributionPath','contributionIndex'],{limit:4001,where:performanceFilter}),
    query(sources[1][0],'fcPerformanceAwards',['uid','category','sourceType','sourceId','modality','points','updatedAt',
      'evidence.reportId','evidence.formId','evidence.indicatorId'],{limit:4001,where:performanceFilter}),
    feAwards,
    query(sources[3][0],'fgPerformanceLedger',['uid','day','delta','reason','rule','ruleVersion','createdAt','signatureId'],{limit:4001}),
    query(sources[4][0],'fjPerformanceLedger',['uid','date','day','type','points','createdAt','eventVersion','rule','ruleVersion','scoredAt'],{limit:4001})
  ];
  var indicatorInput=query(sources[1][0],'qmentumScoreEvents',['uid','recipientUids','rule','reference','createdAt'],{limit:4001});
  var professionalProofs=query(sources[1][0],'professionalRegistrationFiles',['uid','digest','status','uploadedAt'],{
    limit:4001,where:{fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:{stringValue:'STORED'}}}
  });
  var vaccinationHistory=query(sources[2][0],'occupationalVaccinations',['uid','year','version','createdAt'],{limit:4001});
  var vaccinationProofs=query(sources[2][0],'feVaccinationProofs',['uid','digest','uploadedAt'],{limit:4001});
  var auditFields=['uid','reportId','formId','anonymous','createdAt'];
  var auditQuery={limit:501,where:{fieldFilter:{field:{fieldPath:'createdAt'},op:'GREATER_THAN_OR_EQUAL',
    value:{timestampValue:FK_OCCURRENCE_MONTHLY_FROM_}}},orderBy:[{field:{fieldPath:'createdAt'},direction:'ASCENDING'},
    {field:{fieldPath:'__name__'},direction:'ASCENDING'}]};
  var occurrenceAudits=query(sources[1][0],'occurrenceAudit',auditFields,auditQuery);
  var occurrenceReviews=query(sources[1][0],'occurrenceRegistrationReviews',['status','updatedAt'],{limit:15001});
  var occurrenceExceptions=query(sources[1][0],'occurrenceRegistrationExceptions',['reportId','uid','month','updatedAt'],{limit:501});
  var responses=fkBatchReads_(requests);
  function read(index) {
    if(index===null)return null;
    if(responses[index].getResponseCode()!==200)throw new Error('FK_PERFORMANCE_SOURCE_UNAVAILABLE');
    return JSON.parse(responses[index].getContentText());
  }
  function records(index,maximum) {
    var result=read(index);
    if(!Array.isArray(result)||result.some(function(row){return row.error;}))throw new Error('FK_PERFORMANCE_SOURCE_INVALID');
    var rows=result.filter(function(row){return row.document;}).map(function(row){
      return {id:row.document.name.split('/').pop(),value:decodeFirestoreFields_(row.document.fields||{}),createdAt:row.document.createTime,sourceCommittedAt:row.document.updateTime};
    });
    if(rows.length>(maximum||400))throw new Error('FK_PERFORMANCE_SOURCE_LIMIT');
    return rows;
  }
  function fields(index){var doc=read(index);return doc?decodeFirestoreFields_(doc.fields||{}):null;}
  function optionalRows(index,maximum){
    try{return records(index,maximum);}catch(error){
      console.warn('FK_PERFORMANCE_DETAIL_SOURCE_UNAVAILABLE '+index);
      return null;
    }
  }
  var assignments=new Map(records(1).map(function(row){return [row.id,row.value];}));
  var joinedAt=new Map();
  var groups=new Map(records(0).flatMap(function(row){
    var p=row.value,email=normalizeEmail_(p.email);
    if(p.uid!==row.id||p.active!==true||p.access!==true||!email||fkIsSharedMailbox_(email))return [];
    var group=fkInstitutionalGroup_(assignments.get(sha256Hex_(JSON.stringify(email))),p.uid,email);
    if(group)joinedAt.set(p.uid,fkScoreDate_(p.createdAt));
    return group?[[p.uid,group]]:[];
  }));
  var team=Array.from(groups.keys());
  if(team.length>400)throw new Error('FK_PERFORMANCE_TEAM_LIMIT');
  var totals=new Map(team.map(function(uid){return [uid,0];})),fbRevision,fbEffectiveFrom;
  inputs.forEach(function(input,index){
    var runtime=fields(input.runtime),reference=fields(input.reference),rows=records(input.rows);
    if(runtime&&runtime.projectId!==input.project)throw new Error('FK_PERFORMANCE_SOURCE_INVALID');
    var start=runtime&&runtime.effectiveFrom;
    if(index<=2&&(runtime.enabled!==true||runtime.mode!==['FB_ONLY','FC_ONLY','FE_ONLY'][index]||
       !Number.isFinite(typeof start==='number'?start:Date.parse(start))||Date.parse(readTime)<(typeof start==='number'?start:Date.parse(start))))throw new Error('FK_PERFORMANCE_SOURCE_INACTIVE');
    if(index===0&&(reference.status!=='CONFIRMED'||!Number.isSafeInteger(reference.revision)))throw new Error('FK_PERFORMANCE_FB_PENDING');
    if(index===0){fbRevision=reference.revision;fbEffectiveFrom=typeof start==='number'?start:Date.parse(start);}
    if(index===1&&(runtime.performanceDirty!==false||reference.performanceStatus!=='CONFIRMED'||
       !Number.isSafeInteger(reference.performanceRevision)||runtime.performanceRevision!==reference.performanceRevision))throw new Error('FK_PERFORMANCE_FC_PENDING');
    if(index===3&&(runtime.status!=='ACTIVE'||!['FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2','FG_DAILY_ACKNOWLEDGEMENT_V3'].includes(runtime.rule)))throw new Error('FK_PERFORMANCE_FG_PENDING');
    var seen=new Set();
    rows.forEach(function(row){
      var value=row.value, points=value[input.field];
      if(index===0&&value.revision!==reference.revision||
         index===1&&(value.performanceRevision!==reference.performanceRevision||value.status!=='CONFIRMED'))return;
      if(row.id!==value.uid||!Number.isFinite(points)||seen.has(row.id))throw new Error('FK_PERFORMANCE_SOURCE_INVALID');
      seen.add(row.id);
      if(totals.has(row.id)){
        totals.set(row.id,totals.get(row.id)+points);
        input.totals.set(row.id,points);
      }
    });
    if(index<=2&&(!Number.isSafeInteger(reference.eligibleCount)||seen.size!==reference.eligibleCount))throw new Error('FK_PERFORMANCE_SOURCE_INCOMPLETE');
  });
  var monthlyOccurrenceRows=[],auditPage=records(occurrenceAudits,501),pageNumber=0;
  while(auditPage.length===501){
    monthlyOccurrenceRows.push.apply(monthlyOccurrenceRows,auditPage.slice(0,500));
    if(++pageNumber>=30)throw Error('FK_MONTHLY_OCCURRENCE_SOURCE_LIMIT');
    var previousAudit=auditPage[499],after={before:false,values:[{timestampValue:previousAudit.value.createdAt},
      {referenceValue:'projects/'+sources[1][0]+'/databases/(default)/documents/occurrenceAudit/'+previousAudit.id}]};
    var auditRequest=queryRequest(sources[1][0],'occurrenceAudit',auditFields,Object.assign({},auditQuery,{startAt:after}));
    var auditResponse=responses.push(fkBatchReads_([auditRequest])[0])-1;
    auditPage=records(auditResponse,501);
    if(auditPage[0]?.id===previousAudit.id)throw Error('FK_MONTHLY_OCCURRENCE_CURSOR_INVALID');
  }
  monthlyOccurrenceRows.push.apply(monthlyOccurrenceRows,auditPage);
  var exceptions=records(occurrenceExceptions,500);
  var registeredIds=new Set(monthlyOccurrenceRows.map(function(row){return row.id;}));
  var exceptionPaths=exceptions.filter(function(row){return !registeredIds.has(row.id);}).map(function(row){
    if(!/^[A-Fa-f0-9-]{36}$/.test(row.id))throw Error('FK_MONTHLY_OCCURRENCE_EXCEPTION_INVALID');
    return 'occurrenceAudit/'+row.id;
  });
  var exceptionAudits=fkReadScoreDocuments_(sources[1][0],exceptionPaths,auditFields,token,readTime);
  var exceptionConfig=new Map(exceptions.map(function(row){return [row.id,row.value];}));
  monthlyOccurrenceRows.forEach(function(row){row.exception=exceptionConfig.get(row.id);});
  exceptionPaths.forEach(function(path){
    var value=exceptionAudits.get(path),id=path.slice('occurrenceAudit/'.length);
    if(!value||value.anonymous!==false)throw Error('FK_MONTHLY_OCCURRENCE_EXCEPTION_INVALID');
    monthlyOccurrenceRows.push({id:id,value:value,exception:exceptionConfig.get(id)});
  });
  var surveyRows=records(feAwards,2000);
  var ledgers=ledgerInputs.map(function(queryIndex,index){
    return {source:['FB','FC','FE','FG','FJ'][index],rows:index===2?surveyRows:optionalRows(queryIndex,4000),totals:inputs[index].totals,revision:fbRevision};
  });
  var cutoffMs=Date.parse(readTime),centralFrom=fkCentralScoringFrom_(cutoffMs);
  if(centralFrom){
    fkValidateCentralLedger_(ledgers[1],totals);
    fkValidateCentralLedger_(ledgers[2],totals,function(row){fkSurveyReceipt_(row,cutoffMs);});
  }
  var knownSurveys=new Map(surveyRows.filter(function(row){return row.value.category==='PERFORMANCE';})
    .map(function(row){return [row.id,row];}));
  records(fkSurveyAwards,2000).forEach(function(row){
    var value=row.value;
    if(!totals.has(value.uid)||value.category!=='SURVEYS')return;
    if(centralFrom){
      var earnedAt=fkSurveyReceipt_(row,cutoffMs),prior=knownSurveys.get(row.id);
      // The first server receipt determines the deadline and revision across both channels.
      if(prior&&earnedAt<Date.parse(prior.createdAt)){
        prior.createdAt=row.createdAt;
        prior.value.createdAt=earnedAt;
      }
    }
    if(value.points!==1||
       !['climate','stress','epidemiological'].includes(value.survey)||!/^20\d{2}$/.test(value.cycle)||
       row.id!==[value.uid,value.survey,value.cycle].join('_')||knownSurveys.has(row.id))return;
    var receipt=Object.assign({},row,{value:Object.assign({},value,{category:'PERFORMANCE',createdAt:row.createdAt})});
    knownSurveys.set(row.id,receipt);
    surveyRows.push(receipt);
    var feTotals=ledgers[2].totals;
    feTotals.set(value.uid,(feTotals.get(value.uid)||0)+1);
    totals.set(value.uid,totals.get(value.uid)+1);
  });
  fkAddProofPoints_(ledgers[1],records(professionalProofs,4000),totals,Date.parse(readTime));
  fkAddProofPoints_(ledgers[2],records(vaccinationProofs,4000),totals,Date.parse(readTime));
  fkAddVaccinationHistoryPoints_(ledgers[2],records(vaccinationHistory,4000),totals,Date.parse(readTime));
  records(indicatorInput,4000).forEach(function(row){
    var d=row.value,grouped=Object.hasOwn(FK_TEAM_INDICATOR_RULES_,d.rule),rule=grouped?FK_TEAM_INDICATOR_RULES_[d.rule]:FK_INDICATOR_RULES_[d.rule];
    var members=grouped?d.recipientUids:[d.uid];
    if((!grouped&&!Object.hasOwn(FK_INDICATOR_RULES_,d.rule))||typeof fkScoreDate_(d.createdAt)!=='number'||
      !Array.isArray(members)||!members.length||members.length>240||new Set(members).size!==members.length||
      members.some(function(uid){return typeof uid!=='string'||!uid;})||
      typeof d.reference!=='string'||!/^[-A-Za-z0-9_.]{1,80}$/.test(d.reference))
      throw new Error('FK_INDICATOR_SCORE_INVALID');
    var fc=ledgers[1];
    if(!fc.rows)throw new Error('FK_SCORING_LEDGER_UNAVAILABLE');
    members.forEach(function(uid){
      if(!totals.has(uid))return;
      fc.totals.set(uid,(fc.totals.get(uid)||0)+rule.points);
      totals.set(uid,totals.get(uid)+rule.points);
      fc.rows.push({id:grouped?row.id+'_'+uid:row.id,createdAt:row.createdAt,sourceCommittedAt:row.sourceCommittedAt,value:{
        uid:uid,rule:d.rule,createdAt:d.createdAt,reference:d.reference,
        category:'PERFORMANCE',points:rule.points,sourceType:'QMENTUM_SCORE_EVENT'
      }});
    });
  });
  var fbCredits=ledgers[0].rows;
  if(fbCredits===null){
    // Mandatory credit reconciliation must survive an unavailable or oversized detail ledger.
    var fallback=queryRequest(sources[0][0],'fbPerformanceAwards',['uid','activityId','creditScopeId','category','modality','points','revision'],{
      limit:4001,where:{compositeFilter:{op:'AND',filters:[
        {fieldFilter:{field:{fieldPath:'creditScopeId'},op:'GREATER_THAN_OR_EQUAL',value:{stringValue:'html_'}}},
        {fieldFilter:{field:{fieldPath:'creditScopeId'},op:'LESS_THAN',value:{stringValue:'html_\uf8ff'}}}
      ]}}
    });
    var index=responses.push(fkBatchReads_([fallback])[0])-1;
    fbCredits=records(index,4000);
  }
  var refs=fkPerformanceReferences_(team,ledgers[0].rows,ledgers[1].rows,fbRevision,headers,readTime);
  var checklistPaths=Array.from(new Set((ledgers[3].rows||[]).map(function(row){return row.value.signatureId;})
    .filter(function(id){return /^\d{4}-\d{2}-\d{2}_[a-f0-9]{64}$/.test(id||'');})))
    .map(function(id){return 'checklistSignatures/'+id;});
  try{
    refs.checklist=fkReadScoreDocuments_(sources[3][0],checklistPaths,
      ['date','snapshotValid','acknowledgedAt','signedAt'],token,readTime);
  }catch{console.warn('FK_CHECKLIST_SIGNATURE_TIMES_UNAVAILABLE');}
  var ruleIds=centralFrom?FK_CONSOLIDATED_RULE_IDS_.concat(FK_FE_CENTRAL_RULE_IDS_,FK_FF_CENTRAL_RULE_IDS_,FK_FI_CENTRAL_RULE_IDS_):FK_CONSOLIDATED_RULE_IDS_;
  var rules=fkScoringRevisions_(fkReadScoreDocuments_(fkSetting_('fkProject'),ruleIds.map(function(id){
    return 'functionalScoringRules/'+id;
  }),['points','version','updatedAt','revisions'],fkWriter,readTime),ruleIds);
  fkRestoreFbScoreEvidence_(ledgers[0],totals,rules,token,readTime,fbEffectiveFrom,centralFrom);
  if(centralFrom){
    fkValidateCentralRules_(rules,centralFrom,cutoffMs);
    fkValidateCentralTraining_(ledgers[0],centralFrom,fields(inputs[0].reference).confirmedAt,cutoffMs,totals);
  }
  var grades=fkContributionGrades_(ledgers,totals,fkWriter,readTime);
  if((grades.size||rules.has('document-read')||rules.has('document-exam'))&&!ledgers[0].rows||
    (grades.size||FK_FC_CENTRAL_RULE_IDS_.some(function(id){return rules.has(id);}))&&!ledgers[1].rows||
    (centralFrom||rules.has('check-credit')||rules.has('check-debit'))&&!ledgers[3].rows||
    (centralFrom||rules.has('delay-debit'))&&!ledgers[4].rows)throw new Error('FK_SCORING_LEDGER_UNAVAILABLE');
  fkReconcileScoreRows_(ledgers,refs,rules,grades,totals,centralFrom,cutoffMs);
  var scoredPolicy=fkScoredPolicy_(getFkSnapshotAccessToken_(fkSetting_('reader')));
  if(fkSlotMeter_)fkSlotMeter_.reads.FK=(fkSlotMeter_.reads.FK||0)+1;
  fkAddMonthlyOccurrencePoints_(ledgers[1],monthlyOccurrenceRows,records(occurrenceReviews,15000),totals,joinedAt,Date.parse(readTime),scoredPolicy);
  var credits=fkObligationCredits_(team,ledgers[2].rows,ledgers[0].rows||fbCredits,fbRevision,Date.parse(readTime));
  var detail=fkPerformanceDetails_(team,ledgers,refs,scoredPolicy);
  var maximum=0;
  totals.forEach(function(total,uid){
    var policy=fkParticipation_(uid,scoredPolicy);
    if(policy.disabled||policy.since){
      total=0;
      credits.set(uid,credits.get(uid).filter(function(credit){return !policy.disabled&&credit.earnedAt>policy.since;}));
      detail.get(uid).forEach(function(section){
        section.entries=section.entries.filter(function(entry){return !policy.disabled&&(!policy.optional||entry.points>0&&!entry.waived)&&(Number(entry.when)||Date.parse(entry.when))>policy.since;});
        section.total=section.entries.reduce(function(sum,item){return sum+item.points;},0);
        total+=section.total;
      });
      totals.set(uid,Number(total.toFixed(6)));
    }
    if(!policy.disabled&&!fkPrivateActivityScore_(uid)&&groups.get(uid)==='team')maximum=Math.max(maximum,total);
  });
  var last=PropertiesService.getScriptProperties();
  var updatedAt=Date.parse(readTime);
  if(updatedAt<=Number(last.getProperty('FK_PERFORMANCE_UPDATED_AT')||0))return {code:'FK_PERFORMANCE_ALREADY_CURRENT'};
  var root='projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/';
  var batches=[],writes=[],batchSize=0,publish=[],groupRows={team:[],resident:[],substitute:[]};
  function addWrites(group){
    var size=JSON.stringify(group).length;
    if(writes.length&&(writes.length+group.length>400||batchSize+size>2000000)){
      batches.push(writes);writes=[];batchSize=0;
    }
    writes.push.apply(writes,group);batchSize+=size;
  }
  team.forEach(function(uid){
    var exempt=fkParticipation_(uid,scoredPolicy).disabled;
    var total=totals.get(uid);
    var institutionalGroup=groups.get(uid);
    var detailPath=root+'functionalPerformanceDetails/'+uid;
    var detailRecord={uid:uid,updatedAt:updatedAt,sections:detail.get(uid)};
    var records=detailRecord.sections.find(function(section){return section.source==='FC';});
    var occurrencePoints=records.entries.reduce(function(sum,entry){
      return entry.occurrenceMonth?sum+entry.points:sum;
    },0);
    var summary={uid:uid,institutionalGroup:institutionalGroup,total:total,updatedAt:updatedAt,obligationCredits:credits.get(uid)};
    if(!exempt)groupRows[institutionalGroup].push({...summary});
    if(centralFrom)summary.centralScoringFrom=centralFrom;
    if(records.complete)summary.occurrencePoints=Number(occurrencePoints.toFixed(6));
    if(institutionalGroup==='team')summary.percentage=maximum>0?Math.max(0,Math.min(100,Math.round(total/maximum*100))):0;
    publish.push({update:{name:root+'functionalPerformance/'+uid,fields:toFirestoreFields_(summary)}});
    var activitySections=detailRecord.sections.map(function(section){return {source:section.source,entries:section.entries.map(function(entry){
      var safe={label:section.source==='FB'&&entry.reference?entry.label+' · '+entry.reference:entry.label,
        points:entry.points,when:entry.when??null};
      if(entry.credit)safe.credit=entry.credit;
      if(entry.ruleId){safe.ruleId=entry.ruleId;safe.ruleVersion=entry.ruleVersion;}
      if(entry.occurrenceMonth){safe.occurrenceMonth=entry.occurrenceMonth;safe.occurrenceCount=entry.occurrenceCount;}
      return safe;
    })};});
    var activityPath=root+'functionalActivityDetails/'+uid;
    var activityRecord={updatedAt:updatedAt,sections:activitySections};
    if(JSON.stringify(activityRecord).length>180000){
      var pageCount=0;
      activitySections.forEach(function(section){
        for(var index=0;index<section.entries.length;index+=200){
          addWrites([{update:{name:activityPath+'/pages/'+pageCount++,
            fields:toFirestoreFields_({updatedAt:updatedAt,source:section.source,entries:section.entries.slice(index,index+200)})}}]);
        }
      });
      if(pageCount>100)throw Error('FK_ACTIVITY_PUBLICATION_LIMIT');
      activityRecord.sections=[];
      activityRecord.pageCount=pageCount;
    }
    addWrites([{update:{name:activityPath,fields:toFirestoreFields_(activityRecord)}}]);
    if(institutionalGroup!=='team')return;
    var detailFields=toFirestoreFields_(detailRecord);
    if(JSON.stringify(detailFields).length>280000){
      var pageCount=0;
      detailRecord.sections=detailRecord.sections.map(function(section){
        for(var begin=0;begin<section.entries.length;begin+=200){
          addWrites([{update:{name:detailPath+'/pages/'+updatedAt+'-'+pageCount++,
            fields:toFirestoreFields_({uid:uid,updatedAt:updatedAt,source:section.source,entries:section.entries.slice(begin,begin+200)})}}]);
        }
        return {source:section.source,total:section.total,complete:section.complete,entries:[]};
      });
      detailRecord.pageCount=pageCount;
      detailFields=toFirestoreFields_(detailRecord);
    }
    addWrites([{update:{name:detailPath,fields:detailFields}}]);
  });
  var samples={};
  try{samples=JSON.parse(last.getProperty('FK_RANKING_BATCH_SAMPLES')||'{}');}catch(_){}
  fkRankingBatchSamples_(ledgers,team,lastRun,updatedAt,samples);
  // Older modules retain the timestamp of their last measured batch.
  var estimatedCommitAt=Date.now();
  Object.keys(samples).forEach(function(module){
    if(samples[module].batch===updatedAt)samples[module].estimatedCommitAt=estimatedCommitAt;
  });
  if(fixed)publish.push(fkFixedInput_(updatedAt,fkWriter));
  // Publish the group summaries and their access watermark in a single commit.
  var packedGroups={},packedBytes=0;
  Object.keys(groupRows).forEach(function(group){
    var rows=groupRows[group],packed=JSON.stringify(rows);
    var bytes=Utilities.newBlob(packed).getBytes().length;
    if(rows.length<=400&&packedBytes+bytes<500000){
      packedGroups[group+'Rows']=packed;packedBytes+=bytes;
    }
  });
  publish.push({update:{name:root+'functionalPerformanceRuntime/current',fields:toFirestoreFields_({updatedAt:updatedAt,
    ...packedGroups,...(centralFrom?
      {centralScoringFrom:centralFrom,feScoringPolicy:'CENTRAL_FE_V1',ffScoringPolicy:'CENTRAL_FF_V1'}:
      {vaccinationHistoryPointsPerPerson:1,proofPointsPerTheme:1}),rosterPolicy:FK_ROSTER_POLICY_,occurrenceRegistrationPolicy:FK_OCCURRENCE_MONTHLY_POLICY_,rankingSamples:samples})},
    updateTransforms:[{fieldPath:'publishedAt',setToServerValue:'REQUEST_TIME'}]});
  if(Utilities.newBlob(JSON.stringify({writes:publish})).getBytes().length>8000000)
    throw Error('FK_PERFORMANCE_PUBLICATION_LIMIT');
  if(writes.length)batches.push(writes);
  batches.push(publish);
  var writerHeaders={Authorization:'Bearer '+fkWriter};
  batches.forEach(function(batch){
    var result=UrlFetchApp.fetch(base(fkSetting_('fkProject'))+':commit',{method:'post',headers:writerHeaders,contentType:'application/json',
      payload:JSON.stringify({writes:batch}),muteHttpExceptions:true});
    if(result.getResponseCode()!==200)throw new Error('FK_PERFORMANCE_WRITE_FAILED');
    if(fkSlotMeter_)fkSlotMeter_.writes+=batch.length;
    if(batch===publish){
      try{
        var committedAt=Date.parse(JSON.parse(result.getContentText()).commitTime);
        if(Number.isFinite(committedAt))Object.values(samples).forEach(function(sample){
          if(sample.batch===updatedAt)sample.committedAt=committedAt;
        });
      }catch(_){}
    }
  });
  last.setProperty('FK_PERFORMANCE_UPDATED_AT',String(updatedAt));
  try{last.setProperty('FK_RANKING_BATCH_SAMPLES',JSON.stringify(samples));}catch(_){}
  fkRecordRankingCheck_('ok',{},centralFrom);
  return {code:'FK_PERFORMANCE_SYNCED',members:team.length};
}

/** The functional user can read only their own dosimetry; administrators may inspect a selected member. */
function functionalDosimetry_(idToken,input){
 if(!input||Object.keys(input).length!==3||input.operation!=='GET'||!Object.prototype.hasOwnProperty.call(input,'subjectUid')||!Object.prototype.hasOwnProperty.call(input,'year')||
   typeof input.subjectUid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(input.subjectUid||'')||!Number.isInteger(input.year)||input.year<2025||input.year>2099)throw new Error('FK_DOSIMETRY_INPUT_INVALID');
 function authorize(){
  // The FA batch verifies the live profile and its linked institutional group.
  var access=authorizeFaUser_(idToken,true),email=access.email;
  if(!access.administrator){
   if(access.uid!==input.subjectUid||!['team','resident','substitute'].includes(access.affiliation)||
      !email||fkIsSharedMailbox_(email))throw new Error('FK_AUTH_DENIED');
  }else if(access.uid!==input.subjectUid){
   var subject=readFaDocument_(idToken,'users/'+input.subjectUid);
   email=normalizeEmail_(subject&&subject.email);
   if(!subject||subject.uid!==input.subjectUid||!email||subject.active!==true||subject.access!==true)throw new Error('FK_TEAM_MEMBER_DENIED');
   var assignment=readFaDocument_(idToken,'userCategories/'+sha256Hex_(JSON.stringify(email)));
   if(!isEffectiveAssignment_(assignment,input.subjectUid,email))throw new Error('FK_TEAM_MEMBER_DENIED');
  }
  assertFunctionalFolderEnabled_(access,'funcional/biosseguranca/dosimetria');
  return {actor:access,email:email};}
 var authorized=authorize(),root='projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/';
 var response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/'+root+'occupationalDosimetry/'+input.subjectUid+'_'+input.year,{method:'get',headers:{Authorization:'Bearer '+getFkSnapshotAccessToken_()},muteHttpExceptions:true});
 if(response.getResponseCode()!==200&&response.getResponseCode()!==404)throw new Error('FK_DOSIMETRY_UNAVAILABLE');
 var record=response.getResponseCode()===200?decodeFirestoreFields_(JSON.parse(response.getContentText()).fields||{}):null;
 if(record&&(record.uid!==input.subjectUid||record.year!==input.year||normalizeEmail_(record.email)!==authorized.email||!Array.isArray(record.values)||record.values.length!==12||record.values.some(function(v){return v!==null&&(typeof v!=='string'||!(/^(ANR|LI|ND|NU|EC|EX|OD)$/.test(v)||/^\d{1,5}(?:[.,]\d{1,3})?$/.test(v)));})))throw new Error('FK_DOSIMETRY_RECORD_INVALID');
 var fresh=authorize();if(fresh.actor.uid!==authorized.actor.uid||fresh.email!==authorized.email||fresh.actor.affiliation!==authorized.actor.affiliation)throw new Error('FK_AUTH_DENIED');
 return {code:'FK_DOSIMETRY_READY',uid:input.subjectUid,year:input.year,record:record?{uid:record.uid,year:record.year,values:record.values,version:record.version||0,issuedOn:record.issuedOn}:null};
}

function fkReadFaRoster_(idToken, errorPrefix) {
  var root='https://firestore.googleapis.com/v1/projects/'+fkSetting_('faProject')+'/databases/(default)/documents';
  var responses=UrlFetchApp.fetchAll(['users','userCategories'].map(function(collection){return {url:root+':runQuery',method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+idToken},muteHttpExceptions:true,
    payload:JSON.stringify({structuredQuery:{from:[{collectionId:collection}],limit:401}})};}));
  return responses.map(function(response){if(response.getResponseCode()!==200)throw new Error(errorPrefix+'_UNAVAILABLE');var rows=JSON.parse(response.getContentText()).filter(function(r){return r.document;});if(rows.length>=401)throw new Error(errorPrefix+'_LIMIT');return rows.map(function(r){return Object.assign(decodeFirestoreFields_(r.document.fields||{}),{id:r.document.name.split('/').pop()});});});
}
function functionalDosimetryRoster_(idToken) {
  var records=fkReadFaRoster_(idToken, 'FK_DOSIMETRY');
  var assignments=Object.create(null);records[1].forEach(function(a){if(a.uid)assignments[a.uid]=a;});
  return records[0].filter(function(p){return p.uid===p.id&&p.active===true&&p.access===true&&isEffectiveAssignment_(assignments[p.uid],p.uid,normalizeEmail_(p.email));}).map(function(p){return {uid:p.uid,email:normalizeEmail_(p.email),name:String(p.displayName||p.name||p.sigla||p.email)};});
}
function functionalDosimetryBatchGet_(names, token, errorCode) {
  errorCode = errorCode || 'FK_DOSIMETRY_UNAVAILABLE';
  var result={};if(!names.length)return result;
  var response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents:batchGet',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify({documents:names}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new Error(errorCode);
  var rows=JSON.parse(response.getContentText());if(!Array.isArray(rows)||rows.length!==names.length)throw new Error(errorCode);
  rows.forEach(function(r){var name=r.found&&r.found.name||r.missing;if(names.indexOf(name)<0||Object.prototype.hasOwnProperty.call(result,name))throw new Error(errorCode);result[name]=r.found?{record:decodeFirestoreFields_(r.found.fields||{}),updateTime:r.found.updateTime}:null;});return result;
}
function functionalDosimetryImport_(idToken,input) {
  function invalid(){throw new Error('FK_DOSIMETRY_INPUT_INVALID');}
  var keys=['operation','year','issuedOn','sourceFingerprint','fileName','rows'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(function(k){return !Object.prototype.hasOwnProperty.call(input,k);})||
    ['PREVIEW_IMPORT','IMPORT'].indexOf(input.operation)<0||!Number.isInteger(input.year)||input.year<2025||input.year>2099||
    typeof input.issuedOn!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(input.issuedOn)||!Number.isFinite(Date.parse(input.issuedOn+'T00:00:00Z'))||new Date(input.issuedOn+'T00:00:00Z').toISOString().slice(0,10)!==input.issuedOn||
    typeof input.sourceFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(input.sourceFingerprint||'')||typeof input.fileName!=='string'||!input.fileName.trim()||input.fileName.length>200||
    !Array.isArray(input.rows)||input.rows.length<1||input.rows.length>100)invalid();
  var save=input.operation==='IMPORT',codes=Object.create(null),names=Object.create(null);
  function normalized(name){return String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(' ').filter(function(p){return ['DE','DA','DO','DAS','DOS','E'].indexOf(p)<0;}).join(' ');}
  function validValue(v){return v===null||typeof v==='string'&&(/^(ANR|LI|ND|NU|EC|EX|OD)$/.test(v)||/^\d{1,5}(?:[.,]\d{1,3})?$/.test(v));}
  input.rows.forEach(function(r){var expected=save?['code','name','values','monitorType','uid','expectedVersion','bindingConfirmed']:['code','name','values','monitorType'];
    if(!r||Object.keys(r).length!==expected.length||expected.some(function(k){return !Object.prototype.hasOwnProperty.call(r,k);})||typeof r.code!=='string'||!/^\d{3,6}$/.test(r.code||'')||codes[r.code]||
      typeof r.name!=='string'||r.name.length>200||!normalized(r.name)||names[normalized(r.name)]||r.monitorType!=='28'||!Array.isArray(r.values)||r.values.length!==12||r.values.some(function(v){return !validValue(v);})||!r.values.some(function(v){return v!==null;})||
      save&&(typeof r.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(r.uid||'')||!Number.isSafeInteger(r.expectedVersion)||r.expectedVersion<0||typeof r.bindingConfirmed!=='boolean'))invalid();codes[r.code]=true;names[normalized(r.name)]=true;});
  var access=authorizeFaUser_(idToken);if(!access.administrator)throw new Error('FK_AUTH_DENIED');
  var roster=functionalDosimetryRoster_(idToken),byUid=Object.create(null);roster.forEach(function(p){byUid[p.uid]=p;});
  if(!roster.length)throw new Error('FK_TEAM_MEMBER_DENIED');
  var root='projects/'+fkSetting_('fkProject')+'/databases/(default)/documents/';
  var token=getFkSnapshotAccessToken_(),paths=[];roster.forEach(function(p){paths.push(root+'occupationalDosimetryBindings/'+p.uid,root+'occupationalDosimetry/'+p.uid+'_'+input.year);});
  var documents=functionalDosimetryBatchGet_(paths,token),nameMap=Object.create(null);
  roster.forEach(function(p){var d=documents[root+'occupationalDosimetryBindings/'+p.uid],binding=d&&d.record;
    if(binding&&binding.uid===p.uid&&normalizeEmail_(binding.email)===p.email&&Array.isArray(binding.names))binding.names.forEach(function(name){var key=normalized(name);if(!nameMap[key])nameMap[key]=[];if(nameMap[key].indexOf(p.uid)<0)nameMap[key].push(p.uid);});
    var existing=documents[root+'occupationalDosimetry/'+p.uid+'_'+input.year];
    if(existing&&(existing.record.uid!==p.uid||existing.record.year!==input.year||normalizeEmail_(existing.record.email)!==p.email||!Array.isArray(existing.record.values)||existing.record.values.length!==12||existing.record.values.some(function(v){return !validValue(v);})))throw new Error('FK_DOSIMETRY_RECORD_INVALID');
  });
  if(!save){var rows=input.rows.map(function(r){var matches=nameMap[normalized(r.name)]||[],uid=matches.length===1?matches[0]:null;var existing=uid&&documents[root+'occupationalDosimetry/'+uid+'_'+input.year];return Object.assign({},r,{uid:uid,expectedVersion:existing&&existing.record.version||0,bindingConfirmed:false});});
    if(!authorizeFaUser_(idToken).administrator)throw new Error('FK_AUTH_DENIED');
    return {code:'FK_DOSIMETRY_IMPORT_PREVIEW',year:input.year,rows:rows,members:roster.map(function(p){var d=documents[root+'occupationalDosimetry/'+p.uid+'_'+input.year];return {uid:p.uid,name:p.name,version:d&&d.record.version||0};})};}
  var reportedMonths=Array(12).fill(false);input.rows.forEach(function(r){r.values.forEach(function(v,i){if(v!==null)reportedMonths[i]=true;});});
  var used=Object.create(null),writes=[],batchId=Utilities.getUuid(),at=Date.now(),changed=0;
  input.rows.forEach(function(r){var person=byUid[r.uid];if(!person||used[r.uid])throw new Error('FK_TEAM_MEMBER_DENIED');used[r.uid]=true;
    var matches=nameMap[normalized(r.name)]||[];if(!(matches.length===1&&matches[0]===r.uid)&&!r.bindingConfirmed)throw new Error('FK_DOSIMETRY_BINDING_REQUIRED');
    var path=root+'occupationalDosimetry/'+r.uid+'_'+input.year,doc=documents[path],old=doc&&doc.record,version=old&&old.version||0;
    var values=r.values.map(function(v,i){return !reportedMonths[i]&&old?old.values[i]:v;});
    if(old&&old.sourceFingerprint===input.sourceFingerprint&&old.issuedOn===input.issuedOn&&JSON.stringify(old.values)===JSON.stringify(values))return;
    if(version!==r.expectedVersion)throw new Error('FK_DOSIMETRY_CONFLICT');
    var record=Object.assign({},old||{},{schemaVersion:2,status:'RECORDED',entryMethod:'PDF_IMPORT',uid:r.uid,email:person.email,year:input.year,values:values,sourceName:r.name,sourceCode:r.code,
      sourceFingerprint:input.sourceFingerprint,sourceFileName:input.fileName,unit:'mSv',quantity:'Hp(10)',monitorType:'28',issuedOn:input.issuedOn,version:version+1,updatedAt:at,updatedBy:access.uid});
    writes.push({update:{name:path,fields:toFirestoreFields_(record)},currentDocument:doc?{updateTime:doc.updateTime}:{exists:false}});
    writes.push(createOnlyWrite_(root+'occupationalDosimetryAudit/'+batchId+'_'+r.uid,{uid:r.uid,year:input.year,actorUid:access.uid,createdAt:at,sourceFingerprint:input.sourceFingerprint,previousValues:old?old.values:Array(12).fill(null),values:values,version:version+1}));
    var bindingDoc=documents[root+'occupationalDosimetryBindings/'+r.uid],aliases=bindingDoc&&bindingDoc.record.names||[];
    if(aliases.indexOf(r.name)<0)writes.push({update:{name:root+'occupationalDosimetryBindings/'+r.uid,fields:toFirestoreFields_({schemaVersion:1,uid:r.uid,email:person.email,names:aliases.concat([r.name]).slice(-20)})},currentDocument:bindingDoc?{updateTime:bindingDoc.updateTime}:{exists:false}});
    changed++;
  });
  var fresh=authorizeFaUser_(idToken);if(!fresh.administrator||fresh.uid!==access.uid)throw new Error('FK_AUTH_DENIED');
  var latest=functionalDosimetryRoster_(idToken);input.rows.forEach(function(r){var p=latest.filter(function(p){return p.uid===r.uid&&p.email===byUid[r.uid].email;});if(p.length!==1)throw new Error('FK_TEAM_MEMBER_DENIED');});
  if(writes.length){writes.push(createOnlyWrite_(root+'occupationalDosimetryImports/'+batchId,{schemaVersion:1,year:input.year,issuedOn:input.issuedOn,actorUid:access.uid,createdAt:at,sourceFingerprint:input.sourceFingerprint,fileName:input.fileName,records:changed}));
    var response=UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/'+fkSetting_('fkProject')+'/databases/(default)/documents:commit',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify({writes:writes}),muteHttpExceptions:true});
    if(response.getResponseCode()===409||response.getResponseCode()===400&&/FAILED_PRECONDITION|ABORTED/.test(response.getContentText()))throw new Error('FK_DOSIMETRY_CONFLICT');
    if(response.getResponseCode()<200||response.getResponseCode()>=300)throw new Error('FK_DOSIMETRY_WRITE_FAILED');}
  return {code:'FK_DOSIMETRY_IMPORTED',year:input.year,updated:changed,unchanged:input.rows.length-changed};
}
