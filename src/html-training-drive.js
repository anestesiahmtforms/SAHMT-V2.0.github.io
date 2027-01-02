import {GOOGLE_PROJECT_CONFIG} from './google-project-auth-config.js';
export async function authorizeDrive(){
 const url='https://accounts.google.com/gsi/client';
 if(!window.google?.accounts?.oauth2){
  await new Promise((resolve,reject)=>{
   const s=document.createElement('script');s.src=url;s.async=true;
   s.onload=resolve;s.onerror=()=>reject(Error('Não foi possível carregar a autorização do Google.'));
   document.head.append(s);
  });
 }
 return new Promise((resolve,reject)=>{
  const cancel=()=>reject(Error('Autorização não concluída. Permita a janela do Google e tente novamente.'));
  window.google.accounts.oauth2.initTokenClient({
   client_id:GOOGLE_PROJECT_CONFIG.FA.acceptedGoogleClientIds[0],
   scope:'https://www.googleapis.com/auth/documents https://www.googleapis.com/auth/drive.metadata.readonly',
   include_granted_scopes:false,error_callback:cancel,
   callback:r=>r.access_token?resolve(r.access_token):cancel()
  }).requestAccessToken({prompt:'select_account'});
 });
}
