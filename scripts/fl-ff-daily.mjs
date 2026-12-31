// Run in the authorized Windows user session. Send only aggregate counts to FL.
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {openPrivateJson} from './lib/windows-protected-json.js';
import {sumReads} from '../worker-fl/ff-daily.js';
const root='https://sahmt-fl-monitoramento.sahmt-fl-886c1e77.workers.dev/';
const iso=t=>new Date(t).toISOString();
async function request(url,token,body){
 const r=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.json();
}
async function run(){
 const {AUDIT_KEY}=await openPrivateJson(JSON.parse(await readFile(new URL('../.local-preview/fl/audit.json',import.meta.url),'utf8')));
 const days=await request(root+'ff-status',AUDIT_KEY);
 if(!Array.isArray(days)||days.length>7)throw Error();
 let google,cf;
 for(const {start,end,date,reads,cloud} of days){
  if(reads!==null&&cloud)continue;
  const row={date};
  if(reads===null)try{
   google??=await firebaseCliAccountToken('anestesiahmtforms6@gmail.com');
   const q=new URLSearchParams({filter:'metric.type="firestore.googleapis.com/document/read_ops_count"','interval.startTime':iso(start),'interval.endTime':iso(end),
    'aggregation.alignmentPeriod':'3600s','aggregation.perSeriesAligner':'ALIGN_SUM','aggregation.crossSeriesReducer':'REDUCE_SUM'});
   row.reads=sumReads(await request('https://monitoring.googleapis.com/v3/projects/sahmt-comunicacao-ff/timeSeries?'+q,google),start,end);
  }catch{console.warn('Google Monitoring indisponível');}
  if(!cloud)try{
   cf??=JSON.parse(execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','auth','token','--json','--profile','sahmt-ff-isolation'],{env:{...process.env,CLOUDFLARE_AUTH_USE_KEYRING:'true',WRANGLER_WRITE_LOGS:'false',WRANGLER_SEND_METRICS:'false'},windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:40000})).token;
   const query='{viewer{accounts(filter:{accountTag:"7c4c3dcb7472c5daa58620efd358dfb1"}){workersInvocationsAdaptive(limit:100,filter:{scriptName:"sahmt-ff-comunicacao",eventType:"fetch",datetime_geq:"'+iso(start)+'",datetime_lt:"'+iso(end)+'"}){dimensions{status} sum{requests}}}}}';
   const r=await request('https://api.cloudflare.com/client/v4/graphql',cf,{query});
   if(r.errors?.length)throw Error();
   const rows=r.data.viewer.accounts[0].workersInvocationsAdaptive;
   row.total=rows.reduce((s,x)=>s+x.sum.requests,0);
   row.interrupted=rows.filter(x=>x.dimensions.status==='clientDisconnected').reduce((s,x)=>s+x.sum.requests,0);
  }catch{console.warn('Cloudflare Analytics indisponível');}
  if(row.reads!=null||row.total){
   const saved=await request(root+'ff-official',AUDIT_KEY,row);
   console.log(saved.date,saved.reads,saved.cloud?.percent);
   if(saved.reads===null||!saved.cloud)process.exitCode=2;
  }else process.exitCode=2;
 }
}
run().catch(()=>{console.error('FL FF indisponível');process.exitCode=1;});
