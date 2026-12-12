import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getOperationalModuleDatabase} from './operational-module-firebase.js';
import {fjScoringConfigId,fjPublishedRule} from './fj-scoring-policy.js';

const serviceDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
function state(data){
  const day=serviceDay.format(new Date());
  const current={revision:0,draft:null,versions:[],...data,day};
  fjPublishedRule(current.versions,day);
  return current;
}
const reference=db=>doc(db,'fjScoringConfig',fjScoringConfigId);

export async function readFjScoring(uid){
  const db=await getOperationalModuleDatabase('FJ',uid,{realtime:true});
  return state((await getDocFromServer(reference(db))).data());
}

export async function saveFjScoring(uid,action,revision,config){
  const db=await getOperationalModuleDatabase('FJ',uid,{realtime:true});
  const ref=reference(db);
  await runTransaction(db,async tx=>{
    const current=state((await tx.get(ref)).data());
    if(current.revision!==revision)throw Error('FJ_RULE_CONFLICT');
    const draft={effectiveDay:config.effectiveDay,delayDebit:config.delayDebit,
      absenceDebit:config.absenceDebit,justification:config.justification.trim()};
    const publication=action==='publish';
    if(!publication&&action!=='draft')throw Error('FJ_RULE_INVALID');
    if(publication&&(draft.effectiveDay<=current.day||draft.effectiveDay<=(current.versions.at(-1)?.effectiveDay??'')))throw Error('FJ_RULE_DATE');
    const versions=publication?[...current.versions,{...draft,version:current.versions.length+1,
      publishedAt:Date.now(),publishedBy:uid}]:current.versions;
    tx.set(ref,{revision:revision+1,draft:publication?null:draft,versions,updatedAt:serverTimestamp(),updatedBy:uid});
  });
  return readFjScoring(uid);
}
