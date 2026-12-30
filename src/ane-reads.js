// Cache only confirmations and statuses. Never retain form answers or callbacks.
import {localDateKey} from './schedule-date.js';
const sessions=new WeakMap();
const counts=new Map();
const revisions=new Map();
export function invalidateSection(name){revisions.set(name,(revisions.get(name)||0)+1);}
if(typeof document!=='undefined')document.addEventListener?.('indicator-updated',()=>{
 invalidateSection('indicator');
});
export function sessionCounters(){
 const day=localDateKey();
 return [...counts.values()].filter(entry=>entry.day===day).map(entry=>({...entry}));
}
function measurement(key){
 const name=key.split(':')[0],day=localDateKey();
 if(counts.get(name)?.day!==day)counts.set(name,{name,day,reads:0,hits:0,failed:0,elapsed:0});
 return counts.get(name);
}
export async function measuredRead(name,read){
 const start=Date.now(),stats=measurement(name);
 stats.reads++;
 try{return await read();}
 catch(error){if(error?.name!=='AbortError')stats.failed++;throw error;}
 finally{stats.elapsed+=Math.max(0,Date.now()-start);}
}
let generation=0;
export function resetAneReads(){generation++;}
if(typeof window!=='undefined'&&window.addEventListener){
 for(const name of ['online','offline','communication:activity-completed','html-training-score-updated','sahmt:professional-registration-saved','sahmt-activities-changed'])
  window.addEventListener(name,resetAneReads);
}
export async function sharedStatus(user,scope,key,signal,read,ttl=30000){
 if(!user||signal?.aborted)throw Error('SESSION_CHANGED');
 const version=generation;
 const section=key.split(':')[0],revision=revisions.get(section);
 let session=sessions.get(user);
 if(!session||session.scope!==scope||session.version!==version){
  session={scope,version,entries:new Map()};
  sessions.set(user,session);
 }
 const entries=session.entries;
 let task=entries.get(key);
 if(!task||task.revision!==revision||task.controller.signal.aborted||task.until<=Date.now()){
  const controller=new AbortController();
  task={controller,revision,clients:0,until:Infinity,done:false};
  entries.set(key,task);
  task.promise=Promise.resolve().then(()=>measuredRead(key,()=>read(controller.signal))).then(value=>{
   task.until=Date.now()+(value?.partial?0:ttl);
   return value;
  }).catch(error=>{
   // Suppress repeated quota failures only for this session and query.
   if(error?.status===429||/RESOURCE_EXHAUSTED|resource-exhausted|QUOTA_EXHAUSTED/.test(error?.code||error?.message)){
    task.until=Date.now()+60000;
   }else if(entries.get(key)===task)entries.delete(key);
   throw error;
  }).finally(()=>{task.done=true;});
 }else measurement(key).hits++;
 task.clients++;
 let cancel;
 const abort=new Promise((_,reject)=>{
  cancel=()=>reject(Error('SESSION_CHANGED'));
  signal?.addEventListener('abort',cancel,{once:true});
 });
 try{
  const value=await Promise.race([task.promise,abort]);
  if(signal?.aborted||revisions.get(section)!==revision||generation!==version||sessions.get(user)!==session)throw Error('SESSION_CHANGED');
  return value;
 }finally{
  signal?.removeEventListener('abort',cancel);
  if(!--task.clients&&!task.done)task.controller.abort();
 }
}
export async function sharedSurvey(activity,options,read){
 const {user,signal,affiliation,scope,isCurrent,onAvailability}=options;
 const data=await sharedStatus(user,scope,'survey:'+affiliation+':'+activity,signal,async inner=>{
  let available=true;
  const status=await read(activity,{user,affiliation,isCurrent:()=>!inner.aborted,signal:inner,onAvailability:v=>{available=v;}});
  if(available&&!status)throw Error('SURVEY_UNCONFIRMED');
  return {status,available};
 });
 if(!isCurrent())return null;
 onAvailability?.(data.available);
 return data.status;
}
