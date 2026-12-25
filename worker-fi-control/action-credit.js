import {unscoredParticipant} from '../src/activity-eligibility.js';
import {fiError} from './store.js';

// Read the FK activation marker and the rule in the same transaction as the award.
export async function fiScoringPolicy(store,ruleId,at) {
  return (await fiScoringPolicies(store,[ruleId],at))[0];
}

export async function fiScoringPolicies(store,ruleIds,at) {
  if(!ruleIds.length)return [];
  const [runtime,...rules]=await store.getMany([['functionalPerformanceRuntime','current'],
    ...ruleIds.map(id=>['functionalScoringRules',id])]);
  return ruleIds.map((id,index)=>validatedPolicy(runtime?.centralScoringFrom,id,rules[index],at));
}

function validatedPolicy(from,ruleId,rule,at){
  const approval=ruleId.endsWith('-minimum');
  if(!Number.isSafeInteger(from)||from<=0||from>at||!Number.isInteger(rule?.points)||rule.points<1||rule.points>1000||
    !Number.isSafeInteger(rule.version)||rule.version<1||!Array.isArray(rule.revisions)||rule.revisions.length!==rule.version-1||
    !Number.isSafeInteger(rule.updatedAt)||rule.updatedAt<=0||rule.updatedAt>at||
    !Number.isSafeInteger((rule.revisions[0]??rule).updatedAt)||(rule.revisions[0]??rule).updatedAt>from)
    throw fiError('FI_SCORING_UNAVAILABLE',503);
  return {...(approval?{minimumPoints:rule.points}:{creditPoints:rule.points}),ruleId,ruleVersion:rule.version};
}

export async function recordActionCredit(tx, {id, uid, cents, title, actorUid, timestamp, policy, source='actions'}) {
  if(unscoredParticipant(uid))return {};
  if(policy.creditPoints!=null)cents=policy.creditPoints*100;
  else if(cents<policy.minimumPoints*100)throw fiError('FI_INPUT_INVALID',400);
  const scores = 'functionalContributionScores';
  const totals = 'functionalContributionTotals';
  const [prior, total] = await tx.getMany([[scores, id], [totals, uid]]);
  const aggregate = (total?.cents ?? 0) + cents;
  if (prior || !Number.isSafeInteger(cents) || cents <= 0 ||
      (total && (total.uid !== uid || !Number.isSafeInteger(total.cents))) || !Number.isSafeInteger(aggregate)) {
    throw fiError('FI_ACTION_CHANGED', 409);
  }
  tx.create(scores, id, {id, uid, source, title, cents, ...policy, version: 1, updatedBy: actorUid, updatedAt: timestamp});
  tx.set(totals, uid, {uid, cents: aggregate, lastScore: id, updatedAt: timestamp});
  return policy;
}
