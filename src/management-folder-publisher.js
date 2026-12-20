import {getApps,initializeApp} from 'firebase/app';
import {getAuth} from 'firebase/auth';
import {auth} from './firebase-auth.js';
import {googleIdentity,sameGoogleIdentity} from './google-project-auth-core.js';
import {GOOGLE_PROJECT_CONFIG} from './google-project-auth-config.js';
import {createFiControlRequest} from './fi-control-client.js';

// Management runs in FB. The folder service accepts only the administrator's
// existing FA Google session and FA App Check. Never exchange credentials here.
let attestation;
export async function publishManagementFolder({uid,data,valid}){
 const viewer=auth.currentUser,identity=googleIdentity(viewer);
 if(!valid()||identity?.uid!==uid||!data.id?.startsWith('gestao/'))throw Error('FI_SESSION_CHANGED');
 const {config,appName}=GOOGLE_PROJECT_CONFIG.FA;
 const app=getApps().find(item=>item.name===appName)??initializeApp(config,appName);
 if(app.options.projectId!==config.projectId||app.options.appId!==config.appId)throw Error('FI_SESSION_CHANGED');
 const primary=getAuth(app);
 await primary.authStateReady();
 const user=primary.currentUser;
 const current=()=>valid()&&viewer===auth.currentUser&&user===primary.currentUser&&user?.emailVerified===true&&
  sameGoogleIdentity(user,identity)&&user.email===viewer.email;
 if(!current())throw Error('FI_SESSION_CHANGED');
 const transport=createFiControlRequest({uid,isCurrent:current,getIdToken:()=>user.getIdToken(),
  getAppCheckToken:async()=>{
   const key=import.meta.env.VITE_APP_CHECK_SITE_KEY;
   if(!key)return null;
   const {initializeAppCheck,ReCaptchaEnterpriseProvider,getToken}=await import('firebase/app-check');
   attestation??=initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(key),isTokenAutoRefreshEnabled:false});
   return (await getToken(attestation)).token;
  }});
 try{return await transport('folders.publish',data);}
 finally{transport.dispose();}
}
