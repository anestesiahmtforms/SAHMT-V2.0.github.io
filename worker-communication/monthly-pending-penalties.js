import {createHash} from 'node:crypto';
import {activityEditionKey} from '../communication/obligations.js';
import {readOverdueObligationScores} from './obligation-service.js';
import {isPreviewAccountEmail,isSystemOwnerEmail} from '../src/system-account-exclusions.js';

export const MONTHLY_PENDING_PENALTIES='communicationMonthlyPendingPenalties';
const firstMonth='2027-01';
const keyFor=({kind,activityId,edition})=>createHash('sha256')
 .update(activityEditionKey({kind,id:activityId,[kind==='TRAINING'?'version':'cycle']:edition})).digest('base64url');
const saoPauloClock=new Intl.DateTimeFormat('en-CA',{
 timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});

export function monthlyPendingWindow(timestamp){
 const local=Object.fromEntries(saoPauloClock.formatToParts(timestamp).map(({type,value})=>[type,value]));
 const month=local.year+'-'+local.month;
 // Firestore accepts reads at an exact time during the following hour.
 if(month<firstMonth||local.day!=='01'||local.hour!=='00')return null;
 const cutoff=timestamp-timestamp%1000-(Number(local.minute)*60+Number(local.second))*1000;
 return {month,cutoff};
}

export async function captureMonthlyPendingPenalties(store,{month,cutoff}){
 if(await store.get(MONTHLY_PENDING_PENALTIES,month))return;
 const readTime=new Date(cutoff).toISOString();
 const scores=await readOverdueObligationScores(store,null,cutoff,{readTime});
 const byMember=new Map();
 for(const score of scores){
  if(!byMember.has(score.uid))byMember.set(score.uid,new Set());
  byMember.get(score.uid).add(keyFor(score));
 }
 const candidates=[...byMember.keys()].sort();
 const profiles=(await Promise.all(Array.from({length:Math.ceil(candidates.length/100)},(_,i)=>
  store.getMany('users',candidates.slice(i*100,i*100+100),{readTime})))).flat();
 const entries=profiles.filter(user=>user?.active===true&&user.uid===user.id&&user.access===true&&!isSystemOwnerEmail(user.email)&&!isPreviewAccountEmail(user.email))
  .map(user=>({uid:user.uid,keys:[...byMember.get(user.uid)].sort()}));
 await store.transaction(async tx=>{
  if(!await tx.get(MONTHLY_PENDING_PENALTIES,month))tx.create(MONTHLY_PENDING_PENALTIES,month,{cutoff,entries});
 });
}

export async function monthlyPendingScoreRows(store,subjectUid,completedScores=[]){
 const records=await (store.monthlyPendingPenalties?.()??[]);
 const completed=new Map();
 for(const score of completedScores){
  if(!Number.isSafeInteger(score.completedAt)||score.completedAt<=0)continue;
  if(!completed.has(score.uid))completed.set(score.uid,new Map());
  const times=completed.get(score.uid),key=keyFor(score);
  times.set(key,Math.min(times.get(key)??Infinity,score.completedAt));
 }
 return records.flatMap(({cutoff,id,entries})=>entries.flatMap(({uid,keys})=>{
  if(subjectUid&&uid!==subjectUid)return [];
  const times=completed.get(uid);
  // Sources can confirm after the cutoff with an earlier submission time.
  const pendingCount=keys.filter(key=>(times?.get(key)??Infinity)>cutoff).length;
  if(!pendingCount)return [];
  return [{uid,kind:'MONTHLY',activityId:'monthly-pending-activities',edition:id,
   title:pendingCount===1?'Desconto mensal por 1 atividade obrigatória pendente':'Desconto mensal por '+pendingCount+' atividades obrigatórias pendentes',
   status:'MONTHLY_PENDING',deadlineAt:cutoff,completedAt:null,pendingCount}];
 }));
}
