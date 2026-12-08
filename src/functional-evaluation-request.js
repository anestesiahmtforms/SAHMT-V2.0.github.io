const groups = ['team', 'substitute'];
const id = /^[A-Za-z0-9_-]{1,128}$/;
const campaignId = /^[a-f0-9]{32}$/;
const validYear = year => Number.isInteger(year) && year >= 2026 && year < 2100;

export function validFunctionalEvaluationRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const keys = Object.keys(input).length;
  switch (input.operation) {
    case 'TASKS': {
      const participant = input.participantOnly === true;
      return keys === 1 + Number(participant) || keys === 2 + Number(participant) &&
        typeof input.campaign === 'string' && campaignId.test(input.campaign);
    }
    case 'ADMIN':
    case 'LEADERSHIP':
    case 'CONVOCATION_CATALOG':
      return keys === 1;
    case 'CONVOCATION_STATUS':
      return keys === 2 && typeof input.campaign==='string' && campaignId.test(input.campaign);
    case 'CONVOCATION_ELIGIBILITY':
      return keys === 3 && typeof input.campaign==='string' && campaignId.test(input.campaign) &&
        Array.isArray(input.recipients) && input.recipients.length >= 1 && input.recipients.length <= 8 &&
        input.recipients.every(person=>person && Object.keys(person).length===2 &&
          typeof person.uid==='string' && id.test(person.uid) &&
          typeof person.email==='string' && /^[^\s@]+@[^\s@]+$/.test(person.email) && person.email.length<=254) &&
        new Set(input.recipients.map(person=>person.uid)).size===input.recipients.length;
    case 'SELF_REPORT':
      if (input.own !== undefined) return keys === 3 && input.own === true && validYear(input.year);
      return keys === 1 || keys === 2 && (groups.includes(input.group) || validYear(input.year)) ||
        keys === 3 && groups.includes(input.group) && validYear(input.year);
    case 'AVERAGES':
    case 'MEDIANS':
      return groups.includes(input.group) && (keys === 2 && input.year === undefined || keys === 3 && validYear(input.year));
    case 'RESULT':
      return keys === 2 && typeof input.subjectUid === 'string' && id.test(input.subjectUid);
    case 'PUBLISH':
      return keys === 3 && groups.includes(input.group) && Array.isArray(input.reviewers) &&
        input.reviewers.length === 3 && new Set(input.reviewers).size === 3 &&
        input.reviewers.every(uid => typeof uid === 'string' && id.test(uid));
    case 'SUBMIT':
      return (keys === 6 && input.questionnaireVersion === undefined || keys === 7 && input.questionnaireVersion === 2) && (groups.includes(input.group) && ['manager', 'self'].includes(input.kind) ||
        input.group === 'leadership' && input.kind === 'leadership') &&
        typeof input.campaign === 'string' && campaignId.test(input.campaign) &&
        typeof input.subjectUid === 'string' && id.test(input.subjectUid) &&
        Array.isArray(input.answers) &&
        input.answers.length === 5 && input.answers.some(score=>score>0) &&
        input.answers.every(score => Number.isInteger(score) && score >= (input.questionnaireVersion === 2 && input.kind !== 'self' ? 0 : 1) && score <= 4);
    default:
      return false;
  }
}
