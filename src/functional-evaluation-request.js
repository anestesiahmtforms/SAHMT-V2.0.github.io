const groups = ['team', 'substitute'];
const id = /^[A-Za-z0-9_-]{1,128}$/;

export function validFunctionalEvaluationRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const keys = Object.keys(input).length;
  switch (input.operation) {
    case 'TASKS':
    case 'ADMIN':
    case 'LEADERSHIP':
      return keys === 1;
    case 'SELF_REPORT':
      return keys === 1 || keys === 2 && groups.includes(input.group);
    case 'AVERAGES':
    case 'MEDIANS':
      return keys === 2 && groups.includes(input.group);
    case 'RESULT':
      return keys === 2 && typeof input.subjectUid === 'string' && id.test(input.subjectUid);
    case 'PUBLISH':
      return keys === 3 && groups.includes(input.group) && Array.isArray(input.reviewers) &&
        input.reviewers.length === 3 && new Set(input.reviewers).size === 3 &&
        input.reviewers.every(uid => typeof uid === 'string' && id.test(uid));
    case 'SUBMIT':
      return keys === 6 && (groups.includes(input.group) && ['manager', 'self'].includes(input.kind) ||
        input.group === 'leadership' && input.kind === 'leadership') &&
        typeof input.campaign === 'string' && /^[a-f0-9]{32}$/.test(input.campaign) &&
        typeof input.subjectUid === 'string' && id.test(input.subjectUid) &&
        Array.isArray(input.answers) &&
        input.answers.length === 5 && input.answers.every(score => Number.isInteger(score) && score >= 1 && score <= 4);
    default:
      return false;
  }
}
