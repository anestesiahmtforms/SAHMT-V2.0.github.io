import {phaseOneReports,phaseOneBundle,quarterInvitation,reportsFor} from '../communication/phase-one.js';

// Progress colors alone say nothing about whether a phase has been released.
// Ask for the participant's own status in batches using the published catalog.
export async function activeFirstPhases(rows,request,signal,confirmed){
 const quarters=new Map(),calls=[];
 const integrated=rows.every(r=>typeof r.invited==='boolean');
 const pending=rows.filter(row=>row.first!=='green'&&(!integrated||row.invited));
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
  const result=await request(id,integrated).catch(()=>null);
  if(signal.aborted||result?.unavailable)return;
  const reports=reportsFor(id);
  if(integrated&&result){
   for(const report of reports)if(pending.some(row=>row.period===report.period)){
    active.add(report.period);confirmed?.(report,id);
   }
   return;
  }
  if(!Array.isArray(result?.items)){active.partial=true;return;}
  for(const item of result.items){
   const report=reports.find(r=>r.id===item.id);
   if(report&&item.completed===false&&!item.closed){
    active.add(report.period);confirmed?.(report,id);
   }
  }
 }
 async function next(){while(calls.length&&!signal.aborted)await check(calls.shift());}
 await Promise.all([next(),next()]);
 return active;
}

export async function homeFirstPhases({request,year,allowed,signal,open}){
 if(!allowed())return [];
 const result=await request('satisfaction.quarter.list',{year,progress:true});
 if(!allowed())return [];
 if(!Array.isArray(result?.progress))throw Error('INDICATORS_UNCONFIRMED');
 const activities=new Map();
 const valid=id=>allowed()&&reportsFor(id).every(r=>allowed(r.folder)&&
   (!id.startsWith('phase1-qmentum-')||allowed('registros/analises-indicadores')));
 const groups=new Map();
 const active=await activeFirstPhases(result.progress,(id,integrated)=>!valid(id)?Promise.resolve({unavailable:true}):
  integrated?Promise.resolve(true):request('satisfaction.phaseStatus',{id}),
  signal,(r,id)=>{
   if(!r.module){
    if(!groups.has(id))groups.set(id,new Set());
    groups.get(id).add(r.period);
    return;
   }
   const hash='#/modulo/'+r.module+'?ane='+r.id;
   activities.set(r.id,{title:'Fase I · '+r.label,hash,periods:[r.period]});
  });
 for(const [id,periods] of groups){
  const [,family,y,q]=id.split('-');
  const activity=quarterInvitation(family,+y,+q,periods);
  if(activity)activities.set(activity.id,{title:activity.title,hash:'#/management-hub/indicators/ane/'+activity.id,periods:[...periods]});
 }
 const rows=[...activities].filter(([id])=>valid(id)).map(([id,{title,hash,periods}])=>({
  id:'ane-'+id,activityId:id,title,periods,
  progress:result.progress.some(row=>periods.includes(row.period)&&row.first==='yellow')?'yellow':'red',
  valid:()=>valid(id),open:()=>{if(valid(id))open(hash);}
 }));
 if(active.partial||result.partial)rows.partial=true;
 return rows;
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
