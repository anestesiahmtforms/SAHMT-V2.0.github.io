import {collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp} from 'firebase/firestore';
import {getFunctionalFirestore} from './functional-firebase.js';
import {creditActivityRuleIds} from './scoring-activity-links.js';

const consolidatedRules=new Set(['check-credit','check-debit','delay-debit',
  'event-report','event-pre','event-final','indicator-input','indicator-analysis','indicator-pre',
  'indicator-final','document-read','document-exam']);

export async function readScoreRules() {
  const snapshot = await getDocsFromServer(collection(getFunctionalFirestore(), 'functionalScoringRules'));
  return new Map(snapshot.docs.map(row => [row.id, row.data()]));
}

export async function loadOwnActivityRules(activities,rules) {
  const db=getFunctionalFirestore();
  const read=ids=>Promise.all([...ids].filter(id=>!rules.has(id)).map(async id=>{
    const row=await getDocFromServer(doc(db,'functionalScoringRules',id));
    rules.set(id,row.data()??null);
  }));
  let pending=activities.map(creditActivityRuleIds);
  while(pending.length){
    await read(new Set(pending.map(([id])=>id)));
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
  await runTransaction(db, async tx => {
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
  });
}
