import {normalizeEventType} from '../src/event-form.js';
import {isValidDateKey} from '../src/schedule-date.js';
import {fail} from './identity.js';
import {fjPublishedRule,fjScoringConfigId,fjScoringRule} from '../src/fj-scoring-policy.js';

const absenceType = type => type === 'ausencia' || type === 'falta';
const noScoreStatuses = ['CANCELED','CANCELLED','CANCELADO','EXCLUIDO','DELETED'];
const currentReview=(event,review)=>Number.isSafeInteger(event.version)&&review?.eventVersion===event.version&&
  review.date===event.date&&review.memberSigla===event.memberSigla&&Number.isInteger(review.points)&&review.points<=0&&review.points>=-1000;

export function fjEventPoints(event, review, rule) {
  if (event?.active !== true || noScoreStatuses.includes(String(event.status).toUpperCase())) return 0;
  const type = normalizeEventType(event.eventType);
  if (absenceType(type)) return currentReview(event,review)?review.points:0;
  if (type !== 'atraso') return 0;
  const multiple = String(event.delayMultiple);
  if (!/^[0-6]$/.test(multiple)) throw fail('DOMAIN_FJ_DELAY_INVALID');
  const points=Number(multiple)*(rule?.delayDebit??1);
  return points ? -points : 0;
}

// Called after reading the event and ledger in the same transaction that will
// acknowledge the delivery. Their versions remain bound through the commit.
export async function applyFjScore(tx, eventId, event, previous) {
  const type = normalizeEventType(event?.eventType);
  const version = Number.isSafeInteger(event?.version) ? {eventVersion:event.version} : {};
  if (version.eventVersion && previous?.eventVersion === version.eventVersion && !absenceType(type)) return;
  const review = absenceType(type) && event?.active === true && !noScoreStatuses.includes(String(event.status).toUpperCase())
    ? (await tx.get('absenceScoreReviews',eventId))?.data : null;
  const scoring=event?.active===true&&!noScoreStatuses.includes(String(event.status).toUpperCase())&&(type==='atraso'||absenceType(type));
  let rule=null;
  if(scoring){
    const config=(await tx.get('fjScoringConfig',fjScoringConfigId))?.data;
    try{rule=fjPublishedRule(config?.versions??[],event.date);}
    catch{throw fail('DOMAIN_FJ_RULE_UNAVAILABLE',503);}
  }
  const points = fjEventPoints(event,review,rule);
  if (previous && (previous.eventId!==eventId || typeof previous.uid!=='string' || !Number.isSafeInteger(previous.points*2) ||
      typeof previous.points!=='number' || previous.points>0)) throw fail('DOMAIN_FJ_SUMMARY_INVALID');
  const confirmedZero=Boolean(rule&&(type==='atraso'&&rule.delayDebit===0||absenceType(type)&&review?.points===0&&currentReview(event,review)));
  if (!points&&!confirmedZero&&(!previous||previous.points===0)) return;
  let next;
  if (points||confirmedZero) {
    const sigla = String(event.memberSigla || '').trim().toUpperCase();
    if (!/^(?:[A-Z]{2}|L2)$/.test(sigla) || !isValidDateKey(event.date)) throw fail('DOMAIN_FJ_EVENT_INVALID');
    if (version.eventVersion && previous?.eventVersion === version.eventVersion && previous.points === points) return;
    const contact = (await tx.get('contacts', sigla))?.data;
    const email = String(contact?.email || '').trim().toLowerCase();
    if (!email || contact.sigla !== sigla || contact.active === false) throw fail('DOMAIN_FJ_CONTACT_REQUIRED');
    const users = await tx.findFjUsers(email);
    if (users.length !== 1 || users[0].data.uid !== users[0].id || users[0].data.active !== true || users[0].data.access !== true)
      throw fail('DOMAIN_FJ_USER_REQUIRED');
    next = {uid:users[0].id,eventId,date:event.date,type:type==='atraso'?'atraso':'falta',points,...version,
      ...(rule?{rule:fjScoringRule,ruleVersion:rule.version}:{})};
  }
  if (previous && next && ['uid','date','type','points','eventVersion','ruleVersion'].every(key => previous[key] === next[key])) return;
  const changes = new Map();
  if (previous?.points) changes.set(previous.uid, -previous.points);
  if (next) changes.set(next.uid, (changes.get(next.uid) || 0) + next.points);
  const deltas = [...changes].filter(([,delta]) => delta !== 0);
  const keys = deltas.map(([uid])=>['fjPerformanceSummaries',uid]);
  const summaries = tx.getMany ? await tx.getMany(keys) : await Promise.all(keys.map(key=>tx.get(...key)));
  deltas.forEach(([uid,delta],index)=>{
    const summary = summaries[index]?.data;
    const total = summary?.total ?? 0;
    if (summary && summary.uid!==uid || typeof total!=='number' || !Number.isSafeInteger(total*2) || total>0 ||
        !Number.isSafeInteger((total+delta)*2) || total+delta>0)
      throw fail('DOMAIN_FJ_SUMMARY_INVALID');
    tx.setFjPerformance('fjPerformanceSummaries', uid, {uid,total:total+delta});
  });
  tx.setFjPerformance('fjPerformanceLedger', eventId, next || {...previous,points:0,...version});
  if((rule||previous?.rule===fjScoringRule)&&version.eventVersion){
    tx.appendFjScoreChange?.(eventId+'-'+version.eventVersion+(review?'-review':''),{
      eventId,...version,date:event?.date??previous.date,ruleVersion:rule?.version??null,
      previous:previous?{uid:previous.uid,points:previous.points,ruleVersion:previous.ruleVersion??null}:null,
      applied:next?{uid:next.uid,points:next.points,ruleVersion:next.ruleVersion??null}:null,
      ...(review&&currentReview(event,review)?{reviewerUid:review.reviewerUid??null}:{})
    });
  }
}

export async function reconcileFjPerformance(store, eventId) {
  return store.transaction(async tx => {
    const keys = [['events',eventId],['fjPerformanceLedger',eventId]];
    const [event,previous] = tx.getMany ? await tx.getMany(keys) : await Promise.all(keys.map(key=>tx.get(...key)));
    await applyFjScore(tx,eventId,event?.data,previous?.data);
  });
}
