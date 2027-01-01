// One bounded import per run. No Firestore documents are queried.
import {readFile} from 'node:fs/promises';
import {openPrivateJson} from './lib/windows-protected-json.js';
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {planRanges} from './lib/fl-ranges.js';
import {ids,minute,hour} from '../worker-fl/core.js';
import {metric} from '../worker-fl/google.js';
import {validSnapshot,dateOf} from '../worker-fl/firestore.js';
const root='https://sahmt-fl-monitoramento.sahmt-fl-886c1e77.workers.dev/';
const {AUDIT_KEY}=await openPrivateJson(JSON.parse(await readFile(new URL('../.local-preview/fl/audit.json',import.meta.url),'utf8')));
async function send(path,data){
 const r=await fetch(root+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+AUDIT_KEY,'Content-Type':'application/json'},
  body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('FL_'+r.status);
 return r.json();
}
const now=Date.now(),step=15*minute;
const history=await send('google-history');
const keys={},ranges=planRanges(now,history);
for(const batch of ranges){
 const {start,end,rows}=batch;
 const queue=ids.filter(id=>!rows[id]);
 async function collect(){
  while(queue.length){
   const id=queue.shift();
   try{
    const owner=({FG:'sahmtcheck',FH:'etiquetassahmt',FK:'anestesiahmtaula'})[id]||'anestesiahmtforms'+(id==='FA'?'':id.charCodeAt(1)-64);
    const token=keys[id]??=await firebaseCliAccountToken(owner+'@gmail.com');
    const {total:reads,bins}=await metric(id,'read',start,end,token,step);
    const peak=reads==null?null:Math.max(...bins.filter(Number.isFinite));
    const recent=bins.slice(-4).reduce((sum,n)=>n==null?sum:(sum||0)+n,null);
    const [writes,deletes]=await Promise.all(['write','delete'].map(async kind=>(await metric(id,kind,start,end,token)).total));
    rows[id]={reads,writes,deletes,peak,peakAt:peak==null?null:start+bins.indexOf(peak)*step,recent:end-start>=hour?recent:null};
   }catch(e){rows[id]=null;console.log(id,e.message.slice(0,28));}
  }
 }
 await Promise.all([collect(),collect(),collect()]);
 if(!validSnapshot(batch,Date.now()))throw Error('INVALID_SNAPSHOT');
 const result=await send('google-snapshot',batch);
 if(result.end<end)throw Error('NOT_SAVED');
 if(result.errors.length)process.exitCode=2;
 console.log(dateOf(start),result.errors,result.empty,ids.map(id=>rows[id]?.reads??'-').join(' '));
}
