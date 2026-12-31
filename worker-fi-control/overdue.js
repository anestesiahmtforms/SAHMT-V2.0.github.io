import {participation} from '../src/activity-eligibility.js';
import {activityEdition,effectiveObligationDueAt,obligationScoreStatus,validateObligation} from '../communication/obligations.js';
import {indexChecked} from '../worker-communication/obligation-service.js';
import {fail} from '../communication/domain.js';
const unavailable=()=>fail('COMM_HISTORY_UNAVAILABLE',503);
const MESSAGES='communicationMessages',RECIPIENTS='communicationMessageRecipients',INDEX='communicationObligationIndex';
export async function readOverdueObligationScores(store,uids,serverNow,{readTime,policy={}}={}){
  // The recipient IDs and pending index are independent. Filter before reading any messages.
  const [members,current]=await Promise.all([uids,readTime?store.getAt(INDEX,'current',readTime):store.get(INDEX,'current')]);
  const subjects=members===null?null:new Set(members);
  const index=indexChecked(current);
  const ids=[...new Set(index.entries.filter(entry=>!subjects||subjects.has(entry.uid)).flatMap(entry=>entry.ids))];
  const read=async(collection,keys)=>(await Promise.all(
   Array.from({length:Math.ceil(keys.length/50)},(_,i)=>store.getMany(collection,keys.slice(i*50,i*50+50),{readTime}))
  )).flat();
  const messages=(await read(MESSAGES,ids)).filter(message=>message?.hasActivity&&
   obligationScoreStatus(message,{status:'PENDING'},serverNow)==='OVERDUE');
  const snapshots=await read(RECIPIENTS,messages.map(message=>message.id));
  const items=[];
  for(const [i,message] of messages.entries()){
   const activity=validateObligation(message.activity);
   if(!Array.isArray(snapshots[i]?.items))throw unavailable();
   const deadlineAt=effectiveObligationDueAt(message,undefined,serverNow);
   for(const row of snapshots[i].items){
    const rule=participation(row.uid,policy);
    if(rule.disabled||rule.optional||rule.since&&message.publishAt<=rule.since)continue;
    if(row.status==='PENDING'&&(!subjects||subjects.has(row.uid))){
     items.push({uid:row.uid,kind:activity.kind,activityId:activity.id,edition:activityEdition(activity),
      title:activity.title,deadlineAt,completedAt:null,status:'OVERDUE'});
    }
   }
  }
  return items;
 }
