import {reminderController,showRecentReminders,readReminderAlerts} from './schedule-reminders.js';
import './schedule-reminders.css';
import {imageEndpoint as fhImageEndpoint} from './firebase-config-fh.js';
import {installParticipationControl} from './participation-control.js';
import './participation-control.css';
import {exemptFromObligations,participationBlocked,voluntaryParticipant,unscoredParticipant} from './activity-eligibility.js';
import {moduleHost} from './module-host.js';
import {phaseOneLink,anePhaseLink} from './phase-one-link.js';
import {isPhaseOne,reportsFor,quarterPhase} from '../communication/phase-one.js';
import {obligationFolder} from './folder-switches.js';
import {installFolderSwitches} from './folder-switch-runtime.js';
import {isObligationBannerExempt,participantDisplayName} from './system-account-exclusions.js';
import {formatDisplayDate, formatDisplayDateTime} from './date-format.js';
import {QMENTUM_DISPLAY_TITLE} from './qmentum-catalog.js';
import {homeScheduleCache} from './home-entry-cache.js';
import {subscribeOperationalFolderPolicy, operationalFolderPolicy, operationalFolderRouteAllowed, operationalRouteActivityAllowed, operationalContentAllowed, watchOperationalFolderPolicy, setOperationalFolderSession, operationalFolderState} from './operational-folder-runtime.js';
import {createConsultationsAccessReader} from './governance-consultations-access.js';
import {isChecklistScienceOpen} from './checklist-science-clock.js';
import {createAccountMode,effectiveModeProfile,canPreviewAne} from './account-mode.js';
import {canUseVacationModule} from './vacations-2027-domain.js';
import {fbPerformanceEnabled,fbPerformanceReleaseEnabled} from './fb-performance-client.js';
import {mountPeopleActivityMenu, peopleActivitiesHash} from './management-people-activities.js';
import {discardLegacyOfflineData} from './discard-legacy-offline-data.js';
import './styles.css';
import {operationalFolderAllowed, operationalRouteFolder} from './operational-folders.js';
import {renderOperationalFolderDirectory} from './operational-folder-directory.js';
import './home-layout.css';
import './performance-ui.css';
import './fc-performance.css';
import {fcPerformanceEnabled} from './fc-performance-data.js';
import './catalog-folders.css';
import {mergeMemberCategoryAssignments} from './member-categories.js';
import {withinDeadline} from './async-deadline.js';
import './management-cards.css';
import {configureClinicalArea} from './clinical-education.js';
import {programAccess, programTheme, initialPeriod} from './management-program.js';
import {managementAreaIcon} from './management-area-icons.js';
import {managementPeriods} from './management-planning.js';
import './training-state.css';
import {trainingActivityId, trainingParticipationState, paintTrainingButton} from './training-participation-state.js';
import {renderCatalogFolders} from './catalog-folders.js';
import {renderManagementDocumentFolders, renderManagementDocumentCard, bindManagementDocumentAccessPanels} from './management-document-folders.js';
import {installMaterialViewer} from './material-viewer.js';
import {createStartupReportCache} from './startup-report-cache.js';
import {createReportRuntime} from './report-runtime.js';
import {mergeReportPendingRecords} from './report-pending.js';
import {confirmedLiveReportRecords} from './live-report-session.js';
import {reconcileReportMarkup} from './report-dom.js';
import {firebaseConfigured} from './firebase-app.js';
import {retryAuthenticatedProfile, signInGoogle, signOutGlobal, watchSession} from './auth.js';
import {currentRoute, isAppUpdateRequired, navigate, shouldRenderHashChange} from './router.js';
import {listUnsettledOperations, readCachedSchedule, readSafeCache, readFreshSafeCache, writeSafeCache} from './outbox.js';
import {eventAmountToPay, eventFieldRules, validateEventForm} from './event-form.js';
import {isValidDateKey, localDateKey, scheduleDateWeekday, scheduleTodayWeekday, shiftDateKey} from './schedule-date.js';
import {buildScheduleView} from './schedule-view.js';
import {scheduleReadFailure} from './schedule-read-error.js';
import {formatScheduleReleaseTime, visibleScheduleReleaseSiglas} from './schedule-release.js';
import {releaseNoticeFeedback, releaseNoticeError, scheduleReleaseIdentity} from './communication-operational-notices.js';
import {scheduleDelayFromMarker} from './schedule-event-marker.js';
import {openChecklistCamera} from './checklist-camera.js';
import {checklistQrCrop, createChecklistQrConfirmation, decodeQrImageData, stationIsInDateRange, stationIsValidOn} from './checklist-qr.js';
import {resolveChecklistQrStation} from './checklist-static.js';
import {checklistArsenalFunction, checklistArsenalButtonLabel, sortChecklistStationsForDisplay, canEditChecklistStationTitle} from './checklist-display.js';
import {normalizeChecklistMaintenance, checklistMaintenanceOverdue, checklistMaintenanceInputType} from './checklist-maintenance.js';
import {CHECKLIST_NONCONFORMING_COMMITMENT, checklistCheckerSummary, shortChecklistCheckerName} from './checklist-checker.js';
import {hasFinanceOnlyManagementAccess, parseManagementUids} from './management-access.js';
import {canUseManagementPilot, canUseGovernanceHub, canUseYearEndSchedule} from './management-pilot.js';
import {fcProfessionalRegistrationEnabled} from './fc-integration-config.js';
import {registrationMailboxAllowed} from './institutional-group.js';
import {createYearEndStartup,installYearEndFloatingBanner,YEAR_END_STARTUP_ENABLED} from './year-end-startup.js';
const climateSurveyEnabled = import.meta.env.VITE_CLIMATE_SURVEY_ENABLED === 'true';
import {canManageManagementDocuments} from './document-access.js';
import {checklistDayMode, checklistConferenceReadiness, resolveChecklistDayRecord, summarizeChecklistDay, summarizeChecklistMonth} from './checklist-date.js';
import {checklistScoringDayExemption} from './checklist-calendar.js';
import {operationalReportCacheId} from './offline-report-cache.js';
import {setOfflineRuntimeMode, isOfflineRuntimeForced} from './offline-runtime-mode.js';
import {isFirestoreCacheFallbackError} from './offline-cache.js';
import {operationalBackend} from './operational-backend.js';
import {installOperationalDrafts} from './offline-form-drafts.js';
import {localChecklistConferenceReady} from './offline-checklist-conference.js';
import {subscribeReportWithDeadline} from './report-deadline.js';
import {saveOperationalDraft, readOperationalDraft, removeOperationalDraft} from './outbox.js';
import {DEFAULT_APP_FEATURES, featureEnabledForRoute, normalizeAppFeatures} from './feature-flags.js';
import {contactActionLinks} from './contact-actions.js';
import {MANAGEMENT_AREA_SEED} from './management-seed.js';
import {FIRST_LOGIN_COHORTS, PROTECTED_FIRST_LOGIN_COHORTS, firstLoginCohortAdminEnabled, firstLoginCohortForDisplay} from './management-first-login-cohort.js';

import {deployment} from './deployment-context.js';
import {managementTaskIsReviewable} from './management-task-points.js';
const htmlTrainingConfigured = Boolean(import.meta.env.VITE_HTML_TRAINING_ENDPOINT);
import {consumeModuleNavigation,consumeManagementReturn,hasManagementReturn,readManagementReturn,rememberManagementReturn,rememberModuleNavigation} from './module-navigation.js';
import {repairAppFiles, staleModuleFailure} from './app-repair.js';
import {installAppUpdatePrompt} from './app-updates.js';
import './app-updates.css';
import {installTargetedAppUpdates} from './app-updates-targeted.js';
import {APP_VERSION,deviceVersionLabel} from './app-version.js';
import {GENERAL_READ_PERMISSIONS} from './general-access.js';
import './app-updates-targeted.css';
import './functional-ui.css';
import {renderFiAdminDialog, mountFiAdminDialog} from './fi-admin-dialog.js';
import {createConnectionLifecycle} from './connection-lifecycle.js';
import {communicationFeatureEnabled,communicationAdminSession} from './communication-link.js';
import {activityDestination,activitySelectionFor,surveyActivityPanels} from './communication-activity-selection.js';
import './communication.css';
import './governance-palette.css';
import './governance-theme.css';
import './operations-theme.css';
import './activity-colors.css';
import {installActivityColors} from './activity-colors.js';
import {loadCommunicationModules,preloadCommunicationModules} from './communication-loader.js';
import {googleProjectAuthEnabled} from './google-project-auth-config.js';
const app = document.querySelector('#app');
try {await discardLegacyOfflineData();}
catch(error){
  app.innerHTML='<main class="login-gate"><section class="login-card"><h1>Atualização necessária</h1><p>Feche outras abas do SAHMT e reabra para concluir a remoção das pendências antigas.</p><button type="button" id="retry-cleanup">Tentar novamente</button></section></main>';
  app.querySelector('#retry-cleanup')?.addEventListener('click',()=>location.reload());
  throw error;
}
const pendingSyncBanner={reset(){},update(){},pending(){},confirmed(){}};
installMaterialViewer(document);
let startupBannerActive = firebaseConfigured && !consumeModuleNavigation();
const startupReports = createStartupReportCache();

function preloadStartupReports(user, {explicit = false} = {}) {
  if (!explicit) return;
  if (!navigator.onLine || session.offline || session.status !== 'signed-in') return;
  for (const kind of ['events', 'labels']) {
    if (!reportAllowed(kind)||typeof folderSwitches!=='undefined'&&!folderSwitches.automatic(operationalRouteFolder(kind))) continue;
    const scope = makeReportScope(kind, {warm: true});
    startupReports.holdLive(scope.key, liveReports.warm(kind, scope));
  }
  window.setTimeout(() => startupReports.clear(), 30000);
}
const fhLabelsEnabled = import.meta.env.VITE_FH_LABELS_ENABLED === 'true';
const fgChecklistEnabled = import.meta.env.VITE_FG_CHECKLIST_ENABLED === 'true';
const labelAiEnabled = import.meta.env.VITE_LABEL_AI_ENABLED === 'true' &&
  fhLabelsEnabled && import.meta.env.VITE_LABEL_AI_ENDPOINT?.trim() === fhImageEndpoint &&
  Boolean(import.meta.env.VITE_APP_CHECK_SITE_KEY?.trim());
const firstLoginCohortAdminUiEnabled = deployment.target === 'FA' && firstLoginCohortAdminEnabled();
const fiAdminControlEnabled=import.meta.env.VITE_FI_ADMIN_ENABLED==='true';
const functionalEvaluationEnabled=import.meta.env.VITE_FK_EVALUATION_ENABLED==='true';
const fiPilotEnabled=import.meta.env.VITE_FI_PILOT_ENABLED==='true';
const qmentumTeamEnabled=import.meta.env.VITE_QMENTUM_TEAM_ENABLED==='true';
const labels = {
  communications: ['CENTRAL DE COMUNICAÇÃO', 'Comunicação institucional'],
  events: ['Operacional', 'Eventos, escala e férias'],
  labels: ['Etiquetas', 'Modelos e registros de etiquetas'],
  management: ['Governança', 'Áreas, atividades e indicadores'],
  'management-hub': ['Governança', 'Áreas de governança'],
  functional: ['Funcional', 'Sua situação funcional na equipe'],
  'year-end-schedule': ['ESCALA FINAL DE ANO', 'Confirme suas escolhas de plantão e grupo de trabalho.'],
  qmentum: [QMENTUM_DISPLAY_TITLE, 'Indicadores obrigatórios · qualidade e segurança'],
  'qmentum-team': [QMENTUM_DISPLAY_TITLE, 'Participação da equipe · análise trimestral'],
  'fg-performance': ['Desempenho FG', 'Checklist'],
  'fc-performance': ['Desempenho FC', 'Pontuação das ações em FC'],
  checklist: ['Checklist', 'Acompanhar operações'],
  training: ['Desempenho', 'Pontuação, participações e atividades'],
  occurrences: ['REGISTROS E ANÁLISES DE OCORRÊNCIAS', 'Relatos e análises'],
  people: ['Pessoas', 'Contatos, cadastros e gestão de usuários'],
  'community-cards': ['Cartões e homenagens', 'Agenda de aniversários e mensagens da equipe'],
  offline: ['Acesso', 'Conexão e acesso aos projetos']
};
const userPermissions = [
  ['scheduleRead', 'Consultar escala'], ['scheduleWrite', 'Liberar siglas na escala'],
  ['eventsRead', 'Consultar eventos'], ['eventsWrite', 'Registrar eventos'], ['eventsManage', 'Lançar e editar eventos da Escala'], ['eventsCatalogManage', 'Gerenciar catálogo de Eventos'],
  ['checklistRead', 'Consultar checklist'], ['checklistWrite', 'Registrar checklist'], ['checklistSign', 'Assinar checklist'], ['checklistManage', 'Gerenciar estações'],
  ['managementModuleEnabled', 'Liberar botão Gestão'], ['performanceModuleEnabled', 'Liberar botão Desempenho'],
  ['managementRead', 'Consultar Gestão'], ['managementActivityWrite', 'Gerenciar atividades'], ['managementIndicatorsRead', 'Consultar indicadores'], ['managementIndicatorsWrite', 'Gerenciar indicadores'], ['managementPlansManage', 'Gerenciar planos de ação'], ['managementManage', 'Administrar áreas'],
  ['trainingsRead', 'Consultar desempenho'], ['trainingsManage', 'Gerenciar materiais legados'],
  ['documentsManage', 'Gerenciar documentos'], ['qualityManage', 'Gerenciar qualidade'], ['equipmentManage', 'Gerenciar equipamentos'], ['peopleManage', 'Gerenciar pessoas'],
  ['financeRead', 'Consultar financeiro'], ['financeWrite', 'Registrar financeiro'], ['financeManage', 'Administrar financeiro'],

  ['occurrencesRead', 'Consultar registros de ocorrências'], ['occurrencesWrite', 'Registrar ocorrências'],
  ['occurrencesAuditRead', 'Consultar auditoria de ocorrências'],
  ['usersManage', 'Gerenciar acessos'], ['admin', 'Acesso administrativo total']
].filter(([permission])=>!fgChecklistEnabled||!['checklistRead','checklistWrite','checklistSign','checklistManage'].includes(permission));
let session = {status: firebaseConfigured ? 'checking' : 'unconfigured'};
import {sharedStatus,sharedSurvey,resetAneReads,invalidateSection} from './ane-reads.js';
function aneScope(){
 return JSON.stringify([todayInputValue(),session.accountMode,session.profile?.role,session.profile?.permissions,
  operationalFolderPolicy()?.revision,session.obligationBannerExempt,participationBlocked(session.user?.uid)]);
}
async function progressForAne(uid,year,signal,request){
 const invitations=folderSwitches.automatic('assessor')&&!participationBlocked(uid);
 return sharedStatus(session.user,aneScope(),'indicator:'+year+':'+invitations,signal,async inner=>{
  const input={year,progress:true,...(invitations?{invitations:true}:{})};
  let result;
  try{result=await request('satisfaction.quarter.list',input,uid,{signal:inner});}
  catch(e){
   if(!invitations||inner.aborted||e.code!=='FI_INPUT_INVALID')throw e;
   result=await request('satisfaction.quarter.list',{year,progress:true},uid,{signal:inner});
  }
  if(!Array.isArray(result?.progress))throw Error('PROGRESS_UNCONFIRMED');
  return result;
 });
}
const resetActivityColors=installActivityColors(document,()=>session,async(uid,year,signal)=>{
  const {fiControlRequest}=await import('./fi-control-client.js');
  if(signal.aborted||session.user?.uid!==uid)throw Error('SESSION_CHANGED');
  return progressForAne(uid,year,signal,fiControlRequest);
},async(uid,rows,signal)=>{
  const allowed=()=>!signal.aborted&&session.user?.uid===uid&&!participationBlocked(uid)&&
    folderSwitches.automatic('assessor')&&folderSwitches.automatic('indicadores');
  if(!allowed())return null;
  const [{activeFirstPhases},{fiControlRequest}]=await Promise.all([import('./ane-indicators.js'),import('./fi-control-client.js')]);
  const active=await activeFirstPhases(rows,async (id,integrated)=>allowed()?integrated?true:
    fiControlRequest('satisfaction.phaseStatus',{id},uid,{signal}):null,signal);
  return allowed()?active:null;
});
const folderSwitches=installFolderSwitches(app,()=>session);
const accountMode = createAccountMode();
const yearEndStartup=createYearEndStartup({enabled:deployment.target==='FA'&&YEAR_END_STARTUP_ENABLED,
  onChange:()=>yearEndFloating?.update(),
  readStatus:({uid,isCurrent})=>{
    let expired=false;
    const current=()=>!expired&&isCurrent()&&session.status==='signed-in'&&session.user?.uid===uid;
    return withinDeadline(async()=>{
      const {readYearEndBannerStatus}=await import('./year-end-status-client.js');
      if(!current())throw Error('YEAR_END_SESSION_CHANGED');
      return readYearEndBannerStatus({uid,isCurrent:current});
    },{timeoutMs:30000,code:'YEAR_END_STARTUP_TIMEOUT',onTimeout:()=>{expired=true;}});
  }
});
const yearEndFloating=installYearEndFloatingBanner({controller:yearEndStartup,baseUrl:import.meta.env.BASE_URL,
  canShow:()=>session.status==='signed-in'&&!session.offline&&!session.validatingProfile&&!startupBannerActive&&currentRoute()!=='year-end-schedule'&&!document.querySelector('.year-end-host,.required-app-update[open]'),
  onOpen:()=>{if(currentRoute()!=='year-end-schedule')void navigate('year-end-schedule');}
});
window.addEventListener('online',()=>yearEndStartup.retry());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')yearEndStartup.retry();});
let notice = '';
let googleAccessPanel;
if (googleProjectAuthEnabled) {
  Promise.all([import('./google-project-auth-runtime.js'), import('./google-project-auth-ui.js'), import('./google-project-auth-google-button.js')]).then(([runtime, ui, google]) => {
    googleAccessPanel=ui.mountGoogleProjectAuthPanel({controller:runtime.googleProjectAuth,confirm:async credential=>{
      const result=await runtime.confirmGoogleProjectAccess(credential);
      if(result.targets?.FB?.status==='ready'){const destination=consumeManagementReturn();if(destination){rememberModuleNavigation(deployment.fbBase);location.assign(deployment.fbBase+destination);}}
      return result;
    },getUser:()=>session.user,
      isVisible:()=>['home','offline','management-hub'].includes(currentRoute())&&session.status==='signed-in',
      createGoogleButton:callbacks=>google.createGoogleProjectAuthGoogleButton({...callbacks,clientId:runtime.googleProjectClientId,getExpectedIdentity:runtime.currentGoogleProjectIdentity})});
    if(currentRoute()==='offline'&&hasManagementReturn())googleAccessPanel.open();
  }).catch(()=>{});
}
const deniedOperationalModules = new Set();
const operationalDrafts = installOperationalDrafts({getSession: () => session, onError: () => {
  const status = document.querySelector('#label-form-status') || document.querySelector('#event-form-status');
  if (status) status.textContent = 'Conecte-se ao servidor antes de registrar.';
}});
let outboxRetryTimer = null;
let onlineValidationRequired = false;
let selectedManagementAreaId = '';
let managementActivityLoad = 0;
let eventReportMode = 'daily';
let eventReportOpen = false;
let loadedEventReportRecords = [];
let eventReportSourceRecords = [];
let eventReportStale = false;
let eventReportCursor = null;
let loadedEventMembers = [];
let loadedEventCatalog = {payers: [], creditors: []};
let eventCatalogLoadSequence = 0;
let pendingEventPosition = null;
let labelReportMode = 'daily';
let labelReportOpen = false;
let labelReportLoad = 0;
let labelReportState = 'idle';
let loadedLabelRecords = [];
let labelReportCursor = null;
let labelReportLoadingMore = false;
let loadedLabelStaffSiglas = [];
let pendingLabelImageShare = null;
let labelManualConfirmation = {uid: '', status: ''};
let labelCameraConfirmation = {uid: '', status: ''};
let labelEntryGeneration = 0;
let reportPdfPromise = null;
let checklistReportMode = 'daily';
let checklistReportOpen = false;
let checklistReportContext = null;
let stopChecklistQrScan = null;
let qrDecoderPromise = null;
let cleanupCurrentModule = null;
let obligationBanner = null;
let obligationBannerUid = '';
let cleanupDocumentTraining = null;
let evaluationModuleGeneration = 0;
let cleanupLabelMedia = null;
let appFeatures = {...DEFAULT_APP_FEATURES};
let appFeaturesUid = '';
let appFeaturesLoadSequence = 0;
let appFeaturesRefreshPromise = null;
let appFeaturesRefreshPromiseUid = '';
let lastForcedAppFeaturesRefresh = {uid: '', at: 0};

// Report state is transient and belongs to a single authenticated scope.
const reportStates = new Map();
const reportPayloads = new Map();
const reportPaintKeys = new Map();
const reportWaiters = new Map();
const reportRefreshFlights = new Map();
let checklistCatalogLive = null;
function confirmedAneCatalog(uid){
 const data=checklistCatalogLive;
 return data?.uid===uid&&data.permissionKey===reportPermissionKey('checklist')&&data.day===todayInputValue()&&
   data.aneScope===aneScope()&&Date.now()-data.checkedAt<30000?data:null;
}
let checklistModuleStations = [];
let checklistResponsibilityLive = null;
let checklistRotationLive = null;
let checklistConferenceLive = null;
let checklistLocalIntent = null;
let suspendedReportScopes = [];
const reportPermissions = {
  events: ['eventsRead', 'eventsWrite'], labels: ['labelsRead', 'labelsWrite', 'labelsManage'],
  checklist: ['checklistRead', 'checklistWrite', 'checklistSign', 'checklistManage']
};
function reportAllowed(kind) {
  return (typeof operationalRouteActivityAllowed!=='function'||operationalRouteActivityAllowed(kind)) &&
    session.status === 'signed-in' && Boolean(session.user?.uid) && featureEnabledForRoute(kind, appFeatures) &&
    (reportPermissions[kind].some(can) || (kind === 'events' && canManageScheduleEvents()));
}
function reportPermissionKey(kind) {
  if (kind === 'labels' && typeof fhLabelsEnabled !== 'undefined' && fhLabelsEnabled) return JSON.stringify([session.labelProfile?.active, session.labelProfile?.access,
    String(session.labelProfile?.sigla || session.profile?.sigla || '').trim().toUpperCase(), session.labelProfile?.role,
    ...reportPermissions.labels.map(can)]);
  return JSON.stringify([session.profile?.role, session.profile?.active, session.profile?.access,
    String(session.profile?.sigla || '').trim().toUpperCase(), kind === 'events' ? canEditScheduleEvents() : can('admin'), ...reportPermissions[kind].map(can)]);
}
function makeReportScope(kind, {warm = false, append = false, suppliedDay} = {}) {
  const mode = warm ? 'daily' : kind === 'events' ? eventReportMode : kind === 'labels' ? labelReportMode : checklistReportMode;
  const prefix = kind === 'events' ? 'event' : kind === 'labels' ? 'label' : 'checklist';
  const day = warm ? todayInputValue() : suppliedDay || document.querySelector('#' + prefix + '-report-day')?.value || todayInputValue();
  const month = warm ? todayInputValue().slice(0, 7) : document.querySelector(kind === 'checklist' ? '#checklist-month' : '#' + prefix + '-report-month')?.value || todayInputValue().slice(0, 7);
  if (mode === 'daily' && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day) ||
      mode === 'monthly' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Selecione uma data ou mês válido.');
  if (kind === 'checklist' && (mode === 'daily' ? day > todayInputValue() : month > todayInputValue().slice(0, 7))) throw new Error('Não é possível consultar um Checklist futuro.');
  const from = mode === 'daily' ? day : month + '-01';
  const to = mode === 'daily' ? day : (() => { const [year, number] = month.split('-').map(Number); return month + '-' + String(new Date(year, number, 0).getDate()).padStart(2, '0'); })();
  const pageSize = kind === 'labels' ? 50 : kind === 'events' ? 100 : mode === 'monthly' ? 2000 : 1000;
  const previous = liveReports.get(kind)?.snapshot().scope;
  const cursor = kind === 'events' ? eventReportCursor : kind === 'labels' ? labelReportCursor : reportPayloads.get('checklist')?.report?.nextCursor;
  const permissionKey = reportPermissionKey(kind);
  const samePeriod = previous?.uid === session.user?.uid && previous.from === from && previous.to === to && previous.mode === mode && previous.permissionKey === permissionKey;
  const loadedLimit = append && samePeriod && cursor?.nextLimit ? cursor.nextLimit : samePeriod ? previous.loadedLimit : pageSize;
  const targetNode = warm ? null : document.querySelector(kind === 'checklist' ? '#module-content' : '#' + prefix + '-report-results');
  const scope = {kind, module: kind, uid: session.user.uid, mode, day: mode === 'daily' ? day : from, month: mode === 'monthly' ? month : day.slice(0, 7), from, to, pageSize, loadedLimit,
    sigla: String((kind === 'labels' ? session.labelProfile?.sigla : '') || session.profile?.sigla || '').trim().toUpperCase(), isAdmin: kind === 'labels' ? can('labelsManage') : kind === 'events' ? canEditScheduleEvents() : can('admin'), canManage: can('labelsManage'), canWrite: can('labelsWrite'),
    permissionKey, authorized: reportAllowed(kind), warm, targetNode, target: targetNode,
    sourceKeys: kind === 'checklist' ? ['catalog', 'report'] : ['report']};
  scope.key = JSON.stringify([kind, scope.uid, mode, from, to, permissionKey, loadedLimit]);
  return scope;
}
function reportScopeCurrent(scope) {
  if (!scope || !reportAllowed(scope.kind) || session.user.uid !== scope.uid || reportPermissionKey(scope.kind) !== scope.permissionKey) return false;
  if (scope.warm) return true;
  if ((scope.kind === 'events' ? !['events', 'schedule'].includes(currentRoute()) : currentRoute() !== scope.kind) || !scope.targetNode?.isConnected) return false;
  const prefix = scope.kind === 'events' ? 'event' : scope.kind === 'labels' ? 'label' : 'checklist';
  if (scope.kind === 'events' && currentRoute() === 'schedule' ? !eventReportOpen || !document.querySelector('#schedule-contact-dialog')?.open : !document.querySelector('#' + prefix + '-report-dialog')?.open) return false;
  if ((scope.kind === 'events' ? eventReportMode : scope.kind === 'labels' ? labelReportMode : checklistReportMode) !== scope.mode) return false;
  const target = document.querySelector(scope.kind === 'checklist' ? '#module-content' : '#' + prefix + '-report-results');
  if (target !== scope.targetNode) return false;
  return scope.mode === 'daily' ? (document.querySelector('#' + prefix + '-report-day')?.value || todayInputValue()) === scope.day
    : (document.querySelector(scope.kind === 'checklist' ? '#checklist-month' : '#' + prefix + '-report-month')?.value || todayInputValue().slice(0, 7)) === scope.month;
}
function reportFingerprint(value) {
  return JSON.stringify(value, (key, item) => ['changes', 'changedStationIds', 'changedSources', 'fromCache', 'hasPendingWrites', 'serverConfirmed', 'confirmed', 'ready'].includes(key) ? undefined : item);
}
const liveReports = createReportRuntime({
  isCurrent: reportScopeCurrent,
  isOnline: () => navigator.onLine,
  readPending: listUnsettledOperations,
  mergePending: (kind, payload, operations, scope) => {
    const report = kind === 'checklist' ? payload.report : payload;
    const records = mergeReportPendingRecords(kind === 'checklist' ? 'checklists' : kind, report.records, operations, scope);
    const waiting = records.some(item => item.pendingSync || item.pendingFirestore || item.pendingEdit || item.syncFailed || item.syncConflict || item.hasPendingWrites);
    const merged = {...report, records, localPending: waiting};
    return kind === 'checklist' ? {...payload, report: merged} : merged;
  },
  subscribe: subscribeLiveReport,
  onData: receiveLiveReport,
  onState: (kind, state) => {
    reportStates.set(kind, state);
    updateReportSync(kind);
    if (state.state !== 'server' && kind === 'checklist') invalidateChecklistSignature('Aguarde a conferência atual do relatório.');
    if (state.error && !state.scope?.warm && state.scope && reportScopeCurrent(state.scope)) {
      if (!state.data && !reportPayloads.get(kind)) state.scope.targetNode.innerHTML = '<p class="empty-state">Não foi possível carregar os registros. A cópia local deste período não está disponível. Tente atualizar quando a conexão retornar.</p>';
      if (state.error?.code === 'permission-denied') {
        reportPayloads.delete(kind); reportPaintKeys.delete(kind);
        state.scope.targetNode.replaceChildren();
        if (kind === 'events') loadedEventReportRecords = [];
        if (kind === 'labels') loadedLabelRecords = [];
      }
      let retry = state.scope.targetNode.querySelector('[data-report-retry]');
      if (!retry) { retry = document.createElement('button'); retry.type = 'button'; retry.className = 'secondary-button'; retry.dataset.reportRetry = kind; retry.textContent = 'Tentar atualizar novamente'; state.scope.targetNode.append(retry); }
      retry.onclick = () => retryLiveReport(kind);
      settleReportWaiter(kind, state.scope.key, false);
    }
  }
});
// A report retry must recover the transport/profile first, not repeat a forced-local read.
function retryLiveReport(kind) {
  const pending = reportRefreshFlights.get(kind);
  if (pending) return pending;
  const scope = liveReports.get(kind)?.snapshot().scope;
  if (!scope || !reportScopeCurrent(scope)) return Promise.resolve(false);
  let attempt;
  attempt = (async () => {
    if (!navigator.onLine) {
      liveReports.open(kind, {...scope, localOnly:true}, {force:true});
      return true;
    }
    if (!await connectionRecovery.recover('manual')) return false;
    const latest = liveReports.get(kind)?.snapshot();
    if (!latest?.scope || latest.scope.key !== scope.key || !reportScopeCurrent(latest.scope)) return false;
    // Recovery may already have replaced an offline/error subscription.
    if (latest.scope !== scope && !latest.scope.localOnly) return true;
    liveReports.setOnline(true);
    liveReports.open(kind, {...latest.scope, localOnly:false}, {force:true});
    return true;
  })().catch(() => false).finally(() => {if (reportRefreshFlights.get(kind) === attempt) reportRefreshFlights.delete(kind);});
  reportRefreshFlights.set(kind, attempt);
  return attempt;
}
function settleReportWaiter(kind, key, ok) {
  const waiter = reportWaiters.get(kind);
  if (!waiter || waiter.key !== key) return;
  clearTimeout(waiter.timer); reportWaiters.delete(kind); waiter.resolve(ok);
}
function updateReportSync(kind) {
  const state = reportStates.get(kind);
  if (!state?.scope || state.scope.warm || !reportScopeCurrent(state.scope)) return;
  const payload = state.data || reportPayloads.get(kind);
  const report = kind === 'checklist' ? payload?.report : payload;
  const incomplete = report?.historyIncomplete || report?.truncated || report?.hasMore || payload?.catalog?.truncated;
  const confirmed = state.confirmed && !report?.localPending && !incomplete;
  const text = isOfflineRuntimeForced() || state.state === 'offline' ? (report?.stale ? 'Cópia local desatualizada' : 'Sem conexão') : state.state === 'error' ? 'Falha de atualização' + (['storage-timeout','storage-blocked','storage-aborted','deadline-exceeded','unavailable','network-request-failed','resource-exhausted','permission-denied','unauthenticated','failed-precondition'].includes(state.error?.code) ? ' · ' + state.error.code : '') : report?.localPending || state.state === 'pending' ? 'Alterações pendentes de envio'
    : confirmed ? 'Confirmado pelo servidor' : incomplete && state.ready ? 'Relatório incompleto · carregar mais' : 'Atualizando';
  const prefix = kind === 'events' ? 'event' : kind === 'labels' ? 'label' : 'checklist';
  const indicator = document.querySelector('#' + prefix + '-report-sync');
  if (indicator) {
    indicator.classList.toggle('label-report-sync--synced', confirmed);
    indicator.classList.toggle('is-stale', !confirmed);
    indicator.textContent = (confirmed ? '✓ ' : '') + text;
  }
  if (kind === 'checklist') updateChecklistResponsibilityUI();
}
function closeReportLive(kind, reason = 'close') {
  liveReports.close(kind, reason);
  reportStates.delete(kind); reportPayloads.delete(kind); reportPaintKeys.delete(kind);
  const waiter = reportWaiters.get(kind); if (waiter) settleReportWaiter(kind, waiter.key, false);
  if (kind === 'labels') { loadedLabelRecords = []; if (reason === 'close') document.querySelector('#label-report-results')?.replaceChildren(); }
  if (kind === 'events') { loadedEventReportRecords = []; eventReportSourceRecords = []; if (reason === 'close') document.querySelector('#event-report-results')?.replaceChildren(); }
  if (kind === 'checklist') { checklistDemandLive = null; checklistReportContext = null; checklistResponsibilityLive = null; checklistRotationLive = null; checklistConferenceLive = null; }
}
function invalidateChecklistSignature(message) {
  const dialog = document.querySelector('#checklist-confirmation-dialog');
  if (dialog) dialog._checklistSignatureRequest = null;
  const confirm = document.querySelector('#checklist-signature-confirm');
  if (confirm) confirm.disabled = true;
  const prepare = document.querySelector('#checklist-signature-prepare');
  if (prepare) prepare.disabled = true;
  if (document.querySelector('#checklist-confirmation-dialog')?.open) {
    const status = document.querySelector('#checklist-signature-status');
    if (status) status.textContent = message;
  }
}
function checklistSignatureCurrent(scope, fingerprint) {
  const state = liveReports.get('checklist')?.snapshot();
  const result = reportPayloads.get('checklist')?.report;
  return !checklistScienceDeadlinePassed(scope) && !(checklistConferenceLive?.key === scope.key && checklistConferenceLive.confirmation) &&
    reportScopeCurrent(scope) && state?.confirmed && !result?.truncated && !result?.historyIncomplete && !result?.localPending &&
    !reportPayloads.get('checklist')?.catalog?.truncated &&
    checklistReportContext?.fingerprint === fingerprint && checklistReportContext?.conferenceComplete === true &&
    Boolean(checklistConferenceRotation(scope)) &&
    can('checklistSign') && scope.day === todayInputValue() && navigator.onLine;
}
function checklistLocalConferenceCurrent() {return false;}
function checklistConferenceRotation(scope) {
  const state = checklistRotationLive?.key === scope.key ? checklistRotationLive : null;
  const rotation = state?.rotation;
  return state?.ready === true && state.current === true && !state.error && !state.fromCache &&
    !state.hasPendingWrites && !state.truncated && typeof rotation?.name === 'string' && rotation.name.trim() &&
    /^(?:[A-Z]{2}|L2)$/.test(rotation.sigla || '') && Number.isInteger(rotation.position) &&
    rotation.position >= 1 && rotation.position <= 30 ? rotation : null;
}
function checklistConferenceCanOpen(scope) {
  const conference = checklistConferenceLive?.key === scope.key ? checklistConferenceLive : null;
  return !checklistScienceDeadlinePassed(scope) && conference?.ready === true && !conference.confirmation && !conference.error &&
    !conference.fromCache && !conference.hasPendingWrites;
}
function checklistScienceDeadlinePassed(scope){return typeof fgChecklistEnabled!=='undefined'&&fgChecklistEnabled&&!isChecklistScienceOpen(scope.day);}
let checklistDemandLive=null;
const checklistByDemandLabel = 'Checklist por demanda';
function checklistReportByDemand(day, scope) {
  if(scope && checklistDemandLive?.key===scope.key && typeof checklistDemandLive.onDemand==='boolean')return checklistDemandLive.onDemand;
  return isValidDateKey(day) && checklistScoringDayExemption(day) !== null;
}
function updateChecklistResponsibilityUI() {
  const state = reportStates.get('checklist'), scope = state?.scope;
  if (!scope || scope.warm || !reportScopeCurrent(scope) || scope.mode !== 'daily') return;
  const name = document.querySelector('#checklist-rotation-name');
  const rotation = checklistRotationLive?.key === scope.key ? checklistRotationLive : null;
  if (name) {
    const byDemand = checklistReportByDemand(scope.day, scope);
    const calendar=checklistDemandLive?.key===scope.key?checklistDemandLive:null;
    const selected = rotation?.rotation;
    name.classList.toggle('checklist-rotation-name--by-demand', byDemand);
    name.textContent = byDemand ? checklistByDemandLabel :
      calendar?.pending ? 'Consultando calendário…' : calendar?.error ? 'Calendário indisponível. Reabra o relatório.' : selected?.name
      ? selected.name + (!rotation.current ? ' · aguardando atualização' : '')
      : rotation?.ready || rotation?.error ? (rotation.reason || 'Escalado indisponível para esta data.') : 'Consultando escala…';
  }
  const prepare = document.querySelector('#checklist-signature-prepare');
  const conference = checklistConferenceLive?.key === scope.key ? checklistConferenceLive : null;
  const confirmation = conference?.confirmation;
  const localPending = checklistLocalIntent?.uid === scope.uid && checklistLocalIntent?.day === scope.day;
  const signer = document.querySelector('#checklist-conference-signer');
  if (signer) { signer.textContent = confirmation?.signerName ? confirmation.signerName + (confirmation.pending ? ' · pontuação pendente' : confirmation.underReview ? ' · requer revisão' : '') : (localPending ? checklistLocalIntent.signerName + ' · aguarda revalidação online' : ''); signer.hidden = !confirmation && !localPending; }
  const retry = document.querySelector('#checklist-retry-scoring');
  if (retry) retry.hidden = !confirmation?.pending || !confirmation?.canRetry || conference.fromCache || conference.hasPendingWrites;
  if (prepare) {
    if(prepare.dataset){
      const started=checklistReportContext?.day===scope.day&&(checklistReportContext.started||checklistReportContext.conferenceComplete);
      prepare.dataset.progressColor=confirmation?.validated?'green':confirmation||localPending||started?'yellow':'red';
      if(scope.day===todayInputValue())prepare.dataset.progressSource='checklist';
      else delete prepare.dataset.progressSource;
    }
    prepare.classList?.toggle('checklist-confirmation-button--scheduled', confirmation?.kind === 'scheduled');
    prepare.classList?.toggle('checklist-confirmation-button--alternate', confirmation?.kind === 'alternate');
    prepare.classList?.toggle('checklist-confirmation-button--recorded', confirmation?.kind === 'recorded');
    prepare.disabled = checklistScienceDeadlinePassed(scope) || !checklistLocalConferenceCurrent(scope, checklistReportContext?.fingerprint) && (!checklistConferenceCanOpen(scope) || !checklistSignatureCurrent(scope, checklistReportContext?.fingerprint));
    if(prepare.dataset){
      const calendar=checklistDemandLive?.key===scope.key?checklistDemandLive:null;
      const assigned=!prepare.disabled&&!confirmation&&!localPending&&scope.day===todayInputValue()&&
        !calendar?.pending&&!calendar?.error&&!checklistReportByDemand(scope.day,scope)&&
        rotation?.current&&rotation.rotation?.sigla&&rotation.rotation.sigla===checklistIdentityProfile()?.sigla&&
        can('checklistSign')&&can('scheduleRead')&&folderSwitches.automatic('operacao/checklist')&&folderSwitches.automatic('operacao/escala');
      if(assigned)prepare.dataset.anePending='Conferência do Checklist de hoje';
      else delete prepare.dataset.anePending;
    }
    if (confirmation) prepare.title = 'Conferência registrada por ' + confirmation.signerName;
    else if(checklistScienceDeadlinePassed(scope))prepare.title='Prazo de ciência encerrado (horário de Brasília).';
  }
  if (confirmation) {
    const dialog = document.querySelector('#checklist-confirmation-dialog');
    if (dialog?.open) dialog.close();
  }
}
async function emitCachedOfflineReport() {return false;}

async function subscribeLiveReport(kind, scope, callbacks) {
  if (scope.localOnly || isOfflineRuntimeForced() || !navigator.onLine) return subscribeLiveReportUnbounded(kind, scope, callbacks);
  return subscribeReportWithDeadline({scope, callbacks, subscribe: hooks => subscribeLiveReportUnbounded(kind, scope, hooks), onTimeout: error => operationalBackend.noteFailure(error, kind)});
}

async function subscribeLiveReportUnbounded(kind, scope, callbacks) {
  if (scope.localOnly || isOfflineRuntimeForced() || !navigator.onLine) {
    if (await emitCachedOfflineReport(kind, scope, callbacks)) return () => {};
    throw Object.assign(new Error('Conecte-se ao servidor para consultar este período.'), {code: 'unavailable'});
  }
  // Display cache and Firestore are independent. A suspended IndexedDB read
  // must never consume the server deadline before a listener is even attached.
  const reviewOnly=typeof folderSwitches!=='undefined'&&!folderSwitches.automatic(operationalRouteFolder(kind));
  const observer = callbacks, cachedSources = new Map(), serverSources = new Set(), liveAuxiliarySources = new Set();
  let cacheClosed = false, hasCachedDisplay = false;
  const cacheCurrent = () => !cacheClosed && !serverSources.size && observer.isCurrent?.() !== false;
  void emitCachedOfflineReport(kind, scope, {
    ...observer, isCurrent: cacheCurrent, canApplyLocalState: key => !liveAuxiliarySources.has(key),
    next(key, event) {
      if (!cacheCurrent()) return;
      cachedSources.set(key, event.data); hasCachedDisplay = true;
      observer.next(key, event);
    }
  }).catch(() => false);
  callbacks = {...observer, next(key, event) {
    if(event.fromCache===true||event.hasPendingWrites===true)return;
    if (event.fromCache === false) serverSources.add(key);
    if (event.hasPendingWrites === true) cacheClosed = true;
    // An empty SDK memory cache cannot erase a saved display while the server
    // is still answering. A confirmed snapshot always replaces local data.
    if (event.fromCache !== false && event.hasPendingWrites !== true && cachedSources.has(key) && !serverSources.has(key)) return;
    observer.next(key, event);
  }};
  if (callbacks.isCurrent?.() === false) return () => { cacheClosed = true; };
  if (kind === 'events' || kind === 'labels') {
    const module = kind === 'events' ? await import('./report-live-data.js') : await import('./label-report-reader.js');
    if (!callbacks.isCurrent()) return () => {};
    const watcher = kind === 'events' ? module.watchEventRecords : module.watchLabelRecords;
    let unsubscribe,finished=false;
    unsubscribe = await watcher(scope, payload => {
      if(finished)return;
      callbacks.next('report',{data:payload,complete:true,fromCache:payload.fromCache,hasPendingWrites:payload.hasPendingWrites});
      if(reviewOnly&&!payload.fromCache&&!payload.hasPendingWrites){finished=true;unsubscribe?.();}
    }, failure => {
      if (!isFirestoreCacheFallbackError(failure, {online: navigator.onLine})) { callbacks.error(failure); return; }
      operationalBackend.noteFailure(failure, kind);
      void emitCachedOfflineReport(kind, scope, callbacks).then(used => {
        if (!used && callbacks.isCurrent()) callbacks.error(failure);
      }).catch(() => callbacks.isCurrent() && callbacks.error(failure));
    });
    if(finished)unsubscribe?.();
    return () => { cacheClosed = true; unsubscribe?.(); };
  }
  const [{watchChecklistStations}, {watchChecklistReport}, {writeSafeCache}] = await Promise.all([
    import('./report-live-data.js'), import('./checklist-report-listener.js'), import('./outbox.js')
  ]);
  if (!callbacks.isCurrent()) return () => {};
  let stopped = false, reportStop = null, catalogStop = null, responsibilityStop = null, displayResponsibilityStop = null, conferenceStop = null, sequence = 0, idsKey = null;
  const savedCatalog = checklistCatalogLive?.uid === scope.uid ? checklistCatalogLive.records : null;
  let catalogServerSeen = false, reportServerSeen = false, conferenceServerSeen = scope.mode !== 'daily', rotationServerSeen = scope.mode !== 'daily';
  let writtenCatalog = '', catalogWriteSequence = 0, snapshotExpiry = 0, staticStopped = false;
  const current = () => !stopped && callbacks.isCurrent();
  const stopStaticReaders = () => { staticStopped = true; if (snapshotExpiry) globalThis.clearTimeout?.(snapshotExpiry); catalogStop?.(); responsibilityStop?.(); displayResponsibilityStop?.(); };
  const stop = () => { stopped = true; cacheClosed = true; stopStaticReaders(); conferenceStop?.(); };
  const stopAfterInitialSnapshot = () => {
    if(current()&&catalogServerSeen&&reportServerSeen&&conferenceServerSeen&&rotationServerSeen){
      if(reviewOnly){stop();reportStop?.();}
      else if(!staticStopped)stopStaticReaders();
    }
  };
  snapshotExpiry = globalThis.setTimeout?.(reviewOnly?()=>{stop();reportStop?.();}:stopStaticReaders, 20000) || 0;
  const error = failure => {
    if (!current()) return;
    stop();
    if (!isFirestoreCacheFallbackError(failure, {online: navigator.onLine})) { callbacks.error(failure); return; }
    operationalBackend.noteFailure(failure, kind);
    void emitCachedOfflineReport(kind, scope, callbacks).then(used => {
      if (!used && callbacks.isCurrent()) callbacks.error(failure);
    }).catch(() => callbacks.isCurrent() && callbacks.error(failure));
  };
  if (scope.mode === 'daily') {
    void import('./checklist-conference-listener.js').then(module => current()
      ? module.watchChecklistConference({...scope, ownSigla: checklistIdentityProfile()?.sigla, readSignatures: can('checklistRead')}, payload => {
        if (!current()) return;
        liveAuxiliarySources.add('conference');
        checklistConferenceLive = {...payload, key: scope.key};
        if (payload.ready && !payload.fromCache && !payload.hasPendingWrites && !payload.error) void writeSafeCache(scope.uid, 'checklistConference', scope.day, payload).catch(() => {});
        updateChecklistResponsibilityUI();
        conferenceServerSeen = payload.ready === true && payload.fromCache === false && payload.hasPendingWrites !== true && !payload.error;
        stopAfterInitialSnapshot();
      }) : null).then(unsubscribe => {
        if (!current()) unsubscribe?.(); else conferenceStop = unsubscribe;
      }).catch(error => {
        if (!current()) return;
        liveAuxiliarySources.add('conference');
        checklistConferenceLive = {key: scope.key, ready: true, error};
        updateChecklistResponsibilityUI();
      });
    // Rotation is schedule information; it never authorizes a signature.
    void import('./checklist-rotation-listener.js').then(module => current() ? module.watchChecklistRotation(scope, payload => {
      if (!current()) return;
      liveAuxiliarySources.add('rotation');
      checklistRotationLive = {...payload, key: scope.key};
      updateChecklistResponsibilityUI();
      rotationServerSeen = payload.ready === true && payload.current === true && payload.fromCache === false && payload.hasPendingWrites !== true && !payload.error;
      stopAfterInitialSnapshot();
    }, failure => {
      if (!current()) return;
      liveAuxiliarySources.add('rotation');
      checklistRotationLive = {key: scope.key, ready: true, error: failure};
      updateChecklistResponsibilityUI();
    }) : null).then(unsubscribe => {
      if (!current() || staticStopped) unsubscribe?.(); else displayResponsibilityStop = unsubscribe;
    }).catch(failure => {
      if (!current()) return;
      checklistRotationLive = {key: scope.key, ready: true, error: failure};
      updateChecklistResponsibilityUI();
    });
  }
  if (!current()) return stop;
  try {
    catalogStop = await watchChecklistStations(payload => {
      if (!current() || staticStopped || payload.fromCache === true || payload.hasPendingWrites === true) return;
      const serverConfirmed = payload.fromCache === false && payload.hasPendingWrites === false;
      if (serverConfirmed) catalogServerSeen = true;
      const initialCatalog = cachedSources.get('catalog')?.records || savedCatalog || [];
      if (!catalogServerSeen && initialCatalog.length) {
        const merged = new Map(initialCatalog.map(station => [station.id, {...station}]));
        for (const station of payload.records) merged.set(station.id, station);
        payload = {...payload, records: [...merged.values()].sort((left, right) => Number(left.order || 0) - Number(right.order || 0)), fromCache: true, serverConfirmed: false};
      }
      if (serverConfirmed && !payload.truncated) {
        const fingerprint = JSON.stringify(payload.records);
        if (fingerprint !== writtenCatalog) {
          writtenCatalog = fingerprint; const ownWrite = ++catalogWriteSequence;
          void Promise.resolve().then(() => current() && ownWrite === catalogWriteSequence ? writeSafeCache(scope.uid, 'stations', 'all', payload.records) : null).catch(() => {});
        }
      }
      checklistCatalogLive = {...payload, uid: scope.uid,permissionKey:scope.permissionKey,day:scope.day,
        ...(serverConfirmed&&typeof aneScope==='function'?{aneScope:aneScope(),checkedAt:Date.now()}:{})};
      const stationIds = payload.records.filter(station => scope.mode === 'monthly' || stationIsInDateRange(station, scope.day)).map(station => station.id).sort();
      const key = JSON.stringify(stationIds);
      if (key !== idsKey) reportServerSeen = false;
      callbacks.next('catalog', {data: payload, complete: true, fromCache: payload.fromCache, hasPendingWrites: payload.hasPendingWrites});
      stopAfterInitialSnapshot();
      if (staticStopped) return;
      if (key === idsKey) return;
      idsKey = key;
      const ownSequence = ++sequence; reportStop?.(); reportStop = null;
      callbacks.next('report', {data: null, complete: false, fromCache: true, hasPendingWrites: false});
      void Promise.resolve().then(() => {
        if (!current() || sequence !== ownSequence) return null;
        const value = cachedSources.get('report');
        const initial = value && JSON.stringify(value.stationIds || []) === key
          ? {...value, ...(scope.mode === 'daily' ? {priorRecords: []} : {})} : null;
        if (!initial && scope.mode === 'daily' && !hasCachedDisplay) {
          callbacks.next('report', {data: {records: [], priorRecords: [], stationIds, ready: false, confirmed: false,
            fromCache: true, hasPendingWrites: false, historyIncomplete: true, recordsUnavailable: true, stale: true},
            complete: true, fromCache: true, hasPendingWrites: false});
        }
        return watchChecklistReport({...scope, day: scope.mode === 'daily' ? scope.day : null, month: scope.mode === 'monthly' ? scope.month : null, stationIds, initial}, report => {
          if (!current() || sequence !== ownSequence) return;
          callbacks.next('report', {data: report, complete: true, fromCache: report.fromCache || !report.ready, hasPendingWrites: report.hasPendingWrites});
          reportServerSeen = report.confirmed === true;
          stopAfterInitialSnapshot();
        }, error);
      }).then(unsubscribe => { if (!current() || sequence !== ownSequence) unsubscribe?.(); else reportStop = unsubscribe; }).catch(error);
    }, error);
    if (!current() || staticStopped) catalogStop?.();
    return ()=>{stop();reportStop?.();};
  } catch (failure) { stop();reportStop?.();throw failure; }
}
function receiveLiveReport(kind, payload, scope) {
  if (!reportScopeCurrent(scope)) return;
  reportPayloads.set(kind, payload);
  if (['events', 'labels'].includes(kind)) {
    const state = liveReports.get(kind)?.snapshot();
    const report = payload?.report || payload;
    const cacheId = operationalReportCacheId(kind, scope);
    if (state?.confirmed && cacheId && Array.isArray(report?.records) && !report.localPending) {
      void writeSafeCache(scope.uid, kind, cacheId, {records: report.records, hasMore: Boolean(report.hasMore), loadedLimit: scope.loadedLimit}).catch(() => {});
    }
  }
  if (kind === 'checklist' && payload?.catalog) {
    if(checklistCatalogLive?.records!==payload.catalog.records)checklistCatalogLive = {...payload.catalog, uid: scope.uid};
    if (checklistModuleStations.length || currentRoute() === 'checklist') checklistModuleStations.splice(0, checklistModuleStations.length, ...payload.catalog.records);
  }
  if (scope.warm) return;
  const fingerprint = reportFingerprint(payload);
  updateReportSync(kind);
  if (reportPaintKeys.get(kind) !== fingerprint || kind === 'checklist' && checklistReportContext?.scopeKey !== scope.key) {
    reportPaintKeys.set(kind, fingerprint);
    if (kind === 'events') {
      eventReportSourceRecords = payload.records; eventReportStale = !navigator.onLine; eventReportCursor = payload.nextCursor;
      renderEventReportRecords();
    } else if (kind === 'labels') renderLiveLabelReport(payload, scope);
    else if (scope.mode === 'monthly') void loadMonthlyChecklist(checklistModuleStations, payload.report, scope);
    else void loadDailyChecklist(checklistModuleStations, scope.day, payload.report, scope);
  }
  updateReportSync(kind);
  if (!reportWaiters.get(kind)?.requireServer || liveReports.get(kind)?.snapshot().confirmed) settleReportWaiter(kind, scope.key, true);
}
async function startReportLive(kind, options = {}) {
  let scope;
  try { scope = makeReportScope(kind, options); }
  catch (error) { closeReportLive(kind, 'invalid-period'); const target = document.querySelector(kind === 'checklist' ? '#module-content' : kind === 'labels' ? '#label-report-results' : '#event-report-results'); if (target) target.innerHTML = '<p class="empty-state">' + escapeHtml(error.message) + '</p>'; return false; }
  if (!reportScopeCurrent(scope)) { closeReportLive(kind, 'scope-changed'); return false; }
  const previous = liveReports.get(kind)?.snapshot().scope;
  if (previous?.key !== scope.key) {
    reportPaintKeys.delete(kind); reportPayloads.delete(kind);
    if (!options.append) { scope.targetNode.innerHTML = '<p class="loading">Atualizando registros…</p>'; if (kind === 'events') loadedEventReportRecords = []; if (kind === 'labels') loadedLabelRecords = []; }
  }
  if(kind==='checklist'){
    checklistDemandLive=null;
    if(scope.mode==='daily'&&typeof fgChecklistEnabled!=='undefined'&&fgChecklistEnabled&&
       scope.day>='2026-12-24'&&(scope.day<='2027-01-03'||!checklistReportByDemand(scope.day))){
      const lookup=checklistDemandLive={key:scope.key,pending:true};
      const finish=result=>{
        if(lookup!==checklistDemandLive||!reportScopeCurrent(scope))return;
        Object.assign(lookup,result,{pending:false});
        updateChecklistResponsibilityUI();
      };
      void import('./checklist-demand.js').then(m=>lookup===checklistDemandLive&&reportScopeCurrent(scope)
        ?m.readDemandDay(scope.uid,scope.day):false).then(onDemand=>finish({onDemand}),()=>finish({error:true}));
    }
  }
  const lease = startupReports.takeLive(scope.key);
  // Runtime owns the same controller before and after the startup lease handoff.
  void lease;
  const pending = new Promise(resolve => {
    const old = reportWaiters.get(kind); if (old) settleReportWaiter(kind, old.key, false);
    const timer = setTimeout(() => { settleReportWaiter(kind, scope.key, false); }, 12000);
    reportWaiters.set(kind, {key: scope.key, resolve, timer, requireServer: options.force === true});
  });
  liveReports.open(kind, {...scope, warm: false}, {force: options.force === true});
  return pending;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
}

function loadReportPdfModule() {
  if (!reportPdfPromise) reportPdfPromise = import('./report-pdf.js').catch((error) => { reportPdfPromise = null; throw error; });
  return reportPdfPromise;
}

function loadQrDecoder() {
  const available = () => ['BinaryBitmap', 'HybridBinarizer', 'RGBLuminanceSource', 'QRCodeReader'].every((name) => typeof window.ZXing?.[name] === 'function');
  if (available()) return Promise.resolve();
  if (qrDecoderPromise) return qrDecoderPromise;
  const script = document.createElement('script');
  script.src = `${import.meta.env.BASE_URL}vendor/zxing.min.js`;
  let timeout;
  const promise = new Promise((resolve, reject) => {
    const fail = () => {
      clearTimeout(timeout);
      if (qrDecoderPromise === promise) qrDecoderPromise = null;
      script.remove();
      reject(new Error('Não foi possível carregar o leitor QR. Feche e abra o leitor para tentar novamente.'));
    };
    script.onload = () => {
      if (!available()) { fail(); return; }
      clearTimeout(timeout);
      resolve();
    };
    script.onerror = fail;
    timeout = window.setTimeout(fail, 10000);
  });
  qrDecoderPromise = promise;
  document.head.append(script);
  return promise;
}

function loginView() {
  const configMessage = session.status === 'unconfigured'
    ? '<p class="notice">Configure as variáveis públicas do Firebase do projeto SAHMT para habilitar o login.</p>'
    : '';
  const statusMessage = {
    'profile-missing': 'O administrador cadastra e libera o acesso desta conta diretamente no SAHMT.',
    blocked: 'Sua conta está autenticada, mas o perfil está inativo ou sem acesso ao SAHMT.',
    'profile-error': 'Não foi possível carregar o perfil e as permissões. Tente novamente quando houver conexão.',
    'auth-error': 'Não foi possível verificar sua sessão do Firebase.'
  }[session.status];
  const resultMessage = notice || statusMessage ? `<p class="notice" role="alert">${escapeHtml(notice || statusMessage)}</p>` : '';
  const profileRetry = ['profile-error','profile-missing'].includes(session.status) && session.user ?
    '<button class="primary-button" id="profile-retry" type="button">Verificar acesso</button>' : '';
  return `<main class="login-gate">
    <section class="login-card" aria-labelledby="login-title">
      <img class="brand-logo" src="${import.meta.env.BASE_URL}assets/icon-192.png" alt="SAHMT">
      <h1 id="login-title">SAHMT</h1>
      <p class="login-message">${deployment.target === 'FB' ? 'Sua sessão de Gestão precisa ser restaurada. Confirme a mesma conta Google na área Sincronização.' : 'Entre com sua conta Google autorizada.'}</p>
      ${configMessage}${resultMessage}
      ${profileRetry}
      ${session.status==='auth-error'?'<button class="primary-button" id="repair-app-files" type="button">Restaurar abertura do app</button>':''}
      <button class="primary-button google-button" id="google-login" type="button" ${!firebaseConfigured ? 'disabled' : ''}>${deployment.target === 'FB' ? 'Restaurar acesso à Gestão' : 'Entrar com Google'}</button>
      <small>Uma única conta para acessar as áreas do SAHMT, conforme suas permissões.</small>
    </section>
  </main>`;
}

function moduleCards() {
  const permissionFor = {events: ['eventsRead', 'eventsWrite', 'eventsCatalogManage'], labels: ['labelsRead', 'labelsWrite', 'labelsManage'], management: ['admin'], checklist: ['checklistRead', 'checklistWrite', 'checklistSign', 'checklistManage'], training: ['trainingsRead', 'trainingsManage'], people: ['peopleManage'], 'community-cards':['admin'], admin: ['usersManage']};
  const commonUserActive = session.status === 'signed-in' && session.profile?.active === true && session.profile?.access === true;
  const commonModules = commonUserActive ? ['schedule', 'management', ...(typeof fhLabelsEnabled !== 'undefined' && fhLabelsEnabled ? ['labels'] : []), ...(typeof fgChecklistEnabled !== 'undefined' && fgChecklistEnabled ? ['checklist'] : [])] : [];
  const moduleIcons = {schedule: 'assets/modules/home-calendar.svg', labels: 'assets/modules/home-lens.svg', occurrences: 'assets/modules/home-occurrences.svg', management: 'assets/modules/home-brain-light.svg', checklist: 'assets/modules/home-qr.svg'};
  const homeOrder = ['checklist','schedule','labels','occurrences','management'];
  return [...Object.entries(labels), ['schedule', ['Escala diária', 'Consultar escala e eventos do dia']]].filter(([route]) => !['events', 'people', 'admin', 'qmentum', 'fg-performance', 'fc-performance'].includes(route)
    && !['training', 'management-hub'].includes(route)
    && route!=='community-cards'
    && (route === 'occurrences' ? hasOccurrencePermission() :
      (commonModules.includes(route) || permissionFor[route]?.some(can)) &&
      (route === 'management' || featureEnabledForRoute(route, appFeatures))))
    .sort(([a], [b]) => homeOrder.indexOf(a) - homeOrder.indexOf(b)).map(([route, [title, subtitle]]) => {
    const folderState=route!=='management'&&typeof operationalFolderState==='function'?operationalFolderState(operationalRouteFolder(route)):null;
    const card=`<button class="module-card" data-route="${route === 'management' ? 'management-hub' : route}" aria-description="${escapeHtml(subtitle)}" data-folder-state="${folderState||''}"${typeof operationalFolderRouteAllowed==='function'&&!operationalFolderRouteAllowed(route==='management'?'management-hub':route)?' disabled aria-disabled="true"':route === 'management' && !canUseGovernanceHub(session) && !canUseVacationModule(session) ? ' disabled aria-disabled="true" title="Governança temporariamente indisponível para este perfil"' : ''}>
    ${moduleIcons[route] ? `<img class="module-icon" src="${import.meta.env.BASE_URL}${moduleIcons[route]}" alt="" width="40" height="40" loading="lazy" decoding="async">` : `<span class="module-mark" aria-hidden="true">${{training:'DE',people:'PS',admin:'AD','community-cards':'CH'}[route]}</span>`}
    <span><strong>${title}</strong><small>${subtitle}</small></span><span class="arrow" aria-hidden="true">›</span>
  </button>`;
    // Governance is the entry point for reactivating other folders, not a shortcut to a management area.
    return route==='management'||typeof folderSwitches==='undefined'?card:folderSwitches.card(operationalRouteFolder(route),card);
  }).join('');
}

function graClient(uid){
  return async(action,input,signal)=>{
    const {fiControlRequest}=await import('./fi-control-client.js');
    return fiControlRequest('gra.'+action,input,uid,{signal});
  };
}

function hasOccurrencePermission() {
  return canUseGovernanceHub(session);
}

function isCommunityCardAdminAuthorized({target,enabled,session,administrator}={}) {
  return ['FA','FB'].includes(target)&&enabled===true&&canUseGovernanceHub(session)&&session.offline!==true&&
    session.validatingProfile!==true&&session.profile?.active===true&&session.profile?.access===true&&
    session.user?.emailVerified===true&&session.accountMode!=='team'&&administrator===true;
}

function isCommunityCardAdminEntryVisible({areaId,target,enabled,session,administrator}={}) {
  return areaId==='area-gestao-de-pessoas'&&isCommunityCardAdminAuthorized({target,enabled,session,administrator});
}

function can(permission) {
  if (['checklistRead', 'checklistWrite', 'checklistSign', 'checklistManage'].includes(permission) && typeof fgChecklistEnabled !== 'undefined' && fgChecklistEnabled) {
    const moduleProfile = checklistIdentityProfile();
    if (session.profile?.active !== true || session.profile?.access !== true || moduleProfile?.active !== true || moduleProfile?.access !== true || moduleProfile.uid !== session.user?.uid) return false;
    return moduleProfile.role === 'administrador_app' || moduleProfile.permissions?.admin === true || moduleProfile.permissions?.[permission] === true;
  }
  if (['labelsRead', 'labelsWrite', 'labelsManage'].includes(permission) && typeof fhLabelsEnabled !== 'undefined' && fhLabelsEnabled) {
    const moduleProfile = session.accountMode==='team'?effectiveModeProfile(session.labelProfile,'labels'):session.labelProfile;
    if (session.profile?.active !== true || session.profile?.access !== true || moduleProfile?.active !== true || moduleProfile?.access !== true) return false;
    return (moduleProfile.permissions?.[permission] ?? moduleProfile.permissions?.admin) === true;
  }
  if (session.profile?.role === 'administrador_app' || session.profile?.permissions?.admin === true || session.profile?.permissions?.[permission] === true) return true;
  const qualityAreaPermissions = ['managementRead', 'managementActivityWrite', 'managementIndicatorsRead', 'managementIndicatorsWrite', 'managementPlansManage', 'documentsManage'];
  return currentRoute() === 'management' && (!selectedManagementAreaId || selectedManagementAreaId === 'area-gestao-da-qualidade') &&
    session.profile?.permissions?.qualityManage === true && qualityAreaPermissions.includes(permission);
}

// Individual release is read from the authenticated FA profile. Read/write
// permissions remain independent; this release never grants administrator rights.
function canOpenRestrictedModule(route) {
  if (route === 'fg-performance') return canManageChecklistPermissions();
  if (route === 'management' && !can('admin')) {
    const profile=session.profile;
    return session.accountMode!=='team' && canUseGovernanceHub(session) &&
      ['gestor','coordenador'].includes(profile.role) && profile.permissions?.managementModuleEnabled===true &&
      (profile.permissions.managementRead===true || hasFinanceOnlyManagementAccess(profile));
  }
  if (['management','qmentum','training','fb-performance','fc-performance'].includes(route) && !can('admin')) return false;
  if (route === 'fc-performance') return fcPerformanceEnabled && canUseManagementPilot(session);
  if (can('admin')) return true;
  if (!canUseManagementPilot(session)) return false;
  if (route === 'qmentum') return true;
  const release = {management: 'managementModuleEnabled', training: 'performanceModuleEnabled'}[route];
  const readPermission = {management: 'managementRead', training: 'trainingsRead'}[route];
  return !!release && session.status === 'signed-in' && session.profile?.active === true
    && session.profile?.access === true && !!session.user?.uid && session.profile?.uid === session.user.uid
    && session.profile?.permissions?.[release] === true && session.profile?.permissions?.[readPermission] === true;
}

function canBrowseInactiveGovernanceFolder(folder) {
  return canUseGovernanceHub(session) && typeof operationalContentAllowed === 'function'
    && !operationalContentAllowed(folder);
}

function canConfigureChecklistDemand(){
  return session.accountMode!=='team' && session.user?.emailVerified===true && can('admin') && canManageChecklistPermissions();
}

function canManageChecklistPermissions() {
  const profile=checklistIdentityProfile();
  return typeof fgChecklistEnabled!=='undefined'&&fgChecklistEnabled&&session.profile?.active===true&&session.profile?.access===true&&
    profile?.uid===session.user?.uid&&profile?.active===true&&profile?.access===true&&
    (profile.role==='administrador_app'||profile.permissions?.admin===true);
}

function checklistIdentityProfile() {
  if (typeof fgChecklistEnabled==='undefined'||!fgChecklistEnabled) return session.profile;
  const profile=session.checklistProfile;
  if(profile?.uid!==session.user?.uid)return null;
  return session.accountMode==='team'?effectiveModeProfile(profile,'checklist'):profile;
}

function vacationRankMarkup(sigla, classes, position) {
  return `<span class="sigla-token__vacation-rank"><span class="${classes.join(' ')}">${escapeHtml(sigla)}</span><small class="sigla-token__vacation-number" aria-label="Posição ${position} na escala de férias">${position}</small></span>`;
}

function renderScheduleSigla(sigla, vacationParts = [], checkedSiglas = [], vacationPositions = {}, showVacationRank = true, releaseTimes = {}) {
  const vacationSet = new Set(vacationParts.map((item) => String(item || '').toUpperCase()));
  const checkedSet = new Set(checkedSiglas.map((item) => String(item || '').toUpperCase()));
  return String(sigla || '—').toUpperCase().split(/([/-])/).map((part) => {
    if (part === '/' || part === '-') return escapeHtml(part);
    const onVacation = vacationSet.has(part);
    if (onVacation && !showVacationRank) return escapeHtml(part);
    const classes = [];
    if (onVacation) classes.push('sigla-token__vacation-part');
    if (checkedSet.has(part)) classes.push('sigla-token__released-part--checked');
    const label = onVacation
      ? vacationRankMarkup(part, classes, vacationPositions[part] || '')
      : `<span${classes.length ? ` class="${classes.join(' ')}"` : ''}>${escapeHtml(part)}</span>`;
    return scheduleReleaseLabel(label, checkedSet.has(part) ? releaseTimes[part] : undefined);
  }).join('');
}

function renderScheduleAliases(siglas, vacationParts = [], checkedSiglas = [], vacationPositions = {}, showVacationRank = true, releaseTimes = {}) {
  const vacationSet = new Set(vacationParts.map((item) => String(item || '').toUpperCase()));
  const checkedSet = new Set(checkedSiglas.map((item) => String(item || '').toUpperCase()));
  return siglas.map((sigla) => {
    const onVacation = vacationSet.has(sigla);
    if (onVacation && !showVacationRank) return escapeHtml(sigla);
    const classes = [];
    if (onVacation) classes.push('sigla-token__vacation-part');
    if (checkedSet.has(sigla)) classes.push('sigla-token__released-part--checked');
    const label = onVacation
      ? vacationRankMarkup(sigla, classes, vacationPositions[sigla] || '')
      : `<span${classes.length ? ` class="${classes.join(' ')}"` : ''}>${escapeHtml(sigla)}</span>`;
    return scheduleReleaseLabel(label, checkedSet.has(sigla) ? releaseTimes[sigla] : undefined);
  }).join(' · ');
}

function scheduleReleaseLabel(label, occurredAt) {
  const time = formatScheduleReleaseTime(occurredAt);
  return time ? `<span class="sigla-token__timed-label">${label}<small class="sigla-token__release-time" aria-label="Liberado às ${time}">${time}</small></span>` : label;
}

let scheduleGridObserver = null;
function fitSchedulePositionGrid(container) {
  scheduleGridObserver?.disconnect();
  scheduleGridObserver = null;
  const grid = container?.querySelector('.schedule-siglas-grid');
  if (!grid?.children.length) return;
  // A shift heading spans the entire grid, starting the next group on a fresh row.
  const sections = [];
  for (const child of grid.children) {
    if (child.classList.contains('schedule-shift-title')) sections.push({heading: true, count: 0});
    else {
      if (!sections.length) sections.push({heading: false, count: 0});
      sections.at(-1).count++;
    }
  }
  const headings = sections.filter(section => section.heading).length;
  const count = grid.children.length - headings;
  if (!count) return;
  const fit = () => {
    if (!grid.isConnected) return;
    const width = grid.clientWidth - 8, height = grid.clientHeight - 8;
    if (width <= 0 || height <= 0) return;
    const gap = 5, headingHeight = 20;
    const availableHeight = height - headings * (headingHeight + gap);
    let best = null;
    const maxColumns = headings ? Math.max(3, Math.floor((width + gap) / (60 + gap))) : 10;
    for (let columns = Math.min(3, count); columns <= Math.min(10, maxColumns, count); columns++) {
      const rows = sections.reduce((sum, section) => sum + Math.ceil(section.count / columns), 0);
      const cellWidth = (width - gap * (columns - 1)) / columns;
      const cellHeight = (availableHeight - gap * (rows - 1)) / rows;
      const score = Math.min(cellWidth / 64, (cellHeight - 14) / 44);
      if (!best || score > best.score) best = {columns, rows, cellWidth, cellHeight, score};
    }
    grid.style.setProperty('--sigla-columns', best.columns);
    grid.style.setProperty('--sigla-rows', best.rows);
    if (headings) {
      const track = count <= 3 ? 'minmax(58px, 104px)' : 'minmax(56px, 1fr)';
      grid.style.gridTemplateRows = sections.map(section =>
        (section.heading ? headingHeight + 'px ' : '') + 'repeat(' + Math.ceil(section.count / best.columns) + ', ' + track + ')'
      ).join(' ');
      grid.style.overflowY = 'auto';
      if (count <= 3) grid.style.alignContent = 'safe center';
    }
    const buttonHeight = headings ? Math.max(56, best.cellHeight) : best.cellHeight;
    const fontSize = Math.max(8, Math.min(16, (best.cellWidth - 12) / 3.1, (buttonHeight - 16) * .48));
    grid.style.setProperty('--sigla-font', fontSize + 'px');
    for (const button of grid.querySelectorAll('.sigla-token')) {
      const label = button.querySelector('strong')?.cloneNode(true);
      label?.querySelectorAll('.sigla-token__release-time,.sigla-token__vacation-number').forEach(node => node.remove());
      const length = label?.textContent.trim().length || 2;
      button.style.setProperty('--sigla-label-font', Math.min(fontSize, Math.max(7, (best.cellWidth - 12) / (length * .68))) + 'px');
    }
  };
  fit();
  if (typeof ResizeObserver === 'function') {
    scheduleGridObserver = new ResizeObserver(fit);
    scheduleGridObserver.observe(grid);
  }
}

function canManageScheduleEvents() {
  if(typeof operationalRouteActivityAllowed==='function'&&!operationalRouteActivityAllowed('events'))return false;
  return featureEnabledForRoute('events', appFeatures) && scheduleReleaseIdentity(session.profile, session.user, session.accountMode);
}

function canEditScheduleEvents() {
  return canManageScheduleEvents();
}

function canReadScheduleEvents() {
  if(typeof operationalRouteActivityAllowed==='function'&&!operationalRouteActivityAllowed('events'))return false;
  return featureEnabledForRoute('events', appFeatures) && (can('eventsRead') || can('eventsWrite') || scheduleReleaseIdentity(session.profile, session.user, session.accountMode));
}

function renderSchedulePositionGrid(scheduleView, {mode = 'home', schedule = {}, eventsWritable = false} = {}) {
  const seesAllReleases = scheduleReleaseIdentity(session.profile, session.user, session.accountMode);
  const highlightedSiglas = new Set(mode === 'home' ? visibleScheduleReleaseSiglas(schedule.highlights?.siglas, session.profile?.sigla, seesAllReleases) : []);
  const releaseTimes = mode === 'home' ? schedule.highlights?.releaseTimes || {} : {};
  const isAdmin = can('admin');
  const ownSigla = String(session.profile?.sigla || '').trim().toUpperCase();
  const eventSiglas = new Set();
  const delays = [];
  for (const marker of Array.isArray(schedule.highlights?.events) ? schedule.highlights.events : []) {
    const delay = scheduleDelayFromMarker(marker);
    if (delay) delays.push(delay);
    const parts = String(marker || '').trim().toUpperCase().replace(/^EVENTO:/, '').split(':');
    const scheduled = parts[0] || '';
    if (parts.length >= 3) {
      const memberSigla = delay?.memberSigla || (parts.length >= 4 ? parts[2] : (scheduled.includes('/') || scheduled.includes('-') ? '' : scheduled));
      if (memberSigla && memberSigla !== '-' && (isAdmin || memberSigla === ownSigla)) eventSiglas.add(memberSigla);
      else if (isAdmin && !memberSigla) scheduled.split(/[/-]/).filter(Boolean).forEach((sigla) => eventSiglas.add(sigla));
    }
  }
  const eventMode = mode === 'events';
  return `<div class="siglas-grid schedule-siglas-grid">${scheduleView.positions.map((position, index) => {
    const shift = position.shiftLabel || '';
    const heading = shift && shift !== scheduleView.positions[index - 1]?.shiftLabel
      ? '<div class="schedule-shift-title" role="heading" aria-level="3">' + escapeHtml(shift) + '</div>' : '';
    const duty = position.onDuty === true;
    const description = (shift ? ' · ' + shift : '') + (duty ? ' · Plantão' : '');
    const hasContact = position.contacts?.length > 0;
    const canLaunchEvent = eventsWritable && featureEnabledForRoute('events', appFeatures);
    const singleSiglaOnVacation = position.siglas.length === 1 && position.vacationParts.length === 1;
    const hasEvent = eventMode && (eventSiglas.has(String(position.sigla || '').toUpperCase()) || position.siglas.some((sigla) => eventSiglas.has(String(sigla || '').toUpperCase())));
    const positionDelays = delays.filter(delay => delay.scheduleSigla === position.sigla &&
      (delay.memberSigla === '-' || position.siglas.includes(delay.memberSigla)));
    const delayNumbers = [...new Set(positionDelays.map(delay => delay.multiple))].sort((a, b) => a - b);
    const delayBadges = delayNumbers.map(multiple => `<small class="sigla-token__delay" aria-hidden="true">-${multiple}</small>`).join('');
    const delayDescription = delayNumbers.map(multiple => `; atraso, múltiplo ${multiple}`).join('');
    const aliases = position.sigla === 'DC' && position.siglas.length
      ? `<small class="sigla-token__aliases">${renderScheduleAliases(position.siglas, position.vacationParts, [...highlightedSiglas], scheduleView.vacationPositions, true, releaseTimes)}</small>`
      : '';
    const tokenLabel = position.sigla === 'DC' ? '<strong>DC</strong>'
      : `<strong>${renderScheduleSigla(position.sigla, position.vacationParts, position.siglas.filter((sigla) => highlightedSiglas.has(sigla)), scheduleView.vacationPositions, true, releaseTimes)}</strong>`;
    const marked = !eventMode && highlightedSiglas.has(position.sigla);
    const provisionalRelease = !eventMode && position.siglas.some(sigla=>(seesAllReleases||sigla===ownSigla)&&(schedule.provisionalReleaseSiglas||[]).includes(sigla));
    const showConfirmedDot = eventMode ? hasEvent : marked && !provisionalRelease && !schedule.stale && schedule.pendingFirestore !== true;
    const confirmationLabel = eventMode ? 'Registro de evento confirmado no Firestore' : 'Liberação confirmada no Firestore';
    const vacationDescription = position.vacationParts.length
      ? `; em férias: ${position.vacationParts.map((sigla) => `${sigla}, posição ${position.vacationPositions[sigla]} na escala de férias`).join('; ')}`
      : '';
    const actionLabel = eventMode
      ? (eventsWritable ? `Lançar evento pela sigla ${position.sigla}` : `Sigla ${position.sigla}`)
      : (currentRoute() === 'schedule' ? `Abrir ações da sigla ${position.sigla}` : hasContact ? `Abrir contato da sigla ${position.sigla}` : canLaunchEvent ? `Lançar evento pela sigla ${position.sigla}` : `Contato não cadastrado para ${position.sigla}`);
    const title = eventMode
      ? (eventsWritable ? 'Lançar evento' : 'Somente consulta')
      : (hasContact ? 'Abrir contato' : canLaunchEvent ? 'Lançar evento' : 'Contato não cadastrado');
    const disabled = eventMode ? !eventsWritable : !hasContact && !canLaunchEvent && !(currentRoute() === 'schedule' && canReadScheduleEvents());
    return `${heading}<div class="sigla-item"><button class="sigla-token sigla-button${duty ? ' sigla-token--duty' : ''}${position.sigla === 'DC' ? ' sigla-token--dc' : ''}${singleSiglaOnVacation ? ' sigla-token--vacation' : ''}${marked ? ' sigla-token--checked' : ''}${provisionalRelease ? ' sigla-token--provisional' : ''}${hasEvent ? ' sigla-token--event' : ''}${delayBadges ? ' sigla-token--delay' : ''}" type="button" data-schedule-position-index="${index}" ${disabled ? 'disabled' : ''} aria-label="${escapeHtml(actionLabel + description)}${escapeHtml(vacationDescription)}${delayDescription}" title="${escapeHtml(provisionalRelease ? title + ' · Liberação provisória; confirmação pendente' : title)}">${delayBadges ? `<span class="sigla-token__delays">${delayBadges}</span>` : ''}${tokenLabel}${aliases}${showConfirmedDot ? `<span class="sigla-confirmation-check" role="img" aria-label="${confirmationLabel}" title="${confirmationLabel}">✓</span>` : ''}</button><div class="sigla-index">${escapeHtml(position.function || position.position || String(index + 1))}</div></div>`;
  }).join('')}${eventsWritable && (eventMode || currentRoute() === 'schedule') ? renderEventSupportTile(true) : ''}</div>`;
}

function renderEventSupportTile(eventsWritable) {
  return `<div class="sigla-item"><button class="sigla-token sigla-button sigla-token--support" type="button" data-event-support ${eventsWritable ? '' : 'disabled'} aria-label="Lançar evento de Suporte" title="Lançar Suporte"><strong>SUPORTE</strong></button><div class="sigla-index" aria-hidden="true"></div></div>`;
}

function renderLabelManualConfirmation() {
  if (labelManualConfirmation.uid !== session.user?.uid || !labelManualConfirmation.status) return '';
  const confirmed = labelManualConfirmation.status === 'confirmed';
  if (confirmed && labelManualConfirmation.expiresAt <= Date.now()) return '';
  return `<span class="label-manual-confirmation${confirmed ? ' label-confirmation--confirmed' : ' label-manual-confirmation--pending'}" ${confirmed ? labelConfirmationFadeStyle(labelManualConfirmation) : ''} data-label-manual-confirmation role="status" aria-label="${confirmed ? 'Registro manual confirmado no Firestore' : 'Registro manual pendente de confirmação'}"><span aria-hidden="true">${confirmed ? '✓' : '✕'}</span><small>${confirmed ? 'Confirmado' : 'Pendente'}</small></span>`;
}

function updateLabelManualConfirmation(status, uid) {
  clearTimeout(labelManualConfirmation.timer);
  labelManualConfirmation = timedLabelConfirmation(status, uid, (confirmation) => {
    if (labelManualConfirmation === confirmation) updateLabelManualConfirmation('', uid);
  });
  if (uid !== session.user?.uid) return;
  const button = document.querySelector('#label-manual-open');
  if (!button) return;
  button.querySelector('[data-label-manual-confirmation]')?.remove();
  const html = renderLabelManualConfirmation();
  button.classList.toggle('label-manual--has-status', Boolean(html));
  if (html) button.insertAdjacentHTML('beforeend', html);
}

function renderLabelCameraConfirmation() {
  if (labelCameraConfirmation.uid !== session.user?.uid || labelCameraConfirmation.status !== 'confirmed') return '';
  if (labelCameraConfirmation.expiresAt <= Date.now()) return '';
  return `<span class="label-camera-confirmation label-confirmation--confirmed" ${labelConfirmationFadeStyle(labelCameraConfirmation)} data-label-camera-confirmation role="status" aria-label="Registro de etiqueta concluído"><span aria-hidden="true">✓</span><small>Feito!</small></span>`;
}

function updateLabelCameraConfirmation(status, uid) {
  clearTimeout(labelCameraConfirmation.timer);
  labelCameraConfirmation = timedLabelConfirmation(status, uid, (confirmation) => {
    if (labelCameraConfirmation === confirmation) updateLabelCameraConfirmation('', uid);
  });
  if (uid !== session.user?.uid) return;
  const button = document.querySelector('#label-camera-open');
  if (!button) return;
  button.querySelector('[data-label-camera-confirmation]')?.remove();
  const html = renderLabelCameraConfirmation();
  button.classList.toggle('label-camera--has-status', Boolean(html));
  if (html) button.insertAdjacentHTML('beforeend', html);
}

function timedLabelConfirmation(status, uid, expire) {
  const confirmation = {uid, status, expiresAt: status === 'confirmed' ? Date.now() + 4000 : null};
  if (status === 'confirmed' && uid === session.user?.uid) {
    confirmation.timer = setTimeout(() => expire(confirmation), 4000);
  }
  return confirmation;
}

function labelConfirmationFadeStyle(confirmation) {
  return `style="--label-feedback-delay:${confirmation.expiresAt - Date.now() - 600}ms"`;
}

function actionForm(route) {
  if (route === 'events') {
    if (!canManageScheduleEvents()) return '';
    return `<dialog class="event-launch-dialog" id="event-launch-dialog" aria-labelledby="event-launch-title"><header><div><h3 id="event-launch-title" tabindex="-1" autofocus>LANÇAMENTO DO EVENTO</h3></div></header><form data-module-form="events" autocomplete="on" novalidate>
    <div class="form-grid"><label><span>Data do Evento</span><input name="eventDate" type="date" required value="${todayInputValue()}"></label>
    <div class="event-member-field" data-event-field="memberStatus"><input name="memberSigla" type="hidden"><label class="event-member-control"><span>MEMBRO AUSENTE/ATRASADO</span><input name="memberStatus" maxlength="160" readonly placeholder="Selecione uma sigla na escala"></label></div>
    <input name="scheduleSigla" type="hidden">
    <label class="event-type-field"><span>Tipo de Evento</span><select name="eventType" required><option value="">Selecione</option>${['Pessoal','Férias','ATRASO','Suporte','Gestão','Congresso','Saúde','Ausência','Outros'].map((value) => `<option>${value}</option>`).join('')}</select></label>
    <label data-event-field="description"><span>Descrição do evento</span><textarea name="description" rows="2" maxlength="1000" placeholder="Descreva o evento"></textarea></label>
    <label data-event-field="delayMultiple"><span>Múltiplo do atraso</span><select name="delayMultiple"><option value="">Selecione</option>${[1, 2, 3, 4, 5, 6].map(multiple => `<option value="${multiple}">${multiple}</option>`).join('')}</select></label>
    <label data-event-field="substitute"><span>Substituto</span><select name="substitute"><option value="">Selecione</option></select></label><label data-event-field="shift"><span>Turno</span><select name="shift"><option value="">Selecione</option><option>Manhã</option><option>Tarde</option><option>Integral</option></select></label>
    <label><span>Pagador</span><select name="payer" required><option value="">Selecione</option></select></label><label><span>Credor</span><select name="creditor" required><option value="">Selecione</option></select></label>
    <label><span data-event-amount-label>Valor a pagar</span><input name="amountToPay" type="number" required min="0" step="0.01" inputmode="decimal" placeholder="R$ 0,00"></label></div>
    <p id="event-members-missing" class="empty-state" hidden>O catálogo de siglas está vazio. Cadastre siglas em Etiquetas ou sincronize contatos ativos em Pessoas.</p>
    <p id="event-catalog-stale" class="record-meta" role="status" hidden></p>
    <input name="editEventId" type="hidden"><input name="editEventVersion" type="hidden"><div class="admin-user-actions"><button class="primary-button" type="submit" disabled>Salvar evento</button><button class="secondary-button" id="event-edit-cancel" type="button" hidden>Cancelar edição</button></div><p id="event-form-status" class="record-meta" role="status" aria-live="polite"></p><button class="secondary-button" id="event-conflict-refresh" type="button" hidden>Atualizar relatório para comparar</button></form><footer class="event-launch-footer"><form method="dialog"><button class="secondary-button" id="event-launch-back" type="submit" aria-label="Voltar ao app">Voltar</button></form></footer></dialog>`;
  }
  if (route === 'labels' && (can('labelsWrite') || can('labelsManage'))) return `<section class="label-workspace" aria-label="Ações de Etiquetas"><div class="label-action-grid"><button class="primary-button${renderLabelCameraConfirmation() ? ' label-camera--has-status' : ''}" type="button" id="label-camera-open"><span class="label-camera-label">ABRIR CÂMERA</span>${renderLabelCameraConfirmation()}</button><input id="label-image-file" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" tabindex="-1" aria-label="Capturar imagem da etiqueta"><button class="secondary-button${renderLabelManualConfirmation() ? ' label-manual--has-status' : ''}" type="button" id="label-manual-open"><span>REGISTRO MANUAL</span>${renderLabelManualConfirmation()}</button></div><p id="label-ai-status" class="sr-only" role="status" aria-live="polite">${labelAiEnabled ? 'Abra a câmera e toque em Capturar e Ler Etiqueta.' : 'Leitura automática desativada. Você pode continuar pelo registro manual.'}</p><dialog class="label-camera-dialog" id="label-camera-dialog" aria-labelledby="label-camera-title"><header><div><h3 id="label-camera-title">CAPTURAR ETIQUETA</h3></div><button class="secondary-button" id="label-camera-close" type="button">Fechar</button></header><p id="label-camera-status" role="status" aria-live="polite">Centralize a etiqueta na moldura.</p><div class="label-camera-stage"><video id="label-camera-video" playsinline muted></video><div class="label-camera-target" aria-hidden="true"><span>Centralize a etiqueta</span></div></div><button class="primary-button" id="label-camera-capture" type="button" disabled>CAPTURAR E LER ETIQUETA</button></dialog></section><dialog class="label-entry-dialog" id="label-entry-dialog" aria-labelledby="label-entry-title"><header><h3 id="label-entry-title">REGISTRO DE ETIQUETA</h3><button class="secondary-button" type="button" id="label-entry-close" aria-label="Fechar registro">Fechar</button></header><form data-module-form="labels" autocomplete="off" novalidate><div class="form-grid"><label class="label-entry-date"><input name="date" type="date" value="${todayInputValue()}" readonly required aria-readonly="true" aria-label="Data da leitura, preenchida automaticamente"></label><label class="label-entry-patient"><span>Nome do Paciente</span><input name="patientName" autocomplete="off" required maxlength="160"></label><label class="label-entry-insurance" data-label-field="insurance"><span>Convênio</span><input name="insurance" maxlength="120"></label><label class="label-entry-attendance"><span>Atendimento</span><input name="encounterCode" inputmode="numeric" required maxlength="80"></label><label class="label-entry-procedure" data-label-field="procedure"><span>Cirurgia</span><input name="procedureCode" inputmode="numeric" maxlength="80"></label><label class="label-entry-type"><span>Tipo</span><select name="type" required><option value="">Selecione</option><option>Particular</option><option>Complementação</option><option>Convênio</option><option>Consulta Pré-anestésica</option><option>SADT</option></select></label><label class="label-entry-creditor"><span>Credor</span><select name="creditor" required><option value="">Selecione</option><option>Caixa</option><option>Plantão</option><option>Plantão/Caixa</option></select></label><label class="label-entry-amount" data-label-field="amount" hidden><span>Valor em Real · opcional</span><input name="amount" inputmode="decimal" placeholder="R$ 0,00" maxlength="32"></label><div class="label-staff-field" data-label-field="staff"><label class="label-staff-heading"><span>PLANTONISTAS</span><input name="staffSiglas" type="text" readonly placeholder="Selecione abaixo" aria-label="Siglas dos plantonistas selecionados" aria-live="polite"></label><div id="label-staff-options" class="label-staff-options" role="group" aria-label="Selecionar plantonistas"></div></div></div><input name="editLabelId" type="hidden"><input name="editLabelVersion" type="hidden"><div class="admin-user-actions"><button class="primary-button" type="submit">Salvar registro</button><button class="secondary-button" id="label-edit-cancel" type="button" hidden>Cancelar edição</button></div><p id="label-form-status" class="record-meta" role="status" aria-live="polite"></p><button class="secondary-button" id="label-conflict-refresh" type="button" hidden>Atualizar relatório para comparar</button></form></dialog>`;  if (route === 'checklist' && (can('checklistRead') || can('checklistWrite') || can('checklistManage'))) return '';
  if (route === 'management' && (can('managementActivityWrite') || can('qualityManage'))) return `<details class="quick-form" open><summary>Nova atividade</summary><form data-module-form="activity">
    <div class="form-grid"><label>Área de Gestão<select name="managementAreaId" id="activity-area" required><option value="">Carregando áreas…</option></select></label><label>Título<input name="title" required maxlength="160"></label>
    <label>Prazo<input name="dueAt" type="date"></label><label>Prioridade<select name="priority"><option>Normal</option><option>Alta</option><option>Urgente</option></select></label>${can('managementManage') ? '<label>UID(s) de responsáveis da equipe · um por linha<textarea name="responsibleUids" rows="3" maxlength="2600" placeholder="UID Firebase cadastrado como membro da área" required></textarea></label><label>Participantes da equipe · um UID por linha<textarea name="participantUids" rows="2" maxlength="13000" placeholder="Opcional · podem comentar, não iniciar ou concluir"></textarea></label>' : ''}</div>
    <label>Descrição<textarea name="description" rows="3" maxlength="1200"></textarea></label><button class="primary-button" type="submit">Criar atividade</button></form></details>`;

  return '';
}

function shellView() {
  const route = currentRoute();
  if(route==='functional'&&session.status==='signed-in')return '<main><dialog class="functional-dialog" id="functional-dialog" aria-labelledby="functional-title"><header class="functional-person" data-fk-header><h1 id="functional-title" tabindex="-1" autofocus>DADOS FUNCIONAIS</h1><h2 data-fk-owner hidden></h2><p class="functional-recognition" data-fk-recognition hidden></p><p class="functional-tenure" data-fk-tenure hidden aria-live="polite">Hoje você tem: <strong data-fk-duration></strong> de trabalho e dedicação à nossa equipe.</p></header><h2 class="functional-topics-title" id="fk-topics-title" tabindex="-1" hidden><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5H5v16h14V5h-3M9 3h6v4H9zM12 10v6M9 13h6M9 18h6"/></svg><span>TÓPICOS FUNCIONAIS</span></h2><div id="module-content" class="functional-dialog-content"><p role="status">Abrindo seu perfil funcional…</p></div><footer><button type="button" class="secondary-button" data-route="management-hub">Voltar à Governança</button></footer></dialog></main>';
  if(route==='year-end-schedule'&&session.status==='signed-in')return '<main class="year-end-entry" id="module-content"><p role="status">Preparando a escala…</p></main>';
  if(route==='people'&&session.status==='signed-in')return renderFiAdminDialog({
    title:'CENTRAL ADMINISTRATIVA E PESSOAS',people:true,displayName:session.profile?.displayName||session.user.displayName||'Usuário',
    body:(notice?`<p class="notice" role="status">${escapeHtml(notice)}</p>`:'')+'<div id="module-content" class="module-content"><p class="loading">Carregando informações…</p></div>'
  });
  const profile = session.profile;
  const modeSelector = route === 'home' && session.accountMode ? `<label class="account-mode">Modo de uso <select data-account-mode><option value="administrator"${session.accountMode === 'administrator' ? ' selected' : ''}>ADMINISTRADOR</option><option value="team"${session.accountMode === 'team' ? ' selected' : ''}>EFETIVOS</option></select></label>` : '';
  const extension = route.startsWith('modulo/') ? moduleHost.resolve(route, session) : null;
  const title = route === 'home' ? 'SAHMT' : extension?.title || labels[route]?.[0] || 'SAHMT';
  const checklistVisual = route === 'checklist' ? `<div class="checklist-visual-frame"><figure class="checklist-visual"><figcaption>Arsenal Anestésico</figcaption><img src="${import.meta.env.BASE_URL}assets/carrinho-anestesia-checklist-v2.jpg" alt="Arsenal anestésico com indicadores dos itens de verificação" loading="lazy" decoding="async"></figure></div>` : '';
  const eventReport = ['events', 'schedule'].includes(route) && canReadScheduleEvents() ? `<div class="event-report-launchers" aria-label="Abrir relatórios de eventos"><button type="button" data-event-report-launch="daily">RELATÓRIO DIÁRIO</button><button type="button" data-event-report-launch="monthly">RELATÓRIO MENSAL</button></div><dialog class="event-report event-report-dialog" id="event-report-dialog" aria-label="Relatórios de eventos"><header class="event-report-dialog__header"><h2 id="event-report-dialog-title" tabindex="-1" autofocus>RELATÓRIO ${eventReportMode === 'daily' ? 'DIÁRIO' : 'MENSAL'}</h2></header><p id="event-report-sync" class="label-report-sync" role="status" aria-live="polite">Atualizando</p><div id="event-day-control" class="report-period event-day-control" ${!eventReportOpen || eventReportMode !== 'daily' ? 'hidden' : ''}><label>Data do relatório<input type="date" id="event-report-day" value="${todayInputValue()}"></label></div><div id="event-month-control" class="report-period event-month-control" ${!eventReportOpen || eventReportMode !== 'monthly' ? 'hidden' : ''}><label>Mês<input type="month" id="event-report-month" value="${todayInputValue().slice(0, 7)}"></label></div><div id="event-report-results" class="module-content" aria-live="polite" ${eventReportOpen ? '' : 'hidden'}></div><footer class="monthly-report-footer event-report-footer" id="event-report-footer" ${!eventReportOpen || eventReportMode !== 'monthly' ? 'hidden' : ''}><button class="secondary-button" type="button" id="share-events-pdf" disabled>PDF / WhatsApp</button></footer><footer class="report-close-footer"><form method="dialog"><button class="secondary-button" type="submit">Voltar</button></form></footer></dialog>` : '';
  const eventSchedule = route === 'events' && (can('eventsRead') || can('eventsWrite')) ? `<section class="event-schedule panel" aria-label="Escala de Eventos"><header class="event-schedule-heading"><label class="date-picker">DATA<input type="date" id="event-schedule-date" value="${todayInputValue()}"></label></header><nav class="schedule-day-nav" aria-label="Navegar pela escala de Eventos"><button class="secondary-button" id="event-schedule-previous" type="button">Anterior</button><button class="primary-button" id="event-schedule-today" type="button">Hoje</button><button class="secondary-button" id="event-schedule-next" type="button">Próximo</button></nav><div id="event-schedule-content" class="schedule-content" aria-live="polite"><p class="loading">Carregando escala…</p></div></section>` : '';
  const scheduleEventPanels = route === 'schedule' ? eventPanelsMarkup(actionForm('events'), eventReport) : '';
  const checklistCalendar = '';
  const checklistQrCanWrite = route === 'checklist' && can('checklistWrite');
  const checklistQrAccessPending = route === 'checklist' && typeof fgChecklistEnabled !== 'undefined' && fgChecklistEnabled &&
    (!session.checklistProfileLoaded || Boolean(session.checklistProfileError));
  const checklistQrLauncher = checklistQrCanWrite || checklistQrAccessPending ? `<button class="checklist-qr-launcher" id="checklist-scan-qr" type="button" ${checklistQrCanWrite ? 'aria-label="Abrir leitor de QR Code"' : session.checklistProfileError ? 'data-retry-checklist-access aria-label="Verificar acesso ao leitor de QR Code"' : 'disabled aria-busy="true"'}><svg viewBox="0 0 64 64" role="img" aria-label="Imagem de QR Code"><path d="M5 5h20v20H5zM39 5h20v20H39zM5 39h20v20H5zM31 31h8v8h-8zM43 31h6v6h-6zM53 31h6v12h-6zM31 43h6v6h-6zM41 41h8v8h-8zM53 49h6v10h-6zM31 53h6v6h-6zM39 53h10v6H39z" fill="currentColor"/><path d="M10 10h10v10H10zM44 10h10v10H44zM10 44h10v10H10z" fill="var(--paper,#fffaf0)"/></svg><span>LER QR Code</span>${checklistQrCanWrite ? '' : `<small data-checklist-qr-access-status>${session.checklistProfileError ? 'Toque para verificar acesso novamente' : 'Verificando acesso…'}</small>`}</button>` : '';
  const checklistReportLaunchers = route === 'checklist' ? `<div class="event-report-launchers checklist-report-launchers" aria-label="Relatórios do Checklist"><button type="button" data-checklist-report-launch="daily" disabled>RELATÓRIO DIÁRIO</button><button type="button" data-checklist-report-launch="monthly" disabled>RELATÓRIO MENSAL</button>${session.checklistProfile && canConfigureChecklistDemand() ? '<button type="button" data-checklist-demand disabled>CHECKLIST POR DEMANDA</button>' : ''}</div>` : '';
  const checklistReportDialog = route === 'checklist' ? `<dialog class="checklist-report-dialog" id="checklist-report-dialog" aria-label="Relatórios do Checklist"><header class="checklist-report-dialog__header"><h2 id="checklist-report-title" tabindex="-1" autofocus>RELATÓRIO DIÁRIO - CHECKLIST</h2></header><div class="checklist-report-periods"><section class="checklist-report-calendar" id="checklist-day-control" ${checklistReportMode !== 'daily' ? 'hidden' : ''}><input id="checklist-report-day" type="date" value="${todayInputValue()}" max="${todayInputValue()}" aria-label="Data do relatório"><nav class="schedule-day-nav" aria-label="Navegar pelos dias do relatório"><button class="secondary-button" id="checklist-report-previous" type="button">Anterior</button><button class="primary-button" id="checklist-report-today" type="button">Hoje</button><button class="secondary-button" id="checklist-report-next" type="button">Próximo</button></nav></section><section class="checklist-report-month" id="checklist-month-control" ${checklistReportMode !== 'monthly' ? 'hidden' : ''}><label>MÊS DE REFERÊNCIA<input id="checklist-month" type="month" value="${todayInputValue().slice(0, 7)}" max="${todayInputValue().slice(0, 7)}"></label></section><p class="checklist-report-sync" id="checklist-report-sync" role="status" aria-live="polite"><span aria-hidden="true"></span> Aguardando relatório</p></div><div id="module-content" class="module-content checklist-report-content" aria-live="polite"><p class="loading">Abra o relatório para carregar as estações…</p></div><footer class="checklist-report-footer"><form method="dialog"><button class="secondary-button" type="submit">Voltar</button></form></footer></dialog>` : '';
  const pendingLabelShare = typeof pendingLabelImageShare === 'undefined' ? null : pendingLabelImageShare;
  const labelSharePanel = route === 'labels' && pendingLabelShare && pendingLabelShare.uid === session.user?.uid && (can('labelsWrite') || can('labelsManage')) ? `<section class="label-share-ready" aria-label="Imagem da etiqueta confirmada">
    <p>${pendingLabelShare.file ? 'Registro confirmado. Imagem pronta para compartilhar.' : `Registro confirmado, mas a imagem não foi preparada. ${escapeHtml(pendingLabelShare.error || '')}`}</p>
    ${pendingLabelShare.file ? '<small>No WhatsApp, envie para o grupo <strong>ETIQUETAS</strong>, por favor.</small><button class="primary-button" type="button" id="share-saved-label-image">ENVIAR PARA O GRUPO</button>' : ''}
    <button class="secondary-button" type="button" id="dismiss-saved-label-image">Fechar</button>
    <p class="label-share-status" id="label-share-status" role="status" aria-live="polite"></p></section>` : '';
  const labelReport = route === 'labels' && ['labelsRead','labelsWrite','labelsManage'].some(can) ? `<div class="event-report-launchers label-report-launchers" aria-label="Abrir relatórios de Etiquetas"><button type="button" data-label-report-launch="daily"><span>RELATÓRIO DIÁRIO</span></button><button type="button" data-label-report-launch="monthly"><span>RELATÓRIO MENSAL</span></button></div><dialog class="event-report event-report-dialog label-report label-report-dialog" id="label-report-dialog" aria-label="Relatórios de Etiquetas"><header class="event-report-dialog__header label-report-header"><img src="${import.meta.env.BASE_URL}assets/sahmt-logo.png" alt="SAHMT" width="48" height="48"><div class="label-report-heading"><h2 id="label-report-dialog-title">RELATÓRIO ${labelReportMode === 'daily' ? 'DIÁRIO - ETIQUETAS' : 'MENSAL - ETIQUETAS'}</h2><p>${escapeHtml(session.profile?.displayName || session.user?.displayName || 'Usuário')}</p><div id="label-report-sync" class="label-report-sync" role="status" aria-live="polite">Verificando sincronização</div></div></header><div id="label-day-control" class="report-period event-day-control label-day-control" ${!labelReportOpen || labelReportMode !== 'daily' ? 'hidden' : ''}><label>DATA DOS REGISTROS<input type="date" id="label-report-day" value="${todayInputValue()}"></label></div><div id="label-month-control" class="report-period event-month-control label-month-control" ${!labelReportOpen || labelReportMode !== 'monthly' ? 'hidden' : ''}><label>Mês<input type="month" id="label-report-month" value="${todayInputValue().slice(0, 7)}"></label></div><div id="label-report-results" class="module-content" aria-live="polite" ${labelReportOpen ? '' : 'hidden'}></div><footer class="monthly-report-footer label-report-footer" id="label-report-footer" ${!labelReportOpen || labelReportMode !== 'monthly' ? 'hidden' : ''}><button class="secondary-button" type="button" id="share-labels-pdf" disabled>PDF / WhatsApp</button></footer><footer class="report-close-footer"><form method="dialog"><button class="secondary-button" type="submit">Fechar</button></form></footer></dialog>` : '';
  const labelAccessPanel = route === 'labels' && !['labelsRead','labelsWrite','labelsManage'].some(can) ? `<section class="panel" role="status"><p>${!session.labelProfileLoaded ? 'Verificando seu acesso a Etiquetas…' : session.labelProfileError ? 'Não foi possível confirmar seu acesso a Etiquetas. Tente novamente.' : 'Seu acesso a Etiquetas precisa ser liberado pela administração de FH.'}</p>${session.labelProfileLoaded ? '<button type="button" class="secondary-button" data-retry-fh-label-access>Verificar acesso novamente</button>' : ''}</section>` : '';
  const view = route==='management'&&session.status==='signed-in' ? `<dialog id="management-groups-dialog" class="management-groups-dialog" aria-labelledby="management-groups-title"><header class="management-groups-header"><h1 id="management-groups-title" tabindex="-1" autofocus>GRUPOS DE GESTÃO</h1></header><div class="management-groups-scroll" aria-label="Áreas de Gestão"><div id="module-content" class="module-content"><p class="loading">Carregando informações…</p></div></div><footer class="management-groups-footer"><button type="button" class="primary-button" id="management-actions-open" aria-haspopup="dialog" aria-controls="management-actions">AÇÕES DE GESTÃO</button><button type="button" class="secondary-button management-home-button" data-route="management-hub">VOLTAR</button></footer></dialog>` : ['home','schedule'].includes(route) ? `<section class="content-grid">
      ${route === 'schedule' ? `<article class="schedule-card panel"><div class="schedule-date-block"><header class="panel-heading schedule-date-heading">
        <label class="date-picker">
          <span id="schedule-weekday" aria-live="polite"></span>
          <input type="date" id="schedule-date" aria-label="Data da escala" aria-describedby="schedule-weekday">
        </label>
      </header>
        <nav class="schedule-day-nav" aria-label="Navegar pela escala"><button class="secondary-button" id="schedule-previous" type="button" aria-label="Dia anterior">Anterior</button><button class="primary-button" id="schedule-today" type="button"><span>Hoje</span><small>${scheduleTodayWeekday()}</small></button><button class="secondary-button" id="schedule-next" type="button" aria-label="Próximo dia">Próximo</button></nav></div>
        <div id="schedule-content" class="schedule-content"><p class="loading">Carregando escala…</p></div>

      </article>` : ''}
      ${route === 'home' ? `<section class="modules-section">
        ${typeof communicationFeatureEnabled!=='undefined'&&communicationFeatureEnabled&&session.status==='signed-in'&&profile.active===true&&profile.access===true ? '<div class="comm-home-notices" data-comm-home-notices aria-live="polite"></div>' : ''}
        ${typeof moduleHost!=='undefined'&&moduleHost.quizEnabled&&deployment.target==='FA'?'<div data-quiz-banner style="display:contents"></div>':''}
        <div class="module-grid">${moduleCards()}${typeof moduleHost !== 'undefined' ? moduleHost.cards(session, escapeHtml, typeof folderSwitches==='undefined'?null:folderSwitches) : ''}</div>
      </section>` : ''}
    </section>` : `<section class="module-view panel${route === 'events' ? ' module-view--events' : route === 'labels' ? ' module-view--labels' : route === 'checklist' ? ' module-view--checklist' : route === 'management' ? ' module-view--management' : route === 'training' ? ' module-view--training' : route === 'occurrences' ? ' module-view--occurrences' : ''}">${route === 'events' || route === 'labels' || route === 'checklist' || route === 'management' || route === 'training' || route === 'occurrences' || route === 'modulo/quiz-de-conhecimentos' ? '' : `<p class="eyebrow">SAHMT</p><h2>${escapeHtml(title)}</h2><p>${escapeHtml(extension?.description || labels[route]?.[1] || 'Área administrativa do SAHMT.')}</p>`}${route === 'checklist' ? checklistCalendar : ''}${route === 'checklist' ? '' : checklistVisual}${route === 'management' ? '<div class="management-menu-scroll" aria-label="Áreas de Gestão">' : ''}${eventSchedule}${route === 'checklist' || route === 'labels' || route === 'management' || route === 'training' ? '' : actionForm(route)}${route === 'checklist' ? '' : eventReport}${route === 'checklist' || route === 'labels' ? '' : labelReport}${route === 'checklist' ? `${checklistVisual}${checklistQrLauncher}${checklistReportLaunchers}${checklistReportDialog}` : route === 'labels' ? `${labelAccessPanel}${actionForm(route)}${labelSharePanel}${labelReport}` : '<div id="module-content" class="module-content"><p class="loading">Carregando informações…</p></div>'}${route === 'management' ? '</div>' : ''}${route === 'occurrences' ? '' : `<button class="secondary-button${route === 'events' ? ' events-home-button' : route === 'labels' ? ' labels-home-button' : route === 'checklist' ? ' checklist-home-button' : route === 'management' ? ' management-home-button' : route === 'training' ? ' training-home-button' : ''}" data-route="${route === 'management' || route === 'training' ? 'management-hub' : 'home'}">${route === 'management' || route === 'training' ? 'VOLTAR' : route === 'events' || route === 'checklist' || route === 'labels' ? 'HOME' : 'Voltar para Home'}</button>`}</section>`;
  const identityCard = `<div class="identity-card">${route === 'home' ? '' : `<button class="brand" data-route="home" aria-label="Voltar ao início"><img src="${import.meta.env.BASE_URL}assets/sahmt-logo.png" alt=""><span>SAHMT</span></button>`}<div class="identity-card__user-row"><div class="identity-card__user">${escapeHtml(profile.displayName || session.user.displayName || 'Usuário')}</div><div class="sync-pill" id="outbox-status" role="status"></div></div>${modeSelector}${route === 'schedule' ? '<h2 class="events-header-operational">ESCALA DIÁRIA</h2>' : route === 'events' ? '<h2 class="events-header-operational"><span>EVENTOS</span><small>Operacional</small></h2>' : route === 'labels' ? '<h2 class="events-header-operational">ETIQUETAS</h2>' : route === 'checklist' ? '<h2 class="events-header-operational checklist-title">CHECKLIST</h2>' : route === 'training' ? '<h2 class="events-header-operational training-title">DESEMPENHO</h2>' : route === 'management' ? '<h2 class="events-header-operational">GESTÃO</h2>' : route === 'occurrences' ? '<h2 class="events-header-operational occurrences-title">REGISTROS E ANÁLISES DE OCORRÊNCIAS</h2>' : ''}</div>`;
  return `<div class="app-shell${route === 'home' ? ' app-shell--home' : route === 'schedule' ? ' app-shell--schedule' : ''}${route === 'events' ? ' app-shell--events' : route === 'labels' ? ' app-shell--labels' : route === 'checklist' ? ' app-shell--checklist' : route === 'management' ? ' app-shell--management' : route === 'training' ? ' app-shell--training' : route === 'occurrences' ? ' app-shell--occurrences' : ''}">
    ${route === 'home' ? `<div class="home-top-stack">
      <header class="home-heading" aria-label="SAHMT">
        <div class="home-logo-stage">
          <img src="${import.meta.env.BASE_URL}assets/sahmt-logo.png" alt="SAHMT" width="72" height="72">
          <span class="home-motto">Gestão na palma da mão</span>
          <span class="app-version" data-app-version aria-label="Versão do app ${APP_VERSION}">${APP_VERSION}</span>
        </div>
        <div class="topbar home-identity-topbar">${identityCard}</div>
      </header>
    </div>` : `<header class="topbar">${identityCard}</header>`}
   <main class="main-content">${route === 'home' || route === 'schedule' || route === 'events' || route === 'labels' || route === 'checklist' || route === 'management' || route === 'training' || route === 'occurrences' || route === 'modulo/quiz-de-conhecimentos' ? '' : `<div class="page-title${route === 'labels' ? ' page-title--labels' : route === 'checklist' ? ' page-title--checklist' : ''}">${route === 'labels' || route === 'checklist' ? '' : '<p class="eyebrow">GESTÃO RESPONSÁVEL</p>'}<h1>${route === 'checklist' ? 'CHECKLIST' : escapeHtml(title)}</h1></div>`}${notice ? `<p class="notice" role="status">${escapeHtml(notice)}</p>` : ''}${session.status === 'auth-limited' ? `<p class="notice" role="status">${session.validatingProfile ? 'Login Firebase confirmado. Verificando seu perfil e suas permissões.' : 'Login Firebase confirmado. O perfil não pôde ser validado; o app permanece em modo restrito, sem dados nem ações do servidor.'}</p>` : session.offline && route !== 'home' && route !== 'events' ? `<div class="notice profile-connection-notice" data-local-profile-notice role="status"><span>${session.validatingProfile ? 'Confirmando a conexão com o servidor… Sua sessão Firebase está ativa.' : 'Sua sessão Firebase está ativa. Usando o perfil local enquanto a conexão com o servidor é restabelecida.'}</span><button type="button" class="secondary-button" data-profile-reconnect ${session.validatingProfile ? 'disabled' : ''}>${session.validatingProfile ? 'Verificando…' : 'Reconectar'}</button><small data-profile-retry-message></small></div>` : ''}${session.status === 'auth-limited' && !session.validatingProfile && session.profileFailureCode ? `<p class="notice" data-profile-diagnostic role="status">Diagnóstico: <strong>${escapeHtml(session.profileFailureCode)}</strong>. ${session.profileFailureCode === 'LOCAL_PROFILE_UNAVAILABLE' ? 'Este aparelho não tem uma cópia local válida do perfil. Será necessária uma validação online quando o Firestore estiver disponível.' : session.profileFailureCode === 'LOCAL_STORAGE_UNAVAILABLE' ? 'O armazenamento local do navegador está indisponível.' : 'A validação online do perfil não foi concluída.'}</p>` : ''}${view}</main>
    <dialog class="checklist-qr-dialog" id="checklist-qr-dialog" aria-label="Leitor QR do Checklist"><div class="checklist-qr-container"><div class="checklist-qr-stage"><video id="checklist-qr-video" playsinline muted hidden></video><div class="checklist-qr-focus" id="checklist-qr-focus" hidden aria-hidden="true"></div></div><div class="checklist-qr-tools"><div class="checklist-qr-zoom" role="group" aria-label="Ampliação do QR"><button type="button" data-checklist-qr-zoom="1" aria-pressed="false">1×</button><button type="button" data-checklist-qr-zoom="2" aria-pressed="true">2×</button></div><button id="checklist-qr-camera-switch" type="button" hidden disabled>Trocar câmera</button></div><p id="checklist-qr-status" role="status" aria-live="polite" hidden></p><button class="secondary-button" id="checklist-qr-close" type="button" autofocus>Voltar</button></div></dialog><dialog class="checklist-station-dialog" id="checklist-station-dialog" aria-labelledby="checklist-station-title"><div id="checklist-station-actions" class="checklist-station-banner-actions"><section class="checklist-station-block checklist-station-block--status" aria-labelledby="checklist-station-title"><header><h3 id="checklist-station-title" tabindex="-1">Checklist da estação</h3></header><section id="checklist-station-result" class="checklist-station-result"></section><div id="checklist-station-responses"></div><div id="checklist-station-checker"></div></section><div id="checklist-station-controls"></div></div><p id="checklist-station-status" role="status" aria-live="polite"></p><form method="dialog" class="checklist-station-footer"><button class="secondary-button" id="checklist-station-close" type="submit">Voltar</button></form></dialog>
    <dialog class="schedule-contact-dialog" id="schedule-contact-dialog" aria-labelledby="schedule-contact-heading"><div id="schedule-contact-details" data-schedule-panel><h3 id="schedule-contact-heading">Contato</h3></div>${scheduleEventPanels}<form method="dialog" data-schedule-close><button class="secondary-button" type="submit">Fechar</button></form></dialog>
    ${route === 'schedule' ? '' : `<dialog class="schedule-contact-dialog" id="event-schedule-choice-dialog" aria-labelledby="event-schedule-choice-title"><h3 id="event-schedule-choice-title">Escolha o anestesiologista</h3><p class="record-meta">Esta posição da escala reúne mais de uma sigla.</p><div id="event-schedule-choice-options" class="event-schedule-choice-options"></div><form method="dialog"><button class="secondary-button" type="submit" value="cancel">Cancelar</button></form></dialog>`}
    <footer class="app-footer">${route === 'home' ? `<section class="home-welcome" aria-labelledby="home-welcome-title"><div class="home-welcome__copy" aria-live="polite" aria-atomic="true"><span class="home-welcome__eyebrow">Indicador do dia</span><h1 id="home-welcome-title"></h1><p data-home-welcome-message></p></div><span class="home-welcome__glint" aria-hidden="true"></span></section>` : ''}${route === 'schedule' ? '<button type="button" class="secondary-button schedule-home-button" data-route="home">HOME</button>' : ''}${route === 'occurrences' ? '<button type="button" class="secondary-button occurrences-home-button" data-route="home">VOLTAR</button>' : ''}<span>By Francisco Tadeu da Mota Albuquerque</span></footer>
  </div>`;
}

async function loadHome() {
  const dateInput=document.querySelector('#schedule-date'),content=document.querySelector('#schedule-content');
  if(!dateInput||!content)return;
  if(typeof folderSwitches!=='undefined'&&!folderSwitches.automatic('operacao/escala')){
    content.closest('article')?.setAttribute('hidden','');
    return;
  }
  const uid=session.user?.uid;let disposed=false,suspended=false;
  dateInput.value=localDateKey();
  const draw=()=>{
    if(disposed||suspended||!content.isConnected||session.status!=='signed-in'||session.user?.uid!==uid)return;
    const cached=homeScheduleCache.read(uid,dateInput.value);
    if(!cached){content.innerHTML='<p class="empty-state">Sem cópia local para esta data. Abra a Escala para consultar.</p>';return;}
    const view=buildScheduleView(cached.schedule,dateInput.value,cached.vacations,[]);
    const saved=formatDisplayDateTime(cached.savedAt);
    content.innerHTML='<p class="record-meta" data-home-cache-status>Cópia deste aparelho · '+escapeHtml(saved)+'</p>'+(view.positions.length?renderSchedulePositionGrid(view,{mode:'home',schedule:cached.schedule,eventsWritable:false}):'<p class="empty-state">A última escala salva não contém posições.</p>');
    fitSchedulePositionGrid(content);
  };
  document.querySelector('#schedule-previous')?.addEventListener('click',()=>{dateInput.value=shiftDateKey(dateInput.value,-1);draw();});
  document.querySelector('#schedule-next')?.addEventListener('click',()=>{dateInput.value=shiftDateKey(dateInput.value,1);draw();});
  document.querySelector('#schedule-today')?.addEventListener('click',()=>{dateInput.value=localDateKey();draw();});
  dateInput.addEventListener('change',draw);
  const cleanup=()=>{disposed=true;};
  cleanup.suspend=()=>{suspended=true;};
  cleanup.resumeLocal=cleanup.resume=()=>{if(disposed)return;suspended=false;draw();};
  cleanupCurrentModule=cleanup;
  draw();
}

async function loadSchedule() {
  const dateInput = document.querySelector('#schedule-date');
  const content = document.querySelector('#schedule-content');
  if (!dateInput || !content) return;
  const linkedDay = location.hash.split('/')[2];
  dateInput.value = isValidDateKey(linkedDay) ? linkedDay : localDateKey();
  const selectedWeekday = document.querySelector('#schedule-weekday');
  const syncWeekday = () => {
    const label = scheduleDateWeekday(dateInput.value);
    if (selectedWeekday && selectedWeekday.textContent !== label) selectedWeekday.textContent = label;
  };
  dateInput.addEventListener('input', syncWeekday);
  selectedWeekday?.addEventListener('click', event => {
    if (!dateInput.showPicker) return;
    try {
      dateInput.showPicker();
      event.preventDefault();
    } catch { /* O rótulo mantém o foco nativo quando o navegador bloqueia o seletor. */ }
  });
  let requestSequence = 0;
  let suspended = false, disposed = false, needsServerResume = false;
  const homeUid = session.user.uid;
  const scheduleCurrent = () => !disposed && !suspended && content.isConnected && session.status === 'signed-in' && session.user?.uid === homeUid && currentRoute() === 'schedule';
  let contacts = [];
  const reminders=typeof reminderController==='function'?reminderController({
    uid:homeUid,email:session.user.email||session.profile?.email,current:scheduleCurrent
  }):null;
  let contactsCacheAt = 0;
  let contactsRequest = null;
  let contactsReady=false;
  const vacationsCache = new Map();
  const renderSchedule = (schedule, selectedDate, selectedVacations, selectedContacts) => {
    if (!scheduleCurrent()) return;
    if (globalThis.sahmtProjectSharedSchedule) schedule=globalThis.sahmtProjectSharedSchedule(schedule,{uid:session.user?.uid,day:selectedDate});
    if (!schedule) {
      content.innerHTML = '<p class="empty-state">Nenhuma escala publicada para esta data.</p>' + (canManageScheduleEvents() ? `<div class="siglas-grid schedule-siglas-grid">${renderEventSupportTile(true)}</div>` : '');
      bindEventSupportButton(content, selectedDate);
      return;
    }
    const scheduleView = buildScheduleView(schedule, selectedDate, selectedVacations, selectedContacts);
    const grid = scheduleView.positions.length ? renderSchedulePositionGrid(scheduleView, {mode: 'home', schedule, eventsWritable: canManageScheduleEvents()}) : '';
    content.innerHTML = grid || '<p class="empty-state">A escala está publicada sem itens.</p>';
    fitSchedulePositionGrid(content);
    bindEventSupportButton(content, selectedDate);
    if(grid&&!needsServerResume&&navigator.onLine!==false&&(selectedContacts.length||contactsReady))
      reminders?.update(content,selectedDate,scheduleView.positions,selectedContacts);
    content.querySelectorAll('[data-schedule-position-index]').forEach((button) => button.addEventListener('click', () => {
      const position = scheduleView.positions[Number(button.dataset.schedulePositionIndex)];
      if (position) showScheduleContacts(position.contacts || [], {
        sigla: position.sigla,
        position,
        date: selectedDate,
        groupSiglas: position.siglas,reminders,
        highlightedSiglas: Array.isArray(schedule.highlights?.siglas) ? schedule.highlights.siglas : [],
        canRelease: scheduleReleaseIdentity(session.profile, session.user, session.accountMode),
        onRelease: () => void render()
      });
    }));
  };
  const render = async ({localOnly = false} = {}) => {
    if (!scheduleCurrent()) return;
    if(currentRoute()!=='schedule')return;
    const weekday = document.querySelector('#schedule-today small');
    if (weekday) weekday.textContent = scheduleTodayWeekday();
    const requestId = ++requestSequence;
    const selectedDate = dateInput.value;
    syncWeekday();
    if (!selectedDate) {
      content.innerHTML = '<p class="empty-state">Escolha uma data para consultar a escala.</p>';
      return;
    }
    content.innerHTML = '<p class="loading">Carregando escala…</p>';
    let schedule = null;
    let selectedContacts = contacts;
    let selectedVacations = [];
    let schedulePending = true;
    let scheduleError = false;
    let scheduleFailure=null;
    let contactsError = false;
    let vacationsError = false, vacationsReady = false, snapshotSaved = false;
    const draw = () => {
      if (requestId !== requestSequence || !scheduleCurrent()) return;
      const messages = [];
      if (schedulePending && schedule) messages.push('<p class="sync-state">Atualizando a escala…</p>');
      if (scheduleError && schedule) messages.push('<p class="sync-state">Não foi possível atualizar; exibindo a última escala salva.</p>');
      if (contactsError) messages.push('<p class="sync-state">Contatos indisponíveis; a escala continua acessível.</p>');
      else if (selectedContacts.stale || selectedContacts.some((contact) => contact.stale)) messages.push('<p class="sync-state">Contatos carregados do cache deste aparelho.</p>');
      if (vacationsError) messages.push('<p class="sync-state">Férias indisponíveis para esta data.</p>');
      else if (selectedVacations.stale || selectedVacations.some((vacation) => vacation.stale)) messages.push('<p class="sync-state">Férias carregadas do cache deste aparelho.</p>');
      if (!schedule && schedulePending) {
        content.innerHTML = `${messages.join('')}<p class="loading">Carregando escala…</p>`;
        return;
      }
      if (!schedule && scheduleError) {
        content.innerHTML = `${messages.join('')}<p class="empty-state">${escapeHtml(scheduleFailure?.message||'Não foi possível carregar a escala agora.')}</p>${scheduleFailure?'<small role="status" data-schedule-diagnostic>'+escapeHtml(scheduleFailure.reference)+'</small>':''}<button type="button" class="secondary-button" data-schedule-retry>Tentar novamente</button>`;
        content.querySelector?.('[data-schedule-retry]')?.addEventListener('click',()=>void render());
        return;
      }
      if(!snapshotSaved&&!schedulePending&&!scheduleError&&!vacationsError&&vacationsReady&&session.user?.uid===homeUid&&currentRoute()==='schedule'){
        homeScheduleCache.write(homeUid,selectedDate,{schedule,vacations:selectedVacations});snapshotSaved=true;
      }
      renderSchedule(schedule, selectedDate, selectedVacations, selectedContacts);
    };
    try {
      try {
        const cachedSchedule = await readCachedSchedule(homeUid, selectedDate, {localOnly});
        if (cachedSchedule && requestId === requestSequence && scheduleCurrent()) {
          schedule = cachedSchedule;
          draw();
        }
      } catch {}
      if (requestId !== requestSequence || !scheduleCurrent()) return;
      if (localOnly) {schedulePending = false; scheduleError = !schedule; draw(); return;}
      const {readSchedule, listActiveContacts, listVacationsForDate} = await import('./data-lite.js');
      if (requestId !== requestSequence || !scheduleCurrent()) return;
      const readContacts = () => {
        if(typeof folderSwitches!=='undefined'&&!folderSwitches.automatic('operacao/pessoas'))return Promise.resolve([]);
        if (contactsCacheAt && Date.now() - contactsCacheAt < 30_000) return Promise.resolve(contacts);
        if (!contactsRequest) contactsRequest = listActiveContacts({uid: homeUid, pageSize: 200, independent:true,onRefresh: items => {
          if (requestId !== requestSequence || !scheduleCurrent()) return;
          contacts = items; selectedContacts = items; contactsCacheAt = Date.now(); draw();
        }})
          .then((items) => { contacts = items; contactsCacheAt = Date.now(); return items; })
          .finally(() => { contactsRequest = null; });
        return contactsRequest;
      };
      const readVacations = () => {
        if(typeof folderSwitches!=='undefined'&&!folderSwitches.automatic('operacao/escala/ferias'))return Promise.resolve([]);
        const cached = vacationsCache.get(selectedDate);
        if (cached && Date.now() - cached.at < 30_000) return Promise.resolve(cached.items);
        return listVacationsForDate(selectedDate, {uid: homeUid, independent:true, onRefresh: items => {
          if (requestId !== requestSequence || !scheduleCurrent()) return;
          selectedVacations = items; vacationsCache.set(selectedDate, {items, at: Date.now()}); draw();
        }}).then((items) => {
          vacationsCache.set(selectedDate, {items, at: Date.now()});
          if (vacationsCache.size > 40) vacationsCache.delete(vacationsCache.keys().next().value);
          return items;
        });
      };
      void readSchedule(selectedDate, homeUid, {independent:true,onRefresh: value => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        schedule = value; schedulePending = false; draw();
      }}).then((value) => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        schedule = value;
        schedulePending = false;
        draw();
      }).catch(error => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        schedulePending = false;
        scheduleFailure=scheduleReadFailure(error);
        scheduleError = true;homeScheduleCache.clear(homeUid);
        draw();
      });
      void readContacts().then((items) => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        contacts = items;
        selectedContacts = items;contactsReady=true;
        draw();
      }).catch(() => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        contactsError = true;contactsReady=true;
        draw();
      });
      void readVacations().then((items) => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        selectedVacations = items;vacationsReady=true;
        draw();
      }).catch(() => {
        if (requestId !== requestSequence || !scheduleCurrent()) return;
        vacationsError = true;homeScheduleCache.clear(homeUid);
        draw();
      });
    } catch (error) {
      if (requestId !== requestSequence || !scheduleCurrent()) return;
      schedulePending = false;
      scheduleFailure=scheduleReadFailure(error);
      scheduleError = true;
      draw();
    }
  };
  document.querySelector('#schedule-previous')?.addEventListener('click', () => {
    dateInput.value = shiftDateKey(dateInput.value || localDateKey(), -1);
    void render();
  });
  document.querySelector('#schedule-today')?.addEventListener('click', () => {
    dateInput.value = localDateKey();
    void render();
  });
  document.querySelector('#schedule-next')?.addEventListener('click', () => {
    dateInput.value = shiftDateKey(dateInput.value || localDateKey(), 1);
    void render();
  });
  dateInput.addEventListener('change', render);
  dateInput.addEventListener('sahmt-shared-refresh',()=>{if(!scheduleCurrent())return;const uid=homeUid,day=dateInput.value;void readCachedSchedule(uid,day).then(value=>{if(value&&scheduleCurrent()&&dateInput.isConnected&&dateInput.value===day)renderSchedule(value,day,vacationsCache.get(day)?.items||[],contacts);});});
  const cleanup = () => {reminders?.reset();disposed = true; requestSequence++; scheduleMemberChoice?.(null); scheduleMemberChoice = null;};
  cleanup.suspend = () => {reminders?.reset();suspended = true; needsServerResume = true; requestSequence++; contactsRequest = null;};
  cleanup.resumeLocal = () => {
    if (disposed || !suspended || !content.isConnected || session.user?.uid !== homeUid) return;
    suspended = false; void render({localOnly:true});
  };
  cleanup.resume = () => {
    if (disposed || (!suspended && !needsServerResume) || !content.isConnected || session.user?.uid !== homeUid) return;
    suspended = false; needsServerResume = false; void render();
  };
  cleanupCurrentModule = cleanup;
  await render();
}

let scheduleEventContext = {};
let scheduleMemberChoice = null;

function eventPanelsMarkup(form, report) {
  const panel = markup => markup.replace(/^.*?(?=<dialog)/s, '').replace('<dialog ', '<section hidden data-schedule-panel ').replace(/<\/dialog>$/, '</section>');
  return panel(form) + panel(report) + '<section hidden data-schedule-panel id="schedule-event-choice"><h3 tabindex="-1">Escolha o anestesiologista</h3><div id="schedule-event-choice-options" class="event-schedule-choice-options"></div><button type="button" class="secondary-button" data-schedule-choice-cancel>Voltar</button></section>';
}

function showSchedulePanel(id) {
  const dialog = document.querySelector('#schedule-contact-dialog');
  const panel = document.getElementById(id);
  if (!dialog || !panel) return;
  dialog.querySelectorAll('[data-schedule-panel]').forEach(item => { item.hidden = item !== panel; });
  dialog.dataset.panel = id;
  dialog.querySelector('[data-schedule-close]').hidden = id !== 'schedule-contact-details';
  const heading = panel.querySelector('h2, h3');
  if (heading) {
    if (!heading.id) heading.id = id + '-heading';
    heading.tabIndex = -1;
    dialog.setAttribute('aria-labelledby', heading.id);
  }
  if (!dialog.open) dialog.showModal();
  heading?.focus({preventScroll: true});
  if(id==='event-launch-dialog'&&typeof loadEventEntryCatalog==='function')void loadEventEntryCatalog().catch(()=>{});
}

function finishScheduleEventSave(message) {
  resetEventEditor();
  const status = document.querySelector('[data-release-status]');
  if (status) status.textContent = message;
  scheduleEventContext.onRelease?.();
  if (eventReportOpen) void loadEventReport({force: true});
}

async function openScheduleEventReport(mode) {
  if (!canReadScheduleEvents() || !['daily', 'monthly'].includes(mode)) return;
  eventReportMode = mode;
  eventReportOpen = true;
  const day = scheduleEventContext.date || document.querySelector('#schedule-date')?.value || todayInputValue();
  document.querySelector('#event-report-day').value = day;
  document.querySelector('#event-report-month').value = day.slice(0, 7);
  document.querySelector('#event-report-dialog-title').textContent = mode === 'daily' ? 'RELATÓRIO DIÁRIO' : 'RELATÓRIO MENSAL';
  document.querySelector('#event-day-control').hidden = mode !== 'daily';
  document.querySelector('#event-month-control').hidden = mode !== 'monthly';
  document.querySelector('#event-report-footer').hidden = mode !== 'monthly';
  document.querySelector('#event-report-results').hidden = false;
  showSchedulePanel('event-report-dialog');
  await loadEventReport();
}

function bindScheduleEventPanels() {
  const dialog = document.querySelector('#schedule-contact-dialog');
  if (!dialog) return;
  eventReportOpen = false;
  scheduleEventContext = {};
  const finishChoice = value => { const resolve = scheduleMemberChoice; scheduleMemberChoice = null; resolve?.(value); };
  const back = () => {
    if (dialog.dataset.panel === 'event-launch-dialog') { resetEventEditor(); return; }
    finishChoice(null);
    eventReportOpen = false;
    closeReportLive('events');
    showSchedulePanel('schedule-contact-details');
  };
  dialog.addEventListener('cancel', event => {
    if (dialog.dataset.panel !== 'schedule-contact-details') { event.preventDefault(); back(); }
  });
  dialog.addEventListener('close', () => { finishChoice(null); eventReportOpen = false; closeReportLive('events'); });
  dialog.querySelectorAll('[data-schedule-panel] form[method="dialog"]').forEach(form => form.addEventListener('submit', event => { event.preventDefault(); if (form.closest('#event-launch-dialog')) resetEventEditor(); else back(); }));
  dialog.querySelector('[data-schedule-choice-cancel]')?.addEventListener('click', back);
  document.querySelector('#event-report-day')?.addEventListener('change', loadEventReport);
  document.querySelector('#event-report-month')?.addEventListener('change', loadEventReport);
  document.querySelector('#share-events-pdf')?.addEventListener('click', () => shareReportPdf('events'));
  document.querySelector('#event-edit-cancel')?.addEventListener('click', resetEventEditor);
}

function chooseScheduleEventMember(sigla, choices) {
  const options = document.querySelector('#schedule-event-choice-options');
  if (!options) return Promise.resolve(null);
  scheduleMemberChoice?.(null);
  options.replaceChildren();
  document.querySelector('#schedule-event-choice h3').textContent = `Escolha o anestesiologista · ${sigla}`;
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'secondary-button';
    button.textContent = `${choice.name || choice.sigla} · ${choice.sigla}`;
    button.addEventListener('click', () => { const resolve = scheduleMemberChoice; scheduleMemberChoice = null; resolve?.(choice); });
    options.append(button);
  }
  return new Promise(resolve => { scheduleMemberChoice = resolve; showSchedulePanel('schedule-event-choice'); });
}

function showScheduleContacts(contacts, context = {}) {
  const dialog = document.querySelector('#schedule-contact-dialog');
  const content = document.querySelector('#schedule-contact-details');
  if (!dialog || !content) return;
  const siglaLabel = context.sigla || '';
  const releaseToday = context.date === localDateKey();
  const releaseAlerts = typeof communicationFeatureEnabled !== 'undefined' && communicationFeatureEnabled && releaseToday && context.canRelease;
  const requestReleaseNotice = async (sigla, actorUid) => {
    const isCurrent = () => session.user?.uid === actorUid && scheduleReleaseIdentity(session.profile, session.user, session.accountMode);
    let client;
    try {
      const {createCommunicationClient} = await import('./communication-client.js');
      if (!isCurrent()) return '';
      client = createCommunicationClient({isCurrent});
      const input = {day: context.date, sigla};
      let result = await client.request('SCHEDULE_RELEASE_NOTICE', input);
      if (result.pushPending && !result.pushQueued && isCurrent()) result = await client.request('SCHEDULE_RELEASE_NOTICE', input);
      return releaseNoticeFeedback(result, sigla);
    } catch (error) {
      return releaseNoticeError(error);
    } finally {
      client?.dispose();
    }
  };
  if (releaseAlerts) {
    const uid = session.user?.uid;
    void import('./communication-client.js').then(({prepareCommunicationSession}) =>
      prepareCommunicationSession({isCurrent: () => content.isConnected && session.user?.uid === uid})).catch(() => {});
  }
  const records = contacts.filter((contact, index, all) => all.findIndex((item) => item.sigla === contact.sigla) === index);
  const cards = records.map((contact) => {
    const links = contactActionLinks(contact);
    const actions = `${links.whatsApp ? `<a class="contact-action" href="${escapeHtml(links.whatsApp)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}${links.phone ? `<a class="contact-action" href="tel:${links.phone}">Ligar</a>` : ''}${links.email ? `<a class="contact-action" href="mailto:${encodeURIComponent(links.email)}">Enviar e-mail</a>` : ''}`;
    const released = (context.highlightedSiglas || []).includes(String(contact.sigla || '').toUpperCase());
    const release = context.canRelease ? `<button class="contact-action schedule-release${released ? ' is-released' : ''}" type="button" data-release-sigla="${escapeHtml(contact.sigla)}"${releaseToday ? '' : ' disabled title="Disponível apenas na escala de hoje"'} aria-pressed="${released}" aria-label="${released ? 'Cancelar liberação de' : 'Liberar'} ${escapeHtml(contact.name)}">${released ? 'CANCELAR LIBERAÇÃO' : 'LIBERAR'}</button>` : '';
    const check = releaseAlerts ? `<button class="contact-action" type="button" data-release-notice-sigla="${escapeHtml(contact.sigla)}"${released ? '' : ' hidden'}>Conferir aviso de liberação</button>` : '';
    return `<article class="schedule-contact-record">${records.length > 1 ? `<h4>${escapeHtml(contact.name)}</h4>` : ''}<div class="contact-detail-actions">${actions}${release}${check}</div></article>`;
  }).join('');
  content.innerHTML = `<h3 id="schedule-contact-heading">${records.length > 1 ? 'Contatos vinculados' : escapeHtml(records[0]?.name || 'Contato')}</h3><p class="schedule-release-status" data-release-status role="status" aria-live="polite"></p>${cards || '<p class="empty-state">Nenhum contato encontrado para esta sigla.</p>'}`;
  content.querySelectorAll('[data-release-notice-sigla]').forEach(button => button.addEventListener('click', async () => {
    const status = content.querySelector('[data-release-status]');
    if (!scheduleReleaseIdentity(session.profile, session.user, session.accountMode) || context.date !== localDateKey()) return;
    const uid = session.user.uid;
    button.disabled = true;
    if (status) status.textContent = 'Conferindo aviso de liberação…';
    try {
      const result = await requestReleaseNotice(button.dataset.releaseNoticeSigla, uid);
      if (status?.isConnected && session.user?.uid === uid) status.textContent = result;
    } finally {button.disabled = false;}
  }));
  content.querySelectorAll('[data-release-sigla]').forEach((button) => button.addEventListener('click', async () => {
    const status = content.querySelector('[data-release-status]');
    if (!scheduleReleaseIdentity(session.profile, session.user, session.accountMode)) return;
    if (context.date !== localDateKey()) {
      button.disabled = true;
      if (status) status.textContent = 'A liberação está disponível apenas na escala de hoje.';
      return;
    }
    const actorUid = session.user.uid;
    const marked = button.getAttribute('aria-pressed') !== 'true';
    button.disabled = true;
    if (status) status.textContent = 'Salvando…';
    try {
      const {setScheduleSiglaRelease} = await import('./data.js');
      if (session.user?.uid !== actorUid || !scheduleReleaseIdentity(session.profile, session.user, session.accountMode)) return;
      const updated = await setScheduleSiglaRelease(context.date, button.dataset.releaseSigla, marked, {
        groupSiglas: context.groupSiglas,
        tokenSigla: context.sigla,
        uid: actorUid,
        currentSiglas: context.highlightedSiglas
      });
      if (session.user?.uid !== actorUid) return;
      context.highlightedSiglas = updated.highlights?.siglas || [];
      let releaseNoticeStatus = 'Liberação salva. A Central de Comunicação está desativada.';
      if (marked && !updated.pendingFirestore && releaseAlerts) {
        if (status) status.textContent = 'Liberação registrada. Encaminhando o aviso…';
        releaseNoticeStatus = await requestReleaseNotice(button.dataset.releaseSigla, actorUid);
      }
      if (session.user?.uid !== actorUid || !content.isConnected) return;
      content.querySelectorAll('[data-release-sigla]').forEach((item) => {
        const itemMarked = context.highlightedSiglas.includes(String(item.dataset.releaseSigla || '').toUpperCase());
        item.setAttribute('aria-pressed', String(itemMarked));
        item.textContent = itemMarked ? 'CANCELAR LIBERAÇÃO' : 'LIBERAR';
        item.setAttribute('aria-label', (itemMarked ? 'Cancelar liberação da sigla ' : 'Liberar sigla ') + item.dataset.releaseSigla);
        item.classList.toggle('is-released', itemMarked);
        item.disabled = false;
      });
      content.querySelectorAll('[data-release-notice-sigla]').forEach(item => {
        item.hidden = !context.highlightedSiglas.includes(String(item.dataset.releaseNoticeSigla || '').toUpperCase());
      });
      if (status) status.textContent = updated.pendingFirestore
        ? 'Liberação salva neste aparelho; aguardando confirmação do Firestore.'
        : marked ? releaseNoticeStatus : 'Liberação removida para esta data.';
      context.onRelease?.();
    } catch {
      if (status && session.user?.uid === actorUid) status.textContent = 'Não foi possível salvar a liberação. Confira a conexão e sua permissão para editar a escala.';
    } finally {
      button.disabled = context.date !== localDateKey();
    }
  }));
  if (currentRoute() === 'schedule') {
    scheduleEventContext = context;
    const actions = document.createElement('div');
    actions.className = 'schedule-event-actions';
    actions.innerHTML = (canManageScheduleEvents() && context.position ? '<button class="primary-button" type="button" data-schedule-event-launch>Lançar evento de escala</button>' : '') + (canReadScheduleEvents() ? '<button class="secondary-button" type="button" data-event-report-launch="daily">Relatório diário</button><button class="secondary-button" type="button" data-event-report-launch="monthly">Relatório mensal</button>' : '');
    content.append(actions);
    if(context.position)context.reminders?.attach(actions,context);
    actions.querySelector('[data-schedule-event-launch]')?.addEventListener('click', () => void launchEventFromSchedule(context.date, context.position));
    actions.querySelectorAll('[data-event-report-launch]').forEach(button => button.addEventListener('click', () => void openScheduleEventReport(button.dataset.eventReportLaunch)));
    showSchedulePanel('schedule-contact-details');
  } else if (!dialog.open) dialog.showModal();
}

const readConsultationsAccess=createConsultationsAccessReader({request:async options=>{const {callVacationsApi}=await import('./vacations-2027-client.js');return callVacationsApi(options);}});
async function loadModule(route) {
  function activityServices({uid,currentHub,surveyParticipant,professionalAllowed,epidemiologicalAllowed,requiredActivity=null,inRequiredRegistration=()=>false}){
    return {
      performSurvey:async(survey,action,response)=>{
        const {callInstitutionalSurvey}=await import('./institutional-survey-client.js');
        const result=await callInstitutionalSurvey({uid,isCurrent:()=>currentHub()&&(action==='GET_PERFORMANCE'||surveyParticipant),survey,action,response});
        if(action==='SUBMIT'&&result?.accepted===true){
          window.dispatchEvent(new Event('communication:activity-completed'));
          if(currentHub())window.dispatchEvent(new CustomEvent('sahmt-ane-confirmed',{detail:{id:'survey-'+survey}}));
        }
        return result;
      },
      openOccupationalHistory:async(host,panel,isCurrent,onBack)=>{
        const vaccination=panel==='vaccinationHistory';
        const module=await(vaccination?import('./vaccination.js'):import('./dosimetry.js'));
        if(!currentHub()||!isCurrent())return()=>{};
        const mount=module.mountVaccination;
        const user=session.user;
        const requiredYear=vaccination&&requiredActivity?Number(new URLSearchParams(location.hash.split('?')[1]).get('year')):undefined;
        return mount(host,{user,profile:session.profile,onBack,requiredYear,
          onSaved:()=>{
            window.dispatchEvent(new Event('communication:activity-completed'));
            if(vaccination&&currentHub()&&isCurrent())window.dispatchEvent(new CustomEvent('sahmt-ane-confirmed',{detail:{id:'survey-vaccination'}}));
          },clientFactory:async()=>{
          const {createVaccinationClient}=await import('./vaccination-client.js');
          return createVaccinationClient(user,{isCurrent:()=>currentHub()&&isCurrent()});
        }});
      },
      performRegistration:async(kind,action,input,signal)=>{
        const {callRegistrationApi}=await import('./registration-client.js');
        const normalAccess=kind==='epidemiological'?epidemiologicalAllowed:professionalAllowed;
        // The registration services check current membership, including when an open
        // mandatory form outlives a temporary delay reading the local directory.
        const result=await callRegistrationApi({uid,isCurrent:()=>currentHub()&&(normalAccess||inRequiredRegistration(kind)),kind,action,input,signal});
        const surveySubmitted=kind==='epidemiological'&&action==='SUBMIT'&&result?.accepted===true;
        const registrationSaved=kind==='professional'&&action==='SAVE'&&result?.record;
        if(surveySubmitted||registrationSaved){
          window.dispatchEvent(new Event('communication:activity-completed'));
          if(currentHub())window.dispatchEvent(new CustomEvent('sahmt-ane-confirmed',{detail:{id:'survey-'+kind}}));
        }
        return result;
      },
      isSurveySessionCurrent:()=>currentHub(),
    };
  }
  if (route.startsWith('modulo/')) {
    const generation = evaluationModuleGeneration, moduleHash=location.hash;
    cleanupCurrentModule = moduleHost.open(route, document.querySelector('#module-content'), () => session,
      () => generation === evaluationModuleGeneration && currentRoute() === route && location.hash===moduleHash, typeof folderSwitches==='undefined'?null:folderSwitches,
      location.hash.includes('?required=')?phaseOneLink(location.hash):location.hash.includes('?ane=')?anePhaseLink(location.hash):null);
    return;
  }
  if (route === 'notifications') {navigate('home');return;}
  if(route==='communications'){
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()===route&&session.status==='signed-in'&&session.user?.uid===uid;
    if(!communicationFeatureEnabled||!current()){navigate('home');return;}
    const [{mountCommunication},{createCommunicationClient}]=await loadCommunicationModules();
    if(!current())return;
    cleanupCurrentModule=mountCommunication(content,{client:createCommunicationClient({isCurrent:current}),appSession:session,isCurrent:current,onBack:()=>navigate('home')});
    return;
  }
  if(route==='year-end-schedule'){
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()===route&&session.user?.uid===uid&&canUseYearEndSchedule(session);
    if(!current()){navigate('home');return;}
    const [{mountYearEndScheduleDialog},{openYearEndScheduleRepository}]=await Promise.all([import('./year-end-schedule-dialog.js'),import('./year-end-schedule-firebase.js')]);
    if(!current())return;
    cleanupCurrentModule=mountYearEndScheduleDialog(content,{isCurrent:current,onExit:()=>navigate('home'),
      createRepository:isCurrent=>openYearEndScheduleRepository({uid,isCurrent,participantOnly:session.accountMode==='team'}),
      connectAccess:async()=>{await signInGoogle();if(session.user?.uid===uid&&currentRoute()===route)void render();},
      onConfirmed:(record,participation)=>{yearEndStartup.confirm(uid,record,participation);}});
    return;
  }
  if(route === 'management-hub'){
    if(!canUseGovernanceHub(session)&&!(canUseVacationModule(session)&&['surveys','consultations','vacations2027'].includes(location.hash.split('/')[2]))){navigate('home');return;}
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const [{mountManagementHub},{getFunctionalAccess,readOwnInstitutionalGroup}]=await Promise.all([import('./management-hub.js'),import('./functional-access.js')]);
    const functionalEnabled=deployment.target==='FA'&&import.meta.env.VITE_FK_FUNCTIONAL_ENABLED==='true';
    if(!content?.isConnected||generation!==evaluationModuleGeneration||currentRoute()!==route||session.status!=='signed-in'||session.user?.uid!==uid||!(canUseGovernanceHub(session)||canUseVacationModule(session)))return;
    const currentHub=()=>generation===evaluationModuleGeneration&&content.isConnected&&session.status==='signed-in'&&session.user?.uid===uid&&currentRoute()===route&&canUseGovernanceHub(session);
    if(location.hash.startsWith('#/management-hub/indicators/required/')||location.hash.startsWith('#/management-hub/indicators/ane/')){
      const hash=location.hash,link=hash.includes('/ane/')?anePhaseLink(hash):phaseOneLink(hash);
      if(!link?.group||!currentHub()||!fiAdminControlEnabled||!operationalContentAllowed('indicadores')){navigate('home');return;}
      const [{openRequiredQuarter},{fiControlRequest}]=await Promise.all([import('./quarterly-ui.js'),import('./fi-control-client.js')]);
      const current=()=>currentHub()&&location.hash===hash;
      if(current())cleanupCurrentModule=openRequiredQuarter(content,{uid,current,link,
        request:(action,input,signal)=>fiControlRequest(action,input,uid,{signal}),exit:()=>navigate('home')});
      return;
    }
    if(communicationAdminSession(session))preloadCommunicationModules({isCurrent:currentHub});
    const participantOnly=session.accountMode==='team';
    const requestedPanel=location.hash.split('/')[2]||'home';
    const initialPanel=typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled&&
      (requestedPanel==='strategicIndicators'||requestedPanel.startsWith('strategic-')||requestedPanel==='ropIndicators'||requestedPanel.startsWith('rop-'))?'results':requestedPanel;
    const requiredActivity=location.hash.includes('/required/')?activeObligationId():null;
    const affiliation=await readOwnInstitutionalGroup(session.user).catch(()=>null);
    if(!currentHub())return;
    const peopleManagement=typeof functionalEvaluationEnabled!=='undefined'&&functionalEvaluationEnabled&&
      deployment.target==='FA'&&affiliation==='team';
    const epidemiologicalAllowed=affiliation==='team';
    const groupRegistrations=['resident','substitute'].includes(affiliation)&&registrationMailboxAllowed(session.user.email,affiliation);
    const surveyParticipant=epidemiologicalAllowed||groupRegistrations;
    const fiAdministrator=typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled&&!participantOnly&&can('admin');
    const [consultationsAllowed,functionalAccess]=await Promise.all([
      !groupRegistrations&&(can('admin')||(typeof folderSwitches==='undefined'||folderSwitches.automatic('consultas'))&&readConsultationsAccess({uid,email:session.user.email,isCurrent:currentHub}).catch(()=>false)),
      functionalEnabled?(groupRegistrations||typeof folderSwitches!=='undefined'&&!folderSwitches.automatic('funcional')?{allowed:true}:getFunctionalAccess(session)):{allowed:false}
    ]);
    if(!currentHub())return;
    const professionalAllowed=consultationsAllowed||epidemiologicalAllowed||groupRegistrations;
    const requiredRegistrationPanel=requiredActivity&&['professional','epidemiological'].includes(initialPanel)?initialPanel:null;
    const inRequiredRegistration=kind=>requiredRegistrationPanel===kind&&activeObligationId()===requiredActivity;
    const canManageActivity=()=>typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled&&deployment.target==='FA'&&!participantOnly&&can('admin')&&currentHub();
    const activityAvailability=folder=>{
      const policy=operationalFolderPolicy();
      return canManageActivity()&&policy?.revision>0&&!policy.pending?operationalFolderAllowed(policy,folder):null;
    };
    const qmentumTeamAccess=typeof qmentumTeamEnabled!=='undefined'&&qmentumTeamEnabled&&currentHub()&&operationalContentAllowed('registros/analises-indicadores');
    cleanupCurrentModule=mountManagementHub(content,{initialPanel,folderControls:typeof folderSwitches==='undefined'?null:folderSwitches,requiredRegistrationPanel,requiredActivityPanel:requiredActivity?initialPanel:null,folderAllowed:operationalContentAllowed,folderState:typeof operationalFolderState==='function'?operationalFolderState:()=>null,communicationAllowed:communicationAdminSession(session),openCommunication:async(host,isCurrent)=>{const [{mountCommunication},{createCommunicationClient}]=await loadCommunicationModules();if(!isCurrent())return()=>{};return mountCommunication(host,{client:createCommunicationClient({isCurrent}),adminMode:true,appSession:session,isCurrent,
      onCards:isCommunityCardAdminAuthorized({target:deployment.target,enabled:fcProfessionalRegistrationEnabled,session,administrator:can('admin')})
        ?()=>{if(isCurrent()&&communicationAdminSession(session)&&can('admin'))void navigate('community-cards',{panel:'communication'});}:null,
      trainingFolderAvailable:()=>folderSwitches.automatic('gestao/area-gestao-de-documentos'),onBack:()=>navigate('management-hub')});},performanceUid:uid,fbPerformanceReleased:typeof fbPerformanceReleaseEnabled==='boolean'&&fbPerformanceReleaseEnabled,syncStatusElement:document.querySelector('#outbox-status'),assetBase:import.meta.env.BASE_URL,displayName:participantDisplayName(session.user.email,session.profile.displayName||session.user.displayName||'Usuário'),climateEnabled:climateSurveyEnabled,surveyBase:deployment.faBase+'tools/enquetes/',
      activityAvailability,
      readActivityProgress:async(activity,{isCurrent,signal,onAvailability})=>{
        const {readGovernanceActivityProgress}=await import('./governance-activity-progress.js');
        return sharedSurvey(activity,{user:session.user,scope:aneScope(),affiliation,onAvailability,isCurrent:()=>currentHub()&&isCurrent(),signal},readGovernanceActivityProgress);
      },
      setActivityAvailability:async(folder,enabled,isCurrent)=>{
        const {fiControlRequest}=await import('./fi-control-client.js');
        if(!canManageActivity()||!isCurrent()||activityAvailability(folder)!==!enabled)throw Error('FOLDER_POLICY_CONFLICT');
        return fiControlRequest('folders.publish',{id:folder,enabled,revision:operationalFolderPolicy().revision},uid);
      },
      surveySelection:!requiredActivity&&communicationAdminSession(session)?activitySelectionFor(session.user,'SURVEY'):null,
      connectYearEndAccess:async()=>{await signInGoogle();if(session.user?.uid===uid&&currentRoute()===route)void render();},
      onYearEndConfirmed:(record,participation)=>{yearEndStartup.confirm(uid,record,participation);},
      showQuarters:typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled&&canUseGovernanceHub(session)?async(host,live,family,id,period)=>{
        const [{openQuarterly},{fiControlRequest}]=await Promise.all([import('./quarterly-ui.js'),import('./fi-control-client.js')]);
        const current=()=>live()&&currentHub();
        if(!current())return;
        const request=(action,input,signal)=>fiControlRequest(action,input,uid,{signal});
        const enabled=fiAdministrator?(await request('satisfaction.plan.status',{},AbortSignal.timeout(12000))).enabled:true;
        if(current())return openQuarterly(host,{uid,admin:fiAdministrator,enabled,current,request,family,id,...period,restrictFamily:!!family,allowed:operationalContentAllowed,folderControls:typeof folderSwitches==='undefined'?null:folderSwitches});
      }:null,
      openClientSatisfaction:async isCurrent=>{
        const {openClientSatisfactionRepository}=await import('./client-satisfaction-repository.js');
        return openClientSatisfactionRepository({uid,isCurrent:()=>currentHub()&&isCurrent(),
          administrator:!participantOnly&&can('admin')});
      },
      openRopRepository:async (isCurrent,indicatorAllowed)=>{
        const {openRopIndicatorRepository}=await import('./rop-indicator-repository.js');
        return openRopIndicatorRepository({uid,indicatorAllowed,isCurrent:()=>currentHub()&&isCurrent(),
          administrator:!participantOnly&&can('admin')});
      },
      openStrategicRepository:async (isCurrent,indicatorAllowed)=>{
        const {openStrategicIndicatorRepository}=await import('./strategic-indicator-repository.js');
        return openStrategicIndicatorRepository({uid,indicatorAllowed,isCurrent:()=>currentHub()&&isCurrent(),
          administrator:!participantOnly&&can('admin')});
      },
      createYearEndRepository:async isCurrent=>{const {openYearEndScheduleRepository}=await import('./year-end-schedule-firebase.js');return openYearEndScheduleRepository({uid,isCurrent:()=>currentHub()&&isCurrent(),participantOnly});},
      performVacations:async(action,input,signal)=>{
        if(participantOnly&&action!=='LOAD')throw Error('VACATIONS_FORBIDDEN');
        const {callVacationsApi}=await import('./vacations-2027-client.js');
        const result=await callVacationsApi({uid,isCurrent:()=>currentHub()&&consultationsAllowed,action,input,signal});
        return participantOnly?{...result,isAdmin:false}:result;
      },
      ...activityServices({uid,currentHub,surveyParticipant,professionalAllowed,epidemiologicalAllowed:epidemiologicalAllowed||groupRegistrations,requiredActivity,inRequiredRegistration}),
      access:{peopleManagement,fiControl:fiAdministrator,inactiveFolderNavigation:canUseGovernanceHub(session),inactiveConsultations:canBrowseInactiveGovernanceFolder('consultas'),surveyDirectory:canUseGovernanceHub(session),vacations2027:consultationsAllowed,institutionalSurveys:!groupRegistrations,participantSurveys:surveyParticipant,biosafety:surveyParticipant,fePerformance:!groupRegistrations&&import.meta.env.VITE_FE_PERFORMANCE_ENABLED==='true',groups:session.accountMode!=='team'&&canOpenRestrictedModule('management')&&featureEnabledForRoute('management',appFeatures),performance:canOpenRestrictedModule('training')&&featureEnabledForRoute('training',appFeatures),functional:functionalEnabled&&functionalAccess.allowed,quarterParticipant:!fiAdministrator&&canUseGovernanceHub(session),records:can('admin')||canBrowseInactiveGovernanceFolder('registros'),clientSatisfaction:can('admin')||epidemiologicalAllowed,results:canUseGovernanceHub(session),peopleIndicators:Boolean(typeof moduleHost!=='undefined'&&moduleHost.resolve?.('modulo/indicadores-pessoas',session)),satisfactionResults:Boolean(typeof moduleHost!=='undefined'&&moduleHost.resolve?.('modulo/satisfacao-cliente',session)),surveys:consultationsAllowed,professional:professionalAllowed,epidemiological:epidemiologicalAllowed||groupRegistrations,yearEndSchedule:consultationsAllowed&&canUseYearEndSchedule(session),qmentum:canOpenRestrictedModule('qmentum'),qmentumTeam:qmentumTeamAccess,fcPerformance:canOpenRestrictedModule('fc-performance')},
      onNavigate:route=>navigate(route,route==='functional-evaluation'?{panel:'pessoas'}:{}),
      onExit:()=>navigate('home'),onPanelChange:panel=>{
        if(!canUseGovernanceHub(session)&&panel==='home'){navigate('home');return;}
        const prefix='#/management-hub'+(panel==='home'?'':'/'+panel);
        if(!location.hash.startsWith(prefix+'/required/')){
          obligationBanner?.setActivityActive(null);
          history.replaceState(history.state,'',prefix);
        }
      }});
    const hub=cleanupCurrentModule;
    if(hub?.enableAssignedGroups&&deployment.target==='FA'&&deployment.externalManagementEnabled&&!participantOnly&&
        !canOpenRestrictedModule('management')&&featureEnabledForRoute('management',appFeatures)&&operationalContentAllowed('gestao')){
      const check=()=>currentHub()&&hub===cleanupCurrentModule&&session.accountMode!=='team';
      void import('./management-manager-access.js').then(({hasManagerAssignment})=>hasManagerAssignment(check))
        .then(found=>{if(found&&check())hub.enableAssignedGroups();}).catch(()=>{/* Keep existing navigation on failure. */});
    }
    return;
  }
  if(route==='functional'){
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const functionalScope=()=>JSON.stringify([location.hash,session.user?.email,session.user?.emailVerified,session.profile?.uid,
      session.profile?.email,session.accountMode,session.profile?.role,session.profile?.permissions,session.profile?.memberCategories,
      session.profile?.displayName||session.user?.displayName]);
    const mountedScope=functionalScope();
    const [{getFunctionalAccess,readOwnInstitutionalGroup},{mountFunctionalModule},{auth}]=await Promise.all([
      import('./functional-access.js'),import('./functional-ui.js'),import('./firebase-auth.js')]);
    if(generation!==evaluationModuleGeneration)return;
    const access=await getFunctionalAccess(session);
    if(generation!==evaluationModuleGeneration||!content?.isConnected||currentRoute()!==route||session.status!=='signed-in'||session.user?.uid!==uid)return;
    if(deployment.target!=='FA'||!access.allowed||import.meta.env.VITE_FK_FUNCTIONAL_ENABLED!=='true'){
      notice='O módulo Funcional está indisponível para este perfil ou ainda aguarda configuração.';navigate('management-hub');return;
    }
    const isCurrent=()=>generation===evaluationModuleGeneration&&content.isConnected&&currentRoute()==='functional'&&session.status==='signed-in'
      &&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
    const activityGroup=access.group==='EQUIPE'?'team':access.rankingOnly?access.group:
      await readOwnInstitutionalGroup(session.user).catch(()=>null);
    const effectiveMember=activityGroup==='team';
    if(!isCurrent())return;
    const displayName=participantDisplayName(session.user.email,session.profile.displayName||session.user.displayName);
    let participantForms;
    if(['team','resident','substitute'].includes(activityGroup)&&registrationMailboxAllowed(session.user.email,activityGroup)&&canUseGovernanceHub(session)){
      const {functionalParticipantForms}=await import('./management-hub.js');
      if(!isCurrent())return;
      participantForms=functionalParticipantForms({
        displayName,performanceUid:uid,climateEnabled:climateSurveyEnabled,surveyBase:deployment.faBase+'tools/enquetes/',
        folderAllowed:operationalContentAllowed,folderState:operationalFolderState,
        services:currentHub=>activityServices({uid,currentHub,surveyParticipant:true,professionalAllowed:true,epidemiologicalAllowed:true})
      });
    }
    const cleanup=await mountFunctionalModule(content,{uid,displayName,participantForms,folderControls:typeof folderSwitches==='undefined'?null:folderSwitches,faAuth:auth,administrator:access.admin===true,effectiveMember,activityGroup,rankingOnly:access.rankingOnly,personalAccount:true,isCurrent,
      isScopeCurrent:()=>mountedScope===functionalScope()&&document.querySelector('#functional-dialog')?.open,
      entryPanel:access.rankingOnly||location.hash==='#/functional/activities'?location.hash.split('/')[2]:'',
      onReturnToGovernance:()=>{if(isCurrent())navigate('management-hub');},
      onRetry:()=>{if(isCurrent())void render();},onSessionRequired:()=>{
      if(!isCurrent())return;
      notice='Confirme sua conta na entrada do SAHMT para recuperar o acesso automático aos módulos.';
      navigate('offline');googleAccessPanel?.open();
    }});
    if(isCurrent())cleanupCurrentModule=cleanup;else cleanup?.();
    return;
  }
  if(route === 'fg-performance'){
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()===route&&session.status==='signed-in'&&session.user?.uid===uid&&canManageChecklistPermissions();
    if(!current()){navigate('checklist');return;}
    try{
      const [{readFgPerformance},{mountFgPerformanceModule}]=await Promise.all([import('./fg-performance-data.js'),import('./fg-performance-ui.js')]);
      if(!current())return;
      const cleanup=mountFgPerformanceModule(content,{uid,isCurrent:current,load:(subjectUid,options)=>readFgPerformance({uid,subjectUid,...options})});
      if(current())cleanupCurrentModule=cleanup;else cleanup();
    }catch{if(current())content.innerHTML='<p role="status">Não foi possível abrir o Desempenho FG.</p>';}
    return;
  }
  if(route === 'fc-performance'){

    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()===route&&session.status==='signed-in'&&session.user?.uid===uid&&canOpenRestrictedModule(route);
    if(!current()){navigate('home');return;}
    try{
      const [{getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession},{waitForFcModuleSession},{createFcPerformanceRepository},{mountFcPerformanceModule}]=await Promise.all([import('./fc-module-firebase.js'),import('./fc-module-session.js'),import('./fc-performance-data.js'),import('./fc-performance-ui.js')]);
      if(!current())return;
      const fcAuth=getIndicatorsAuth(),db=getIndicatorsFirestore();if(!fcAuth||!db)throw Error('FC_MODULE_CONFIG_REQUIRED');
      const auth=await waitForFcModuleSession(content,{auth:fcAuth,sourceUid:uid,title:'Desempenho FC',isCurrent:current,restoreSession:()=>waitForIndicatorsSession({isCurrent:current})});if(!auth||!current())return;
      const cleanup=mountFcPerformanceModule(content,{isCurrent:current,repository:createFcPerformanceRepository({db,auth,uid,isCurrent:current})});
      if(current())cleanupCurrentModule=cleanup;else cleanup();
    }catch(error){if(current())content.innerHTML='<p class="empty-state" role="status">Não foi possível confirmar seu acesso ao Desempenho FC. Reconecte sua conta Google.</p>';}
    return;
  }
  if(route === 'qmentum-team'){
    if(typeof qmentumTeamEnabled==='undefined'||!qmentumTeamEnabled)return;
    const content=document.querySelector('#module-content'),uid=session.user?.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()===route&&
      session.status==='signed-in'&&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
    try{
      if(typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled){
        const [{openQuarterly},{fiControlRequest}]=await Promise.all([import('./quarterly-ui.js'),import('./fi-control-client.js')]);
        if(!current())return;
        const request=(action,input,signal)=>fiControlRequest(action,input,uid,{signal});
        content.replaceChildren();
        cleanupCurrentModule=openQuarterly(content,{uid,current,request,family:'qmentum',restrictFamily:true,
          exit:()=>navigate('management-hub',{panel:'results'})});
        return;
      }
      const [{getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession},{waitForFcModuleSession},{createQmentumRepository},{mountTeamAnalysisDirectory}]=await Promise.all([import('./fc-module-firebase.js'),import('./fc-module-session.js'),import('./qmentum-data.js'),import('./qmentum-team-directory.js')]);
      if(!current())return;
      const auth=await waitForFcModuleSession(content,{auth:getIndicatorsAuth(),sourceUid:uid,title:'Análises de indicadores',isCurrent:current,restoreSession:()=>waitForIndicatorsSession({isCurrent:current})});
      if(!auth||!current())return;
      const cleanup=await mountTeamAnalysisDirectory(content,{repository:createQmentumRepository({
        db:getIndicatorsFirestore(),auth,uid,isCurrent:current,canCheckManagement:()=>operationalContentAllowed('registros/qmentum')
      }),isCurrent:current});
      if(current())cleanupCurrentModule=cleanup;else cleanup();
    }catch(_){if(current())content.innerHTML='<p role="status">Não foi possível carregar as análises dos indicadores.</p>';}
    return;
  }
  if(route === 'qmentum'){
    const content=document.querySelector('#module-content'),uid=session.user?.uid;
    const generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content?.isConnected&&currentRoute()==='qmentum'&&session.status==='signed-in'&&session.user?.uid===uid&&canOpenRestrictedModule('qmentum');
    if(!content||!current()){navigate('home');return;}
    try{
      const [{getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession},{waitForFcModuleSession},{createQmentumRepository},{mountQmentumModule}]=await Promise.all([import('./fc-module-firebase.js'),import('./fc-module-session.js'),import('./qmentum-data.js'),import('./qmentum-ui.js')]);
      if(!current())return;
      const fcAuth=getIndicatorsAuth(),db=getIndicatorsFirestore();if(!fcAuth||!db)throw Error('FC_MODULE_CONFIG_REQUIRED');
      const auth=await waitForFcModuleSession(content,{auth:fcAuth,sourceUid:uid,title:QMENTUM_DISPLAY_TITLE,isCurrent:current,restoreSession:()=>waitForIndicatorsSession({isCurrent:current})});if(!auth||!current())return;
      const showQuarter=typeof fiAdminControlEnabled!=='undefined'&&fiAdminControlEnabled?async selection=>{
        const [{openQuarterly},{fiControlRequest}]=await Promise.all([import('./quarterly-ui.js'),import('./fi-control-client.js')]);
        if(!current())return;
        const admin=session.accountMode!=='team'&&can('admin');
        const request=(action,input,signal)=>fiControlRequest(action,input,uid,{signal});
        const enabled=!admin||(await request('satisfaction.plan.status',{},AbortSignal.timeout(12000))).enabled;
        if(current())return openQuarterly(content,{...selection,uid,admin,current,enabled,request,family:'qmentum',restrictFamily:true,allowed:operationalContentAllowed,exit:()=>navigate('management-hub',{panel:'results'})});
      }:null;
      const cleanup=await mountQmentumModule(content,{uid,isCurrent:current,showQuarter,repository:createQmentumRepository({db,auth,uid,isCurrent:current})});
      if(current())cleanupCurrentModule=cleanup;else cleanup?.();
    }catch(error){if(current())content.innerHTML='<p class="empty-state" role="status">O módulo de indicadores obrigatórios aguarda conexão ao Firebase Registros, configuração de unidade ou permissões. Nenhuma alteração foi realizada.</p>';}
    return;
  }
  if (['management', 'training'].includes(route) && !canOpenRestrictedModule(route)) {
    if(route!=='management'||deployment.target!=='FB'||session.accountMode==='team'||!canUseGovernanceHub(session)){
      navigate('home');
      return;
    }
  }
  const content = document.querySelector('#module-content');
  if (!content && route !== 'labels') return;
  if (route !== 'occurrences' && !featureEnabledForRoute(route, appFeatures)) {
    navigate('home');
    return;
  }
  const contentPermissions = {training: ['trainingsRead', 'trainingsManage']};
  if (contentPermissions[route] && !contentPermissions[route].some(can)) {
    content.innerHTML = '<p class="empty-state" role="status">Seu perfil ainda não tem acesso ao conteúdo desta área. Peça ao administrador para liberar a consulta.</p>';
    return;
  }
  if (route === 'offline') {
    await loadOfflineView(content);
    return;
  }
  if (route === 'training') {
    const requestUid = session.user?.uid;
    const generation = evaluationModuleGeneration;
    const current = () => generation === evaluationModuleGeneration && content.isConnected && currentRoute() === 'training' &&
      session.status === 'signed-in' && session.user?.uid === requestUid && session.profile?.active === true && session.profile?.access === true &&
      featureEnabledForRoute('training', appFeatures) && canOpenRestrictedModule('training') && (can('trainingsRead') || can('trainingsManage'));
    const {mountPerformanceModule} = await import('./performance-ui.js');
    if (!current()) return;
    let htmlPerformance = null, lastBalance = null;
    const cleanupPerformance = mountPerformanceModule(content, {uid: requestUid, profile: session.profile, isAdmin: () => can('admin'), canReviewSuggestions: () => can('managementManage') || can('qualityManage'), isCurrent: current,
      onBalance: value => { lastBalance = value; htmlPerformance?.setBase(value); },
      onOpenGovernance: () => { if (current() && featureEnabledForRoute('management', appFeatures)) navigate('management'); }});
    cleanupCurrentModule = cleanupPerformance;
    if (deployment.target === 'FB' && htmlTrainingConfigured && !(typeof fbPerformanceEnabled==='boolean'&&fbPerformanceEnabled)) {
      const {mountHtmlTrainingPerformance} = await import('./html-training-performance.js');
      if (!current()) return;
      const panel = document.createElement('section');
      panel.className = 'html-training-performance';
      content.querySelector('.evaluation-balance')?.after(panel);
      htmlPerformance = mountHtmlTrainingPerformance(panel, {user:session.user, container:content, isCurrent:current});
      if (lastBalance) htmlPerformance.setBase(lastBalance);
      cleanupCurrentModule = () => { htmlPerformance?.(); cleanupPerformance(); };
    }
    return;
  }
  if (route === 'occurrences') {
    if (!hasOccurrencePermission()) {
      content.innerHTML = '<p class="empty-state" role="status">O acesso ao Registro de Ocorrências depende de um perfil ativo e autorizado.</p>';
      return;
    }
    const requestUid = session.user?.uid;
    const generation = evaluationModuleGeneration;
    const routeCurrent = () => generation === evaluationModuleGeneration && content.isConnected && currentRoute() === 'occurrences';
    const current = () => routeCurrent() && session.user?.uid === requestUid && hasOccurrencePermission();
    try {
      const [{getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession},{waitForFcModuleSession},{mountOccurrenceModule}] = await Promise.all([
        import('./fc-module-firebase.js'), import('./fc-module-session.js'), import('./occurrences-ui.js')
      ]);
      if (!current()) return;
      const fcAuth=getIndicatorsAuth(),db=getIndicatorsFirestore();
      if(!fcAuth||!db)throw Error('FC_MODULE_CONFIG_REQUIRED');
      const auth=await waitForFcModuleSession(content,{auth:fcAuth,sourceUid:requestUid,title:'Registro de Ocorrências',isCurrent:current,
        restoreSession:()=>waitForIndicatorsSession({isCurrent:current})});
      if(!auth||!current())return;
      const analysisControls=typeof folderSwitches==='undefined'?null:folderSwitches;
      const accessSignature = () => JSON.stringify([session.accountMode,can('admin'),
        analysisControls?.automatic('registros/ocorrencias/analises'),
        can('occurrencesRead'),can('occurrencesAuditRead')]);
      const mountedAccess = accessSignature();
      // A transient profile read failure removes server access while the editor waits in memory.
      const awaitingProfile = next => routeCurrent() && next.user?.uid === requestUid && next.status === 'auth-limited' &&
        (next.profileFailureCode === 'ONLINE_PROFILE_REQUIRED' || (next.validatingProfile === true && !next.profileFailureCode));
      const viewCurrent = () => auth.currentUser?.uid === requestUid &&
        (awaitingProfile(session) || (current() && accessSignature() === mountedAccess));
      const connectionReady = () => current() && navigator.onLine && !session.offline && !session.validatingProfile &&
        !onlineValidationRequired && !isOfflineRuntimeForced();
      const pendingAnalysis=aneGraTarget?.uid===requestUid&&aneGraTarget.mode===session.accountMode&&aneGraTarget.until>Date.now()
        ?{...aneGraTarget,returnToAne:()=>{if(current()&&currentRoute()==='occurrences')void navigate('home');}}:null;
      aneGraTarget=null;
      const cleanup = mountOccurrenceModule(content,{uid:requestUid,pendingAnalysis,displayName:session.profile?.displayName||session.user?.displayName||'Usuário',
        auth,db,permissions:{...session.profile.permissions,occurrencesWrite:true},isCurrent:viewCurrent,connectionReady,onReconnect:()=>connectionRecovery.recover('manual'),
        graRequest:(action,input,signal)=>graClient(requestUid)(action,input,signal),followupAllowed:true,folderControls:analysisControls,canInteract:()=>operationalRouteActivityAllowed('occurrences'),
        canShowHospital:()=>session.accountMode!=='team',isAdministrator:()=>can('admin')&&session.accountMode!=='team'});
      cleanup.canPauseOccurrenceView = awaitingProfile;
      cleanup.updateOccurrenceView = () => {
        if(!viewCurrent())return false;
        // During transient validation the modal blocks editing. Recheck folder access on recovery.
        if(!awaitingProfile(session)&&typeof operationalRouteActivityAllowed==='function'&&!operationalRouteActivityAllowed('occurrences'))return false;
        cleanup.updateConnection?.();
        const identity = document.querySelector('.identity-card__user');
        if(identity)identity.textContent=session.profile?.displayName||session.user?.displayName||'Usuário';
        return true;
      };
      cleanupCurrentModule = cleanup;
    } catch {
      if(!current())return;
      content.innerHTML='<p class="empty-state" role="status">Não foi possível abrir Registros de Ocorrências.</p><button type="button" class="secondary-button" data-occurrence-retry>Tentar novamente</button>';
      content.querySelector('[data-occurrence-retry]').addEventListener('click',()=>void render());
    }
    return;
  }
  if (route === 'events') {
    content.remove();
    if (can('eventsRead') || can('eventsWrite')) void loadReportPdfModule().catch(() => {});
    const reportDialog = document.querySelector('#event-report-dialog');
    reportDialog?.addEventListener('close', () => { eventReportOpen = false; closeReportLive('events'); });
    document.querySelectorAll('[data-event-report-launch]').forEach((button) => button.addEventListener('click', async () => {
      eventReportMode = button.dataset.eventReportLaunch;
      eventReportOpen = true;
      if (reportDialog && !reportDialog.open) reportDialog.showModal();
      const title = document.querySelector('#event-report-dialog-title');
      if (title) title.textContent = eventReportMode === 'daily' ? 'RELATÓRIO DIÁRIO' : 'RELATÓRIO MENSAL';
      title?.focus({preventScroll: true});
      const results = document.querySelector('#event-report-results');
      if (results) results.hidden = false;
      const reportDay = document.querySelector('#event-report-day');
      if (eventReportMode === 'daily' && reportDay) reportDay.value = document.querySelector('#event-schedule-date')?.value || todayInputValue();
      document.querySelector('#event-day-control').hidden = eventReportMode !== 'daily';
      document.querySelector('#event-month-control').hidden = eventReportMode !== 'monthly';
      document.querySelector('#event-report-footer').hidden = eventReportMode !== 'monthly';
      await loadEventReport();
    }));
    document.querySelector('#event-report-day')?.addEventListener('change', loadEventReport);
    document.querySelector('#event-report-month')?.addEventListener('change', loadEventReport);
    document.querySelector('#share-events-pdf')?.addEventListener('click', () => shareReportPdf('events'));
    document.querySelector('#event-edit-cancel')?.addEventListener('click', resetEventEditor);
    await loadEventEntryCatalog();
    bindEventSchedule();
    if (eventReportOpen) {
      if (reportDialog && !reportDialog.open) reportDialog.showModal();
      await loadEventReport();
    }
    else {
      const pdfButton = document.querySelector('#share-events-pdf');
      if (pdfButton) pdfButton.disabled = true;
    }
    if (pendingEventPosition) {
      const {day, position} = pendingEventPosition;
      pendingEventPosition = null;
      const scheduleDate = document.querySelector('#event-schedule-date');
      if (scheduleDate && scheduleDate.value !== day) {
        scheduleDate.value = day;
        scheduleDate.dispatchEvent(new Event('change'));
      }
      void launchEventFromSchedule(day, position);
    }
    return;
  }
  if (route === 'labels') {
    if (!['labelsRead','labelsWrite','labelsManage'].some(can)) return;
    document.querySelector('#dismiss-saved-label-image')?.addEventListener('click', () => {
      pendingLabelImageShare = null;
      document.querySelector('.label-share-ready')?.remove();
    });
    document.querySelector('#share-saved-label-image')?.addEventListener('click', async () => {
      const pending = pendingLabelImageShare;
      const status = document.querySelector('#label-share-status');
      const file = pending && pending.uid === session.user?.uid && (can('labelsWrite') || can('labelsManage')) ? pending.file : null;
      if (!file) return;
      if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({files: [file]})) {
        if (status?.isConnected) status.textContent = 'Escolha WhatsApp, confira o grupo ETIQUETAS e toque em Enviar.';
        try {
          await navigator.share({files: [file], title: 'Relatório Diário - Etiquetas SAHMT', text: 'SAHMT · Etiquetas'});
          if (pendingLabelImageShare === pending) {
            pendingLabelImageShare = null;
            void render();
          }
        } catch (error) {
          if (status?.isConnected) status.textContent = error?.name === 'AbortError' ? 'Compartilhamento cancelado. O registro permanece salvo.' : `Não foi possível abrir o compartilhamento. ${error?.message || ''}`;
        }
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (status?.isConnected) status.textContent = 'Imagem JPG baixada. No WhatsApp, abra o grupo ETIQUETAS e envie a imagem da galeria, por favor.';
    });
    content?.remove();
    const reportDialog = document.querySelector('#label-report-dialog');
    reportDialog?.addEventListener('close', () => {
      labelReportOpen = false;
      closeReportLive('labels');
      labelReportLoad++;
      labelReportLoadingMore = false;
      labelReportState = 'idle';
      updateLabelReportSync();
    });
    document.querySelectorAll('[data-label-report-launch]').forEach((button) => button.addEventListener('click', async () => {
      labelReportMode = button.dataset.labelReportLaunch;
      labelReportOpen = true;
      if (reportDialog && !reportDialog.open) reportDialog.showModal();
      const title = document.querySelector('#label-report-dialog-title');
      if (title) title.textContent = labelReportMode === 'daily' ? 'RELATÓRIO DIÁRIO - ETIQUETAS' : 'RELATÓRIO MENSAL - ETIQUETAS';
      const results = document.querySelector('#label-report-results');
      if (results) results.hidden = false;
      const reportDay = document.querySelector('#label-report-day');
      if (labelReportMode === 'daily' && reportDay) reportDay.value = todayInputValue();
      document.querySelector('#label-day-control').hidden = labelReportMode !== 'daily';
      document.querySelector('#label-month-control').hidden = labelReportMode !== 'monthly';
      document.querySelector('#label-report-footer').hidden = labelReportMode !== 'monthly';
      await loadLabelReport();
    }));
    document.querySelector('#label-report-day')?.addEventListener('change', loadLabelReport);
    document.querySelector('#label-report-month')?.addEventListener('change', loadLabelReport);
    document.querySelector('#share-labels-pdf')?.addEventListener('click', () => shareReportPdf('labels'));
    if (labelReportOpen) {
      if (reportDialog && !reportDialog.open) reportDialog.showModal();
      await loadLabelReport();
    } else {
      const pdfButton = document.querySelector('#share-labels-pdf');
      if (pdfButton) pdfButton.disabled = true;
    }
    document.querySelector('#label-edit-cancel')?.addEventListener('click', resetLabelEditor);
    document.querySelector('#label-entry-close')?.addEventListener('click', resetLabelEditor);
    document.querySelector('#label-manual-open')?.addEventListener('click', () => {
      resetLabelEditor({keepOpen: true});
      const form = document.querySelector('[data-module-form="labels"]');
      if (form) form.dataset.labelEntrySource = 'manual';
      labelManualConfirmation = {uid: '', status: ''};
      const button = document.querySelector('#label-manual-open');
      button?.classList.remove('label-manual--has-status');
      button?.querySelector('[data-label-manual-confirmation]')?.remove();
      const dialog = document.querySelector('#label-entry-dialog');
      if (dialog?.showModal) dialog.showModal();
      if (form) void operationalDrafts.restore(form, {force: true});
    });
    const entry = document.querySelector('#label-entry-dialog');
    loadedLabelStaffSiglas = [];
    if (entry) {
      const observer = new MutationObserver(() => {
        if (entry.isConnected && entry.open) void loadLabelStaffCatalog();
      });
      observer.observe(entry, {attributes: true, attributeFilter: ['open']});
      if (entry.open) void loadLabelStaffCatalog();
    }
    return;
  }
  if (route === 'people') {
    const uid=session.user.uid,generation=evaluationModuleGeneration;
    const current=()=>generation===evaluationModuleGeneration&&content.isConnected&&currentRoute()===route&&
      session.status==='signed-in'&&!session.validatingProfile&&!session.offline&&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
    const canManage=()=>current()&&can('usersManage')&&session.accountMode!=='team';
    if(!canManage()&&!can('peopleManage')){content.textContent='Seu perfil não tem permissão para consultar Pessoas.';return;}
    try {
      const [{listContactCatalog,listUserProfiles,listMemberCategoryAssignments},{mountPeopleDirectory}]=await Promise.all([
        import('./fi-admin-data.js'),import('./people-directory.js')
      ]);
      if(!current())return;
      const readProfiles=canManage()
        ? listUserProfiles()
        : Promise.resolve([]);
      const [contactsResult,profilesResult,assignmentsResult]=await Promise.allSettled([
        can('peopleManage')&&operationalRouteActivityAllowed('people')?listContactCatalog({uid}):[],
        readProfiles,
        canManage()?withinDeadline(listMemberCategoryAssignments,{timeoutMs:4000}):[]
      ]);
      if(!current())return;
      const contacts=contactsResult.status==='fulfilled'?contactsResult.value:[];
      const directory=document.createElement('section');
      content.replaceChildren(directory);
      let profiles=profilesResult.value||[];
      if(assignmentsResult.status==='fulfilled'){
        try{profiles=mergeMemberCategoryAssignments(profiles,assignmentsResult.value);}
        catch{/* Keep the membership information already in the profiles. */}
      }
      const administration=canManage()?await preparePeopleAdministration({
        content,profiles,isCurrent:canManage,
        readPushStatus:communicationAdminSession(session)?readPeoplePushStatus:undefined
      }):null;
      if(!current())return;
      mountPeopleDirectory(directory,{contacts,profiles,renderAccountActions:administration?.renderProfile,
        contactFailed:contactsResult.status==='rejected',profilesFailed:profilesResult.status==='rejected'
      });
      cleanupCurrentModule=administration?.bind()||null;
      if(!can('peopleManage')||!operationalRouteActivityAllowed('people'))return;
      content.insertAdjacentHTML('beforeend','<button class="secondary-button" type="button" id="sync-event-members">Atualizar siglas de Eventos</button><p id="event-members-sync-status" class="record-meta" role="status" aria-live="polite"></p>');
      content.querySelector('#sync-event-members').addEventListener('click',async event=>{
        const button=event.currentTarget,status=content.querySelector('#event-members-sync-status');
        button.disabled=true;
        status.textContent='Sincronizando somente sigla, nome e estado ativo…';
        try {
          const {syncEventMemberDirectory}=await import('./fi-admin-data.js');
          if(!current())return;
          const count=await syncEventMemberDirectory(uid);
          if(current())status.textContent=count+' contato(s) processado(s). O seletor de Eventos já pode usar as siglas ativas.';
        }catch(error){
          if(current()){status.textContent='Não foi possível atualizar o catálogo. '+(error.message||'');button.disabled=false;}
        }
      });
    } catch (error) {
      if(current())content.innerHTML='<p class="empty-state">Não foi possível carregar os contatos. '+escapeHtml(error.message||'')+'</p>';
    }
    return;
  }

  try {
    const managementCatalogWasLocal = route === 'management' && (session.offline === true || isOfflineRuntimeForced());
    const data = await import('./data.js');
    let items;
    if (route === 'management' && deployment.target === 'FB' && session.accountMode!=='team' && session.user?.emailVerified===true) {
      const existing=canOpenRestrictedModule('management');
      const financeOnly=existing&&hasFinanceOnlyManagementAccess(session.profile);
      if(!existing||financeOnly){
        const actor=session.user,generation=evaluationModuleGeneration;
        const valid=()=>content.isConnected&&currentRoute()==='management'&&session.user===actor&&
          generation===evaluationModuleGeneration&&canUseGovernanceHub(session)&&session.accountMode!=='team';
        const {managedAreas}=await import('./management-manager-access.js');
        try{items=await managedAreas(actor.uid,valid,operationalContentAllowed);}
        catch(error){if(!valid())return;if(!financeOnly)throw error;items=[];}
        if(!valid())return;
        if(financeOnly&&!items.some(a=>a.id==='area-gestao-financeira')){
          items.push({...MANAGEMENT_AREA_SEED.find(a=>a.id==='area-gestao-financeira'),active:true});
        }
        if(!items.length){
          document.querySelector('#management-actions-open')?.remove();
          content.innerHTML='<p class="empty-state">Nenhuma área de gestão disponível para esta conta.</p>';
          return;
        }
      }else items=MANAGEMENT_AREA_SEED.map(a=>({...a,active:true}));
    } else if (route === 'management' && hasFinanceOnlyManagementAccess(session.profile)) {
      const financeArea=await data.getManagementArea('area-gestao-financeira');
      items=financeArea?[financeArea]:[];
    } else if (route === 'management' && session.profile?.permissions?.qualityManage === true &&
      !['managementManage', 'managementRead', 'managementActivityWrite', 'managementIndicatorsRead', 'managementIndicatorsWrite', 'managementPlansManage', 'documentsManage', 'equipmentManage'].some((permission) => session.profile?.permissions?.[permission] === true)) {
      const qualityArea = await data.getManagementArea('area-gestao-da-qualidade');
      items = qualityArea ? [qualityArea] : [];
    } else if (route === 'management' && !['managementManage', 'managementRead', 'managementActivityWrite', 'managementIndicatorsRead', 'managementIndicatorsWrite', 'managementPlansManage', 'documentsManage', 'equipmentManage', 'qualityManage', 'financeRead', 'financeWrite', 'financeManage'].some(can)) {
      // The area catalog is navigable even for users without activity rights.
      // Inactive roots open as folders; active content still follows its own ACL.
      items = MANAGEMENT_AREA_SEED.map(area=>({...area,active:true}));
    } else {
      if (route === 'checklist') {
        const uid = session.user.uid;
        const cached = checklistCatalogLive?.uid === uid
          ? checklistCatalogLive.records
          : (await readSafeCache(uid, 'stations', 'all', {localOnly:true}).catch(() => null))?.data;
        if (session.user?.uid !== uid || !content.isConnected || currentRoute() !== route) return;
        items = Array.isArray(cached) ? [...cached] : [];
      } else items = await data.listModuleRecords(route, session.user.uid, {pageSize: 50});
      if (route === 'checklist') checklistModuleStations = items;
    }
    if(route==='management'&&(deployment.target!=='FB'||canOpenRestrictedModule('management'))){
      const areas=new Map(MANAGEMENT_AREA_SEED.map(area=>[area.id,{...area,active:true}]));
      for(const area of items||[])areas.set(area.id,{...areas.get(area.id),...area});
      items=hasFinanceOnlyManagementAccess(session.profile)?items:[...areas.values()];
    }
    if (route === 'checklist') {
      const demandLauncher=document.querySelector('[data-checklist-demand]');
      if(demandLauncher){
        demandLauncher.onclick=async()=>{
          const uid=session.user?.uid;
          const allowed=()=>session.user?.uid===uid&&currentRoute()==='checklist'&&canConfigureChecklistDemand();
          if(!allowed()||demandLauncher.disabled)return;
          demandLauncher.disabled=true;
          try{
            const [{openDemandDialog},{requestFgScoring}]=await Promise.all([import('./checklist-demand.js'),import('./fg-scoring-client.js')]);
            openDemandDialog({launcher:demandLauncher,uid,allowed,request:requestFgScoring});
          }catch{if(allowed()&&demandLauncher.isConnected)demandLauncher.textContent='Tentar abrir Checklist por demanda';}
          finally{demandLauncher.disabled=false;}
        };
        demandLauncher.disabled=false;
      }
      const reportDialog = document.querySelector('#checklist-report-dialog');
      reportDialog?.addEventListener('close', () => { checklistReportOpen = false; closeReportLive('checklist'); stopChecklistQrScanner(false); });
      const reportDay = document.querySelector('#checklist-report-day');
      const updateDayControls = (day) => {
        const value = day && day <= todayInputValue() ? day : todayInputValue();
        if (reportDay) reportDay.value = value;
        const next = document.querySelector('#checklist-report-next');
        if (next) next.disabled = value >= todayInputValue();
        const today = document.querySelector('#checklist-report-today');
        if (today) today.disabled = value === todayInputValue();
      };
      const setReportDay = (value) => {
        updateDayControls(value);
        if (checklistReportOpen && checklistReportMode === 'daily') void loadDailyChecklist(items, reportDay?.value || todayInputValue());
      };
      updateDayControls(todayInputValue());
      document.querySelectorAll('[data-checklist-report-launch]').forEach((button) => {
        button.addEventListener('click', async () => {
        checklistReportMode = button.dataset.checklistReportLaunch === 'monthly' ? 'monthly' : 'daily';
        checklistReportOpen = true;
        updateDayControls(todayInputValue());
        if (reportDialog && !reportDialog.open) reportDialog.showModal();
        const title = document.querySelector('#checklist-report-title');
        title?.focus({preventScroll: true});
        if (title) title.textContent = checklistReportMode === 'monthly' ? 'RELATÓRIO MENSAL - CHECKLIST' : 'RELATÓRIO DIÁRIO - CHECKLIST';
        document.querySelector('#checklist-day-control').hidden = checklistReportMode !== 'daily';
        document.querySelector('#checklist-month-control').hidden = checklistReportMode !== 'monthly';
        updateDayControls(todayInputValue());
        await loadChecklistView(items);
        });
        button.disabled = false;
      });
      reportDay?.addEventListener('change', () => setReportDay(reportDay.value));
      document.querySelector('#checklist-report-previous')?.addEventListener('click', () => setReportDay(shiftDateKey(reportDay?.value || todayInputValue(), -1)));
      document.querySelector('#checklist-report-next')?.addEventListener('click', () => setReportDay(shiftDateKey(reportDay?.value || todayInputValue(), 1)));
      document.querySelector('#checklist-report-today')?.addEventListener('click', () => setReportDay(todayInputValue()));
      document.querySelector('#checklist-month')?.addEventListener('change', () => { if (checklistReportOpen && checklistReportMode === 'monthly') void loadMonthlyChecklist(items); });
      if (checklistReportOpen) {
        if (reportDialog && !reportDialog.open) reportDialog.showModal();
        await loadChecklistView(items);
      }
      return;
    }
    if (route === 'management') {
      const areaSlug=location.hash.split('/')[2];
      if(items.some(item=>item.id===areaSlug))selectedManagementAreaId=areaSlug;
      if (!items.some((item) => item.id === selectedManagementAreaId)) selectedManagementAreaId = items[0]?.id || '';
      const areas = items.map((item) => {const state=typeof operationalFolderState==='function'?operationalFolderState('gestao/'+item.id):null;const card=`<button class="area-card management-area-card${item.id === selectedManagementAreaId ? ' is-selected' : ''}" type="button" data-management-area="${escapeHtml(item.id)}" aria-pressed="${item.id === selectedManagementAreaId}" data-folder-state="${state||''}">${managementAreaIcon(item)}<span><strong>${escapeHtml(item.name || item.title || item.id)}</strong><small>${escapeHtml(item.description || '')}</small></span><span class="arrow" aria-hidden="true">›</span></button>`;
        return typeof folderSwitches==='undefined'?card:folderSwitches.card('gestao/'+item.id,card);
      }).join('');
      const existingAreaIds = new Set(items.map((item) => item.id));
      const assignedOnly=typeof deployment!=='undefined'&&deployment.target==='FB'&&!canOpenRestrictedModule('management');
      const seedPanel = !assignedOnly&&can('managementManage') && MANAGEMENT_AREA_SEED.some((area) => !existingAreaIds.has(area.id))
        ? `<section class="management-seed-panel"><p>Catálogo-base V1: 12 nomes confirmados. Criar apenas áreas ausentes; gestores e membros ficam sem atribuição até configuração autorizada.</p><button class="secondary-button" id="seed-management-areas" type="button">Completar catálogo de Gestão</button></section>`
        : '';
      content.innerHTML = `<dialog id="management-actions" aria-labelledby="management-actions-title">
        <h2 id="management-actions-title">Ações de Gestão</h2>
        <div class="management-actions-body">
          <div id="management-evaluation-access"></div>
          <div id="management-program-board"></div>
        </div>
        <button type="button" class="secondary-button" data-actions-back>VOLTAR</button>
      </dialog>${seedPanel}${areas ? `<div class="area-grid">${areas}</div><dialog class="management-area-dialog" id="management-area-dialog" aria-labelledby="management-area-dialog-title"><header class="management-area-dialog__header"><h2 id="management-area-dialog-title">ÁREA DE GESTÃO</h2></header><div class="management-area-dialog__body">${actionForm('management')}<section class="management-area-detail" id="management-area-detail" aria-live="polite"><p class="loading">Selecione uma área.</p></section></div><footer class="management-area-dialog__footer"><form method="dialog"><button class="secondary-button" type="submit" data-management-area-back autofocus><svg class="document-action-icon" data-document-icon="back" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m15 6-6 6 6 6M9 12h12"/></svg><span>VOLTAR</span></button></form></footer></dialog>` : can('peopleManage') || can('usersManage') ? '<p class="empty-state">Use o atalho Pessoas na Central Administrativa.</p>' : '<p class="empty-state">As áreas de Gestão serão carregadas da configuração do Firestore.</p>'}`;
      const evaluationHost = content.querySelector('#management-evaluation-access');
      const requestUid = session.user?.uid;
      const generation = evaluationModuleGeneration;
      const evaluationCurrent = () => generation === evaluationModuleGeneration && content.isConnected && currentRoute() === 'management' &&
        session.status === 'signed-in' && session.user?.uid === requestUid && session.profile?.active === true && session.profile?.access === true && featureEnabledForRoute('management', appFeatures);
      const {mountManagementEvaluationAccess} = await import('./performance-ui.js');
      if (!evaluationCurrent()) return;
      cleanupCurrentModule = can('admin')&&(typeof operationalContentAllowed!=='function'||operationalContentAllowed('gestao'))?mountManagementEvaluationAccess(evaluationHost, {uid: requestUid, profile: session.profile, areas: items, isAdmin: () => can('admin'), canReviewSuggestions: () => can('managementManage') || can('qualityManage'), isCurrent: evaluationCurrent}):()=>{};
      const areaDialog = content.querySelector('#management-area-dialog');
      const evaluationDialog = evaluationHost.querySelector('.evaluation-governance-dialog');
      const refreshLocalCatalogAfterClose = () => {
        if ((managementCatalogWasLocal || items.some(item => item.stale)) && evaluationCurrent() &&
          !session.offline && !isOfflineRuntimeForced() && !areaDialog?.open && !evaluationDialog?.open) void render();
      };
      evaluationDialog?.addEventListener('close', refreshLocalCatalogAfterClose);
      let program=null,legacyArea=null,programStore=null,refreshBoard=null;
      let period;
      const systemReady=typeof deployment!=='undefined'&&deployment.target==='FB'&&session.accountMode!=='team'&&session.user?.emailVerified===true;
      if(systemReady){
        period=initialPeriod();
        const {createProgramStore}=await import('./management-program-store.js');
        if(!evaluationCurrent())return;
        programStore=createProgramStore(requestUid,evaluationCurrent,items.filter(a=>a.managerUids?.includes(requestUid)));
        if(assignedOnly||!programAccess(null,session.profile,requestUid).coord)document.querySelector('#management-actions-open')?.remove();
      }
      const programAllowed=area=>systemReady&&programTheme(area?.id)&&area.active!==false&&operationalContentAllowed('gestao/'+area.id)&&programAccess(area,session.profile,requestUid,assignedOnly).read;
      const saveAreaLinks=(area,values)=>{
        if(!evaluationCurrent()||!programAllowed(area)||!can('managementManage'))throw Error('Acesso indisponível.');
        return data.updateManagementAreaAssignments(area.id,{version:area.version||0,...values},requestUid);
      };
      if(!assignedOnly&&programStore&&can('usersManage')&&can('managementManage')){
        areaDialog?.addEventListener('click',async event=>{
          const button=event.target.closest('[data-area-links]');
          if(!button||!legacyArea)return;
          const area=legacyArea;
          const current=()=>evaluationCurrent()&&areaDialog.open&&legacyArea===area&&can('usersManage')&&can('managementManage');
          const {openAssignmentPicker}=await import('./management-assignment-picker.js');
          if(current())openAssignmentPicker(areaDialog,{areas:[area],store:programStore,current,allowed:programAllowed,
            members:button.dataset.areaLinks==='members',save:saveAreaLinks});
        });
      }
      const showLegacy=async area=>{
        program?.();program=null;
        legacyArea=programAllowed(area)?area:null;
        areaDialog?.classList.remove('mp-dialog');
        await loadManagementAreaActivities(area);
      };
      const openArea=async(area,direct=false)=>{
        if(area&&typeof operationalContentAllowed==='function'&&!operationalContentAllowed('gestao/'+area.id))return;
        if(!programStore||!area)return loadManagementAreaActivities(area);
        const detail=areaDialog.querySelector('#management-area-detail');
        detail.textContent='Carregando área…';
        areaDialog.classList.remove('management-area-dialog--people-menu');
        areaDialog.classList.add('mp-dialog');
        if(areaDialog.classList.contains('clinical-area'))configureClinicalArea(areaDialog,detail,areaDialog.querySelector('[data-module-form]'),false);
        const heading=areaDialog.querySelector('#management-area-dialog-title');
        heading.textContent=area.name;
        heading.setAttribute('data-folder-state',operationalFolderState('gestao/'+area.id)||'');
        const id=++managementActivityLoad;
        const current=()=>evaluationCurrent()&&areaDialog.open&&id===managementActivityLoad;
        program?.();program=null;legacyArea=null;cleanupDocumentTraining?.();cleanupDocumentTraining=null;
        if(direct&&can('admin')&&area.id==='area-gestao-de-documentos')return showLegacy(area);
        try{
          await programStore.loadAreas([area]);
        }catch{
          if(!current())return;
          if(area.id==='area-gestao-de-pessoas'&&operationalContentAllowed('gestao/'+area.id))return showLegacy(area);
          detail.textContent='Não foi possível confirmar o acesso. Verifique a conexão e reabra a área.';
          return;
        }
        if(!current())return;
        const peopleShortcut=area.id==='area-gestao-de-pessoas'&&operationalContentAllowed('gestao/'+area.id);
        if(direct&&area.id==='area-gestao-de-documentos'&&location.hash.split('/')[3]==='required')return showLegacy(area);
        if(peopleShortcut&&(!programAllowed(area)||direct))return showLegacy(area);
        if(!can('admin')&&!programAllowed(area)){
          detail.textContent='A ficha do programa é restrita aos perfis autorizados desta área.';
          return;
        }
        if(!programAllowed(area)||(direct&&can('admin')))return showLegacy(area);
        const {mountProgram}=await import('./management-program-ui.js');
        if(!current())return;
        const form=areaDialog.querySelector('[data-module-form]');
        if(form)form.hidden=true;
        program=mountProgram(detail,{area,profile:session.profile,user:session.user,store:programStore,period,current,assignedOnly,
          can:permission=>!(assignedOnly&&permission==='managementManage')&&can(permission),
          openLegacy:()=>void showLegacy(area),onPeriod:next=>{period=next;},
          saveAssignments:values=>saveAreaLinks(area,values)});
      };
      if(systemReady&&!assignedOnly&&programAccess(null,session.profile,requestUid).coord){
        const {mountProgramBoard}=await import('./management-program-ui.js');
        if(!evaluationCurrent())return;
        refreshBoard=mountProgramBoard(content.querySelector('#management-program-board'),{areas:items.filter(a=>programTheme(a.id)),user:session.user,
          saveAssignments:can('managementManage')&&can('usersManage')?saveAreaLinks:null,
          store:programStore,period:{...period},current:evaluationCurrent,readable:programAllowed,mayConsultNames:can('usersManage'),open:(id,p)=>{
            period={...p};content.querySelector('[data-management-area="'+CSS.escape(id)+'"]')?.click();
          }});
      }
      const areaGoBack=()=>{
        if(cleanupDocumentTraining?.goBack?.()||program?.goBack?.())return true;
        if(legacyArea){const area=legacyArea;legacyArea=null;history.replaceState(history.state,'','#/management/'+area.id);void openArea(area);return true;}
        return false;
      };
      const areaBack=areaDialog?.querySelector?.('.management-area-dialog__footer button');
      if(areaBack){
        areaBack.type='button';areaBack.textContent='VOLTAR';
        areaBack.addEventListener('click',()=>{if(!areaGoBack())areaDialog.close();});
      }
      areaDialog?.addEventListener('cancel',event=>{if(event.target===areaDialog&&areaGoBack())event.preventDefault();});
      areaDialog?.addEventListener('close', () => {
        managementActivityLoad++;
        program?.();program=null;legacyArea=null;
        cleanupDocumentTraining?.();cleanupDocumentTraining=null;
        if(typeof obligationBanner!=='undefined')obligationBanner?.setActivityActive(null);
        history.replaceState(history.state,'','#/management');
        refreshLocalCatalogAfterClose();
        void refreshBoard?.();
      });
      content.querySelector('#seed-management-areas')?.addEventListener('click', async (event) => {
        if (!window.confirm('Criar no Firestore as áreas V1 ausentes? A ação não importará gestores, membros ou conteúdos.')) return;
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const {ensureManagementAreaCatalog} = await import('./data.js');
          const result = await ensureManagementAreaCatalog(session.user.uid);
          notice = result.created
            ? `${result.created} área(s) criada(s); ${result.existing} já existiam. Gestores e membros não foram atribuídos.`
            : `As 12 áreas já existem; nenhum dado foi alterado. Verifique se estão ativas.`;
          await render();
        } catch (error) {
          notice = `Não foi possível completar o catálogo. ${error.message || ''}`;
          await render();
        }
      });
      if (items.length) {
        await populateSelect('#activity-area', items, 'Selecione uma área');
        const areaSelect = document.querySelector('#activity-area');
        if (areaSelect) areaSelect.value = selectedManagementAreaId;
        content.querySelectorAll('[data-management-area]').forEach((button) => button.addEventListener('click', async () => {
          selectedManagementAreaId = button.dataset.managementArea;
          history.replaceState(history.state,'','#/management/'+selectedManagementAreaId);
          content.querySelectorAll('[data-management-area]').forEach((card) => {
            const selected = card.dataset.managementArea === selectedManagementAreaId;
            card.classList.toggle('is-selected', selected);
            card.setAttribute('aria-pressed', String(selected));
          });
          const select = document.querySelector('#activity-area');
          if (select) select.value = selectedManagementAreaId;
          if (areaDialog && !areaDialog.open) areaDialog.showModal();
          await openArea(items.find((area) => area.id === selectedManagementAreaId));
        }));
        const requestedArea=location.hash.split('/')[2];
        const restoredArea=items.find(area=>area.id===requestedArea);
        if(restoredArea&&evaluationCurrent()&&(typeof operationalContentAllowed!=='function'||operationalContentAllowed('gestao/'+restoredArea.id))){
          selectedManagementAreaId=restoredArea.id;
          if(areaDialog&&!areaDialog.open)areaDialog.showModal();
          await openArea(restoredArea,!!location.hash.split('/')[3] || (restoredArea.id==='area-gestao-de-documentos' && !!activitySelectionFor(session.user,'TRAINING')));
        }
      }
    } else {
      const heading = (item) => route === 'events'
        ? `${item.memberName || 'Evento'}${item.date ? ` · ${formatRecordDate(item.date)}` : ''}`
        : route === 'labels'
          ? `${item.patientName || 'Etiqueta'}${item.date ? ` · ${formatRecordDate(item.date)}` : ''}`
          : route === 'checklist'
            ? `${item.stationName || item.stationId || 'Checklist'}${item.date ? ` · ${formatRecordDate(item.date)}` : ''}`
            : item.title || item.name || item.label || item.sigla || item.id;
    content.innerHTML = items.length ? `<ul class="record-list">${items.map((item) => `<li><strong>${escapeHtml(heading(item))}</strong>${route === 'labels' ? `<small>${escapeHtml(item.type || '')}${item.encounterCode ? ` · Atendimento ${escapeHtml(item.encounterCode)}` : ''}</small><small>${escapeHtml(item.creditor || '')}${item.staffSiglas?.length ? ` · ${escapeHtml(item.staffSiglas.join(', '))}` : ''}</small>` : item.description || item.occurrence ? `<small>${escapeHtml(item.description || item.occurrence)}</small>` : ''}${item.status ? `<small class="record-meta">${escapeHtml(item.status)}</small>` : ''}</li>`).join('')}</ul>` : '<p class="empty-state">Nenhum registro disponível.</p>';
    }
    if (route === 'management') await populateSelect('#activity-area', items, 'Selecione uma área');
  } catch (error) {
    content.innerHTML = `<p class="empty-state">Não foi possível carregar esta área. ${escapeHtml(error.message || '')}</p>`;
  }
}

async function loadChecklistView(stations) {
  if (checklistReportMode === 'monthly') return loadMonthlyChecklist(stations);
  return loadDailyChecklist(stations);
}

async function loadOfflineView(target) {
  target.innerHTML='<section class="panel"><h3>Acesso aos projetos</h3><p>O SAHMT requer conexão com o servidor. Não há armazenamento offline nem envio posterior de registros.</p><button class="secondary-button" type="button" data-google-project-access>Verificar acesso Google</button></section>';
  target.querySelector('[data-google-project-access]')?.addEventListener('click',()=>googleAccessPanel?.open());
}

async function readPeoplePushStatus(subjectUid,isCurrent) {
  const {createCommunicationClient}=await import('./communication-client.js');
  if(!isCurrent()||!communicationAdminSession(session))return null;
  const client=createCommunicationClient({isCurrent});
  try{
    const {items}=await client.request('PUSH_TEAM_STATUS',{uids:[subjectUid],includeOtherGroups:true});
    return items?.find(item=>item.uid===subjectUid)?.active??null;
  }finally{client.dispose();}
}

async function preparePeopleAdministration({content,profiles,isCurrent,readPushStatus}) {
    const [{readUserAppUpdates,saveUserPermissions,watchAppInstallations},{latestAppConnection}]=await Promise.all([
      import('./fi-admin-data.js'),import('./app-installation-status.js')
    ]);
    if(!isCurrent())return null;
    const mayEdit=profile=>profile.uid!==session.user.uid&&(can('admin')||
      profile.role!=='administrador_app'&&profile.permissions?.admin!==true&&profile.permissions?.usersManage!==true);
    const renderProfile = (profile,contactInfo='') => {
      const active = profile.active === true && profile.access === true;
      const self = profile.uid === session.user.uid;
      const permissionSummary = Object.keys(profile.permissions || {}).filter((key) => profile.permissions[key] === true).length;
      const editControl = self ? '<span class="record-meta">Perfil atual</span>' : !mayEdit(profile) ? '<span class="record-meta">Edição restrita a administrador</span>' : '<button type="button" class="secondary-button" data-edit-user>Editar</button>';
      const cohort = firstLoginCohortForDisplay(profile.firstLoginCohort);
      const protectedCohort = PROTECTED_FIRST_LOGIN_COHORTS.includes(profile.firstLoginCohort);
      const cohortControl = firstLoginCohortAdminUiEnabled && can('admin') ? `<div class="first-login-cohort-controls"><label>Primeiro login<select data-first-login-cohort="${escapeHtml(profile.uid)}" ${protectedCohort ? 'disabled' : ''}>${FIRST_LOGIN_COHORTS.map((value) => `<option value="${value}" ${cohort === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label>${protectedCohort ? '<small>Classificação protegida; não pode ser reclassificada por este painel.</small>' : `<button type="button" class="secondary-button" data-save-first-login-cohort="${escapeHtml(profile.uid)}">Salvar classificação</button>`}<small data-first-login-cohort-status="${escapeHtml(profile.uid)}">A classificação não altera função, permissões, atividade ou acesso.</small></div>` : '';
      const cohortSummary = firstLoginCohortAdminUiEnabled && can('admin') ? `<small>Primeiro login: ${cohort}${profile.firstLoginCohort ? '' : ' · não classificado'}</small>` : '';
      const fhControl=(can('labelsManage')||(typeof fhLabelsEnabled!=='undefined'&&fhLabelsEnabled&&!session.labelProfileLoaded))&&(typeof operationalRouteActivityAllowed!=='function'||operationalRouteActivityAllowed('labels'))?`<details class="fh-label-permissions" data-fh-profile="${escapeHtml(profile.uid)}"><summary>Permissões de Etiquetas · FH</summary><fieldset><legend>Acesso independente em FH</legend>${[['labelsRead','Consultar etiquetas'],['labelsWrite','Registrar e editar etiquetas'],['labelsManage','Administrar Etiquetas e permissões']].map(([key,title])=>`<label class="permission-option"><input type="checkbox" data-fh-label-permission="${key}" disabled><span>${title}</span></label>`).join('')}</fieldset><button type="button" class="secondary-button" data-save-fh-label-permissions="${escapeHtml(profile.uid)}" disabled>Salvar permissões em FH</button><small role="status" data-fh-permission-status></small></details>`:'';
      const initialStatus=can('admin')?'Aguardando consulta':'Disponível para administradores';
      return `<details class="people-account-actions" data-admin-user-row="${escapeHtml(profile.uid)}"><summary class="people-manage-trigger">Gerenciar usuário</summary>${contactInfo}<dl class="people-pwa-status" aria-live="polite"><div><dt>Última conexão com o PWA</dt><dd data-pwa-last-seen>${initialStatus}</dd></div><div><dt>Versão atual do PWA</dt><dd data-pwa-version>—</dd></div><div><dt>Último acesso pelo navegador</dt><dd data-browser-last-seen>${initialStatus}</dd><dd data-browser-version hidden></dd></div><div><dt>Push</dt><dd data-people-push>${readPushStatus?'Aguardando consulta':'Status indisponível'}</dd></div></dl><p class="record-meta" data-people-connection-status role="status" hidden></p><div><small>${active?'Acesso ativo':'Acesso bloqueado'} · ${permissionSummary} permissões gerais${self?' · sua conta':''}</small>${cohortSummary}</div><div class="admin-user-actions">${editControl}</div><div data-user-editor-slot></div>${!self&&can('admin')?`<div class="scored-control"><small data-scored-status role="status"></small><button type="button" data-scored-participation="${escapeHtml(profile.displayName||profile.email||'este usuário')}" disabled>Participação em atividades pontuadas</button></div>`:''}${cohortControl}${fhControl}</details>`;
    };

    function bind(){
      const stopWatching=[];
      const profilesByUid=new Map(profiles.map(profile=>[profile.uid,profile]));
      content.querySelectorAll('[data-admin-user-row]').forEach(row=>{
        const profile=profilesByUid.get(row.dataset.adminUserRow);
        if(!profile)return;
        const lastSeen=row.querySelector('[data-pwa-last-seen]');
        const version=row.querySelector('[data-pwa-version]');
        const browserLastSeen=row.querySelector('[data-browser-last-seen]');
        const browserVersion=row.querySelector('[data-browser-version]');
        const connectionStatus=row.querySelector('[data-people-connection-status]');
        const push=row.querySelector('[data-people-push]');
        let checkingPush=false;
        if(readPushStatus)row.addEventListener('toggle',async()=>{
          if(!row.open||checkingPush||!isCurrent())return;
          checkingPush=true;
          push.dataset.pushState='unknown';
          push.textContent='Consultando…';
          try{
            const active=await readPushStatus(profile.uid,isCurrent);
            if(!isCurrent())return;
            push.dataset.pushState=active===true?'active':active===false?'inactive':'unknown';
            push.textContent=active===true?'Ativado':active===false?'Não ativado':'Status indisponível';
          }catch{
            if(isCurrent())push.textContent='Status indisponível';
          }finally{checkingPush=false;}
        });
        const card=row.closest('.people-card');
        const canObserve=()=>isCurrent()&&row.isConnected&&row.open&&card?.open&&can('admin');
        let watching=false,stopDevices=null,connectionGeneration=0;
        const stopConnection=()=>{
          watching=false;
          connectionGeneration++;
          stopDevices?.();
          stopDevices=null;
        };
        const refreshConnection=async()=>{
          if(!canObserve()){stopConnection();return;}
          if(watching)return;
          watching=true;
          const ticket=++connectionGeneration,actorUid=session.user.uid;
          const currentConnection=()=>ticket===connectionGeneration&&canObserve()&&session.user.uid===actorUid;
          const showIssue=text=>{
            connectionStatus.textContent=text;
            connectionStatus.hidden=!text;
          };
          const paint=devices=>{
            if(!currentConnection())return;
            const installed=latestAppConnection(devices,deployment.target,'standalone');
            const browser=latestAppConnection(devices,deployment.target,'browser');
            const format=connection=>connection?formatDisplayDateTime(connection.lastSeenAt,{seconds:true}):'Sem conexão registrada';
            lastSeen.textContent=format(installed);
            version.textContent=installed?deviceVersionLabel(installed.device):'—';
            browserLastSeen.textContent=format(browser);
            browserVersion.textContent=browser?'Versão: '+deviceVersionLabel(browser.device):'';
            browserVersion.hidden=!browser;
            showIssue('');
          };
          lastSeen.textContent=browserLastSeen.textContent='Consultando…';
          version.textContent='—';
          browserVersion.hidden=true;
          showIssue('');
          try{
            const {devices}=await readUserAppUpdates(actorUid,profile.uid);
            if(!currentConnection())return;
            paint(devices);
            stopDevices=watchAppInstallations(actorUid,profile.uid,paint,()=>{
              if(!currentConnection())return;
              stopConnection();
              showIssue('Atualização ao vivo indisponível. Feche e reabra o cartão para consultar novamente.');
            });
          }catch{
            if(!currentConnection())return;
            stopConnection();
            if(lastSeen.textContent==='Consultando…')lastSeen.textContent=browserLastSeen.textContent='Consulta indisponível';
            showIssue('Feche e reabra o cartão para consultar novamente.');
          }
        };
        row.addEventListener('toggle',refreshConnection);
        card?.addEventListener('toggle',refreshConnection);
        stopWatching.push(stopConnection);
        const edit=row.querySelector('[data-edit-user]');
        const slot=row.querySelector('[data-user-editor-slot]');
        edit?.addEventListener('click',()=>{
          if(!isCurrent()||!mayEdit(profile)||slot.firstElementChild)return;
          const selectable=userPermissions.filter(([id])=>!GENERAL_READ_PERMISSIONS.includes(id)&&
            (can('admin')||!['admin','usersManage'].includes(id)));
          slot.innerHTML=`<form class="admin-user-form people-permission-form"><fieldset><legend>Permissões SAHMT</legend><div class="permission-grid">${selectable.map(([id,title])=>`<label class="permission-option"><input type="checkbox" name="permission" value="${id}" ${profile.permissions?.[id]===true?'checked':''}><span>${escapeHtml(title)}</span></label>`).join('')}</div></fieldset><div class="admin-user-actions"><button class="primary-button" type="submit">Salvar permissões</button><button class="secondary-button" type="button">Cancelar</button></div><p class="record-meta" role="status"></p></form>`;
          const form=slot.querySelector('form');
          const submit=form.querySelector('[type="submit"]');
          const cancel=form.querySelector('[type="button"]');
          const status=form.querySelector('[role="status"]');
          const options=[...form.querySelectorAll('[name="permission"]')];
          edit.disabled=true;
          options[0]?.focus();
          cancel.addEventListener('click',()=>{
            form.remove();
            edit.disabled=false;
            edit.focus();
          });
          form.addEventListener('submit',async event=>{
            event.preventDefault();
            if(!isCurrent()||!mayEdit(profile)||submit.disabled)return;
            const changes=Object.fromEntries(options.filter(input=>input.checked!==input.defaultChecked)
              .map(input=>[input.value,input.checked]));
            if(!Object.keys(changes).length){cancel.click();return;}
            submit.disabled=cancel.disabled=true;
            options.forEach(input=>{input.disabled=true;});
            status.textContent='Salvando permissões…';
            try{
              await saveUserPermissions(profile.uid,changes,session.user.uid);
              if(isCurrent()){notice='Permissões salvas.';await render();}
            }catch(error){
              if(!isCurrent())return;
              status.textContent=['permission-denied','FI_ADMIN_FORBIDDEN'].includes(error.code)
                ?'Seu perfil não tem autorização para alterar estas permissões.'
                :error.code==='FI_ADMIN_STALE_VERSION'
                ?'O perfil mudou desde a última consulta. Reabra Pessoas e tente novamente.'
                :'Não foi possível salvar as permissões. Confira a conexão e tente novamente.';
            }finally{
              submit.disabled=cancel.disabled=false;
              options.forEach(input=>{input.disabled=false;});
            }
          });
        });
      });
      content.querySelectorAll('[data-fh-profile]').forEach(panel=>{
        const subjectUid=panel.dataset.fhProfile;
        const profile=profilesByUid.get(subjectUid);
        const status=panel.querySelector('[data-fh-permission-status]');
        const button=panel.querySelector('[data-save-fh-label-permissions]');
        const inputs=[...panel.querySelectorAll('[data-fh-label-permission]')];
        let ready=false,busy=false;
        panel.addEventListener('toggle',async()=>{
          if(!panel.open||ready||busy||!isCurrent())return;
          busy=true;status.textContent='Consultando permissões em FH…';
          try{
            const uid=session.user.uid;
            if(!session.labelProfileLoaded){
              const {readLabelModuleProfile}=await import('./data.js');
              if(!isCurrent()||session.user?.uid!==uid||!panel.open)return;
              const labelProfile=await readLabelModuleProfile(uid,{permissionPanel:true});
              if(!isCurrent()||session.user?.uid!==uid)return;
              session={...session,labelProfile,labelProfileLoaded:true,labelProfileError:''};
            }
            if(!can('labelsManage')){status.textContent='Acesso restrito à administração de Etiquetas.';return;}
            const {readLabelModulePermissions}=await import('./fi-admin-data.js');
            if(!isCurrent()||session.user?.uid!==uid||!can('labelsManage')||!panel.open)return;
            const permissions=await readLabelModulePermissions({uid,subjectUid})||{};
            if(!isCurrent()||session.user?.uid!==uid||!can('labelsManage'))return;
            for(const input of inputs){
              input.checked=(permissions[input.dataset.fhLabelPermission]??permissions.admin)===true;
              input.disabled=subjectUid===session.user.uid;
            }
            ready=true;button.disabled=subjectUid===session.user.uid;status.textContent='';
          }catch{if(isCurrent())status.textContent='Permissões indisponíveis. Feche e reabra para tentar novamente.';}
          finally{busy=false;}
        });
        button.addEventListener('click',async()=>{
          if(!ready||busy||!isCurrent()||!can('labelsManage')||subjectUid===session.user.uid)return;
          const actorUid=session.user.uid;
          const permissions=Object.fromEntries(inputs.map(input=>[input.dataset.fhLabelPermission,input.checked]));
          busy=true;button.disabled=true;inputs.forEach(input=>{input.disabled=true;});status.textContent='Salvando somente em FH…';
          try{
            const {saveLabelModulePermissions}=await import('./data.js');
            if(!isCurrent()||!can('labelsManage'))return;
            await saveLabelModulePermissions({...profile,permissions},actorUid);
            if(isCurrent())status.textContent='Permissões salvas em FH.';
          }catch{if(isCurrent())status.textContent='Não foi possível salvar no FH. Confira o acesso e tente novamente.';}
          finally{busy=false;button.disabled=false;inputs.forEach(input=>{input.disabled=false;});}
        });
      });
      content.querySelectorAll('[data-save-first-login-cohort]').forEach((button) => button.addEventListener('click', async () => {
        if (!isCurrent() || !firstLoginCohortAdminUiEnabled || !can('admin')) return;
        const row = button.closest('[data-admin-user-row]');
        const select = row?.querySelector('[data-first-login-cohort]');
        const cohortStatus = row?.querySelector('[data-first-login-cohort-status]');
        const targetUid = button.dataset.saveFirstLoginCohort;
        const reviewerUid = session.user?.uid;
        if (!select || !cohortStatus || !targetUid || !reviewerUid) return;
        button.disabled = true;
        cohortStatus.textContent = 'Salvando classificação…';
        try {
          const {setFirstLoginCohort} = await import('./fi-admin-data.js');
          const result = await setFirstLoginCohort(targetUid, select.value);
          if (!isCurrent() || session.user?.uid !== reviewerUid) return;
          cohortStatus.textContent = result.changed ? `Classificação ${result.firstLoginCohort} salva. Nenhuma permissão foi alterada.` : 'A classificação já estava atualizada.';
          button.disabled = false;
        } catch (error) {
          if (!isCurrent() || session.user?.uid !== reviewerUid) return;
          cohortStatus.textContent = error.code === 'permission-denied'
            ? 'O Firestore recusou a alteração. Somente administrador autorizado pode classificar.'
            : 'Não foi possível salvar a classificação. Confira o perfil e tente novamente.';
          button.disabled = false;
        }
      }));
      return ()=>stopWatching.forEach(stop=>stop());
    }
    return {renderProfile,bind};
}

async function loadDailyChecklist(stations, suppliedDay, suppliedResult = null, scope = null) {
  const content = document.querySelector('#module-content');
  if (!content) return;
  const day = suppliedDay || document.querySelector('#checklist-report-day')?.value || todayInputValue();
  const dayMode = checklistDayMode(day, todayInputValue());
  if (dayMode === 'invalid') return;
  if (dayMode === 'future') {
    content.innerHTML = '<p class="empty-state">Não é possível consultar um Checklist futuro.</p>';
    return;
  }
  const applicableStations = stations.filter((station) => stationIsInDateRange(station, day));
  const writableStations = applicableStations.filter((station) => stationIsValidOn(station, day));
  if (!suppliedResult) return startReportLive('checklist', {suppliedDay: day});
  if (!reportScopeCurrent(scope)) return;
  try {
    const uid = scope.uid;
    const result = suppliedResult;
    const records = result.records;
    const fingerprint = reportFingerprint({day, stations, records, priorRecords: result.priorRecords});
    const previousFingerprint = checklistReportContext?.fingerprint;
    if (previousFingerprint && previousFingerprint !== fingerprint) invalidateChecklistSignature('O relatório mudou. Revise os dados antes de enviar para validação.');
    const latestByStation = new Map();
    for (const record of records) if (!latestByStation.has(record.stationId)) latestByStation.set(record.stationId, record);
    const priorByStation = new Map();
    for (const record of result.priorRecords || []) if (!priorByStation.has(record.stationId)) priorByStation.set(record.stationId, record);
    const conferenceReadiness = checklistConferenceReadiness(day, applicableStations, records);
    checklistReportContext = {day, stations: applicableStations, latestByStation, priorByStation, fingerprint, scopeKey: scope.key,
      conferenceComplete: conferenceReadiness.ready,started:records.some(r=>r.date===day&&!r.inherited)};
    checklistReportContext.localConferenceComplete = (isOfflineRuntimeForced() || !navigator.onLine) && localChecklistConferenceReady({day, today: todayInputValue(), stations: applicableStations, records, profile: checklistIdentityProfile(), rotation: checklistRotationLive?.key === scope.key ? checklistRotationLive.rotation : null, incomplete: result.historyIncomplete || result.truncated});
    const summary = summarizeChecklistDay(day, todayInputValue(), applicableStations, records);
    const resolvedRecordFor = (station) => resolveChecklistDayRecord(station, latestByStation.get(station.id), priorByStation.get(station.id), day, todayInputValue());
    const displayStations = sortChecklistStationsForDisplay(stations, resolvedRecordFor)
      .sort((left, right) => Number(right.active === true) - Number(left.active === true));
    const cards = displayStations.map((station) => {
      const record = resolvedRecordFor(station);
      const stationStateClass = station.active !== true ? 'inactive' : result.recordsUnavailable && !record ? 'unavailable' : record?.condition === 'SIM' ? 'complete' : record?.condition === 'NAO' ? 'nonconforming' : 'pending';
      const note = record?.inherited ? `<small>Não conformidade herdada de ${escapeHtml(formatRecordDate(record.date))}: ${escapeHtml(record.occurrence || '')}</small>` : record?.occurrence ? `<small>${escapeHtml(record.occurrence)}</small>` : '';
      const recordedAt = record?.createdAt ? `<small>Último registro: ${escapeHtml(interactionDateTime(record.createdAt))}</small>` : '';
      const action = '';
      const pending = result.recordsUnavailable && !record ? '<small class="record-meta">Registros do dia ainda indisponíveis</small>' : record?.provisionalShared ? '<small class="record-meta channel-provisional-status">Compartilhado · confirmação pendente</small>' : record?.pendingSync ? '<small class="record-meta">Aguardando sincronização</small>' : record?.syncFailed ? `<small class="sync-error">Falha ao sincronizar: ${escapeHtml(record.syncError || 'revise as permissões e tente novamente')}</small>` : '';
      return `<article class="checklist-station checklist-station-${stationStateClass}" data-checklist-station="${escapeHtml(station.id)}" tabindex="-1"><div><button class="checklist-station-select" type="button" ${station.active===true&&!result.recordsUnavailable?'data-progress-color="'+(!record||record.inherited?'red':record.provisionalShared||record.pendingSync||record.syncFailed||record.condition!=='SIM'?'yellow':'green')+'" ':''}data-checklist-select="${escapeHtml(station.id)}" aria-label="Selecionar estação ${escapeHtml(station.name || station.id)}" aria-pressed="false">${checklistArsenalFunction(station) ? `<span class="checklist-arsenal-function">${escapeHtml(checklistArsenalFunction(station))}</span>` : ''}<span>${escapeHtml(checklistArsenalButtonLabel(station))}</span></button>${recordedAt}${note}${pending}</div>${action}</article>`;
    }).join('');
    const summaryCards = '';
    const stationGrid = cards ? `<section class="checklist-station-grid" aria-label="Estações do Checklist">${cards}</section>` : '<p class="empty-state">Nenhuma estação vigente está cadastrada para esta data.</p>';
    const pendingChecklistWrites = records.some((record) => record.pendingSync || record.pendingFirestore || record.syncFailed || record.syncConflict || record.hasPendingWrites);
    const signatureUnavailableReason = pendingChecklistWrites
      ? 'Resolva as respostas locais pendentes antes da assinatura.'
      : result.stale
        ? 'Assinaturas exigem conferência online do relatório.'
        : !conferenceReadiness.ready
          ? `Falta checar ${conferenceReadiness.missing} arsenal(is) ativo(s) hoje para liberar a conferência.`
        : !applicableStations.length
          ? 'Cadastre ao menos uma estação vigente antes de revisar o relatório.'
          : '';
    const canPrepareSignature = dayMode === 'today' && applicableStations.length > 0 && conferenceReadiness.ready && !pendingChecklistWrites && !result.historyIncomplete && !result.truncated;
    const byDemand = checklistReportByDemand(day, scope);
    const signatureMarkup = `<footer class="checklist-confirmation-footer"><div class="checklist-rotation-summary"><span>ESCALADO</span><strong id="checklist-rotation-name"${byDemand ? ' class="checklist-rotation-name--by-demand"' : ''} role="status" aria-live="polite">${byDemand ? checklistByDemandLabel : 'Consultando escala…'}</strong></div><div class="checklist-confirmation-actions"><button class="secondary-button checklist-confirmation-button" id="checklist-signature-prepare" type="button" disabled><span>CONFERÊNCIA DO PRECEPTOR</span><strong id="checklist-conference-signer" hidden></strong></button></div></footer><div class="checklist-scoring-retry"><button class="secondary-button" id="checklist-retry-scoring" type="button" hidden>Reprocessar pontuação</button><small id="checklist-retry-scoring-status" role="status"></small></div><dialog class="checklist-confirmation-dialog" id="checklist-confirmation-dialog" aria-labelledby="checklist-confirmation-title"><header><h3 id="checklist-confirmation-title" tabindex="-1">CONFERÊNCIA DO PRECEPTOR</h3></header><p class="checklist-preceptor-name"><strong id="checklist-preceptor-name"></strong></p><p id="checklist-signature-status" class="record-meta" role="status" aria-live="polite">${signatureUnavailableReason}</p><div id="checklist-signature-preview"></div><footer class="checklist-confirmation-dialog__footer"><form method="dialog"><button class="secondary-button" type="submit">VOLTAR</button></form></footer></dialog>`;
    reconcileReportMarkup(content, `<div class="checklist-daily-layout"><div class="checklist-daily-notices">${result.recordsUnavailable ? '<p class="sync-state">Arsenais salvos neste aparelho. Os registros deste dia ainda não estão disponíveis; a conferência aguarda validação.</p>' : result.stale ? '<p class="sync-state">Sem conexão: exibindo os registros salvos neste aparelho.</p>' : ''}${result.historyIncomplete && !result.recordsUnavailable ? '<p class="sync-state">Sem conexão: o catálogo mudou desde a última consulta; algumas heranças podem estar ausentes.</p>' : ''}${dayMode === 'history' ? '<p class="sync-state">Data histórica: consulta somente; registros são feitos no Checklist de hoje.</p>' : ''}${summaryCards}</div>${stationGrid}${signatureMarkup}</div>`, {preserveSelectors: ['#checklist-confirmation-dialog[open]']});
    content.querySelectorAll('[data-checklist-select]').forEach((button) => button.onclick = () => {
      if (!reportScopeCurrent(scope)) return;
      const station = displayStations.find((item) => item.id === button.dataset.checklistSelect);
      if (station) showChecklistStationBanner(station, resolvedRecordFor(station), day, stations, {fromQr: false});
    });
    const prepareSignature = content.querySelector('#checklist-signature-prepare');
    const confirmationDialog = content.querySelector('#checklist-confirmation-dialog');
    confirmationDialog.onclose = () => {
      confirmationDialog._checklistSignatureRequest = null;
      updateChecklistResponsibilityUI();
    };
    updateChecklistResponsibilityUI();
    if (prepareSignature) prepareSignature.title = signatureUnavailableReason || (dayMode !== 'today' ? 'Consulta histórica: a confirmação é feita no dia atual.' : '');
    const retryScoring = content.querySelector('#checklist-retry-scoring');
    if (retryScoring) retryScoring.onclick = async () => {
      const conference = checklistConferenceLive;
      if (!reportScopeCurrent(scope) || conference?.key !== scope.key || !conference.confirmation?.canRetry || retryScoring.disabled) return;
      const status = content.querySelector('#checklist-retry-scoring-status');
      retryScoring.disabled = true;
      status.textContent = 'Reprocessando a pontuação…';
      try {
        const {dispatchFgScience} = await import('./fg-science-dispatch.js');
        const result = await dispatchFgScience({day, uid});
        if (reportScopeCurrent(scope) && retryScoring.isConnected) status.textContent =
          result === 'VALIDATED' || result === 'DUPLICATE' ? 'Apuração concluída. Confira o extrato de pontos.' :
          result === 'NEEDS_REVIEW' || result === 'REJECTED' ? 'A conferência precisa de revisão.' :
          'A pontuação ainda está pendente. Tente novamente ou solicite revisão à administração.';
      } catch {
        if (reportScopeCurrent(scope) && retryScoring.isConnected) status.textContent = 'Não foi possível consultar a apuração. Tente novamente.';
      } finally {
        if (retryScoring.isConnected) retryScoring.disabled = false;
      }
    };
    const prepareChecklistConfirmation = async (alternateAccepted = false) => {
      if(checklistScienceDeadlinePassed(scope)){updateChecklistResponsibilityUI();return;}
      if (!canPrepareSignature || !checklistConferenceCanOpen(scope) || !checklistSignatureCurrent(scope, fingerprint)) return;
      const signerName = checklistIdentityProfile()?.displayName || '';
      content.querySelector('#checklist-preceptor-name').textContent = signerName || 'Nome de perfil indisponível';
      if (!confirmationDialog.open) confirmationDialog.showModal();
      content.querySelector('#checklist-confirmation-title')?.focus({preventScroll: true});
      const status = content.querySelector('#checklist-signature-status');
      const previewTarget = content.querySelector('#checklist-signature-preview');
      const close = confirmationDialog.querySelector('form[method=dialog] button');
      close.textContent = 'VOLTAR';
      previewTarget.replaceChildren();
      const previewToken = confirmationDialog._checklistSignatureRequest = {};
      const signatureErrorMessage = (error, fallback) => /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload/i.test(error?.message || '')
        ? 'Não foi possível carregar a conferência. Feche e reabra o app, mantendo sua conta e seus registros, e tente novamente.'
        : error?.message || fallback;
      const previewCurrent = () => confirmationDialog._checklistSignatureRequest === previewToken && confirmationDialog.open && confirmationDialog.isConnected && document.querySelector('#checklist-confirmation-dialog') === confirmationDialog && reportScopeCurrent(scope) && checklistReportContext?.fingerprint === fingerprint;
      prepareSignature.disabled = true;
      status.textContent = 'Preparando a conferência…';
      try {
        if (!signerName.trim()) throw new Error('Seu perfil precisa de um nome para registrar a conferência.');
        if (fgChecklistEnabled) {
          const {prepareFgConference} = await import('./fg-science-dispatch.js');
          const eligibility = await prepareFgConference({day, uid});
          if (!previewCurrent() || !checklistSignatureCurrent(scope, fingerprint)) return;
          if (eligibility === 'FG_CONFERENCE_WAIT' || (eligibility === 'FG_CONFERENCE_ALTERNATE' && !alternateAccepted)) {
            const notice = document.createElement('div');
            notice.className = 'checklist-conference-advisory';
            close.textContent = 'FECHAR';
            const message = document.createElement('p');
            message.textContent = 'Você poderia realizar esse checklist e atribuir a pontuação correspondente? Talvez uma lembrança prévia ao colega, reforçando a importância do checklist e de suas responsabilidades, também possa ajudá-lo a ficar mais atento e comprometido com essa rotina.';
            notice.append(message);
            if (eligibility === 'FG_CONFERENCE_ALTERNATE') {
              const proceed = document.createElement('button');
              proceed.className = 'primary-button';
              proceed.type = 'button';
              proceed.textContent = 'Continuar para a conferência';
              proceed.addEventListener('click', () => void prepareChecklistConfirmation(true), {once: true});
              notice.append(proceed);
              status.textContent = '';
            } else {
              status.textContent = 'Até o horário limite publicado (Brasília), somente o escalado pode assinar.';
            }
            previewTarget.append(notice);
            return;
          }
          if (eligibility !== 'FG_CONFERENCE_SCHEDULED' && eligibility !== 'FG_CONFERENCE_ALTERNATE') {
            throw new Error('Não foi possível confirmar quem pode assinar. Feche e reabra a conferência.');
          }
        }
        // The Checklist already loaded and precached data.js. Do not depend on
        // another late chunk that may have disappeared after a Pages release.
        const {previewChecklistSignatureRequest: getChecklistSignaturePreview, createChecklistSignatureRequest: signChecklistReport} = await import('./data.js');
        if (!checklistSignatureCurrent(scope, fingerprint)) return;
        const preview = await getChecklistSignaturePreview({day, stations: applicableStations, records, uid});
        if (!previewCurrent()) return;
        if (!checklistSignatureCurrent(scope, fingerprint)) { invalidateChecklistSignature('O relatório mudou durante a conferência. Revise novamente.'); return; }
        if (preview.requestId === day && preview.signerName) {
          checklistConferenceLive = {key: scope.key, ready: true, fromCache: false, hasPendingWrites: false,
            confirmation: {signerName: preview.signerName, kind: 'recorded', validated: preview.requestStatus === 'VALIDATED'}};
          updateChecklistResponsibilityUI();
          return;
        }
        if (preview.requestStatus === 'PENDING_VALIDATION') {
          previewTarget.innerHTML = '<p class="sync-state">Sua conferência já está registrada. A apuração da pontuação aguarda validação.</p>';
          status.textContent = 'Conferência registrada; pontuação em apuração.';
          prepareSignature.disabled = true;
          return;
        }
        if (['VALIDATED', 'DUPLICATE'].includes(preview.requestStatus)) {
          previewTarget.innerHTML = '<p class="sync-state">Esta revisão já foi conferida. Consulte o registro e a pontuação apurada.</p>';
          status.textContent = 'Conferência validada.';
          prepareSignature.disabled = true;
          return;
        }
        if (['REJECTED', 'STALE', 'NEEDS_REVIEW'].includes(preview.requestStatus)) {
          previewTarget.innerHTML = `<p class="sync-state">O pedido anterior não foi validado. ${escapeHtml(preview.validationMessage || 'Confira o relatório e os dados atuais.')} Atualize antes de criar outro pedido.</p>`;
          status.textContent = 'Pedido anterior requer revisão.';
          prepareSignature.disabled = true;
          return;
        }
        previewTarget.innerHTML = '<div class="checklist-signature-review"><button class="primary-button" type="button" id="checklist-signature-confirm"><strong class="checklist-signature-cta">clique aqui para confirmar</strong><span class="checklist-confirmation-detail">Arsenais ativos conferidos, e situações não conformes encaminhadas</span></button></div>';
        status.textContent = '';
        const confirm = previewTarget.querySelector('#checklist-signature-confirm');
        let submitting = false;
        confirm.addEventListener('click', async () => {
          if (submitting || !previewCurrent() || !checklistSignatureCurrent(scope, fingerprint)) return;
          if (checklistIdentityProfile()?.displayName !== signerName) {
            invalidateChecklistSignature('Seu perfil mudou. Reabra a conferência para confirmar sua identificação.');
            return;
          }
          submitting = true;
          confirm.disabled = true;
          status.textContent = 'Registrando a conferência…';
          try {
            if (!previewCurrent() || !checklistSignatureCurrent(scope, fingerprint)) return;
            if (checklistIdentityProfile()?.displayName !== signerName) {
              invalidateChecklistSignature('Seu perfil mudou. Reabra a conferência para confirmar sua identificação.');
              return;
            }
            const rotation = checklistConferenceRotation(scope);
            if (!rotation) {
              invalidateChecklistSignature('Aguarde a confirmação do escalado antes de registrar a conferência.');
              return;
            }
            // The explicit confirmation keeps the existing acknowledgement contract and server-side scoring.
            const result = await signChecklistReport({day, revision: preview.revision, declaration: true, uid,
              signerName, signerSigla: checklistIdentityProfile()?.sigla || '', rotationSigla: rotation.sigla, rotationPosition: rotation.position});
            if(typeof invalidateSection==='function'&&result.signerUid===uid){
              invalidateSection('scheduled');
            }
            if(typeof fgChecklistEnabled!=='undefined'&&fgChecklistEnabled&&result.signerUid===uid&&result.status==='PENDING_VALIDATION'){
              void import('./fg-science-dispatch.js').then(({dispatchFgScience})=>dispatchFgScience({day,uid})).catch(()=>{});
            }
            await removeOperationalDraft(uid, 'checklists', 'conference:' + day); checklistLocalIntent = null;
            pendingSyncBanner.confirmed(uid, 'conference:' + day);void updateOutboxStatus();
            if (!previewCurrent()) return;
            const sigla = String(result.signerSigla || '').trim().toUpperCase();
            checklistConferenceLive = {key: scope.key, ready: true, fromCache: false, hasPendingWrites: false,
              confirmation: {signerName: result.signerName, kind: sigla && rotation?.sigla ? (sigla === rotation.sigla ? 'scheduled' : 'alternate') : 'recorded', validated: result.status === 'VALIDATED', pending: result.status === 'PENDING_VALIDATION', canRetry: result.signerUid === uid}};
            status.textContent = 'Conferência registrada por ' + result.signerName + '.';
            confirmationDialog.close();
            updateChecklistResponsibilityUI();
            if(result.signerUid===uid){
              invalidateSection('scheduled');
              window.dispatchEvent(new CustomEvent('sahmt-ane-confirmed',{detail:{id:'checklist-'+day}}));
            }
            await loadDailyChecklist(stations, day);
          } catch (error) {
            if (!previewCurrent()) return;
            status.textContent = signatureErrorMessage(error, 'Não foi possível registrar a conferência. Atualize o relatório e tente novamente.');
            submitting = false;
            confirm.disabled = !checklistSignatureCurrent(scope, fingerprint);
            prepareSignature.disabled = !canPrepareSignature || !checklistSignatureCurrent(scope, fingerprint);
          }
        });
      } catch (error) {
        if (!previewCurrent()) return;
        status.textContent = signatureErrorMessage(error, 'Não foi possível conferir a revisão do relatório.');
      } finally {
        if (previewCurrent()) {
          const disabled = !canPrepareSignature || !checklistSignatureCurrent(scope, fingerprint);
          if (prepareSignature.isConnected) prepareSignature.disabled = disabled;
        }
      }
    };
    if (prepareSignature) prepareSignature.onclick = () => prepareChecklistConfirmation();
  } catch (error) {
    if (!reportScopeCurrent(scope)) return;
    content.innerHTML = `<p class="empty-state">Não foi possível carregar o checklist. ${escapeHtml(error.message || '')}</p>`;
  }
}

function revealChecklistStation(station, day, stations, latestRecord = undefined) {
  const record = checklistReportContext?.day === day
    ? resolveChecklistDayRecord(station, latestRecord === undefined ? checklistReportContext.latestByStation.get(station.id) : latestRecord,
      latestRecord === undefined ? checklistReportContext.priorByStation.get(station.id) : null, day, todayInputValue())
    : latestRecord ? resolveChecklistDayRecord(station, latestRecord.date === day ? latestRecord : null,
      latestRecord.date === day ? null : latestRecord, day, todayInputValue()) : null;
  showChecklistStationBanner(station, record, day, stations, {fromQr: true});
}

async function readChecklistStationLatestRecord(stationId, day, {isCurrent} = {}) {
  const {getLatestChecklistRecordForStation} = await import('./data.js');
  if (isCurrent && !isCurrent()) return null;
  return getLatestChecklistRecordForStation(stationId, day, {uid: session.user?.uid, isCurrent});
}

function ensureChecklistDailyReportOpen(day) {
  checklistReportMode = 'daily';
  checklistReportOpen = true;
  const reportDay = document.querySelector('#checklist-report-day');
  if (reportDay) reportDay.value = day;
  const dayControl = document.querySelector('#checklist-day-control');
  const monthControl = document.querySelector('#checklist-month-control');
  if (dayControl) dayControl.hidden = false;
  if (monthControl) monthControl.hidden = true;
  const dialog = document.querySelector('#checklist-report-dialog');
  if (dialog && !dialog.open) dialog.showModal();
}

function showChecklistStationBanner(station, record, day, stations, {fromQr = false} = {}) {
  const dialog = document.querySelector('#checklist-station-dialog');
  const title = document.querySelector('#checklist-station-title');
  const result = document.querySelector('#checklist-station-result');
  const actions = document.querySelector('#checklist-station-actions');
  const responses = document.querySelector('#checklist-station-responses');
  const controls = document.querySelector('#checklist-station-controls');
  const checker = document.querySelector('#checklist-station-checker');
  const status = document.querySelector('#checklist-station-status');
  if (!dialog || !result || !actions || !responses || !controls || !checker || !status) return;
  const active = station.active === true;
  const dayIsToday = checklistDayMode(day, todayInputValue()) === 'today';
  const canWriteToday = can('checklistWrite') && dayIsToday && active && stationIsValidOn(station, day);
  const canManage = can('checklistManage');
  const canEditTitle = canEditChecklistStationTitle(session.user, checklistIdentityProfile());
  const showAnswers = canWriteToday && (fromQr || canManage);
  dialog.dataset.manualChecklist = showAnswers ? 'true' : 'false';
  const resultLabel = !active ? 'Inativo' : record?.condition === 'SIM' ? 'Conforme' : record?.condition === 'NAO' ? 'Não conforme' : 'Pendente de checagem';
  const updateTitleDisplay = () => {
    const label = checklistArsenalFunction(station);
    if (title) title.textContent = `${label ? `${label} · ` : ''}${station.name || station.id || 'Checklist da estação'}`;
  };
  updateTitleDisplay();
  const checkerSummary = checklistCheckerSummary(record, {uid: session.user?.uid, profileName: checklistIdentityProfile()?.displayName, authName: session.user?.displayName});
  const checkerMarkup = checkerSummary ? `<div class="checklist-station-checker-summary"><span>${checkerSummary.pending ? 'Checagem local' : 'Última checagem'}</span><strong data-checklist-checker-name>${escapeHtml(checkerSummary.name || 'Nome não disponível')}</strong><small>${checkerSummary.pending ? 'Horário local: ' : ''}${escapeHtml(checkerSummary.dateTime || 'Data e hora não disponíveis')}</small>${checkerSummary.pending ? `<small>${record?.provisionalShared ? 'Compartilhado · confirmação pendente' : checkerSummary.failed ? 'Falha na sincronização' : 'Aguardando sincronização'}</small>` : ''}</div>` : '';
  const inherited = record?.inherited ? `<small>Não conformidade herdada de ${escapeHtml(formatRecordDate(record.date))}.</small>` : '';
  const occurrence = record?.occurrence ? `<div class="checklist-station-justification"><strong>Justificativa</strong><p>${escapeHtml(record.occurrence)}</p></div>` : '';
  const activeLabel = active ? 'Arsenal ativo' : 'Arsenal inativo';
  const maintenanceFields = [['preventiveAnnual', 'Preventiva Anual'], ['electricalAnnual', 'Elétrica Anual'], ['calibrationSemiannual', station.maintenanceCalibrationPeriod === 'annual' ? 'Calibração Anual' : 'Calibração Semestral']];
  const maintenance = normalizeChecklistMaintenance(station.maintenance);
  const overdueMaintenance = checklistMaintenanceOverdue(maintenance, todayInputValue(), station.maintenanceReportedOverdue);
  result.innerHTML = `<div class="checklist-station-result__heading checklist-station-result--${!active ? 'inactive' : record?.condition === 'SIM' ? 'complete' : record?.condition === 'NAO' ? 'nonconforming' : active ? 'pending' : 'inactive'}"><span>Situação atual do arsenal</span><strong>${resultLabel}</strong><span>${activeLabel}</span><span class="checklist-maintenance-alert" data-checklist-maintenance-alert ${Object.values(overdueMaintenance).some(Boolean) ? '' : 'hidden'}>MANUTENÇÃO EM ATRASO</span></div>`;
  const answerMarkup = showAnswers ? `<div class="checklist-station-response"><div class="checklist-station-response-options"><button class="checklist-answer-button checklist-answer-button--yes" type="button" data-checklist-banner-answer="SIM">Conforme</button><button class="checklist-answer-button checklist-answer-button--no" type="button" data-checklist-banner-answer="NAO">Não Conforme</button></div><label class="checklist-station-justification" data-checklist-justification hidden>Justificativa<textarea id="checklist-station-occurrence" rows="3" maxlength="500" placeholder="Descreva a não conformidade"></textarea></label><button class="primary-button" type="button" data-checklist-banner-save hidden>Salvar checklist</button></div>` : '';
  const maintenanceMarkup = `<section class="checklist-station-block checklist-maintenance" aria-labelledby="checklist-maintenance-title"><h4 id="checklist-maintenance-title">Manutenção deste Equipamento</h4>${maintenanceFields.map(([key, label]) => `<label class="checklist-maintenance-date${overdueMaintenance[key] ? ' is-overdue' : ''}" data-checklist-maintenance-row="${key}"><span>${label}<small data-checklist-maintenance-reported="${key}" ${station.maintenanceReportedOverdue?.includes(key) ? '' : 'hidden'}>Em atraso no plano</small></span><input type="${checklistMaintenanceInputType(maintenance[key])}" data-checklist-maintenance-date="${key}" value="${escapeHtml(maintenance[key])}" disabled></label>`).join('')}${canManage ? '<button class="secondary-button" type="button" data-checklist-maintenance-edit>Editar Manutenção</button><button class="primary-button" type="button" data-checklist-maintenance-save hidden>Salvar Manutenção</button>' : ''}</section>`;
  const managementMarkup = canManage ? `<section class="checklist-station-block checklist-admin-actions" aria-label="Administração do arsenal"><button class="secondary-button" type="button" data-checklist-station-active="true" ${active ? 'disabled' : ''}>Ativar Arsenal</button><button class="secondary-button" type="button" data-checklist-station-active="false" ${!active ? 'disabled' : ''}>Desativar Arsenal</button></section>` : '';
  responses.innerHTML = answerMarkup;
  checker.innerHTML = `${inherited}${occurrence}${!record?.occurrence && record?.condition === 'NAO' ? '<p>Justificativa não informada neste registro.</p>' : ''}<p class="checklist-station-commitment" ${record?.condition === 'NAO' ? '' : 'hidden'}>${escapeHtml(CHECKLIST_NONCONFORMING_COMMITMENT)}</p>${checkerMarkup}`;
  const titleMarkup = canEditTitle ? `<section class="checklist-station-block checklist-title-editor" aria-label="Título do arsenal"><label>Título do arsenal<input type="text" data-checklist-title-input value="${escapeHtml(checklistArsenalFunction(station))}" maxlength="120" disabled></label><button class="secondary-button" type="button" data-checklist-title-edit>Editar título</button><button class="primary-button" type="button" data-checklist-title-save hidden>Salvar título</button></section>` : '';
  controls.innerHTML = `${titleMarkup}${maintenanceMarkup}${managementMarkup}`;
  const maintenanceUid = session.user?.uid;
  const maintenanceBannerToken = {};
  dialog.checklistStationBannerToken = maintenanceBannerToken;
  const maintenanceBannerCurrent = () => dialog.open && currentRoute() === 'checklist' && document.querySelector('#checklist-station-dialog') === dialog && dialog.checklistStationBannerToken === maintenanceBannerToken && session.user?.uid === maintenanceUid;
  const maintenanceBannerWritable = () => maintenanceBannerCurrent() && can('checklistManage');
  const titleBannerWritable = () => maintenanceBannerCurrent() && canEditChecklistStationTitle(session.user, checklistIdentityProfile());
  const titleInput = actions.querySelector('[data-checklist-title-input]');
  const titleSave = actions.querySelector('[data-checklist-title-save]');
  actions.querySelector('[data-checklist-title-edit]')?.addEventListener('click', () => {
    if (!titleBannerWritable()) return;
    titleInput.disabled = false;
    titleSave.hidden = false;
    titleInput.focus();
  });
  titleSave?.addEventListener('click', async () => {
    if (!titleBannerWritable()) return;
    const value = titleInput.value;
    titleSave.disabled = true;
    status.textContent = 'Salvando título…';
    try {
      const {saveChecklistStationTitle} = await import('./data.js');
      if (!titleBannerWritable()) return;
      const saved = await saveChecklistStationTitle(station.id, value, maintenanceUid);
      if (!titleBannerWritable()) return;
      station.functionLabel = saved.functionLabel;
      const listedStation = stations.find(item => item.id === station.id);
      if (listedStation) listedStation.functionLabel = saved.functionLabel;
      titleInput.value = saved.functionLabel;
      titleInput.disabled = true;
      titleSave.hidden = true;
      updateTitleDisplay();
      status.textContent = 'Título salvo.';
      await loadDailyChecklist(stations, day);
    } catch (error) {
      if (titleBannerWritable()) status.textContent = error.code === 'permission-denied' ? 'Seu e-mail não tem permissão ou as regras de edição de títulos ainda não foram publicadas.' : error.message || 'Não foi possível salvar o título.';
    } finally {
      if (titleBannerWritable()) titleSave.disabled = false;
    }
  });
  const checklistBannerWritable = () => canWriteToday && checklistDayMode(day, todayInputValue()) === 'today' && maintenanceBannerCurrent() && can('checklistWrite') && (fromQr || (maintenanceBannerWritable() && dialog.dataset.manualChecklist === 'true'));
  const draftId = day + ':' + station.id;
  const localTextarea = actions.querySelector('#checklist-station-occurrence');
  if (localTextarea && canWriteToday) {
    let typed = false;
    localTextarea.addEventListener('input', () => {
      typed = true;
      if (checklistBannerWritable()) void saveOperationalDraft(maintenanceUid, 'checklists', draftId, {occurrence: localTextarea.value, day, stationId: station.id}).catch(() => {status.textContent = 'Não foi possível preservar o rascunho neste aparelho.';});
    });
    void readOperationalDraft(maintenanceUid, 'checklists', draftId).then(draft => {
      if (!draft?.fields?.occurrence || typed || !checklistBannerWritable()) return;
      localTextarea.value = draft.fields.occurrence;
      actions.querySelector('[data-checklist-justification]').hidden = false;
      actions.querySelector('[data-checklist-banner-save]').hidden = false;
      status.textContent = 'Rascunho de não conformidade recuperado deste aparelho. Confira antes de salvar.';
    }).catch(() => {});
  }
  const maintenanceInputs = maintenanceFields.map(([key]) => actions.querySelector(`[data-checklist-maintenance-date="${key}"]`));
  const maintenanceSave = actions.querySelector('[data-checklist-maintenance-save]');
  const updateMaintenanceDisplay = () => {
    const dates = normalizeChecklistMaintenance(station.maintenance);
    const overdue = checklistMaintenanceOverdue(dates, todayInputValue(), station.maintenanceReportedOverdue);
    const alert = result.querySelector('[data-checklist-maintenance-alert]');
    if (alert) alert.hidden = !Object.values(overdue).some(Boolean);
    maintenanceFields.forEach(([key], index) => {
      maintenanceInputs[index].type = checklistMaintenanceInputType(dates[key]);
      maintenanceInputs[index].value = dates[key];
      maintenanceInputs[index].disabled = true;
      actions.querySelector(`[data-checklist-maintenance-row="${key}"]`)?.classList.toggle('is-overdue', overdue[key]);
      const reported = actions.querySelector(`[data-checklist-maintenance-reported="${key}"]`);
      if (reported) reported.hidden = !station.maintenanceReportedOverdue?.includes(key);
    });
  };
  actions.querySelector('[data-checklist-maintenance-edit]')?.addEventListener('click', () => {
    if (!maintenanceBannerWritable()) return;
    maintenanceInputs.forEach((input) => { input.disabled = false; });
    maintenanceSave.hidden = false;
    maintenanceInputs[0]?.focus();
  });
  maintenanceSave?.addEventListener('click', async () => {
    if (!maintenanceBannerWritable()) return;
    const maintenanceValue = Object.fromEntries(maintenanceFields.map(([key], index) => [key, maintenanceInputs[index].value]));
    maintenanceSave.disabled = true;
    status.textContent = 'Salvando manutenção…';
    try {
      const {saveChecklistStationMaintenance} = await import('./data.js');
      if (!maintenanceBannerWritable()) return;
      const saved = await saveChecklistStationMaintenance(station.id, maintenanceValue, maintenanceUid);
      if (!maintenanceBannerWritable()) return;
      station.maintenance = saved.maintenance;
      station.maintenanceReportedOverdue = saved.maintenanceReportedOverdue;
      updateMaintenanceDisplay();
      maintenanceSave.hidden = true;
      status.textContent = 'Manutenção salva.';
    } catch (error) {
      if (maintenanceBannerWritable()) status.textContent = error.code === 'permission-denied' ? 'Não foi possível salvar: confira a permissão administrativa e a publicação das regras do Firestore.' : error.message || 'Não foi possível salvar a manutenção.';
    } finally {
      if (maintenanceBannerWritable()) maintenanceSave.disabled = false;
    }
  });
  status.textContent = !dayIsToday ? 'Data histórica: consulta somente; alterações são feitas no Checklist de hoje.' : !active ? 'Arsenal inativo.' : '';
  const saveAnswer = async (condition) => {
    if (!checklistBannerWritable()) return;
    const textarea = actions.querySelector('#checklist-station-occurrence');
    const saveButton = actions.querySelector('[data-checklist-banner-save]');
    if (condition === 'NAO' && !textarea?.value.trim()) {
      status.textContent = 'Informe a justificativa antes de salvar a não conformidade.';
      textarea?.focus();
      return;
    }
    const answerButtons = actions.querySelectorAll('[data-checklist-banner-answer]');
    answerButtons.forEach((button) => { button.disabled = true; });
    if (saveButton) saveButton.disabled = true;
    status.textContent = 'Salvando checklist…';
    const outcome = await saveChecklistAnswer(station.id, condition, day, textarea?.value || '', {uid: maintenanceUid, isCurrent: checklistBannerWritable});
    if (!checklistBannerWritable()) return;
    if (!outcome.ok) {
      status.textContent = outcome.message;
      answerButtons.forEach((button) => { button.disabled = false; });
      if (saveButton) saveButton.disabled = false;
      return;
    }
    status.textContent = 'Checklist salvo.';
    await removeOperationalDraft(maintenanceUid, 'checklists', draftId);
    dialog.close();
  };
  actions.querySelector('[data-checklist-banner-answer="SIM"]')?.addEventListener('click', () => void saveAnswer('SIM'));
  actions.querySelector('[data-checklist-banner-answer="NAO"]')?.addEventListener('click', () => {
    if (!checklistBannerWritable()) return;
    const commitment = checker.querySelector('.checklist-station-commitment');
    if (commitment) commitment.hidden = false;
    const justification = actions.querySelector('[data-checklist-justification]');
    const saveButton = actions.querySelector('[data-checklist-banner-save]');
    if (justification) justification.hidden = false;
    if (saveButton) saveButton.hidden = false;
    status.textContent = 'Descreva a ocorrência para continuar.';
    actions.querySelector('#checklist-station-occurrence')?.focus();
  });
  actions.querySelector('[data-checklist-banner-save]')?.addEventListener('click', () => void saveAnswer('NAO'));
  actions.querySelectorAll('[data-checklist-station-active]').forEach((toggleButton) => toggleButton.addEventListener('click', async () => {
    if (!maintenanceBannerWritable()) return;
    const nextActive = toggleButton.dataset.checklistStationActive === 'true';
    if (!nextActive && !window.confirm(`Confirma a inativação de ${station.name || station.id}?`)) return;
    toggleButton.disabled = true;
    status.textContent = nextActive ? 'Liberando arsenal…' : 'Inativando arsenal…';
    try {
      const {saveChecklistStation} = await import('./data.js');
      if (!maintenanceBannerWritable()) return;
      await saveChecklistStation({stationId: station.id, name: station.name, qrCode: station.qrCode, start: station.start || '', end: station.end || '', order: Number(station.order) || 0, active: nextActive}, maintenanceUid);
      if (!maintenanceBannerWritable()) return;
      station.active = nextActive;
      dialog.close();
      ensureChecklistDailyReportOpen(day);
      await loadDailyChecklist(stations, day);
    } catch (error) {
      if (maintenanceBannerWritable()) status.textContent = error.code === 'permission-denied' ? 'Seu perfil não tem permissão para alterar este arsenal.' : error.message || 'Não foi possível atualizar o arsenal.';
      if (maintenanceBannerWritable()) toggleButton.disabled = false;
    }
  }));
  document.querySelector('#checklist-station-close').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  title?.focus({preventScroll: true});
  if (checkerSummary?.creatorUid && !checkerSummary.name && !checkerSummary.pending && can('usersManage')) {
    void (async () => {
      try {
        const {getChecklistCreatorName} = await import('./data.js');
        if (!maintenanceBannerCurrent() || !can('usersManage')) return;
        const name = await getChecklistCreatorName(checkerSummary.creatorUid);
        if (!maintenanceBannerCurrent() || !can('usersManage')) return;
        const target = checker.querySelector('[data-checklist-checker-name]');
        if (target && name) target.textContent = shortChecklistCheckerName(name);
      } catch { /* O nome legado não é inferido quando a leitura não está disponível. */ }
    })();
  }
}

function bindChecklistQrLauncher() {
  const button = document.querySelector('#checklist-scan-qr');
  const uid = session.user?.uid;
  if (!button || !uid) return;
  button.onclick = () => {
    if (!button.isConnected || currentRoute() !== 'checklist' || session.status !== 'signed-in' || session.user?.uid !== uid) return;
    if (!can('checklistWrite')) {
      if (!button.hasAttribute('data-retry-checklist-access') || button.disabled) return;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.querySelector('[data-checklist-qr-access-status]').textContent = 'Verificando acesso…';
      void loadOwnChecklistModuleProfile(uid);
      return;
    }
    const day = todayInputValue();
    const includeInactive = can('checklistManage');
    const stations = checklistModuleStations.filter(station => includeInactive ? stationIsInDateRange(station, day) : stationIsValidOn(station, day));
    void openChecklistQrScanner(stations, day);
  };
}

async function openChecklistQrScanner(stations, day, {deviceId = '', zoom = 2} = {}) {
  const dialog = document.querySelector('#checklist-qr-dialog');
  const video = document.querySelector('#checklist-qr-video');
  const status = document.querySelector('#checklist-qr-status');
  const focus = document.querySelector('#checklist-qr-focus');
  const cameraSwitch = document.querySelector('#checklist-qr-camera-switch');
  const zoomButtons = [...(document.querySelectorAll?.('[data-checklist-qr-zoom]') || [])];
  if (!dialog || !video || !status || !focus) return;
  stopChecklistQrScanner();
  const scannerUid = session.user?.uid;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {willReadFrequently: true});
  let stream = null;
  let frame = 0;
  let timer = 0;
  let running = true;
  let detector = null;
  const cleanup = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    dialog.removeEventListener('close', handleClose);
    if (cameraSwitch) cameraSwitch.disabled = true;
    zoomButtons.forEach(button => { button.disabled = true; });
    stream?.getTracks().forEach((track) => track.stop());
    if (stream && video.srcObject === stream) {
      video.pause();
      video.srcObject = null;
      video.hidden = true;
      focus.hidden = true;
    }
    stream = null;
    if (stopChecklistQrScan === cleanup) stopChecklistQrScan = null;
  };
  const handleClose = () => {
    // close is queued: an earlier close must not stop a reopened dialog.
    if (!dialog.open && stopChecklistQrScan === cleanup) cleanup();
  };
  stopChecklistQrScan = cleanup;
  dialog.checklistQrScannerToken = cleanup;
  const scannerCurrent = () => running && dialog.open && stopChecklistQrScan === cleanup &&
    document.querySelector('#checklist-qr-dialog') === dialog && currentRoute() === 'checklist' &&
    Boolean(scannerUid) && session.user?.uid === scannerUid && can('checklistWrite') && day === todayInputValue();
  dialog.addEventListener('close', handleClose);
  document.querySelector('#checklist-qr-close').onclick = () => {
    if (document.querySelector('#checklist-qr-dialog') !== dialog || dialog.checklistQrScannerToken !== cleanup || (stopChecklistQrScan && stopChecklistQrScan !== cleanup)) return;
    cleanup();
    if (dialog.open) dialog.close();
  };
  const resolveChecklistQr = async (raw) => {
    if (!scannerCurrent()) return;
    status.textContent = 'QR reconhecido. Validando arsenal e consultando o checklist…';
    let station;
    let latestRecord;
    let validationPending = true;
    let validationStage = 'catálogo';
    const readCurrent = () => validationPending && scannerCurrent();
    const onTimeout = () => { validationPending = false; };
    try {
      station = await withinDeadline(() => resolveChecklistQrStation({stations, qrValue: raw, day, includeInactive: can('checklistManage'),
        readByQr: async qr => {
          const {getChecklistStationByQr} = await import('./data.js');
          if (!readCurrent()) return [];
          const match = await getChecklistStationByQr(qr, {isCurrent: readCurrent});
          return match ? [match] : [];
        }}), {timeoutMs: 12000, onTimeout});
      if (!scannerCurrent()) return null;
      if (station) {
        validationStage = 'histórico';
        latestRecord = await withinDeadline(() => readChecklistStationLatestRecord(station.id, day, {isCurrent: readCurrent}), {timeoutMs: 20000, onTimeout});
      }
    } catch (error) {
      if (scannerCurrent()) status.textContent = error.code === 'permission-denied'
        ? 'Seu perfil não pode consultar este arsenal.'
        : `QR lido. Não foi possível consultar o ${validationStage}. Verifique a conexão e tente novamente. Código: ${error.code || 'consulta-indisponivel'}.`;
      if (error.code === 'permission-denied') cleanup();
      return null;
    } finally {
      validationPending = false;
    }
    if (!scannerCurrent()) return null;
    if (!station) { status.textContent = 'QR lido, mas não cadastrado no catálogo desta data. Aponte para outro QR.'; return null; }
    cleanup();
    if (dialog.open) dialog.close();
    revealChecklistStation(station, day, stations, latestRecord);
    return station;
  };
  const confirmQr = createChecklistQrConfirmation({maxGapMs: 5000});
  let zoomValue = zoom === 1 ? 1 : 2;
  const setZoom = value => {
    zoomValue = value === 1 ? 1 : 2;
    video.style.setProperty('--checklist-qr-zoom', String(zoomValue));
    zoomButtons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.checklistQrZoom) === zoomValue)));
    confirmQr('', {reset: true});
  };
  setZoom(zoomValue);
  zoomButtons.forEach(button => {
    button.disabled = true;
    button.onclick = () => { if (scannerCurrent()) setZoom(Number(button.dataset.checklistQrZoom)); };
  });
  if (cameraSwitch) { cameraSwitch.hidden = true; cameraSwitch.disabled = true; }
  const captureGuide = (maxSize = 640) => {
    if (!context || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
    const crop = checklistQrCrop({videoWidth: video.videoWidth, videoHeight: video.videoHeight,
      videoRect: video.getBoundingClientRect(), focusRect: focus.getBoundingClientRect()});
    if (!crop) return false;
    const scale = Math.min(1, maxSize / Math.max(crop.width, crop.height));
    canvas.width = Math.max(1, Math.round(crop.width * scale));
    canvas.height = Math.max(1, Math.round(crop.height * scale));
    context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    return true;
  };
  const decodeWithFallback = () => window.ZXing && context
    ? decodeQrImageData(context.getImageData(0, 0, canvas.width, canvas.height), window.ZXing) : null;
  status.hidden = false;
  status.textContent = 'Solicitando acesso à câmera…';
  dialog.showModal();
  document.querySelector('#checklist-qr-close')?.focus({preventScroll: true});
  if (!scannerCurrent()) { cleanup(); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = 'A câmera exige HTTPS e permissão do navegador. Abra o app no Safari ou Chrome e autorize a câmera.';
    cleanup();
    return;
  }
  // Load the Safari decoder while the camera permission/stream is opening.
  const decoderReady = loadQrDecoder().then(() => null, (error) => error);
  try {
    const camera = await openChecklistCamera({mediaDevices: navigator.mediaDevices, isCurrent: scannerCurrent, deviceId, fastStart: true});
    if (!camera) { cleanup(); return; }
    stream = camera.stream;
    if (!scannerCurrent()) { stream.getTracks().forEach((track) => track.stop()); stream = null; return; }
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.hidden = false;
    focus.hidden = false;
    await withinDeadline(() => video.play(), {timeoutMs: 8000, code: 'camera-preview-timeout'});
    if (!scannerCurrent()) { cleanup(); return; }
    zoomButtons.forEach(button => { button.disabled = false; });
    let availableCameras = camera.cameras || [];
    const updateCameraSwitch = cameras => {
      availableCameras = Array.isArray(cameras) ? cameras : [];
      if (cameraSwitch) {
        cameraSwitch.hidden = availableCameras.length < 2;
        cameraSwitch.disabled = availableCameras.length < 2;
      }
    };
    updateCameraSwitch(availableCameras);
    if (camera.camerasReady) void camera.camerasReady.then(cameras => {
      if (scannerCurrent()) updateCameraSwitch(cameras);
    }).catch(() => {});
    if (cameraSwitch) {
      cameraSwitch.onclick = () => {
        if (!scannerCurrent()) return;
        const index = availableCameras.findIndex(item => item.deviceId === camera.deviceId);
        const next = availableCameras[(index + 1) % availableCameras.length];
        if (next) void openChecklistQrScanner(stations, day, {deviceId: next.deviceId, zoom: zoomValue});
      };
    }
    // Autofocus is optional; device capability errors must not disable decoding.
    try {
      const cameraTrack = stream.getVideoTracks()[0];
      const capabilities = cameraTrack?.getCapabilities?.() || {};
      if (capabilities.focusMode?.includes('continuous') && typeof cameraTrack.applyConstraints === 'function') {
        void Promise.resolve(cameraTrack.applyConstraints({advanced: [{focusMode: 'continuous'}]})).catch(() => {});
      }
    } catch { /* Keep reading with the camera's supported settings. */ }
    if (!scannerCurrent()) { cleanup(); return; }
    if (typeof window.BarcodeDetector === 'function') {
      try { detector = new window.BarcodeDetector({formats: ['qr_code']}); } catch { detector = null; }
    }
    if (!detector) {
      const decoderError = await decoderReady;
      if (!scannerCurrent()) { cleanup(); return; }
      if (decoderError) throw decoderError;
    }
    status.textContent = 'Mantenha cerca de 20–30 cm do QR. Use 2× para ampliar sem aproximar o celular.';
    let detecting = false;
    const scan = async () => {
      if (!scannerCurrent()) { cleanup(); return; }
      if (detecting) return;
      detecting = true;
      let raw = null;
      let ambiguous = false;
      try {
        if (!captureGuide()) throw new Error('Aguardando imagem da câmera…');
        if (detector) {
          try {
            const results = await detector.detect(canvas);
            if (!scannerCurrent()) { cleanup(); return; }
            const values = [...new Set(results.map(item => item.rawValue).filter(Boolean))];
            ambiguous = values.length > 1;
            raw = values.length === 1 ? values[0] : null;
          } catch {
            detector = null;
            const decoderError = await decoderReady;
            if (!scannerCurrent()) { cleanup(); return; }
            if (decoderError) throw decoderError;
          }
        }
        if (!raw && !ambiguous && window.ZXing) {
          raw = decodeWithFallback();
          // Keep a larger fallback for small or damaged codes without taxing every frame.
          if (!raw && captureGuide(1280)) raw = decodeWithFallback();
        }
      } catch (error) {
        if (scannerCurrent()) status.textContent = error.message || 'Não foi possível ler a imagem da câmera.';
      } finally {
        detecting = false;
      }
      if (!scannerCurrent()) { cleanup(); return; }
      const confirmed = confirmQr(raw, {reset: ambiguous});
      if (confirmed) {
        const station = await resolveChecklistQr(confirmed);
        confirmQr('', {reset: true});
        if (station || !scannerCurrent()) { cleanup(); return; }
        // Give the user time to read the diagnostic and avoid hammering the server.
        timer = window.setTimeout(() => { frame = requestAnimationFrame(scan); }, 2000);
        return;
      }
      if (ambiguous) status.textContent = 'Há mais de um QR na moldura. Centralize somente o QR da estação desejada.';
      else if (raw) status.textContent = 'QR reconhecido. Mantenha a câmera estável para confirmar.';
      timer = window.setTimeout(() => { frame = requestAnimationFrame(scan); }, 100);
    };
    frame = requestAnimationFrame(scan);
  } catch (error) {
    if (!scannerCurrent()) { cleanup(); return; }
    cleanup();
    status.textContent = error.name === 'NotAllowedError'
      ? 'Permissão da câmera negada. Autorize a câmera para este app nos ajustes do navegador.'
      : error.name === 'TimeoutError' || error.code === 'camera-preview-timeout'
        ? 'A câmera demorou para responder. Verifique se o navegador está aguardando sua autorização, feche este leitor e tente novamente.'
      : `Não foi possível iniciar o leitor. ${error.message || ''}`;
  }
}

function stopChecklistQrScanner(closeDialog = true) {
  stopChecklistQrScan?.();
  stopChecklistQrScan = null;
  const dialog = document.querySelector('#checklist-qr-dialog');
  if (closeDialog && dialog?.open) dialog.close();
}

async function loadMonthlyChecklist(stations, suppliedResult = null, scope = null) {
  const content = document.querySelector('#module-content');
  if (!content) return;
  const month = document.querySelector('#checklist-month')?.value || todayInputValue().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    content.innerHTML = '<p class="empty-state">Selecione um mês válido.</p>';
    return;
  }
  if (!suppliedResult) return startReportLive('checklist');
  if (!reportScopeCurrent(scope)) return;
  try {
    const result = suppliedResult;
    const today = todayInputValue();
    const days = summarizeChecklistMonth(month, today, stations, result.records, result.priorRecords);
    const rows = days.map((summary) => {
      const day = summary.day;
      const sync = summary.pendingSync ? '<small class="record-meta">Há ação(ões) aguardando sincronização</small>' : '';
      return `<button class="checklist-month-row" type="button" data-checklist-open-day="${day}" ${summary.mode === 'future' ? 'disabled' : ''}><strong>${escapeHtml(formatRecordDate(day))}</strong><span>${summary.text}</span>${sync}<span class="arrow" aria-hidden="true">›</span></button>`;
    }).join('');
      reconcileReportMarkup(content, `${result.stale ? '<p class="sync-state">Sem conexão: exibindo o resumo salvo neste aparelho.</p>' : ''}${result.truncated ? '<p class="sync-state">O volume do mês excede o limite desta consulta; este resumo pode estar incompleto.</p>' : ''}${result.historyIncomplete ? '<p class="sync-state">O histórico anterior não está completo neste cache; respostas herdadas podem faltar.</p>' : ''}<p class="checklist-report-note">Resumo dos registros encontrados no Firestore. Um NÃO anterior permanece indicado até nova resposta, conforme a regra do Checklist. A assinatura é feita no relatório diário do dia atual.</p><div class="checklist-month-list">${rows}</div>${result.nextCursor ? '<button class="secondary-button" type="button" id="checklist-report-more">Carregar mais registros do mês</button>' : ''}`);
    const more = content.querySelector('#checklist-report-more');
    if (more) more.onclick = () => void startReportLive('checklist', {append: true});
    content.querySelectorAll('[data-checklist-open-day]').forEach((button) => button.onclick = async () => {
      if (!reportScopeCurrent(scope)) return;
      checklistReportMode = 'daily';
      checklistReportOpen = true;
      const day = button.dataset.checklistOpenDay;
      const reportDayInput = document.querySelector('#checklist-report-day');
      if (reportDayInput) reportDayInput.value = day;
      const dialog = document.querySelector('#checklist-report-dialog');
      if (dialog && !dialog.open) dialog.showModal();
      const title = document.querySelector('#checklist-report-title');
      if (title) title.textContent = 'RELATÓRIO DIÁRIO - CHECKLIST';
      document.querySelector('#checklist-day-control').hidden = false;
      document.querySelector('#checklist-month-control').hidden = true;
      const next = document.querySelector('#checklist-report-next');
      if (next) next.disabled = day >= todayInputValue();
      const today = document.querySelector('#checklist-report-today');
      if (today) today.disabled = day === todayInputValue();
      await loadDailyChecklist(stations, day);
    });
  } catch (error) {
    if (!reportScopeCurrent(scope)) return;
    content.innerHTML = `<p class="empty-state">Não foi possível carregar o relatório mensal. ${escapeHtml(error.message || '')}</p>`;
  }
}

async function saveChecklistAnswer(stationId, condition, day, occurrenceValue = '', {uid = session.user?.uid, isCurrent = () => true, forceQueue = false} = {}) {
  const actorName = checklistIdentityProfile()?.displayName;
  const namedAuthor = typeof actorName === 'string' && actorName.length > 0 && actorName.length <= 120 ? {createdByName: actorName} : {};
  const sessionCurrent = () => Boolean(uid) && session.user?.uid === uid && can('checklistWrite') && isCurrent();
  if (!sessionCurrent()) return {ok: false, message: 'A sessão ou a permissão do Checklist foi alterada.'};
  if (checklistDayMode(day, todayInputValue()) !== 'today') return {ok: false, message: 'O Checklist só pode ser registrado na data de hoje.'};
  const occurrence = condition === 'NAO' ? String(occurrenceValue || '').trim() : '';
  if (condition === 'NAO' && !occurrence) return {ok: false, message: 'Descreva a ocorrência antes de registrar a não conformidade.'};
  try {
    const {createOperationalRecord} = await import('./data.js');
    if (!sessionCurrent() || checklistDayMode(day, todayInputValue()) !== 'today') return {ok: false, message: 'A sessão, a permissão ou a data do Checklist foi alterada.'};
    // A atribuição do responsável só é definida após validação no servidor.
    const result = await createOperationalRecord('checklists', {...namedAuthor, stationId, date: day, condition, status: condition === 'SIM' ? 'COMPLETED' : 'MAINTENANCE', occurrence, responsibleUid: null, responsibleName: null, responsibleEmail: null}, {uid, forceQueue: forceQueue || session.offline || globalThis.navigator?.onLine === false});
    return {ok: true, pendingFirestore: result.pendingFirestore === true};
  } catch (error) {
    return {ok: false, message: error.code === 'permission-denied' ? 'Seu perfil não tem permissão para registrar checklist.' : `Não foi possível salvar. ${error.message || ''}`};
  }
}

async function loadEventReport(options = {}) {
  return startReportLive('events', options);
}

function renderEventReportRecords({append = false} = {}) {
  const target = document.querySelector('#event-report-results');
  if (!target) return;
  const records = eventReportSourceRecords;
  const hasPending = eventReportSourceRecords.some((item) => item.pendingEdit || item.pendingSync || item.pendingFirestore || item.syncFailed || item.syncConflict || item.hasPendingWrites);
  loadedEventReportRecords = confirmedLiveReportRecords(records).filter(item => !item.pendingEdit);
  const pdfButton = document.querySelector('#share-events-pdf');
  if (pdfButton) pdfButton.disabled = loadedEventReportRecords.length === 0;
  const syncNotice = eventReportStale && eventReportSourceRecords.some((item) => !item.pendingFirestore && !item.syncFailed)
    ? '<p class="sync-state">A conexão caiu durante a consulta. Os registros confirmados já exibidos permanecem somente nesta tela; próximos blocos dependem da conexão e o histórico não é salvo localmente.</p>'
    : eventReportStale
      ? '<p class="sync-state">Sem conexão: esta lista mostra somente eventos locais que ainda aguardam confirmação. Registros confirmados anteriormente não ficam em cache.</p>'
    : hasPending
      ? '<p class="sync-state">Há eventos locais pendentes ou recusados. Eles ficam fora dos arquivos até o Firestore confirmar a gravação.</p>'
      : '';
  const empty = eventReportStale ? 'Não há eventos locais pendentes neste período.' : 'Nenhum evento neste período.';
  const recordMarkup = (item, index = records.indexOf(item)) => {
    const confirmed = !item.pendingEdit && !item.pendingSync && !item.pendingFirestore && !item.syncFailed && !item.syncConflict && !item.hasPendingWrites;
    const showHistory = eventReportMode === 'daily' && confirmed;
    const canEdit = eventReportMode === 'daily' && canEditScheduleEvents() && confirmed;
    const registration = eventReportMode === 'daily' ? `<small class="event-registration">Responsável pelo registro: ${escapeHtml(item.createdByName || item.createdByUid || 'Não informado')} · ${escapeHtml(interactionDateTime(item.createdAt) || 'Horário indisponível')}</small>` : '';
    const status = item.provisionalShared ? 'Compartilhado · confirmação pendente' : item.pendingEdit && item.syncFailed ? 'Rascunho de edição não confirmado' : item.pendingEdit ? 'Edição aguardando confirmação' : item.syncFailed ? 'Registro recusado pelo Firestore' : item.pendingFirestore ? 'Aguardando confirmação do Firestore' : '';
    const amount = item.amountToPay != null && item.amountToPay !== '' ? `<small class="record-meta">Valor: R$ ${Number(item.amountToPay).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</small>` : '';
    if (eventReportMode === 'daily') {
      const recordId = escapeHtml(item.id);
      const fields = [
        ['DATA', formatRecordDate(item.date)], ['MEMBRO / SITUAÇÃO', item.memberStatus],
        ['TIPO DE EVENTO', item.eventType], ['DESCRIÇÃO', item.description],
        ['TURNO', item.shift], ['SUBSTITUTO', item.substitute], ['PAGADOR', item.payer], ['CREDOR', item.creditor],
        ...(item.delayMultiple != null && item.delayMultiple !== '' ? [['MÚLTIPLO DO ATRASO', String(item.delayMultiple)]] : []),
        ...(item.amountToPay != null && item.amountToPay !== '' ? [['VALOR A PAGAR', 'R$ ' + Number(item.amountToPay).toLocaleString('pt-BR', {minimumFractionDigits: 2})]] : [])
      ];
      return `<li class="label-daily-record event-daily-record${confirmed ? '' : ' event-daily-record--pending'}" data-event-record="${recordId}" data-record-version="${Number(item.version) || 1}"><span class="label-record-index" aria-label="Registro ${index + 1}">${index + 1}</span><div class="label-record-fields">${fields.map(([label, value]) => `<div class="label-record-field"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>`).join('')}</div><div class="label-record-responsible"><span>RESPONSÁVEL PELO REGISTRO</span><strong>${escapeHtml(item.createdByName || item.createdByUid || 'Não informado')}</strong></div>${status ? `<small class="sync-state">${escapeHtml(status)}${item.syncError ? ` · ${escapeHtml(item.syncError)}` : ''}</small>` : ''}<div class="label-record-actions">${canEdit ? `<button class="secondary-button" type="button" data-event-edit="${recordId}">EDITAR REGISTRO</button>` : ''}${showHistory ? `<button class="secondary-button" type="button" data-event-history="${recordId}" aria-expanded="false" aria-controls="event-history-${recordId}">Histórico</button>` : ''}</div>${showHistory ? `<section class="label-history event-history" id="event-history-${recordId}" data-event-history-panel="${recordId}" aria-label="Histórico do evento" hidden></section>` : ''}</li>`;
    }
    return `<li class="event-record-banner${confirmed ? '' : ' event-record-banner--pending'}" data-event-record="${escapeHtml(item.id)}"><div class="event-record-banner__heading"><div><strong>${escapeHtml(item.memberStatus || 'Evento')}</strong><span>${escapeHtml(item.eventType || 'Outros')}</span></div></div><div class="event-record-banner__details"><small>${escapeHtml(formatRecordDate(item.date))}${item.shift ? ` · ${escapeHtml(item.shift)}` : ''}${item.substitute ? ` · Substituto: ${escapeHtml(item.substitute)}` : ''}</small>${item.description ? `<small>${escapeHtml(item.description)}</small>` : ''}${amount}${registration}${status ? `<small class="sync-state">${escapeHtml(status)}${item.syncError ? ` · ${escapeHtml(item.syncError)}` : ''}</small>` : ''}${showHistory ? `<section class="event-history" data-event-history-panel="${escapeHtml(item.id)}" aria-label="Edições do evento">Carregando edições…</section>` : ''}</div></li>`;
  };
  const bannerList = records.length ? `<ul class="event-record-banner-list${eventReportMode === 'daily' ? ' record-list' : ''}">${records.map(recordMarkup).join('')}</ul>` : `<p class="empty-state">${empty}</p>`;
  const moreButton = eventReportCursor ? `<button class="secondary-button" type="button" id="event-report-more" ${navigator.onLine ? '' : 'disabled'}>${navigator.onLine ? 'Carregar mais registros' : 'Conecte-se para carregar mais'}</button>` : '';
  const scope = liveReports.get('events')?.snapshot().scope;
  const changedHistory = [...target.querySelectorAll('[data-event-record]')].filter(card => {
    const item = records.find(record => record.id === card.dataset.eventRecord);
    const panel = card.querySelector('[data-event-history-panel]');
    return item && (Number(card.dataset.recordVersion) !== (Number(item.version) || 1) || panel?.dataset.loading === 'true' && panel._eventHistoryScopeKey !== liveReports.get('events')?.snapshot().scope?.key);
  }).map(card => card.dataset.eventRecord);
  const incomplete = eventReportCursor ? '<p class="sync-state">Há mais registros. Totais e PDF correspondem somente aos registros carregados.</p>' : '';
  reconcileReportMarkup(target, `${syncNotice}${bannerList}${incomplete}${moreButton}`, {preserveSelectors: ['[data-event-history-panel]', '[data-event-history][aria-expanded="true"]', '.report-export-status']});
  target.querySelectorAll('[data-event-edit]').forEach((button) => button.onclick = () => { if (reportScopeCurrent(scope)) beginEventEdit(eventReportSourceRecords.find((item) => item.id === button.dataset.eventEdit)); });
  target.querySelectorAll('[data-event-history]').forEach((button) => {
    button.onclick = async () => {
      if (!reportScopeCurrent(scope)) return;
      const panel = target.querySelector(`[data-event-history-panel="${CSS.escape(button.dataset.eventHistory)}"]`);
      if (!panel) return;
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      button.textContent = panel.hidden ? 'Histórico' : 'Fechar histórico';
      if (panel.hidden || panel.dataset.loaded === 'true' || panel.dataset.loading === 'true') return;
      await loadDailyEventEditNotes(eventReportSourceRecords.filter(item => item.id === button.dataset.eventHistory), target);
    };
  });
  const more = target.querySelector('#event-report-more');
  if (more) more.onclick = event => { event.currentTarget.disabled = true; void loadEventReport({append: true}); };
  for (const id of changedHistory) { const panel = target.querySelector('[data-event-history-panel="' + CSS.escape(id) + '"]'); if (panel) { delete panel.dataset.loaded; delete panel.dataset.loading; if (!panel.hidden) void loadDailyEventEditNotes(records.filter(item => item.id === id), target); } }
}

function renderRecordEditHistory(history, labels, formatValue = (value) => value == null || value === '' ? '—' : Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value)) {
  return history.length ? `<ol>${history.map((entry) => `<li><strong>${escapeHtml(interactionDateTime(entry.createdAt) || 'Horário indisponível')}</strong><small>Responsável: ${escapeHtml(entry.actorName || entry.actorUid || 'Não informado')}</small><ul>${(entry.changedFields || []).map((field) => `<li><strong>${escapeHtml(labels[field] || field)}</strong><small>Antes: ${escapeHtml(formatValue(entry.before?.[field], field))}</small><small>Depois: ${escapeHtml(formatValue(entry.after?.[field], field))}</small></li>`).join('')}</ul></li>`).join('')}</ol>` : '<small>Nenhuma alteração registrada.</small>';
}

async function loadDailyEventEditNotes(records, target) {
  const scope = liveReports.get('events')?.snapshot().scope;
  const uid = session.user?.uid;
  const changed = confirmedLiveReportRecords(records).filter(item => !item.pendingEdit);
  if (!changed.length || !reportScopeCurrent(scope)) return;
  const labels = {date: 'Data', memberSigla: 'Sigla do membro', scheduleSigla: 'Sigla da escala', memberStatus: 'Membro / situação', eventType: 'Tipo de evento', description: 'Descrição', delayMultiple: 'Múltiplo do atraso', substitute: 'Substituto', shift: 'Turno', payer: 'Pagador', creditor: 'Credor', amountToPay: 'Valor', status: 'Status'};
  const value = item => item == null || item === '' ? '—' : typeof item === 'object' ? JSON.stringify(item) : String(item);
  await Promise.all(changed.map(async item => {
    const panel = target.querySelector('[data-event-history-panel="' + CSS.escape(item.id) + '"]');
    if (!panel) return;
    const token = {};
    panel._eventHistoryRequest = token;
    panel._eventHistoryScopeKey = scope.key;
    const current = () => panel._eventHistoryRequest === token && panel.isConnected && target.isConnected &&
      session.user?.uid === uid && reportScopeCurrent(scope) && liveReports.get('events')?.snapshot().scope?.key === scope.key &&
      Number(eventReportSourceRecords.find(record => record.id === item.id)?.version || 0) === Number(item.version || 1);
    panel.dataset.loading = 'true';
    panel.innerHTML = '<small class="loading">Carregando histórico…</small>';
    try {
      const {listEventHistory} = await import('./data.js');
      if (!current()) return;
      const history = await listEventHistory(item.id, {pageSize: 50});
      if (!current()) return;
      panel.innerHTML = renderRecordEditHistory(history, labels, value);
      panel.dataset.loaded = 'true';
    } catch (error) {
      if (current()) panel.innerHTML = '<small>Não foi possível carregar as edições. ' + escapeHtml(error.message || '') + '</small>';
    } finally {
      if (current()) panel.dataset.loading = 'false';
    }
  }));
}

function beginEventEdit(item) {
  if (eventReportMode !== 'daily' || !canEditScheduleEvents()) return;
  const form = document.querySelector('[data-module-form="events"]');
  if (!form || !item) return;
  const status = document.querySelector('#event-form-status');
  const conflictRefresh = document.querySelector('#event-conflict-refresh');
  if (status) status.textContent = '';
  if (conflictRefresh) conflictRefresh.hidden = true;
  for (const name of ['payer', 'creditor', 'substitute']) {
    const select = form.elements[name];
    const value = String(item[name] || '');
    if (value && ![...select.options].some((option) => option.value === value)) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = `${value} · opção histórica`;
      select.append(option);
    }
  }
  setEventTypeContext(form, item.eventType === 'Suporte' ? 'support' : 'schedule');
  form.elements.editEventId.value = item.id;
  form.elements.editEventVersion.value = Number(item.version) || 1;
  for (const [name, value] of Object.entries({eventDate: item.date, memberSigla: item.memberSigla || '', scheduleSigla: item.scheduleSigla || '', memberStatus: item.memberStatus, eventType: item.eventType, delayMultiple: item.delayMultiple ?? '', substitute: item.substitute, shift: item.shift, payer: item.payer, creditor: item.creditor, amountToPay: item.amountToPay, description: item.description})) {
    if (form.elements[name]) form.elements[name].value = value ?? '';
  }
  form.elements.eventType.dispatchEvent(new Event('change', {bubbles: true}));
  form.querySelector('[type="submit"]').textContent = 'Atualizar evento';
  form.querySelector('#event-edit-cancel').hidden = false;
  form.elements.memberStatus.readOnly = false;
  const dialog = document.querySelector('#event-launch-dialog');
  dialog?.classList.add('event-launch-dialog--editing');
  const title = document.querySelector('#event-launch-title');
  if (title) {
    title.textContent = 'EDITAR EVENTO';
    title.setAttribute('tabindex', '-1');
    title.setAttribute('autofocus', '');
  }
  if (currentRoute() === 'schedule') showSchedulePanel('event-launch-dialog');
  else if (dialog && !dialog.open) dialog.showModal();
  title?.focus({preventScroll: true});
}

function resetEventEditor() {
  const form = document.querySelector('[data-module-form="events"]');
  if (!form) return;
  const status = document.querySelector('#event-form-status');
  const conflictRefresh = document.querySelector('#event-conflict-refresh');
  if (status) status.textContent = '';
  if (conflictRefresh) conflictRefresh.hidden = true;
  form.reset();
  setEventTypeContext(form, 'schedule');
  form.elements.memberStatus.readOnly = true;
  form.elements.editEventId.value = '';
  form.elements.editEventVersion.value = '';
  form.querySelector('[type="submit"]').textContent = 'Salvar evento';
  form.querySelector('#event-edit-cancel').hidden = true;
  updateEventEntryFields(form);
  const dialog = document.querySelector('#event-launch-dialog');
  dialog?.classList.remove('event-launch-dialog--editing');
  const title = document.querySelector('#event-launch-title');
  if (title) {
    title.textContent = 'LANÇAMENTO DO EVENTO';
    title.setAttribute('autofocus', '');
    title.setAttribute('tabindex', '-1');
  }
  if (currentRoute() === 'schedule') showSchedulePanel(eventReportOpen ? 'event-report-dialog' : 'schedule-contact-details');
  else if (dialog?.open) dialog.close();
}

function updateLabelReportSync() {
  updateReportSync('labels');
}

async function loadLabelReport(options = {}) {
  return startReportLive('labels', options);
}

function renderLiveLabelReport(result, scope) {
  const target = scope?.targetNode || scope?.target || document.querySelector('#label-report-results');
  if (!target || !target.isConnected || document.querySelector('#label-report-results') !== target || !reportScopeCurrent(scope) || session.user?.uid !== scope.uid) return false;
  const records = [...(result.records || [])].sort((left, right) => String(right.date || '').localeCompare(String(left.date || '')) || reportTimestamp(right.createdAt) - reportTimestamp(left.createdAt));
  const confirmed = (item) => !item.pendingEdit && !item.pendingSync && !item.pendingFirestore && !item.syncFailed && !item.syncConflict && item.hasPendingWrites !== true && item.metadata?.hasPendingWrites !== true;
  const mayEdit = (item) => scope.mode === 'daily' && confirmed(item) && (scope.canWrite || scope.canManage) &&
    (item.createdByUid === scope.uid || scope.canManage || (scope.sigla && item.staffSiglas?.includes(String(scope.sigla).trim().toUpperCase())));
  const viewKey = JSON.stringify([scope.uid, scope.mode, scope.from, scope.to, scope.day, scope.month, scope.sigla, scope.canManage, scope.canWrite, scope.isAdmin]);
  const scopeChanged = target._labelReportScopeKey !== viewKey;
  const previousVersions = new Map([...target.querySelectorAll('[data-label-record]')].map(card => [card.dataset.labelRecord, card.dataset.recordVersion]));
  if (scopeChanged) {
    target.querySelectorAll('[data-label-history-content]').forEach(panel => {
      panel._labelHistoryRequest = null;
      delete panel.dataset.historyLoaded;
      delete panel.dataset.historyLoading;
    });
  }
  loadedLabelRecords = records.filter(confirmed);
  labelReportCursor = result.nextCursor || null;
  const exportButton = document.querySelector('#export-labels');
  const pdfButton = document.querySelector('#share-labels-pdf');
  if (exportButton) exportButton.disabled = loadedLabelRecords.length === 0;
  if (pdfButton) pdfButton.disabled = loadedLabelRecords.length === 0;
  const daily = scope.mode === 'daily';
  const reportHeading = daily ? `<h3 class="event-report-day-heading">Etiquetas · ${escapeHtml(formatRecordDate(scope.day || scope.from))}</h3>` : '';
  const markup = `${reportHeading}${records.length ? `<ul class="record-list">${records.map((item) => {
    const recordId = escapeHtml(item.id);
    const history = daily && confirmed(item) ? `<button class="secondary-button" type="button" data-label-history="${recordId}" aria-expanded="false" aria-controls="label-history-${recordId}">Histórico</button>` : '';
    const registration = daily ? `${item.provisionalShared ? '<small class="channel-provisional-status">Compartilhado · confirmação pendente</small>' : ''}<div class="label-record-responsible"><span>RESPONSÁVEL PELO REGISTRO</span><strong>${escapeHtml(item.createdByName || 'Não informado')}</strong></div>` : '';
    const historyPanel = daily && confirmed(item) ? `<div id="label-history-${recordId}" class="label-history" data-label-history-content="${recordId}" hidden></div>` : '';
    const syncText = item.syncFailed || item.syncConflict ? 'Registro não confirmado · revisar sincronização' : !confirmed(item) ? 'Aguardando confirmação do Firestore' : '';
    const pending = syncText ? `<small class="sync-state">${escapeHtml(syncText)}</small>` : '';
    if (daily) {
      const fields = [
        ['DATA', formatRecordDate(item.date)], ['NOME DO PACIENTE', item.patientName], ['CONVÊNIO', item.insurance],
        ['CIRURGIA', item.procedureCode], ['ATENDIMENTO', item.encounterCode], ['TIPO', item.type],
        ['CREDOR', item.creditor], ['PLANTONISTA(S)', item.staffSiglas?.join(', ')],
        ...(item.amount != null ? [['VALOR EM REAL', `R$ ${Number(item.amount).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`]] : [])
      ];
      return `<li class="label-daily-record" data-label-record="${recordId}" data-record-version="${escapeHtml(item.version || 1)}"><span class="label-record-index" aria-label="Registro ${records.indexOf(item) + 1}">${records.indexOf(item) + 1}</span><div class="label-record-fields">${fields.map(([label, value]) => `<div class="label-record-field"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>`).join('')}</div>${registration}${pending}<div class="label-record-actions">${mayEdit(item) ? `<button class="secondary-button" type="button" data-label-edit="${recordId}">EDITAR REGISTRO</button>` : ''}${history}</div>${historyPanel}</li>`;
    }
    return `<li data-label-record="${recordId}" data-record-version="${escapeHtml(item.version || 1)}"><div class="contact-list-heading"><strong>${escapeHtml(item.patientName || 'Etiqueta')} · ${escapeHtml(formatRecordDate(item.date))}</strong></div><small>${escapeHtml(item.type || '')}${item.encounterCode ? ` · Atendimento ${escapeHtml(item.encounterCode)}` : ''}${item.procedureCode ? ` · Cirurgia ${escapeHtml(item.procedureCode)}` : ''}</small><small>${escapeHtml(item.creditor || '')}${item.staffSiglas?.length ? ` · ${escapeHtml(item.staffSiglas.join(', '))}` : ''}${item.insurance ? ` · ${escapeHtml(item.insurance)}` : ''}</small>${item.amount != null ? `<small class="record-meta">Valor: R$ ${Number(item.amount).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</small>` : ''}${pending}</li>`;
  }).join('')}</ul>` : '<p class="empty-state">Nenhuma etiqueta neste período.</p>'}${labelReportCursor ? `<p class="sync-state">Há mais registros. Totais e PDF correspondem somente aos registros carregados.</p><button class="secondary-button" type="button" id="label-report-more" ${navigator.onLine ? '' : 'disabled'}>${navigator.onLine ? 'Carregar mais registros' : 'Conecte-se para carregar mais'}</button>` : ''}`;
  reconcileReportMarkup(target, markup, {preserveSelectors: scopeChanged ? [] : ['[data-label-history-content]', '[data-label-history][aria-expanded="true"]']});
  target._labelReportScopeKey = viewKey;
  target.querySelectorAll('[data-label-edit]').forEach((button) => {
    button.onclick = () => {
      if (!reportScopeCurrent(scope) || session.user?.uid !== scope.uid || !button.isConnected) return;
      const item = loadedLabelRecords.find((record) => record.id === button.dataset.labelEdit);
      if (item && mayEdit(item)) beginLabelEdit(item);
    };
  });
  target.querySelectorAll('[data-label-history]').forEach((button) => {
    const recordId = button.dataset.labelHistory;
    const historyTarget = target.querySelector(`[data-label-history-content="${CSS.escape(recordId)}"]`);
    const card = target.querySelector(`[data-label-record="${CSS.escape(recordId)}"]`);
    const revision = String(records.find(item => item.id === recordId)?.version || 1);
    const current = () => reportScopeCurrent(scope) && session.user?.uid === scope.uid && target.isConnected && button.isConnected && historyTarget?.isConnected && document.querySelector('#label-report-results') === target && target.querySelector(`[data-label-history-content="${CSS.escape(recordId)}"]`) === historyTarget && card?.dataset.recordVersion === revision;
    const loadHistory = async () => {
      if (!current() || historyTarget.hidden || historyTarget.dataset.historyLoaded === 'true' || historyTarget.dataset.historyLoading === 'true') return;
      const request = historyTarget._labelHistoryRequest = {};
      historyTarget._labelHistoryScopeKey = scope.key;
      const ownsRequest = () => current() && historyTarget._labelHistoryRequest === request;
      historyTarget.dataset.historyLoading = 'true';
      historyTarget.innerHTML = '<small class="loading">Carregando histórico…</small>';
      try {
        const {listLabelHistory} = await import('./data.js');
        if (!ownsRequest()) return;
        const history = await listLabelHistory(recordId);
        if (!ownsRequest()) return;
        const labels = {date: 'Data', patientName: 'Nome do paciente', encounterCode: 'Atendimento', procedureCode: 'Cirurgia', type: 'Tipo de etiqueta', amount: 'Valor', insurance: 'Convênio', creditor: 'Credor', staffSiglas: 'Plantonistas', consultation: 'Consulta pré-anestésica', status: 'Status'};
        historyTarget.innerHTML = renderRecordEditHistory(history, labels, (value, field) => {
          if (value == null || value === '') return '—';
          if (field === 'amount') return 'R$ ' + Number(value).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
          if (field === 'date') return formatRecordDate(value);
          if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
          return Array.isArray(value) ? value.join(', ') || '—' : String(value);
        });
        historyTarget.dataset.historyLoaded = 'true';
      } catch (error) {
        if (ownsRequest()) historyTarget.innerHTML = `<small>Não foi possível carregar o histórico. ${escapeHtml(error.message || '')}</small>`;
      } finally {
        if (ownsRequest()) historyTarget.dataset.historyLoading = 'false';
      }
    };
    button.onclick = () => {
      if (!current()) return;
      historyTarget.hidden = !historyTarget.hidden;
      button.setAttribute('aria-expanded', String(!historyTarget.hidden));
      button.textContent = historyTarget.hidden ? 'Histórico' : 'Fechar histórico';
      if (!historyTarget.hidden) void loadHistory();
    };
    const historyOwnerChanged = historyTarget?.dataset.historyLoading === 'true' && historyTarget._labelHistoryScopeKey !== scope.key;
    if (!scopeChanged && historyTarget && (previousVersions.get(recordId) !== revision || historyOwnerChanged)) {
      historyTarget._labelHistoryRequest = null;
      delete historyTarget.dataset.historyLoaded;
      delete historyTarget.dataset.historyLoading;
      if (!historyTarget.hidden) void loadHistory();
    }
  });
  const moreButton = target.querySelector('#label-report-more');
  if (moreButton) moreButton.onclick = () => {
    if (!reportScopeCurrent(scope) || session.user?.uid !== scope.uid || !moreButton.isConnected || !labelReportCursor || !navigator.onLine) return;
    moreButton.disabled = true;
    void loadLabelReport({append: true});
  };
  updateLabelReportSync();
  return true;
}

function beginLabelEdit(item) {
  if (labelReportMode !== 'daily') return;
  const form = document.querySelector('[data-module-form="labels"]');
  if (!form || !item) return;
  labelEntryGeneration++;
  form.dataset.labelEntrySource = 'edit';
  form.elements.editLabelId.value = item.id;
  form.elements.editLabelVersion.value = String(Math.max(1, Number(item.version) || 1));
  form.elements.type.value = item.type || '';
  form.elements.creditor.value = item.creditor || '';
  updateLabelEntryFields(form);
  for (const [name, value] of Object.entries({date: item.date, patientName: item.patientName, procedureCode: item.procedureCode, encounterCode: item.encounterCode, amount: item.amount ?? '', insurance: item.insurance})) {
    if (form.elements[name]) form.elements[name].value = value ?? '';
  }
  setLabelStaffSiglas(item.staffSiglas || []);
  form.querySelector('[type="submit"]').textContent = 'Atualizar etiqueta';
  form.querySelector('[type="submit"]').disabled = false;
  const editorTitle = document.querySelector('#label-entry-title');
  if (editorTitle) editorTitle.textContent = 'EDITAR ETIQUETA';
  form.querySelector('#label-edit-cancel').hidden = false;
  form.querySelector('#label-form-status').textContent = '';
  form.querySelector('#label-conflict-refresh').hidden = true;
  document.querySelector('#label-entry-dialog')?.showModal();
  form.elements.patientName.focus({preventScroll: true});
}

function resetLabelEditor({keepOpen = false} = {}) {
  const form = document.querySelector('[data-module-form="labels"]');
  if (!form) return;
  labelEntryGeneration++;
  form.dataset.labelEntrySource = '';
  form.reset();
  setLabelStaffSiglas([]);
  form.elements.date.value = todayInputValue();
  form.elements.editLabelId.value = '';
  form.elements.editLabelVersion.value = '';
  form.querySelector('[type="submit"]').textContent = 'Salvar registro';
  form.querySelector('[type="submit"]').disabled = false;
  const editorTitle = document.querySelector('#label-entry-title');
  if (editorTitle) editorTitle.textContent = 'REGISTRO DE ETIQUETA';
  form.querySelector('#label-edit-cancel').hidden = true;
  form.querySelector('#label-form-status').textContent = '';
  form.querySelector('#label-conflict-refresh').hidden = true;
  updateLabelEntryFields(form);
  if (!keepOpen) {
    const dialog = document.querySelector('#label-entry-dialog');
    if (dialog?.open) dialog.close();
  }
}

function reportTimestamp(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  const timestamp = value ? new Date(value).getTime() : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function formatReportMonth(value) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value || ''));
  return match ? `${match[2]}-${match[1]}` : value;
}

function wrapCanvasText(context, value, maxWidth) {
  const words = String(value || '—').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(line);
  return lines.length ? lines : ['—'];
}

async function createLabelRecordImageFile(record) {
  const fields = [
    ['DATA', formatRecordDate(record.date)], ['NOME DO PACIENTE', record.patientName],
    ['CONVÊNIO', record.insurance], ['CIRURGIA', record.procedureCode],
    ['ATENDIMENTO', record.encounterCode], ['TIPO', record.type],
    ['CREDOR', record.creditor], ['PLANTONISTA(S)', record.staffSiglas?.join(', ')],
    ...(record.amount != null ? [['VALOR EM REAL', `R$ ${Number(record.amount).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`]] : [])
  ];
  const width = 960, pad = 28, inner = width - pad * 2, rowHeight = 52;
  const height = 160 + fields.length * 84 + (record.createdByName ? 68 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível preparar a imagem neste aparelho.');
  context.fillStyle = '#f3f7f5'; context.fillRect(0, 0, width, height);
  const header = context.createLinearGradient(0, 0, width, 0);
  header.addColorStop(0, '#155b65'); header.addColorStop(1, '#16867d');
  context.fillStyle = header; context.fillRect(0, 0, width, 112);
  context.fillStyle = '#ffffff'; context.font = '800 24px system-ui, sans-serif';
  context.fillText('SAHMT  ·  RELATÓRIO DIÁRIO - ETIQUETAS', pad, 46);
  context.font = '500 19px system-ui, sans-serif';
  context.fillText(`Registro de ${formatRecordDate(record.date)}`, pad, 80);
  const cardY = 128, cardHeight = height - cardY - pad;
  context.fillStyle = '#eaf4f0'; context.strokeStyle = '#d8e4df'; context.lineWidth = 2;
  context.beginPath(); context.roundRect(pad, cardY, inner, cardHeight, 24); context.fill(); context.stroke();
  context.fillStyle = '#16867d'; context.beginPath(); context.arc(pad + 26, cardY + 28, 17, 0, Math.PI * 2); context.fill();
  context.fillStyle = '#fff'; context.font = '900 20px system-ui, sans-serif'; context.textAlign = 'center'; context.fillText('1', pad + 26, cardY + 35); context.textAlign = 'left';
  let y = cardY + 58;
  for (const [label, rawValue] of fields) {
    const value = String(rawValue || '—');
    context.font = '800 15px system-ui, sans-serif';
    const lines = wrapCanvasText(context, value, inner * 0.54);
    const rowH = Math.max(rowHeight, lines.length * 22 + 22);
    context.fillStyle = '#ffffff'; context.strokeStyle = '#e0ebe8'; context.lineWidth = 1;
    context.beginPath(); context.roundRect(pad + 14, y, inner - 28, rowH - 6, 14); context.fill(); context.stroke();
    context.fillStyle = '#5e7078'; context.font = '900 14px system-ui, sans-serif'; context.textAlign = 'left';
    context.fillText(label, pad + 30, y + rowH / 2 + 5);
    context.fillStyle = '#293b43'; context.font = '850 17px system-ui, sans-serif'; context.textAlign = 'right';
    const textX = width - pad - 30;
    lines.forEach((line, index) => context.fillText(line, textX, y + rowH / 2 + 6 + (index - (lines.length - 1) / 2) * 20));
    y += rowH;
  }
  if (record.createdByName) {
    const responsibleY = y + 2;
    context.fillStyle = '#ffffff'; context.strokeStyle = '#e0ebe8'; context.beginPath(); context.roundRect(pad + 14, responsibleY, inner - 28, 48, 14); context.fill(); context.stroke();
    context.fillStyle = '#5e7078'; context.font = '900 13px system-ui, sans-serif'; context.textAlign = 'left';
    context.fillText('RESPONSÁVEL PELO REGISTRO', pad + 30, responsibleY + 29);
    context.fillStyle = '#ad3b3b'; context.font = '900 16px system-ui, sans-serif'; context.textAlign = 'right';
    context.fillText(String(record.createdByName), width - pad - 30, responsibleY + 29, inner * 0.54);
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.58));
  if (!blob) throw new Error('O aparelho não conseguiu gerar a imagem do registro.');
  return new File([blob], `SAHMT-Etiquetas-${record.date}.jpg`, {type: 'image/jpeg', lastModified: Date.now()});
}

async function shareReportPdf(kind) {
  const isLabel = kind === 'labels';
  const button = document.querySelector(isLabel ? '#share-labels-pdf' : '#share-events-pdf');
  const target = document.querySelector(isLabel ? '#label-report-results' : '#event-report-results');
  const records = confirmedLiveReportRecords(isLabel ? loadedLabelRecords : loadedEventReportRecords);
  const reportScope = liveReports.get(kind)?.snapshot().scope;
  if (!reportScopeCurrent(reportScope)) return;
  const partial = Boolean((kind === 'labels' ? labelReportCursor : eventReportCursor));
  if (!button || !target || !records.length) return;
  const period = isLabel
    ? (labelReportMode === 'daily' ? document.querySelector('#label-report-day')?.value : document.querySelector('#label-report-month')?.value)
    : (eventReportMode === 'daily' ? document.querySelector('#event-report-day')?.value : document.querySelector('#event-report-month')?.value);
  const mode = isLabel ? labelReportMode : eventReportMode;
  const pdfRecords = isLabel && mode === 'monthly'
    ? [...records].sort((left, right) => String(left.date || '').localeCompare(String(right.date || '')) || reportTimestamp(left.createdAt) - reportTimestamp(right.createdAt))
    : records;
  const labelDateGroups = [];
  if (isLabel && mode === 'monthly') {
    let previousDate = null;
    let groupIndex = -1;
    let rowInGroup = 0;
    for (const item of pdfRecords) {
      if (item.date !== previousDate) {
        previousDate = item.date;
        groupIndex += 1;
        rowInGroup = 0;
      }
      labelDateGroups.push({groupIndex, rowInGroup});
      rowInGroup += 1;
    }
  }
  const optionalLabelColumns = [
    ['Convênio', (item) => item.insurance], ['Cirurgia', (item) => item.procedureCode],
    ['Atendimento', (item) => item.encounterCode], ['Tipo', (item) => item.type],
    ['Valor', (item) => item.amount == null ? '' : `R$ ${Number(item.amount).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`],
    ['Credor', (item) => item.creditor], ['Plantonista(s)', (item) => item.staffSiglas?.join(', ')]
  ].filter(([, getValue]) => pdfRecords.some((item) => String(getValue(item) ?? '').trim()));
  const columns = isLabel
    ? ['#', 'Data', 'Nome do Paciente', ...optionalLabelColumns.map(([label]) => label)]
    : ['#', 'Data', 'Sigla da escala', 'Sigla do membro', 'Membro/Situação', 'Tipo', 'Descrição', 'Múltiplo', 'Substituto', 'Turno', 'Pagador', 'Credor', 'Valor (R$)'];
  const rows = isLabel
    ? pdfRecords.map((item, index) => [index + 1, formatRecordDate(item.date), item.patientName, ...optionalLabelColumns.map(([, getValue]) => getValue(item) || '')])
    : pdfRecords.map((item, index) => [index + 1, formatRecordDate(item.date), item.scheduleSigla || '', item.memberSigla || '', item.memberStatus, item.eventType, item.description, item.delayMultiple ?? '', item.substitute, item.shift, item.payer, item.creditor, item.amountToPay == null ? '' : Number(item.amountToPay).toLocaleString('pt-BR', {minimumFractionDigits: 2})]);
  const alertRowIndexes = isLabel ? pdfRecords.flatMap((item, index) => ['Particular', 'Complementação'].includes(item.type) ? [index] : []) : [];
  const alertCount = alertRowIndexes.length;
  button.disabled = true;
  let status = target.querySelector('.report-export-status');
  if (!status) {
    status = document.createElement('p');
    status.className = 'report-export-status';
    status.setAttribute('role', 'status');
    target.prepend(status);
  }
  status.textContent = 'Preparando PDF…';
  try {
    const {createAndSharePdf} = await loadReportPdfModule();
    if (!reportScopeCurrent(reportScope)) return;
    const title = isLabel ? 'ETIQUETAS SAHMT' : 'SAHMT · EVENTOS';
    const periodLabel = mode === 'monthly' ? formatReportMonth(period) : formatRecordDate(period);
    const reportPeriod = `${mode === 'daily' ? 'Relatório diário' : 'Relatório mensal'} de ${periodLabel} · ${pdfRecords.length} entrada(s)${isLabel ? ` · ${alertCount} alerta(s)` : ''}${partial ? ' · PARCIAL: há registros ainda não carregados' : ''}`;
    const result = await createAndSharePdf({title, period: reportPeriod, fileName: `SAHMT-${isLabel ? 'Etiquetas' : 'Eventos'}-${period}`, columns, rows, orientation: isLabel ? 'landscape' : undefined, alertRowIndexes, labelDateGroups});
    status.textContent = result === 'shared' ? 'PDF aberto no compartilhamento do aparelho.' : 'PDF gerado e baixado neste aparelho.';
  } catch (error) {
    status.textContent = error?.name === 'AbortError' ? 'Compartilhamento cancelado.' : `Não foi possível gerar o PDF. ${error?.message || ''}`;
  } finally {
    if (button.isConnected) button.disabled = !records.length;
  }
}

async function clinicalTrainingRequest(actor,loadId,action,input){
  const {createHtmlTrainingClient}=await import('./html-training.js');
  if(session.user?.uid!==actor.uid||loadId!==managementActivityLoad)throw Error('SESSION_CHANGED');
  const client=await createHtmlTrainingClient(actor);
  return client.api(action,input,{signal:AbortSignal.timeout(30000)});
}

async function loadManagementAreaActivities(area, {peopleRecords=false}={}) {
  cleanupDocumentTraining?.(); cleanupDocumentTraining=null;
  const detail = document.querySelector('#management-area-detail');
  const loadId = ++managementActivityLoad;
  const requestUid = session.user?.uid;
  if (!detail) return;
  if (!area) { detail.innerHTML = '<p class="empty-state">Selecione uma área.</p>'; return; }
  const areaDialog=detail.closest?.('.management-area-dialog');
  const cardsAllowed=()=>isCommunityCardAdminEntryVisible({areaId:area.id,target:deployment.target,
    enabled:fcProfessionalRegistrationEnabled,session,administrator:can('admin')});
  const peopleArea=area.id==='area-gestao-de-pessoas'&&(deployment.target==='FB'||cardsAllowed());
  const areaAllowed=typeof operationalContentAllowed!=='function'||operationalContentAllowed('gestao/'+area.id);
  areaDialog?.classList.toggle('management-area-dialog--people-menu',peopleArea&&areaAllowed&&!peopleRecords);
  const title=areaDialog?.querySelector('#management-area-dialog-title');
  if(title){
    title.textContent=peopleArea?'GESTÃO DE PESSOAS':'ÁREA DE GESTÃO';
    if(typeof operationalFolderState==='function')title.setAttribute('data-folder-state',operationalFolderState('gestao/'+area.id)||'');
  }
  const activityForm=areaDialog?.querySelector('[data-module-form]');
  if(activityForm)activityForm.hidden=!areaAllowed;
  const isClinical=area.id==='area-coordenacao-clinica';
  const clinicalAccess=isClinical&&session.accountMode!=='team'&&(can('admin')||
    (Array.isArray(area.managerUids)&&area.managerUids.includes(requestUid)&&operationalContentAllowed('gestao')));
  const clinicalArea=isClinical&&(areaAllowed||clinicalAccess);
  if(clinicalArea||areaDialog?.classList?.contains?.('clinical-area')){
    const actor=session.user;
    configureClinicalArea(areaDialog,detail,activityForm,clinicalArea,
      (action,input)=>clinicalTrainingRequest(actor,loadId,action,input),
      {institutional:areaAllowed||clinicalAccess,educationOnly:!areaAllowed,
       openQuiz:clinicalAccess&&deployment.target==='FB'&&typeof moduleHost!=='undefined'&&moduleHost.quizEnabled&&
         operationalFolderState('gestao/'+area.id)==='active'?()=>{
           rememberModuleNavigation(deployment.faBase);
           location.assign(deployment.faBase+'#/modulo/quiz-de-conhecimentos');
         }:null});
  }
  if (deployment.target === 'FB' && area.id === 'area-gestao-de-documentos') {
    detail.innerHTML = '<p class="loading" role="status">Carregando treinamentos…</p>';
    try {
      const {mountHtmlTrainings} = await import('./html-training.js');
      if (loadId !== managementActivityLoad || !detail.isConnected || session.user?.uid !== requestUid) return;
      const [,,,required,trainingId]=(globalThis.location?.hash||'').split('/');
      cleanupDocumentTraining = mountHtmlTrainings(detail, {
        user:session.user,profile:session.profile,
        showBiosafetyManual:true,documentManager:session.accountMode!=='team'&&Array.isArray(area.managerUids)&&area.managerUids.includes(session.user.uid),
        activitySelection:session.user.emailVerified===true&&session.accountMode!=='team'&&can('admin')?activitySelectionFor(session.user,'TRAINING'):null,
        initialTrainingId:required==='required'&&trainingId?decodeURIComponent(trainingId):'',
        isAreaInactive:()=>typeof operationalFolderState==='function'&&operationalFolderState('gestao/'+area.id)==='inactive',
        onActivityExit:()=>{if(typeof obligationBanner!=='undefined')obligationBanner?.setActivityActive(null);}
      });
    } catch (error) {
      if (loadId !== managementActivityLoad || !detail.isConnected || session.user?.uid !== requestUid) return;
      const route = '#/management/area-gestao-de-documentos';
      if (staleModuleFailure(error) && repairAppFiles({target: deployment.target, hash: route, automatic: true})) {
        detail.innerHTML = '<p class="loading" role="status">Atualizando os arquivos de Gestão de documentos…</p>';
        return;
      }
      detail.innerHTML = '<div class="empty-state" role="status"><p>Não foi possível carregar Gestão de documentos. Verifique a conexão e tente novamente.</p><button class="secondary-button" type="button" data-retry-document-training>Tentar novamente</button> <button class="secondary-button" type="button" data-repair-document-training>Atualizar arquivos do app</button></div>';
      detail.querySelector('[data-retry-document-training]')?.addEventListener('click', () => { void loadManagementAreaActivities(area); });
      detail.querySelector('[data-repair-document-training]')?.addEventListener('click', () => { repairAppFiles({target: deployment.target, hash: route}); });
    }
    return;
  }
  if(!areaAllowed){
    detail.innerHTML=renderOperationalFolderDirectory('gestao/'+area.id,{heading:false,folderState:operationalFolderState});
    const form=detail.closest('.management-area-dialog')?.querySelector('[data-module-form]');
    if(form)form.hidden=true;
    return;
  }
  if(peopleArea){
    const current=()=>loadId===managementActivityLoad&&detail.isConnected&&session.user?.uid===requestUid&&session.status==='signed-in';
    detail.innerHTML='<p role="status">Verificando acesso à Gestão de Pessoas…</p>';
    const affiliation=await import('./functional-access.js').then(({readOwnInstitutionalGroup})=>readOwnInstitutionalGroup(session.user)).catch(()=>null);
    if(!current())return;
    const teamActivities=affiliation==='team'&&session.accountMode!=='team';
    if(!teamActivities&&(!cardsAllowed()||peopleRecords)){
      if(activityForm)activityForm.hidden=true;
      detail.innerHTML='<p class="empty-state">Gestão de Pessoas está disponível para os efetivos.</p>';
      return;
    }
    const showMenu=()=>{void loadManagementAreaActivities(area);};
    if(!peopleRecords){
      const canEvaluate=teamActivities&&functionalEvaluationEnabled&&session.user?.emailVerified===true;
      cleanupDocumentTraining=mountPeopleActivityMenu(detail,{
        evaluationHref:canEvaluate?deployment.faBase+'#/functional-evaluation/gestao':'',current,
        onCards:cardsAllowed()?()=>{
          if(!current()||!cardsAllowed()||!areaDialog?.open)return;
          // FB only provides the shortcut. FA owns the shared Google session for FC.
          if(deployment.target==='FB')rememberModuleNavigation(deployment.faBase);
          location.assign(deployment.faBase+'#/community-cards/gestao');
        }:null,
        onRecords:teamActivities&&can('admin')?()=>{void loadManagementAreaActivities(area,{peopleRecords:true});}:null
      });
      detail.querySelector('#management-people-items :is(a,button)')?.focus({preventScroll:true});
      return;
    }
    cleanupDocumentTraining=Object.assign(()=>{},{goBack:()=>{if(!current())return false;showMenu();return true;}});
  }
  detail.innerHTML = `<header class="management-detail-heading"><div><p class="eyebrow">ATIVIDADES</p><h3>${escapeHtml(area.name || area.title || area.id)}</h3></div>${!clinicalArea&&can('managementActivityWrite') ? '<button class="secondary-button" type="button" id="new-area-activity">'+(peopleArea?'Criar atividade':'Nova atividade')+'</button>' : ''}</header><p class="loading">Carregando atividades…</p>`;
  detail.querySelector('#new-area-activity')?.addEventListener('click', () => {
    const form = document.querySelector('#activity-area');
    if (form) form.value = area.id;
    document.querySelector('[data-module-form]')?.scrollIntoView({behavior: 'smooth', block: 'center'});
    document.querySelector('[data-module-form] input[name="title"]')?.focus({preventScroll: true});
  });
  try {
    const {listManagementActivities, listManagementIndicators, listIndicatorMeasurements, listManagementActionPlans, listManagementActionPlanItems, listManagementDocuments, listManagementActivityScoreReviews} = await import('./data.js');
    const canReviewActivityPoints = can('managementManage') || (can('qualityManage') && area.id === 'area-gestao-da-qualidade') ||
      (can('managementRead') && Array.isArray(area.managerUids) && area.managerUids.includes(session.user.uid));
    const managesDocuments = canManageManagementDocuments(session.profile, area, session.user.uid);
    const [activities, indicators, plans, documents] = await Promise.all([
      ['managementRead', 'managementActivityWrite'].some(can) ? listManagementActivities(area.id) : Promise.resolve([]),
      ['managementRead', 'managementIndicatorsRead', 'managementIndicatorsWrite'].some(can) ? listManagementIndicators(area.id, {pageSize: 12}) : Promise.resolve([]),
      ['managementRead', 'managementPlansManage'].some(can) ? listManagementActionPlans(area.id, {pageSize: 20}) : Promise.resolve([]),
      area.id !== 'area-gestao-de-documentos' && (['managementRead', 'documentsManage'].some(can) || managesDocuments) ? listManagementDocuments(area.id, {includeInactive: managesDocuments, pageSize: managesDocuments ? 200 : 100, actorUid: session.user.uid}) : Promise.resolve([]),
    ]);
    if (loadId !== managementActivityLoad || !detail.isConnected || session.user?.uid !== requestUid) return;
    const [scoreReviews, measurements, planItems] = await Promise.all([
      canReviewActivityPoints && activities.some(item=>item.pointsEnabled===true) ? listManagementActivityScoreReviews(area.id, {pageSize: 50}) : [],
      Promise.all(indicators.map((indicator) => listIndicatorMeasurements(indicator.id, {pageSize: 6}))),
      plans.length ? listManagementActionPlanItems(plans.map((plan) => plan.id)) : []
    ]);
    const scoreReviewByActivity = new Map(scoreReviews.map((review) => [review.activityId, review]));
    const itemsByPlan = new Map();
    for (const item of planItems) {
      if (!itemsByPlan.has(item.planId)) itemsByPlan.set(item.planId, []);
      itemsByPlan.get(item.planId).push(item);
    }
    if (loadId !== managementActivityLoad || !detail.isConnected || session.user?.uid !== requestUid) return;
    const indicatorsView = indicators.length ? `<section class="management-indicators"><h4>Indicadores · ${indicators.length}</h4><div class="indicator-grid">${indicators.map((indicator, index) => {
      const recent = measurements[index] || [];
      const latest = recent[0];
      const trend = indicator.direction === 'MAX' ? 'Meta máxima' : indicator.direction === 'TARGET' ? 'Meta exata' : 'Meta mínima';
      const period = indicatorPeriodValue(indicator.frequency);
      return `<article class="indicator-card"><h5>${escapeHtml(indicator.name)}</h5><p>${escapeHtml(indicator.description || '')}</p><strong>Meta: ${escapeHtml(indicator.target)} ${escapeHtml(indicator.unit || '')}</strong><small class="record-meta">${trend} · ${escapeHtml(indicator.frequency || '')}</small>${latest ? `<small>Última medição (${escapeHtml(latest.period)}): ${escapeHtml(latest.value)} ${escapeHtml(indicator.unit || '')} · ${latest.status === 'MET' ? 'Meta atingida' : 'Meta pendente'}</small>${latest.notes ? `<small>${escapeHtml(latest.notes)}</small>` : ''}` : '<small>Sem medições registradas.</small>'}${can('managementIndicatorsWrite') ? `<form class="indicator-measure-form" data-indicator-id="${escapeHtml(indicator.id)}"><label>Período<input name="period" required maxlength="8" placeholder="2026-09" value="${period}"></label><label>Valor<input name="value" type="number" step="any" required></label><label>Observação<input name="notes" maxlength="800"></label><button class="secondary-button" type="submit">Registrar medição</button></form>` : ''}</article>`;
    }).join('')}</div></section>` : `<section class="management-indicators"><h4>Indicadores</h4><p class="empty-state">${can('managementIndicatorsWrite') ? 'Nenhum indicador cadastrado nesta área.' : 'Nenhum indicador disponível nesta área.'}</p></section>`;
    const indicatorForm = can('managementIndicatorsWrite') ? `<details class="quick-form indicator-create"><summary>Novo indicador</summary><form id="indicator-create-form"><input type="hidden" name="managementAreaId" value="${escapeHtml(area.id)}"><div class="form-grid"><label>Nome<input name="name" required maxlength="120"></label><label>Unidade<input name="unit" maxlength="40" placeholder="%, dias, unidades"></label><label>Meta<input name="target" type="number" step="any" required></label><label>Direção da meta<select name="direction"><option value="MIN">Atingir ou superar</option><option value="MAX">Manter até o limite</option><option value="TARGET">Atingir valor exato</option></select></label><label>Frequência<select name="frequency"><option value="MONTHLY">Mensal</option><option value="WEEKLY">Semanal</option><option value="QUARTERLY">Trimestral</option><option value="SEMIANNUAL">Semestral</option><option value="YEARLY">Anual</option></select></label></div><label>Descrição<textarea name="description" rows="2" maxlength="500"></textarea></label><button class="primary-button" type="submit">Criar indicador</button></form></details>` : '';
    const planForm = can('managementPlansManage') ? `<details class="quick-form"><summary>Novo plano de ação</summary><form id="action-plan-create-form"><input type="hidden" name="managementAreaId" value="${escapeHtml(area.id)}"><div class="form-grid"><label>Título<input name="title" required maxlength="160"></label><label>Prazo<input name="dueAt" type="date"></label><label>Prioridade<select name="priority"><option>Normal</option><option>Alta</option><option>Urgente</option></select></label></div><label>Descrição<textarea name="description" rows="2" maxlength="1200"></textarea></label><button class="primary-button" type="submit">Criar plano</button></form></details>` : '';
    const assignmentEditor = can('managementManage') ?
      deployment.target==='FB'&&session.accountMode!=='team'&&session.user?.emailVerified===true&&can('usersManage')
      ? '<div class="mp-next"><button class="secondary-button" type="button" data-area-links="managers">Cadastrar gestores</button> <button class="secondary-button" type="button" data-area-links="members">Editar integrantes</button></div>'
      : `<details class="quick-form management-assignment-editor"><summary>Gestores e equipe</summary><p>Vincule contas pelos UIDs Firebase copiados na Administração. Use um UID por linha; nomes e e-mails não são armazenados aqui.</p><form id="management-assignment-form"><input type="hidden" name="version" value="${Number.isInteger(area.version) && area.version >= 0 ? area.version : 0}"><div class="form-grid"><label>UIDs de gestores<textarea name="managerUids" rows="3" maxlength="12999" placeholder="UID Firebase, um por linha">${escapeHtml((Array.isArray(area.managerUids) ? area.managerUids : []).join('\n'))}</textarea></label><label>UIDs da equipe<textarea name="memberUids" rows="3" maxlength="12999" placeholder="UID Firebase, um por linha">${escapeHtml((Array.isArray(area.memberUids) ? area.memberUids : []).join('\n'))}</textarea></label></div><button class="secondary-button" type="submit">Salvar vínculos</button><p class="record-meta" id="management-assignment-status" role="status" aria-live="polite"></p></form></details>` : '';
    const plansView = `<section class="management-plans"><h4>Planos de ação · ${plans.length}</h4>${planItems.length >= 200 ? '<p class="sync-state">Exibindo até 200 ações detalhadas. Os planos continuam disponíveis.</p>' : ''}${plans.length ? `<ul class="record-list">${plans.map((plan) => {
      const items = itemsByPlan.get(plan.id) || [];
      const action = plan.responsibleUid === session.user.uid && plan.status === 'OPEN' ? `<button class="secondary-button" type="button" data-plan-id="${escapeHtml(plan.id)}" data-next-status="IN_PROGRESS">Iniciar plano</button>` : plan.responsibleUid === session.user.uid && plan.status === 'IN_PROGRESS' ? `<button class="secondary-button" type="button" data-plan-id="${escapeHtml(plan.id)}" data-next-status="COMPLETED">Concluir plano</button>` : '';
      const itemRows = items.length ? `<ul class="action-plan-item-list">${items.map((item) => {
        const responsibleUids = Array.isArray(item.responsibleUids) ? item.responsibleUids : [];
        const responsible = responsibleUids.includes(session.user.uid);
        return `<li><span>${escapeHtml(item.description)}${item.dueAt ? ` · Prazo ${escapeHtml(formatRecordDate(item.dueAt))}` : ''}${Object.hasOwn(managementPeriods,item.periodicity) ? ` · ${managementPeriods[item.periodicity]}` : ''}</span><small>${item.status === 'COMPLETED' ? 'Concluída' : `${responsibleUids.length} responsável(is)`}</small>${item.status === 'OPEN' && responsible ? `<button class="secondary-button" type="button" data-plan-item-complete="${escapeHtml(item.id)}">Concluir ação</button>` : ''}</li>`;
      }).join('')}</ul>` : '<small class="record-meta">Nenhuma ação detalhada adicionada.</small>';
      const itemForm = can('managementPlansManage') && plan.responsibleUid === session.user.uid && plan.status !== 'COMPLETED' ? `<form class="action-plan-item-form" data-plan-item-form="${escapeHtml(plan.id)}"><label>Próxima ação<input name="description" required maxlength="500" placeholder="Descreva uma ação objetiva"></label><label>Prazo<input name="dueAt" type="date"></label><label>UIDs dos responsáveis · até 20 membros desta área<textarea name="responsibleUids" rows="2" maxlength="2600">${escapeHtml(session.user.uid)}</textarea></label><button class="secondary-button" type="submit">Adicionar ação</button></form>` : '';
      return `<li><strong>${escapeHtml(plan.title)}</strong>${plan.description ? `<small>${escapeHtml(plan.description)}</small>` : ''}<small class="record-meta">${escapeHtml(plan.status)} · ${escapeHtml(plan.priority)}${plan.dueAt ? ` · Prazo ${escapeHtml(formatRecordDate(plan.dueAt))}` : ''} · ${items.length} ação(ões)</small>${itemRows}${itemForm}${action}</li>`;
    }).join('')}</ul>` : '<p class="empty-state">Nenhum plano de ação nesta área.</p>'}</section>`;
    const documentForm = managesDocuments ? `<details class="quick-form" id="management-document-editor"><summary><svg class="document-action-icon" data-document-icon="edit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 16-1 5 5-1L21 7l-4-4L4 16ZM14 6l4 4M4 16l4 4"/></svg><span>Adicionar ou editar documento</span></summary><form id="management-document-form"><input type="hidden" name="managementAreaId" value="${escapeHtml(area.id)}"><input type="hidden" name="documentId"><input type="hidden" name="documentCollection" value="scopedDocuments"><input type="hidden" name="version" value="0"><div class="form-grid"><label>Título<input name="title" required maxlength="160"></label><label>Categoria<input name="category" required maxlength="80" list="management-document-categories" placeholder="Escolha ou informe a categoria"><datalist id="management-document-categories"><option value="Protocolos"><option value="ROPs"><option value="Documentos administrativos"><option value="Organograma"></datalist></label><label data-document-audience>Público<select name="audienceGroup"><option value="GENERAL">Acesso geral</option><option value="RESTRICTED">Acesso restrito</option></select></label><label>Link do Google Drive ou Docs<input name="driveUrl" type="url" required maxlength="800" placeholder="https://drive.google.com/file/d/…/view"></label><label class="contact-active-field"><input name="requiredReading" type="checkbox"> Leitura requerida</label><label class="contact-active-field"><input name="active" type="checkbox" checked> Documento ativo</label></div><label>Descrição<textarea name="description" rows="2" maxlength="1200"></textarea></label><div class="admin-user-actions"><button class="primary-button" type="submit"><svg class="document-action-icon" data-document-icon="save" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 3h13l4 4v14H3V3h1ZM7 3v6h9V3M7 21v-8h10v8"/></svg><span>Salvar documento</span></button><button class="secondary-button" type="button" id="management-document-reset"><svg class="document-action-icon" data-document-icon="add" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 4v16M4 12h16"/></svg><span>Novo documento</span></button></div><p id="management-document-status" class="record-meta" role="status" aria-live="polite"></p></form></details>` : '';
    const documentOptions = {canEdit: managesDocuments};
    documentOptions.htmlTrainingOnly = area.id === 'area-gestao-de-documentos';
    const documentsView = `<section class="management-documents"><h4>${documentOptions.htmlTrainingOnly ? 'Gestão de Documentos · Treinamentos HTML' : `Documentos · ${documents.length}`}</h4>${area.id === 'area-gestao-de-documentos'
      ? '<div class="empty-state" role="status"><strong>Novo modelo de treinamentos em preparação</strong><p>Esta área receberá os textos HTML, a ciência da leitura, a avaliação e as sugestões. As ROPs terão auditoria para gestor e administrador.</p><p>Os materiais serão disponibilizados após a integração do novo modelo.</p></div>' + renderManagementDocumentFolders([], documentOptions)
      : documents.length ? renderCatalogFolders(documents, item => renderManagementDocumentCard(item, documentOptions), {scope: 'documents', listClass: 'record-list', fallback: 'Outros documentos'})
      : '<p class="empty-state">Nenhum documento publicado nesta área.</p>'}</section>`;

    const equipmentView = area.id === 'area-gestao-de-equipamentos'
      ? can('equipmentManage') ? '<div id="equipment-management-root"></div>' : '<section class="equipment-manager"><h4>Equipamentos</h4><p class="empty-state">Esta área exige a permissão Gerenciar equipamentos.</p></section>'
      : '';
    detail.innerHTML = `<header class="management-detail-heading"><div><p class="eyebrow">${activities.length} ATIVIDADE(S)</p><h3>${escapeHtml(area.name || area.title || area.id)}</h3></div>${!clinicalArea&&can('managementActivityWrite') ? '<button class="secondary-button" type="button" id="new-area-activity">'+(peopleArea?'Criar atividade':'Nova atividade')+'</button>' : ''}</header>${assignmentEditor}${deployment.target==='FB'?'':indicatorForm+planForm}${documentsView}${documentOptions.htmlTrainingOnly ? '' : documentForm}${equipmentView}${indicatorsView}${plansView}${activities.length ? `<ul class="record-list">${activities.map((item) => {
      const responsible = item.responsibleUids?.includes(session.user.uid);
      const scoreReview = scoreReviewByActivity.get(item.id);
      const action = responsible && item.status === 'OPEN' ? `<button class="secondary-button" type="button" data-activity-id="${escapeHtml(item.id)}" data-next-status="IN_PROGRESS">Iniciar</button>` :
        responsible && item.status === 'IN_PROGRESS' && !item.evidenceRequired ? `<button class="secondary-button" type="button" data-activity-id="${escapeHtml(item.id)}" data-next-status="COMPLETED">Concluir${item.pointsEnabled ? ` · ${escapeHtml(item.points)} pts a validar` : ''}</button>` : '';
      const scoreReviewLabel = ({PENDING_VALIDATION: 'Revisão de pontos aguardando processamento.', APPROVED: 'Pontuação aprovada e creditada.', REJECTED: 'Pontuação recusada.', NEEDS_REVIEW: 'Dados divergentes; solicite reconciliação da Administração.'})[scoreReview?.status] || '';
      const reviewAction = canReviewActivityPoints && !responsible && item.status === 'COMPLETED' && item.pointsEnabled === true && !scoreReview
        ? `<div class="activity-score-review-actions"><small>Pontos aguardam aprovação independente.</small><button class="secondary-button" type="button" data-activity-score-review="${escapeHtml(item.id)}" data-review-decision="APPROVE">Aprovar ${escapeHtml(item.points)} pts</button><button class="text-button" type="button" data-activity-score-review="${escapeHtml(item.id)}" data-review-decision="REJECT">Recusar</button></div>` : '';
      const taskApproval = deployment.target === 'FB' && canReviewActivityPoints && !responsible && managementTaskIsReviewable(item)
        ? '<a class="secondary-button" href="' + deployment.faBase + '#/fi-control/acoes">Revisar e pontuar em Ações</a>' : '';
      const scoreReviewNote = scoreReview?.validationMessage || scoreReview?.note ? `<small>${escapeHtml(scoreReview.validationMessage || scoreReview.note)}</small>` : '';
      const canCancel = (item.createdByUid === session.user.uid || can('managementManage')) && ['OPEN', 'IN_PROGRESS'].includes(item.status);
      const cancelAction = canCancel ? `<button class="text-button" type="button" data-cancel-activity="${escapeHtml(item.id)}">Cancelar</button>` : '';
      const overdue = item.dueAt && item.dueAt < todayInputValue() && ['OPEN', 'IN_PROGRESS'].includes(item.status);
      const evidenceNote = responsible && item.status === 'IN_PROGRESS' && item.evidenceRequired ? '<small>Conclusão aguarda a evidência obrigatória.</small>' : '';
      const participant = item.participantUids?.includes(session.user.uid);
      const canReadConversation = can('managementRead') || item.createdByUid === session.user.uid || responsible || participant;
      const interactions = canReadConversation ? `<details class="activity-interactions" data-activity-interactions="${escapeHtml(item.id)}" data-read-all="${canReadConversation}"><summary>Interações${participant && !responsible ? ' · Participante' : ''} · Ver ou comentar</summary><ul class="activity-interaction-list"><li class="loading">Carregando quando abrir…</li></ul><form class="activity-interaction-form"><label>Comentário<textarea name="content" rows="2" maxlength="1000" required></textarea></label><button class="secondary-button" type="submit">Enviar comentário</button></form></details>` : '';
      const assigneeCount = Array.isArray(item.responsibleUids) ? item.responsibleUids.length : 0;
      const participantCount = Array.isArray(item.participantUids) ? item.participantUids.length : 0;
      const scored=item.pointsEnabled===true&&['OPEN','IN_PROGRESS','COMPLETED'].includes(item.status);
      const progress=item.status==='COMPLETED'?'green':item.status==='IN_PROGRESS'?'yellow':'red';
      return `<li${responsible&&['OPEN','IN_PROGRESS'].includes(item.status)?' data-ane-task="'+escapeHtml(item.title||'Atividade de gestão')+'"':''}${scored?' data-scored-card data-progress-color="'+progress+'"':''}><strong>${escapeHtml(item.title || 'Atividade')}</strong>${item.description ? `<small>${escapeHtml(item.description)}</small>` : ''}<small class="record-meta">${overdue ? 'Atrasada' : escapeHtml(item.status || 'OPEN')}${item.priority ? ` · ${escapeHtml(item.priority)}` : ''}${item.dueAt ? ` · Prazo ${escapeHtml(formatRecordDate(item.dueAt))}` : ''}${Object.hasOwn(managementPeriods,item.periodicity) ? ` · ${managementPeriods[item.periodicity]}` : ''}${assigneeCount > 1 ? ` · Equipe responsável: ${assigneeCount}` : ''}${participantCount ? ` · Participantes: ${participantCount}` : ''}</small>${evidenceNote}${scoreReviewLabel ? `<small class="record-meta">${scoreReviewLabel}</small>${scoreReviewNote}` : ''}${action}${reviewAction}${taskApproval}${cancelAction}${interactions}</li>`;
    }).join('')}</ul>` : '<p class="empty-state">Nenhuma atividade nesta área.</p>'}`;
    const areaButton=Array.from(document.querySelectorAll('[data-management-area]')).find(b=>b.dataset.managementArea===area.id);
    if(areaButton){
      const tasks=activities.filter(t=>t.pointsEnabled===true&&['OPEN','IN_PROGRESS','COMPLETED'].includes(t.status));
      if(tasks.length)areaButton.dataset.progressColor=tasks.every(t=>t.status==='COMPLETED')?'green':tasks.every(t=>t.status==='OPEN')?'red':'yellow';
      else delete areaButton.dataset.progressColor;
    }
    if (area.id === 'area-gestao-de-equipamentos' && can('equipmentManage')) {
      const {mountEquipmentManager} = await import('./equipment.js');
      await mountEquipmentManager(detail.querySelector('#equipment-management-root'), {managementAreaId: area.id, uid: session.user.uid});
    }
    detail.querySelector('#new-area-activity')?.addEventListener('click', () => {
      const form = document.querySelector('#activity-area');
      if (form) form.value = area.id;
      document.querySelector('[data-module-form]')?.scrollIntoView({behavior: 'smooth', block: 'center'});
      document.querySelector('[data-module-form] input[name="title"]')?.focus({preventScroll: true});
    });
    const assignmentForm = detail.querySelector('#management-assignment-form');
    assignmentForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const status = form.querySelector('#management-assignment-status');
      const values = Object.fromEntries(new FormData(form).entries());
      try {
        const managers = parseManagementUids(values.managerUids);
        const members = parseManagementUids(values.memberUids);
        button.disabled = true;
        status.textContent = 'Salvando gestores e equipe no Firestore…';
        const {updateManagementAreaAssignments} = await import('./data.js');
        const updated = await updateManagementAreaAssignments(area.id, {
          managerUids: managers, memberUids: members, version: Number(values.version)
        }, session.user.uid);
        area.managerUids = updated.managerUids;
        area.memberUids = updated.memberUids;
        area.version = updated.version;
        form.elements.managerUids.value = managers.join('\n');
        form.elements.memberUids.value = members.join('\n');
        form.elements.version.value = String(updated.version);
        status.textContent = `Vínculos atualizados · ${managers.length} gestor(es) · ${members.length} pessoa(s) na equipe.`;
      } catch (error) {
        status.textContent = error.message || 'Não foi possível salvar os vínculos.';
      } finally {
        button.disabled = false;
      }
    });
    bindManagementDocumentAccessPanels(detail);
    const trainingIds = documents.map(trainingActivityId).filter(Boolean);
    if (trainingIds.length&&(typeof folderSwitches==='undefined'||folderSwitches.automatic('gestao/'+area.id))) {
      const data=await import('./evaluation-data.js');
      if (loadId !== managementActivityLoad || session.user?.uid !== requestUid || !detail.isConnected) return;
      cleanupDocumentTraining=data.watchTrainingParticipation({actorUid:requestUid,activityIds:trainingIds,onData(snapshot){
        if(loadId !== managementActivityLoad || session.user?.uid !== requestUid || !detail.isConnected)return;
        if(snapshot.confirmed!==true){for(const button of detail.querySelectorAll('[data-training-activity]')){delete button.dataset.anePending;delete button.dataset.trainingState;button.title='Aguardando confirmação do progresso no servidor.';}return;}
        for(const button of detail.querySelectorAll('[data-training-activity]')){
          const activity=snapshot.activities.find(row=>row.id===button.dataset.trainingActivity);
          paintTrainingButton(button,trainingParticipationState(activity,snapshot.participations,{uid:requestUid}));
        }
      },onError(){
        // Never show a stale green confirmation when permission or connectivity fails.
        for(const button of detail.querySelectorAll('.training-state-button')){delete button.dataset.anePending;delete button.dataset.trainingState;button.title='Progresso não confirmado. Atualize a consulta.';}
      }});
    }
    const documentEditor = detail.querySelector('#management-document-form');
    const resetDocumentEditor = () => {
      documentEditor?.reset();
      if (!documentEditor) return;
      documentEditor.elements.documentId.value = '';
      documentEditor.elements.documentCollection.value = 'scopedDocuments';
      documentEditor.elements.audienceGroup.disabled = false;
      documentEditor.querySelector('[data-document-audience]').hidden = false;
      documentEditor.elements.version.value = '0';
      documentEditor.elements.managementAreaId.value = area.id;
      documentEditor.dataset.mutationId = '';
      documentEditor.elements.active.checked = true;
      const status = documentEditor.querySelector('#management-document-status');
      if (status) status.textContent = '';
      const editor = detail.querySelector('#management-document-editor');
      if (editor) editor.open = false;
    };
    detail.querySelector('#management-document-reset')?.addEventListener('click', resetDocumentEditor);
    documentEditor?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      const status = form.querySelector('#management-document-status');
      submit.disabled = true;
      if (status) status.textContent = 'Salvando metadados no Firestore…';
      try {
        const {saveManagementDocument} = await import('./data.js');
        const values = Object.fromEntries(new FormData(form).entries());
        values.documentId = values.documentId || (form.dataset.mutationId ||= crypto.randomUUID());
        values.active = form.elements.active.checked;
        values.requiredReading = form.elements.requiredReading.checked;
        await saveManagementDocument(values, session.user.uid);
        resetDocumentEditor();
        notice = 'Documento vinculado à área no Firestore. O arquivo permanece no Drive.';
        await render();
      } catch (error) {
        submit.disabled = false;
        if (status) status.textContent = error.message || 'Não foi possível salvar o documento.';
      }
    });
    detail.querySelectorAll('[data-document-edit]').forEach((button) => button.addEventListener('click', () => {
      const item = documents.find((document) => (document.documentCollection || 'documents') + '/' + document.id === button.dataset.documentEdit);
      if (!item || !documentEditor) return;
      const accessPanel = button.closest('.management-document-dialog');
      if (accessPanel) {
        accessPanel.dataset.closeAction = 'edit';
        accessPanel.close();
      }
      documentEditor.elements.documentId.value = item.id;
      documentEditor.elements.documentCollection.value = item.documentCollection || 'documents';
      documentEditor.elements.audienceGroup.value = item.audienceGroup || 'GENERAL';
      documentEditor.elements.audienceGroup.disabled = !item.audienceGroup;
      documentEditor.querySelector('[data-document-audience]').hidden = !item.audienceGroup;
      documentEditor.elements.version.value = String(item.version);
      documentEditor.elements.managementAreaId.value = item.managementAreaId;
      documentEditor.elements.title.value = item.title;
      documentEditor.elements.description.value = item.description || '';
      documentEditor.elements.driveUrl.value = item.driveUrl;
      documentEditor.elements.category.value = item.category;
      documentEditor.elements.active.checked = item.active === true;
      documentEditor.elements.requiredReading.checked = item.requiredReading === true;
      detail.querySelector('#management-document-editor').open = true;
      documentEditor.scrollIntoView({behavior: 'smooth', block: 'center'});
      documentEditor.elements.title.focus({preventScroll: true});
    }));
    detail.querySelector('#indicator-create-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const {createManagementIndicator} = await import('./data.js');
        await createManagementIndicator(Object.fromEntries(new FormData(form).entries()), session.user.uid);
        notice = 'Indicador criado no Firestore.';
        await loadManagementAreaActivities(area);
        const createPanel = document.querySelector('.indicator-create');
        if (createPanel) createPanel.open = true;
      } catch (error) {
        submit.disabled = false;
        notice = `Não foi possível criar o indicador. ${error.message || ''}`;
        await render();
      }
    });
    detail.querySelectorAll('.indicator-measure-form').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const indicator = indicators.find((item) => item.id === form.dataset.indicatorId);
        const {recordIndicatorMeasurement} = await import('./data.js');
        const result = await recordIndicatorMeasurement(indicator, Object.fromEntries(new FormData(form).entries()), session.user.uid);
        notice = result.status === 'MET' ? 'Medição registrada; meta atingida.' : 'Medição registrada; meta pendente.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        submit.disabled = false;
        notice = `Não foi possível registrar a medição. ${error.message || ''}`;
        await render();
      }
    }));
    detail.querySelector('#action-plan-create-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const {createManagementActionPlan} = await import('./data.js');
        await createManagementActionPlan(Object.fromEntries(new FormData(form).entries()), session.user.uid);
        notice = 'Plano de ação criado no Firestore e atribuído a você.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        submit.disabled = false;
        notice = `Não foi possível criar o plano. ${error.message || ''}`;
        await render();
      }
    });
    detail.querySelectorAll('[data-plan-id]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const {transitionManagementActionPlan} = await import('./data.js');
        await transitionManagementActionPlan(button.dataset.planId, button.dataset.nextStatus, session.user.uid);
        await loadManagementAreaActivities(area);
      } catch (error) {
        button.disabled = false;
        const message = document.createElement('small');
        message.className = 'form-error';
        message.textContent = error.message || 'Não foi possível atualizar o plano.';
        button.after(message);
      }
    }));
    detail.querySelectorAll('[data-plan-item-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const {createManagementActionPlanItem} = await import('./data.js');
        form.dataset.itemId ||= crypto.randomUUID();
        await createManagementActionPlanItem({planId: form.dataset.planItemForm, itemId: form.dataset.itemId, ...Object.fromEntries(new FormData(form).entries())}, session.user.uid);
        notice = 'Ação adicionada ao plano.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        submit.disabled = false;
        const message = document.createElement('small');
        message.className = 'form-error';
        message.textContent = error.message || 'Não foi possível adicionar a ação.';
        form.append(message);
      }
    }));
    detail.querySelectorAll('[data-plan-item-complete]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const {completeManagementActionPlanItem} = await import('./data.js');
        await completeManagementActionPlanItem(button.dataset.planItemComplete, session.user.uid);
        notice = 'Ação concluída.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        button.disabled = false;
        const message = document.createElement('small');
        message.className = 'form-error';
        message.textContent = error.message || 'Não foi possível concluir a ação.';
        button.after(message);
      }
    }));
    detail.querySelectorAll('[data-activity-interactions]').forEach((panel) => {
      panel.addEventListener('toggle', () => {
        if (panel.open && panel.dataset.loaded !== 'true') void loadActivityInteractions(panel, panel.dataset.activityInteractions);
      });
      panel.querySelector('form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        try {
          const {addActivityInteraction} = await import('./data.js');
          await addActivityInteraction(panel.dataset.activityInteractions, form.elements.content.value, session.user.uid);
          form.reset();
          panel.dataset.loaded = 'false';
          await loadActivityInteractions(panel, panel.dataset.activityInteractions);
          submit.disabled = false;
        } catch (error) {
          submit.disabled = false;
          const message = document.createElement('small');
          message.className = 'form-error';
          message.textContent = error.message || 'Não foi possível enviar o comentário.';
          form.after(message);
        }
      });
    });
    detail.querySelectorAll('[data-activity-id]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const data = await import('./data.js');
        if (button.dataset.nextStatus === 'COMPLETED') {
          const result = await data.completeManagementActivity(button.dataset.activityId, session.user.uid);
          notice = result.pointsPending ? 'Ação concluída. A pontuação ficou pendente de validação.' : 'Ação concluída.';
        } else {
          await data.transitionManagementActivity(button.dataset.activityId, button.dataset.nextStatus, session.user.uid);
        }
        await loadManagementAreaActivities(area);
      } catch (error) {
        button.disabled = false;
        const notice = document.createElement('small');
        notice.className = 'form-error';
        notice.textContent = error.message || 'Não foi possível atualizar a atividade.';
        button.after(notice);
      }
    }));
    detail.querySelectorAll('[data-activity-score-review]').forEach((button) => button.addEventListener('click', async () => {
      const decision = button.dataset.reviewDecision;
      const promptText = decision === 'APPROVE'
        ? 'Observação da aprovação (opcional):'
        : 'Explique por que a pontuação foi recusada:';
      const note = window.prompt(promptText, decision === 'APPROVE' ? '' : '');
      if (note === null) return;
      if (decision === 'APPROVE' && !window.confirm(`Aprovar ${button.textContent.match(/\d+/)?.[0] || 'a'} pontos? O lançamento não pode ser revertido automaticamente.`)) return;
      button.disabled = true;
      try {
        const {submitManagementActivityScoreReview} = await import('./data.js');
        await submitManagementActivityScoreReview(button.dataset.activityScoreReview, session.user.uid, decision, note);
        notice = 'Decisão registrada. O Apps Script processará o ledger de pontos periodicamente.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        button.disabled = false;
        const message = document.createElement('small');
        message.className = 'form-error';
        message.textContent = error.message || 'Não foi possível registrar a revisão dos pontos.';
        button.after(message);
      }
    }));
    detail.querySelectorAll('[data-cancel-activity]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Cancelar esta atividade? O cancelamento ficará registrado no histórico.')) return;
      button.disabled = true;
      try {
        const {cancelManagementActivity} = await import('./data.js');
        await cancelManagementActivity(button.dataset.cancelActivity, session.user.uid);
        notice = 'Atividade cancelada.';
        await loadManagementAreaActivities(area);
      } catch (error) {
        button.disabled = false;
        const message = document.createElement('small');
        message.className = 'form-error';
        message.textContent = error.message || 'Não foi possível cancelar a atividade.';
        button.after(message);
      }
    }));
  } catch (error) {
    if (loadId !== managementActivityLoad || !detail.isConnected || session.user?.uid !== requestUid) return;
    detail.innerHTML = `<p class="empty-state">Não foi possível carregar as atividades. ${escapeHtml(error.message || '')}</p>`;
  }


}

async function loadActivityInteractions(panel, activityId) {
  const list = panel.querySelector('.activity-interaction-list');
  if (!list) return;
  list.innerHTML = '<li class="loading">Carregando interações…</li>';
  try {
    const {listActivityInteractions, getActivityScoreReview} = await import('./data.js');
    const [items, scoreReview] = await Promise.all([
      listActivityInteractions(activityId, session.user.uid, {canReadAll: panel.dataset.readAll === 'true', pageSize: 20}),
      getActivityScoreReview(activityId)
    ]);
    if (!panel.isConnected) return;
    panel.dataset.loaded = 'true';
    const reviewState = ({PENDING_VALIDATION: 'Solicitação de pontuação aguardando processamento.', APPROVED: 'Pontuação aprovada e creditada.', REJECTED: 'Pontuação recusada.', NEEDS_REVIEW: 'Dados divergentes; solicite reconciliação da Administração.'})[scoreReview?.status];
    const reviewNote = scoreReview?.validationMessage || scoreReview?.note ? ` ${escapeHtml(scoreReview.validationMessage || scoreReview.note)}` : '';
    const reviewMarkup = reviewState ? `<li><small class="record-meta">${reviewState}${reviewNote}</small></li>` : '';
    list.innerHTML = `${reviewMarkup}${items.length ? items.map((item) => {
      const pointStatus = item.pointsStatus === 'PENDING_VALIDATION'
        ? scoreReview?.status === 'APPROVED' ? ' · Pontuação aprovada e creditada' : scoreReview?.status === 'REJECTED' ? ' · Pontuação recusada pela Gestão' : ' · Pontuação pendente de aprovação'
        : '';
      return `<li><small class="record-meta">${escapeHtml(interactionDateTime(item.createdAt))} · ${item.uid === session.user.uid ? 'Você' : 'Equipe'}${pointStatus}</small><p>${escapeHtml(item.content)}</p></li>`;
    }).join('') : '<li class="empty-state">Nenhum comentário ainda.</li>'}`;
  } catch (error) {
    if (!panel.isConnected) return;
    panel.dataset.loaded = 'false';
    list.innerHTML = `<li class="empty-state">Não foi possível carregar os comentários. ${escapeHtml(error.message || '')}</li>`;
  }
}

function formatRecordDate(value) {
  return formatDisplayDate(value);
}

function interactionDateTime(value) {
  return formatDisplayDateTime(value);
}

function todayInputValue() {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function indicatorPeriodValue(frequency) {
  const month = todayInputValue();
  if (frequency === 'YEARLY') return month.slice(0, 4);
  if (frequency === 'SEMIANNUAL') return month.slice(0,4)+'-S'+(month.slice(5,7)<='06'?1:2);
  if (frequency === 'QUARTERLY') return `${month.slice(0, 4)}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`;
  if (frequency === 'WEEKLY') {
    const date = new Date(`${month}T12:00:00-03:00`);
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
  return month.slice(0, 7);
}

async function populateSelect(selector, items, prompt) {
  const select = document.querySelector(selector);
  if (!select) return;
  select.innerHTML = `<option value="">${escapeHtml(prompt)}</option>${items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || item.title || item.label || item.id)}</option>`).join('')}`;
}

async function bindModuleForm(route) {
  if (route === 'training') return;
  document.querySelector('[data-module-form]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    if (route === 'events') {
      if (submit.disabled) return;
      form.dataset.eventSaving = 'true';
    }
    // Release editable focus before saving; Safari must not restore input zoom.
    const focusedControl = document.activeElement;
    if (route === 'labels' && focusedControl?.matches?.('input, select, textarea') && form.contains(focusedControl)) focusedControl.blur();
    submit.disabled = true;
    const values = Object.fromEntries(new FormData(form).entries());
    const actorUid = session.user.uid;
    const draftCheckpoint = operationalDrafts.checkpoint?.(form);
    const entryGeneration = labelEntryGeneration;
    const currentLabelSave = () => session.user?.uid === actorUid && entryGeneration === labelEntryGeneration && form.isConnected;
    const manualLabelEntry = route === 'labels' && (form.dataset.labelEntrySource === 'manual' || Boolean(values.editLabelId));
    const cameraLabelEntry = route === 'labels' && !manualLabelEntry && form.dataset.labelEntrySource === 'camera';
    if (route === 'labels') {
      pendingLabelImageShare = null;
      document.querySelector('.label-share-ready')?.remove();
    }
    if (manualLabelEntry) updateLabelManualConfirmation('pending', actorUid);
    if (cameraLabelEntry) updateLabelCameraConfirmation('pending', actorUid);
    const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(new Date());
    try {
      if (route === 'people') {
        const {saveContact} = await import('./fi-admin-data.js');
        await saveContact({...values, active: form.elements.active.checked}, session.user.uid);
        notice = 'Contato salvo no Firestore.';
        await render();
        return;
      }

      let collectionName; let record;
      if (route === 'events') {
        if (!canManageScheduleEvents()) throw Object.assign(new Error('Permissão de lançamento revogada.'), {code: 'permission-denied'});
        // FormData omits disabled controls. V1 locks automatically completed
        // controls, so read their values directly before validating/saving.
        for (const name of ['memberStatus', 'description', 'delayMultiple', 'substitute', 'shift', 'payer', 'creditor', 'amountToPay']) {
          values[name] = form.elements[name]?.value ?? '';
        }
        values.eventType = form.elements.eventType.value;
        if (form.elements.amountToPay.validity.badInput) throw new Error('Informe um valor válido, igual ou maior que zero.');
        validateEventForm(values);
        const actorName = String(session.profile?.displayName || '').trim().slice(0, 120);
        const eventRecord = {date: values.eventDate || today, memberSigla: values.memberSigla?.trim().toUpperCase() || '', scheduleSigla: values.scheduleSigla?.trim().toUpperCase() || '', memberStatus: values.memberStatus?.trim() || 'SUPORTE', eventType: values.eventType, description: values.description.trim(), delayMultiple: values.delayMultiple === '' ? null : Number(values.delayMultiple), substitute: values.substitute.trim(), shift: values.shift, payer: values.payer.trim(), creditor: values.creditor.trim(), amountToPay: values.amountToPay.trim() === '' ? null : Number(values.amountToPay), createdByName: actorName, updatedByName: actorName, status: 'OPEN'};
        if (values.editEventId) {
          if (!canEditScheduleEvents()) throw Object.assign(new Error('Permissão de edição revogada.'), {code: 'permission-denied'});
          const {updateEventRecord} = await import('./data.js');
          if (session.user?.uid !== actorUid) return;
          const result = await updateEventRecord(values.editEventId, eventRecord, actorUid, Number(values.editEventVersion));
          await operationalDrafts.clearSubmitted?.(draftCheckpoint);
          if (session.user?.uid !== actorUid) return;
          notice = result.pendingFirestore
            ? 'Edição salva neste aparelho com a versão base. Será enviada quando a conexão voltar; se o registro mudar, o rascunho ficará para comparação.'
            : 'Evento atualizado no Firestore.';
          if (currentRoute() === 'schedule') { finishScheduleEventSave(notice); notice = ''; return; }
          await render();
          return;
        }
        collectionName = 'events';
        record = eventRecord;
      } else if (route === 'labels') {
        values.staffSiglas = form.elements.staffSiglas?.value || '';
        values.creditor = form.elements.creditor?.value || '';
        collectionName = 'labels';
        const normalizedType = values.type.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
        const rawAmount = String(values.amount || '').trim().replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
        const amount = rawAmount ? Number(rawAmount) : null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date || '')) throw new Error('Informe a data da etiqueta.');
        if (!values.patientName?.trim()) throw new Error('Informe o nome do paciente.');
        if (!values.encounterCode?.trim()) throw new Error('Informe o número do atendimento.');
        if (!['particular', 'complementacao', 'convenio', 'consulta pre-anestesica', 'sadt'].includes(normalizedType)) throw new Error('Selecione o tipo de etiqueta.');
        if (rawAmount && !Number.isFinite(amount)) throw new Error('Informe um valor válido.');
        const selectedStaffSiglas = [...new Set((values.staffSiglas || '').split(',').map((sigla) => sigla.trim().toUpperCase()).filter(Boolean))];
        const existingLabel = values.editLabelId ? loadedLabelRecords.find((item) => item.id === values.editLabelId) : null;
        const historicStaffUnchanged = existingLabel && JSON.stringify([...(existingLabel.staffSiglas || [])].sort()) === JSON.stringify(selectedStaffSiglas.sort());
        selectedStaffSiglas.sort();
        if (!['Caixa', 'Plantão', 'Plantão/Caixa'].includes(values.creditor)) throw new Error('Selecione o credor.');
        if (values.creditor !== 'Caixa' && !selectedStaffSiglas.length) throw new Error('Informe as siglas dos plantonistas.');
        if (!['consulta pre-anestesica', 'sadt'].includes(normalizedType) && !(values.procedureCode || '').trim()) throw new Error('Informe o número da cirurgia.');
        const unknownStaff = values.creditor === 'Caixa' ? [] : selectedStaffSiglas.filter((sigla) => !loadedLabelStaffSiglas.includes(sigla));
        if (unknownStaff.length && !historicStaffUnchanged) throw new Error(`Sigla(s) fora do catálogo autorizado: ${unknownStaff.join(', ')}.`);
        if (normalizedType !== 'consulta pre-anestesica' && !values.insurance.trim()) throw new Error('Informe o convênio.');
        const creditor = normalizedType === 'consulta pre-anestesica' ? 'Caixa' : values.creditor;
        const actorName = String(session.profile?.displayName || session.user.displayName || '').trim().slice(0, 120);
        record = {date: values.date, patientName: values.patientName.trim(), procedureCode: (values.procedureCode || '').trim(), encounterCode: values.encounterCode.trim(), type: values.type, amount, insurance: normalizedType === 'consulta pre-anestesica' ? '' : (values.insurance || '').trim(), creditor, staffSiglas: creditor === 'Caixa' ? [] : selectedStaffSiglas, consultation: normalizedType === 'consulta pre-anestesica', status: 'CONFIRMED', createdByName: actorName, updatedByName: actorName};
        if (values.editLabelId) {
          const {updateLabelRecord} = await import('./data.js');
          if (session.user?.uid !== actorUid) return;
          const editResult = await updateLabelRecord(values.editLabelId, record, actorUid, actorName, Number(values.editLabelVersion));
          await operationalDrafts.clearSubmitted?.(draftCheckpoint);
          if (!currentLabelSave()) return;
          updateLabelManualConfirmation(editResult.pendingFirestore ? 'pending' : 'confirmed', actorUid);
          notice = '';
          const entryDialog = document.querySelector('#label-entry-dialog');
          if (entryDialog?.open) entryDialog.close();
          document.querySelector('#label-manual-open')?.focus?.({preventScroll: true});
          await render();
          return;
        }
      } else if (route === 'management') {
        collectionName = 'activities';
        const managementAreaId = String(values.managementAreaId || '').trim();
        const title = String(values.title || '').trim();
        if (!managementAreaId || !title) throw new Error('Selecione a área e informe o título da atividade.');
        const responsibleUids = can('managementManage') ? parseManagementUids(values.responsibleUids, {maxItems: 20}) : [session.user.uid];
        if (!responsibleUids.length) throw new Error('Informe pelo menos um UID responsável cadastrado na equipe da área.');
        const participantUids = can('managementManage') ? parseManagementUids(values.participantUids, {maxItems: 100}) : [];
        if (participantUids.some((uid) => responsibleUids.includes(uid))) throw new Error('Cada pessoa deve ser responsável ou participante; não use o mesmo UID nas duas listas.');
        record = {
          title,
          description: String(values.description || '').trim(),
          contextType: 'MANAGEMENT_AREA',
          contextId: managementAreaId,
          managementAreaId,
          type: 'TASK',
          status: 'OPEN',
          priority: values.priority,
          responsibleUids,
          participantUids,
          dueAt: values.dueAt || null,
          completedAt: null,
          evidenceRequired: false,
          pointsEnabled: false,
          points: 0,
          scoringRuleId: '',
          scoringRuleVersion: 0,
          visibility: 'AREA'
        };
      }
      delete record.sign;
      const {createOperationalRecord} = await import('./data.js');
      if (session.user?.uid !== actorUid) return;
      const result = await createOperationalRecord(collectionName, record, {uid: actorUid});
      await operationalDrafts.clearSubmitted?.(draftCheckpoint);
      if (session.user?.uid !== actorUid) return;
      if (route === 'labels' && !currentLabelSave()) return;
      if (route === 'labels' && !values.editLabelId && !result.pendingFirestore) {
        const pending = {uid: actorUid, file: null, error: ''};
        try {
          pending.file = await createLabelRecordImageFile(record);
        } catch (error) {
          pending.error = error?.message || 'Tente compartilhar novamente pelo Relatório Diário.';
        }
        if (!currentLabelSave()) return;
        pendingLabelImageShare = pending;
      }
      notice = result.pendingFirestore
        ? 'Registro salvo neste aparelho. Confirme o envio na área Sincronização quando o serviço voltar.'
        : route === 'events' ? '' : 'Registro confirmado no Firestore.';
      if (route === 'events' && currentRoute() === 'schedule') {
        finishScheduleEventSave(result.pendingFirestore ? notice : 'Evento confirmado no Firestore.');
        notice = ''; return;
      }
      if (manualLabelEntry || cameraLabelEntry) {
        if (manualLabelEntry) updateLabelManualConfirmation(result.pendingFirestore ? 'pending' : 'confirmed', actorUid);
        else updateLabelCameraConfirmation(result.pendingFirestore ? 'pending' : 'confirmed', actorUid);
        notice = '';
        const entryDialog = document.querySelector('#label-entry-dialog');
        if (entryDialog?.open) entryDialog.close();
        if (manualLabelEntry) document.querySelector('#label-manual-open')?.focus?.({preventScroll: true});
        else document.querySelector('#label-camera-open')?.focus?.({preventScroll: true});
      }
      await render();
    } catch (error) {
      if (route === 'labels' && !currentLabelSave()) return;
      notice = error.code === 'permission-denied' ? 'Seu perfil não tem permissão para esta ação.' : `Não foi possível salvar. ${error.message || ''}`;
      if (route === 'events') {
        const status = document.querySelector('#event-form-status');
        const refresh = document.querySelector('#event-conflict-refresh');
        if (error.code === 'stale-version') {
          if (status) status.textContent = `${error.message} Seus dados continuam no formulário. Atualize o relatório e compare antes de tentar novamente.`;
          if (refresh) refresh.hidden = false;
        } else if (status) status.textContent = notice;
        notice = '';
        return;
      }
      if (route === 'labels') {
        const status = document.querySelector('#label-form-status');
        const refresh = document.querySelector('#label-conflict-refresh');
        if (error.code === 'stale-version') {
          if (status) status.textContent = `${error.message} Seus dados continuam no formulário. Atualize o relatório e compare antes de tentar novamente.`;
          if (refresh) refresh.hidden = false;
        } else if (status) status.textContent = notice;
        notice = '';
        submit.disabled = false;
        return;
      }
      submit.disabled = false;
      await render();
    } finally {
      if (route === 'events') {
        delete form.dataset.eventSaving;
        if (form.isConnected && session.user?.uid === actorUid) updateEventSubmitState(form);
      }
    }
  });
  if (route === 'events') {
    const form = document.querySelector('[data-module-form="events"]');
    const eventType = form?.elements.eventType;
    eventType?.addEventListener('input', () => updateEventEntryFields(form));
    eventType?.addEventListener('change', () => updateEventEntryFields(form));
    for (const name of ['eventDate', 'memberStatus', 'description', 'delayMultiple', 'substitute', 'shift', 'payer', 'creditor', 'amountToPay']) {
      form?.elements[name]?.addEventListener('input', () => updateEventEntryFields(form));
      form?.elements[name]?.addEventListener('change', () => updateEventEntryFields(form));
    }
    document.querySelector('#event-launch-back')?.addEventListener('click', resetEventEditor);
    document.querySelector('#event-launch-dialog')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) resetEventEditor();
    });
    document.querySelector('#event-launch-dialog')?.addEventListener('cancel', (event) => {
      event.preventDefault();
      resetEventEditor();
    });
    if (form) updateEventEntryFields(form);
    document.querySelector('#event-conflict-refresh')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const refreshed = await loadEventReport({force: true});
      const status = document.querySelector('#event-form-status');
      if (status) status.textContent = refreshed
        ? 'Relatório atualizado. Compare com os valores preservados no formulário antes de salvar novamente.'
        : 'Não foi possível atualizar o relatório. Seus dados continuam no formulário; verifique a conexão e tente novamente.';
      if (button.isConnected) button.disabled = false;
    });
  }
  if (route === 'labels') {
    const form = document.querySelector('[data-module-form="labels"]');
    const workspace = document.querySelector('.label-workspace');
    form?.elements.type?.addEventListener('change', () => updateLabelEntryFields(form));
    form?.elements.creditor?.addEventListener('change', () => updateLabelEntryFields(form));
    form?.addEventListener('input', () => syncLabelFieldStates(form));
    form?.addEventListener('change', () => syncLabelFieldStates(form));
    if (form) updateLabelEntryFields(form);
    if (form && workspace) {
      const cleanupAi = bindLabelAi(workspace, form);
      try {
        const {bindLabelCamera} = await import('./label-camera.js');
        if (!form.isConnected) { cleanupAi(); return; }
        const cleanupCamera = bindLabelCamera(workspace);
        cleanupLabelMedia = () => { cleanupAi(); cleanupCamera(); };
      } catch {
        cleanupLabelMedia = cleanupAi;
        const cameraButton = workspace.querySelector('#label-camera-open');
        if (cameraButton) {
          cameraButton.disabled = true;
          cameraButton.setAttribute('aria-disabled', 'true');
        }
        const status = document.createElement('p');
        status.className = 'label-camera-load-status';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        status.textContent = 'A câmera não carregou. Atualize o app; o Registro Manual continua disponível.';
        workspace.closest('.module-view--labels')?.insertBefore(status, workspace.nextSibling);
      }
    }
    const entryDialog = document.querySelector('#label-entry-dialog');
    entryDialog?.addEventListener('click', (event) => { if (event.target === entryDialog) resetLabelEditor(); });
    document.querySelector('#label-staff-options')?.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-sigla]');
      if (!button) return;
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      syncLabelStaffSiglas();
    });
    document.querySelector('#label-conflict-refresh')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const refreshed = await loadLabelReport({force: true});
      const status = document.querySelector('#label-form-status');
      if (status) status.textContent = refreshed
        ? 'Relatório atualizado. Compare com os valores preservados no formulário antes de salvar novamente.'
        : 'Não foi possível atualizar o relatório. Seus dados continuam no formulário; verifique a conexão e tente novamente.';
      if (button.isConnected) button.disabled = false;
    });
  }

  if (route === 'people') {
    const form = document.querySelector('[data-module-form="people"]');
    document.querySelector('#contact-reset')?.addEventListener('click', () => {
      form?.reset();
      if (form) { form.elements.sigla.readOnly = false; form.elements.sigla.focus(); }
    });
  }
}

function updateEventSubmitState(form) {
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = form.dataset.eventSaving === 'true' || form.dataset.eventCatalogReady !== 'true';
}

async function loadEventEntryCatalog() {
  const form = document.querySelector('[data-module-form="events"]');
  if (!form) return;
  const uid = session.user.uid;
  const sequence = ++eventCatalogLoadSequence;
  const currentView = () => sequence === eventCatalogLoadSequence && session.user?.uid === uid && form.isConnected;
  const {getEventCatalog, listEventMembers} = await import('./data.js');
  const catalogTask = (async () => {
    try {
      const catalog = await getEventCatalog(uid);
      if (!currentView()) return;
      loadedEventCatalog = {payers: [...(catalog.payers || [])], creditors: [...(catalog.creditors || [])]};
      for (const [name, values] of [['payer', loadedEventCatalog.payers], ['creditor', loadedEventCatalog.creditors]]) {
        const select = form?.elements[name];
        if (!select) continue;
        const selected = select.value;
        select.replaceChildren(new Option(values.length ? 'Selecione' : `Nenhum ${name === 'payer' ? 'pagador' : 'credor'} cadastrado`, ''));
        for (const value of values) select.add(new Option(value, value));
        if (selected && !values.includes(selected)) select.add(new Option(`${selected} · opção histórica`, selected));
        select.value = selected;
        select.dataset.catalogEmpty = values.length === 0 ? 'true' : 'false';
      }
      if (form) populateEventSubstitutes(form);
      const staleNote = form?.querySelector('#event-catalog-stale');
      if (staleNote) {
        const missing = [!loadedEventCatalog.payers.length && 'pagadores', !loadedEventCatalog.creditors.length && 'credores'].filter(Boolean);
        staleNote.textContent = missing.length
          ? `Sem ${missing.join(' e ')} no catálogo de Eventos. O lançamento ficará disponível quando o catálogo estiver configurado.`
          : catalog.stale === true ? 'Opções carregadas do cache deste usuário. O Firestore validará cada lançamento ao sincronizar.' : '';
        staleNote.hidden = !staleNote.textContent;
      }
      if (form) {
        form.dataset.eventCatalogReady = String(Boolean(loadedEventCatalog.payers.length && loadedEventCatalog.creditors.length));
        updateEventSubmitState(form);
        updateEventEntryFields(form);
      }
      return {ok: true, catalog};
    } catch (error) {
      if (!currentView()) return;
      loadedEventCatalog = {payers: [], creditors: []};
      if (form) {
        delete form.dataset.eventCatalogReady;
        updateEventSubmitState(form);
      }
      const staleNote = form?.querySelector('#event-catalog-stale');
      if (staleNote) {
        staleNote.hidden = false;
        staleNote.textContent = 'Não foi possível carregar as opções de Eventos. Verifique a conexão e abra Eventos novamente.';
      }
      return {ok: false, error};
    }
  })();
  const membersTask = form ? (async () => {
    const membersMissing = form.querySelector('#event-members-missing');
    try {
      const members = await listEventMembers({uid});
      if (!currentView()) return;
      loadedEventMembers = members;
      if (membersMissing) {
        membersMissing.textContent = 'O catálogo de siglas está vazio. Cadastre siglas em Etiquetas ou sincronize contatos ativos em Pessoas.';
        membersMissing.hidden = members.length > 0;
      }
    } catch {
      if (!currentView()) return;
      loadedEventMembers = [];
      if (membersMissing) {
        membersMissing.hidden = false;
        membersMissing.textContent = 'Não foi possível carregar os nomes da equipe. Confira o membro antes de salvar.';
      }
    }
  })() : Promise.resolve();
  const [catalogResult] = await Promise.all([catalogTask, membersTask]);
  return catalogResult;
}

function populateEventSubstitutes(form) {
  const select = form?.elements.substitute;
  if (!select) return;
  const selected = select.value;
  const options = new Map();
  for (const raw of loadedEventCatalog.creditors) {
    const name = String(raw || '').trim().replace(/^[A-Z0-9]{2}\s*-\s*/, '').trim();
    if (name && name.toLocaleUpperCase('pt-BR') !== 'CAIXA DA EQUIPE') options.set(normalizeEventOption(name), name);
  }
  select.replaceChildren(new Option(options.size ? 'Selecione' : 'Nenhum substituto cadastrado', ''));
  for (const name of options.values()) select.add(new Option(name, name));
  if (selected && ![...options.values()].includes(selected)) select.add(new Option(`${selected} · opção histórica`, selected));
  select.value = selected;
}

async function loadLabelStaffCatalog() {
  const form = document.querySelector('[data-module-form="labels"]');
  const options = document.querySelector('#label-staff-options');
  const note = document.querySelector('#label-staff-catalog-note');
  const uid = session.user?.uid;
  if (!form || !options || !uid || options.dataset.catalog) return;
  const current = () => form.isConnected && options.isConnected && session.user?.uid === uid;
  options.dataset.catalog = 'loading';
  if (note) note.textContent = 'Consultando plantonistas…';
  try {
    const {listLabelStaffSiglas} = await import('./data.js');
    if (!current()) return;
    const siglas = await listLabelStaffSiglas({uid});
    if (!current()) return;
    loadedLabelStaffSiglas = siglas;
    const selected = new Set(form.elements.staffSiglas.value.split(',').map(value => value.trim().toUpperCase()));
    options.replaceChildren(...siglas.map((sigla) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'label-staff-option';
      button.dataset.sigla = sigla;
      button.setAttribute('aria-pressed', String(selected.has(sigla)));
      button.textContent = sigla;
      return button;
    }));
    options.dataset.catalog = 'ready';
    if (note) note.textContent = siglas.length
      ? 'Toque nas siglas para selecionar um ou mais plantonistas.'
      : 'Nenhuma sigla autorizada está disponível.';
  } catch (error) {
    if (!current()) return;
    delete options.dataset.catalog;
    loadedLabelStaffSiglas = [];
    if (note) note.textContent = 'Não foi possível carregar os plantonistas. Feche e reabra o formulário para tentar novamente.';
  }
}

function syncLabelStaffSiglas() {
  const form = document.querySelector('[data-module-form="labels"]');
  const field = form?.elements.staffSiglas;
  const selected = [...document.querySelectorAll('#label-staff-options button[aria-pressed="true"]')].map((button) => button.dataset.sigla);
  if (field) field.value = selected.join(', ');
  if (form) syncLabelFieldStates(form);
}

function syncLabelFieldStates(form) {
  for (const field of form.querySelectorAll('[data-label-field], .form-grid > label')) {
    if (field.hidden) {
      field.classList.remove('label-field--required-empty', 'label-field--complete', 'label-field--inactive', 'label-field--optional-active');
      continue;
    }
    const controls = [...field.querySelectorAll('input:not([type="hidden"]), select, textarea')];
    if (!controls.length) continue;
    const activeControls = controls.filter((control) => !control.disabled);
    const requiredMissing = activeControls.some((control) => control.required && !String(control.value || '').trim());
    const requiredComplete = activeControls.some((control) => control.required) && !requiredMissing;
    const optionalAmount = field.dataset.labelField === 'amount' && activeControls.length > 0;
    field.classList.toggle('label-field--inactive', activeControls.length === 0 || (!requiredMissing && !requiredComplete && !optionalAmount && activeControls.every((control) => !String(control.value || '').trim())));
    field.classList.toggle('label-field--required-empty', requiredMissing);
    field.classList.toggle('label-field--complete', requiredComplete);
    field.classList.toggle('label-field--optional-active', optionalAmount);
  }
}

function setLabelStaffSiglas(values) {
  const selected = new Set(values.map((value) => String(value).trim().toUpperCase()).filter(Boolean));
  document.querySelectorAll('#label-staff-options button[data-sigla]').forEach((button) => {
    button.setAttribute('aria-pressed', String(selected.has(button.dataset.sigla.toUpperCase())));
  });
  const form = document.querySelector('[data-module-form="labels"]');
  if (form?.elements.staffSiglas) {
    form.elements.staffSiglas.value = [...selected].join(', ');
    syncLabelFieldStates(form);
  }
}

function updateLabelEntryFields(form) {
  const normalize = (value) => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  const type = normalize(form.elements.type.value);
  const consultation = type === 'consulta pre-anestesica';
  const sadt = type === 'sadt';
  const financial = ['particular', 'complementacao'].includes(type);
  const caixa = form.elements.creditor.value === 'Caixa' || consultation;
  const fields = {procedure: !consultation && !sadt, amount: financial || sadt, insurance: !consultation, staff: !caixa};
  const required = {procedure: !consultation && !sadt, amount: false, insurance: !consultation, staff: !caixa};
  for (const [name, visible] of Object.entries(fields)) {
    const label = form.querySelector(`[data-label-field="${name}"]`);
    const control = label?.querySelector('input');
    if (label) label.hidden = !visible;
    if (control) { control.disabled = !visible; control.required = required[name]; if (!visible) control.value = ''; }
    if (name === 'staff' && !visible) setLabelStaffSiglas([]);
  }
  const creditor = form.elements.creditor;
  if (consultation) creditor.value = 'Caixa';
  creditor.disabled = consultation;
  syncLabelFieldStates(form);
}

function bindLabelAi(workspace, form) {
  const fileInput = workspace.querySelector('#label-image-file');
  const openButton = workspace.querySelector('#label-camera-open');
  const manualButton = workspace.querySelector('#label-manual-open');
  const status = workspace.querySelector('#label-ai-status');
  const dialog = document.querySelector('#label-entry-dialog');
  if (!fileInput || !openButton) return () => {};
  const controller = new AbortController();
  const {signal} = controller;
  let generation = 0;
  let reading = false;
  const setBusy = (busy) => {
    reading = busy;
    openButton.disabled = busy;
    openButton.setAttribute('aria-busy', String(busy));
    const label = openButton.querySelector('.label-camera-label');
    if (label) label.textContent = busy ? 'LENDO ETIQUETA…' : 'ABRIR CÂMERA';
  };
  const setStatus = (message, visible = false) => {
    if (!status) return;
    status.textContent = message;
    if (visible) status.classList.remove('sr-only');
    else status.classList.add('sr-only');
  };
  const cancelRead = () => {
    generation++;
    setBusy(false);
  };
  openButton.addEventListener('click', () => {
    cancelRead();
    labelEntryGeneration++;
    updateLabelCameraConfirmation('', session.user?.uid || '');
    setStatus(labelAiEnabled ? 'Enquadre a etiqueta e toque em Capturar e Ler Etiqueta.' : 'Leitura automática desativada. Você pode continuar pelo registro manual.');
  }, {signal});
  manualButton?.addEventListener('click', () => {
    cancelRead();
    setStatus('');
  }, {signal});
  fileInput.addEventListener('change', () => {
    cancelRead();
    setStatus('Ajuste o enquadramento e toque em Capturar e Ler Etiqueta.');
  }, {signal});
  fileInput.addEventListener('label-captured', async () => {
    const file = fileInput.files?.[0];
    const uid = session.user?.uid;
    if (!file || !uid || reading) return;
    if (!navigator.onLine || isOfflineRuntimeForced()) {
      setStatus('Sem conexão com o leitor. Continue pelo Registro Manual; os dados serão salvos neste aparelho.', true);
      manualButton?.click();
      return;
    }
    if (!labelAiEnabled) {
      setStatus('Leitura automática desativada. Use Registro Manual; a imagem não será enviada.', true);
      return;
    }
    const current = ++generation;
    const entryGeneration = labelEntryGeneration;
    const currentRequest = () => current === generation && form.isConnected && session.user?.uid === uid;
    const currentRead = () => currentRequest() && entryGeneration === labelEntryGeneration;
    updateLabelCameraConfirmation('', uid);
    setBusy(true);
    setStatus('Lendo a etiqueta…');
    try {
      const {extractLabelWithAi} = await import('./label-ai.js');
      if (!currentRead()) return;
      const result = await extractLabelWithAi(file);
      if (!currentRead()) return;
      resetLabelEditor({keepOpen: true});
      for (const name of ['patientName', 'insurance', 'procedureCode', 'encounterCode', 'type', 'creditor']) {
        if (result[name] && form.elements[name]) form.elements[name].value = result[name];
      }
      form.elements.type.dispatchEvent(new Event('change', {bubbles: true}));
      form.elements.creditor.dispatchEvent(new Event('change', {bubbles: true}));
      updateLabelEntryFields(form);
      form.elements.date.value = todayInputValue();
      form.dataset.labelEntrySource = 'camera';
      if (dialog && !dialog.open) dialog.showModal();
      const names = {patientName: 'nome', insurance: 'convênio', procedureCode: 'cirurgia', encounterCode: 'atendimento'};
      const uncertain = (result.uncertain || []).map((field) => names[field] || field);
      setStatus(uncertain.length
        ? `Leitura automática concluída. Confira todos os campos; pendente ou incerto: ${uncertain.join(', ')}. Nada foi salvo ainda.`
        : 'Leitura automática concluída. Confira os campos, especialmente os números, antes de salvar.');
      const formStatus = document.querySelector('#label-form-status');
      if (formStatus) formStatus.textContent = status?.textContent || '';
      form.elements.patientName.focus({preventScroll: true});
    } catch (error) {
      if (currentRead()) setStatus(error?.message || 'Não foi possível realizar a leitura automática. Tente novamente ou preencha os campos manualmente.', true);
    } finally {
      if (currentRequest()) {
        fileInput.value = '';
        setBusy(false);
      }
    }
  }, {signal});
  return () => {
    controller.abort();
    cancelRead();
    fileInput.value = '';
  };
}

function timestampInputDate(value) {
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(date);
  const fields = Object.fromEntries(parts.map(({type, value: part}) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function bindEventSchedule() {
  const dateInput = document.querySelector('#event-schedule-date');
  const content = document.querySelector('#event-schedule-content');
  if (!dateInput || !content) return;
  const canLaunchSupport = canManageScheduleEvents();
  dateInput.value = localDateKey();
  let requestSequence = 0, redrawSharedSchedule = null;
  dateInput.addEventListener('sahmt-shared-refresh',()=>redrawSharedSchedule?.());
  const vacationCache = new Map();
  const render = async () => {
    const requestId = ++requestSequence;
    const day = dateInput.value;
    if (!day) return;
    content.innerHTML = '<p class="loading">Carregando escala…</p>';
    try {
      const {readSchedule, listVacationsForDate} = await import('./data-lite.js');
      const cachedVacations = vacationCache.get(day);
      const vacationsPromise = cachedVacations && Date.now() - cachedVacations.at < 30_000
        ? Promise.resolve({items: cachedVacations.items})
        : listVacationsForDate(day, {uid: session.user.uid}).then((items) => {
          vacationCache.set(day, {items, at: Date.now()});
          if (vacationCache.size > 40) vacationCache.delete(vacationCache.keys().next().value);
          return {items};
        }, (error) => ({error}));
      let schedule = await readSchedule(day, session.user.uid);
      if (requestId !== requestSequence || !content.isConnected) return;
      if (!schedule) {
        content.innerHTML = `<p class="empty-state">Nenhuma escala publicada para esta data.</p>${canLaunchSupport ? `<div class="siglas-grid schedule-siglas-grid event-support-only">${renderEventSupportTile(true)}</div>` : ''}`;
        bindEventSupportButton(content, day);
        return;
      }
      let vacations = [];
      const draw = () => {
        if (requestId !== requestSequence || !content.isConnected) return;
        const view = buildScheduleView(schedule, day, vacations, []);
        if (!view.positions.length) {
          content.innerHTML = `<p class="empty-state">A escala está publicada sem posições para esta data.</p>${canLaunchSupport ? `<div class="siglas-grid schedule-siglas-grid event-support-only">${renderEventSupportTile(true)}</div>` : ''}`;
          bindEventSupportButton(content, day);
          return;
        }
        const projected = globalThis.sahmtProjectSharedSchedule?.(schedule,{uid:session.user.uid,day}) || schedule;
        const grid = renderSchedulePositionGrid(view, {mode: 'events', schedule:projected, eventsWritable: canLaunchSupport});
        content.innerHTML = grid;
        content.querySelectorAll('[data-schedule-position-index]').forEach((button) => button.addEventListener('click', () => {
          const position = view.positions[Number(button.dataset.schedulePositionIndex)];
          if (position) void launchEventFromSchedule(day, position);
        }));
        bindEventSupportButton(content, day);
      };
      redrawSharedSchedule = () => {
        const uid=session.user?.uid;
        void Promise.all([readCachedSchedule(uid,day),readFreshSafeCache(uid,'vacations',day)]).then(([latest,leave])=>{
          if(requestId!==requestSequence||!content.isConnected||session.user?.uid!==uid||dateInput.value!==day)return;
          if(latest)schedule=latest;if(Array.isArray(leave?.data))vacations=leave.data;draw();
        }).catch(()=>{});
      };
      draw();
      const vacationResult = await vacationsPromise;
      if (requestId !== requestSequence || !content.isConnected) return;
      vacations = vacationResult.items || [];
      draw();
    } catch (error) {
      if (requestId !== requestSequence || !content.isConnected) return;
      content.innerHTML = `<p class="empty-state">${error.code === 'permission-denied' ? 'Seu perfil precisa de permissão para consultar a escala.' : 'Não foi possível carregar a escala. Verifique a conexão e tente novamente.'}</p>`;
    }
  };
  const renderSelectedScheduleDay = () => {
    void render();
    if (eventReportOpen && eventReportMode === 'daily') void loadEventReport();
  };
  document.querySelector('#event-schedule-previous')?.addEventListener('click', () => { dateInput.value = shiftDateKey(dateInput.value, -1); renderSelectedScheduleDay(); });
  document.querySelector('#event-schedule-today')?.addEventListener('click', () => { dateInput.value = localDateKey(); renderSelectedScheduleDay(); });
  document.querySelector('#event-schedule-next')?.addEventListener('click', () => { dateInput.value = shiftDateKey(dateInput.value, 1); renderSelectedScheduleDay(); });
  dateInput.addEventListener('change', renderSelectedScheduleDay);
  void render();
}

function bindEventSupportButton(content, day) {
  fitSchedulePositionGrid(content);
  content.querySelector('[data-event-support]')?.addEventListener('click', () => launchEventSupport(day));
}

function launchEventSupport(day) {
  if (currentRoute() === 'schedule' && canManageScheduleEvents()) showScheduleContacts([], {sigla: 'SUPORTE', date: day});
  if (!canManageScheduleEvents()) return;
  const form = document.querySelector('[data-module-form="events"]');
  if (!form) return;
  resetEventEditor();
  setEventTypeContext(form, 'support');
  form.elements.eventDate.value = day;
  form.elements.memberSigla.value = '';
  form.elements.scheduleSigla.value = 'SUPORTE';
  form.elements.memberStatus.value = 'SUPORTE';
  form.elements.eventType.value = 'Suporte';
  updateEventEntryFields(form);
  const status = document.querySelector('#event-form-status');
  if (status) status.textContent = 'Evento de Suporte iniciado. Selecione o substituto e o turno.';
  const dialog = document.querySelector('#event-launch-dialog');
  if (currentRoute() === 'schedule') showSchedulePanel('event-launch-dialog');
  else if (dialog && !dialog.open) dialog.showModal();
  document.querySelector('#event-launch-title')?.focus({preventScroll: true});
}

async function launchEventFromSchedule(day, position) {
  if (!canManageScheduleEvents()) return;
  const actorUid = session.user?.uid;
  const entryForm = document.querySelector('[data-module-form="events"]');
  if(currentRoute()==='schedule'&&typeof loadEventEntryCatalog==='function')await loadEventEntryCatalog();
  if(session.user?.uid!==actorUid||!canManageScheduleEvents()||!entryForm?.isConnected)return;
  const scheduleSigla = String(position.sigla || '').trim().toUpperCase();
  const scheduledSiglas = [...new Set((position.siglas?.length ? position.siglas : [scheduleSigla])
    .map((sigla) => String(sigla || '').trim().toUpperCase()).filter((sigla) => /^(?:[A-Z]{2}|L2)$/.test(sigla)))];
  const choices = scheduledSiglas.map((sigla) => loadedEventMembers.find((member) => member.sigla === sigla) || {sigla, name: sigla});
  let selected = choices[0] || {sigla: scheduleSigla, name: scheduleSigla};
  if (choices.length > 1) {
    selected = await chooseEventScheduleMember(scheduleSigla, choices);
    if (!selected) return;
  }
  if (session.user?.uid !== actorUid || !canManageScheduleEvents() || !entryForm?.isConnected) return;
  const form = document.querySelector('[data-module-form="events"]');
  if (!form) return;
  resetEventEditor();
  setEventTypeContext(form, 'schedule');
  const memberSigla = String(selected.sigla || scheduleSigla).toUpperCase();
  form.elements.eventDate.value = day;
  form.elements.editEventId.value = '';
  form.elements.editEventVersion.value = '';
  form.elements.memberSigla.value = memberSigla;
  form.elements.scheduleSigla.value = scheduleSigla;
  form.elements.eventType.value = '';
  form.elements.delayMultiple.value = '';
  form.elements.substitute.value = '';
  form.elements.shift.value = '';
  form.elements.payer.value = '';
  form.elements.creditor.value = '';
  form.elements.amountToPay.value = '';
  form.elements.description.value = '';
  form.elements.memberStatus.value = selected.name && selected.name !== memberSigla ? selected.name : memberSigla;
  form.elements.memberStatus.readOnly = selected.name !== memberSigla;
  updateEventEntryFields(form);
  const status = document.querySelector('#event-form-status');
  status.textContent = selected.name === memberSigla
    ? `Sigla ${memberSigla} selecionada. O nome precisa ser conferido no cadastro de Pessoas.`
    : '';
  const dialog = document.querySelector('#event-launch-dialog');
  if (currentRoute() === 'schedule') showSchedulePanel('event-launch-dialog');
  else if (dialog && !dialog.open) dialog.showModal();
  // Não forçar foco programático no <select>: no Safari/iOS isso pode consumir o primeiro toque.
}

function setEventTypeContext(form, context) {
  const select = form?.elements.eventType;
  if (!select) return;
  const support = [...select.options].find((option) => option.value === 'Suporte');
  if (support) support.disabled = context !== 'support';
  select.disabled = context === 'support';
}

function chooseEventScheduleMember(scheduleSigla, choices) {
  if (currentRoute() === 'schedule') return chooseScheduleEventMember(scheduleSigla, choices);
  const dialog = document.querySelector('#event-schedule-choice-dialog');
  const options = document.querySelector('#event-schedule-choice-options');
  if (!dialog || !options) return Promise.resolve(null);
  document.querySelector('#event-schedule-choice-title').textContent = `Escolha o anestesiologista · ${scheduleSigla}`;
  options.replaceChildren();
  let selected = null;
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = choice.name && choice.name !== choice.sigla ? `${choice.name} · ${choice.sigla}` : `Sigla ${choice.sigla} · nome não cadastrado`;
    button.addEventListener('click', () => { selected = choice; dialog.close(); });
    options.append(button);
  }
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(selected), {once: true});
    dialog.showModal();
  });
}

function updateEventEntryFields(form) {
  if (!form?.elements?.eventType) return;
  const eventType = form.elements.eventType.value;
  const rules = eventFieldRules(eventType);
  const editing = Boolean(form.elements.editEventId?.value);
  for (const name of ['memberStatus', 'description', 'delayMultiple', 'substitute', 'shift']) {
    const visible = rules[name];
    const field = form.querySelector(`[data-event-field="${name}"]`);
    const control = form.elements[name];
    if (field) field.hidden = !visible;
    if (!control) continue;
    control.required = visible;
    if (!visible) control.value = '';
    control.disabled = (!visible && name === 'memberStatus') || (name === 'substitute' && rules.disableSubstitute === true);
  }

  // V1 completes payer, creditor and amount from the selected event type,
  // member, substitute, shift or delay. Keep those values inside V2's
  // authorized Firestore catalogs and leave a field editable if no match exists.
  const memberName = String(form.elements.memberStatus.value || '').trim();
  const substitute = String(form.elements.substitute.value || '').trim();
  const payerOptions = loadedEventCatalog.payers;
  const creditorOptions = loadedEventCatalog.creditors;
  const payerValue = rules.payerMode === 'team'
    ? findEventCatalogValue(payerOptions, 'CAIXA DA EQUIPE')
    : rules.payerMode === 'member' ? findEventPersonCatalogValue(payerOptions, memberName) : '';
  const creditorValue = rules.creditorMode === 'team'
    ? findEventCatalogValue(creditorOptions, 'CAIXA DA EQUIPE')
    : rules.creditorMode === 'substitute' ? findEventPersonCatalogValue(creditorOptions, substitute) : '';
  applyEventSelectAutofill(form.elements.payer, payerValue, editing);
  applyEventSelectAutofill(form.elements.creditor, creditorValue, editing);

  const amount = eventAmountToPay(eventType, form.elements.shift.value);
  const amountRequired = rules.amountMode !== 'optional';
  form.elements.amountToPay.required = amountRequired;
  if (!amountRequired && form.elements.amountToPay.dataset.eventAutofilled === 'true') form.elements.amountToPay.value = '';
  form.querySelector('[data-event-amount-label]').textContent = amountRequired ? 'Valor a pagar' : 'Valor a pagar (opcional)';
  applyEventAmountAutofill(form.elements.amountToPay, amount, editing, rules.amountMode === 'shift');
  const requiredByType = {eventDate: true, eventType: true, memberStatus: rules.memberStatus, description: rules.description, delayMultiple: rules.delayMultiple, substitute: rules.substitute, shift: rules.shift, payer: true, creditor: true, amountToPay: amountRequired};
  for (const [name, required] of Object.entries(requiredByType)) {
    const control = form.elements[name];
    if (!control) continue;
    const wrapper = control.closest('label') || control.closest('[data-event-field]');
    const inactive = name !== 'eventDate' && name !== 'eventType' && (!eventType || (control.disabled && control.dataset.eventAutofilled !== 'true') || (['memberStatus', 'description', 'delayMultiple', 'substitute', 'shift'].includes(name) && !rules[name]));
    const complete = String(control.value || '').trim().length > 0;
    const state = inactive ? 'inactive' : required && complete ? 'complete' : required ? 'required' : 'optional';
    control.dataset.eventFieldState = state;
    wrapper?.classList.toggle('event-field--inactive', inactive);
    wrapper?.classList.toggle('event-field--required-empty', !inactive && required && !complete);
    wrapper?.classList.toggle('event-field--complete', !inactive && required && complete);
  }
}

function normalizeEventOption(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function findEventCatalogValue(options, desired) {
  const normalized = normalizeEventOption(desired);
  if (!normalized) return '';
  return options.find((value) => normalizeEventOption(value) === normalized) || '';
}

function findEventPersonCatalogValue(options, personName) {
  const normalized = normalizeEventOption(personName);
  if (!normalized) return '';
  return options.find((value) => {
    const candidate = String(value || '').trim().replace(/^[A-Z0-9]{2}\s*-\s*/, '');
    return normalizeEventOption(candidate) === normalized;
  }) || '';
}

function applyEventSelectAutofill(select, value, editing) {
  if (!select) return;
  const wasAutofilled = select.dataset.eventAutofilled === 'true';
  if (editing) {
    select.dataset.eventAutofilled = 'false';
    if (select.name !== 'substitute') select.disabled = select.dataset.catalogEmpty === 'true';
    return;
  }
  if (value) {
    select.value = value;
    select.dataset.eventAutofilled = 'true';
    select.disabled = true;
    return;
  }
  if (wasAutofilled) select.value = '';
  select.dataset.eventAutofilled = 'false';
  if (select.name !== 'substitute') select.disabled = select.dataset.catalogEmpty === 'true';
}

function applyEventAmountAutofill(input, value, editing, automatic = false) {
  if (!input) return;
  const wasAutofilled = input.dataset.eventAutofilled === 'true';
  if (automatic) {
    if (Number.isFinite(value)) {
      input.value = String(value);
      input.dataset.eventAutofilled = 'true';
      input.disabled = true;
    } else {
      if (wasAutofilled || editing) input.value = '';
      input.dataset.eventAutofilled = 'false';
      input.disabled = true;
    }
    return;
  }
  if (editing) {
    input.dataset.eventAutofilled = 'false';
    input.disabled = false;
    return;
  }
  if (Number.isFinite(value)) {
    input.value = String(value);
    input.dataset.eventAutofilled = 'true';
    input.disabled = true;
    return;
  }
  if (wasAutofilled) input.value = '';
  input.dataset.eventAutofilled = 'false';
  input.disabled = false;
}

function activeObligationId(){
  const hash=location.hash==='#/offline'?readManagementReturn()||'':location.hash;
  if(hash.startsWith('#/modulo/')||hash.startsWith('#/management-hub/indicators/required/'))return phaseOneLink(hash)?.messageId||null;
  const parts=hash.split('?')[0].split('/');
  const id=parts.at(-1);
  const training=parts.length===6&&parts[1]==='management'&&parts[2]==='area-gestao-de-documentos'&&parts[3]==='required';
  const survey=parts.length===5&&parts[1]==='management-hub'&&Object.values(surveyActivityPanels).includes(parts[2])&&parts[3]==='required';
  const evaluation=parts.length===5&&parts[1]==='functional-evaluation'&&parts[2]==='pessoas'&&parts[3]==='required'&&
    /^[a-f0-9]{32}$/.test(new URLSearchParams(hash.split('?')[1]).get('campaign')||'');
  return (training||survey||evaluation)&&/^activity-[a-zA-Z0-9-]{1,100}$/.test(id)?id:null;
}

function syncObligationBanner(){
  const currentUid=()=>typeof communicationFeatureEnabled!=='undefined'&&communicationFeatureEnabled&&
    session.status==='signed-in'&&session.profile?.active===true&&session.profile?.access===true&&!session.obligationBannerExempt?session.user?.uid||'':'';
  const uid=currentUid();
  if(uid===obligationBannerUid){
    obligationBanner?.setActivityActive(activeObligationId());
    return;
  }
  obligationBanner?.cleanup();
  obligationBanner=null;
  obligationBannerUid=uid;
  if(!uid)return;
  const isCurrent=()=>currentUid()===uid&&obligationBannerUid===uid;
  void Promise.all([import('./communication-obligation-banner.js'),import('./communication-client.js')]).then(([banner,communication])=>{
    if(!isCurrent())return;
    const client=communication.createCommunicationClient({isCurrent});
    const controller=banner.mountCommunicationObligationBanner({
      uid,client,isCurrent,confirmBeforeDisplay:true,invitationOwner:session.user,
      activityAvailable:activity=>isPhaseOne(activity)
        ?(!quarterPhase(activity.id)||folderSwitches.automatic('indicadores')&&
           (quarterPhase(activity.id).family!=='qmentum'||folderSwitches.automatic('registros/analises-indicadores')))&&
           reportsFor(activity.id).every(report=>folderSwitches.automatic(report.folder))
        :folderSwitches.automatic(obligationFolder(activity)),
      async onOpenActivity(item){
        if(isAppUpdateRequired())return;
        const destination=activityDestination(item.activity,item.id);
        if(!destination)throw Error('COMM_ACTIVITY_UNAVAILABLE');
        const {base,hash:target}=destination;
        if(location.pathname===base){
          if(location.hash===target){controller.setActivityActive(item.id);void render();}
          else location.hash=target;
          return;
        }
        if(base===deployment.fbBase){
          const source=location.href;
          const current=()=>isCurrent()&&location.href===source&&!isAppUpdateRequired();
          const {ensureManagementSession}=await import('./management-entry-session.js');
          if(!current())return;
          const ready=await ensureManagementSession({isCurrent:current});
          if(!current())return;
          if(!ready){
            if(!rememberManagementReturn(target))throw Error('COMM_SOURCE_SESSION_INVALID');
            location.hash='#/offline';
            controller.setActivityActive(item.id);
            googleAccessPanel?.open();
            return;
          }
        }
        rememberModuleNavigation(base);
        location.assign(base+target);
      }
    });
    obligationBanner={...controller,cleanup(){controller.cleanup();client.dispose();}};
    controller.setActivityActive(activeObligationId());
  }).catch(()=>{if(isCurrent())obligationBannerUid='';});
}

let aneGraTarget,aneGraInbox;
// Voluntary links use the same participation rule as gra.vote/ack. Exemption
// from compulsory banners does not prevent a member from opening a released case.
function canInviteHomeOccurrences(uid){
  if(!uid||session.user?.uid!==uid||session.status!=='signed-in'||session.offline||
     !session.profile?.active||!session.profile.access||participationBlocked(uid))return false;
  return voluntaryParticipant(uid)||!session.obligationBannerExempt||isObligationBannerExempt(session.user.email);
}
async function updateHomeOccurrenceState(isCurrent) {
  const button=document.querySelector('.app-shell--home [data-route="occurrences"]'),uid=session.user?.uid,mode=session.accountMode;
  const enabled=()=>folderSwitches.automatic('registros/ocorrencias')&&folderSwitches.automatic('registros/ocorrencias/analises');
  if(!button||!uid||!enabled()||button.dataset.aneChecked==='checking')return;
  aneGraInbox=null;
  button.dataset.aneChecked='checking';
  let settle;
  button.aneCheck=new Promise(resolve=>{settle=resolve;});
  delete button.aneActivities;
  delete button.refreshAne;
  delete button.dataset.anePending;
  delete button.dataset.aneKey;
  const current=()=>button.isConnected&&enabled()&&isCurrent()&&currentRoute()==='home'&&session.status==='signed-in'&&
    session.user?.uid===uid&&session.accountMode===mode;
  const invites=()=>current()&&canInviteHomeOccurrences(uid)&&!button.disabled&&
    folderSwitches.automatic('assessor')&&operationalRouteActivityAllowed('occurrences');
  try {
    const [fc,{createOccurrenceRepository},{readOccurrenceChain,setOccurrenceAnalysisState,graInvitation}]=await Promise.all([
      import('./fc-module-firebase.js'),import('./occurrence-data.js'),import('./occurrence-analysis-state.js')
    ]);
    if(!current()||!await fc.waitForIndicatorsSession({isCurrent:current})||!current())return;
    const repository=createOccurrenceRepository({graRequest:graClient(uid),db:fc.getIndicatorsFirestore(),auth:fc.getIndicatorsAuth(),isCurrent:current});
    const apply=items=>{
      if(!invites())return;
      const inbox=aneGraInbox={account:session.user,scope:aneScope(),items,graInvitation,checkedAt:Date.now()};
      const valid=()=>invites()&&aneGraInbox===inbox;
      const count=items.length;
      button.aneActivities=items.map(({cycle,phase,...item})=>({...item,valid,open(){
        if(!valid())return;
        aneGraTarget={uid,mode:session.accountMode,cycle,phase,until:Date.now()+30000};
        button.click();
      }}));
      if(!count){delete button.dataset.anePending;delete button.dataset.aneKey;return;}
      button.dataset.aneKey='gra-home';
      button.dataset.anePending='Análise de ocorrências · '+count+(count===1?' participação pendente':' participações pendentes');
    };
    const state=await readOccurrenceChain(repository,uid,'app',invites()?(_,rows)=>apply(rows):null);
    // On a reminder, recheck only the published cycles previously identified.
    if(invites())button.refreshAne=async signal=>{
      if(!invites()||signal.aborted)return;
      const inbox=aneGraInbox;
      const ids=inbox?.account===session.user?inbox.items.map(item=>item.cycle):[];
      if(!ids.length)return;
      const {items}=await graClient(uid)('status',{origin:'app',ids,includePeriods:false},signal);
      if(!signal.aborted&&inbox===aneGraInbox&&invites())apply(items.map(graInvitation).filter(Boolean));
    };
    if(current()){
      setOccurrenceAnalysisState(button,state,'app');
      button.dataset.aneChecked='confirmed';
    }
  } catch {}finally{
    settle();
    if(current()){
      if(button.dataset.aneChecked==='checking')button.dataset.aneChecked='failed';
      window.dispatchEvent(new Event('sahmt-deadlines-changed'));
    }
  }
}

// The dialog lives on document.body. Its lifetime is the authenticated Home
// visit, even when folder policies or app features redraw the page beneath it.
let homeBirthdayBanner;
function releaseExpiredBirthdayBanner(){
  if(homeBirthdayBanner&&!homeBirthdayBanner.isCurrent()){
    homeBirthdayBanner.stop();
    homeBirthdayBanner=null;
  }
}
async function showWeeklyIndicator(current){
  const uid=session.user?.uid,mode=session.accountMode;
  const root=document.querySelector('.home-welcome__copy');
  if(!root)return;
  const unavailable=text=>{
    root.querySelector('p').textContent=text;
    root.dataset.weekSettled='true';
    root.dispatchEvent(new Event('sahmt-week-settled',{bubbles:true}));
  };
  if(!uid||!fiAdminControlEnabled||deployment.target!=='FA'||session.offline||!canUseGovernanceHub(session)){
    unavailable(session.offline?'Conecte-se para consultar o resultado.':'Resultado indisponível no momento.');
    return;
  }
  const {mountWeeklyIndicator}=await import('./weekly-indicator.js').catch(()=>({}));
  if(!mountWeeklyIndicator){unavailable('Resultado indisponível no momento.');return;}
  const active=()=>current()&&session.status==='signed-in'&&session.user?.uid===uid&&session.accountMode===mode;
  if(active())globalThis.weeklyIndicatorCleanup=mountWeeklyIndicator(root,uid,mode,active);
}

async function showHomeBirthdays(current){
  if(deployment.target!=='FA'||!fcProfessionalRegistrationEnabled||homeBirthdayBanner)return;
  const user=session.user,mode=session.accountMode;
  const isCurrent=()=>currentRoute()==='home'&&session.accountMode===mode&&session.user===user&&session.status==='signed-in'&&
    user?.emailVerified===true&&session.profile?.uid===user.uid&&session.profile.active===true&&
    session.profile.access===true&&!session.offline&&!session.validatingProfile&&!session.profileFailureCode;
  const {mountBirthdayBanner}=await import('./birthday-banner.js');
  if(!current()||!isCurrent()||homeBirthdayBanner)return;
  const callBirthdayApi=async(action,input,options)=>{
    const {callRegistrationApi}=await import('./registration-client.js');
    return callRegistrationApi({...options,kind:'professional',action,input});
  };
  const stop=mountBirthdayBanner({getSession:()=>session,isCurrent,
    requestPrivate:mode==='team'&&Date.now()<Date.parse('2027-01-03T03:00:00Z')?async signal=>{
      const {fiControlRequest}=await import('./fi-control-client.js');
      if(!isCurrent()||signal.aborted)return null;
      const result=await fiControlRequest('cards.private',{},user.uid,{signal});
      return isCurrent()?result:null;
    }:null,
    request:options=>callBirthdayApi('BIRTHDAYS_TODAY',{},options),
    requestWhatsApp:options=>callBirthdayApi('BIRTHDAY_WHATSAPP',{token:options.token},options),
    requestCardWhatsApp:options=>callBirthdayApi('CARD_WHATSAPP',{cardId:options.cardId,token:options.token},options)
  });
  homeBirthdayBanner={isCurrent,stop};
}
async function render() {
  if(typeof releaseExpiredBirthdayBanner==='function')releaseExpiredBirthdayBanner();
  if(typeof isAppUpdateRequired==='function'&&isAppUpdateRequired())return;
  if(typeof syncObligationBanner==='function')syncObligationBanner();
  globalThis.weeklyIndicatorCleanup?.();
  globalThis.weeklyIndicatorCleanup=null;
  globalThis.communicationHomeBannerCleanup?.();
  globalThis.communicationHomeBannerCleanup=null;
  if (typeof moduleHost !== 'undefined') moduleHost.hideBanner?.();
  if(typeof setOperationalFolderSession==='function')setOperationalFolderSession(session);
  // A policy notification can concern another module. Keep the current FK dialog
  // and its pending requests only while both sessions and the route remain valid.
  if(cleanupCurrentModule?.updateFunctionalView&&!startupBannerActive&&navigator.onLine&&!session.offline&&
      !onlineValidationRequired&&!isOfflineRuntimeForced()&&!session.profileFailureCode&&!session.validatingProfile&&
      operationalFolderRouteAllowed('functional')&&cleanupCurrentModule.updateFunctionalView())return;
  // Preserve the report, selected period and in-flight operations during unrelated refreshes.
  // Exact URL, account, folder access and the online gate still take precedence.
  if(cleanupCurrentModule?.canPreserveIndicatorView&&!startupBannerActive&&navigator.onLine&&!session.offline&&
      !onlineValidationRequired&&!isOfflineRuntimeForced()&&!session.profileFailureCode&&!session.validatingProfile&&
      featureEnabledForRoute(currentRoute(),appFeatures)&&cleanupCurrentModule.canPreserveIndicatorView())return;
  if(cleanupCurrentModule?.updateOccurrenceView?.()||
      (cleanupCurrentModule?.canPreserveSurveyView?.()&&featureEnabledForRoute('management-hub',appFeatures)))return;
  globalThis.lunaCleanup?.();
  globalThis.lunaCleanup=null;
  const generation=++evaluationModuleGeneration,requestRoute=currentRoute();
  const current=()=>generation===evaluationModuleGeneration&&requestRoute===currentRoute();
  if(typeof watchOperationalFolderPolicy==='function'){
    const uid=session.status==='signed-in'?session.user?.uid||'':'';
    watchOperationalFolderPolicy(uid,()=>{
      if(session.status!=='signed-in'||session.user?.uid!==uid)return;
      homeScheduleCache.clear(uid);
      obligationBanner?.policyChanged?.();
      liveReports.clear('folder-policy-changed');
      reportPayloads.clear();
      if(currentRoute()!=='fi-control')void render();
    });
  }
  if(currentRoute()!=='offline')googleAccessPanel?.close();else googleAccessPanel?.refresh();
  scheduleGridObserver?.disconnect(); scheduleGridObserver = null;
  // Captured draft fields are already queued independently of the outgoing DOM.
  // IndexedDB completion must not hold the navigation hostage.
  void operationalDrafts.flush();

  for (const kind of ['events', 'labels', 'checklist']) { const scope = liveReports.get(kind)?.snapshot().scope; if (scope?.warm !== true && (scope || reportStates.has(kind) || reportPayloads.has(kind))) closeReportLive(kind, 'render'); }
  labelReportLoad++;
  labelReportLoadingMore = false;
  labelReportState = 'idle';
  if (cleanupLabelMedia) {
    cleanupLabelMedia();
    cleanupLabelMedia = null;
  }
  stopChecklistQrScanner();
  cleanupDocumentTraining?.(); cleanupDocumentTraining=null;
  if (cleanupCurrentModule) {
    const cleanup = cleanupCurrentModule;
    cleanupCurrentModule = null;
    try {void Promise.resolve(cleanup()).catch(()=>console.warn('[SAHMT] Encerramento do módulo pendente; navegação mantida.'));}
    catch {console.warn('[SAHMT] Não foi possível encerrar o módulo anterior; navegação mantida.');}
  }
  if(document.querySelector('.required-app-update[open]'))return;
  if (startupBannerActive || session.status==='checking' || session.status==='loading-profile') {
    if (app.querySelector('.startup-logo')) return;
    app.innerHTML = '<main class="boot-screen startup-logo" role="status" aria-label="Autenticando usuário"><img src="'+import.meta.env.BASE_URL+'assets/icon-192.png" width="112" height="112" alt="SAHMT"></main>';
    return;
  }
  if(!navigator.onLine||(['signed-in','auth-limited'].includes(session.status)&&(session.offline||isOfflineRuntimeForced()||onlineValidationRequired))){renderOnlineGate();return;}
  const authLimited=session.status==='auth-limited';
  if (session.status !== 'signed-in' && !authLimited) {
    app.innerHTML = loginView();
    bindLogin();
    return;
  }
  const requestedRoute = currentRoute();
  // Loading the Checklist profile renders the shell again. Mount ANE on that
  // settled view so a slow response cannot dismiss an already consumed tip.
  const waitingForChecklistProfile=requestedRoute==='checklist'&&typeof fgChecklistEnabled!=='undefined'&&
    fgChecklistEnabled&&deployment.target==='FA'&&!session.checklistProfileLoaded;
  if(!authLimited&&!waitingForChecklistProfile&&typeof subscribeOperationalFolderPolicy==='function'&&typeof folderSwitches!=='undefined'&&session.profile?.active===true&&session.profile?.access===true){
    const uid=session.user.uid,mode=session.accountMode;
    const live=()=>current()&&session.status==='signed-in'&&session.user?.uid===uid&&
      session.accountMode===mode&&session.profile?.active===true&&session.profile?.access===true&&!session.offline;
    const enabled=()=>operationalFolderPolicy()?.revision>0&&folderSwitches.automatic('assessor');
    let stop,version=0;
    const unsubscribe=subscribeOperationalFolderPolicy(()=>{
     const revision=++version;
     stop?.();stop=null;
     const hasInbox=requestedRoute==='home'&&typeof communicationFeatureEnabled!=='undefined'&&communicationFeatureEnabled;
     if(enabled()||folderSwitches.admin()||hasInbox)void import('./luna.js').then(({mountLuna})=>{
      if(!live()||version!==revision)return;
      let verifiedCatalog;
      stop=mountLuna({uid,mode,route:requestedRoute,active:live,available:enabled,controls:folderSwitches,
        openReminders:deployment.target!=='FB'&&featureEnabledForRoute('schedule',appFeatures)&&folderSwitches.automatic('operacao/escala')&&
          ['admin','scheduleRead','scheduleWrite','eventsRead','eventsWrite','checklistSign'].some(can)?
          (signal,alerts)=>{if(live())showRecentReminders({uid,signal,date:localDateKey(),alerts});}:undefined,
        watchReviews:requestedRoute==='home'&&mode!=='team'&&deployment.target==='FA'&&deployment.externalManagementEnabled&&
          featureEnabledForRoute('management',appFeatures)&&folderSwitches.automatic('gestao')?async(signal,notify)=>{
           const current=()=>live()&&enabled()&&!signal.aborted&&folderSwitches.automatic('gestao');
           const {watchManagementReviews}=await import('./ane-management-reviews.js');
           if(current())await watchManagementReviews({signal,current,notify,year:localDateKey().slice(0,4),
             allowed:id=>folderSwitches.automatic('gestao/'+id)});
          }:undefined,
        openReviews:()=>{if(live()&&enabled()&&currentRoute()==='home')void navigate('management');},
        reminderDate:()=>localDateKey(),
        readReminders:date=>readReminderAlerts(uid,date),
        openInbox:hasInbox?()=>{if(live()&&currentRoute()==='home')navigate('communications');}:undefined,
        activitySession:session.user,activityScope:operationalFolderPolicy()?.revision,
        search:async({documents=false}={})=>{
          const ready=()=>live()&&enabled()&&!session.validatingProfile&&!isAppUpdateRequired()&&!activeObligationId();
          if(!ready())return [];
          const {aneDirectory}=await import('./ane-directory.js');
          const external=deployment.target==='FB',allowed=key=>!!key&&folderSwitches.automatic(key);
          const hub=!external&&canUseGovernanceHub(session);
          const flags={hub,review:folderSwitches.admin()&&mode!=='team',management:canOpenRestrictedModule('management')&&featureEnabledForRoute('management',appFeatures),
            training:canOpenRestrictedModule('training')&&featureEnabledForRoute('training',appFeatures),
            checklist:fgChecklistEnabled&&featureEnabledForRoute('checklist',appFeatures),
            labels:fhLabelsEnabled&&featureEnabledForRoute('labels',appFeatures),schedule:featureEnabledForRoute('schedule',appFeatures),
            occurrences:hasOccurrencePermission(),communications:communicationFeatureEnabled,
            admin:fiAdminControlEnabled&&mode!=='team'&&can('admin'),communication:communicationAdminSession(session),
            cards:isCommunityCardAdminAuthorized({target:deployment.target,enabled:fcProfessionalRegistrationEnabled,session,administrator:can('admin')}),
            climate:climateSurveyEnabled,qmentum:canOpenRestrictedModule('qmentum'),quarters:qmentumTeamEnabled};
          if((hub||external)&&ready()){
            const {readOwnInstitutionalGroup}=await import('./institutional-group-reader.js');
            const affiliation=await readOwnInstitutionalGroup(session.user).catch(()=>null);
            flags.team=affiliation==='team';
            const group=['resident','substitute'].includes(affiliation)&&registrationMailboxAllowed(session.user.email,affiliation);
            flags.participant=affiliation==='team'||group;
            flags.tools=!!affiliation&&!group;
            flags.vacations=hub&&allowed('consultas')&&!!affiliation&&!group&&ready()&&(can('admin')||await readConsultationsAccess({uid,email:session.user.email,isCurrent:ready}).catch(()=>false));
            flags.yearEnd=flags.vacations&&canUseYearEndSchedule(session);
          }
          if(!ready())return [];
          const links=aneDirectory({allowed,flags,external,resolve:key=>moduleHost.resolve(key,session),go:key=>{
            if(!ready())return;
            if(key.startsWith('management-hub/'))location.hash='#/'+key;
            else void navigate(key);
          }});
          if(documents&&(hub||external)&&flags.participant){
            links.catalog=()=>import('./ane-documents.js').then(m=>m.catalog({external,user:session.user,ready,team:flags.team}));
          }
          return links;
        },
        returnHome:()=>{if(live()&&enabled()&&requestedRoute===currentRoute()&&!isAppUpdateRequired())void navigate('home');},
        // Explicit private check only. Keep this separate from the participant inbox and score reads.
        previewOccurrences:async signal=>{
          const button=app.querySelector('button[data-route="occurrences"]');
          const valid=()=>live()&&enabled()&&!signal.aborted&&deployment.target==='FA'&&currentRoute()==='home'&&
            canPreviewAne(session)&&voluntaryParticipant(uid)&&button?.isConnected&&!button.disabled&&
            folderSwitches.automatic('registros/ocorrencias')&&folderSwitches.automatic('registros/ocorrencias/analises')&&
            operationalRouteActivityAllowed('occurrences');
          if(!valid())return [];
          const [fc,{createOccurrenceRepository},{readOccurrenceChain}]=await Promise.all([
            import('./fc-module-firebase.js'),import('./occurrence-data.js'),import('./occurrence-analysis-state.js')
          ]);
          if(!valid()||!await fc.waitForIndicatorsSession({isCurrent:valid})||!valid())throw Error('PREVIEW_UNAVAILABLE');
          const repository=createOccurrenceRepository({db:fc.getIndicatorsFirestore(),auth:fc.getIndicatorsAuth(),isCurrent:valid,
            graRequest:(action,input)=>graClient(uid)(action,input,signal)});
          let pending=[];
          await readOccurrenceChain(repository,uid,'app',(_,rows)=>{pending=rows;});
          if(!valid())return [];
          return pending.filter(item=>item.phase==='I'&&item.priority).map(({cycle,phase,...item})=>({...item,valid,open(){
            if(!valid())return;
            aneGraTarget={uid,mode,cycle,phase,until:Date.now()+30000};
            button.click();
          }}));
        },
        previewActivity:()=>{
          // The same enabled launcher as Home. Never start a check or a signature.
          const valid=()=>live()&&enabled()&&canPreviewAne(session)&&voluntaryParticipant(uid)&&
            deployment.target==='FA'&&currentRoute()==='home'&&folderSwitches.automatic('operacao/checklist')&&
            !!app.querySelector('button[data-route="checklist"]:not(:disabled):not([data-folder-state="inactive"])');
          return valid()?{id:'preview-checklist',title:'Checklist',review:true,valid,
            open:()=>{if(valid())navigate('checklist');}}:null;
        },
        readActivities:async (signal,privateTest=false,notify,full=false)=>{
          const allowed=()=>live()&&enabled()&&!signal.aborted&&requestedRoute===currentRoute()&&
            !activeObligationId()&&deployment.target==='FA'&&
            (privateTest?requestedRoute==='home'&&voluntaryParticipant(uid)&&canPreviewAne(session):
              !participationBlocked(uid));
          if(!allowed())return Object.assign([],{partial:true});
          const checklist=async()=>{
            const home=requestedRoute==='home'||full&&requestedRoute!=='checklist';
            if(home){
              if(!allowed()||privateTest||!can('scheduleRead')||!folderSwitches.automatic('operacao/checklist')||
                !folderSwitches.automatic('operacao/escala')||!full&&!app.querySelector('button[data-route="checklist"]:not(:disabled)'))return [];
              if(fgChecklistEnabled){
                const day=todayInputValue();
                const valid=()=>allowed()&&todayInputValue()===day&&can('scheduleRead')&&can('checklistRead')&&can('checklistSign')&&
                  folderSwitches.automatic('operacao/checklist')&&folderSwitches.automatic('operacao/escala');
                if(!valid())return [];
                const {fiControlRequest}=await import('./fi-control-client.js');
                const result=await sharedStatus(session.user,aneScope(),'scheduled:'+day+':own',signal,
                  inner=>fiControlRequest('advisor.checklist',{},uid,{signal:inner}),15000);
                if(result.day!==day||typeof result.pending!=='boolean')throw Error('PROFILE_UNCONFIRMED');
                if(!valid()||!result.pending)return [];
                return [{id:'checklist-'+day,title:'Sua conferência do Checklist de hoje',valid,
                  dueAt:Date.parse(day+'T11:00:00-03:00'),open:()=>{if(valid())navigate('checklist');}}];
              }
            }
            const day=todayInputValue(),ownSigla=checklistIdentityProfile()?.sigla;
            const current=()=>allowed()&&day===todayInputValue()&&!!ownSigla&&checklistIdentityProfile()?.sigla===ownSigla&&
              reportAllowed('checklist')&&can('checklistRead')&&can('checklistSign')&&can('scheduleRead')&&
              folderSwitches.automatic('operacao/checklist')&&folderSwitches.automatic('operacao/escala')&&
              !checklistScienceDeadlinePassed({day});
            if(!current())return [];
            const {scheduledForMe}=await import('./ane-reports.js');
            if(!current())return [];
            const scheduled=await sharedStatus(session.user,aneScope(),'scheduled:'+day+':'+ownSigla,signal,
             inner=>scheduledForMe({day,uid},{signal:inner,current,fg:fgChecklistEnabled,ownSigla,allowSchedule:current}),15000);
            if(!scheduled||!current())return [];
            const valid=()=>current()&&!document.querySelector('#checklist-report-dialog[open]')&&
              !(checklistConferenceLive?.confirmation&&checklistConferenceLive.key===liveReports.get('checklist')?.snapshot()?.scope?.key);
            const dueAt=Date.parse(day+'T11:00:00-03:00');
            return [{id:'checklist-'+day,title:'Sua conferência do Checklist de hoje',valid,
             dueAt,get remaining(){return dueAt-Date.now();},get late(){return this.remaining<0;},open:()=>{
              if(!valid())return;
              if(home){void navigate('checklist');return;}
              ensureChecklistDailyReportOpen(day);
              void startReportLive('checklist',{suppliedDay:day});
            }}];
          };
          if(!full&&requestedRoute==='checklist')return checklist();
          if(!full&&requestedRoute!=='home')return [];
          const occurrences=async()=>{
            if(!full||privateTest)return [];
            const valid=()=>allowed()&&canInviteHomeOccurrences(uid)&&operationalRouteActivityAllowed('occurrences')&&
              folderSwitches.automatic('registros/ocorrencias')&&folderSwitches.automatic('registros/ocorrencias/analises');
            if(!valid())return [];
            // The Home scan includes personal participation for every page.
            const home=requestedRoute==='home'&&app.querySelector('[data-route="occurrences"]');
            if(home?.dataset.aneChecked==='checking')await home.aneCheck;
            if(!valid())throw Error('OCCURRENCES_UNAVAILABLE');
            if(home?.dataset.aneChecked==='confirmed'&&aneGraInbox?.account===session.user&&
               aneGraInbox.scope===aneScope()&&Date.now()>=aneGraInbox.checkedAt&&Date.now()-aneGraInbox.checkedAt<60000&&
               home.aneActivities?.every(row=>row.valid()))return [...home.aneActivities];
            const [{graInvitation},{items}]=await Promise.all([
              import('./occurrence-analysis-state.js'),graClient(uid)('pending',{},signal)]);
            if(!valid())throw Error('OCCURRENCES_UNAVAILABLE');
            const pending=items.map(graInvitation).filter(Boolean);
            return pending.map(({cycle,phase,...row})=>({...row,valid,open(){
              if(!valid())return;
              aneGraTarget={uid,mode,cycle,phase,until:Date.now()+30000};
              navigate('occurrences');
            }}));
          };
          const surveys=async()=>{
            if(!canUseGovernanceHub(session)||!folderSwitches.automatic('consultas'))return [];
            const activities=Object.keys(surveyActivityPanels).filter(id=>folderSwitches.automatic(obligationFolder({kind:'SURVEY',id})));
            if(!activities.length)return [];
            const {readOwnInstitutionalGroup}=await import('./institutional-group-reader.js');
            if(!allowed())return [];
            const affiliation=await sharedStatus(session.user,aneScope(),'affiliation',signal,async()=>{
              const group=await readOwnInstitutionalGroup(session.user);
              if(!group)throw Error('GROUP_UNCONFIRMED');
              return group;
            });
            if(!allowed()||!(affiliation==='team'||['resident','substitute'].includes(affiliation)&&registrationMailboxAllowed(session.user.email,affiliation)))return [];
            const {readGovernanceActivityProgress}=await import('./governance-activity-progress.js');
            const titles={professional:'Cadastro profissional',epidemiological:'Cadastro epidemiológico',vaccination:'Meu histórico vacinal',
              climate:'Pesquisa de clima organizacional',stress:'Avaliação de estresse e fadiga'};
            const rows=await Promise.allSettled(activities.map(async id=>{
              const valid=()=>allowed()&&canUseGovernanceHub(session)&&folderSwitches.automatic('consultas')&&
                folderSwitches.automatic(obligationFolder({kind:'SURVEY',id}))&&
                (!['climate','stress'].includes(id)||climateSurveyEnabled&&folderSwitches.automatic('consultas/pesquisas'));
              if(!valid())return;
              let available=true;
              const status=await sharedSurvey(id,{user:session.user,scope:aneScope(),affiliation,isCurrent:valid,signal,onAvailability:open=>{available=open;}},readGovernanceActivityProgress);
              const review=privateTest&&status==='complete'&&['professional','vaccination'].includes(id);
              if(!available||!valid()||!review&&!['incomplete','unanswered'].includes(status))return;
              const row={id:'survey-'+id,activityId:id,title:titles[id],progress:status==='incomplete'?'yellow':'red',review,valid,open:()=>{
                if(valid())location.hash='#/management-hub/'+surveyActivityPanels[id];
              }};
              // Publish confirmed rows without waiting for a slower independent survey.
              collect([row]);
              return row;
            }));
            const confirmed=rows.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
            if(rows.some(r=>r.status==='rejected'))confirmed.partial=true;
            return confirmed;
          };
          const indicators=async()=>{
            const available=folder=>allowed()&&!privateTest&&fiAdminControlEnabled&&canUseGovernanceHub(session)&&
              folderSwitches.automatic('indicadores')&&(!folder||folderSwitches.automatic(folder));
            if(!available())return [];
            const [{homeFirstPhases},{fiControlRequest}]=await Promise.all([import('./ane-indicators.js'),import('./fi-control-client.js')]);
            return homeFirstPhases({year:+todayInputValue().slice(0,4),signal,allowed:available,
              request:(action,input)=>action==='satisfaction.quarter.list'?progressForAne(uid,input.year,signal,fiControlRequest):
               fiControlRequest(action,input,uid,{signal}),open:hash=>{location.hash=hash;}});
          };
          const trainings=async()=>{
            const valid=()=>allowed()&&!privateTest&&fiAdminControlEnabled&&deployment.externalManagementEnabled&&
              folderSwitches.automatic('gestao/area-gestao-de-documentos');
            if(!valid())return [];
            const [{fiControlRequest},{trainingActivityRoute}]=await Promise.all([import('./fi-control-client.js'),import('./training-activity-route.js')]);
            const result=await sharedStatus(session.user,aneScope(),'training:mine',signal,
              inner=>fiControlRequest('advisor.trainings',{},uid,{signal:inner}),15000);
            if(!valid())return [];
            if(!Array.isArray(result.items))throw Error('TRAINING_UNCONFIRMED');
            return result.items.map(t=>({id:'training-'+t.id,activityId:t.id,progress:t.progress,
              title:'Treinamento · '+t.title+' · '+t.label,valid,open:async()=>{
                if(!valid())return;
                const target=trainingActivityRoute(t.id),source=location.href;
                const isCurrent=()=>valid()&&location.href===source&&!isAppUpdateRequired();
                const {ensureManagementSession}=await import('./management-entry-session.js');
                if(!isCurrent())return;
                const ready=await ensureManagementSession({isCurrent});
                if(!isCurrent())return;
                if(!ready){rememberManagementReturn(target);location.hash='#/offline';return;}
                rememberModuleNavigation(deployment.fbBase);
                location.assign(deployment.fbBase+target);
              }}));
          };
          const found=[],names=['Pesquisas','Checklist','Indicadores','Ocorrências','Treinamentos'];
          const collect=rows=>{
            if(!allowed()||!rows.length)return;
            found.push(...rows);
            notify?.([...found]);
          };
          const checks=await Promise.allSettled([surveys,checklist,indicators,occurrences,trainings].map(async read=>{
            const rows=await read();
            if(rows.partial)found.partial=true;
            if(read!==surveys)collect(rows);
            return rows;
          }));
          found.missing=checks.flatMap((r,i)=>r.status==='rejected'||r.value?.partial?[names[i]]:[]);
          if(found.missing.length||!allowed())found.partial=true;
          if(full&&checks[3].status==='fulfilled')found.checkedGra=true;
          return found;
        },
        readMaintenance:requestedRoute!=='checklist'?null:async signal=>{
          const permitted=()=>live()&&enabled()&&!signal.aborted&&currentRoute()==='checklist'&&
            folderSwitches.automatic('operacao/checklist')&&reportAllowed('checklist');
          if(!permitted())return;
          const {readMaintenanceAlerts}=await import('./ane-reports.js');
          return readMaintenanceAlerts({signal,current:permitted,today:todayInputValue,
            catalog:typeof confirmedAneCatalog==='function'?confirmedAneCatalog(uid):null,
            save:data=>{if(permitted())verifiedCatalog={data,scope:aneScope(),at:Date.now()};}});
        },
        readSummary:async(topic,signal)=>{
          const kind=topic==='schedule'&&eventReportOpen?'events':topic;
          const source=kind==='schedule'?'checklist':kind;
          const allowSchedule=()=>can('scheduleRead')&&folderSwitches.automatic('operacao/escala');
          const allowed=()=>live()&&enabled()&&!signal.aborted&&currentRoute()===requestedRoute&&
            (requestedRoute===kind||requestedRoute==='schedule'&&kind==='events'&&eventReportOpen)&&
            ['checklist','labels','events'].includes(source)&&reportAllowed(source)&&folderSwitches.automatic(operationalRouteFolder(source))&&
            (source==='labels'?can('labelsRead')||can('labelsManage'):source==='events'?can('eventsRead')||canManageScheduleEvents():can('checklistRead'))&&
            (kind!=='schedule'||allowSchedule());
          if(!allowed())return null;
          const snapshot=liveReports.get(source)?.snapshot();
          const existing=kind!=='schedule'&&snapshot?.scope&&!snapshot.scope.warm&&reportScopeCurrent(snapshot.scope);
          const scope=existing?snapshot.scope:makeReportScope(source,{warm:true});
          const current=()=>allowed()&&reportScopeCurrent(scope)&&(existing?liveReports.get(source)?.snapshot().scope?.key===scope.key:scope.day===todayInputValue());
          if(existing&&(!snapshot.confirmed||snapshot.error||!reportPayloads.has(source)))throw Error('REPORT_UNCONFIRMED');
          const {readReportSummary}=await import('./ane-reports.js');
          if(!current())return null;
          return readReportSummary({...scope,kind},{signal,current,allowSchedule,fg:fgChecklistEnabled,today:todayInputValue,
            ownSigla:source==='checklist'?checklistIdentityProfile()?.sigla:undefined,
            catalog:source==='checklist'?confirmedAneCatalog(uid)||
             (verifiedCatalog?.scope===aneScope()&&Date.now()-verifiedCatalog.at<30000?verifiedCatalog.data:null):null,
            opened:existing?reportPayloads.get(source):null});
        },
        previewAllowed:()=>live()&&voluntaryParticipant(uid)&&canPreviewAne(session),
        // A list of previously known IDs cannot discover a newly released month.
        reloadHomeOccurrences:()=>{
          if(live()&&enabled()&&requestedRoute==='home'&&canInviteHomeOccurrences(uid))
            void updateHomeOccurrenceState(current);
        },
        refreshOccurrences:async signal=>{
          if(!live()||!enabled()||signal.aborted)return;
          if(requestedRoute==='home')return app.querySelector('[data-route="occurrences"]')?.refreshAne?.(signal);
          const inbox=aneGraInbox;
          if(!inbox?.items.length||inbox.account!==session.user||inbox.scope!==aneScope()||requestedRoute==='occurrences')return;
          const ids=inbox.items.map(row=>row.cycle);
          const {items}=await graClient(uid)('status',{origin:'app',ids,includePeriods:false},signal);
          if(live()&&!signal.aborted&&inbox===aneGraInbox)inbox.items=items.map(inbox.graInvitation).filter(Boolean);
        },
        retrySources:()=>{
          if(!live()||!enabled())return;
          if(requestedRoute==='home'&&app.querySelector('[data-route="occurrences"][data-ane-checked="failed"]'))void updateHomeOccurrenceState(current);
        },
        personal:()=>{
          if(!live()||!enabled())return null;
          // Native sources remain available regardless of the Central or its banner.
          if(participationBlocked(uid))return null;
          const events=requestedRoute==='home'&&folderSwitches.automatic('registros/ocorrencias')&&
            folderSwitches.automatic('registros/ocorrencias/analises')&&app.querySelector('[data-route="occurrences"]');
          const inbox=requestedRoute!=='home'&&typeof aneGraInbox!=='undefined'?aneGraInbox:null;
          const carry=()=>live()&&enabled()&&requestedRoute!=='home'&&requestedRoute!=='occurrences'&&
            inbox?.account===session.user&&inbox.scope===aneScope()&&inbox===aneGraInbox&&
            folderSwitches.automatic('registros/ocorrencias')&&folderSwitches.automatic('registros/ocorrencias/analises')&&
            operationalRouteActivityAllowed('occurrences');
          const extra=inbox&&carry()?inbox.items.filter(row=>row.priority&&row.dueAt-Date.now()<=72*3600000)
            .map(({cycle,phase,...row})=>({...row,open(){
              if(!carry())return;
              aneGraTarget={uid,mode,cycle,phase,until:Date.now()+30000};
              navigate('occurrences');
            }})):[];
          return {nativeActivities:true,optional:voluntaryParticipant(uid),privateScore:voluntaryParticipant(uid)&&!unscoredParticipant(uid),graPartial:!!events&&events.dataset.aneChecked!=='confirmed',items:extra};
        },
        request:async(input,signal)=>{
          const {fiControlRequest}=await import('./fi-control-client.js');
          if(!live()||signal.aborted||!enabled())throw Error('FI_SESSION_CHANGED');
          return fiControlRequest('advisor.tip',input,uid,{signal});
        }});
     }).catch(()=>{});
    });
    globalThis.lunaCleanup=()=>{version++;unsubscribe();stop?.();};
  }
  if (!authLimited && requestedRoute.startsWith('modulo/') && !moduleHost.resolve(requestedRoute, session)) {
    if (moduleHost.pending(requestedRoute) && !session.offline) {
      app.innerHTML = '<main class="main-content"><p role="status">Verificando acesso ao módulo…</p><button type="button" class="secondary-button">Voltar ao início</button></main>';
      app.querySelector('button').onclick = () => navigate('home');
      return;
    }
    notice = 'Módulo indisponível. Confira seu acesso e a situação da pasta.';
    navigate('home');
    return;
  }
  if (!authLimited && requestedRoute==='community-cards') {
    if(session.validatingProfile){renderOnlineGate();return;}
    const uid=session.user?.uid;
    const active=()=>current()&&deployment.target==='FA'&&session.user?.uid===uid&&
      isCommunityCardAdminAuthorized({target:deployment.target,enabled:fcProfessionalRegistrationEnabled,session,administrator:can('admin')});
    if(!active()){navigate('home');return;}
    const back=()=>{
      if(!active())return;
      if(location.hash==='#/community-cards/communication'&&communicationAdminSession(session)){navigate('management-hub',{panel:'communication'});return;}
      if(location.hash!=='#/community-cards/gestao'){navigate('management-hub');return;}
      const base=deployment.externalManagementEnabled?deployment.fbBase:deployment.faBase;
      rememberModuleNavigation(base);
      location.replace(base+peopleActivitiesHash);
    };
    app.innerHTML='<main class="main-content"><p role="status">Abrindo Cartões e homenagens…</p></main>';
    try{
      const {mountCommunityCardDialog}=await import('./community-card-admin.js');
      if(!active())return;
      cleanupCurrentModule=mountCommunityCardDialog(app,{
        sender:session.profile.displayName||session.profile.name||session.user.displayName,
        loadOnOpen:location.hash==='#/community-cards/communication',
        isCurrent:active,onExit:back,
        request:async(action,input,{signal})=>{
          const {callRegistrationApi}=await import('./registration-client.js');
          return callRegistrationApi({uid,isCurrent:()=>active()&&!signal.aborted,kind:'professional',action,input,signal});
        }
      });
    }catch{
      if(!active())return;
      app.innerHTML='<main class="main-content"><p role="alert">Não foi possível abrir Cartões e homenagens.</p><button class="secondary-button" type="button">Voltar</button></main>';
      app.querySelector('button').addEventListener('click',back);
    }
    return;
  }
  if (!authLimited && requestedRoute==='functional-evaluation') {
    const fromManagement=location.hash==='#/functional-evaluation/gestao';
    const requiredCampaign=activeObligationId()?new URLSearchParams(location.hash.split('?')[1]).get('campaign'):'';
    const fromPeoplePanel=location.hash==='#/functional-evaluation/pessoas'||Boolean(requiredCampaign);
    if (deployment.target!=='FA'||!functionalEvaluationEnabled||voluntaryParticipant(session.user?.uid)||
        session.profile?.active!==true||session.profile?.access!==true) {
      navigate('home');return;
    }
    const uid=session.user.uid;
    const isCurrent=()=>current()&&session.status==='signed-in'&&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
    app.innerHTML='<main class="main-content functional-evaluation-stage"><section class="panel functional-evaluation functional-evaluation--banner" aria-labelledby="functional-evaluation-title"><header><h1 id="functional-evaluation-title">DESEMPENHO FUNCIONAL</h1></header>'+
      '<div class="functional-evaluation-body"><p data-evaluation-status role="status">Carregando…</p><div data-evaluation-panel></div></div><footer><a class="secondary-button" href="'+
      (requiredCampaign?'#/functional-evaluation/pessoas':fromManagement?escapeHtml(deployment.fbBase+peopleActivitiesHash):fromPeoplePanel?'#/management-hub/peopleManagement':'#/functional')+'">Voltar</a><button type="button" class="secondary-button" data-evaluation-back hidden>Voltar</button></footer></section></main>';
    try {
      const [{mountFunctionalEvaluation},{requestFunctionalEvaluation},{auth}]=await Promise.all([
        import('./functional-evaluation-ui.js'),import('./functional-client.js'),import('./firebase-auth.js'),import('./functional-evaluation.css')]);
      if (!isCurrent()) return;
      cleanupCurrentModule=mountFunctionalEvaluation(app.querySelector('.functional-evaluation'),{isCurrent,requiredCampaign,participantOnly:session.accountMode==='team',
        onSelfSubmitted:()=>window.dispatchEvent(new Event('communication:activity-completed')),
        request:input=>requestFunctionalEvaluation({faAuth:auth,uid,input,isCurrent})});
    } catch {
      if (isCurrent()) app.querySelector('[data-evaluation-status]').textContent='Não foi possível abrir o Desempenho Funcional.';
    }
    return;
  }
  if(!authLimited&&['fi-control','fi-search'].includes(requestedRoute)){
    const searchOnly=requestedRoute==='fi-search';
    const pilot=!fiAdminControlEnabled&&typeof fiPilotEnabled!=='undefined'&&fiPilotEnabled;
    const fiAdministrator=session.accountMode!=='team'&&can('admin');
    if((!fiAdminControlEnabled&&(!pilot||searchOnly))||session.accountMode==='team'||
      (pilot&&!fiAdministrator)||session.profile?.active!==true||session.profile?.access!==true){navigate('home');return;}
    if(deployment.target!=='FA'){navigate(requestedRoute);return;}
    const uid=session.user.uid,isCurrent=()=>current()&&session.status==='signed-in'&&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
    const scoreAdministrator=fiAdministrator&&session.user.emailVerified===true&&session.user.email?.trim().toLowerCase()==='wx2064@gmail.com';
    app.innerHTML='<main class="main-content'+(searchOnly?'':' fi-control-stage')+'"><div id="fi-control-content"><p role="status">'+(searchOnly?'Abrindo a pesquisa…':'Abrindo a Central Administrativa…')+'</p></div></main>';
    try{
      const page=location.hash.split('/')[2];
      const gra=!pilot&&!searchOnly&&!scoreAdministrator&&(!page||page==='contribuicoes');
      const actions=!pilot&&!searchOnly&&!fiAdministrator&&(!page||page==='acoes');
      const [graReviewer,analysisActionManager]=gra||actions
        ?await import('./fi-control-client.js').then(({readFiReviewAccess})=>readFiReviewAccess(uid,{gra,actions})).catch(()=>[false,false])
        :[false,false];
      if(!isCurrent())return;
      if(!searchOnly&&!fiAdministrator&&!(graReviewer||analysisActionManager)){navigate('management-hub');return;}
      if(!pilot&&!searchOnly&&page==='indicadores'){
        if(!fiAdministrator){navigate('management-hub');return;}
        const [{mountIndicatorPlanning},{fiControlRequest}]=await Promise.all([
          import('./indicator-planning.js'),import('./fi-control-client.js'),import('./indicator-planning.css')
        ]);
        if(!isCurrent())return;
        cleanupCurrentModule=mountIndicatorPlanning(app.querySelector('#fi-control-content'),{
          uid,allowed:operationalContentAllowed,
          request:(action,input,signal)=>fiControlRequest(action,input,uid,{signal}),
          current:isCurrent,exit:()=>navigate('fi-control')
        });
        return;
      }
      if(!pilot&&!searchOnly&&['gestao','acoes'].includes(page)){
        const [{mountFiManagementPlanning},{createManagementPlanningStore}]=await Promise.all([
          import('./fi-management-planning-ui.js'),import('./management-planning-data.js'),import('./fi-control.css')
        ]);
        if(!isCurrent())return;
        app.innerHTML=renderFiAdminDialog({title:page==='gestao'?'GESTÃO':'AÇÕES',displayName:session.profile.displayName,
          body:(page==='acoes'?'<section data-fi-analysis-actions></section>':'')+(fiAdministrator?'<section data-fi-planning></section>':'')});
        const dialog=app.querySelector('dialog'),host=dialog.querySelector('[data-fi-planning]');
        const controller=new AbortController(),live=()=>isCurrent()&&dialog.isConnected&&!controller.signal.aborted;
        const close=mountFiAdminDialog(dialog,{isCurrent,onExit:()=>navigate('fi-control')});
        cleanupCurrentModule=()=>{controller.abort();close();};
        const analysisActions=dialog.querySelector('[data-fi-analysis-actions]');
        if(analysisActions)void (async()=>{
          try{
            const [{fiControlRequest},{mountFiAnalysisActions}]=await Promise.all([
              import('./fi-control-client.js'),import('./fi-analysis-actions-ui.js')
            ]);
            if(live())mountFiAnalysisActions(analysisActions,{current:live,administrator:fiAdministrator,
              request:(action,input)=>fiControlRequest(action,input,uid,{signal:controller.signal})});
          }catch{if(live())analysisActions.textContent='Não foi possível abrir as ações das análises.';}
        })();
        if(host)await mountFiManagementPlanning(host,{mode:page,store:createManagementPlanningStore({uid,current:live}),current:live});
        return;
      }
      if (!pilot&&!searchOnly&&page==='contribuicoes'){
        if(!scoreAdministrator&&!graReviewer){navigate('fi-control');return;}
        const [{mountFiContributions},{fiControlRequest},{waitForGoogleProjectSession,getGoogleProjectAuth},scores]=await Promise.all([
          import('./fi-contributions-ui.js'),import('./fi-control-client.js'),import('./google-project-auth-runtime.js'),
          import('./functional-contribution-scores.js'),import('./fi-control.css')
        ]);
        if(!isCurrent())return;
        app.innerHTML=renderFiAdminDialog({title:'Contribuições da Equipe',displayName:session.profile.displayName,
          body:'<section class="fi-contributions" data-contribution-host><p role="status">Abrindo contribuições…</p></section>'});
        const host=app.querySelector('[data-contribution-host]'),controller=new AbortController();
        const live=()=>isCurrent()&&host.isConnected&&!controller.signal.aborted;
        const close=mountFiAdminDialog(app.querySelector('dialog'),{isCurrent,onExit:()=>navigate('fi-control')});
        cleanupCurrentModule=()=>{controller.abort();close();};
        try{
          if(scoreAdministrator&&!await waitForGoogleProjectSession('FK',{isCurrent:live}))throw Error('FK_SESSION_REQUIRED');
          if(live())mountFiContributions(host,{
            request:(action,input)=>fiControlRequest(action,input,uid,{signal:controller.signal}),
            readScores:scores.readContributionScores,
            saveScore:async(item,source,points,version,note)=>{
              if(source==='documents'&&item.trainingReview&&scoreAdministrator){
                if(!await waitForGoogleProjectSession('FB',{isCurrent:live}))throw Error('FB_SESSION_REQUIRED');
                const {createHtmlTrainingApi}=await import('./html-training.js');
                const review=createHtmlTrainingApi(getGoogleProjectAuth('FB'),uid,live);
                const {state}=await review('REVIEW',{trainingId:item.trainingReview.trainingId,uid:item.uid,expectedVersion:version,points,note},
                  {signal:controller.signal});
                return {version:state.version,cents:Math.round(state.suggestionDecision.points*100)};
              }
              if(source==='occurrences')return fiControlRequest('contributions.review',
                {reference:item.reference,uid:item.uid,points,version},uid,{signal:controller.signal});
              return scores.saveContributionScore(item,source,points,version,uid,live);
            },
            graOnly:!scoreAdministrator,
            current:live
          });
        }catch{if(live())host.textContent='Não foi possível abrir a avaliação das contribuições. Volte e tente novamente.';}
        return;
      }
      if (!pilot && !searchOnly && page === 'ausencias') {
        if(!scoreAdministrator){navigate('fi-control');return;}
        const [{openAbsenceReview}]=await Promise.all([import('./absence-score-review.js'),import('./fi-control.css')]);
        if(!isCurrent())return;
        app.innerHTML=renderFiAdminDialog({title:'Revisão de ausências da Escala',displayName:session.profile.displayName,
          body:'<section data-absence-review><p role="status">Carregando ausências…</p></section>'});
        const host=app.querySelector('[data-absence-review]');
        const live=()=>isCurrent()&&host.isConnected&&location.hash==='#/fi-control/ausencias';
        cleanupCurrentModule=mountFiAdminDialog(app.querySelector('dialog'),{isCurrent,onExit:()=>{location.hash='#/fi-control/pontuacao';}});
        try{
          if(live())await openAbsenceReview(host,uid,live);
        }catch{if(live())host.textContent='Não foi possível carregar as ausências. Volte e tente novamente.';}
        return;
      }
      if (!pilot && !searchOnly && page === 'pontuacao') {
        if (!scoreAdministrator) {navigate('fi-control');return;}
        const [{mountScoringCenter},{fiControlRequest},{waitForGoogleProjectSession,getGoogleProjectAuth}] = await Promise.all([
          import('./functional-scoring-center.js'),import('./fi-control-client.js'),import('./google-project-auth-runtime.js'),import('./fi-control.css')
        ]);
        if (!isCurrent()) return;
        app.innerHTML = renderFiAdminDialog({title:'Central de pontuação',displayName:session.profile.displayName,body:'<section data-score-host>Carregando regras…</section>'});
        const close = mountFiAdminDialog(app.querySelector('dialog'),{isCurrent,onExit:()=>navigate('fi-control')});
        const host = app.querySelector('[data-score-host]');
        const live = () => isCurrent() && host.isConnected;
        const controller=new AbortController();
        cleanupCurrentModule=()=>{controller.abort();close();};
        const client={async catalog(kind){
          const project=kind==='TRAINING'?'FB':'FC',sourceTokens={};
          try{
            if(await waitForGoogleProjectSession(project,{isCurrent:live})){
              const user=getGoogleProjectAuth(project)?.currentUser;
              if(user)sourceTokens[project]=await user.getIdToken();
            }
          }catch{ /* The survey catalogue can still show independent sources. */ }
          if(!live()||controller.signal.aborted)throw Error('FI_SESSION_CHANGED');
          return fiControlRequest('scoring.catalog',{kind},uid,{sourceTokens,signal:controller.signal});
        }};
        try {
          if (!await waitForGoogleProjectSession('FK',{isCurrent:live})) throw Error('FK_SESSION_REQUIRED');
          const [{saveAdministrativeAdjustment},{listFunctionalTeam}]=await Promise.all([
            import('./functional-contribution-scores.js'),import('./functional-access.js')
          ]);
          if (live()) await mountScoringCenter(host,client,uid,live,{
            adjustment:{loadPeople:listFunctionalTeam,save:saveAdministrativeAdjustment},
            openAdjustment:location.hash.split('/')[3]==='ajuste'
          });
        } catch {if (live()) host.textContent = 'Regras indisponíveis. Volte à Central Administrativa e tente novamente.';}
        return;
      }
      const [{mountFiControl},{fiControlRequest}]=await Promise.all([import('./fi-control-ui.js'),import('./fi-control-client.js'),import('./fi-control.css')]);
      if(!isCurrent())return;
      const request=(action,input,signal)=>fiControlRequest(action,input,uid,{pilot,signal});
      const host=document.querySelector('#fi-control-content');
      if(!searchOnly&&!pilot&&['pastas','funcional'].includes(location.hash.split('/')[2])){
        navigate('management-hub');return;
      }
      cleanupCurrentModule=mountFiControl(host,{request,isCurrent,onNavigate:navigate,profile:fiAdministrator||searchOnly?session.profile:{displayName:session.profile.displayName},pilot,searchOnly,scoreAdministrator,graReviewer,analysisActionManager});
    }catch{if(isCurrent()){const host=document.querySelector('#fi-control-content');host.innerHTML='<p role="status">Não foi possível abrir esta tela.</p><button type="button" class="secondary-button">'+(searchOnly?'Voltar à Home':'Voltar à Governança')+'</button>';host.querySelector('button').addEventListener('click',()=>navigate(searchOnly?'home':'management-hub'));}}
    return;
  }
  if(!authLimited&&typeof operationalFolderRouteAllowed==='function'&&!operationalFolderRouteAllowed(requestedRoute)&&!(requestedRoute==='people'&&(can('usersManage')||can('admin')))){
    app.innerHTML='<main class="main-content"><button type="button" class="secondary-button" data-folder-return>VOLTAR</button></main>';
    app.querySelector('[data-folder-return]')?.addEventListener('click',()=>navigate('home'));
    return;
  }
  if(!authLimited&&requestedRoute==='people'){
    if(session.validatingProfile){renderOnlineGate();return;}
    if(session.profile?.active!==true||session.profile?.access!==true||session.accountMode==='team'||
       (fiAdminControlEnabled&&!can('admin'))||(!can('peopleManage')&&!can('usersManage')&&!can('admin'))){navigate('home');return;}
    if(deployment.target==='FB'){navigate('people');return;}
  }
  const yearEndActive=requestedRoute==='year-end-schedule'&&(typeof folderSwitches==='undefined'||folderSwitches.automatic('consultas/escala-final-de-ano'));
  if(!yearEndActive)yearEndStartup.setSession({...session,status:'signed-out'});
  if(!authLimited&&requestedRoute==='labels'&&!session.labelProfileLoaded)void loadOwnLabelModuleProfile(session.user?.uid);
  const governanceNavigation = ['management','training','occurrences','qmentum','fg-performance','fc-performance']
    .some(route=>route===requestedRoute&&canBrowseInactiveGovernanceFolder(operationalRouteFolder(route)));
  if (session.accountMode === 'team' && ['management', 'training', 'qmentum', 'fg-performance', 'fc-performance',
    'people'].includes(requestedRoute) && !governanceNavigation) {
    navigate('home');
    return;
  }
  if(!authLimited&&requestedRoute==='year-end-schedule'&&!canUseYearEndSchedule(session)){
    navigate('home');return;
  }
  if(!authLimited&&yearEndActive)yearEndStartup.setSession(session);
  // A pending profile is not an authorization denial. Keep the requested route
  // in the restricted shell until the profile can grant or deny access.
  if(!authLimited&&requestedRoute==='management-hub'&&!canUseGovernanceHub(session)&&canUseVacationModule(session)&&!['surveys','consultations','vacations2027','institutional','general','climateForm','stressForm'].includes(location.hash.split('/')[2])){navigate('management-hub',{panel:'surveys'});return;}
  if(!authLimited&&requestedRoute==='management-hub'&&!canUseGovernanceHub(session)&&!canUseVacationModule(session)){
    notice='Governança está temporariamente indisponível para este perfil.';
    navigate('home');return;
  }
  if (deployment.target === 'FB' && ['qmentum','fg-performance','fc-performance'].includes(requestedRoute)) { location.replace(deployment.faBase + '#/' + requestedRoute); return; }
  if (deployment.target === 'FA' && deployment.externalManagementEnabled && ['management','training'].includes(requestedRoute) && !governanceNavigation) { navigate(requestedRoute); return; }
  if (deniedOperationalModules.has(requestedRoute)) {
    notice = 'O acesso a este módulo foi recusado pelo servidor. Revalide seu acesso na área Sincronização.';
    navigate('home'); return;
  }
  if (authLimited) {app.innerHTML = shellView(); document.querySelectorAll('[data-route]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.route)));}
  if (!authLimited && ['management', 'training', 'qmentum', 'fg-performance', 'fc-performance'].includes(requestedRoute) && !governanceNavigation && !canOpenRestrictedModule(requestedRoute) &&
      !(requestedRoute==='management'&&deployment.target==='FB'&&session.accountMode!=='team'&&canUseGovernanceHub(session))) {
    notice = `${labels[requestedRoute]?.[0] || 'Esta área'} está temporariamente desativada para usuários comuns.`;
    navigate('home');
    return;
  }
  if (!authLimited && requestedRoute !== 'occurrences' && !governanceNavigation && !featureEnabledForRoute(requestedRoute, appFeatures)) {
    notice = `${labels[requestedRoute]?.[0] || 'Esta área'} está desativada pela Administração.`;
    navigate('home');
    return;
  }
  if(!authLimited&&typeof operationalRouteActivityAllowed==='function'&&!operationalRouteActivityAllowed(requestedRoute)){
    const folder=operationalRouteFolder(requestedRoute);
    const waiting=operationalFolderState(folder)===null;
    app.innerHTML='<main class="main-content"><p role="status">'+(waiting?'Verificando disponibilidade…':'Pasta desativada.')+'</p><button type="button" class="secondary-button" data-folder-return>VOLTAR</button></main>';
    app.querySelector('[data-folder-return]')?.addEventListener('click',()=>navigate('home'));
    return;
  }
  if(authLimited){}
  else if(['qmentum','fg-performance','fc-performance'].includes(requestedRoute)){
    const {renderQmentumShell}=await import('./qmentum-shell.js');
    if(!current()||session.status!=='signed-in'||!canOpenRestrictedModule(requestedRoute))return;
    app.innerHTML=renderQmentumShell({baseUrl:import.meta.env.BASE_URL,displayName:session.profile.displayName||session.user.displayName||'Usuário',title:requestedRoute==='fg-performance'?'DESEMPENHO FG':requestedRoute==='fc-performance'?'DESEMPENHO FC':undefined});
  }else app.innerHTML = shellView();
  if(!authLimited&&requestedRoute==='checklist'){
    bindChecklistQrLauncher();
    if(!session.checklistProfileLoaded)void loadOwnChecklistModuleProfile(session.user?.uid);
  }
  if(!authLimited&&typeof operationalFolderState==='function'){
    const state=operationalFolderState(operationalRouteFolder(requestedRoute));
    if(state)app.querySelector('main h1')?.setAttribute('data-folder-state',state);
  }
  const profileReconnect=document.querySelector('[data-profile-reconnect]');
  if(profileReconnect)bindProfileRetryControl(profileReconnect);
  if (!authLimited && ['qmentum','qmentum-team','fg-performance','fc-performance'].includes(requestedRoute)) {
    app.querySelectorAll('.main-content button[data-route="home"]').forEach(button=>{
      button.removeAttribute('data-route');button.textContent='VOLTAR';
      button.addEventListener('click',()=>['fg-performance'].includes(requestedRoute)?navigate('checklist'):navigate('management-hub',{panel:'results'}));
    });
  }
  if(!authLimited&&requestedRoute==='notifications'){
    app.querySelectorAll('.main-content button[data-route="home"]').forEach(button=>{
      button.removeAttribute('data-route');button.textContent='VOLTAR';
      button.addEventListener('click',()=>navigate('management'));
    });
  }
  const groupsDialog=requestedRoute==='management'&&!authLimited?document.querySelector('#management-groups-dialog'):null;
  if(groupsDialog){
    groupsDialog.addEventListener('cancel',event=>{event.preventDefault();navigate('management-hub');});
    groupsDialog.querySelector('#management-actions-open')?.addEventListener('click',()=>{
      const actions=groupsDialog.querySelector('#management-actions');
      if(!actions||actions.open)return;
      const back=()=>{
        const board=actions.querySelector('.mp-board[open]');
        if(!board){actions.close();return;}
        board.open=false;
        board.querySelector('summary').focus();
      };
      actions.querySelector('[data-actions-back]').onclick=back;
      actions.oncancel=event=>{event.preventDefault();back();};
      actions.showModal();
    });
    groupsDialog.showModal?.();
  }
  const functionalDialog=requestedRoute==='functional'&&!authLimited?document.querySelector('#functional-dialog'):null;
  if(functionalDialog){
    functionalDialog.addEventListener('cancel',event=>{
      if(event.target!==functionalDialog||event.defaultPrevented)return;
      event.preventDefault();navigate('management-hub');
    });
    functionalDialog.showModal();
  }
  const fiAdminDialog=document.querySelector('[data-fi-admin-dialog]');
  if(!authLimited&&fiAdminDialog)cleanupCurrentModule=mountFiAdminDialog(fiAdminDialog,{isCurrent:current,onExit:()=>navigate('fi-control')});
  if(!authLimited)document.querySelectorAll('[data-route]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.route)));
  document.querySelector('[data-retry-fh-label-access]')?.addEventListener('click',()=>{
    if(session.status!=='signed-in'||!session.user?.uid)return;
    labelProfileLoadUid='';void loadOwnLabelModuleProfile(session.user.uid);
  });
  document.querySelector('[data-account-mode]')?.addEventListener('change', event => {
    const control = event.currentTarget;
    const next = accountMode.select(control.value);
    if (!next) { control.value = session.accountMode; return; }
    sessionChanged(next);
    document.querySelector('[data-account-mode]')?.focus({preventScroll:true});
  });
  if (authLimited) {
    const unavailable=document.querySelector('#schedule-content')||document.querySelector('#module-content');
    if(unavailable)unavailable.innerHTML='<p class="empty-state">O app abriu pela autenticação Firebase. Os módulos e dados serão liberados somente depois que o Firestore confirmar o perfil.</p>';
    document.querySelectorAll('.main-content form').forEach(form=>form.addEventListener('submit',event=>event.preventDefault()));
    document.querySelectorAll('.main-content input,.main-content select,.main-content textarea,.main-content button:not([data-route])').forEach(control=>{control.disabled=true;});
    const status=document.querySelector('#outbox-status');if(status){status.innerHTML=session.validatingProfile?'<span role="status">Validando perfil…</span>':'<button type="button" id="retry-profile-access">Verificar acesso</button>';bindProfileRetryControl(status.querySelector('#retry-profile-access'));}
    return;
  }
  void updateOutboxStatus();
  if (['home','schedule'].includes(currentRoute())) {
    if(currentRoute()==='home'){
      if(typeof showWeeklyIndicator==='function')void showWeeklyIndicator(current).catch(()=>{});
      if(typeof showHomeBirthdays==='function')void showHomeBirthdays(current).catch(()=>{});
      const quizRoot = document.querySelector('[data-quiz-banner]');
      if (quizRoot && typeof moduleHost !== 'undefined') moduleHost.showBanner(quizRoot, () => session, current);
      if(typeof updateHomeOccurrenceState==='function')void updateHomeOccurrenceState(current);
      await loadHome();
      if(!current())return;
      const bannerRoot=document.querySelector('[data-comm-home-notices]');
      const uid=session.user?.uid;
      if(bannerRoot&&uid&&communicationFeatureEnabled&&session.profile?.active===true&&session.profile?.access===true){
        const isCurrent=()=>current()&&currentRoute()==='home'&&session.status==='signed-in'&&session.user?.uid===uid&&session.profile?.active===true&&session.profile?.access===true;
        try{
          const [{mountCommunicationHomeBanners},{createCommunicationClient}]=await Promise.all([import('./communication-home-banners.js'),import('./communication-client.js')]);
          if(!isCurrent())return;
          globalThis.communicationHomeBannerCleanup=mountCommunicationHomeBanners(bannerRoot,{user:session.user,isCurrent,inboxShortcut:bannerRoot,client:createCommunicationClient({isCurrent})});
        }catch(error){if(isCurrent())console.warn('[SAHMT] Não foi possível carregar as mensagens da Home:',error?.code||error?.message);}
      }
    }else {
      bindScheduleEventPanels();
      await bindModuleForm('events');
      if (!current()) return;
      await loadSchedule();
    }
  } else {
    const route = currentRoute();
    if (route === 'events') await bindModuleForm(route);
    if(!current())return;
    await loadModule(route);
    if(!current())return;
    if (route !== 'events' && !route.startsWith('modulo/')) await bindModuleForm(route);
    if(!current())return;

  }
  if(!current())return;

  void updateOutboxStatus();
}

function renderOnlineGate() {
  if(cleanupCurrentModule?.updateOccurrenceView?.()||
      (cleanupCurrentModule?.canPreserveSurveyView?.()&&featureEnabledForRoute('management-hub',appFeatures)))return;
  const checking=Boolean(session.validatingProfile&&navigator.onLine);
  app.innerHTML=`<main class="login-gate" data-online-gate><section class="login-card" role="status"><h1>${checking?'Verificando conexão':'Conexão necessária'}</h1><p>${checking?'Aguarde a validação do perfil no servidor.':'O SAHMT funciona somente online. Aguarde o restabelecimento da conexão para consultar ou registrar dados.'}</p><p>Nenhum registro será guardado para envio posterior.</p><button type="button" class="primary-button" data-profile-reconnect ${checking||!navigator.onLine?'disabled':''}>Verificar conexão</button></section></main>`;
  bindProfileRetryControl(app.querySelector('[data-profile-reconnect]'));
}

async function updateOutboxStatus() {
  const target = document.querySelector('#outbox-status');
  if (!target) return;
  const online = navigator.onLine && session.status === 'signed-in' && session.offline === false &&
    !session.validatingProfile && !onlineValidationRequired && !backendFailureDisplayed &&
    !isOfflineRuntimeForced() && !operationalBackend.snapshot().code && !connectionsSuspended && !document.hidden;
  target.innerHTML = online
    ? '<span class="sync-status-button sync-status-button--synced" role="img" aria-label="App online: perfil validado no servidor" title="App online: perfil validado no servidor"><span class="sync-status-icon" aria-hidden="true">✓</span></span>'
    : '';
}

function bindProfileRetryControl(button){
  button?.addEventListener('click',async()=>{
    button.disabled=true;button.textContent='Verificando…';
    try{await connectionRecovery.recover('manual');}
    finally{if(button.isConnected){
      button.disabled=false;button.textContent='Reconectar';
      const remaining=Math.max(0,Math.ceil((operationalBackend.snapshot().nextRetryAt-Date.now())/1000));
      const message=document.querySelector('[data-profile-retry-message]');
      if(message)message.textContent=remaining?`O servidor pediu uma pausa. Tente novamente em ${remaining} segundos.`:session.offline?'A conexão ainda não foi confirmada. Você pode tentar novamente sem fechar o app.':'';
    }}
  });
}

function scheduleOutboxRetry() {clearTimeout(outboxRetryTimer);outboxRetryTimer=null;}

async function revalidateOnlineSession() {
  if (!navigator.onLine || !['signed-in','auth-limited'].includes(session.status) || !session.user?.uid) return false;
  const uid=session.user.uid;
  if(operationalBackend.snapshot().nextRetryAt>Date.now())return false;
  operationalBackend.reset(); deniedOperationalModules.clear();
  try { if(await retryAuthenticatedProfile()===false)return false; }
  catch (error) { console.warn('[SAHMT sync] Perfil não foi revalidado:', error.code || error.message); }
  if (session.user?.uid!==uid || session.status !== 'signed-in' || session.offline || session.profile?.active !== true || session.profile?.access !== true || operationalBackend.snapshot().code) return false;
  onlineValidationRequired = false;
  backendFailureDisplayed = false;
  setOfflineRuntimeMode(false);
  for (const kind of ['events', 'labels', 'checklist']) {const state=liveReports.get(kind)?.snapshot();if(state?.scope?.warm===false&&['offline','error'].includes(state.state))liveReports.refresh(kind, 'profile-revalidated');}
  void refreshAppFeatures(session.user.uid);
  if(app.querySelector('[data-online-gate]'))void render();

  return true;
}

function bindLogin() {
  document.querySelector('#profile-retry')?.addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    notice = '';
    await retryAuthenticatedProfile();
  });
  document.querySelector('#repair-app-files')?.addEventListener('click',()=>repairAppFiles({target:deployment.target}));
  document.querySelector('#google-login')?.addEventListener('click', async () => {
    try { notice = ''; await signInGoogle(); }
    catch { notice = 'Não foi possível entrar com Google. Verifique a conta e tente novamente.'; await render(); }
  });
}

function sessionChanged(next) {
  if (next.status === 'signed-in' && next.user?.uid === session.user?.uid &&
      next.accountMode !== session.accountMode && session.checklistProfileLoaded) {
    next = {...next, checklistProfile:session.checklistProfile, checklistProfileLoaded:true, checklistProfileError:session.checklistProfileError};
  }
  if (next.status === 'signed-in' && next.user?.uid === session.user?.uid &&
      next.accountMode !== session.accountMode && session.labelProfileLoaded) {
    next = {...next, labelProfile:session.labelProfile, labelProfileLoaded:true, labelProfileError:session.labelProfileError};
  }
  const modeChanged = session.accountMode !== next.accountMode;
  if (googleProjectAuthEnabled) queueMicrotask(()=>googleAccessPanel?.refresh());
  if (typeof globalThis.CustomEvent === 'function') globalThis.dispatchEvent?.(new CustomEvent('sahmt-session-status', {detail: {status: next.status, code: next.error?.code || '', transportFailure: isFirestoreCacheFallbackError(next.error)}}));
  const wasOffline = session.offline === true;
  const profileBecameLocal = !session.offline && next.offline === true;
  const profileRevalidated = session.offline === true && next.offline !== true;
  // A cached management menu needs a server read after profile confirmation.
  // Keep open group/evaluation dialogs intact; refresh their menu on close.
  const refreshManagementMenu = profileRevalidated && currentRoute() === 'management' &&
    !document.querySelector?.('#management-area-dialog[open], .evaluation-governance-dialog[open]');
  const preserveEvaluationModule = !modeChanged && cleanupCurrentModule?.canPreserveSession?.(session, next) === true && !refreshManagementMenu;
  const profileValidationChanged = session.validatingProfile !== next.validatingProfile || session.profileFailureCode !== next.profileFailureCode;
  const reconnectReports=profileRevalidated?['events','labels','checklist'].filter(kind=>['offline','error'].includes(liveReports.get?.(kind)?.snapshot().state)):[];
  const previousPresentation = JSON.stringify([session.status, session.user?.uid, session.profile?.displayName, session.profile?.sigla, session.profile?.role, session.profile?.active, session.profile?.access, Object.entries(session.profile?.permissions || {}).sort(([left], [right]) => left.localeCompare(right))]);
  const nextPresentation = JSON.stringify([next.status, next.user?.uid, next.profile?.displayName, next.profile?.sigla, next.profile?.role, next.profile?.active, next.profile?.access, Object.entries(next.profile?.permissions || {}).sort(([left], [right]) => left.localeCompare(right))]);
  const generalReadPermissions = ['trainingsRead', 'notificationsRead'];
  const presentationWithoutGeneralReads = (value) => JSON.stringify([value.status, value.user?.uid, value.profile?.displayName, value.profile?.sigla, value.profile?.role, value.profile?.active, value.profile?.access, Object.entries(value.profile?.permissions || {}).filter(([key]) => !generalReadPermissions.includes(key)).sort(([left], [right]) => left.localeCompare(right))]);
  const onlyGeneralReadGrant = session.status === 'signed-in' && next.status === 'signed-in' &&
    Boolean(session.user?.uid) && session.profile?.active === true && session.profile?.access === true &&
    presentationWithoutGeneralReads(session) === presentationWithoutGeneralReads(next) &&
    generalReadPermissions.some((key) => session.profile?.permissions?.[key] !== true && next.profile?.permissions?.[key] === true) &&
    generalReadPermissions.every((key) => session.profile?.permissions?.[key] === next.profile?.permissions?.[key] || next.profile?.permissions?.[key] === true);
  const preserveCurrentModule = !modeChanged && onlyGeneralReadGrant && !refreshManagementMenu && !['home', 'training'].includes(currentRoute());
  const unchangedPresentation = previousPresentation === nextPresentation;
  const userChanged = session.user?.uid !== next.user?.uid;
  if(userChanged||['signed-out','blocked','profile-missing','access-pending'].includes(next.status))homeScheduleCache.clear(session.user?.uid);
  if (next.status === 'signed-in' && next.offline === false && next.profile?.active === true && next.profile?.access === true) {
    onlineValidationRequired = false;
    if (!operationalBackend.snapshot().code) backendFailureDisplayed = false;
  }
  if(userChanged||next.status!=='signed-in')pendingSyncBanner.reset(next.status==='signed-in'?next.user?.uid:'');
  if (userChanged || modeChanged) deniedOperationalModules.clear();
  if ((userChanged || modeChanged || next.status !== 'signed-in') && typeof moduleHost !== 'undefined') moduleHost.resetBanner?.();
  if (userChanged || next.status === 'signed-out') onlineValidationRequired = false;
  if (userChanged || modeChanged || next.status !== 'signed-in') {
    startupReports.clear(); liveReports.clear('session-changed'); reportPayloads.clear(); reportPaintKeys.clear(); reportStates.clear(); suspendedReportScopes = []; checklistCatalogLive = null; checklistModuleStations = []; checklistResponsibilityLive = null; checklistRotationLive = null; checklistConferenceLive = null; loadedLabelRecords = []; loadedEventReportRecords = []; eventReportSourceRecords = []; checklistReportContext = null;
    for (const [kind, waiter] of reportWaiters) settleReportWaiter(kind, waiter.key, false);
  }
  if (next.status !== 'signed-in' || userChanged) {
    labelManualConfirmation = {uid: '', status: ''};
    labelCameraConfirmation = {uid: '', status: ''};
    scheduleOutboxRetry('', null);
  }
  if (next.status !== 'signed-in' && !cleanupCurrentModule?.canPauseOccurrenceView?.(next)) {
    appFeatures = {...DEFAULT_APP_FEATURES};
    appFeaturesUid = '';
    appFeaturesLoadSequence++;
  } else if (userChanged) {
    appFeatures = {...DEFAULT_APP_FEATURES};
    appFeaturesUid = '';
  }
  startupBannerActive=['checking','loading-profile'].includes(next.status)||(['signed-in','auth-limited'].includes(next.status)&&next.validatingProfile===true);
  session = next;
  if(typeof resetActivityColors==='function'&&(userChanged||next.status!=='signed-in'))resetActivityColors();
  if(typeof resetAneReads==='function'&&(modeChanged||userChanged||next.status!=='signed-in')){
    resetAneReads();
  }
  connectionRecovery?.sessionChanged();
  if (globalThis.sahmtProvisionalChannelEnabled) window.dispatchEvent(new CustomEvent('sahmt-channel-session'));
  setOfflineRuntimeMode(next.status !== 'signed-in' || next.offline === true || !navigator.onLine || onlineValidationRequired || backendFailureDisplayed);
  if (profileBecameLocal) {cleanupCurrentModule?.setOnline?.(false); liveReports.setOnline(false);}
  if (profileRevalidated && navigator.onLine) {document.querySelector?.('[data-local-profile-notice]')?.remove(); cleanupCurrentModule?.setOnline?.(true); liveReports.setOnline(true);for(const kind of reconnectReports)liveReports.refresh(kind,'profile-online');}
  if (next.status === 'signed-in' && !next.offline && (wasOffline || userChanged)) {
    preloadStartupReports(next.user);
  }
  notice = '';
  const connectionChanged = profileBecameLocal || profileRevalidated || profileValidationChanged;
  if ((!unchangedPresentation || connectionChanged || modeChanged) && !preserveCurrentModule && !preserveEvaluationModule) void render();
  else if (preserveEvaluationModule) {
    cleanupCurrentModule?.revalidate?.(); cleanupCurrentModule?.updateProfile?.(next.profile);
    const identity = document.querySelector?.('.identity-card__user'); if (identity) identity.textContent = next.profile?.displayName || next.user?.displayName || 'Usuário';
  }
  else for (const kind of ['events', 'labels', 'checklist']) updateReportSync(kind);
  if (next.status === 'signed-in' && !next.offline && (userChanged || appFeaturesUid !== next.user.uid)) void refreshAppFeatures(next.user.uid);
  void updateOutboxStatus();
}
async function refreshAppFeatures(uid, force = false) {
  if (!uid || session.offline || (!force && appFeaturesUid === uid)) return;
  const now = Date.now();
  if (force && lastForcedAppFeaturesRefresh.uid === uid && now - lastForcedAppFeaturesRefresh.at < 5_000) return;
  if (force) lastForcedAppFeaturesRefresh = {uid, at: now};
  if (appFeaturesRefreshPromise && appFeaturesRefreshPromiseUid === uid) return appFeaturesRefreshPromise;
  const sequence = ++appFeaturesLoadSequence;
  appFeaturesUid = uid;
  const refresh = (async () => {
    try {
      const {readAppFeatures} = await import('./data-lite.js');
      const features = normalizeAppFeatures(await readAppFeatures(uid));
      if (sequence !== appFeaturesLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
      const unchanged = JSON.stringify(appFeatures) === JSON.stringify(features);
      const preserveEvaluationModule = Boolean(cleanupCurrentModule?.canPreserveSession) && featureEnabledForRoute(currentRoute(), features);
      appFeatures = features;
      if (!unchanged && !preserveEvaluationModule) await render();
      else if (preserveEvaluationModule) cleanupCurrentModule?.revalidate?.();
    } catch (error) {
      if (sequence !== appFeaturesLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
      console.warn('[SAHMT] Configuração de módulos indisponível; mantendo a configuração atual:', error.code || error.message);
    }
  })();
  appFeaturesRefreshPromise = refresh;
  appFeaturesRefreshPromiseUid = uid;
  try { await refresh; }
  finally {
    if (appFeaturesRefreshPromise === refresh) {
      appFeaturesRefreshPromise = null;
      appFeaturesRefreshPromiseUid = '';
    }
  }
}
const connectionRecovery=createConnectionLifecycle({
 getSession:()=>session,getBackend:()=>operationalBackend.snapshot(),isForcedOffline:isOfflineRuntimeForced,
 isVisible:()=>!document.hidden,restoreAuth:async()=>{const runtime=await import('./google-project-auth-runtime.js');return runtime.maintainGoogleProjectSessions();},
 revalidate:revalidateOnlineSession,resume:async()=>{
  connectionsSuspended=false;
  liveReports.setOnline(true);
  cleanupCurrentModule?.resume?.();
  if(!cleanupCurrentModule?.updateOccurrenceView?.()&&app.querySelector('[data-online-gate]'))void render();
  const scopes=suspendedReportScopes;suspendedReportScopes=[];
  for(const scope of scopes)if(reportScopeCurrent(scope))liveReports.open(scope.kind,{...scope,localOnly:false},{force:true});
  for(const kind of ['events','labels','checklist']){const state=liveReports.get(kind)?.snapshot();if(state?.scope&&['offline','error'].includes(state.state))liveReports.refresh(kind,'connection-recovered');}
  void updateOutboxStatus();
 }
});
let connectionsSuspended=false;
window.addEventListener('hashchange', () => {
  if(isAppUpdateRequired())return;
  if (shouldRenderHashChange(session)) void render();
  void connectionRecovery.recover('navigation');
});
window.addEventListener('online', () => {void connectionRecovery.recover('online');});
window.addEventListener('pageshow', () => {resumeLocalConnections();void connectionRecovery.recover('pageshow');});
// Local views must remain usable even when online recovery is unavailable.
function resumeLocalConnections() {
  if(!document.hidden)cleanupCurrentModule?.resumeLocal?.();
  // An already mounted evaluation pauses via setOnline(false) while its profile is checked.
  if(navigator.onLine&&session.offline&&session.status==='signed-in'&&
      cleanupCurrentModule?.canPreserveSession?.(session,session)===true&&currentRoute()==='training')return;
  if(!navigator.onLine||session.offline)renderOnlineGate();
}
// Both events can describe the same departure (including the back/forward cache).
// Keep the saved scopes until a visible, authorized recovery actually resumes them.
function suspendConnections() {
  connectionRecovery.suspend();
  operationalBackend.interruptReads();
  if(!connectionsSuspended)cleanupCurrentModule?.suspend?.();
  connectionsSuspended=true;
  void updateOutboxStatus();
  const scopes = ['events', 'labels','checklist'].map(kind => liveReports.get(kind)?.snapshot().scope).filter(scope => scope && !scope.warm);
  for (const scope of scopes) {
    suspendedReportScopes = suspendedReportScopes.filter(saved => saved.kind !== scope.kind);
    suspendedReportScopes.push(scope);
    if(scope.kind==='checklist')closeReportLive(scope.kind,'suspend');else liveReports.close(scope.kind,'suspend');
    reportStates.set(scope.kind, {scope, state: navigator.onLine ? 'awaiting' : 'offline', confirmed: false});updateReportSync(scope.kind);
  }
  startupReports.clear();
  invalidateChecklistSignature('O app foi suspenso. Aguarde a conferência ao retornar.');
}
window.addEventListener('pagehide', suspendConnections);
window.addEventListener('offline', () => {
  operationalBackend.interruptReads();
  onlineValidationRequired = session.status === 'signed-in';
  setOfflineRuntimeMode(true);
  cleanupCurrentModule?.setOnline?.(false);
  const checklistScope=liveReports.get('checklist')?.snapshot().scope;
  if(checklistScope){if(!suspendedReportScopes.some(scope=>scope.key===checklistScope.key))suspendedReportScopes.push(checklistScope);closeReportLive('checklist','offline');}
  liveReports.setOnline(false);
  invalidateChecklistSignature('Sem conexão. Aguarde o servidor para dar ciência.');
  void render();
  void updateOutboxStatus();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    suspendConnections();
  } else {resumeLocalConnections();void connectionRecovery.recover('foreground');}
});
window.addEventListener('sahmt-module-connection-error',event=>{
 if(session.status==='signed-in'&&['management','training'].includes(currentRoute()))operationalBackend.noteFailure(event.detail,'active-evaluation');
});
function refreshLivePending() {
  if (session.status === 'signed-in' && !session.offline) void liveReports.invalidatePending(session.user.uid);
  void updateOutboxStatus();
}
window.addEventListener('sahmt-write-synced', (event) => {
  if(event.detail?.uid===session.user?.uid)pendingSyncBanner.confirmed(event.detail.uid, event.detail.requestId);
  refreshLivePending();
  if (event.detail?.type === 'scheduleReleases' && currentRoute() === 'home') void render();
});
window.addEventListener('sahmt-write-queued', event => {
  if(session.status==='signed-in'&&(!event.detail?.uid||event.detail.uid===session.user?.uid))pendingSyncBanner.pending(session.user.uid, event.detail?.requestId);
  refreshLivePending();

});
window.addEventListener('sahmt-write-local-pending', refreshLivePending);
let backendFailureDisplayed = false;
window.addEventListener('sahmt-backend-status', event => {
  if(event.detail?.code)connectionRecovery.failure(event.detail);
  if (!event.detail?.code) {
    if (session.status === 'signed-in' && session.offline === false && !onlineValidationRequired && navigator.onLine) {
      backendFailureDisplayed = false; setOfflineRuntimeMode(false); cleanupCurrentModule?.updateOccurrenceView?.(); void updateOutboxStatus();
    }
    return;
  }
  if (session.status !== 'signed-in' || backendFailureDisplayed) return;
  backendFailureDisplayed = true; setOfflineRuntimeMode(true);
  const scopes = ['events', 'labels', 'checklist'].map(kind => liveReports.get(kind)?.snapshot().scope).filter(Boolean);
  for (const scope of scopes) liveReports.refresh(scope.kind, 'backend-unavailable');
  invalidateChecklistSignature('A validação remota está indisponível.');
  void render();
  void updateOutboxStatus();
});
window.addEventListener('sahmt-gra-completed',event=>{
  if(aneGraInbox&&aneGraInbox.account===session.user)aneGraInbox.items=aneGraInbox.items.filter(row=>row.cycle!==event.detail?.id);
});
window.addEventListener('sahmt-operational-access-denied', event => {
  if (session.user?.uid !== event.detail?.uid) return;
  const affected = {labelStaff: ['labels'], eventMembers: ['events'], eventCatalogs: ['events'], stations: ['checklist'], scheduleDays: ['events', 'checklist'], contacts: ['events', 'checklist']}[event.detail.kind] || [];
  for (const module of affected) deniedOperationalModules.add(module);
  if (affected.includes(currentRoute())) void render();
});
window.addEventListener('sahmt-write-rejected', (event) => {
  notice = 'O Firestore recusou a gravação; ela não foi confirmada. ' + (event.detail?.message || '');
  refreshLivePending();
  if (!['events', 'labels', 'checklist'].includes(currentRoute())) void render();
});
void render();

globalThis.sahmtRemoteContinuityEnabled=false;
globalThis.sahmtProvisionalChannelEnabled=false;
document.addEventListener('click',async event=>{
  if(!event.target.closest?.('[data-app-update-panel]')||session.status!=='signed-in'||session.offline||session.validatingProfile||
    session.profile?.active!==true||session.profile?.access!==true||!can('admin')||currentRoute()!=='management')return;
  await navigate('people');
});
const targetedAppUpdates=installTargetedAppUpdates({target:deployment.target,signOut:signOutGlobal});
const refreshParticipation=installParticipationControl(()=>session,()=>can('admin'),uid=>{
  session.obligationBannerExempt=isObligationBannerExempt(session.user?.email)||exemptFromObligations(uid);
  syncObligationBanner();
  void render();
});
let labelProfileLoadUid = '';
let labelProfileLoadSequence = 0;
async function loadOwnLabelModuleProfile(uid) {
  if (deployment.target !== 'FA' || import.meta.env.VITE_FH_LABELS_ENABLED !== 'true' || !uid ||
    labelProfileLoadUid === uid || !operationalContentAllowed('operacao/etiquetas')) return;
  labelProfileLoadUid = uid;
  const sequence = ++labelProfileLoadSequence;
  session = {...session, labelProfile:null, labelProfileLoaded:false, labelProfileError:''};
  void render();
  try {
    const {readLabelModuleProfile} = await import('./data.js');
    if(currentRoute()!=='labels'||session.user?.uid!==uid){labelProfileLoadUid='';return;}
    const profile = await readLabelModuleProfile(uid);
    if (sequence !== labelProfileLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
    session = {...session, labelProfile: profile, labelProfileLoaded: true, labelProfileError:''};
  } catch (error) {
    if (sequence !== labelProfileLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
    session = {...session, labelProfile: null, labelProfileLoaded: true, labelProfileError:String(error?.code || 'MODULE_SESSION_UNAVAILABLE')};
    labelProfileLoadUid = '';
  }
  if (sequence === labelProfileLoadSequence && session.status === 'signed-in' && session.user?.uid === uid) await render();
}
let checklistProfileLoadUid = '';
let checklistProfileLoadSequence = 0;
async function loadOwnChecklistModuleProfile(uid) {
  if (deployment.target !== 'FA' || !fgChecklistEnabled || !uid || checklistProfileLoadUid === uid ||
    !operationalContentAllowed('operacao/checklist')) return;
  checklistProfileLoadUid = uid;
  const sequence = ++checklistProfileLoadSequence;
  session = {...session, checklistProfile:null, checklistProfileLoaded:false, checklistProfileError:''};
  try {
    const profile = await withinDeadline(async () => {
      const {readChecklistModuleProfile} = await import('./data.js');
      if (sequence !== checklistProfileLoadSequence || session.user?.uid !== uid) return null;
      return readChecklistModuleProfile(uid);
    }, {timeoutMs: 12000, code: 'CHECKLIST_PROFILE_TIMEOUT'});
    if (sequence !== checklistProfileLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
    session = {...session, checklistProfile:profile, checklistProfileLoaded:true, checklistProfileError:''};
  } catch (error) {
    if (sequence !== checklistProfileLoadSequence || session.status !== 'signed-in' || session.user?.uid !== uid) return;
    session = {...session, checklistProfile:null, checklistProfileLoaded:true, checklistProfileError:String(error?.code || 'MODULE_SESSION_UNAVAILABLE')};
    checklistProfileLoadUid = '';
  }
  if (sequence === checklistProfileLoadSequence && currentRoute() === 'checklist' && session.status === 'signed-in' && session.user?.uid === uid) await render();
}
watchSession(next=>{
  const blocked=targetedAppUpdates.blocked;
  targetedAppUpdates.setSession(next);
  const sameUser = next.user?.uid && next.user.uid === session.user?.uid;
  if (next.status === 'signed-in' && sameUser && session.labelProfileLoaded) {
    next = {...next, labelProfile: session.labelProfile, labelProfileLoaded: true};
  } else if (next.status !== 'signed-in' || !sameUser) {
    labelProfileLoadUid = '';
    labelProfileLoadSequence++;
    next = {...next, labelProfile: null, labelProfileLoaded: false};
  }
  if (next.status === 'signed-in' && sameUser && session.checklistProfileLoaded) {
    next = {...next, checklistProfile:session.checklistProfile, checklistProfileLoaded:true, checklistProfileError:session.checklistProfileError};
  } else if (next.status !== 'signed-in' || !sameUser) {
    checklistProfileLoadUid = '';
    checklistProfileLoadSequence++;
    next = {...next, checklistProfile:null, checklistProfileLoaded:false};
  }
  sessionChanged(accountMode.update({...next,obligationBannerExempt:isObligationBannerExempt(next.user?.email)||exemptFromObligations(next.user?.uid)}));
  void refreshParticipation();
  if (next.status === 'signed-in' && next.offline !== true && currentRoute()==='labels') void loadOwnLabelModuleProfile(next.user?.uid);
  if (next.status === 'signed-in' && next.offline !== true && currentRoute()==='checklist') void loadOwnChecklistModuleProfile(next.user?.uid);
  if(blocked&&!targetedAppUpdates.blocked)void render();
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void installAppUpdatePrompt({base:import.meta.env.BASE_URL,target:deployment.target})
    .catch(error=>console.warn('[SAHMT PWA] Atualização indisponível:',error?.message));
}


document.addEventListener('submit',event=>{
  if(session.status!=='signed-in'||session.offline||onlineValidationRequired||!navigator.onLine||isOfflineRuntimeForced()){
    event.preventDefault();event.stopImmediatePropagation();renderOnlineGate();
  }
},true);
