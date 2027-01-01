const env=import.meta.env||{};
const refreshEndpoint=env.VITE_FK_REFRESH_ENDPOINT;

export async function refreshFunctionalOverview({faAuth,uid,isCurrent=()=>true,fetchImpl=fetch}={}){
  const result=await requestFunctional(refreshEndpoint,{faAuth,uid,isCurrent,fetchImpl});
  if(result?.uid!==uid||result.snapshot?.uid!==uid)throw new Error('FK_REFRESH_UNAVAILABLE');
  return result.snapshot;
}

export async function readFunctionalTeamOverview({faAuth,uid,subjectUid,isCurrent=()=>true,fetchImpl=fetch}={}) {
  const endpoint=refreshEndpoint && new URL('team-overview',refreshEndpoint);
  const result=await requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:{subjectUid}});
  if(result?.uid!==subjectUid||(result.snapshot!==null&&result.snapshot?.uid!==subjectUid))
    throw new Error('FK_TEAM_OVERVIEW_UNAVAILABLE');
  return result;
}

export async function refreshFunctionalRanking({faAuth,uid,checkOnly=false,isCurrent=()=>true,fetchImpl=fetch}={}) {
  const endpoint=refreshEndpoint && new URL('ranking-refresh',refreshEndpoint);
  const result=await requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:checkOnly?{checkOnly:true}:{}});
  if(!['FK_PERFORMANCE_SYNCED','FK_PERFORMANCE_ALREADY_CURRENT'].includes(result.code)) throw Error('FK_PERFORMANCE_SYNC_UNAVAILABLE');
  return result.code;
}

export async function readFunctionalActivityRanking({faAuth,uid,group,subjectUid,fixed=false,isCurrent=()=>true,fetchImpl=fetch,fast=false,signal}={}) {
  if(fixed){
    const user=faAuth?.currentUser;
    const check=()=>{if(!user||user.uid!==uid||user!==faAuth.currentUser||!isCurrent()||signal?.aborted)throw Error('FK_SESSION_CHANGED');};
    check();
    const {fiControlRequest}=await import('./fi-control-client.js');
    check();
    const data=await fiControlRequest('activity.read',{fixed:true,group,subjectUid},uid,{signal});
    check();
    if(data.group!==group||(subjectUid?data.code!=='FK_ACTIVITY_DETAILS'||data.uid!==subjectUid:
        data.code!=='FK_FIXED'||!Array.isArray(data.fixed)||!Number.isSafeInteger(data.confirmedAt)))throw Error('FK_ACTIVITY_UNAVAILABLE');
    return data;
  }
  if(fast&&['team','resident','substitute'].includes(group)){
    const user=faAuth?.currentUser;
    const check=()=>{
      if(!uid||user?.uid!==uid||user!==faAuth.currentUser||!isCurrent()||signal?.aborted)throw Error('FK_SESSION_CHANGED');
    };
    check();
    const {fiControlRequest}=await import('./fi-control-client.js');
    check();
    // The participant's own contribution query has its own FK authorization.
    // Never start a third-party query before FI checks administrative scope.
    const topicsForMember=async()=>{
      const {readRankedContributions}=await import('./functional-contribution-scores.js');
      check();
      return readRankedContributions(subjectUid);
    };
    const [result,ownTopics]=await Promise.all([
      fiControlRequest('activity.read',{group,subjectUid},uid,{signal}),
      subjectUid===uid?topicsForMember():null
    ]);
    check();
    if(result.group!==group)throw Error('FK_ACTIVITY_UNAVAILABLE');
    if(subjectUid){
      if(result.code!=='FK_ACTIVITY_DETAILS'||result.uid!==subjectUid)throw Error('FK_ACTIVITY_UNAVAILABLE');
      const topics=ownTopics??await topicsForMember();
      check();
      return {...result,sections:[...result.sections,...topics]};
    }
    if(result.code==='FK_ACTIVITY_RANKING')return result;
    if(result.code!=='FK_ACTIVITY_RELOAD')throw Error('FK_ACTIVITY_UNAVAILABLE');
  }
  const endpoint=refreshEndpoint&&new URL('activity-ranking',refreshEndpoint);
  const result=await requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:{group,subjectUid},signal});
  if(result.group!==group||(subjectUid?result.code!=='FK_ACTIVITY_DETAILS'||result.uid!==subjectUid:
    result.code!=='FK_ACTIVITY_RANKING'))throw Error('FK_ACTIVITY_UNAVAILABLE');
  return result;
}

async function requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input={},signal}) {
  const source=faAuth?.currentUser;
  if(!endpoint||!source||source.uid!==uid||!isCurrent())throw new Error('FK_SESSION_REQUIRED');
  if(signal?.aborted)throw Error('FK_SESSION_CHANGED');
  const faIdToken=await source.getIdToken();
  if(signal?.aborted||!isCurrent()||faAuth.currentUser!==source)throw new Error('FK_SESSION_CHANGED');
  const timeout=AbortSignal.timeout(45000);
  const response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({faIdToken,...input}),credentials:'omit',cache:'no-store',redirect:'manual',signal:signal&&AbortSignal.any?AbortSignal.any([timeout,signal]):timeout});
  if(signal?.aborted||!isCurrent()||faAuth.currentUser!==source)throw new Error('FK_SESSION_CHANGED');
  const result=await response.json().catch(()=>null);
  if(signal?.aborted||!isCurrent()||faAuth.currentUser!==source)throw new Error('FK_SESSION_CHANGED');
  if(!response.ok||!result)throw new Error(result?.code||'FK_REFRESH_UNAVAILABLE');
  return result;
}

export async function requestFunctionalDosimetry({faAuth,uid,input,isCurrent=()=>true,fetchImpl=fetch}={}){
 const endpoint=refreshEndpoint&&new URL('dosimetry',refreshEndpoint);
 const result=await requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:{input}});
 if(['PREVIEW_IMPORT','IMPORT'].includes(input.operation)){if(result?.year!==input.year)throw Error('FK_DOSIMETRY_SCOPE_INVALID');return result;}
 if(result?.uid!==input.subjectUid||result.year!==input.year||result.record!==null&&(result.record?.uid!==input.subjectUid||result.record?.year!==input.year))throw Error('FK_DOSIMETRY_SCOPE_INVALID');
 return result;
}

export async function requestFunctionalFolderPolicy({faAuth,uid,operation,input={},isCurrent=()=>true,fetchImpl=fetch}={}){
 if(!['INSPECT','PUBLISH'].includes(operation))throw Error('FK_FOLDER_POLICY_INPUT');
 const endpoint=refreshEndpoint&&new URL('folders',refreshEndpoint);
 const result=await requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:{operation,input}});
 if(!['FK_FOLDER_POLICY_READY','FK_FOLDER_POLICY_UPDATED'].includes(result?.code))throw Error('FK_FOLDER_POLICY_UNAVAILABLE');
 return result;
}

export function requestFunctionalEvaluation({faAuth,uid,input,isCurrent=()=>true,fetchImpl=fetch}={}) {
  const endpoint=refreshEndpoint&&new URL('evaluation',refreshEndpoint);
  return requestFunctional(endpoint,{faAuth,uid,isCurrent,fetchImpl,input:{input}});
}
