import {MANAGEMENT_AREA_SEED as groups} from './management-seed.js';

import {semiannual,currentHalf,opinionField} from './management-program.js';
import {previousMonth} from './operational-month.js';
const quality='area-gestao-da-qualidade';
const noGroups=new WeakMap();
const acknowledged=new Map();
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}

// Subscribe only on the visible home screen. Use the FB identity, never the FA UID.
export async function watchManagementReviews({signal,current,allowed,year,notify}){
 const [runtime,sdk]=await Promise.all([import('./google-project-auth-runtime.js'),import('firebase/firestore')]);
 const live=()=>!signal.aborted&&current();
 if(!live()||!await runtime.waitForGoogleProjectSession('FB',{isCurrent:live})||!live())return;
 const auth=runtime.getGoogleProjectAuth('FB'),user=auth?.currentUser;
 if(!user?.emailVerified||auth.app.options.projectId!=='sahmt-gestao-5ae66'||noGroups.get(user)>Date.now())return;
 const db=sdk.getFirestore(auth.app),uid=user.uid;
 const assigned=sdk.query(sdk.collection(db,'managementAreas'),sdk.where('active','==',true),
  sdk.where('managerUids','array-contains',uid),sdk.limit(groups.length));
 const listen=(ref,receive)=>sdk.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
  if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)receive(snap);
 },()=>receive(null));
 const reportMonth=previousMonth();
 let ready;
 const monthly=()=>ready??=user.getIdToken().then(async token=>{
  if(!live()||auth.currentUser!==user)return false;
  const response=await fetch('https://sahmt-fi-control.sahmt-fi-948f8565.workers.dev/v1/operational-month?month='+reportMonth,
    {method:'POST',headers:{Authorization:'Bearer '+token},signal,cache:'no-store',redirect:'error'});
  return response.ok&&(await response.json()).month===reportMonth;
 }).catch(()=>false);
 const stop=reviewSubscriptions({uid,year,allowed,notify,monthly,reportMonth,current:()=>live()&&auth.currentUser===user,
  empty:()=>noGroups.set(user,Date.now()+300000),
  roster:cb=>listen(assigned,s=>cb(s?.docs.map(d=>({...d.data(),id:d.id})))),
  annual:(id,cb)=>listen(sdk.doc(db,'managementAreas',id,'programYears',year),s=>cb(s?(s.data()||{}):null))});
 signal.addEventListener('abort',stop,{once:true});
}

export function reviewSubscriptions({uid,year,allowed,current,notify,roster,annual,empty,monthly,reportMonth,half=currentHalf()}){
 let stopped=false,revision=0,timer,stopRoster;
 const watched=new Map(),results=new Map();
 let mine=new Set();
 const active=()=>!stopped&&current();
 function stop(){
  stopped=true;clearTimeout(timer);stopRoster?.();
  for(const off of watched.values())off();
  watched.clear();results.clear();
 }
 function queue(){
  const ticket=++revision;
  clearTimeout(timer);
  timer=setTimeout(async()=>{
   if(!active())return;
   const pending=[],published=[],marks=[];
   for(const {id,name} of groups){
    if(!results.has(id)||!allowed(id))continue;
    const row=results.get(id),split=semiannual(id,year);
    for(const part of split?[1,2]:[1]){
     const field=opinionField(id,year,part);
     if(row[field]!=null&&typeof row[field]!=='string')continue;
     const opinion=row[field]?.trim(),label=split?name+' · '+part+'º semestre':name;
     if(!opinion){
      if(part<=half&&mine.has(quality)&&allowed(quality))pending.push(label);
     }else if(mine.has(id)){
      const key='sahmt:review:'+await digest(JSON.stringify([uid,year,id,field]));
      const stamp=await digest(key+opinion);
      let previous=acknowledged.get(key);
      try{previous=localStorage.getItem(key)||previous;}catch{}
      if(previous!==stamp){published.push(label);marks.push([key,stamp]);}
     }
    }
   }
   let operational='';
   if(monthly&&mine.has('area-gestao-operacional')&&allowed('area-gestao-operacional')){
    const key='sahmt:operations:'+await digest(uid);
    let seen=acknowledged.get(key);
    try{seen=localStorage.getItem(key)||seen;}catch{}
    if(seen!==reportMonth&&await monthly()){
     operational=reportMonth.slice(5)+'/'+reportMonth.slice(0,4);
     marks.push([key,reportMonth]);
    }
   }
   if(!active()||ticket!==revision)return;
   notify({year,pending,published,operational,acknowledge(){
    if(!active())return;
    for(const [key,stamp] of marks){
     acknowledged.set(key,stamp);
     try{localStorage.setItem(key,stamp);}catch{}
    }
   }});
  },180);
 }
 stopRoster=roster(rows=>{
  if(!active())return;
  mine=new Set((rows||[]).filter(r=>r.active===true&&Array.isArray(r.managerUids)&&r.managerUids.includes(uid)&&allowed(r.id)).map(r=>r.id));
  if(!mine.size){
   if(rows?.length===0)empty();
   notify(null);stop();return;
  }
  for(const {id} of groups){
   if(!allowed(id)||(!mine.has(quality)&&!mine.has(id))){
    watched.get(id)?.();watched.delete(id);results.delete(id);continue;
   }
   if(watched.has(id))continue;
   const token={};
   const unsubscribe=annual(id,row=>{
    if(!active()||watched.get(id)?.token!==token)return;
    if(row==null)results.delete(id);
    else results.set(id,{opinion:row.opinion,opinionS1:row.opinionS1,opinionS2:row.opinionS2});
    queue();
   });
   watched.set(id,Object.assign(()=>unsubscribe(),{token}));
  }
  queue();
 });
 return stop;
}
