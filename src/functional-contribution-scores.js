import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore';
import {scoringModuleLinks} from './scoring-activity-links.js';
import {getFunctionalFirestore} from './functional-firebase.js';

const scores='functionalContributionScores';
const totals='functionalContributionTotals';
const pageSize=20;
const centsDisplay=cents=>cents/100;
const isAdjustment=source=>source==='checklist-adjustment'||source==='administrative-adjustment';
const validScore=(row,id)=>row?.id===id&&Number.isInteger(row.cents)&&row.cents>=0&&row.cents<=100000&&Number.isInteger(row.version);

export async function readContributionScores(ids){
 const db=getFunctionalFirestore(), pages=[];
 for(let offset=0;offset<ids.length;offset+=30)pages.push(ids.slice(offset,offset+30));
 const results=await Promise.all(pages.map(keys=>getDocsFromServer(query(collection(db,scores),where(documentId(),'in',keys)))));
 return new Map(results.flatMap(result=>result.docs.flatMap(row=>validScore(row.data(),row.id)?[[row.id,row.data()]]:[])));
}

export async function saveContributionScore(item,source,points,version,administratorUid,current){
 const cents=Math.round(points*100);
 if(source==='documents'||source==='occurrences'||!Number.isFinite(points)||Math.abs(points*100-cents)>1e-6||cents<0||cents>100000||item.nativePoints!==null||item.nativePending)
  throw Error('CONTRIBUTION_SCORE_INVALID');
 const db=getFunctionalFirestore(), entry=doc(db,scores,item.id), total=doc(db,totals,item.uid);
 return runTransaction(db,async tx=>{
  const [before,aggregate]=await Promise.all([tx.get(entry),tx.get(total)]);
  if(!current())throw Error('CONTRIBUTION_SESSION_CHANGED');
  const previous=before.data();
  const priorTotal=aggregate.data();
  if(priorTotal&&(priorTotal.uid!==item.uid||!Number.isSafeInteger(priorTotal.cents)))throw Error('CONTRIBUTION_SCORE_CHANGED');
  if(previous&&(previous.uid!==item.uid||previous.source!==source||!validScore(previous,item.id)))throw Error('CONTRIBUTION_SCORE_CHANGED');
  // A retry after a lost response must leave the recorded score and total intact.
  if(previous?.cents===cents)return previous;
  if((previous?.version??0)!==version)throw Error('CONTRIBUTION_SCORE_CHANGED');
  const next={id:item.id,uid:item.uid,source,title:item.reference?'Ocorrência · '+item.reference:item.title,
   cents,version:version+1,updatedBy:administratorUid,updatedAt:serverTimestamp()};
  const nextTotal=(priorTotal?.cents??0)+(cents-(previous?.cents??0));
  if(!Number.isSafeInteger(nextTotal))throw Error('CONTRIBUTION_SCORE_CHANGED');
  tx.set(entry,next);
  tx.set(total,{uid:item.uid,cents:nextTotal,lastScore:item.id,updatedAt:serverTimestamp()});
  return next;
 });
}

export async function readContributionTotals(){
 const snapshot=await getDocsFromServer(collection(getFunctionalFirestore(),totals));
 return new Map(snapshot.docs.flatMap(row=>{
  const value=row.data();
  return value.uid===row.id&&Number.isSafeInteger(value.cents)?[[row.id,centsDisplay(value.cents)]]:[];
 }));
}

export async function readContributionHistory(uid,after=null,onTotal=()=>{}){
 const db=getFunctionalFirestore();
 const total=after?null:await getDocFromServer(doc(db,totals,uid));
 const points=centsDisplay(total?.data()?.cents??0);
 if(total)onTotal(points);
 // Grades and their aggregate are always committed together, including zero grades.
 if(total&&!total.exists())return {total:0,rows:[],next:null};
 const snapshot=await getDocsFromServer(query(collection(db,scores),where('uid','==',uid),orderBy(documentId()),...(after?[startAfter(after)]:[]),limit(pageSize)));
 return {total:points,rows:snapshot.docs.filter(row=>{
  const data=row.data();
  return validScore(data,row.id)||(isAdjustment(data.source)&&data.id===row.id&&Number.isInteger(data.version)&&Number.isSafeInteger(data.cents)&&data.cents<0);
 }).map(row=>{
  const {title,source,cents}=row.data();
  const data=row.data();
  const at=isAdjustment(source)?(data.activityAt??data.updatedAt):data.updatedAt;
  return {title,source,points:centsDisplay(cents),...(at?{when:at.toMillis?.()??at}:{})};
 }),next:snapshot.docs.length===pageSize?snapshot.docs.at(-1):null};
}

export async function saveAdministrativeAdjustment({uid,actorUid,theme,points,reason,requestId},current){
 const cents=Math.round(points*100);
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid||'')||!Object.hasOwn(scoringModuleLinks,theme)||
    !Number.isFinite(points)||Math.abs(points*100-cents)>1e-6||cents===0||Math.abs(cents)>100000||
    typeof reason!=='string'||reason.trim().length<8||reason.trim().length>140||
    !/^[a-f0-9-]{36}$/.test(requestId||''))throw Error('FK_ADJUSTMENT_INVALID');
 const title='Ajuste administrativo · '+theme+' · '+reason.trim();
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(requestId));
 const id=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
 const db=getFunctionalFirestore(),entry=doc(db,scores,id),total=doc(db,totals,uid);
 return runTransaction(db,async tx=>{
  const [saved,aggregate]=await Promise.all([tx.get(entry),tx.get(total)]);
  if(!current())throw Error('FK_ADJUSTMENT_SESSION_CHANGED');
  const prior=saved.data(),balance=aggregate.data();
  if(prior){
   if(prior.uid!==uid||prior.title!==title||prior.cents!==cents||prior.source!=='administrative-adjustment'||prior.updatedBy!==actorUid)
    throw Error('FK_ADJUSTMENT_CHANGED');
   return;
  }
  if(balance&&(balance.uid!==uid||!Number.isSafeInteger(balance.cents)))throw Error('FK_ADJUSTMENT_CHANGED');
  const next=(balance?.cents??0)+cents;
  if(!Number.isSafeInteger(next))throw Error('FK_ADJUSTMENT_CHANGED');
  const updatedAt=serverTimestamp();
  tx.set(entry,{id,uid,source:'administrative-adjustment',theme,reason:reason.trim(),title,cents,version:1,updatedBy:actorUid,updatedAt});
  tx.set(total,{uid,cents:next,lastScore:id,updatedAt});
 });
}
