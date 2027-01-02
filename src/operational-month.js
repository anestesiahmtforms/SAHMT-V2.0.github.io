import {institutionalGroup} from './institutional-group.js';
import {resolveChecklistRotationSiglas,checklistRotationWeekday} from './checklist-rotation-core.js';
import {localDateKey} from './schedule-date.js';

export function previousMonth(time=Date.now()){
 const date=localDateKey(new Date(time));
 return new Date(Date.parse(date.slice(0,7)+'-01T00:00Z')-86400000).toISOString().slice(0,7);
}
export function daysInMonth(month){
 if(!/^20\d\d-(0[1-9]|1[012])$/.test(month))throw Error('MONTH_INVALID');
 const [year,m]=month.split('-').map(Number);
 return new Date(Date.UTC(year,m,0)).getUTCDate();
}
const key=value=>String(value||'').trim().toUpperCase();
const email=value=>String(value||'').trim().toLowerCase();
export function monthSummary(month,{contacts,categories,schedules,events,vacations}){
 const count=daysInMonth(month);
 const members=categories.filter(a=>a.schemaVersion===1&&a.uid&&a.identityStatus==='LINKED'&&institutionalGroup(a.memberCategories)==='team');
 const team=new Map(),uids=new Set();
 for(const c of contacts){
  const matching=categories.filter(a=>email(a.email)&&email(a.email)===email(c.email));
  const id=key(c.sigla);
  if(!c.active||matching.length!==1||!members.includes(matching[0])||!/^([A-Z]{2}|L2)$/.test(id))continue;
  const uid=matching[0].uid;
  if(team.has(id)||uids.has(uid))throw Error('AMBIGUOUS_TEAM');
  team.set(id,c);uids.add(uid);
 }
 if(!team.size||!schedules.length)throw Error('NO_SOURCE');
 const days=[];
 for(let i=1;i<=count;i++){
  const date=month+'-'+String(i).padStart(2,'0'),weekday=checklistRotationWeekday(date);
  const shifts=schedules.filter(s=>s.date===date);
  if(shifts.length>1)throw Error('DUPLICATE_DAY');
  const eligible=id=>team.has(id)&&(!team.get(id).entryDate||team.get(id).entryDate<=date);
  const size=[...team.keys()].filter(eligible).length;
  const roster=new Set((shifts[0]?.positions||[]).flatMap(p=>resolveChecklistRotationSiglas(p?.sigla??p,weekday)).filter(eligible));
  const away=new Set(vacations.filter(v=>v.active===true&&v.start<=date&&v.end>=date)
   .flatMap(v=>v.siglas||[]).map(key).filter(eligible));
  const late=new Set(),covered=new Set();
  for(const e of events){
   if(e.active!==true||e.date!==date||!['OPEN','CLOSED','PAID','SETTLED'].includes(e.status))continue;
   const id=key(e.memberSigla);
   if(!eligible(id))continue;
   const type=key(e.eventType).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
   if(type==='FERIAS')away.add(id);
   if(!roster.has(id))continue;
   if(type==='ATRASO')late.add(id);
   else if(type!=='SUPORTE'&&String(e.substitute||'').trim())covered.add(id);
  }
  days.push({day:i,team:size,scheduled:roster.size||null,late:roster.size?late.size:null,
   covered:roster.size?covered.size:null,away:away.size});
 }
 return {month,team:team.size,days};
}

export function operationalPeriod(month){
 return month.slice(0,4)+'-S'+(month.slice(5)<='06'?1:2);
}
