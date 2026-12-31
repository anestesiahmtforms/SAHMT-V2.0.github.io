import {projects} from '../src/fl-projects.js';
export const ids=Object.keys(projects),minute=60000,hour=60*minute,day=24*hour;
const iso=t=>new Date(t).toISOString();const check=(ok,msg)=>{if(!ok)throw Error(msg);};
export function cycle(now){
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric',timeZoneName:'longOffset'});
 const parts=t=>Object.fromEntries(fmt.formatToParts(t).map(p=>[p.type,p.value]));
 const {year,month,day:d}=parts(now),utc=Date.UTC(+year,month-1,+d);
 function midnight(t){
  const offset=parts(t+8*hour).timeZoneName;
  check(/^GMT-0[78]:00$/.test(offset),'ZONE');
  return t+Number(offset.slice(4,6))*hour;
 }
 return [midnight(utc),midnight(utc+day)];
}
export function risk(reads,recent,start,end,reset){
 if(reads==null)return {level:null,forecast:null};
 const forecast=Math.ceil(reads+(reset-end)*(recent==null?reads/(end-start):recent/hour));
 const level=[30000,37500,42500,47500].filter(n=>reads>=n).length;
 return {level:Math.max(level,forecast>=50000?1:0),forecast};
}

export const fields=['docs','calls','errors','shared','quota'];
export function valid(data){
 return !!data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length>0&&Object.entries(data).every(([alias,entry])=>
  ids.includes(alias)&&Array.isArray(entry)&&(entry.length===fields.length||alias==='FF'&&entry.length===8)&&entry.every(n=>Number.isInteger(n)&&n>=0&&n<=50000));
}
export function merge(target,delta){
 for(const [key,values] of Object.entries(delta)){
  const row=target[key]??=fields.map(()=>0);
  values.forEach((n,i)=>row[i]=(row[i]||0)+n);
 }
 return target;
}
export function summary(at,bins,official){
 const [start,reset]=cycle(at),rows=[],levels={};
 const total={},last={},peaks={};
 for(const {time,value} of bins){
  if(time>=start&&time<=at){
   merge(total,value);
   for(const [key,[docs,calls]] of Object.entries(value)){
    if(!peaks[key]||docs>peaks[key].docs)peaks[key]={time,docs,calls};
   }
  }
  if(time>=start&&time>at-hour&&time<=at)merge(last,value);
 }
 for(const alias of ids){
  const [docs,calls,errors,shared,quota]=total[alias]||[0,0,0,0,0];
  const raw=official?.[alias];
  const verified=raw?.start===start&&raw.end<=at&&raw.end>start&&Number.isSafeInteger(raw.reads)&&raw.reads>=0;
  const observed=verified?raw.reads:null;
  const estimate=last[alias]?.[0]||0;
  const {level,forecast}=risk(observed??(docs||null),verified?raw.recent:estimate,start,verified?raw.end:at,reset);
  const active=Math.max(level||0,(last[alias]?.[1]||0)>300?1:0,(last[alias]?.[4]||0)>0?4:0,estimate>2500?2:0);
  if(active)levels[alias]=active;
  rows.push({alias,peak:peaks[alias]||null,official:verified?raw:null,partial:total[alias]?{docs,calls,errors,shared,quota}:null,
   level:active,forecast:verified?forecast:null,missing:!verified});
 }
 return {at,start,reset,rows,levels};
}
