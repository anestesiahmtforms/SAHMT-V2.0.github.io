import {collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp} from 'firebase/firestore';
import {getFunctionalFirestore} from './functional-firebase.js';
import {activityRuleId} from './functional-activity-ranking.js';

const consolidatedRules=new Set(['check-credit','check-debit','delay-debit',
  'event-report','event-pre','event-final','indicator-input','indicator-analysis','indicator-pre',
  'indicator-final','document-read','document-exam']);

export async function readScoreRules() {
  const snapshot = await getDocsFromServer(collection(getFunctionalFirestore(), 'functionalScoringRules'));
  return new Map(snapshot.docs.map(row => [row.id, row.data()]));
}

export function watchRankingScores(onChange,onError){
  const db=getFunctionalFirestore(),latest={};
  const watch=(name,key,decode)=>onSnapshot(collection(db,name),{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
    const changed=Boolean(latest[key]);
    if(changed&&!snapshot.docChanges().length)return;
    latest[key]=new Map(snapshot.docs.flatMap(row=>decode(row.id,row.data())));
    if(latest.performance&&latest.rules&&latest.contributions)onChange(latest,changed&&key==='performance');
  },onError);
  const stops=[
    watch('functionalPerformance','performance',(id,value)=>value?.uid===id&&Number.isFinite(value.total)?[[id,value]]:[]),
    watch('functionalScoringRules','rules',(id,value)=>[[id,value]]),
    watch('functionalContributionTotals','contributions',(id,value)=>value?.uid===id&&Number.isSafeInteger(value.cents)?[[id,value.cents/100]]:[])
  ];
  return ()=>stops.forEach(stop=>stop());
}
export async function loadOwnActivityRules(activities,rules) {
  const db=getFunctionalFirestore();
  const read=ids=>Promise.all([...ids].filter(id=>!rules.has(id)).map(async id=>{
    const row=await getDocFromServer(doc(db,'functionalScoringRules',id));
    rules.set(id,row.data()??null);
  }));
  await read(new Set(activities.map(activityRuleId)));
  await read(new Set(activities.filter(activity=>rules.get(activityRuleId(activity))?.points==null)
    .map(activity=>activity.kind)));
}

export async function saveScoreRule(id, rule, uid, version) {
  const db = getFunctionalFirestore();
  const ref = doc(db, 'functionalScoringRules', id);
  await runTransaction(db, async tx => {
    const prior = await tx.get(ref);
    const saved=prior.data();
    if ((saved?.version ?? 0) !== version) throw Error('RULE_CHANGED');
    const next={...rule, updatedAt: serverTimestamp(), updatedBy: uid, version: version + 1};
    if(consolidatedRules.has(id)){
      next.revisions=saved?.revisions?
        [...saved.revisions,{points:saved.points,version:saved.version,updatedAt:saved.updatedAt}]:[];
    }
    tx.set(ref,next);
  });
}
