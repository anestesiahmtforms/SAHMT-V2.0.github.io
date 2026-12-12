import {FD_PROJECT} from './auth.js';
const fail=(code,status=503)=>Object.assign(new Error(code),{code,status});
const metadata=new Set(['sahmtPerformanceRuntime','sahmtPerformanceReference']);
function decode(value){
 if('nullValue'in value)return null;
 if('stringValue'in value)return value.stringValue;
 if('booleanValue'in value)return value.booleanValue;
 if('integerValue'in value)return Number(value.integerValue);
 if('doubleValue'in value)return value.doubleValue;
 if('timestampValue'in value)return Date.parse(value.timestampValue);
 if('arrayValue'in value)return (value.arrayValue.values||[]).map(decode);
 if('mapValue'in value)return decodeFields(value.mapValue.fields||{});
 throw fail('FD_STORE_VALUE_INVALID');
}
export const decodeFields=fields=>Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,decode(value)]));

export function createFirestoreStore({projectId=FD_PROJECT,getAccessToken,fetchImpl=fetch}={}) {
 if(projectId!==FD_PROJECT||typeof getAccessToken!=='function')throw fail('FD_STORE_CONFIG_INVALID');
 const root=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
 async function get(collection,id){
  if(!metadata.has(collection)||id!=='current')throw fail('FD_STORE_PATH_INVALID',400);
  const url=root+'/'+encodeURIComponent(collection)+'/'+encodeURIComponent(id);
  const token=await getAccessToken();
  try{
   const response=await fetchImpl(url,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(response.status===404){await response.body?.cancel();return null;}
   if(!response.ok){await response.body?.cancel();throw fail('FD_STORE_UNAVAILABLE');}
   return decodeFields((await response.json()).fields||{});
  }catch{throw fail('FD_STORE_UNAVAILABLE');}
 }
 return Object.freeze({get});
}
