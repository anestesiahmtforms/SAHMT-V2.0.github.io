import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {openPrivateJson} from './lib/windows-protected-json.js';
import {readFile} from 'node:fs/promises';
import {cycle,ids} from '../worker-fl/core.js';
import {projects} from '../worker-fl/projects.js';
const minute=60000,hour=60*minute,iso=t=>new Date(t).toISOString();
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
async function metric(p,kind,start,end,token){
 const params=new URLSearchParams({filter:'metric.type="firestore.googleapis.com/document/'+kind+'_count"','interval.startTime':iso(start),'interval.endTime':iso(end),
  'aggregation.alignmentPeriod':(end-start)/1000+'s','aggregation.perSeriesAligner':'ALIGN_SUM','aggregation.crossSeriesReducer':'REDUCE_SUM'});
 const r=await fetch('https://monitoring.googleapis.com/v3/projects/'+p+'/timeSeries?'+params,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(16000)});
 check(r.ok,'HTTP_'+r.status);
 const data=await r.json();check(!data.nextPageToken&&!data.executionErrors?.length&&!data.unreachable?.length,'PARTIAL');
 if(!data.timeSeries?.length)return null;
 const points=data.timeSeries[0].points;
 check(data.timeSeries.length===1&&points?.length===1&&Date.parse(points[0].interval.startTime)===start&&Date.parse(points[0].interval.endTime)===end,'WINDOW');
 const n=Number(points[0].value.int64Value);check(Number.isSafeInteger(n)&&n>=0,'POINT');
 return n;
}

const end=Math.floor(Date.now()/minute)*minute-5*minute;
const [start]=cycle(end-1),out={};
const root='https://sahmt-fl-monitoramento.sahmt-fl-886c1e77.workers.dev';
const {AUDIT_KEY}=await openPrivateJson(JSON.parse(await readFile('.local-preview/fl/audit.json','utf8')));
const send=(path,method='GET',body)=>fetch(root+'/'+path,{method,body,headers:{Authorization:'Bearer '+AUDIT_KEY},redirect:'error',signal:AbortSignal.timeout(20000)});
if(process.argv[2]==='--sync'){
 for(const alias of ids){
  try{
   const mailbox=({FG:'sahmtcheck',FH:'etiquetassahmt',FK:'anestesiahmtaula'})[alias]||'anestesiahmtforms'+(alias==='FA'?'':alias.charCodeAt(1)-64);
   const t=await firebaseCliAccountToken(mailbox+'@gmail.com');
   const get=(kind,s=start)=>metric(projects[alias],kind,s,end,t);
   const [reads,writes,deletes,recent]=await Promise.all([get('read'),get('write'),get('delete'),get('read',end-hour)]);
   out[alias]={start,end,reads,writes,deletes,recent};
  }catch{out[alias]=null;}
 }
 check(Object.values(out).some(r=>r?.reads!=null),'NO_DATA');
}
const r=process.argv[2]==='--sync'?await send('official','POST',JSON.stringify(out)):await send(/^\d{4}-\d{2}-\d{2}$/.test(process.argv[2])?'daily/'+process.argv[2]:'report');
check(r.ok,'FL_HTTP_'+r.status);
const report=await r.json();
check(report?.rows,'FL_REPORT_UNAVAILABLE');console.log(iso(report.at));console.table(report.rows.map(({alias,official,partial,level,forecast})=>({alias,reads:official?.reads,writes:official?.writes,docs:partial?.docs,calls:partial?.calls,shared:partial?.shared,level,forecast})));
