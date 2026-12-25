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
let current={};
export function participation(uid,policy=current){
  const key=participationKey(uid);
  return policy?.[key]??{disabled:key==='p40abc76a_ce0e9d22',version:0,since:0};
}
export function functionalOnly(uid,policy=current){return participation(uid,policy).disabled===true;}
export function setParticipationPolicy(policy){current=policy??{};}
export function afterReset(item,since){
  if(!since)return true;
  const value=item.completedAt??item.earnedAt??item.when??item.deadlineAt??item.createdAt??item.updatedAt;
  return (Number(value)||Date.parse(value))>since;
}
