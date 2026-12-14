import {assignedInstitutionalGroup,institutionalAssignmentKey} from '../src/institutional-group.js';
import {decodeFields} from '../worker-training/firestore.js';
import {fiError,FI_PROJECTS} from './store.js';
import {boundedJson} from '../worker-operational-domain/identity.js';

const deny=()=>{throw fiError('FK_AUTH_DENIED',403);};
const unavailable=()=>{throw fiError('FK_ACTIVITY_UNAVAILABLE',503);};
const groups=['team','resident','substitute'];
const preview=new Set(['dpQQwbRSRwUY9pQCTDgjQhGRO5g2','z5PsXmGoWUR6kgcUasZ6gEV6LZs1']);
const prefix='projects/'+FI_PROJECTS.FK+'/databases/(default)/documents/';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);

export function activityStore(fetchImpl,getAccessToken){
  async function read(method,body){
    const response=await fetchImpl('https://firestore.googleapis.com/v1/'+prefix.slice(0,-1)+':'+method,{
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
  return {documents,prepare:()=>getAccessToken().catch(()=>{})};
}

async function details(db,group,uid){
  const [runtime,member]=await db.documents(['functionalPerformanceRuntime/current','functionalPerformance/'+uid]);
  if(member?.uid!==uid||member.institutionalGroup!==group)deny();
  if(!Number.isSafeInteger(runtime?.updatedAt)||member.updatedAt!==runtime.updatedAt)unavailable();
  const path='functionalActivityDetails/'+uid;
  const [detail]=await db.documents([path]);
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
  return {code:'FK_ACTIVITY_DETAILS',group,uid,sections};
}

export async function readActivity(actor,input,people,db){
  const {group,subjectUid}=input;
  if(!groups.includes(group)||Object.keys(input).some(k=>!['group','subjectUid'].includes(k))||
    (subjectUid!==undefined&&!validId(subjectUid)))throw fiError('FK_ACTIVITY_INPUT_INVALID',400);
  if(!validId(actor.uid)||actor.profile?.active!==true||actor.profile.access!==true||!actor.email)deny();
  const admin=actor.email==='wx2064@gmail.com'&&(actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true);
  if(subjectUid&&(preview.has(subjectUid)||!admin&&subjectUid!==actor.uid))deny();
  const affiliation=admin?'team':assignedInstitutionalGroup(await people.get('userCategories',await institutionalAssignmentKey(actor.email)),actor);
  if(!admin&&affiliation!=='team'&&affiliation!==group)deny();
  if(subjectUid)return details(db,group,subjectUid);
  return classification(db,group,admin);
}


async function classification(db,group,admin){
  if(group!=='team')throw fiError('FK_ACTIVITY_INPUT_INVALID',400);
  const [runtime]=await db.documents(['functionalPerformanceRuntime/current']);
  const reload={code:'FK_ACTIVITY_RELOAD',group};
  if(!runtime?.teamView||!runtime.teamRows)return reload;
  const rows=JSON.parse(runtime.teamRows);
  const {at,rankingMonitor,rules,totals}=JSON.parse(runtime.teamView);
  if(!Number.isSafeInteger(runtime.updatedAt)||rankingMonitor?.cutoff!==runtime.updatedAt||
    !Number.isSafeInteger(at)||at>Date.now()||!Array.isArray(rows)||rows.length>400||
    !Array.isArray(rules)||!Array.isArray(totals)||
    !rows.every(r=>validId(r.uid)&&!preview.has(r.uid)&&r.updatedAt===runtime.updatedAt&&r.institutionalGroup===group))return reload;
  return {code:'FK_ACTIVITY_RANKING',group,centralScoringFrom:runtime.centralScoringFrom??null,
    rankingMonitor,canInspectAllActivityScores:admin,rows,rules,totals,confirmedAt:at,
    refreshNeeded:Date.now()-at>=900000||!rankingMonitor.checkedAt||Date.now()-rankingMonitor.checkedAt>=7200000};
}
