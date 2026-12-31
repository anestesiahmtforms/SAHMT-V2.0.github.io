import {pendingFor} from './pending.js';
import {createHistoryReader} from './fh-score-history.js';
import {createFiStore,FI_PROJECTS,fiError} from './store.js';
import {createStore} from '../worker-communication/store.js';
import {recordActivityScore} from './receipt-score.js';
import {readOverdueObligationScores} from '../worker-fi-control/overdue.js';
import {monthlyPendingScoreRows,captureMonthlyPendingPenalties} from '../worker-fi-control/monthly-pending-penalties.js';
import {effectiveObligationDueAt,obligationScoreStatus,reconcileDecemberSurveyScore} from '../communication/obligations.js';
import {participation,canSeeActivityScore} from '../src/activity-eligibility.js';

export const collection='functionalReceiptLedger';
export const version='b979c72c98a7cc8d88207297bdcc3acd6394cdb5e27efd7dc069a0a56a048858';
const check=ok=>{if(!ok)throw fiError('FI_RECEIPT_INVALID');};
const bytes=s=>new TextEncoder().encode(s).length;
export function initial(since){return {version,since,pending:[],scores:[],months:[],pages:0};}
export async function applyReceipt(state,message,snapshot,base){
 check(message?.hasActivity&&message.activity&&snapshot?.messageId===message.id&&Array.isArray(snapshot.items));
 const {id,activity,publishAt,dueAt,status,activityDeadlineHistory,deadlineAdjusted,audienceValue,audienceType}=message;
 const bannerExcluded=state.pending.find(m=>m.id===id)?.bannerExcluded;
 const assignments=state.pending.filter(p=>p.id!==id);
 const uids=snapshot.items.filter(p=>p.status==='PENDING').map(p=>p.uid);
 if(status==='published'&&uids.length)assignments.push({id,...(bannerExcluded?{bannerExcluded}:{}),title:message.title,message:message.message,activity,publishAt,dueAt,status,activityDeadlineHistory,deadlineAdjusted,audienceValue,audienceType,hasActivity:true,uids});
 state.pending=assignments;
 const known=new Map(base.map(r=>[r.id,r]));
 for(const item of state.scores)known.set(item.id,item);
 const tx={get:async(_,k)=>known.get(k),set:(_,k,v)=>{
  const row={id:k,...v};known.set(k,row);
  state.scores=state.scores.filter(s=>s.id!==k);state.scores.push(row);
 }};
 for(const p of snapshot.items){
  if(p.status!=='COMPLETED'||!(p.confirmedAt>=state.since))continue;
  await recordActivityScore(tx,p.uid,activity,{deadlineAt:effectiveObligationDueAt(message,p.sourceCompletedAt??undefined,p.confirmedAt),
   completedAt:p.completedAt,status:obligationScoreStatus(message,p,p.confirmedAt),asOf:p.confirmedAt});
 }
}
function pendingView(state){
 const entries=new Map(),messages=new Map();
 for(const m of state.pending){
  messages.set(m.id,m);
  for(const uid of m.uids){if(!entries.has(uid))entries.set(uid,[]);entries.get(uid).push(m.id);}
 }
 const index={entries:Array.from(entries,([uid,ids])=>({uid,ids}))};
 return {getAt:async()=>index,get:async()=>index,getMany:async(c,ids)=>ids.map(id=>{
  const m=messages.get(id);
  return c==='communicationMessages'?m:{items:m.uids.map(uid=>({uid,status:'PENDING'}))};
 })};
}
export async function combine(state,base,months,policy,at){
 const merged=new Map(base.map(r=>[r.id,r]));
 for(const row of state.scores)merged.set(row.id,row);
 const saved=Array.from(merged.values(),({uid,kind,activityId,edition,title,deadlineAt,completedAt,status})=>({uid,kind,activityId,edition,title,deadlineAt,completedAt,status}));
 const monthly=await monthlyPendingScoreRows({monthlyPendingPenalties:()=>[...months,...state.months]},undefined,saved);
 const overdue=await readOverdueObligationScores(pendingView(state),null,at,{policy});
 return [...saved.map(row=>reconcileDecemberSurveyScore(row,at)),...overdue,...monthly];
}
function parse(doc){
 const state=JSON.parse(doc?.packed||'null');
 check(state?.version===version&&Number.isSafeInteger(state.since)&&Number.isInteger(state.pages)&&state.pages>=0&&state.pages<=100);
 return state;
}
let verifiedArchive;
export function ledger(getAccessToken,fetchImpl){
 const db=(projectId,allowedCollections,readOnly=true)=>createFiStore({projectId,allowedCollections,readOnly,getAccessToken,fetchImpl});
 const fk=db(FI_PROJECTS.FK,[collection],false);
 const archive=verifiedArchive??createHistoryReader(db(FI_PROJECTS.FH,['functionalScoreHistoryPages','functionalScoreHistoryVersions']),version);
 const ff=createStore({getToken:getAccessToken,fetchImpl});
 async function history(state,tx=fk){
  const rows=await archive.activityScores();
  verifiedArchive=archive;
  for(let i=0;i<state.pages;i++)rows.push(...JSON.parse((await tx.get(collection,'page-'+i)).packed));
  return rows;
 }
 async function save(tx,state){
  if(bytes(JSON.stringify(state.scores))>320000){
   check(state.pages<100);
   const packed=JSON.stringify(state.scores);
   check(bytes(packed)<900000);
   tx.create(collection,'page-'+state.pages++,{packed});state.scores=[];
  }
  const packed=JSON.stringify(state);check(bytes(packed)<950000);
  tx.set(collection,'current',{packed});
 }
 async function receive(key){
  check(typeof key==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(key));
  // Read the two original message documents only on publication or a receipt change.
  await fk.transaction(async tx=>{
   const state=parse(await tx.get(collection,'current'));
   const [m,s]=await Promise.all([ff.get('communicationMessages',key),ff.get('communicationMessageRecipients',key)]);
   await applyReceipt(state,m,s,await history(state,tx));
   await save(tx,state);
  });
 }
 async function rows(policy){
  const state=parse(await fk.get(collection,'current'));
  return combine(state,await history(state),await archive.monthlyPendingPenalties(),policy,Date.now());
 }
 async function close(window,policy){
  // Freeze the same message evidence at the original deadline, even on retries.
  const historical=createFiStore({projectId:FI_PROJECTS.FK,allowedCollections:[collection],readOnly:true,getAccessToken,
   fetchImpl:(url,init)=>fetchImpl(url,{...init,body:JSON.stringify({...JSON.parse(init.body),readTime:new Date(window.cutoff).toISOString()})})});
  const frozen=pendingView(parse(await historical.get(collection,'current')));
  const users=db(FI_PROJECTS.FA,['users']);
  const profiles=async(_,ids)=>(await users.getMany(ids.map(id=>['users',id]))).map((u,i)=>u&&({...u,id:ids[i]}));
  const adapter={
   get:async(_,id)=>parse(await fk.get(collection,'current')).months.find(m=>m.id===id),
   getAt:frozen.getAt,getMany:(c,ids,options)=>c==='users'?profiles(c,ids):frozen.getMany(c,ids,options),
   transaction:work=>fk.transaction(async tx=>{
    const state=parse(await tx.get(collection,'current'));
    let changed=false;
    await work({get:async(_,id)=>state.months.find(m=>m.id===id),create:(_,id,data)=>{state.months.push({id,...data});changed=true;}});
    if(changed)await save(tx,state);
   })
  };
  return captureMonthlyPendingPenalties(adapter,window,async()=>policy);
 }
 return {receive,rows,close,pending:async actor=>pendingFor(parse(await fk.get(collection,'current')),actor,Date.now())};
}
export async function historyResponse(actor,input,source,directory,profiles){
 const admin=actor.email==='wx2064@gmail.com'&&(actor.profile.role==='administrador_app'||actor.profile.permissions?.admin===true);
 const card=input.history==='card';
 const keys=card?['history','subjectUid']:['history','group'];
 if(Object.keys(input).some(k=>!keys.includes(k))||!card&&input.history!=='ranking')throw fiError('FK_ACTIVITY_INPUT_INVALID',400);
 const policy=actor.scoredPolicy;
 let people;
 if(card){
  const uid=input.subjectUid??actor.uid;
  if(typeof uid!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)||uid!==actor.uid&&!admin||!canSeeActivityScore(uid,actor.uid,admin))throw fiError('FK_AUTH_DENIED',403);
  const p=await profiles.get('users',uid);
  if(!p?.active||!p.access||p.uid!==uid)throw fiError('FK_AUTH_DENIED',403);
  people=[{uid}];
 }else people=(await directory()).people;
 const rows=await source.rows(policy);
 const byUid=new Map(people.map(p=>[p.uid,{...p,items:[]}]));
 for(const {uid,...item} of rows){
  const rule=participation(uid,policy);
  if(!rule.disabled&&!rule.optional)byUid.get(uid)?.items.push(item);
 }
 return card?[...byUid.values()][0]:{people:[...byUid.values()]};
}
