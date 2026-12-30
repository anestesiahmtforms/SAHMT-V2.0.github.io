export function participationKey(uid){
  if(typeof uid!=='string'||!uid)return false;
  let a=2166136261,b=5381;
  for(const ch of uid){
    a=Math.imul(a^ch.charCodeAt(0),16777619);
    b=Math.imul(b,33)^ch.charCodeAt(0);
  }
  return 'p'+(a>>>0).toString(16)+'_'+(b>>>0).toString(16);
}

// Backward-compatible default until the administrator explicitly changes this profile.
// Keep voluntary members out of public results even before the FK policy arrives.
const voluntaryProfiles=new Set(['p66d5a155_3fdaf7cf','p40abc76a_ce0e9d22','pdb105841_27176261']);
let current={};
export function participation(uid,policy=current){
  const key=participationKey(uid);
  if(voluntaryProfiles.has(key)){
    const rule=policy?.[key]??{version:0,since:0};
    const active=rule.privateScore===true&&rule.disabled===false&&Number.isSafeInteger(rule.since)&&rule.since>0;
    return {...rule,optional:true,disabled:!active,unscored:!active,evaluationInactive:true};
  }
  return policy?.[key]??{disabled:false,version:0,since:0};
}
// The original private profile remains owner-only. The scoring administrator
// can inspect voluntary statements separately from the public leaderboard.
export function privateActivityScore(uid){
  const key=participationKey(uid);
  return key==='p3623178b_5cfc44f1'||voluntaryProfiles.has(key);
}
export function voluntaryParticipant(uid,policy=current){
  const rule=participation(uid,policy);
  return rule.optional===true||rule.unscored===true;
}
export function earnsPrivateCredit(uid,when,policy=current){
  const rule=participation(uid,policy);
  return rule.optional===true&&!rule.disabled&&when>rule.since;
}
export function exemptFromObligations(uid,policy=current){
  return functionalOnly(uid,policy)||voluntaryParticipant(uid,policy);
}
export function canSeeActivityScore(uid,viewerUid,inspect=false){
  return uid===viewerUid||!privateActivityScore(uid)||inspect===true&&voluntaryProfiles.has(participationKey(uid));
}
export function unscoredParticipant(uid,policy=current){return participation(uid,policy).unscored===true;}
export function participationBlocked(uid,policy=current){return !unscoredParticipant(uid,policy)&&functionalOnly(uid,policy);}
export function functionalOnly(uid,policy=current){return participation(uid,policy).disabled===true;}
export function setParticipationPolicy(policy){current=policy??{};}
export function afterReset(item,since){
  if(!since)return true;
  const value=item.completedAt??item.earnedAt??item.when??item.deadlineAt??item.createdAt??item.updatedAt;
  return (Number(value)||Date.parse(value))>since;
}
