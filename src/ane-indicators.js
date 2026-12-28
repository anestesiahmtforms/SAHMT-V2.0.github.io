import {phaseOneReports,phaseOneBundle,quarterInvitation,reportsFor} from '../communication/phase-one.js';

// Progress colors alone say nothing about whether a phase has been released.
// Ask for the participant's own status in batches using the published catalog.
export async function activeFirstPhases(rows,request,signal){
 const quarters=new Map(),calls=[];
 const pending=rows.filter(row=>row.first!=='green');
 for(const {period,family} of pending){
  const parts=/^tri-(20\d\d)-([1-4])-/.exec(period);
  if(!parts||!['qmentum','strategy','rops'].includes(family))continue;
  const key=[family,parts[1],parts[2]].join('/');
  if(!quarters.has(key))quarters.set(key,new Set());
  quarters.get(key).add(period);
 }
 for(const [key,periods] of quarters){
  const [family,year,q]=key.split('/');
  const activity=quarterInvitation(family,+year,+q,periods);
  if(activity)calls.push(activity.id);
 }
 const surveys=phaseOneReports.filter(report=>pending.some(row=>row.period===report.period));
 calls.push(...(surveys.length===phaseOneReports.length?[phaseOneBundle]:surveys.map(r=>r.id)));
 const active=new Set();
 async function check(id){
  if(signal.aborted)return;
  const result=await request(id).catch(()=>null);
  if(signal.aborted||!result||result.unavailable||!Array.isArray(result.items))return;
  const reports=reportsFor(id);
  for(const item of result.items){
   const report=reports.find(r=>r.id===item.id);
   if(report&&item.completed===false&&!item.closed)active.add(report.period);
  }
 }
 async function next(){while(calls.length&&!signal.aborted)await check(calls.shift());}
 await Promise.all([next(),next()]);
 return active;
}

export function markFirstPhase(button,rows,active){
 const {indicatorProgress:key}=button.dataset;
 const [field,value]=key.split(':');
 const count=active&&['family','area','period','id'].includes(field)&&!button.disabled&&
  !button.closest('[data-folder-state="inactive"]')?rows.filter(row=>row[field]===value&&active.has(row.period)).length:0;
 if(!count){
  if(button.dataset.aneKey?.startsWith('indicator:')){
   delete button.dataset.anePending;delete button.dataset.aneKey;
  }
  return;
 }
 const label=(button.querySelector('strong,.management-hub-label')||button).textContent.trim().replace(/\s+/g,' ');
 const title='Fase I · '+label+(count>1?' · '+count+' pendentes':'');
 button.dataset.aneKey='indicator:'+key;
 if(button.dataset.anePending!==title)button.dataset.anePending=title;
}
