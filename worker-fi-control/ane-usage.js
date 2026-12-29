import {fiError} from './store.js';
import {localDateKey} from '../src/schedule-date.js';

const counters=['requests','hits','calls','failed','paused','elapsed','inputTokens','outputTokens','late','unknown','micros'];
const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
const key=at=>'ane-tip-'+localDateKey(new Date(at));
export async function recordUsage(store,stats){
 const id=key(stats.start);
 await store.transaction(async tx=>{
  const previous=await tx.get('fiTechnicalMetrics',id);
  tx.set('fiTechnicalMetrics',id,Object.fromEntries(counters.map(k=>[k,count(previous?.[k])+count(stats[k])])));
 });
}
export async function advisorControl(store,input,now=Date.now()){
 if(Object.keys(input).length){
  if(Object.keys(input).length!==1||typeof input.enabled!=='boolean')throw fiError('FI_INPUT_INVALID',400);
  await store.transaction(async tx=>{
   const config=await tx.get('fiControlConfig','runtime');
   if(config?.enabled!==true)throw fiError('FI_NOT_READY');
   tx.set('fiControlConfig','runtime',{...config,advisorGeneration:input.enabled});
  });
 }
 const dates=Array.from({length:7},(_,i)=>now-i*86400000);
 const [config,...rows]=await store.getMany([['fiControlConfig','runtime'],...dates.map(at=>['fiTechnicalMetrics',key(at)])]);
 return {enabled:config?.advisorGeneration!==false,days:rows.map((row,i)=>({
  date:localDateKey(new Date(dates[i])),...Object.fromEntries(counters.map(k=>[k,count(row?.[k])]))
 }))};
}
