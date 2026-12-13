import {fcIntegrationEndpoint} from './fc-integration-config.js';

export async function requestFcPerformance({auth,uid,isCurrent,access,endpoint,fetchImpl=fetch}){
 try{
  const user=auth?.currentUser;
  const current=()=>user&&user.uid===uid&&user===auth.currentUser&&isCurrent()&&auth.app?.options?.projectId==='indicadores---sahmt';
  if(!current())return false;
  const target=endpoint||fcIntegrationEndpoint('/v1/performance/refresh');
  if(!target||new URL(target).origin!=='https://sahmt-fc-integration.anestesiahmtforms3.workers.dev')return false;
  const token=await user.getIdToken();
  if(!current())return false;
  const response=await fetchImpl(target,{method:'POST',headers:{Authorization:'Bearer '+token,'X-FC-Access':access},
   redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,signal:AbortSignal.timeout(65000)});
  return response.ok&&(await response.json()).code==='FC_CONFIRMED'&&current();
 }catch{return false;}
}
