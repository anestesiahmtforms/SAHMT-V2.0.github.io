import {questionFor} from './indicator-question.js';
import {ADMINS} from '../communication/domain.js';
import {phaseOneActivities,phaseOneReports,reportsFor,quarterPhase,quarterInvitation,phaseFamilies} from '../communication/phase-one.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey} from '../src/institutional-group.js';
import {isObligationBannerExempt} from '../src/system-account-exclusions.js';
import {quarterFor,quarterEnded} from '../src/quarterly-catalog.js';
import {quarterOpen} from './quarterly-indicators.js';
import {localDateKey} from '../src/schedule-date.js';
import {plans} from './indicator-planning.js';
import {fiError} from './store.js';

export const phaseChecks=['satisfaction.phaseCatalog','satisfaction.phaseEligibility','satisfaction.phaseStatus'];
const exact=(obj,fields)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k));
const masked=['period','revision','enabled','phaseQuestion','masterCycle.closedAt'];
const invalid=()=>{throw fiError('FI_INPUT_INVALID',400);};
const denied=()=>{throw fiError('FI_FORBIDDEN',403);};
const canonical=value=>typeof value==='string'?value.trim().toLowerCase():'';
const uidOK=u=>typeof u==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(u);

export function createPhaseChecks({fk,people,assignments,guard,hash,clock}){
  async function batches(keys,projection){
    const results=[];
    for(let offset=0;offset<keys.length;offset+=400)results.push(...await fk.getMany(keys.slice(offset,offset+400),projection));
    return results;
  }
  async function published(reports,closed){
    const today=localDateKey(new Date(clock()));
    const open=[];
    for(const r of reports){
      try{
        const quarter=quarterFor(r.period);
        if(r.code&&!quarter)continue;
        if(quarter){
          if(!quarterEnded(quarter,today)||quarter.path!==r.folder)continue;
          await quarterOpen(guard,quarter);
        }else await guard.assertOpen(r.folder);
        open.push(r);
      }
      catch(e){if(e.code!=='FOLDER_DISABLED')throw e;}
    }
    if(!open.length)return new Set();
    const data=await batches(open.flatMap(r=>[['functionalSatisfaction',r.period],['functionalSatisfactionReports',r.period]]),masked);
    return new Set(open.filter(({period},i)=>{
      const state=data[2*i],report=data[2*i+1];
      if(state?.masterCycle?.closedAt){
        if(!closed)return false;
        closed.add(open[i].id);
      }
      return (!open[i].code||state?.phaseQuestion?.items?.length===4)&&state?.enabled===true&&state.period===period&&report?.period===period&&
        typeof state.revision==='string'&&state.revision.length>0&&state.revision===report.revision&&questionFor(state);
    }).map(r=>r.id));
  }
  async function quarterCatalog(){
    const year=Number(localDateKey(new Date(clock())).slice(0,4));
    if(year<2026)return [];
    try{await guard.assertOpen('indicadores');}catch(e){if(e.code==='FOLDER_DISABLED')return [];throw e;}
    const years=Array.from({length:year-2025},(_,i)=>year-i);
    const indexes=await batches(years.map(y=>[plans,'quarters-'+y]),['active']);
    const groups=[];
    for(const [i,y] of years.entries()){
      const active=new Set((indexes[i]?.active||[]).filter(p=>!quarterFor(p)?.archived));
      for(const family of Object.keys(phaseFamilies))for(let q=1;q<=4;q++){
        const selection=quarterInvitation(family,y,q,active);
        if(selection)groups.push(quarterPhase(selection.id));
      }
    }
    const available=await published(groups.flatMap(group=>group.reports));
    return groups.map(g=>quarterInvitation(g.family,g.year,g.q,available)).filter(Boolean);
  }
  async function receipts(entries,items,started){
    const docs=await batches(entries.flatMap(({uid})=>items.map(r=>['functionalSatisfactionReceipts',hash(r.period,uid)])),['uid','period','result.at',...(started?['answers']:[])]);
    return entries.map(({uid},n)=>items.map(({period},i)=>{
      const d=docs[n*items.length+i],at=d?.result?.at;
      if(!d)return null;
      if(d.uid!==uid||d.period!==period)throw fiError('FI_STORE_RESPONSE_INVALID',503);
      if(started&&d.answers?.length)started.add(period);
      return Number.isSafeInteger(at)&&at>0&&at<=clock()?at:null;
    }));
  }
  return async(actor,action,input)=>{
    // FI verifies the Google identity, App Check and the FA profile before dispatch.
    const admin=ADMINS.includes(actor.email)&&canonical(actor.profile.email)===actor.email;
    if(action==='satisfaction.phaseCatalog'){
      if(!admin)denied();
      if(!exact(input,[]))invalid();
      const available=await published(phaseOneReports);
      return {items:[...phaseOneActivities.filter(item=>reportsFor(item.id).every(r=>available.has(r.id))),...await quarterCatalog()]};
    }
    const status=action==='satisfaction.phaseStatus';
    if(!status&&(!admin||action!=='satisfaction.phaseEligibility'))denied();
    if(!exact(input,status?['id']:['id','recipients']))invalid();
    const items=reportsFor(input.id);
    const quarter=quarterPhase(input.id);
    if(quarter&&!quarterEnded(quarter,localDateKey(new Date(clock()))))invalid();
    if(!items.length)invalid();
    const closed=status?new Set():null;
    if((await published(items,closed)).size!==items.length){
      if(status)return {completed:false,unavailable:true,reason:'FOLDER_DISABLED'};
      throw fiError('FOLDER_DISABLED',403);
    }
    if(status){
      const started=new Set();
      const [times]=await receipts([actor],items,started);
      const complete=times.every(Boolean);
      if(!complete&&items.every((r,i)=>times[i]||closed.has(r.id)))return {completed:false,unavailable:true,reason:'PHASE_CLOSED'};
      return {completed:complete,...(complete?{completedAt:Math.max(...times)}:{}),
        items:items.map((item,i)=>({id:item.id,completed:Boolean(times[i]),...(!times[i]&&started.has(item.period)?{started:true}:{}),...(closed.has(item.id)?{closed:true}:{})}))};
    }
    const {recipients}=input;
    if(!Array.isArray(recipients)||!recipients.length||recipients.length>32||
      recipients.some(r=>!exact(r,['uid','email'])||!uidOK(r.uid)||!canonical(r.email).includes('@')||r.email.length>254)||
      new Set(recipients.map(r=>r.uid)).size!==recipients.length||new Set(recipients.map(r=>canonical(r.email))).size!==recipients.length)invalid();
    const links=await assignments.getMany(await Promise.all(recipients.map(async r=>['userCategories',await institutionalAssignmentKey(r.email)])),
      ['uid','email','memberCategories','identityStatus','schemaVersion']);
    const eligibleUids=[],excluded=[],candidates=[];
    const exclude=(uid,reason='SOURCE_MEMBER_UNAVAILABLE')=>excluded.push({uid,reason});
    for(const [i,{uid:recipient,email}] of recipients.entries()){
      const uid=links[i]?.uid;
      if(!uidOK(uid)||!assignedInstitutionalGroup(links[i],{uid,email})||isObligationBannerExempt(email))exclude(recipient);
      else candidates.push({uid,recipient,email:canonical(email)});
    }
    const profiles=await people.getMany(candidates.map(c=>['users',c.uid]),['uid','email','active','access','displayName','name']);
    const valid=candidates.filter((c,i)=>{
      const p=profiles[i];
      if(p?.uid===c.uid&&canonical(p.email)===c.email&&p.active===true&&p.access===true&&String(p.displayName||p.name||'').trim())return true;
      exclude(c.recipient);return false;
    });
    const progress=await receipts(valid,items);
    for(const [i,c] of valid.entries()){
      if(progress[i].every(Boolean))exclude(c.recipient,'ALREADY_COMPLETED');
      else eligibleUids.push(c.recipient);
    }
    return {eligibleUids,excluded};
  };
}
