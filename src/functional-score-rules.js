import {collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp} from 'firebase/firestore';
import {getFunctionalFirestore,getFunctionalAuth} from './functional-firebase.js';
import {creditActivityRuleIds} from './scoring-activity-links.js';

const consolidatedRules=new Set(['satisfaction-result-ack','satisfaction-actions-ack','satisfaction-interaction-minimum','fi-quiz-bonus','fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack','check-credit','check-debit','delay-debit',
  'event-report','event-pre','event-final','indicator-input','indicator-analysis','indicator-pre',
  'indicator-final','document-read','document-exam',
  'participation-climate','participation-stress','participation-epidemiological','professional-proof','vaccination-history','vaccination-proof',
  'obligation-self','obligation-late','obligation-monthly']);

// Only the administrative editor may reuse a snapshot. Awards and ranking never use it.
let editor;
export async function readScoreRules(uid) {
  const db=getFunctionalFirestore(),user=getFunctionalAuth()?.currentUser;
  if(!uid||!user)throw Error('FK_SESSION_REQUIRED');
  const now=Date.now();
  if(!editor||editor.db!==db||editor.user!==user||editor.uid!==uid||now<editor.at||now-editor.at>=60000){
    editor={db,user,uid,at:now,request:getDocsFromServer(collection(db,'functionalScoringRules'))};
  }
  const entry=editor;
  try{
    const snapshot=await entry.request;
    if(getFunctionalAuth()?.currentUser!==user||entry!==editor)throw Error('FK_SESSION_CHANGED');
    return new Map(snapshot.docs.map(row=>[row.id,row.data()]));
  }catch(error){if(editor===entry)editor=null;throw error;}
}

export async function loadOwnActivityRules(activities,rules,additional=[]) {
  const db=getFunctionalFirestore();
  const read=ids=>Promise.all([...ids].filter(id=>!rules.has(id)).map(async id=>{
    const row=await getDocFromServer(doc(db,'functionalScoringRules',id));
    rules.set(id,row.data()??null);
  }));
  let pending=activities.map(creditActivityRuleIds);
  while(pending.length||additional.length){
    await read(new Set([...additional,...pending.map(([id])=>id)]));
    additional=[];
    pending=pending.flatMap(([id,...fallback])=>{
      const exact=rules.get(id);
      return fallback.length&&(exact?.points==null||Array.isArray(exact.revisions))?[fallback]:[];
    });
  }
}

export async function saveScoreRule(id, rule, uid, version) {
  if(id.startsWith('custom-'))throw Error('RULE_NOT_LINKED');
  const db = getFunctionalFirestore();
  const ref = doc(db, 'functionalScoringRules', id);
  editor=null;
  try{await runTransaction(db, async tx => {
    const prior = await tx.get(ref);
    const saved=prior.data();
    if ((saved?.version ?? 0) !== version) throw Error('RULE_CHANGED');
    const next={...rule, updatedAt: serverTimestamp(), updatedBy: uid, version: version + 1};
    if(/^(TRAINING|SURVEY)(-|$)/.test(id)){
      // Before versioning, the saved value applied to all prior receipts.
      next.revisions=saved?[...(saved.revisions??[]),{
        points:saved.points,version:saved.version,updatedAt:saved.updatedAt,
        ...(saved.revisions==null?{baseline:true}:{})
      }]:[];
    }else if(consolidatedRules.has(id)){
      next.revisions=saved?.revisions?
        [...saved.revisions,{points:saved.points,version:saved.version,updatedAt:saved.updatedAt}]:[];
    }
    tx.set(ref,next);
  });}finally{editor=null;}
}
