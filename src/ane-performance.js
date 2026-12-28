import {auth} from './firebase-auth.js';
import {getFunctionalAccess,readOwnInstitutionalGroup} from './functional-access.js';
import {readFunctionalActivityRanking} from './functional-client.js';
import {createCommunicationClient} from './communication-client.js';
import {rankGroup} from './functional-activity-ranking.js';
import {activityFromRanking} from './functional-total-performance.js';

export async function ownScore(session,allowed,signal){
 const user=session.user,uid=user.uid;
 const isCurrent=()=>allowed()&&session.user===user&&auth.currentUser?.uid===uid;
 if(!isCurrent()||import.meta.env.VITE_FK_FUNCTIONAL_ENABLED!=='true')return;
 const access=await getFunctionalAccess(session);
 if(!isCurrent()||!access.allowed)return;
 const group=access.group==='EQUIPE'?'team':access.rankingOnly?access.group:await readOwnInstitutionalGroup(user);
 if(!isCurrent()||!['team','resident','substitute'].includes(group))return;
 const client=createCommunicationClient({isCurrent});
 const dispose=()=>client.dispose();
 signal.addEventListener('abort',dispose,{once:true});
 try{
  const [native,ff]=await Promise.all([
   readFunctionalActivityRanking({faAuth:auth,uid,group,isCurrent,signal,fast:true}),
   client.request('ACTIVITY_RANKING',{group})
  ]);
  if(!isCurrent()||native.refreshNeeded||['error','waiting'].includes(native.rankingMonitor?.stage))return;
  const score=activityFromRanking(native,group,uid,rankGroup(native,ff,group));
  return score&&{points:score.points,maximum:score.maximum};
 }finally{signal.removeEventListener('abort',dispose);dispose();}
}
