import {collection,initial,version as pinned,applyReceipt,combine} from '../worker-fi-control/receipt-ledger.js';
import {firebaseCliAccountToken as token} from './lib/firebase-cli-account-token.js';
import {createStore} from '../worker-communication/store.js';
import {readOverdueObligationScores} from '../worker-communication/obligation-service.js';
import {monthlyPendingScoreRows} from '../worker-communication/monthly-pending-penalties.js';
import {createFiStore,FI_PROJECTS} from '../worker-fi-control/store.js';
import {readPolicy} from '../worker-fi-control/participation.js';
import {activityStore,readActivity} from '../worker-fi-control/activity-reading.js';
import {createHistoryReader} from '../worker-fi-control/fh-score-history.js';
import {rankGroup} from '../src/functional-activity-ranking.js';
import {canSeeActivityScore,functionalOnly,participation} from '../src/activity-eligibility.js';
import {isSystemOwnerEmail,participantDisplayName} from '../src/system-account-exclusions.js';
import {reconcileDecemberSurveyScore} from '../communication/obligations.js';
import {isDeepStrictEqual as equal} from 'node:util';
const version=process.argv[2];
if(!/^[a-f0-9]{64}$/.test(version))throw Error('VERSION_REQUIRED');
const keys={};
for(const [key,address] of Object.entries({FA:'anestesiahmtforms',FK:'anestesiahmtaula',FG:'sahmtcheck',FH:'etiquetassahmt',FF:'anestesiahmtforms6'})){
 const t=await token(address+'@gmail.com');keys[key]=async()=>t;
}
const at=Date.now()-2000,readTime=new Date(at).toISOString();
function fixed(url,init){
 if(/:(batchGet|runQuery)$/.test(url))init={...init,body:JSON.stringify({...JSON.parse(init.body),readTime})};
 return fetch(url,init);
}
const db=(key,...allowedCollections)=>createFiStore({projectId:FI_PROJECTS[key],getAccessToken:keys[key],allowedCollections,readOnly:true,fetchImpl:fixed});
const fa=db('FA','users','userCategories'),fk=db('FK','runtimePolicy');
const admin={uid:'audit',email:'wx2064@gmail.com',profile:{active:true,access:true,role:'administrador_app'},scoredPolicy:await readPolicy(fk)};
const native=activityStore(async(url,init)=>{
 if(url.includes('/'+FI_PROJECTS.FG+'/'))init.headers.Authorization='Bearer '+await keys.FG();
 return fixed(url,init);
},keys.FK);
const ff=createStore({getToken:keys.FF,fetchImpl:fixed});
const fh=createHistoryReader(db('FH','functionalScoreHistoryPages','functionalScoreHistoryVersions'),version);
const policy=admin.scoredPolicy;
const overdue=await readOverdueObligationScores(ff,null,at,{readTime,policy});
async function rows(store){
 const saved=await store.activityScores();
 const monthly=await monthlyPendingScoreRows(store,undefined,saved);
 return [...saved.map(({id,uid,kind,activityId,edition,title,deadlineAt,completedAt,status})=>reconcileDecemberSurveyScore({uid,kind,activityId,edition,title,deadlineAt,completedAt,status},at)),...overdue,...monthly];
}
const old=await rows(ff);
const stateDb=createFiStore({projectId:FI_PROJECTS.FK,getAccessToken:keys.FK,allowedCollections:[collection]});
const current=await stateDb.get(collection,'current');
const baseline=await fh.activityScores();
if(version!==pinned)throw Error('WRONG_VERSION');
const state=current?JSON.parse(current.packed):initial(at);
if(!current){
 const index=await ff.getAt('communicationObligationIndex','current',readTime);
 const ids=[...new Set(index.entries.flatMap(e=>e.ids))];
 for(const id of ids){
  const message=await ff.getAt('communicationMessages',id,readTime);
  if(!message?.hasActivity||message.status!=='published')continue;
  const snap=await ff.getAt('communicationMessageRecipients',id,readTime);
  await applyReceipt(state,message,snap,baseline);
 }
}
if(state.version!==version||state.pages)throw Error('AUDIT_VERSION');
const next=await combine(state,baseline,await fh.monthlyPendingPenalties(),policy,at);
if(!equal(old.map(r=>JSON.stringify(r)).sort(),next.map(r=>JSON.stringify(r)).sort()))throw Error('HISTORY_DIFF');
console.log({readTime,items:old.length,overdue:overdue.length});
const users=await ff.eligibleRecipients();
let failed=false;
for(const group of ['team','resident','substitute']){
 const viewers=[admin,...users.filter(u=>u.uid===u.id&&u.institutionalGroup===group&&!isSystemOwnerEmail(u.email)&&!functionalOnly(u.uid,policy)&&!canSeeActivityScore(u.uid,admin.uid,true)).map(u=>({uid:u.uid,email:u.email,profile:{active:true,access:true},scoredPolicy:policy}))];
 for(const actor of viewers){
 const base=await readActivity(actor,{group},fa,native);
 if(base.code!=='FK_ACTIVITY_RANKING')throw Error('NATIVE_RELOAD');
 const directory=await readActivity(actor,{group,directory:true},fa,native,fa);
 const previous=users.filter(u=>u.uid===u.id&&canSeeActivityScore(u.uid,actor.uid,actor===admin)&&u.institutionalGroup===group&&!isSystemOwnerEmail(u.email)&&!functionalOnly(u.uid,policy)).map(u=>({uid:u.uid,institutionalGroup:group,name:participantDisplayName(u.email,u.displayName?.trim()||'Nome não cadastrado')}));
 const calculate=(people,items)=>rankGroup(base,{people:people.map(p=>({...p,items:participation(p.uid,policy).optional?[]:items.filter(i=>i.uid===p.uid).map(({uid,...item})=>item)}))},group);
 const a=calculate(previous,old),b=calculate(previous,next),c=calculate(directory.people,next);
 console.log({group,privateView:actor!==admin,previous:a.length,current:c.length,history:equal(a,b),directory:equal(b,c),missing:a.filter(p=>!c.some(q=>q.uid===p.uid)).length,changed:a.filter(p=>c.some(q=>q.uid===p.uid&&q.total!==p.total)).length});
 if(!equal(a,b)||!equal(b,c))failed=true;
}
}
if(failed)throw Error('RANKING_DIFF');

if(!current&&process.argv[3]==='--initialize'){
 const packed=JSON.stringify(state);
 if(Buffer.byteLength(packed)>500000)throw Error('STATE_SIZE');
 await stateDb.transaction(async tx=>tx.create(collection,'current',{packed}));
 if((await stateDb.get(collection,'current')).packed!==packed)throw Error('STATE_DIFF');
 console.log('FK_VERIFIED',state.pending.length);
}
