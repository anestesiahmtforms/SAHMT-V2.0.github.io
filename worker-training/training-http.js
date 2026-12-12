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
function buildRuntime(env){
 const runtime=sharedRuntime(env);
 return runtime.training??=createHtmlTrainingService({store:runtime.store,now:Date.now,uuid:()=>crypto.randomUUID(),readingRequired:env.HTML_TRAINING_READING_REQUIRED==='true'});
}
export const trainingRoute={prefix:'TRAINING',max:8*1024*1024,flag:'HTML_TRAINING_ENABLED',build:buildRuntime};
