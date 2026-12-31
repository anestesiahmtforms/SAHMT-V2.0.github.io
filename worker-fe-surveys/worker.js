import {createYearEndStatusService} from '../worker-training/year-end-status-service.js';
import {assertFeFolderReadable} from './survey-policy.js';
import {handleRequest} from '../worker-training/request-http.js';
import {createSurveyService} from '../worker-training/survey-service.js';
import {createFirestoreStore} from '../worker-training/firestore.js';
import {feServiceToken} from './auth.js';
import {createFeBiosafetyService} from './biosafety-service.js';
import {assertConvocationFolderReadable,readFunctionalConvocationPolicy} from '../server/convocation-folder-policy.js';
import {verifyRegistrationInvitation} from '../worker-training/registration-invitation.js';

const runtimes=new WeakMap(),biosafetyRuntimes=new WeakMap();
const yearEndRuntimes=new WeakMap();
function buildYearEndStatusService(env){
 if(!yearEndRuntimes.has(env)){
  const getAccessToken=feServiceToken({credentials:JSON.parse(env.FE_SERVICE_ACCOUNT_JSON)});
  yearEndRuntimes.set(env,createYearEndStatusService({
   store:createFirestoreStore({projectId:'outros-48120',getAccessToken}),
   checkAvailability:()=>assertFeFolderReadable('consultas/escala-final-de-ano',getAccessToken,null,'YEAR_END')
  }));
 }
 return yearEndRuntimes.get(env);
}
function buildFeBiosafetyService(env){
 if(!biosafetyRuntimes.has(env)){
  const getAccessToken=feServiceToken({credentials:JSON.parse(env.FE_SERVICE_ACCOUNT_JSON)});
  const store=createFirestoreStore({projectId:'outros-48120',getAccessToken});
  const obligationAdminStore=createFirestoreStore({projectId:'sahmt-gestao-5ae66',getAccessToken});
  biosafetyRuntimes.set(env,createFeBiosafetyService({store,obligationAdminStore,checkFolder:(folder,tx)=>assertFeFolderReadable(folder,getAccessToken,tx,'VAC',()=>readFunctionalConvocationPolicy(getAccessToken))}));
 }
 return biosafetyRuntimes.get(env);
}
function buildSurveyService(env){
 if(!runtimes.has(env)){
  let credentials;try{credentials=JSON.parse(env.FE_SERVICE_ACCOUNT_JSON);}catch{throw Error('SURVEY_CONFIG_REQUIRED');}
  const getAccessToken=feServiceToken({credentials});
  const profiles=createFirestoreStore({projectId:'sahmt-gestao-5ae66',getAccessToken});
  // FB is consulted only for existing membership; this identity cannot write there.
  const profileStore={get(collection,id){
   if(!['users','userCategories'].includes(collection))throw Error('SURVEY_PROFILE_SCOPE_DENIED');
   return profiles.get(collection,id);
  }};
  const responseStore=createFirestoreStore({projectId:'outros-48120',getAccessToken});
  const policies=new WeakMap();
  async function checkSurvey(folder,transaction){
   let cached=policies.get(transaction);
   if(!cached){
    cached={operational:transaction.get('runtimePolicy','folders')};
    policies.set(transaction,cached);
   }
   try{
    await assertConvocationFolderReadable(await cached.operational,folder,
     ()=>cached.functional??=readFunctionalConvocationPolicy(getAccessToken));
   }catch(error){
    const disabled=error.code==='FOLDER_DISABLED';
    const code=disabled?'SURVEY_FOLDER_DISABLED':'SURVEY_FOLDER_POLICY_UNAVAILABLE';
    throw Object.assign(Error(code),{code,status:disabled?403:503});
   }
  }
  runtimes.set(env,createSurveyService({profileStore,responseStore,performanceProfileStore:responseStore,
   verifyInvitation:verifyRegistrationInvitation,
   checkSurvey,vaccinationCatalogEnabled:true,
   performanceEnabled:true,checkPerformance:()=>assertFeFolderReadable('desempenho/fe',getAccessToken),
   reportReaderEmail:env.REPORT_READER_EMAIL}));
 }
 return runtimes.get(env);
}
export function createFeSurveyWorker(options={}){
 const routes=new Map([
  ['/v1/year-end-status',{prefix:'YEAR_END',max:1024,flag:'INSTITUTIONAL_SURVEYS_ENABLED',
    build:options.buildYearEndStatusService??buildYearEndStatusService,sourceProject:'sahmt-17a16'}],
  ['/v1/institutional-surveys',{prefix:'SURVEY',max:32*1024,flag:'INSTITUTIONAL_SURVEYS_ENABLED',
    build:options.buildSurveyService??buildSurveyService,sourceProject:'sahmt-17a16'}],
  ['/v1/biosafety',{prefix:'VAC',max:8*1024*1024,build:options.buildFeBiosafetyService??buildFeBiosafetyService,sourceProject:'sahmt-17a16'}]
 ]);
 return {fetch(request,env={}){
  const route=routes.get(new URL(request.url).pathname);
  if(!route)return Response.json({code:'SURVEY_ROUTE_UNKNOWN'},{status:404,headers:{'Cache-Control':'no-store'}});
  return handleRequest(request,env,route,options.verifyIdentity);
 }};
}
export default createFeSurveyWorker();
