import {createHash} from 'node:crypto';
import {activityEditionKey,monthlyPendingTitle} from '../communication/obligations.js';
import {readOverdueObligationScores} from './obligation-service.js';
import {isObligationBannerExempt,isSystemOwnerEmail} from '../src/system-account-exclusions.js';

export const MONTHLY_PENDING_PENALTIES='communicationMonthlyPendingPenalties';
const firstMonth='2027-01';
const surveysWithNativeCredit=new Set(['climate','stress','epidemiological']);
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

export async function captureMonthlyPendingPenalties(store,{month,cutoff},readParticipation=async()=>({})){
 if(await store.get(MONTHLY_PENDING_PENALTIES,month))return;
 const readTime=new Date(cutoff).toISOString();
 const scores=await readOverdueObligationScores(store,null,cutoff,{readTime,policy:await readParticipation()});
 const byMember=new Map();
 for(const score of scores){
  if(!byMember.has(score.uid))byMember.set(score.uid,new Map());
  byMember.get(score.uid).set(keyFor(score),score);
 }
 const candidates=[...byMember.keys()].sort();
 const profiles=(await Promise.all(Array.from({length:Math.ceil(candidates.length/100)},(_,i)=>
  store.getMany('users',candidates.slice(i*100,i*100+100),{readTime})))).flat();
 const entries=profiles.filter(user=>user?.active===true&&user.uid===user.id&&user.access===true&&!isSystemOwnerEmail(user.email)&&!isObligationBannerExempt(user.email))
  .map(({uid})=>{
   const pending=byMember.get(uid);
   const surveys=[...pending.values()].filter(score=>score.kind==='SURVEY'&&surveysWithNativeCredit.has(score.activityId))
    .map(({activityId,edition})=>({activityId,edition}));
   return {uid,keys:[...pending.keys()].sort(),...(surveys.length?{surveys}:{})};
  });
 await store.transaction(async tx=>{
  if(!await tx.get(MONTHLY_PENDING_PENALTIES,month))tx.create(MONTHLY_PENDING_PENALTIES,month,{cutoff,entries});
 });
}

export async function monthlyPendingScoreRows(store,subjectUid,completedScores=[]){
  const [records,scores]=await Promise.all([store.monthlyPendingPenalties?.()??[],completedScores]);
 const completed=new Map();
  for(const score of scores){
  if(!Number.isSafeInteger(score.completedAt)||score.completedAt<=0)continue;
  if(!completed.has(score.uid))completed.set(score.uid,new Map());
  const times=completed.get(score.uid),key=keyFor(score);
  times.set(key,Math.min(times.get(key)??Infinity,score.completedAt));
 }
 return records.flatMap(({cutoff,id,entries})=>entries.flatMap(({uid,keys,surveys})=>{
  if(subjectUid&&uid!==subjectUid)return [];
  const times=completed.get(uid);
  // Sources can confirm after the cutoff with an earlier submission time.
  const pending=new Set(keys.filter(key=>(times?.get(key)??Infinity)>cutoff));
  const pendingCount=pending.size;
  if(!pendingCount)return [];
  const pendingSurveys=(surveys??[]).filter(survey=>pending.has(keyFor({kind:'SURVEY',...survey})));
  return [{uid,kind:'MONTHLY',activityId:'monthly-pending-activities',edition:id,title:monthlyPendingTitle(pendingCount),
   status:'MONTHLY_PENDING',deadlineAt:cutoff,completedAt:null,pendingCount,...(pendingSurveys.length?{pendingSurveys}:{})}];
 }));
}
