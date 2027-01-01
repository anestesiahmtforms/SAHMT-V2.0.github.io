import {functionalOnly,participation,canSeeActivityScore} from '../src/activity-eligibility.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey} from '../src/institutional-group.js';
import {participantDisplayName,isSystemOwnerEmail} from '../src/system-account-exclusions.js';
import {decodeFields} from '../worker-training/firestore.js';
import {fiError,FI_PROJECTS} from './store.js';
import {boundedJson} from '../worker-operational-domain/identity.js';

const deny=()=>{throw fiError('FK_AUTH_DENIED',403);};
const unavailable=()=>{throw fiError('FK_ACTIVITY_UNAVAILABLE',503);};
const groups=['team','resident','substitute'];
const prefix='projects/'+FI_PROJECTS.FK+'/databases/(default)/documents/';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);

export function activityStore(fetchImpl,getAccessToken){
  async function read(method,body,project=FI_PROJECTS.FK){
    const response=await fetchImpl('https://firestore.googleapis.com/v1/'+prefix.slice(0,-1).replace(FI_PROJECTS.FK,project)+':'+method,{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+await getAccessToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!response.ok)throw fiError('FK_BATCH_HTTP_'+response.status,503);
    const records=await boundedJson(response,8*1024*1024);
    if(!Array.isArray(records)||records.some(r=>r.error))unavailable();
    return records;
  }
  async function documents(paths){
    const documents=paths.map(p=>prefix+p);
    const rows=await read('batchGet',{documents});
    const result=new Map(rows.map(r=>[r.found?.name??r.missing,r.found?decodeFields(r.found.fields||{}):null]));
    if(rows.length!==paths.length||!documents.every(d=>result.has(d)))throw fiError('FK_BATCH_INVALID',503);
    return documents.map(d=>result.get(d));
  }
  async function checklistSince(cutoff){
    const records=await read('runQuery',{structuredQuery:{
      from:[{collectionId:'fgPerformanceLedger'}],
      select:{fields:['uid','day','delta','reason','createdAt','ruleVersion'].map(fieldPath=>({fieldPath}))},
      where:{fieldFilter:{field:{fieldPath:'createdAt'},op:'GREATER_THAN',value:{timestampValue:new Date(cutoff).toISOString()}}},
      limit:401
    }},FI_PROJECTS.FG);
    if(records.length>400)unavailable();
    return records.filter(r=>r.document).map(r=>decodeFields(r.document.fields));
  }
  async function liveTotals(ids){
    if(!ids.length)return [];
    const docs=await documents(ids.map(id=>'functionalContributionTotals/'+id));
    return docs.flatMap((row,i)=>{
      if(!row)return [];
      if(row.uid!==ids[i]||!Number.isSafeInteger(row.cents))unavailable();
      return [{uid:row.uid,cents:row.cents,updatedAt:row.updatedAt}];
    });
  }
  return {documents,checklistSince,liveTotals,prepare:()=>getAccessToken().catch(()=>{})};
}

// The FK batch includes all source writes through its readTime. Only bridge newer
// confirmed ledger items, never a pending signature or a projected schedule.
async function checklist(db,cutoff,members,policy){
  const entries=new Map();
  if(!db.checklistSince)return entries;
  for(const row of await db.checklistSince(cutoff)){
    if(!members.has(row.uid)||!Number.isSafeInteger(row.createdAt)||row.createdAt<=cutoff||
      row.createdAt<=participation(row.uid,policy).since)continue;
    if(participation(row.uid,policy).optional&&(row.delta<=0||['CHECKLIST_LATE_COMPENSATION','CHECKLIST_INCIDENT_REVERSAL'].includes(row.reason)))continue;
    if(!Number.isSafeInteger(row.delta)||!/^20\d\d-\d\d-\d\d$/.test(row.day))unavailable();
    const label={CHECKLIST_LATE_COMPENSATION:'Compensação por conferência tardia do escalado',
      CHECKLIST_INCIDENT_REVERSAL:'Estorno de ausência ou atraso no Checklist',
      CHECKLIST_INCIDENT:'Ausência ou atraso registrado no Checklist',
      CHECKLIST_SUBSTITUTION:'Conferência do Checklist por outro integrante',
      PRECEPTOR_DEADLINE:'Conferência do Checklist fora do prazo'}[row.reason]||
      (row.delta>0?'Conferência do Checklist':'Pendência de conferência do Checklist');
    if(!entries.has(row.uid))entries.set(row.uid,[]);
    entries.get(row.uid).push({label,when:row.createdAt,points:row.delta,ruleVersion:row.ruleVersion});
  }
  return entries;
}

async function details(db,group,uid,own,policy){
  // A verified member requesting their own group's statement may read the
  // same three documents in one round trip. Keep cross-user reads staged.
  const path='functionalActivityDetails/'+uid;
  const [runtime,member,statement]=await db.documents(['functionalPerformanceRuntime/current','functionalPerformance/'+uid,...(own?[path]:[])]);
  if(member?.uid!==uid||member.institutionalGroup!==group)deny();
  if(!Number.isSafeInteger(runtime?.updatedAt)||member.updatedAt!==runtime.updatedAt)unavailable();
  const detail=own?statement:(await db.documents([path]))[0];
  if(detail?.updatedAt!==runtime.updatedAt||!Array.isArray(detail.sections))unavailable();
  const sections=detail.sections.slice();
  if(detail.pageCount){
    if(!Number.isSafeInteger(detail.pageCount)||detail.pageCount<1||detail.pageCount>100)unavailable();
    for(let i=0;i<detail.pageCount;i+=6){
      const pages=await db.documents(Array.from({length:Math.min(6,detail.pageCount-i)},(_,j)=>path+'/pages/'+(i+j)));
      for(const p of pages){
        if(p?.updatedAt!==runtime.updatedAt||!Array.isArray(p.entries))unavailable();
        sections.push({source:p.source,entries:p.entries});
      }
    }
  }
  const pending=await checklist(db,runtime.updatedAt,new Set([uid]),policy);
  if(pending.has(uid))sections.push({source:'FG',entries:pending.get(uid)});
  return {code:'FK_ACTIVITY_DETAILS',group,uid,sections};
}

// Only return labels for the authorized institutional group. Personal records,
// e-mail addresses, category documents and permission flags stay on the server.
export async function activityMembers(group,actor,admin,people,profiles,publication=false){
  const categories={team:['EFETIVO'],resident:['RESIDENTE','RESIDENTE_1','RESIDENTE_2','RESIDENTE_3'],substitute:['SUBSTITUTO']};
  const assignments=(await Promise.all(categories[group].map(value=>
    people.list('userCategories',[{field:'memberCategories',op:'ARRAY_CONTAINS',value}],401)))).flat();
  const candidates=assignments.filter(a=>validId(a.uid)&&typeof a.email==='string'&&
    assignedInstitutionalGroup(a,a)===group&&!isSystemOwnerEmail(a.email)&&
    (publication||canSeeActivityScore(a.uid,actor.uid,admin))&&!functionalOnly(a.uid,actor.scoredPolicy));
  if(candidates.length>400)unavailable();
  const rows=await profiles.getMany(candidates.map(a=>['users',a.uid]),['uid','email','displayName','sigla','access','active']);
  const members=new Map();
  for(const [i,p] of rows.entries()){
    const a=candidates[i];
    if(p?.active!==true||p.access!==true||p.uid!==a.uid||typeof p.email!=='string'||
       assignedInstitutionalGroup(a,p)!==group||a.id!==await institutionalAssignmentKey(p.email))continue;
    members.set(p.uid,{uid:p.uid,institutionalGroup:group,
      name:participantDisplayName(p.email,p.displayName?.trim()||p.sigla?.trim()||'Nome não cadastrado')});
  }
  return {code:'FK_ACTIVITY_MEMBERS',group,people:[...members.values()]};
}

export async function readActivity(actor,input,people,db,profiles,readFrozen){
  const {group,subjectUid,summaryAt}=input;
  const directory=input.directory===true;
  if(!groups.includes(group)||Object.keys(input).some(k=>!(directory?['group','directory']:['group','subjectUid','summaryAt']).includes(k))||
    (summaryAt!==undefined&&(subjectUid!==undefined||!Number.isSafeInteger(summaryAt)||summaryAt<=0))||
    (subjectUid!==undefined&&!validId(subjectUid)))throw fiError('FK_ACTIVITY_INPUT_INVALID',400);
  if(!validId(actor.uid)||actor.profile?.active!==true||actor.profile.access!==true||!actor.email)deny();
  const admin=actor.email==='wx2064@gmail.com'&&(actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true);
  if(functionalOnly(subjectUid,actor.scoredPolicy)||!canSeeActivityScore(subjectUid,actor.uid,admin))deny();
  if(subjectUid&&!admin&&subjectUid!==actor.uid)deny();
  const affiliation=admin?'team':assignedInstitutionalGroup(await people.get('userCategories',await institutionalAssignmentKey(actor.email)),actor);
  if(!admin&&affiliation!=='team'&&affiliation!==group)deny();
  if(readFrozen)return readFrozen(actor,group,admin,db,subjectUid);
  if(directory)return activityMembers(group,actor,admin,people,profiles);
  if(subjectUid)return details(db,group,subjectUid,subjectUid===actor.uid&&group===affiliation,actor.scoredPolicy);
  return classification(db,group,admin,actor.scoredPolicy,actor.uid,summaryAt);
}


async function classification(db,group,admin,policy,viewerUid,summaryAt){
  const [runtime]=await db.documents(['functionalPerformanceRuntime/current']);
  const reload={code:'FK_ACTIVITY_RELOAD',group};
  const view=runtime?.rankingView||(group==='team'&&runtime?.teamView);
  const packed=runtime?.[group+'Rows'];
  if(!view||!packed)return reload;
  const parsed=JSON.parse(packed);
  if(!Array.isArray(parsed))return reload;
  const rows=parsed.filter(row=>canSeeActivityScore(row?.uid,viewerUid,admin&&!summaryAt)&&!functionalOnly(row?.uid,policy));
  const {at,rankingMonitor,rules,totals}=JSON.parse(view);
  if(!Number.isSafeInteger(runtime.updatedAt)||rankingMonitor?.cutoff!==runtime.updatedAt||
    !Number.isSafeInteger(at)||at>Date.now()||!Array.isArray(rows)||rows.length>400||
    !Array.isArray(rules)||!Array.isArray(totals)||
    !rows.every(r=>validId(r.uid)&&r.updatedAt===runtime.updatedAt&&r.institutionalGroup===group))return reload;
  const members=new Set(rows.map(row=>row.uid));
  if(members.size!==rows.length)return reload;
  if(summaryAt===at&&members.has(viewerUid)&&rankingMonitor.stage==='ok'&&Date.now()-at<900000&&
     Date.now()-rankingMonitor.checkedAt<7200000){
   return {code:'ANE_CURRENT',group,uid:viewerUid,cutoff:runtime.updatedAt};
  }
  const [pending,currentTotals]=await Promise.all([
    checklist(db,runtime.updatedAt,members,policy),
    db.liveTotals?db.liveTotals([...members]):totals.filter(row=>members.has(row.uid))
  ]);
  for(const row of rows){
    for(const entry of pending.get(row.uid)||[])row.total+=entry.points;
  }
  // Balances were read live above. A recent successful batch needs no second source scan.
  const now=Date.now();
  const fresh=rankingMonitor.stage==='ok'&&Number.isSafeInteger(rankingMonitor.checkedAt)&&
    rankingMonitor.checkedAt<=now&&now-rankingMonitor.checkedAt<7200000&&now-at<60000&&!pending.size;
  return {...(policy?{scoredPolicy:policy}:{}),code:'FK_ACTIVITY_RANKING',group,centralScoringFrom:runtime.centralScoringFrom??null,
    rankingMonitor,canInspectAllActivityScores:admin,rows,rules,totals:currentTotals.filter(row=>members.has(row.uid)),confirmedAt:at,liveChecklist:pending.size>0,
    refreshNeeded:db.liveTotals?!fresh:now-at>=900000||!rankingMonitor.checkedAt||now-rankingMonitor.checkedAt>=7200000};
}
