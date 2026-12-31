import {projects} from './fl-projects.js';

const base='https://sahmt-fl-monitoramento.sahmt-fl-886c1e77.workers.dev';
const aliases=new Map(Object.entries(projects).map(([alias,id])=>[id,alias]));
let levels={},expires=0,next=0,buffer={},timer;
const enabled=()=>typeof window!=='undefined'&&window.location?.origin==='https://anestesiahmtforms.github.io';
export function level(alias){return Date.now()<expires?levels[alias]||0:0;}
function policy(){
 if(!enabled()||next>Date.now()||document.hidden||navigator.onLine===false)return;
 next=Date.now()+900000;
 void fetch(base+'/policy',{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)})
  .then(r=>r.ok?r.json():null).then(v=>{
   if(!v||!Number.isSafeInteger(v.until)||v.until<=Date.now()||v.until>Date.now()+1500000)return;
   levels=Object.fromEntries(Object.entries(v.levels).filter(([k,n])=>aliasesHas(k)&&Number.isInteger(n)&&n>=1&&n<=4));
   expires=v.until;
  }).catch(()=>{});
}
const aliasesHas=a=>Object.hasOwn(projects,a);
function flush(){
 clearTimeout(timer);timer=null;
 const payload=buffer;buffer={};
 if(!Object.keys(payload).length||navigator.onLine===false)return;
 try{
  void fetch(base+'/counts',{method:'POST',body:JSON.stringify(payload),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'}).catch(()=>{});
 }catch{}
}
export function ffOutcome(index){if(index===5||index===6||index===7)note('FF',index);}
function note(alias,index,count=1){
 try{
  if(!enabled()||!aliasesHas(alias))return;
  const row=buffer[alias]??=[0,0,0,0,0];
  if(index>=5)while(row.length<8)row.push(0);
  row[index]=Math.min(50000,row[index]+count);
  timer??=setTimeout(flush,300000);
  policy();
 }catch{}
}
// Some active services predate the station prefix in Worker names.
export function workerStation(url){
 const match=/^https:\/\/sahmt-([a-z0-9-]+)\.[a-z0-9-]+\.workers\.dev\//.exec(url);
 if(!match)return;
 const name=match[1];
 return /^f[a-k]-/.test(name)?name.slice(0,2).toUpperCase():({
  'auth-broker':'FA','operational-channel':'FA','html-training':'FB',
  'indicators':'FD','functional-auth-fk':'FK'
 })[name];
}
if(enabled()){
 window.addEventListener('pagehide',flush);
 try{
  new PerformanceObserver(list=>{
   for(const entry of list.getEntries()){
    if(entry.initiatorType!=='fetch')continue;
    const station=workerStation(entry.name);
    if(station)note(station,1);
   }
  }).observe({type:'resource',buffered:true});
 }catch{}
}
// Only concurrent requests in the same synchronous turn. Never retain a result
// across tasks, writes, Firebase apps, converters or authenticated sessions.
export function protect(sdk,getUser,observe=note,mode=level){
 let pending=[];
 const clear=()=>{pending=[];};
 const read=(kind,one)=>function(ref,...args){
  const run=()=>sdk[kind](ref,...args);
  let alias,user;
  try{
   alias=aliases.get(ref.firestore.app.options.projectId);
   if(alias&&!args.length)user=getUser(ref.firestore.app);
  }catch{return run();}
  if(!alias||args.length)return run();
  const compare=one?sdk.refEqual:sdk.queryEqual;
  if(user){
   const limit=mode(alias)>0?64:8;
   for(const item of pending.slice(0,limit)){
    if(item.kind!==kind||item.user!==user||item.ref.firestore!==ref.firestore||item.ref.converter!==ref.converter)continue;
    let same=false;
    try{same=compare(ref,item.ref);}catch{}
    if(same){observe(alias,3);return item.promise;}
   }
  }
  const promise=run();
  if(user&&pending.length<64){
   if(!pending.length)queueMicrotask(clear);
   pending.push({ref,kind,user,promise});
  }
  void promise.then(s=>observe(alias,0,one?1:Math.max(1,s.size)),e=>{
   observe(alias,2);if(String(e?.code).endsWith('resource-exhausted'))observe(alias,4);
  }).catch(()=>{});
  return promise;
 };
 const write=kind=>(...args)=>{clear();return sdk[kind](...args);};
 return {read,write};
}
