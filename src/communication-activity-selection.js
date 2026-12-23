import {phaseOneHash} from './phase-one-link.js';
import {isPhaseOne,reportsFor,quarterPhase} from '../communication/phase-one.js';
import {deployment} from './deployment-context.js';
import {trainingActivityRoute} from './training-activity-route.js';
import {validTrainingFolderPath} from './html-training-folders.js';
import {isFunctionalSelfEvaluation} from '../communication/obligations.js';

const storageKey = 'sahmt-communication-activity-selection';
const maxAge = 30 * 60 * 1000;
const composerHash = '#/management-hub/communication';
const trainingHash = '#/management/area-gestao-de-documentos';
const surveysHash = '#/management-hub/enquetes';
export const surveyActivityPanels = Object.freeze({
  professional: 'professional',
  climate: 'climateForm',
  stress: 'stressForm',
  epidemiological: 'epidemiological',
  vaccination: 'vaccinationHistory'
});

export function activityDestination(activity, messageId) {
  if (!activity?.id || !messageId) return null;
  if(isPhaseOne(activity)){
    const hash=phaseOneHash(activity.id,messageId);
    return hash?{base:deployment.faBase,hash}:null;
  }
  const suffix = '/' + encodeURIComponent(messageId);
  if (activity.kind === 'TRAINING') return {base: deployment.fbBase, hash: trainingActivityRoute(activity.id) + suffix};
  if (isFunctionalSelfEvaluation(activity) && /^[a-f0-9]{32}$/.test(activity.cycle))
    return {base: deployment.faBase, hash: '#/functional-evaluation/pessoas/required' + suffix + '?campaign=' + activity.cycle};
  if (activity.kind === 'SURVEY' && Object.hasOwn(surveyActivityPanels, activity.id)) {
    return {base: deployment.faBase, hash: '#/management-hub/' + surveyActivityPanels[activity.id] + '/required' + suffix + (activity.id === 'vaccination' ? '?year=' + encodeURIComponent(activity.cycle) : '')};
  }
  return null;
}

export function activityBreadcrumb(activity) {
  if (!activity?.title) return '';
  if(isPhaseOne(activity)){
    if(quarterPhase(activity.id))return ['Home','Governança','INDICADORES - SAHMT','Indicadores trimestrais',activity.title].join(' › ');
    const reports=reportsFor(activity.id);
    const folder=reports.length>1?'Indicadores Administrativos e Indicadores da Qualidade':
      reports[0].module==='satisfacao-cliente'?'Indicadores da Qualidade':'Indicadores Administrativos';
    return ['Home','Governança','INDICADORES - SAHMT',folder,activity.title].join(' › ');
  }
  const folders = validTrainingFolderPath(activity.folderPath) ? activity.folderPath : [];
  const section = activity.kind === 'TRAINING'
    ? ['Grupos de Gestão', 'Gestão de Documentos', ...folders]
    : isFunctionalSelfEvaluation(activity) ? ['Grupos de Gestão', 'Gestão de Pessoas']
    : ['PESQUISAS - SAHMT', 'PESQUISAS'];
  return ['Home', 'Governança', ...section, activity.title].join(' › ');
}

export function activitySelectionUrl(kind) {
  if (kind === 'TRAINING') return deployment.fbBase + trainingHash;
  if (kind === 'SURVEY') return deployment.faBase + surveysHash;
  return '';
}

const account = user => user?.emailVerified === true ? user.email?.trim().toLowerCase() || '' : '';

function readSelection() {
  try {
    const selection = JSON.parse(sessionStorage.getItem(storageKey));
    const elapsed = Date.now() - selection?.startedAt;
    return selection?.draft && elapsed >= 0 && elapsed < maxAge ? selection : null;
  } catch {
    return null;
  }
}

function writeSelection(selection) {
  sessionStorage.setItem(storageKey, JSON.stringify(selection));
}

export function startActivitySelection(user, kind, draft) {
  if (!account(user) || !activitySelectionUrl(kind)) return false;
  try {
    writeSelection({
      owner: account(user),
      source: kind,
      startedAt: Date.now(),
      draft
    });
    return true;
  } catch {
    return false;
  }
}

export function activitySelectionFor(user, kind) {
  const selection = readSelection();
  const destination = deployment.faBase + composerHash;
  const owner = account(user);
  if (!owner || selection?.owner !== owner || selection.source !== kind || selection.returning) return null;

  function returnToComposer(id, title) {
    const current = readSelection();
    const isSameSelection = current?.owner === owner && current.source === kind && current.startedAt === selection.startedAt && !current.returning;
    if (!isSameSelection) {
      location.assign(destination);
      return;
    }
    const draft = current.draft;
    if (id && (draft.activityId !== id || draft.kind !== kind)) {
      draft.activityId = id;
      draft.kind = kind;
      draft.minimumScore = '';
    }
    if (id) draft.sourceActivity = {id, kind, title};
    writeSelection({...current, draft, returning: true});
    location.assign(destination);
  }

  return {
    surveyForPanel(panel) {
      return kind === 'SURVEY' ? Object.keys(surveyActivityPanels).find(id => surveyActivityPanels[id] === panel) : undefined;
    },
    select(id, title) {
      if (kind === 'SURVEY' ? !Object.hasOwn(surveyActivityPanels, id) : !/^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,199}$/.test(id)) return;
      returnToComposer(id, title);
    },
    cancel() {
      returnToComposer();
    }
  };
}

export function restoreActivitySelection(user) {
  const selection = readSelection();
  if (!selection || selection.owner !== account(user)) return undefined;
  try {
    sessionStorage.removeItem(storageKey);
    return selection.draft;
  } catch {
    return undefined;
  }
}
