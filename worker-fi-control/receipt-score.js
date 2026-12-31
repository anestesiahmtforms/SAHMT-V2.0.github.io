import {isPhaseOne} from '../communication/phase-one.js';
import {createHash} from 'node:crypto';
import {activityEdition,activityEditionKey,decemberSurveyReopening,reconcileDecemberSurveyScore} from '../communication/obligations.js';
export const ACTIVITY_SCORES='communicationActivityScores';
export const activityScoreId=(uid,activity)=>createHash('sha256').update(JSON.stringify([uid,activityEditionKey(activity)])).digest('hex');
export async function recordActivityScore(tx,uid,activity,{deadlineAt,completedAt,status,asOf}){
 // FI has already credited each result receipt in FK. Keep the normal late rule only.
 if(isPhaseOne(activity)&&status==='COMPLETED')return;
 const key=activityScoreId(uid,activity),existing=await tx.get(ACTIVITY_SCORES,key);
 const corrected=existing&&reconcileDecemberSurveyScore(existing,asOf);
 const reopening=decemberSurveyReopening(activity,asOf);
 if(existing&&reopening&&corrected.status==='COMPLETED'){
  if(existing.status!==corrected.status||existing.deadlineAt!==corrected.deadlineAt){
   const {id:_recordId,...record}=corrected;
   tx.set(ACTIVITY_SCORES,key,record);
  }
  return;
 }
 if(!existing||reopening&&status==='COMPLETED'||!reopening&&existing.status!=='LATE'&&status==='LATE'){
  tx.set(ACTIVITY_SCORES,key,{uid,kind:activity.kind,activityId:activity.id,edition:activityEdition(activity),title:activity.title,
   deadlineAt,completedAt,status,...(reopening&&deadlineAt!==reopening.dueAt?{deadlineAdjusted:true}:{})});
 }
}
