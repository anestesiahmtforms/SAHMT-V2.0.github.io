import {sessionEndpoint} from './firebase-config-fg.js';
import {auth} from './firebase-auth.js';

async function requestFgScience({day,uid},preparation){
  const user=auth?.currentUser;
  if(!user||user.uid!==uid)return;
  const token=await user.getIdToken();
  if(auth.currentUser!==user)return;
  const endpoint=new URL('/v1/science/settle',sessionEndpoint);
  const response=await fetch(endpoint,{method:'POST',credentials:'omit',redirect:'error',keepalive:!preparation,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(preparation?{action:'prepare-conference',day}:{day}),signal:AbortSignal.timeout(30000)});
  if(!response.ok){await response.body?.cancel();return;}
  const result=await response.json();
  if(auth.currentUser===user)return result.code;
}

export const dispatchFgScience = input => requestFgScience(input,false);
export const prepareFgConference = input => requestFgScience(input,true);
