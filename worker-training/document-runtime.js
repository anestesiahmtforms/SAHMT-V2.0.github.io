import {assertFolderReadable} from '../server/folder-read-policy.js';
import {createBiosafetyManualService} from './biosafety-manual-service.js';
import {createProfessionalDocumentService} from './professional-documents.js';
import {sharedRuntime} from './training-http.js';
const biosafetyFolder='gestao/area-gestao-de-pessoas/biosseguranca';
export function folderGuard(runtime,service,prefix,folder='consultas/cadastro-profissional') {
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
export function manualRuntime(env){const runtime=sharedRuntime(env);return runtime.manual??=createBiosafetyManualService({store:runtime.store});}
export function documentRuntime(env,createDriveClient){
 const runtime=sharedRuntime(env);
 if(!runtime.documents){
  let drive={ready:false};
  // An absent or malformed optional owner OAuth configuration cannot prevent
  // record access or document listing. Only the documents route reads it.
  if(createDriveClient&&env.DOCUMENT_UPLOADS_ENABLED==='true'&&env.PROFESSIONAL_DRIVE_OAUTH_JSON){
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
