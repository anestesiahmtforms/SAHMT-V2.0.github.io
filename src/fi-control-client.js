import {accountRequestScope} from './account-mode.js';

export const FI_CONTROL_ENDPOINT='https://sahmt-fi-control.sahmt-fi-948f8565.workers.dev/v1/control';
const failure=code=>Object.assign(Error(code),{code});
export function createFiControlRequest({uid,isCurrent=()=>true,getIdToken,getAppCheckToken=async()=>null,sourceTokens,fetchImpl=fetch,pilot=false}){
 const scope=accountRequestScope(uid),modeSignal=scope?.controller.signal;
 const team=scope?.mode==='team';
 let disposed=false;const active=()=>!disposed&&!modeSignal?.aborted&&scope===accountRequestScope(uid)&&isCurrent(),controllers=new Set();
 const check=()=>{if(!active())throw failure('FI_SESSION_CHANGED');};
 async function send(action,input={},signal){
  check();if(!uid||typeof action!=='string'||!/^[a-z][A-Za-z0-9.]{0,80}$/.test(action)||!input||Array.isArray(input))throw failure('FI_INPUT_INVALID');
  const controller=new AbortController();controllers.add(controller);const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  modeSignal?.addEventListener('abort',abort,{once:true});
  try{
   const ensureActive=()=>{check();if(controller.signal.aborted)throw controller.signal.reason||failure('FI_SESSION_CHANGED');};
   ensureActive();
   const token=await getIdToken();ensureActive();
   const appCheck=await getAppCheckToken();ensureActive();
   const endpoint=pilot?FI_CONTROL_ENDPOINT.replace(/control$/,'pilot'):FI_CONTROL_ENDPOINT;
   const contentType=(action==='satisfaction.collection'&&input.mode==='publish'||action==='satisfaction.quarter.draft'&&input.file||action==='satisfaction.quarter.riskMap')?'application/json; profile=survey-file':action==='quiz.import'&&input.external?'application/json; profile=quiz-import':'application/json';
   const response=await fetchImpl(endpoint,{method:'POST',...(action==='gra.draftSave'&&JSON.stringify(input).length<30000?{keepalive:true}:{}),mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers:{...((action==='obligation.check'||action==='scoring.catalog')&&sourceTokens?.FB?{'X-SAHMT-FB-Authorization':'Bearer '+sourceTokens.FB}:{}),...((action==='obligation.check'||action==='scoring.catalog')&&sourceTokens?.FC?{'X-SAHMT-FC-Authorization':'Bearer '+sourceTokens.FC}:{}),Authorization:'Bearer '+token,'Content-Type':contentType,...(appCheck?{'X-Firebase-AppCheck':appCheck}:{})},body:JSON.stringify(team?{action,input,accountMode:'team'}:{action,input})});ensureActive();
   if(!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')||''))throw failure('FI_RESPONSE_INVALID');
   const reader=response.body?.getReader();if(!reader)throw failure('FI_RESPONSE_INVALID');let size=0;const parts=[];try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>3*1024*1024)throw failure('FI_RESPONSE_INVALID');parts.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
   ensureActive();const bytes=new Uint8Array(size);let pos=0;for(const part of parts){bytes.set(part,pos);pos+=part.length;}const body=JSON.parse(new TextDecoder().decode(bytes));
   if(team&&(body?.admin===true||body?.manage===true||body?.reviewOnly===true||body?.canInspectAllActivityScores===true))throw failure('FI_FORBIDDEN');
   if(!response.ok)throw Object.assign(failure(typeof body.code==='string'&&/^[A-Z0-9_]+$/.test(body.code)?body.code:'FI_UNAVAILABLE'),{status:response.status});return body;
  }finally{modeSignal?.removeEventListener('abort',abort);controllers.delete(controller);signal?.removeEventListener('abort',abort);}
 }
 send.dispose=()=>{disposed=true;for(const c of controllers)c.abort();controllers.clear();};return send;
}
export async function fiControlRequest(action,input,uid,{pilot=false,signal,sourceTokens}={}){
 const scope=accountRequestScope(uid);
 const {auth}=await import('./firebase-auth.js'),user=auth?.currentUser;
 if(!uid||user?.uid!==uid||scope!==accountRequestScope(uid))throw failure('FI_SESSION_CHANGED');
 const transport=createFiControlRequest({uid,pilot,sourceTokens,isCurrent:()=>auth.currentUser===user,getIdToken:()=>user.getIdToken(),getAppCheckToken:async()=>{
  const {appCheckReady}=await import('./firebase-app.js');const appCheck=await appCheckReady;if(!appCheck)return null;const {getToken}=await import('firebase/app-check');return (await getToken(appCheck)).token;
 }});
 try{return await transport(action,input,signal);}finally{transport.dispose();}
}

export async function readFiReviewAccess(uid,{gra=true,actions=true}={},request=fiControlRequest){
 if(accountRequestScope(uid)?.mode==='team')return [false,false];
 const check=async action=>request(action,{},uid,{signal:AbortSignal.timeout(10000)});
 const result=actions?await check('actions.access').catch(()=>null):null;
 // Older Workers only return authorized. Preserve the independent GRA check during rollout.
 const review=gra&&typeof result?.gra!=='boolean'?await check('contributions.access').catch(()=>null):result;
 return [gra&&review?.gra===true,actions&&result?.authorized===true];
}
