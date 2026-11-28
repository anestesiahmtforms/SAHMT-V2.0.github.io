import {collection, doc, getDocsFromServer, runTransaction, serverTimestamp} from 'firebase/firestore';
import {getFunctionalFirestore} from './functional-firebase.js';

export async function readScoreRules() {
  const snapshot = await getDocsFromServer(collection(getFunctionalFirestore(), 'functionalScoringRules'));
  return new Map(snapshot.docs.map(row => [row.id, row.data()]));
}

export async function saveScoreRule(id, rule, uid, version) {
  const db = getFunctionalFirestore();
  const ref = doc(db, 'functionalScoringRules', id);
  await runTransaction(db, async tx => {
    const prior = await tx.get(ref);
    if ((prior.data()?.version ?? 0) !== version) throw Error('RULE_CHANGED');
    tx.set(ref, {...rule, updatedAt: serverTimestamp(), updatedBy: uid, version: version + 1});
  });
}
