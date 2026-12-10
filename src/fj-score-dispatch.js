import {auth} from './firebase-auth.js';
import {sessionEndpoint} from './firebase-config-fj.js';
import {appCheckReady} from './firebase-app.js';

export async function dispatchFjScore(uid,eventId,version,review=false){
  const user=auth?.currentUser;
  if(!user||user.uid!==uid)return;
  const [token,appCheck]=await Promise.all([user.getIdToken(),appCheckReady]);
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  if(appCheck){
    const {getToken}=await import('firebase/app-check');
    headers['X-Firebase-AppCheck']=(await getToken(appCheck)).token;
  }
  if(auth.currentUser!==user)return;
  const response=await fetch(new URL('/v1/event-score',sessionEndpoint),{method:'POST',headers,credentials:'omit',
    redirect:'error',signal:AbortSignal.timeout(25000),keepalive:true,body:JSON.stringify({eventId,version,review})});
  if(!response.ok){await response.body?.cancel();return;}
  const result=await response.json();
  return auth.currentUser===user?result.code:undefined;
}
