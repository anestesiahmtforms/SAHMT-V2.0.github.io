import {graMonthPath,graPathOpen} from '../src/gra-folders.js';
import {participation,privateActivityScore} from '../src/activity-eligibility.js';
import {fiError} from './store.js';

const sizes={team:26,resident:18,substitute:5};
const fail=()=>{throw fiError('FI_STORE_RESPONSE_INVALID',503);};

export function aggregateParticipation(cycles,runtime,policy){
 const groups=Object.entries(sizes).map(([id,size])=>({id,size,first:0,second:0}));
 const members=new Map();
 if(cycles.length){
  for(const group of groups){
   let rows;
   try{rows=JSON.parse(runtime?.[group.id+'Rows']);}catch{fail();}
   if(!Array.isArray(rows)||!rows.length)fail();
   for(const row of rows){
    if(!row?.uid||row.institutionalGroup!==group.id||members.has(row.uid))fail();
    const rule=participation(row.uid,policy);
    if(rule.disabled||rule.unscored||privateActivityScore(row.uid))continue;
    members.set(row.uid,{group,since:rule.since||0});
   }
  }
 }
 const totals={first:0,second:0,groups};
 const seen=new Set();
 for(const c of cycles){
  if(!c.id||seen.has(c.id))continue;
  seen.add(c.id);
  for(const phase of ['first','second']){
   if(phase==='second'&&!(c.releasedAt>0))continue;
   totals[phase]++;
   const counted=new Set();
   for(const r of (phase==='first'?c.responses:c.acks)||[]){
    const member=members.get(r.uid);
    if(!member||counted.has(r.uid)||!(r.at>member.since))continue;
    if(phase==='first'&&(![0,1,2].includes(r.choice)||!r.text?.trim()))continue;
    counted.add(r.uid);
    member.group[phase]++;
   }
  }
 }
 return totals;
}

// Read published cycles, never drafts or copies linked to individual protocols.
export async function activeGraCycles({source,folders,fc}){
 const periods=[...new Set(folders.months.filter(path=>graPathOpen(folders,path)).map(path=>path.split('/').at(-1)))];
 const cycles=[];
 for(let i=0;i<periods.length;i+=10){
  let cursor=null;
  do{
   const page=await source.page('functionalGraCycles',{cursor,limit:15,
    fields:['id','ids','formId','period','responses','acks','releasedAt','closedAt','protocols'],
    filter:{field:'period',op:'IN',value:periods.slice(i,i+10)}});
   const legacy=page.filter(({data})=>!data.formId&&data.ids?.length);
   if(legacy.length){
    const forms=await fc.getMany(legacy.map(({data})=>['occurrenceFollowups',data.ids[0]]),['formId']);
    legacy.forEach(({data},index)=>{data.formId=forms[index]?.formId;});
   }
   for(const {data} of page){
    if(graPathOpen(folders,graMonthPath(data.formId,data.period)))cycles.push(data);
   }
   cursor=page.length===15?page.at(-1).path:null;
  }while(cursor);
 }
 return cycles;
}

export async function graParticipation({source,activity,folders,fc,policy}){
 const cycles=await activeGraCycles({source,folders,fc});
 const [runtime]=cycles.length?await activity.documents(['functionalPerformanceRuntime/current']):[];
 return aggregateParticipation(cycles,runtime,policy);
}
