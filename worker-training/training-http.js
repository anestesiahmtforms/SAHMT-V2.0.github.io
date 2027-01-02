import {syncDrive} from './manual-drive.js';
import {createServiceTokenProvider} from './google-auth.js';
import {createFirestoreStore} from './firestore.js';
import {createHtmlTrainingService} from './service.js';
export {origins,handleRequest} from './request-http.js';

const runtimes=new WeakMap();
export function sharedRuntime(env){
 if(!runtimes.has(env)){
  let credentials;try{credentials=JSON.parse(env.FB_TRAINING_SERVICE_ACCOUNT_JSON);}catch{throw Object.assign(Error('TRAINING_SERVICE_CONFIG_INVALID'),{code:'TRAINING_SERVICE_CONFIG_INVALID',status:503});}
  const getAccessToken=createServiceTokenProvider({credentials});
  const store=createFirestoreStore({getAccessToken});
  runtimes.set(env,{store,getAccessToken});
 }
 return runtimes.get(env);
}
async function readParticipation(env){
 if(!env.FB_PARTICIPATION_KEY)throw Error('TRAINING_POLICY_UNAVAILABLE');
 const response=await fetch('https://sahmt-fi-control.sahmt-fi-948f8565.workers.dev/internal/obligation-policy',{
  method:'POST',headers:{Authorization:'Bearer '+env.FB_PARTICIPATION_KEY},cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('TRAINING_POLICY_UNAVAILABLE');
 const {members}=await response.json();
 if(!members||typeof members!=='object'||Array.isArray(members))throw Error('TRAINING_POLICY_UNAVAILABLE');
 return members;
}
function buildRuntime(env){
 const runtime=sharedRuntime(env);
 return runtime.training??=createHtmlTrainingService({store:runtime.store,syncDrive,readParticipation:()=>readParticipation(env),now:Date.now,uuid:()=>crypto.randomUUID(),readingRequired:env.HTML_TRAINING_READING_REQUIRED==='true'});
}
export const trainingRoute={prefix:'TRAINING',max:8*1024*1024,flag:'HTML_TRAINING_ENABLED',build:buildRuntime};
