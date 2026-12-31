import {createDriveClient} from './drive.js';
import {folderGuard,manualRuntime,documentRuntime} from './document-runtime.js';
import {assertFeFolderReadable} from '../worker-fe-surveys/survey-policy.js';
import {createProfessionalRegistrationService,professionalObligationActions} from './professional-registration-service.js';
import {createRegistrationDrive} from './registration-drive.js';
import {createDosimetryService} from './dosimetry-service.js';
import {createVaccinationService} from './vaccination-service.js';
import {createYearEndStatusService} from './year-end-status-service.js';
import {createFirestoreStore} from './firestore.js';
import {origins,sharedRuntime,trainingRoute,handleRequest} from './training-http.js';

const biosafetyFolder='gestao/area-gestao-de-pessoas/biosseguranca';
function vaccinationRuntime(env){
 const runtime=sharedRuntime(env);
 return runtime.vaccination??=folderGuard(runtime,createVaccinationService({store:runtime.store,adminDriveFolderUrl:env.PROFESSIONAL_DRIVE_FOLDER_URL}),'VAC',biosafetyFolder+'/vacinacao');
}
function dosimetryRuntime(env){const runtime=sharedRuntime(env);return runtime.dosimetry??=folderGuard(runtime,createDosimetryService({store:runtime.store}),'DOSIMETRY',biosafetyFolder+'/dosimetria');}
function registrationDriveRuntime(env){const runtime=sharedRuntime(env);if(!runtime.registrationDrive){let config;try{config=JSON.parse(env.REGISTRATION_DRIVE_CLIENT_JSON||'null');}catch{}runtime.registrationDrive=createRegistrationDrive({store:runtime.store,clientConfig:config,encryptionKey:env.REGISTRATION_DRIVE_KEY});}return runtime.registrationDrive;}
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
export function createTrainingWorker({verifyIdentity,buildService=trainingRoute.build,buildVaccinationService=vaccinationRuntime,buildDocumentService=env=>documentRuntime(env,createDriveClient),buildYearEndStatusService=yearEndStatusRuntime,retireOccupational=false,buildDosimetryService=dosimetryRuntime,buildManualService=manualRuntime,buildRegistrationService=registrationRuntime,buildRegistrationDrive=env=>folderGuard(sharedRuntime(env),registrationDriveRuntime(env),'REGDRIVE')}={}){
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
