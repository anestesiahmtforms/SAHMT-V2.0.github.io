import {sessionEndpoint} from './firebase-config-fg.js';
import {auth} from './firebase-auth.js';

export async function requestFgScoring(uid,action,data={},signal){
  const user=auth?.currentUser;
  const sessionError=()=>Object.assign(new Error('FG_SCORING_SESSION'),{status:401});
  if(!user||user.uid!==uid)throw sessionError();
  const token=await user.getIdToken();
  if(auth.currentUser!==user)throw sessionError();
  const response=await fetch(new URL('/v1/science/settle',sessionEndpoint),{
    method:'POST',credentials:'omit',redirect:'error',signal:signal&&AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({action,data})
  });
  const result=await response.json();
  if(auth.currentUser!==user)throw sessionError();
  if(!response.ok)throw Object.assign(new Error(result?.code||'FG_SCORING_UNAVAILABLE'),{status:response.status,code:result?.code});
  if(typeof result?.code!=='string'||!Object.hasOwn(result,'data'))throw Error('FG_SCORING_RESPONSE');
  return {code:result.code,data:result.data};
}
