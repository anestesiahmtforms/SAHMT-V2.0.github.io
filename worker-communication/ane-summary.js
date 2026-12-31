import {rankGroup} from '../src/functional-activity-ranking.js';
import {activityFromRanking} from '../src/functional-total-performance.js';
import {fail} from '../communication/domain.js';
import {boundedJson} from './google.js';

// Same signed-in FA request and App Check as the ranking. Fixed destination only.
export async function readNative(headers,fetchImpl,group,summaryAt){
 const authorization=headers.get('X-SAHMT-FA-Authorization'),appCheck=headers.get('X-SAHMT-FA-AppCheck');
 if(!authorization||!appCheck)throw fail('COMM_FORBIDDEN',403);
 const response=await fetchImpl('https://sahmt-fi-control.sahmt-fi-948f8565.workers.dev/v1/control',{
  method:'POST',headers:{Authorization:authorization,'X-Firebase-AppCheck':appCheck,
   Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
  body:JSON.stringify({action:'activity.read',input:{group,...(summaryAt?{summaryAt}:{})}}),cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw fail('COMM_SOURCE_UNAVAILABLE',503);
 const native=await boundedJson(response,3*1024*1024);
 if(summaryAt&&native?.code==='ANE_CURRENT')return native;
 if(fresh(native,Date.now()))return native;
 if(!['FK_ACTIVITY_RELOAD','FK_ACTIVITY_RANKING'].includes(native?.code)||native.group!==group)return null;
 const confirmed=await fetchImpl('https://sahmt-functional-auth-fk.sahmt-v2.workers.dev/v1/functional/activity-ranking',{
  method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
  body:JSON.stringify({faIdToken:authorization.slice(7),group}),cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(25000)
 });
 if(!confirmed.ok)return null;
 const result=await boundedJson(confirmed,3*1024*1024);
 return result.refreshNeeded?null:{...result,confirmedAt:Date.now()};

}

function fresh(native,now){
 const monitor=native?.rankingMonitor;
 const recent=(at,age)=>Number.isSafeInteger(at)&&at<=now&&now-at<age;
 // FI sets refreshNeeded when reading live contributions too. Check the actual
 // source times and monitor, independently of the full ranking refresh hint.
 return native?.code==='FK_ACTIVITY_RANKING'&&monitor?.stage==='ok'&&
    recent(native.confirmedAt,900000)&&recent(monitor.checkedAt,7200000);
}

// A private score is visible only in its owner's view. Never reuse that view
// for other people, even while calculating the reference maximum.
export function personalRows(native,people,group,uid,now,privateView=false){
 if(!fresh(native,now))return [];
 const ranked=rankGroup(native,{people},group);
 const result=[];
 for(const person of people){
  if(privateView&&person.uid!==uid)continue;
  const score=activityFromRanking(native,group,person.uid,ranked);
  if(score)result.push({uid:person.uid,group,points:score.points,maximum:score.maximum,
   percentage:score.percentage,cutoff:score.updatedAt,confirmedAt:native.confirmedAt,updatedAt:now});
 }
 return result;
}
export function ownSummary(native,people,group,uid,now){
 const row=personalRows(native,people,group,uid,now,true)[0];
 if(!row)return {unconfirmed:true};
 const {updatedAt,percentage,...result}=row;
 return result;
}
