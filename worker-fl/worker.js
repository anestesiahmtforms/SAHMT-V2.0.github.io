import {createFiActorVerifier} from '../worker-fi-control/identity.js';
import {connections,station,details,network} from './connections.js';
import {cloudFF,closeFF,dailyFF,officialFF,periods} from './ff-daily.js';
import {DurableObject} from 'cloudflare:workers';
import {valid,merge,summary,ids,cycle} from './core.js';
import {saveSnapshot,history,enrich,isCollector} from './firestore.js';
const origin='https://anestesiahmtforms.github.io',minute=60000;
export class AuditBucket extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS bins (time INTEGER PRIMARY KEY, counts TEXT NOT NULL)');
 }
 record(delta){
  const t=Math.floor(Date.now()/(5*minute))*5*minute;
  const old=this.sql.exec('SELECT counts FROM bins WHERE time=?',t).toArray()[0];
  const value=merge(old?JSON.parse(old.counts):{},delta);
  this.sql.exec('INSERT OR REPLACE INTO bins VALUES(?,?)',t,JSON.stringify(value));
 }
 read(now){
  this.sql.exec('DELETE FROM bins WHERE time<?',now-8*86400000);
  const [start]=cycle(now);
  return this.sql.exec('SELECT * FROM bins WHERE time>=? AND time<=?',start,now).toArray().map(r=>({time:r.time,value:JSON.parse(r.counts)}));
 }
}
const bucket=env=>env.BUCKET.get(env.BUCKET.idFromName('fl-v1'));
async function consolidate(now,env,official){
 const report=summary(now,await bucket(env).read(now),official||await env.AUDIT.get('official','json'));
 const stamp=new Date(now-3*3600000).toISOString();
 if(stamp.slice(11,16)==='00:52'){
  const keys=Array.from({length:7},(_,i)=>'daily:'+new Date(now-3*3600000-(i+1)*86400000).toISOString().slice(0,10));
  const previous=await env.AUDIT.get(keys,{type:'json'});
  for(const row of report.rows){
   const counts=Array.from(previous.values(),d=>d?.rows?.find(r=>r.alias===row.alias)?.partial?.docs).filter(Number.isFinite);
   row.days=counts.length;
   row.mean=counts.length?Math.round(counts.reduce((a,b)=>a+b)/counts.length):null;
   row.spike=counts.length>=3&&row.partial?.docs>Math.max(100,2*row.mean);
  }
  await env.AUDIT.put('daily:'+stamp.slice(0,10),JSON.stringify(report),{expirationTtl:32*86400});
 }
 await env.AUDIT.put('report',JSON.stringify(report),{expirationTtl:2*86400});
 await env.AUDIT.put('policy',JSON.stringify({at:now,until:Math.min(now+22*minute,report.reset),levels:report.levels}),{expirationTtl:1500});
 return report;
}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
export default {
 async scheduled(event,env){
  const now=event.scheduledTime;
  const slot=new Date(now).toISOString().slice(11,16);
  const jobs=[consolidate(now,env)];
  if(slot==='09:22'||slot==='10:22')jobs.push(connections(env,now));
  if(slot==='09:37')jobs.push(network(env,now));
  if(slot==='09:07')jobs.push(closeFF(now,env,bucket(env)));
  await Promise.all(jobs);

 },
 async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(['/codex','/codex/check','/codex/sample'].includes(path))return station(req,env,path);
  if(path==='/admin/report'){
   if(req.headers.get('Origin')!==origin)return json({},403);
   const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Authorization, X-Firebase-AppCheck',Vary:'Origin'};
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
   if(req.method!=='GET')return json({},405,cors);
   const date=new URL(req.url).searchParams.get('date');
   if(date!==null&&!/^20\d\d-\d\d-\d\d$/.test(date))return json({},400,cors);
   try{
    const actor=await createFiActorVerifier({})(req,{FA_PUBLIC_API_KEY:env.FA_PUBLIC_API_KEY,FI_REQUIRE_APP_CHECK:'true'},{participant:true,googleActor:true});
    if(actor.profile.role!=='administrador_app'&&actor.profile.permissions?.admin!==true)return json({},403,cors);
    let data=await env.AUDIT.get(date?'daily:'+date:'report','json');
    const start=cycle(date?Date.parse(date+'T12:00Z'):Date.now())[0];
    const days=await history(env.AUDIT,start).catch(()=>[]);
    if(date&&days[0]){
     const snap=days[0];
     const daily=data?.at>=start&&data.at<=snap.end?data:null;
     data=summary(snap.end-1,[],null);
     data.sampleAt=daily?.at;
     for(const row of data.rows){
      const sample=daily?.rows.find(x=>x.alias===row.alias);
      if(sample)for(const field of ['partial','peak','days','mean','spike'])row[field]=sample[field];
      const r=snap.rows[row.alias];
      if(r?.end===snap.end){row.official=r;row.missing=false;row.forecast=snap.closed?r.reads:null;row.level=r.reads>=50000?3:r.reads>=37500?2:0;}
     }
     data.at=snap.end;
    }
    if(data&&(!date||days[0]))enrich(data,days,!!date);
    const ff=await dailyFF(env,Date.now(),date).catch(()=>null);
    const links=await details(env,date||ff?.date||periods(Date.now())[0]?.date).catch(()=>null);
    if(data)data.links=links;
    if(!data&&(ff||Object.keys(links?.rows||{}).length)){
     const at=cycle(Date.parse((ff?.date||links.date)+'T12:00:00Z'))[1]-1;
     return json({at,links,ffDaily:ff,onlyFF:true,rows:ids.map(alias=>({alias}))},200,cors);
    }
    if(data&&ff)data.ffDaily=ff;
    return json(data,data?200:404,cors);
   }catch(e){return json({},[401,403].includes(e.status)?403:503,cors);}
  }
  if(path==='/health'&&req.method==='GET')return json({station:'FL',configured:!!env.AUDIT_KEY&&!!env.AUDIT&&!!env.BUCKET});
  if(path==='/policy'||path==='/counts'){
   if(req.headers.get('Origin')!==origin)return json({},403);
   const cors={'Access-Control-Allow-Origin':origin,Vary:'Origin'};
   if(path==='/policy'&&req.method==='GET'){
    const v=await env.AUDIT.get('policy',{type:'json',cacheTtl:60});
    return json(v?.until>Date.now()?v:{levels:{}},200,{...cors,'Cache-Control':'public, max-age=180'});
   }
   if(path==='/counts'&&req.method==='POST'&&Number(req.headers.get('content-length')||Infinity)<=1024){
    const data=await req.json().catch(()=>null);
    if(!valid(data))return json({},400);
    await bucket(env).record(data);
    return new Response(null,{status:204,headers:cors});
   }
   return json({},405);
  }
  const adminKey=env.AUDIT_KEY&&req.headers.get('Authorization')==='Bearer '+env.AUDIT_KEY;
  if(path==='/google-snapshot'&&req.method==='POST'){
   const cloud=!adminKey&&await isCollector(req,env);
   if(!cloud&&!adminKey)return json({},403);
   if(Number(req.headers.get('content-length')||Infinity)>6000)return json({},413);
   const now=Date.now(),saved=await saveSnapshot(env.AUDIT,await req.json().catch(()=>null),now,cloud?'Google Apps Script':'Google local');
   if(!saved)return json({},400);
   if(!saved.closed&&saved.start===cycle(now)[0]){
    const old=await env.AUDIT.get('official','json')||{};
    for(const id of ids){
     const row=saved.rows[id];
     if(row&&(!(old[id]?.end>=row.end)))old[id]=row;
    }
    await env.AUDIT.put('official',JSON.stringify(old),{expirationTtl:90000});
    await consolidate(now,env,old);
   }
   return json({end:saved.end,errors:saved.errors,empty:saved.empty});
  }
  if(!adminKey)return json({},403);
  if(path==='/google-history'&&req.method==='GET')return json(await history(env.AUDIT,cycle(Date.now())[0]));
  if(req.method==='GET'&&/^\/daily\/\d{4}-\d{2}-\d{2}$/.test(path))return json(await env.AUDIT.get('daily:'+path.slice(7),'json'));
  if(req.method==='GET'&&path==='/report')return json(await env.AUDIT.get('report','json'));
  if(req.method==='POST'&&path==='/official'){
   const data=await req.json().catch(()=>null),now=Date.now(),[start]=cycle(now);
   if(!data||Object.keys(data).length!==ids.length||!ids.every(a=>{
    const r=data[a];
    return r===null||r&&r.start===start&&r.end>start&&r.end<=now&&r.end>now-1800000&&Object.keys(r).every(k=>['start','end','reads','writes','deletes','recent'].includes(k)&&(r[k]===null||Number.isSafeInteger(r[k])&&r[k]>=0));
   }))return json({},400);
   const old=await env.AUDIT.get('official','json');
   for(const id of ids){
    const prior=old?.[id];
    if(prior?.start===start&&prior.reads!=null&&(data[id]?.reads==null||prior.end>=data[id].end))data[id]=prior;
   }
   await env.AUDIT.put('official',JSON.stringify(data),{expirationTtl:90000});
   return json(await consolidate(now,env,data));
  }
  if(req.method==='POST'&&path==='/connections')return json(await connections(env,Date.now()));
  if(req.method==='POST'&&path==='/network')return json(await network(env,Date.now()));
  if(req.method==='GET'&&path==='/connections')return json(await details(env,periods(Date.now())[0]?.date));
  if(req.method==='POST'&&path==='/pair-codex'){
   const hash=await req.text();
   if(!/^[a-f0-9]{64}$/.test(hash))return json({},400);
   await env.AUDIT.put('codex-device',hash);
   return json({paired:true});
  }
  if(req.method==='POST'&&path==='/ff-check'){
   const period=periods(Date.now())[0];
   return json({cloud:period?await cloudFF(period,env.FF_ANALYTICS).catch(()=>null):null});
  }
  if(req.method==='GET'&&path==='/ff-status'){
   const now=Date.now(),days=periods(now).filter(p=>now-p.end>=1800000);
   const rows=days.length?await env.AUDIT.get(days.flatMap(p=>['ff-official:'+p.date,'ff-app:'+p.date]),{type:'json'}):new Map();
   return json(days.map(p=>({...p,reads:rows.get('ff-official:'+p.date)?.reads??null,cloud:rows.get('ff-app:'+p.date)?.cloud??rows.get('ff-official:'+p.date)?.cloud??null})));
  }
  if(req.method==='POST'&&path==='/ff-official'){
   const row=officialFF(Date.now(),await req.json().catch(()=>null));
   if(!row)return json({},400);
   const key='ff-official:'+row.date,old=await env.AUDIT.get(key,'json');
   row.reads??=old?.reads??null;row.cloud??=old?.cloud??null;
   await env.AUDIT.put(key,JSON.stringify(row),{expirationTtl:33*86400});
   return json(row);
  }
  if(req.method==='POST'&&path==='/consolidate')return json(await consolidate(Date.now(),env));
  return json({},404);
 }
};
