import {cycle,ids,hour,minute,day} from './core.js';
export const dateOf=t=>new Date(t).toISOString().slice(0,10);
const key=t=>'google:'+dateOf(t);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const ttl={expirationTtl:40*86400};
export function validSnapshot(data,now){
 if(!data||!count(data.start)||!count(data.end)||data.start<now-33*day||data.end>now||data.start>=data.end)return false;
 const [start,end]=cycle(data.start);
 if(data.start!==start||data.end>end||data.end%minute||data.end!==end&&data.end<now-45*minute)return false;
 const rows=data.rows;
 return rows&&Object.keys(rows).length===ids.length&&ids.every(id=>{
  const row=rows[id];
  return row===null||row&&['reads','writes','deletes','recent','peak','peakAt'].every(f=>row[f]===null||count(row[f]))&&
   (row.peak===null?row.peakAt===null:count(row.reads)&&row.peak<=row.reads&&row.peakAt>=start&&row.peakAt<data.end&&row.peakAt%(15*minute)===0)&&
   (row.recent===null||count(row.reads)&&row.recent<=row.reads)&&
   Object.keys(row).every(k=>['reads','writes','deletes','recent','peak','peakAt'].includes(k));
 });
}
export async function saveSnapshot(kv,data,now,source){
 if(!validSnapshot(data,now))return null;
 const {start,end,rows}=data,closed=cycle(start)[1]===end;
 const previous=await kv.get(key(start),'json');
 if(previous?.end>end)return previous;
 const snapshot={start,end,closed,at:now,source,rows:{},events:previous?.events||[]};
 const errors=[],empty=[],recovered=[];
 for(const id of ids){
  const old=previous?.rows[id],r=rows[id];
  if(!r)errors.push(id);
  else if(r.reads===null)empty.push(id);
  else if(previous?.errors?.includes(id))recovered.push(id);
  snapshot.rows[id]=r?.reads!=null?{...r,start,end,source}:old||null;
 }
 snapshot.errors=errors;snapshot.empty=empty;
 if(errors.length||recovered.length)snapshot.events=[{at:now,errors,recovered},...snapshot.events].slice(0,8);
 await kv.put(key(start),JSON.stringify(snapshot),ttl);
 return snapshot;
}
export async function history(kv,start){
 const keys=Array.from({length:8},(_,i)=>key(start+6*hour-i*day));
 const results=await kv.get(keys,{type:'json'});
 return keys.map(k=>results.get(k)||null);
}
export function enrich(report,history,selected){
 const [current,...past]=history;
 if(!current&&!past.some(Boolean))return report;
 const latest=selected?current:past[0];
 const series=selected?history.slice(0,7):past;
 const closed=series.filter(s=>s?.closed);
 const value=(s,id)=>s?.closed&&s.rows[id]?.end===s.end?s.rows[id].reads:null;
 const rows=ids.map(alias=>{
  const points=series.map(s=>value(s,alias)),available=points.filter(count);
  const last=latest?.rows[alias];
  const live=current?.rows[alias];
  return {alias,points,mean:available.length?Math.round(available.reduce((a,b)=>a+b,0)/available.length):null,
   last:last?.end===latest?.end?last:null,peak:live?.peakAt?live:null,
   failed:current?.errors?.includes(alias),empty:current?.empty?.includes(alias)};
 });
 const events=history.flatMap(s=>s?.events||[]).sort((a,b)=>b.at-a.at).slice(0,8);
 report.google={at:current?.at,source:current?.source,events,rows,selected,dates:series.map(s=>s?dateOf(s.start):null)};
 return report;
}

export async function isCollector(req,env){
 const key=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1];
 if(!key||!env.METRICS_FINGERPRINT)return false;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')===env.METRICS_FINGERPRINT;
}
