import {projects} from '../src/fl-projects.js';
import {ids,minute} from './core.js';
const iso=t=>new Date(t).toISOString();
export async function metric(alias,kind,start,end,token,step=end-start,request=fetch){
 if(!ids.includes(alias)||!['read','write','delete'].includes(kind)||step<minute||end<=start||(end-start)%step)throw Error('WINDOW');
 const query=new URLSearchParams({filter:'metric.type="firestore.googleapis.com/document/'+kind+'_count"',
  'interval.startTime':iso(start),'interval.endTime':iso(end),'aggregation.alignmentPeriod':step/1000+'s',
  'aggregation.perSeriesAligner':'ALIGN_SUM','aggregation.crossSeriesReducer':'REDUCE_SUM'});
 const response=await request('https://monitoring.googleapis.com/v3/projects/'+projects[alias]+'/timeSeries?'+query,
  {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('HTTP_'+response.status);
 const data=await response.json();
 if(data.nextPageToken||data.executionErrors?.length||data.unreachable?.length||data.timeSeries?.length>1)throw Error('PARTIAL');
 const bins=Array((end-start)/step).fill(null);
 let total=null;
 for(const p of data.timeSeries?.[0]?.points||[]){
  const t=Date.parse(p.interval.startTime),i=(t-start)/step,n=Number(p.value.int64Value);
  if(!Number.isInteger(i)||i<0||i>=bins.length||bins[i]!==null||Date.parse(p.interval.endTime)!==t+step||
    !Number.isSafeInteger(n)||n<0||p.value.int64Value==null)throw Error('WINDOW');
  bins[i]=n;total=(total||0)+n;
 }
 return {total,bins};
}
