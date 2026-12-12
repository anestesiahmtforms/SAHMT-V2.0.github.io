import {fiError} from './store.js';

export async function recordActionCredit(tx, {id, uid, cents, title, actorUid, timestamp, source='actions'}) {
  const scores = 'functionalContributionScores';
  const totals = 'functionalContributionTotals';
  const [prior, total] = await tx.getMany([[scores, id], [totals, uid]]);
  const aggregate = (total?.cents ?? 0) + cents;
  if (prior || !Number.isSafeInteger(cents) || cents <= 0 ||
      (total && (total.uid !== uid || !Number.isSafeInteger(total.cents))) || !Number.isSafeInteger(aggregate)) {
    throw fiError('FI_ACTION_CHANGED', 409);
  }
  tx.create(scores, id, {id, uid, source, title, cents, version: 1, updatedBy: actorUid, updatedAt: timestamp});
  tx.set(totals, uid, {uid, cents: aggregate, lastScore: id, updatedAt: timestamp});
}
