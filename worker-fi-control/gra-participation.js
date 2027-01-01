import {isTestAccount,isSystemOwnerEmail} from '../src/system-account-exclusions.js';
import {localDateKey} from '../src/schedule-date.js';
import {OCCURRENCE_FORMS} from '../src/occurrence-schema.js';
import {graMonthPath,graPathOpen} from '../src/gra-folders.js';
import {participation,privateActivityScore} from '../src/activity-eligibility.js';
import {fiError} from './store.js';

const groupIds=['team','resident','substitute'];
const fail=()=>{throw fiError('FI_STORE_RESPONSE_INVALID',503);};

function aggregateParticipation(cycles,runtime,policy,people=new Map()){
 const groups=groupIds.map(id=>({id,size:0,first:0,second:0,people:[]}));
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
    const person={first:0,second:0};
    people.set(row.uid,{group,person});
    members.set(row.uid,{group,person,since:rule.since||0});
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

    member.person[phase]++;
   }
  }
 }
 return totals;
}

// Read published cycles, never drafts or copies linked to individual protocols.
export async function activeGraCycles({source,folders,fk}){
 const forms=OCCURRENCE_FORMS.map(f=>f.id).filter(id=>folders.months.some(path=>{
  const period=path.split('/').at(-1);
  return graPathOpen(folders,path)&&graMonthPath(id,period)===path;
 }));
 const refs=new Map();
 // FC permits indexed queries. FK permits only reads by document ID.
 for(let i=0;i<forms.length;i+=10){
  let cursor=null;
  do{
   const page=await source.page('occurrenceFollowups',{cursor,limit:30,
    fields:['formId','origin','createdAt'],filter:{field:'formId',op:'IN',value:forms.slice(i,i+10)}});
   const records=page.filter(({data:r})=>r.origin==='app'&&Number.isFinite(r.createdAt)&&
    graPathOpen(folders,graMonthPath(r.formId,localDateKey(new Date(r.createdAt)).slice(0,7))));
   const links=await fk.getMany(records.map(r=>['functionalGraLinks',r.path.split('/').at(-1)]),['id']);
   links.forEach((link,j)=>{if(link?.id)refs.set(link.id,records[j].data.formId);});
   cursor=page.length===30?page.at(-1).path:null;
  }while(cursor);
 }
 const cycles=[],ids=[...refs.keys()];
 for(let i=0;i<ids.length;i+=15){
  const batch=await fk.getMany(ids.slice(i,i+15).map(id=>['functionalGraCycles',id]),
   ['id','ids','formId','period','responses','acks','releasedAt','closedAt','protocols','firstDeadline','deadline','regularizations']);
  for(const c of batch){
   if(!c||!refs.has(c.id))fail();
   if(graPathOpen(folders,graMonthPath(c.formId||refs.get(c.id),c.period)))cycles.push(c);
  }
 }
 return cycles;
}

export async function graParticipation({directory,source,activity,folders,fk,policy}){
 const cycles=await activeGraCycles({source,folders,fk});
 const [runtime]=cycles.length?await activity.documents(['functionalPerformanceRuntime/current']):[];
 const people=new Map();
 const result=aggregateParticipation(cycles,runtime,policy,people);
 if(people.size){
  const profiles=await directory.getMany([...people.keys()].map(uid=>['users',uid]),undefined,['displayName','name','email','active','access']);

  let i=0;
  for(const {group,person} of people.values()){
   const profile=profiles[i++];
   if(!profile?.active||!profile.access||!profile.email||isTestAccount(profile.email)||isSystemOwnerEmail(profile.email))continue;
   group.size++;
   group.first+=person.first;
   group.second+=person.second;
   const name=[profile?.displayName,profile?.name].find(v=>typeof v==='string'&&v.trim()&&!v.includes('@'));
   group.people.push({...person,name:name?.trim()||'Nome indisponível'});
  }
  for(const group of result.groups)group.people.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 }
 return result;
}
