// Use the current installation’s Firebase session and database together.
import {deployment} from './deployment-context.js';
export async function resolveEvaluationStore({faDb, auth, sdk, target = deployment.target}) {
  if (target !== deployment.target || faDb?.app?.options?.projectId !== deployment.projectId) throw new Error('EVALUATION_STORE_CONFIGURATION_INVALID');
  const user = auth?.currentUser;
  const assertCurrent = () => {
    if (!user || auth.currentUser !== user || !user.uid) throw new Error('A sessão expirou. Entre novamente.');
  };
  assertCurrent();
  return {db:faDb, identityDb:faDb, sdk, auth, assertSession:assertCurrent, target:deployment.target};
}

export async function loadEvaluationStore({faDb, auth, sdk, target}) {
  return resolveEvaluationStore({faDb,auth,sdk,target:target || deployment.target});
}
