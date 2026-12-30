import {participationBlocked} from './activity-eligibility.js';
import {registrationConvocationScope} from '../communication/obligations.js';
import {announceRegistrationChange} from './registration-refresh.js';

export const feSurveyEndpoint='https://sahmt-fe-surveys.anestesiahmtforms5.workers.dev/v1/institutional-surveys';
export async function callInstitutionalSurvey({uid,isCurrent,survey,action,response,affiliation,signal,authClient,onAvailability,includeCompletion=false,fetchImpl=fetch}) {
  if(participationBlocked(uid)&&action==='SUBMIT')throw Error('Perfil sem participação em atividades pontuadas.');
  const auth=authClient||(await import('./firebase-auth.js')).auth;
  await auth?.authStateReady();
  const valid=()=>isCurrent()&&auth?.currentUser?.uid===uid&&auth.app?.options?.projectId==='sahmt-17a16';
  if(!valid())throw Error('SURVEY_SESSION_CHANGED');
  const token=await auth.currentUser.getIdToken();
  if(!valid())throw Error('SURVEY_SESSION_CHANGED');
  if(!['BOOTSTRAP','SUBMIT','GET_PERFORMANCE','FK_AGGREGATE','OBLIGATION_STATUS','ADMIN_PARTICIPATION'].includes(action))throw Error('SURVEY_ACTION_INVALID');
  const checkingProgress=action==='OBLIGATION_STATUS';
  const input=action==='GET_PERFORMANCE'?{}:{survey,cycle:'2026',...(action==='SUBMIT'?{response}:{}),
    ...(checkingProgress&&survey==='epidemiological'?registrationConvocationScope(affiliation):{})};
  const timeout=AbortSignal.timeout(20000);
  const result=await fetchImpl(feSurveyEndpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout,body:JSON.stringify({action,input})});
  if(!valid())throw Error('SURVEY_SESSION_CHANGED');
  if(!result.ok){
    if(action==='FK_AGGREGATE'){
      const failure=await result.json().catch(()=>null);
      throw Object.assign(Error('SURVEY_UNAVAILABLE'),{code:failure?.code,status:result.status});
    }
    await result.body?.cancel();throw Object.assign(Error('SURVEY_UNAVAILABLE'),{status:result.status});
  }
  const data=await result.json();
  if(!valid())throw Error('SURVEY_SESSION_CHANGED');
  if(action==='GET_PERFORMANCE'||action==='FK_AGGREGATE'||action==='ADMIN_PARTICIPATION')return data;
  if(checkingProgress&&typeof data.completed==='boolean')onAvailability?.(data.unavailable!==true&&data.reason!=='SURVEY_CYCLE_CLOSED');
  if(checkingProgress&&typeof data.completed==='boolean')return {
    ...(includeCompletion?{cycle:input.cycle,completedAt:data.completed===true&&Number.isSafeInteger(data.completedAt)&&data.completedAt>0?data.completedAt:null}:{}),
    completed:data.completed, available:data.unavailable!==true||data.reason==='SURVEY_CYCLE_CLOSED'
  };
  // Reply to the FE frame with this closed shape only; never auth data.
  if(data.group==='substitute')data.group='team';
  if(action==='BOOTSTRAP'&&['team','resident'].includes(data.group)&&typeof data.alreadyResponded==='boolean')return {group:data.group,alreadyResponded:data.alreadyResponded};
  if(action==='SUBMIT'&&data.accepted===true&&typeof data.alreadyResponded==='boolean'){
    announceRegistrationChange();
    return {accepted:true,alreadyResponded:data.alreadyResponded};
  }
  throw Error('SURVEY_UNAVAILABLE');
}
