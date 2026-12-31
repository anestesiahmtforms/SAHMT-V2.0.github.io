import {cycle,hour} from './core.js';
const iso=t=>new Date(t).toISOString();
export function sumReads(data,start,end){
 if(data.nextPageToken||data.executionErrors?.length||data.unreachable?.length||data.timeSeries?.length!==1)return null;
 const seen=new Set();let sum=0;
 for(const point of data.timeSeries[0].points){
  const a=Date.parse(point.interval.startTime),b=Date.parse(point.interval.endTime);
  const n=Number(point.value.int64Value);
  if(a<start||b>end||b-a!==hour||seen.has(a)||!Number.isSafeInteger(n)||n<0)return null;
  seen.add(a);sum+=n;
 }
 return seen.size?sum:null;
}
export function ratio(total,interrupted){
 return Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(interrupted)&&interrupted>=0&&interrupted<=total?
  {total,interrupted,percent:Math.round(1000*interrupted/total)/10}:null;
}
export function sample(bins,start,end){
 let completed=0,aborted=0,network=0;
 for(const {time,value} of bins)if(time>=start&&time<end&&value.FF){
  completed+=value.FF[5]||0;aborted+=value.FF[6]||0;network+=value.FF[7]||0;
 }
 const result=ratio(completed+aborted+network,aborted+network);
 return result&&{...result,aborted,network};
}

export function periods(now){
 const list=[];
 let [end]=cycle(now);
 for(let i=0;i<7;i++){
  const [start]=cycle(end-1);
  if(start>=Date.UTC(2026,11,30,8))list.push({start,end,date:iso(start).slice(0,10)});
  end=start;
 }
 return list;
}
export async function cloudFF({start,end},token,account='7c4c3dcb7472c5daa58620efd358dfb1',worker='sahmt-ff-comunicacao'){
 if(!token)return null;
 const query='{viewer{accounts(filter:{accountTag:"'+account+'"}){workersInvocationsAdaptive(limit:100,filter:{scriptName:"'+worker+'",eventType:"fetch",datetime_geq:"'+iso(start)+'",datetime_lt:"'+iso(end)+'"}){dimensions{status} sum{requests}}}}}';
 const response=await fetch('https://api.cloudflare.com/client/v4/graphql',{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query})
 });
 if(!response.ok)return null;
 const data=await response.json(),rows=data.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
 if(data.errors?.length||!Array.isArray(rows)||rows.length>=100)return null;
 let total=0,interrupted=0;
 for(const row of rows){
  const count=row.sum?.requests;
  if(!Number.isSafeInteger(count)||count<0||!row.dimensions?.status)return null;
  total+=count;
  if(row.dimensions.status==='clientDisconnected')interrupted+=count;
 }
 return total===0&&worker!=='sahmt-ff-comunicacao'?{total:0,interrupted:0,percent:null}:ratio(total,interrupted);
}
export async function closeFF(now,env,bucket){
 const period=periods(now)[0];if(!period)return;
 const {start,end,date}=period;
 const bins=await bucket.read(end-1);
 const report={...period,app:sample(bins,start,end)};
 if(env.FF_ANALYTICS){
  report.cloud=await cloudFF(period,env.FF_ANALYTICS).catch(()=>null);
  if(!report.cloud)console.warn('FF analytics unavailable');
 }
 await env.AUDIT.put('ff-app:'+date,JSON.stringify(report),{expirationTtl:33*86400});
 return report;
}
export async function dailyFF(env,now,date){
 const [end]=cycle(now);
 const label=date||iso(cycle(end-1)[0]).slice(0,10);
 const prior=iso(Date.parse(label+'T12:00:00Z')-86400000).slice(0,10);
 const keys=[label,prior].flatMap(d=>['ff-app:'+d,'ff-official:'+d]);
 const values=await env.AUDIT.get(keys,{type:'json'});
 const [a,b,c,d]=keys.map(k=>values.get(k));
 if(!a&&!b)return null;
 return {date:label,app:a?.app||null,reads:b?.reads??null,cloud:a?.cloud||b?.cloud||null,
  prior:{app:c?.app?.percent??null,reads:d?.reads??null,cloud:c?.cloud?.percent??d?.cloud?.percent??null}};
}
export function officialFF(now,data){
 const period=periods(now).find(p=>p.date===data?.date);
 if(!period||now-period.end<1800000)return null;
 const reads=Number.isSafeInteger(data.reads)&&data.reads>=0?data.reads:null;
 const cloud=ratio(data.total,data.interrupted);
 return reads===null&&!cloud?null:{...period,reads,cloud};
}
