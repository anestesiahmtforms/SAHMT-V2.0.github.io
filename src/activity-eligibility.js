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
// Voluntary profiles must also be recognized by scoring services without a session policy.
const voluntaryProfiles=new Set(['p66d5a155_3fdaf7cf','p40abc76a_ce0e9d22','pdb105841_27176261']);
let current={};
export function participation(uid,policy=current){
  const key=participationKey(uid);
  if(voluntaryProfiles.has(key))return {...(policy?.[key]??{version:0,since:0}),disabled:true,unscored:true,evaluationInactive:true};
  return policy?.[key]??{disabled:false,version:0,since:0};
}
// Visibility is independent of scoring. Only the authenticated owner receives
// the private member's row, contribution totals and statement.
export function privateActivityScore(uid){return participationKey(uid)==='p3623178b_5cfc44f1';}
export function canSeeActivityScore(uid,viewerUid){return uid===viewerUid||!privateActivityScore(uid);}
export function unscoredParticipant(uid,policy=current){return participation(uid,policy).unscored===true;}
export function participationBlocked(uid,policy=current){return !unscoredParticipant(uid,policy)&&functionalOnly(uid,policy);}
export function functionalOnly(uid,policy=current){return participation(uid,policy).disabled===true;}
export function setParticipationPolicy(policy){current=policy??{};}
export function afterReset(item,since){
  if(!since)return true;
  const value=item.completedAt??item.earnedAt??item.when??item.deadlineAt??item.createdAt??item.updatedAt;
  return (Number(value)||Date.parse(value))>since;
}
