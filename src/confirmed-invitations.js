// Optional, tab-local announcements. Reading this snapshot never starts a request.
// Only the Central can supply campaign dates and launchers. Never persist them.
const confirmed=new WeakMap();
export function invitationPublisher(owner){
 if(!owner)return ()=>{};
 const token={};
 confirmed.set(owner,{token,rows:[]});
 return rows=>{
  if(confirmed.get(owner)?.token!==token)return;
  if(rows===null){confirmed.delete(owner);return;}
  confirmed.set(owner,{token,rows:rows.filter(r=>!r.unavailable)});
 };
}
export function confirmedInvitations(owner){
 return confirmed.get(owner)?.rows||[];
}
