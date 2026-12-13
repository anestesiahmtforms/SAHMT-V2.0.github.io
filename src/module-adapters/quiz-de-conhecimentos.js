import {fiControlRequest} from '../fi-control-client.js';

export async function request(action, input, {uid, signal, isCurrent}) {
  if (!isCurrent() || !['quiz.bank', 'quiz.add', 'quiz.toggle', 'quiz.schedule', 'quiz.stop'].includes(action)) throw Error('QUIZ_UNAVAILABLE');
  return fiControlRequest(action, input, uid, {signal});
}
