import {auth} from './firebase-auth.js';
import {getFunctionalAccess,readOwnInstitutionalGroup} from './functional-access.js';
import {createCommunicationClient} from './communication-client.js';

export async function ownScore(session,allowed,signal,refresh=false){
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
  const result=await client.request('ACTIVITY_RANKING',{group,personal:true,...(refresh?{refresh:true}:{})});
  if(!isCurrent())return;
  if(result?.uid===uid&&result.group===group&&Number.isFinite(result.points)&&Number.isFinite(result.maximum)&&
     Number.isSafeInteger(result.cutoff)&&Number.isSafeInteger(result.confirmedAt))
    return {points:result.points,maximum:result.maximum,cutoff:result.cutoff,updatedAt:result.updatedAt||result.confirmedAt};
 }finally{signal.removeEventListener('abort',dispose);dispose();}
}
