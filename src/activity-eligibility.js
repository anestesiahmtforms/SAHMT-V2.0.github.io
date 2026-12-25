// Stable FA UID fingerprint for the functional-only exception. Never use this to grant access.
export function functionalOnly(uid){
  if(typeof uid!=='string'||uid.length!==28)return false;
  let a=2166136261,b=5381;
  for(const ch of uid){
    a=Math.imul(a^ch.charCodeAt(0),16777619);
    b=Math.imul(b,33)^ch.charCodeAt(0);
  }
  return a===1084999530&&b===-837903070;
}
