import {fcIntegrationEndpoint} from './fc-integration-config.js';

// Navigation can request background recovery, but it is never evidence of a score.
// Mutations and explicit performance checks always reach the service.
const passiveRuns=new WeakMap();
export async function requestFcPerformance(options){
 if(!options.passive)return run(options);
 const {auth,uid,isCurrent,access}=options,user=auth?.currentUser;
 if(!user||user.uid!==uid||!isCurrent()||auth.app?.options?.projectId!=='indicadores---sahmt')return false;
 const now=Date.now();
 let runs=passiveRuns.get(user);
 if(!runs){runs=new Map();passiveRuns.set(user,runs);}
 const prior=runs.get(access);
 if(prior&&now>=prior.at&&now<prior.until)return false;
 const entry={at:now,until:Infinity};
 runs.set(access,entry);
 try{
  const confirmed=await run(options);
  entry.until=Date.now()+(confirmed?600000:60000);
  return confirmed;
 }finally{if(!Number.isFinite(entry.until))runs.delete(access);}
}
async function run({auth,uid,isCurrent,access,endpoint,fetchImpl=fetch}){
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
