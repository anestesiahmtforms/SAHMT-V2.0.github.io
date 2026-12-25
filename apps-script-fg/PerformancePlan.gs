// Authoritative FG planner for historic and versioned checklist entries.
function isValidDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= daysPerMonth[month - 1];
}
function institutionalGroup(categories) {
  if (!Array.isArray(categories) || new Set(categories).size !== categories.length) return null;
  const affiliations = categories.filter(id => ['EFETIVO','RESIDENTE','RESIDENTE_1','RESIDENTE_2','RESIDENTE_3','SUBSTITUTO'].includes(id));
  if (affiliations.length !== 1 || categories.some(id => !['EFETIVO','RESIDENTE','RESIDENTE_1','RESIDENTE_2','RESIDENTE_3','SUBSTITUTO','ADMINISTRADOR','GESTOR'].includes(id))) return null;
  return affiliations[0] === 'EFETIVO' ? 'team' : affiliations[0] === 'SUBSTITUTO' ? 'substitute' : 'resident';
}

function assignedInstitutionalGroup(assignment, identity) {
  if (!identity?.uid || !identity?.email || assignment?.schemaVersion !== 1 || assignment.identityStatus !== 'LINKED' || assignment.uid !== identity.uid || assignment.email !== identity.email.trim().toLowerCase()) return null;
  return institutionalGroup(assignment.memberCategories);
}

// Nationwide dates in the federal calendar, excluding optional observances.
const nationalFixedHolidays = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

function goodFridayKey(year) {
  // Gregorian Easter (Meeus/Jones/Butcher), then subtract two days.
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const withinCentury = year % 100;
  const leapCorrection = Math.floor(century / 4);
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const paschalMoon = (19 * golden + century - leapCorrection - lunarCorrection + 15) % 30;
  const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4) - paschalMoon - withinCentury % 4) % 7;
  const correction = Math.floor((golden + 11 * paschalMoon + 22 * weekday) / 451);
  const monthAndDay = paschalMoon + weekday - 7 * correction + 114;
  const friday = new Date(0);
  friday.setUTCFullYear(year, Math.floor(monthAndDay / 31) - 1, monthAndDay % 31 - 1);
  return friday.toISOString().slice(0, 10);
}

function checklistScoringDayExemption(day, rule) {
  if (!isValidDateKey(day)) throw new Error('FG_PERFORMANCE_DAY_INVALID');
  if (rule?.onDemand === true) return 'ON_DEMAND';
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  if ((rule?.exemptWeekends ?? true) && (weekday === 0 || weekday === 6)) return 'WEEKEND';
  if ((rule?.extraHolidays ?? ['08-15', '12-08']).includes(day.slice(5))) return 'LOCAL_HOLIDAY';
  if ((rule?.exemptNational ?? true) && (nationalFixedHolidays.includes(day.slice(5)) || goodFridayKey(Number(day.slice(0, 4))) === day)) return 'NATIONAL_HOLIDAY';
  return null;
}

function validProfile(profile) {
  return typeof profile?.uid === 'string' && /^[^\s/]{1,128}$/.test(profile.uid) &&
    typeof profile.email === 'string' && profile.email.length > 0 &&
    profile.active === true && profile.access === true;
}

/** Plan only from a server-validated acknowledgement and scheduled identity.
 * The caller commits the daily receipt and both entries in one transaction.
 */
function planChecklistDailyPerformance({day,signatureId,signer,scheduled,assignment,acknowledgedAt=null,previous=null,rule=null}) {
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

  const recordedRule=rule?{rule:'FG_DAILY_ACKNOWLEDGEMENT_V4',ruleVersion:rule.version}:{rule:'FG_DAILY_ACKNOWLEDGEMENT_V3'};
  const exemption = checklistScoringDayExemption(day,rule);
  if (exemption) return {changed:true,receipt:{schemaVersion:1,...identity,outcome:'NON_SCORING_DAY',exemption,...recordedRule},entries:[]};
  if(rule && (acknowledgedAt===null || new Date(acknowledgedAt)>=fgScoringCutoff_(day,rule,true))){
    return {changed:true,receipt:{schemaVersion:1,...identity,outcome:'AFTER_SCORING_CLOSE',...recordedRule},entries:[]};
  }

  let outcome = 'SCHEDULED_USER_ACKNOWLEDGEMENT';
  const entries = [];
  if (signer.uid === scheduled.uid && acknowledgedAt !== null) {
    const instant = new Date(acknowledgedAt).getTime();
    const start = Date.parse(day+'T00:00:00-03:00');
    if (!Number.isFinite(instant) || instant < start || instant >= start + 86400000) throw Error('FG_ACKNOWLEDGEMENT_TIME_INVALID');
    if (instant <= (rule?fgScoringCutoff_(day,rule).getTime():start+11*3600000)) {
      const points=rule?.ownCredit??1;
      if(points)entries.push({id:day+'_credit',uid:signer.uid,points,day,signatureId});
    } else outcome = 'SCHEDULED_LATE_NEUTRAL';
  }
  if (signer.uid !== scheduled.uid) {
    if (assignment?.schemaVersion !== 1 || assignment.identityStatus !== 'LINKED' ||
        assignment.uid !== signer.uid || assignment.email !== signer.email.trim().toLowerCase()) {
      throw new Error('FG_TEAM_IDENTITY_UNVERIFIED');
    }
    outcome = 'AUTHOR_OUTSIDE_TEAM';
    if (assignedInstitutionalGroup(assignment, signer) === 'team') {
      outcome = 'TRANSFER';
      const credit=rule?.substituteCredit??1,debit=rule?.debit??1;
      if(credit)entries.push({id:day+'_credit',uid:signer.uid,points:credit,day,signatureId});
      if(debit)entries.push({id:day+'_debit',uid:scheduled.uid,points:-debit,day,signatureId});
    }
  }

  return {
    changed:true,
    receipt:{schemaVersion:1,...identity,outcome,...recordedRule},
    entries
  };
}

/** The trusted caller closes the day at midnight following the service day in São Paulo. */
function planChecklistDailyAbsence({day,closedThroughDay,eligibleFromDay,scheduled,previous=null,acknowledgementPresent=false}) {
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
