import {doc,onSnapshot} from 'firebase/firestore';
import {functionalFolders,initialFunctionalFolderPolicy,functionalFolderAllowed,functionalFolderPolicyValid} from './operational-folders.js';
import {governanceSessionReady} from './governance-access.js';

let owner='',policy=null,dispose,epoch=0,administrator=false,retryWatch;
const subscribers=new Set();

export function setFunctionalFolderSession(session){
 administrator=governanceSessionReady(session)&&session.accountMode!=='team'&&
  (session.profile.role==='administrador_app'||session.profile.permissions?.admin===true);
}
export const functionalFolderPolicy=()=>policy;
// Reuse the existing subscription on entry. A late server snapshot triggers
// the normal onChange render, including when the folder is actually disabled.
export function retryFunctionalFolderPolicy(uid){
 if(uid&&uid===owner&&!policy)retryWatch?.();
}
export function functionalFolderContentAllowed(id){return administrator||functionalFolderAllowed(policy,id);}
export function subscribeFunctionalFolderPolicy(subscriber){subscribers.add(subscriber);subscriber(policy);return()=>subscribers.delete(subscriber);}
function update(next,onChange){
 if(JSON.stringify(policy)===JSON.stringify(next))return;
 policy=next;for(const subscriber of subscribers)subscriber(policy);onChange?.();
}
export function watchFunctionalFolderPolicy(uid,onChange){
 if(owner===uid)return;
 const generation=++epoch;owner=uid;dispose?.();dispose=null;retryWatch=null;update(null);
 if(!uid)return;
 const current=()=>generation===epoch&&owner===uid;
 let unsubscribe,stopAuth,reconnect,reading=false,revision=0;
 const reset=()=>{
  revision++;reading=false;const stop=unsubscribe;unsubscribe=null;stop?.();
  if(current())update(null,onChange);
 };
 const recover=()=>reconnect?.();
 retryWatch=recover;
 const visible=()=>{if(!globalThis.document?.hidden)recover();};
 const offline=()=>reset();
 globalThis.addEventListener?.('offline',offline);
 globalThis.addEventListener?.('online',recover);
 globalThis.addEventListener?.('pageshow',recover);
 globalThis.document?.addEventListener('visibilitychange',visible);
 dispose=()=>{
  stopAuth?.();reset();
  globalThis.removeEventListener?.('offline',offline);
  globalThis.removeEventListener?.('online',recover);
  globalThis.removeEventListener?.('pageshow',recover);
  globalThis.document?.removeEventListener('visibilitychange',visible);
 };
 void Promise.all([import('./functional-firebase.js'),import('./google-project-auth-runtime.js')]).then(([{getFunctionalFirestore},{googleProjectAuth,verifyGoogleProjectSession}])=>{
  if(!current())return;
  const ready=state=>current()&&state.uid===uid&&!state.signingOut&&state.targets.FK?.status==='ready';
  reconnect=async()=>{
   if(reading||globalThis.navigator?.onLine===false||!ready(googleProjectAuth.snapshot()))return;
   reading=true;
   const ticket=++revision;
   const valid=()=>ticket===revision&&ready(googleProjectAuth.snapshot());
   try{
    const authenticated=await verifyGoogleProjectSession('FK');
    if(!valid())return;
    const db=authenticated&&getFunctionalFirestore();
    if(!db){reset();return;}
    unsubscribe=onSnapshot(doc(db,'runtimePolicy','folders'),{includeMetadataChanges:true},snapshot=>{
     if(!valid())return;
     if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){update(null,onChange);return;}
     const next=snapshot.exists()?snapshot.data():initialFunctionalFolderPolicy;
     update(functionalFolderPolicyValid(next)?next:null,onChange);
    },()=>{if(valid())reset();});
   }catch{if(valid())reset();}
  };
  let wasReady=false;
  stopAuth=googleProjectAuth.subscribe(state=>{
   const nowReady=ready(state);
   if(!nowReady&&wasReady)reset();
   if(nowReady&&!wasReady)void recover();
   wasReady=nowReady;
  });
 }).catch(()=>{if(current())reset();});
}
export function functionalFolderState(id){
 if(!policy||!Object.hasOwn(functionalFolders,id))return null;
 return functionalFolderAllowed(policy,id)?'active':'inactive';
}
