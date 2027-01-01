import {rankGroup} from '../src/functional-activity-ranking.js';
import {activityFromRanking} from '../src/functional-total-performance.js';
import {canSeeActivityScore,privateActivityScore,participation,functionalOnly} from '../src/activity-eligibility.js';
import {activityMembers} from './activity-reading.js';
import {readPolicy} from './participation.js';
import {fiError} from './store.js';

const collection='functionalPerformanceRuntime';
const groups=['team','resident','substitute'];
const assert=ok=>{if(!ok)throw fiError('FK_SNAPSHOT_INCOMPLETE');};
const key=group=>'fixed-'+group;

function topics(entries,rule){
 const sections=new Map();
 for(const row of entries){
  if(rule.since&&row.updatedAt<=rule.since)continue;
  assert(Number.isSafeInteger(row.cents));
  const adjustment=['checklist-adjustment','administrative-adjustment'].includes(row.source);
  const source=adjustment?'ADMINISTRATIVE_ADJUSTMENT':/^clinical-ead-\d{4}$/.test(row.source)?'CLINICAL_EDUCATION':'CONTRIBUTION';
  if(!sections.has(source))sections.set(source,[]);
  const at=row.activityAt,time=typeof at==='number'?at:Date.parse(at);
  const when=adjustment&&(/^\d{4}-\d{2}-\d{2}$/.test(at)?at:Number.isSafeInteger(time)&&time>0&&time);
  sections.get(source).push({label:row.title,when:when||row.updatedAt,points:row.cents/100});
 }
 return [...sections].map(([source,entries])=>({source,entries}));
}

export function calculateGroup(group,runtime,policy,people,items,rules,totals,entries,details){
 const cutoff=runtime.updatedAt,rows=JSON.parse(runtime[group+'Rows']);
 assert(Array.isArray(rows)&&rows.every(r=>r.updatedAt===cutoff&&r.institutionalGroup===group&&Number.isFinite(r.total)));
 const native={group,rows,rules,totals,scoredPolicy:policy,centralScoringFrom:runtime.centralScoringFrom,rankingMonitor:{cutoff}};
 const directory=people.map(p=>({...p,items:items.filter(r=>r.uid===p.uid).map(({uid,...r})=>r)}));
 const ranked=rankGroup(native,{people:directory},group);
 let position=0;
 return ranked.map((person,index)=>{
  const uid=person.uid,rule=participation(uid,policy);
  const score=activityFromRanking(native,group,uid,ranked);
  if(rows.some(r=>r.uid===uid))assert(score&&score.points===person.total);
  const detail=details.get(uid);
  if(score)assert(detail?.updatedAt===cutoff&&Array.isArray(detail.sections));
  const sections=[...(detail?.sections||[]),...topics(entries.filter(r=>r.uid===uid),rule)];
  const rank=Number.isFinite(person.total)?privateActivityScore(uid)?index+1:++position:null;
  return {...person,score,rank,activities:[...person.activities],replacedCredits:[...person.replacedCredits],sections,since:rule.since||0};
 });
}

export async function publishRanking(rt,{dry=false,minimum=0}={}){
 const store=rt.analysisScores;
 const [runtime,prior]=await rt.activity.documents([collection+'/current',collection+'/fixed-team']);
 const cutoff=runtime?.updatedAt;
 assert(Number.isSafeInteger(cutoff)&&cutoff>=minimum);
 if(!dry&&prior?.cutoff>=cutoff)return {code:'CURRENT',cutoff:prior.cutoff};
 const policy=await readPolicy(rt.participationDb);
 const [members,items,[input]]=await Promise.all([
  Promise.all(groups.map(group=>activityMembers(group,{scoredPolicy:policy},false,rt.participantGroups,rt.projections.FA,true))),
  rt.receipts().rows(policy),rt.activity.documents([collection+'/fixed-input'])
 ]);
 assert(input?.cutoff===cutoff);
 const {catalog,entries,totals}=JSON.parse(input.packed);
 const rules=catalog.filter(r=>/^(TRAINING|SURVEY)(-|$)/.test(r.id)||['obligation-self','obligation-late','obligation-monthly'].includes(r.id)).map(r=>({...r,documentId:r.id}));
 const ids=groups.flatMap(g=>JSON.parse(runtime[g+'Rows']).map(r=>r.uid));
 assert(ids.length>0&&new Set(ids).size===ids.length);
 const statements=await rt.activity.documents(ids.map(id=>'functionalActivityDetails/'+id));
 const details=new Map();
 for(const [i,detail] of statements.entries()){
  if(!detail)continue;
  if(detail.pageCount){
   assert(Number.isSafeInteger(detail.pageCount)&&detail.pageCount<=100);
   const pages=await rt.activity.documents(Array.from({length:detail.pageCount},(_,j)=>'functionalActivityDetails/'+ids[i]+'/pages/'+j));
   for(const page of pages){assert(page?.updatedAt===cutoff&&Array.isArray(page.entries));detail.sections.push({source:page.source,entries:page.entries});}
  }
  details.set(ids[i],detail);
 }
 const docs=groups.map((group,i)=>{
  const rows=calculateGroup(group,runtime,policy,members[i].people,items,rules,totals,entries,details);
  const packed=JSON.stringify(rows);
  assert(new TextEncoder().encode(packed).length<950000);
  return {group,cutoff,packed,monitor:JSON.stringify({cutoff,publishedAt:runtime.publishedAt,checkedAt:cutoff,stage:'ok',samples:runtime.rankingSamples||{}})};
 });
 const sizes=docs.map(d=>[d.group,JSON.parse(d.packed).length,new TextEncoder().encode(d.packed).length]);
 if(!dry)await store.transaction(async tx=>{
  const [live,previous]=await tx.getMany([[collection,'current'],[collection,'fixed-team']]);
  assert(live?.updatedAt===cutoff);
  if(previous?.cutoff>=cutoff)return;
  for(const doc of docs)tx.set(collection,key(doc.group),doc);
 });
 return {code:dry?'VERIFIED':'PUBLISHED',cutoff,sizes};
}

export async function frozenRanking(actor,group,admin,db,subjectUid){
 const [doc]=await db.documents([collection+'/'+key(group)]);
 assert(doc?.group===group&&Number.isSafeInteger(doc.cutoff));
 const rows=JSON.parse(doc.packed).filter(r=>canSeeActivityScore(r.uid,actor.uid,admin)&&
   !functionalOnly(r.uid,actor.scoredPolicy)&&(participation(r.uid,actor.scoredPolicy).since||0)===r.since);
 if(subjectUid){
  const row=rows.find(r=>r.uid===subjectUid);
  if(!row||subjectUid!==actor.uid&&!admin)throw fiError('FK_AUTH_DENIED',403);
  return {code:'FK_ACTIVITY_DETAILS',group,uid:subjectUid,cutoff:doc.cutoff,sections:row.sections};
 }
 const fixed=rows.map(({uid,name,group,total,rank,score,activities,replacedCredits})=>({
  uid,name,group,total,rank,score,...(uid===actor.uid||admin?{activities,replacedCredits}:{})
 }));
 return {code:'FK_FIXED',group,fixed,rankingMonitor:JSON.parse(doc.monitor),confirmedAt:doc.cutoff,canInspectAllActivityScores:admin,totals:[]};
}
