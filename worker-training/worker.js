import {assertFolderReadable} from '../server/folder-read-policy.js';
import {assertFeFolderReadable} from '../worker-fe-surveys/survey-policy.js';
import {createProfessionalRegistrationService,professionalObligationActions} from './professional-registration-service.js';
import {createRegistrationDrive} from './registration-drive.js';
import {createBiosafetyManualService} from './biosafety-manual-service.js';
import {createDosimetryService} from './dosimetry-service.js';
import {createVaccinationService} from './vaccination-service.js';
import {createProfessionalDocumentService} from './professional-documents.js';
import {createDriveClient} from './drive.js';
import {createYearEndStatusService} from './year-end-status-service.js';
import {createFirestoreStore} from './firestore.js';
import {origins,sharedRuntime,trainingRoute,handleRequest} from './training-http.js';

const biosafetyFolder='gestao/area-gestao-de-pessoas/biosseguranca';
function vaccinationRuntime(env){
 const runtime=sharedRuntime(env);
 return runtime.vaccination??=folderGuard(runtime,createVaccinationService({store:runtime.store,adminDriveFolderUrl:env.PROFESSIONAL_DRIVE_FOLDER_URL}),'VAC',biosafetyFolder+'/vacinacao');
}
function dosimetryRuntime(env){const runtime=sharedRuntime(env);return runtime.dosimetry??=folderGuard(runtime,createDosimetryService({store:runtime.store}),'DOSIMETRY',biosafetyFolder+'/dosimetria');}
function manualRuntime(env){const runtime=sharedRuntime(env);return runtime.manual??=createBiosafetyManualService({store:runtime.store});}
function registrationDriveRuntime(env){const runtime=sharedRuntime(env);if(!runtime.registrationDrive){let config;try{config=JSON.parse(env.REGISTRATION_DRIVE_CLIENT_JSON||'null');}catch{}runtime.registrationDrive=createRegistrationDrive({store:runtime.store,clientConfig:config,encryptionKey:env.REGISTRATION_DRIVE_KEY});}return runtime.registrationDrive;}
function folderGuard(runtime,service,prefix,folder='consultas/cadastro-profissional') {
 async function check(folderId,identity) {
  try {
   if(identity?.emailVerified===true&&identity.provider==='google.com'&&identity.uid){
    const profile=await runtime.store.get('users',identity.uid);
    if(profile?.uid===identity.uid&&profile.email?.toLowerCase()===identity.email?.toLowerCase()&&
      profile.active===true&&profile.access===true&&(profile.role==='administrador_app'||profile.permissions?.admin===true))return;
   }
   const policy=await runtime.store.get('runtimePolicy','folders');
   if(policy!==null)assertFolderReadable(policy,folderId);
  } catch(error) {
   const disabled=error.code==='FOLDER_DISABLED';
   const code=prefix+(disabled?'_FOLDER_DISABLED':'_FOLDER_POLICY_UNAVAILABLE');
   throw Object.assign(Error(code),{code,status:disabled?403:503});
  }
 }
 return {async execute(...args){
  const folderId=typeof folder==='function'?folder(args[1]):folder;
  await check(folderId,args[2]);
  const result=await service.execute(...args);
  await check(folderId,args[2]);
  return result;
 }};
}
function registrationRuntime(env){
 const runtime=sharedRuntime(env);
 if(!runtime.registration){
  const registration=createProfessionalRegistrationService({store:runtime.store,drive:registrationDriveRuntime(env)});
  const guarded=folderGuard(runtime,registration,'REGISTRATION');
  runtime.registration={execute:(action,...args)=>(professionalObligationActions.has(action)?registration:guarded).execute(action,...args)};
 }
 return runtime.registration;
}
function yearEndStatusRuntime(env){
 const runtime=sharedRuntime(env);
 return runtime.yearEndStatus??=createYearEndStatusService({store:createFirestoreStore({projectId:'outros-48120',getAccessToken:runtime.getAccessToken}),checkAvailability:()=>assertFeFolderReadable('consultas/escala-final-de-ano',runtime.getAccessToken,null,'YEAR_END')});
}
function documentRuntime(env){
 const runtime=sharedRuntime(env);
 if(!runtime.documents){
  let drive={ready:false};
  // An absent or malformed optional owner OAuth configuration cannot prevent
  // record access or document listing. Only the documents route reads it.
  if(env.DOCUMENT_UPLOADS_ENABLED==='true'&&env.PROFESSIONAL_DRIVE_OAUTH_JSON){
   try{drive=createDriveClient({credentials:JSON.parse(env.PROFESSIONAL_DRIVE_OAUTH_JSON)});}catch{drive={ready:false};}
  }
  runtime.documents=folderGuard(runtime,createProfessionalDocumentService({store:runtime.store,drive}),'DOCUMENT',input=>{
   if(input?.context==='VACCINATION')return biosafetyFolder+'/vacinacao';
   const root='gestao/area-gestao-de-pessoas/documentacao';
   const child={REGISTRATION:'cadastral',CERTIFICATES:'certificados',PROFESSIONAL:'profissional'}[input?.context];
   return typeof child==='string'?root+'/'+child:root;
  });
 }
 return runtime.documents;
}
export function createTrainingWorker({verifyIdentity,buildService=trainingRoute.build,buildVaccinationService=vaccinationRuntime,buildDocumentService=documentRuntime,buildYearEndStatusService=yearEndStatusRuntime,retireOccupational=false,buildDosimetryService=dosimetryRuntime,buildManualService=manualRuntime,buildRegistrationService=registrationRuntime,buildRegistrationDrive=env=>folderGuard(sharedRuntime(env),registrationDriveRuntime(env),'REGDRIVE')}={}){
 const routes={
  '/v1/professional-registration':{prefix:'REGISTRATION',max:64*1024,flag:'PROFESSIONAL_REGISTRATION_ENABLED',build:buildRegistrationService,sourceProject:'sahmt-17a16'},
  '/v1/registration-drive':{prefix:'REGDRIVE',max:8*1024*1024,flag:'PROFESSIONAL_REGISTRATION_ENABLED',build:buildRegistrationDrive,sourceProject:'sahmt-17a16'},
  '/v1/training':{...trainingRoute,build:buildService},
  '/v1/vaccination':{prefix:'VAC',max:16*1024,flag:'VACCINATION_ENABLED',build:buildVaccinationService},
  '/v1/professional-documents':{prefix:'DOCUMENT',max:8*1024*1024,build:buildDocumentService},
  '/v1/biosafety-manual':{prefix:'MANUAL',max:1024,flag:'BIOSAFETY_MANUAL_ENABLED',build:buildManualService},
  '/v1/dosimetry':{prefix:'DOSIMETRY',max:4096,flag:'DOSIMETRY_ENABLED',build:buildDosimetryService},
  '/v1/year-end-status':{prefix:'YEAR_END',max:1024,flag:'INSTITUTIONAL_SURVEYS_ENABLED',build:buildYearEndStatusService,sourceProject:'sahmt-17a16'},
 };
 return {fetch(request,env={}){
  return handleRequest(request,env,routes[new URL(request.url).pathname],verifyIdentity,retireOccupational);
 }};
}
const legacyWorker = createTrainingWorker({retireOccupational:true});
export default {
 fetch(request,env,context){
  const {pathname}=new URL(request.url);
  if(['/v1/vaccination','/v1/dosimetry'].includes(pathname)||pathname==='/v1/institutional-surveys'){
   const origin=request.headers.get('Origin');
   return Response.json({code:pathname==='/v1/institutional-surveys'?'SURVEY_RETIRED_IN_FA':'VAC_MOVED_TO_FE'},{status:410,headers:{'Cache-Control':'no-store',Vary:'Origin',
    ...(origins.includes(origin)?{'Access-Control-Allow-Origin':origin}:{})}});
  }
  return legacyWorker.fetch(request,env,context);
 }
};
