import {REGISTRATION_CYCLE, validateProfessionalAnswers} from './registration-domain.js';
import {vaccinationDefaultYear, missingVaccinationProofs, validateVaccinationInput} from './vaccination-domain.js';

export function professionalProgress(record, uid) {
  if (record === null) return 'incomplete';
  if (record?.uid !== uid || record?.cycle !== REGISTRATION_CYCLE || !Number.isSafeInteger(record.version) || record.version < 1) return null;
  if (record.truth !== true) return 'incomplete';
  try {
    validateProfessionalAnswers(record.answers, {compact: record.formVariant === 'resident'});
    return 'complete';
  } catch {
    return 'incomplete';
  }
}

export async function vaccinationProgress(client, uid, year) {
  const {record} = await client.api('BOOTSTRAP', {year});
  if (record === null) return 'incomplete';
  if (record?.uid !== uid || record?.year !== year || !Number.isSafeInteger(record.version) || record.version < 1) return null;
  try {
    validateVaccinationInput({year, truth:record.truth, awareness:record.awareness, states:record.states,
      declaration:record.declaration, expectedVersion:record.version});
  } catch {
    return 'incomplete';
  }
  if (!missingVaccinationProofs(record, []).length) return 'complete';
  const {documents} = await client.documents('LIST_OWN', {context:'VACCINATION', year});
  if (!Array.isArray(documents)) return null;
  return missingVaccinationProofs(record, documents).length ? 'incomplete' : 'complete';
}

export async function readGovernanceActivityProgress(activity, {user, affiliation, isCurrent, signal}) {
  if (!user?.uid || !isCurrent()) return null;
  if (activity === 'vaccination') {
    const {createVaccinationClient} = await import('./vaccination-client.js');
    const client = await createVaccinationClient(user, {isCurrent});
    const dispose = () => client.dispose();
    signal?.addEventListener('abort', dispose, {once:true});
    try {
      if (!isCurrent() || signal?.aborted) return null;
      return await vaccinationProgress(client, user.uid, vaccinationDefaultYear());
    } finally {
      signal?.removeEventListener('abort', dispose);
      dispose();
    }
  }
  if (activity === 'professional') {
    const {callRegistrationApi} = await import('./registration-client.js');
    const {record} = await callRegistrationApi({uid:user.uid, isCurrent, signal, kind:'professional', action:'BOOTSTRAP'});
    return professionalProgress(record, user.uid);
  }
  const {callInstitutionalSurvey} = await import('./institutional-survey-client.js');
  const result = await callInstitutionalSurvey({uid:user.uid, isCurrent, signal, survey:activity, action:'OBLIGATION_STATUS', affiliation});
  return result.completed ? 'complete' : result.available ? 'incomplete' : null;
}
