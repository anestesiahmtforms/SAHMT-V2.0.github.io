// Administrative, on-demand and read only. No API activation or billing changes.
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {firestoreQuotaDayStart} from './lib/management-read-budget.js';
import {economyLevel} from '../src/communication-usage.js';
const ids=['sahmt-17a16','sahmt-gestao-5ae66','indicadores---sahmt','rotinas-8a617','outros-48120','sahmt-comunicacao-ff','sahmt-checklist-fg','sahmt-etiquetas-fh','sahmt-operacional-fi','sahmt-escala-fj','sahmt-funcional-fk'];
const now=Math.floor(Date.now()/60000)*60000,start=firestoreQuotaDayStart(now);
const limits={read:50000,write:20000,delete:20000};
const projects=[];
for(const [index,id] of ids.entries()){
 const alias='F'+String.fromCharCode(65+index);
 const owner=({FG:'sahmtcheck',FH:'etiquetassahmt',FK:'anestesiahmtaula'})[alias]||'anestesiahmtforms'+(index?index+1:'');
 const row={alias};projects.push(row);
 try{
  const token=await firebaseCliAccountToken(owner+'@gmail.com');
  const get=async url=>{
   const response=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('HTTP_'+response.status);
   return response.json();
  };
  const billing=await get('https://cloudbilling.googleapis.com/v1/projects/'+id+'/billingInfo');
  row.billing=billing.billingEnabled===false?'off':billing.billingEnabled===true?'on':'unknown';
  for(const kind of Object.keys(limits)){
   const params=new URLSearchParams({filter:'metric.type="firestore.googleapis.com/document/'+kind+'_ops_count"',
    'interval.startTime':start,'interval.endTime':new Date(now).toISOString(),
    pageSize:'10000'});
   const result=await get('https://monitoring.googleapis.com/v3/projects/'+id+'/timeSeries?'+params);
   if(result.nextPageToken)throw Error('PARTIAL');
   // DELTA samples. A 24 h aligner reaches into the previous quota day.
   const values=(result.timeSeries||[]).flatMap(series=>series.points||[])
    .filter(p=>Date.parse(p.interval.startTime)>=Date.parse(start)&&Date.parse(p.interval.endTime)<=now)
    .map(p=>Number(p.value.int64Value));
   row[kind]=values.length&&values.every(Number.isSafeInteger)?values.reduce((x,y)=>x+y,0):null;
  }
  const levels=Object.entries(limits).filter(([k])=>row[k]!=null).map(([k,max])=>economyLevel(row[k],max));
  row.level=levels.length?Math.max(...levels):null;
 }catch(e){row.error=/^HTTP_|^CLI_ACCOUNT_|^PARTIAL$/.test(e.message)?e.message:'UNAVAILABLE';}
}
console.log(JSON.stringify({start,observedAt:new Date(now).toISOString(),limits,projects}));
