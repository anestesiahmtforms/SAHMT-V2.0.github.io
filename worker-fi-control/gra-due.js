import {createHash} from 'node:crypto';
import {graMonthStatus} from '../src/gra-month.js';
import {graMonthPath,graPathOpen} from '../src/gra-folders.js';
import {participation,exemptFromObligations,privateActivityScore} from '../src/activity-eligibility.js';
import {isTestAccount,isSystemOwnerEmail} from '../src/system-account-exclusions.js';
import {fiError} from './store.js';

const interval=30*86400000;
const ref=['runtimePolicy','graDue'];
export const firstDeadline=c=>c.firstDeadline||graMonthStatus(c.period,[]).deadline;
export function due(c,phase){
 const date=phase===1?firstDeadline(c):c.deadline;
 const limit=Date.parse(date+'T23:59:59.999-03:00')+1;
 return phase===1?Math.min(limit,c.closedAt||Infinity):Math.max(limit,c.releasedAt||Infinity);
}
export async function scheduleGra(tx,cycles,phase){
 const queue=await tx.get(...ref)||{items:[]};
 for(const c of cycles){
  const start=due(c,phase);
  if(!Number.isFinite(start))throw fiError('FI_INPUT_INVALID',400);
  const i=queue.items.find(x=>x.id===c.id&&x.phase===phase);
  if(i&&i.start===start)continue;
  if(i&&i.round>1)throw fiError('FI_ACTION_CHANGED',409);
  const item={id:c.id,phase,start,round:1,next:start+interval};
  if(i)Object.assign(i,item);else queue.items.push(item);
 }
 tx.set(...ref,queue);
}
export function debtors(c,item,runtime,policy){
 const {phase,start,round}=item,opened=phase===1?c.createdAt:c.releasedAt;
 if(!opened||opened>=start||due(c,phase)!==start)return [];
 const eligible=new Set(),done=new Set();
 for(const r of (phase===1?c.responses:c.acks))done.add(r.uid);
 for(const r of c.regularizations||[])if(r.phase===phase&&r.at<start+round*interval)done.add(r.uid);
 for(const g of ['team','resident','substitute']){
  const rows=JSON.parse(runtime[g+'Rows']);
  if(!Array.isArray(rows)||!rows.length)throw fiError('FI_NOT_READY');
  for(const {uid,institutionalGroup} of rows){
   if(!uid||institutionalGroup!==g)throw fiError('FI_NOT_READY');
   if(done.has(uid)||exemptFromObligations(uid,policy)||privateActivityScore(uid)||
     (participation(uid,policy).since||0)>opened||item.remaining&&!item.remaining.includes(uid))continue;
   eligible.add(uid);
  }
 }
 return [...eligible];
}
export async function settleGra(rt,now){
 const fk=rt.graStore;
 const dueItem=q=>q?.items.filter(i=>i.next<=now).sort((a,b)=>a.next-b.next)[0];
 if(!dueItem(await fk.get(...ref)))return;
 const [runtime]=await rt.activity.documents(['functionalPerformanceRuntime/current']);
 if(!runtime||!runtime.updatedAt||now-runtime.updatedAt>3*86400000)throw fiError('FI_NOT_READY');
 return fk.transaction(async tx=>{
  const [queue,settings,folders]=await tx.getMany([ref,['runtimePolicy','scoredParticipation'],['runtimePolicy','graFolders']]);
  const item=dueItem(queue);
  if(!item)return;
  const c=await tx.get('functionalGraCycles',item.id);
  if(!c||!folders||!graPathOpen(folders,graMonthPath(c.formId,c.period))){
   item.next=now+86400000;item.paused=true;tx.set(...ref,queue);return;
  }
  if(item.paused){
   item.round=Math.floor((now-item.start)/interval)+1;
   item.next=item.start+item.round*interval;delete item.paused;tx.set(...ref,queue);return;
  }
  const candidates=debtors(c,item,runtime,settings?.members||{});
  const profiles=candidates.length?await rt.projections.FA.getMany(candidates.map(uid=>['users',uid]),['uid','email','active','access','createdAt']):[];
  const users=candidates.filter((uid,i)=>{
   const p=profiles[i];
   return p?.uid===uid&&p.active===true&&p.access===true&&p.email&&!isSystemOwnerEmail(p.email)&&!isTestAccount(p.email)&&
    !(Number(p.createdAt)>item.start);
  });
  const phase=item.phase===1?'I':'II',points=item.phase===1?(c.votePoints??1):(c.ackPoints??1);
  if(!Number.isInteger(points)||points<1||points>1000||users.length>220)throw fiError('FI_INPUT_INVALID',400);
  const ids=users.map(uid=>'gra-debit-'+createHash('sha256').update(JSON.stringify([c.id,phase,item.round,uid])).digest('hex'));
  const data=await tx.getMany(users.flatMap((uid,i)=>[['functionalContributionScores',ids[i]],['functionalContributionTotals',uid]]));
  users.forEach((uid,i)=>{
   if(data[i*2])return;
   const prior=data[i*2+1],id=ids[i],cents=-100*points;
   if(prior&&(prior.uid!==uid||!Number.isSafeInteger(prior.cents)))throw fiError('FI_ACTION_CHANGED',409);
   tx.create('functionalContributionScores',id,{id,uid,source:'occurrences',title:'Ocorrência · '+c.protocols[0]+' · Fase '+phase+' · '+(30*item.round)+' dias sem resposta',
    cents,ruleId:item.phase===1?'gra-vote-overdue':'gra-ack-overdue',ruleVersion:1,version:1,updatedBy:'gra-scheduler',updatedAt:now,activityAt:item.start+interval*item.round});
   tx.set('functionalContributionTotals',uid,{uid,cents:(prior?.cents??0)+cents,lastScore:id,updatedAt:now});
  });
  if(users.length){item.remaining=users;item.round++;item.next=item.start+item.round*interval;}
  else queue.items=queue.items.filter(x=>x!==item);
  tx.set(...ref,queue);
 });
}
