import {assignedInstitutionalGroup} from '../src/institutional-group.js';
import {isValidDateKey} from '../src/schedule-date.js';

import {checklistScoringDayExemption} from '../src/checklist-calendar.js';

export {checklistScoringDayExemption};

function validProfile(profile) {
  return typeof profile?.uid === 'string' && /^[^\s/]{1,128}$/.test(profile.uid) &&
    typeof profile.email === 'string' && profile.email.length > 0 &&
    profile.active === true && profile.access === true;
}

/** Plan only from a server-validated acknowledgement and scheduled identity.
 * The caller commits the daily receipt and both entries in one transaction.
 */
export function planChecklistDailyPerformance({day,signatureId,signer,scheduled,assignment,acknowledgedAt=null,previous=null}) {
  if (!isValidDateKey(day)) throw new Error('FG_PERFORMANCE_DAY_INVALID');
  if (typeof signatureId !== 'string' || !/^[^\s/]{1,200}$/.test(signatureId)) throw new Error('FG_PERFORMANCE_SIGNATURE_INVALID');
  if (!validProfile(signer)) throw new Error('FG_SIGNER_INVALID');
  if (!validProfile(scheduled)) throw new Error('FG_SCHEDULED_USER_REQUIRED');

  const identity = {day,signatureId,signerUid:signer.uid,scheduledUid:scheduled.uid};
  if (previous) {
    if (previous.schemaVersion !== 1 || Object.entries(identity).some(([key,value])=>previous[key]!==value)) {
      throw new Error('FG_DAILY_PERFORMANCE_ALREADY_SETTLED');
    }
    return {changed:false,receipt:previous,entries:[]};
  }

  const exemption = checklistScoringDayExemption(day);
  if (exemption) return {changed:true,receipt:{schemaVersion:1,...identity,outcome:'NON_SCORING_DAY',exemption,rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'},entries:[]};

  let outcome = 'SCHEDULED_USER_ACKNOWLEDGEMENT';
  const entries = [];
  if (signer.uid === scheduled.uid && acknowledgedAt !== null) {
    const instant = new Date(acknowledgedAt).getTime();
    const start = Date.parse(day+'T00:00:00-03:00');
    if (!Number.isFinite(instant) || instant < start || instant >= start + 86400000) throw Error('FG_ACKNOWLEDGEMENT_TIME_INVALID');
    if (instant <= start + 11 * 3600000) entries.push({id:day+'_credit',uid:signer.uid,points:1,day,signatureId});
    else outcome = 'SCHEDULED_LATE_NEUTRAL';
  }
  if (signer.uid !== scheduled.uid) {
    if (assignment?.schemaVersion !== 1 || assignment.identityStatus !== 'LINKED' ||
        assignment.uid !== signer.uid || assignment.email !== signer.email.trim().toLowerCase()) {
      throw new Error('FG_TEAM_IDENTITY_UNVERIFIED');
    }
    outcome = 'AUTHOR_OUTSIDE_TEAM';
    if (assignedInstitutionalGroup(assignment, signer) === 'team') {
      outcome = 'TRANSFER';
      entries.push(
        {id:day+'_credit',uid:signer.uid,points:1,day,signatureId},
        {id:day+'_debit',uid:scheduled.uid,points:-1,day,signatureId}
      );
    }
  }

  return {
    changed:true,
    receipt:{schemaVersion:1,...identity,outcome,rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'},
    entries
  };
}

/** The trusted caller closes the day at midnight following the service day in São Paulo. */
export function planChecklistDailyAbsence({day,closedThroughDay,eligibleFromDay,scheduled,previous=null,acknowledgementPresent=false}) {
  if (![day,closedThroughDay,eligibleFromDay].every(isValidDateKey)) throw new Error('FG_PERFORMANCE_DAY_INVALID');
  if (day > closedThroughDay) throw new Error('FG_DAY_NOT_CLOSED');
  if (day < eligibleFromDay) throw new Error('FG_DAY_OUTSIDE_RELEASE');
  if (previous) {
    if (previous.schemaVersion!==1||previous.day!==day) throw new Error('FG_DAILY_PERFORMANCE_ALREADY_SETTLED');
    return {changed:false,receipt:previous,entries:[]};
  }
  if (acknowledgementPresent) return {changed:false,receipt:null,entries:[]};
  if (checklistScoringDayExemption(day)) return {changed:false,receipt:null,entries:[]};
  if (!validProfile(scheduled)) throw new Error('FG_SCHEDULED_USER_REQUIRED');
  return {changed:true,receipt:{schemaVersion:1,day,signatureId:null,signerUid:null,scheduledUid:scheduled.uid,
    outcome:'NO_ACKNOWLEDGEMENT',rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'},
    entries:[{id:day+'_debit',uid:scheduled.uid,points:-1,day,signatureId:null,reason:'NO_ACKNOWLEDGEMENT'}]};
}
