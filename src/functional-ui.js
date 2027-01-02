import {functionalOnly,participationBlocked,voluntaryParticipant} from './activity-eligibility.js';
import {attachYearPicker} from './year-picker.js';
import {formatCalendarDuration,formatDisplayDateTime} from './date-format.js';
import {mountFunctionalDosimetryImport} from './functional-dosimetry-import.js';
import {mountFunctionalDosimetry} from './functional-dosimetry.js';
import {renderFunctionalEvaluationScore} from './functional-evaluation-ui.js';
import {requestFunctionalDosimetry,requestFunctionalEvaluation} from './functional-client.js';
import {onAuthStateChanged} from 'firebase/auth';
import {doc, getDocFromServer, onSnapshot} from 'firebase/firestore';
import {getFunctionalFirestore} from './functional-firebase.js';
import {getFunctionalAuth} from './functional-firebase.js';
import {googleProjectAuth,waitForGoogleProjectSession} from './google-project-auth-runtime.js';
import {refreshFunctionalRanking,refreshFunctionalOverview,readFunctionalTeamOverview,readFunctionalActivityRanking} from './functional-client.js';
import {listFunctionalTeam} from './functional-access.js';
import {renderOperationalFolderDirectory} from './operational-folder-directory.js';
import {operationalContentAllowed,operationalFolderState} from './operational-folder-runtime.js';
import {retryFunctionalFolderPolicy} from './functional-folder-policy.js';
import {functionalResponseTopics,functionalSurveyTopics,loadFunctionalResponseStatus,loadFunctionalResult,renderFunctionalResult,resultYears} from './functional-results.js';
import {watchRegistrationChanges} from './registration-refresh.js';
import {renderScoreHistory,renderScoreTopic,showNextScorePage,toggleScoreTopic,rankGroup,pointLabel,rankingGroups,renderActivityRanking,renderRankingActivityDetails} from './functional-activity-ranking.js';
import {contributionActivitySource,obligationScoreTopic,scoreActivityCard} from './scoring-activity-links.js';
import {showSurveyParticipation} from './functional-survey-participation.js';
import {renderRankingMonitor} from './functional-ranking-monitor.js';
import {renderFunctionalPerformanceDetails} from './functional-performance-details.js';
import {activityFromRanking,normalizePercentage,renderFunctionalTotalPerformance} from './functional-total-performance.js';
import './functional-total-performance.css';

let activeFunctionalMountCleanup = null;
const receiptReuseMs=60000;
const waitWithTimeout = (promise,milliseconds,code,signal) => {
  let timer,stop;
  const timeout=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error(code)),milliseconds);
    stop=()=>reject(Error('FK_SESSION_CHANGED'));
    if(signal?.aborted)stop();
    else signal?.addEventListener('abort',stop,{once:true});
  });
  return Promise.race([promise,timeout]).finally(()=>{
    clearTimeout(timer);
    signal?.removeEventListener('abort',stop);
  });
};

const sourceLabels = Object.freeze({
  performance: 'DESEMPENHO',
  functionalAssessment: 'Desempenho Funcional',
  professionalRegistration: 'Cadastro Profissional',
  dosimetry: 'Dosimetria',
  vaccination: 'Histórico Vacinal',
  climate: 'Pesquisa de Clima Organizacional',
  stress: 'Avaliação de Estresse e Fadiga',
  epidemiological: 'Cadastro Epidemiológico',
  notifications: 'Notificações'
});
const ownEditableFormLabels = Object.freeze({
  professionalRegistration:'Editar meu cadastro',
  vaccination:'Editar meu histórico vacinal'
});
const sourceFolders = Object.freeze({
  performance:'funcional/desempenho',
  functionalAssessment:'funcional/desempenho',
  professionalRegistration:'funcional/cadastro-profissional',
  vaccination:'funcional/biosseguranca/vacinacao',
  dosimetry:'funcional/biosseguranca/dosimetria',
  climate:'funcional/pesquisas-institucionais/clima',
  stress:'funcional/pesquisas-institucionais/estresse-fadiga',
  epidemiological:'funcional/cadastro-epidemiologico',
  notifications:'notificacoes'
});
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

const sourceIcons = {
  performance: 'M4 20h16M7 16v-4m5 4V8m5 8V4',
  functionalAssessment: 'M9 4h6v4H9zM9 6H5v15h14V6h-4M8 14l3 3 5-6',
  professionalRegistration: 'M5 4h14v16H5zM8 9h8m-8 4h8m-8 4h5',
  vaccination: 'M12 5v14M5 12h14',
  dosimetry: 'M4 13h4l2-6 4 10 2-4h4',
};
const sourceIcon = key => '<svg class="functional-tile-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+(sourceIcons[key]||sourceIcons.professionalRegistration)+'"/></svg>';

const responseStatusLabels={complete:'Completo',incomplete:'Incompleto',unanswered:'Não realizado'};
// Participation receipts remain valid after a survey closes. Opening its
// content still requires the folder permission checked by the topic handler.
const responseStatusAllowed=key=>functionalSurveyTopics.includes(key)||operationalContentAllowed(sourceFolders[key]);

const evaluationEnabled=import.meta.env.VITE_FK_EVALUATION_ENABLED==='true';

function sourceCards(performanceAllowed,responseStatuses,rankingOnly,forms,folderControls,answerable) {
  const keys = Object.keys(sourceLabels).filter(key=>key!=='functionalAssessment'&&
    (!rankingOnly||key==='dosimetry'||Object.hasOwn(forms,key))&&(key!=='performance'||performanceAllowed))
    .sort((a,b)=>Number(responseStatuses[a]==='complete')-Number(responseStatuses[b]==='complete'));
  return '<div class="functional-source-grid">' + keys.map(key => {
    const id=(rankingOnly&&forms[key]?.folder)||sourceFolders[key];
    const state=operationalFolderState(id);
    const responseStatus=responseStatuses[key]&&responseStatusAllowed(key)?responseStatuses[key]:'';
    const initialColor=functionalResponseTopics.includes(key)&&!responseStatus?' data-progress-color="red"':'';
    const label=responseStatusLabels[responseStatus]||'';
    const invitation=answerable?.has(key)&&state==='active'&&['unanswered','incomplete'].includes(responseStatus)
      ? ' data-ane-key="'+(key==='professionalRegistration'?'professional':key)+'" data-ane-pending="'+escapeHtml(sourceLabels[key])+'"':'';
    const tile='<button class="functional-tile"'+invitation+' type="button" data-fk-source="'+key+'" aria-haspopup="dialog" '+(rankingOnly&&forms[key]?'':'aria-controls="fk-detail" ')+'data-folder-state="'+(state||'')+'"'+initialColor+' data-response-status="'+responseStatus+'">'
      + sourceIcon(key) + '<span><strong>'+escapeHtml(sourceLabels[key])+'</strong>'+(key==='performance'&&operationalContentAllowed(sourceFolders[key])?'<small>Atividades e avaliação funcional</small>':key==='functionalAssessment'&&!evaluationEnabled?'<small>Em preparação</small>':'')+'</span>'
      + '<span class="functional-chevron" aria-hidden="true">›</span>'
      + '<span class="functional-response-status'+(responseStatus==='complete'?' sr-only':'')+'"'+(label?'':' hidden')+'>'+label+'</span></button>';
    const entry=folderControls?folderControls.card(id,tile):tile;
    return entry?'<div class="functional-source">'+entry+'</div>':'';
  }).join('') + '</div>';
}

function functionalAssessmentMarkup(subjectName='',needsSelection=false) {
  return '<section class="functional-score-panel" aria-label="Desempenho Funcional">'+
    '<div class="functional-score-band">Desempenho Funcional <strong>Em preparação</strong></div>'+
    (subjectName?'<p><strong>Integrante:</strong> '+escapeHtml(subjectName)+'</p>':'')+
    '<p>O formulário de avaliação funcional ainda não está disponível para preenchimento.</p>'+
    (needsSelection?'<p>Use “Selecionar integrante da Equipe” nos tópicos funcionais para escolher o perfil que deseja consultar.</p>':'')+
    '</section>';
}

function performanceSource(score,uid,group='team') {
  if(score?.uid!==uid||(score.institutionalGroup!==undefined&&score.institutionalGroup!==group)||!Number.isFinite(score.total)||normalizePercentage(score.percentage)===null||
     !Number.isSafeInteger(score.updatedAt)||!Number.isFinite(new Date(score.updatedAt).getTime()))return {state:'PREPARING'};
  return {state:'READY',data:score};
}

export async function mountFunctionalModule(root, {uid, displayName = '', faAuth, administrator = false, effectiveMember = false, activityGroup = effectiveMember ? 'team' : null, rankingOnly = false, isCurrent = () => true,
  folderControls = null, participantForms = {}, personalAccount = false, isScopeCurrent = () => true, entryPanel = '', onPersonalPerformance=()=>{}, onReturnToGovernance = () => {},
  onSessionRequired = () => {}, onRetry = () => {}} = {}) {
  const directEntry=rankingOnly&&['resident','substitute'].includes(activityGroup)&&['activities','dosimetry'].includes(entryPanel)&&
    (!folderControls||operationalContentAllowed(entryPanel==='activities'?'desempenho-atividades':sourceFolders.dosimetry));
  // Preserve the pre-existing participant flow for residents/substitutes.
  // Only identified personal records receive a new edit action.
  const forms=rankingOnly?participantForms:Object.fromEntries(
    Object.entries(participantForms).filter(([key])=>Object.hasOwn(ownEditableFormLabels,key)));
  const fixedGroups=new Map(),legacyGroups=new Set();
  let activeForm=null;
  let disposed = false;
  let stopAuth = () => {};
  let detailDialog, openSource = '', visibleSources = null;
  let performanceView='total',rankedPerformance=null;
  let detailTransition=false;
  let stopObligationScores=()=>{};
  let scorecard=null,scorecardFailed=false;
  let performanceEntries=null,entriesFailed=false,loadingPerformancePages=false;
  let contributions=null,contributionsFailed=false,contributionsLoading=false;
  let stopRanking=()=>{},stopPerformance=()=>{},performanceRevision=0;
  let resultRequest=0,cleanupDosimetry=()=>{},stopRegistrationWatch=()=>{};
  let surveySubject=null;
  const recentReceipts=new Map();
  const receiptKey=(subject,group,key)=>JSON.stringify([subject,group,key]);
  const answerable=new Set();
  let responseStatuses={},topicsOpened=false,stopResponseWatch=()=>{},responseRevision=0;
  let subjectRevision = 0, selection = '', roster = [], loadingRoster = false, ownSources = {}, ownStatus = '', ownRecognition = 'Sua dedicação e seu trabalho fazem a diferença na nossa equipe.', ownPerformance = {state:'UNREAD'};
  const functionalDialog=root.closest('.functional-dialog');
  const header=functionalDialog?.querySelector('[data-fk-header]');
  const topicsTitle=functionalDialog?.querySelector('#fk-topics-title');
  const owner=header?.querySelector('[data-fk-owner]');
  const recognition=header?.querySelector('[data-fk-recognition]');
  const tenure=header?.querySelector('[data-fk-tenure]');
  const duration=header?.querySelector('[data-fk-duration]');
  let ownJoinedOn;
  let evaluationPercentage=null,evaluationUnavailable=false,evaluationRevision=0;
  const current = () => !disposed && isCurrent() && faAuth?.currentUser?.uid === uid;
  const ownSession = () => current() && getFunctionalAuth()?.currentUser?.uid === uid;
  const paint = markup => { if (current() && root?.isConnected) root.innerHTML = markup; };
  const cleanup = () => {
    if (disposed) return;
    disposed = true;recentReceipts.clear();surveySubject=null;activeForm?.close();stopPerformance();stopRanking();stopObligationScores();cleanupDosimetry();stopRegistrationWatch();stopResponseWatch();
    if(detailDialog?.open)detailDialog.close();
    showOwner('');
    showRecognition('');
    showEntryHeader(true);
    ownJoinedOn=undefined;
    showTenure();
    stopAuth();
    if (activeFunctionalMountCleanup === cleanup) activeFunctionalMountCleanup = null;
    root?.removeEventListener('click', onFunctionalClick);
    root?.removeEventListener('change', onSubjectChange);
  };
  activeFunctionalMountCleanup?.();
  activeFunctionalMountCleanup = cleanup;
  header?.querySelector('#functional-title')?.setAttribute('data-folder-state',operationalFolderState('funcional')||'');
  if(!operationalContentAllowed('funcional')&&operationalFolderState('funcional')==='inactive'){
    paint(renderOperationalFolderDirectory('funcional',{folderState:operationalFolderState,heading:!header}));
    return cleanup;
  }
  paint('<section class="functional-page"><p role="status">Confirmando o acesso individual em FK…</p></section>');
  try {
    const fkAuth=getFunctionalAuth();
    const connected=await waitWithTimeout(waitForGoogleProjectSession('FK',{isCurrent:current}),30000,'FK_AUTH_CLIENT_TIMEOUT');
    if(!connected){
      if(!current())return cleanup;
      const state=googleProjectAuth.snapshot().targets.FK;
      const sessionMissing=state?.status==='pending'&&(
        state.code==='AUTH_GOOGLE_SESSION_REQUIRED'||state.code==='AUTH_UID_MISMATCH'||(!state.code&&!fkAuth?.currentUser));
      if(sessionMissing){onSessionRequired();return cleanup;}
      paint('<section class="functional-page"><p role="status">O acesso individual ao Funcional está temporariamente indisponível.</p>'
        +'<button class="secondary-button" type="button" data-fk-retry>Tentar novamente</button></section>');
      cleanup.resume=()=>{if(current())onRetry();};
      root.querySelector('[data-fk-retry]')?.addEventListener('click',cleanup.resume);
      return cleanup;
    }
    if(fkAuth?.currentUser?.uid!==uid)throw new Error('FK_AUTH_UID_MISMATCH');
    if (!current()) return cleanup;
    if(!operationalContentAllowed('funcional')){
      if(operationalFolderState('funcional')==='inactive'){
        paint(renderOperationalFolderDirectory('funcional',{folderState:operationalFolderState,heading:!header}));
        return cleanup;
      }
      paint('<section class="functional-page"><p role="status">Confirmando a disponibilidade das pastas do Funcional…</p>'
        +'<button class="secondary-button" type="button" data-fk-retry>Tentar novamente</button></section>');
      cleanup.resume=()=>{if(current())onRetry();};
      root.querySelector('[data-fk-retry]')?.addEventListener('click',cleanup.resume);
      retryFunctionalFolderPolicy(uid);
      return cleanup;
    }
    stopAuth = onAuthStateChanged(fkAuth, user => {
      if (disposed || user?.uid === uid) return;
      paint('<section class="functional-page"><p role="status">Confirme sua sessão para consultar seu perfil funcional.</p></section>');
      cleanup();
    });
    paint('<section class="functional-page"><p role="status">Acesso confirmado. Carregando seu perfil funcional…</p></section>');
    const db = getFunctionalFirestore();
    if (!db) throw new Error('FK_FIRESTORE_UNAVAILABLE');
    // The first snapshot may not exist yet (rules reject reads of absent documents).
    const snapshot = rankingOnly?null:await waitWithTimeout(getDocFromServer(doc(db, 'functionalProfiles', uid)), 20000, 'FK_PROFILE_READ_TIMEOUT').catch(()=>null);
    if (!ownSession()) return cleanup;
    const profile = snapshot?.exists() ? snapshot.data() : null;
    if (profile && profile.uid !== uid) throw new Error('FK_PROFILE_UID_MISMATCH');
    ownSources={...(profile?.sources||{}),performance:ownPerformance};
    ownStatus=profile?'':'Preparando seu perfil funcional…';
    const selector=administrator?'<div class="functional-team"><button class="secondary-button" type="button" data-fk-team aria-expanded="false" aria-controls="fk-team-picker">Selecionar integrante da Equipe</button>'
      + '<div id="fk-team-picker" data-fk-picker hidden><label for="fk-team-subject">Integrante da Equipe</label>'
      + '<select id="fk-team-subject" data-fk-subject disabled><option value="">Meu perfil</option></select><p data-fk-team-status role="status"></p></div>'
      + (operationalContentAllowed(sourceFolders.dosimetry)?'<button class="secondary-button" type="button" data-fk-dose-admin>Atualizar histórico de dosimetria</button>':'')+'</div>':'';
    const shortcut=(id,html)=>html&&folderControls?folderControls.card(id,html):html;
    const activityButton=!participationBlocked(uid)&&(activityGroup||administrator)?'<button class="secondary-button" type="button" data-fk-activities>Desempenho em Atividades</button>':'';
    visibleSources=ownSources;
    showOwner(displayName||'Meu perfil');
    showRecognition(ownRecognition);
    paint('<div class="functional-intro-actions" data-fk-intro><button class="secondary-button" type="button" data-fk-open-topics data-progress-summary="functional-topics">Entrar nos tópicos funcionais</button></div>'
      + '<section class="functional-page" data-fk-topics hidden>'+shortcut('desempenho-atividades',activityButton)+selector+'<div data-fk-sources>' +sourceCards(administrator||effectiveMember&&!voluntaryParticipant(uid),responseStatuses,rankingOnly,forms,folderControls)+'</div>'
      + '<p class="functional-status" data-fk-refresh-status role="status">'+ownStatus+'</p>'
      + '</section><dialog class="functional-detail" id="fk-detail" aria-labelledby="fk-detail-title">'
      + '<header><span class="functional-detail-icon" data-fk-detail-icon></span><h2 id="fk-detail-title" tabindex="-1" autofocus></h2><p data-ranking-person-name data-member-name hidden></p></header>'
      + '<div class="functional-detail-body" data-fk-detail-body></div>'
      + '<footer><form method="dialog"><button class="functional-detail-back" type="submit">Voltar</button></form></footer></dialog>');
    detailDialog=root.querySelector('#fk-detail');
    detailDialog?.addEventListener('close',()=>{
      if(detailDialog.open)return;
      resultRequest++;evaluationRevision++;cleanupDosimetry();cleanupDosimetry=()=>{};
      stopRanking();stopRanking=()=>{};stopPerformance();stopPerformance=()=>{};
      stopObligationScores();stopObligationScores=()=>{};
      scorecard=null;scorecardFailed=false;
      performanceEntries=null;entriesFailed=false;loadingPerformancePages=false;
      contributions=null;contributionsFailed=false;contributionsLoading=false;
      stopRegistrationWatch();stopRegistrationWatch=()=>{};
      const key=openSource;
      if(directEntry&&ownSession()&&!detailTransition)onReturnToGovernance();
      const returnToActivities=key==='performance'&&performanceView==='activities'||key==='ranking';
      openSource='';
      performanceView='total';
      detailDialog.classList.remove('functional-ranking-chooser','functional-ranking-list','functional-ranking-person','functional-activity-banner');
      detailDialog.querySelector('#fk-detail-title').removeAttribute('data-fk-ranking-title');
      detailDialog.querySelector('[data-fk-detail-body]').replaceChildren();
      if(key&&ownSession())root.querySelector(returnToActivities?'[data-fk-activities]':'[data-fk-source="'+key+'"]')?.focus({preventScroll:true});
    });
    root.addEventListener('click', onFunctionalClick);
    detailDialog?.addEventListener('change',event=>{
      if(ownSession()&&event.target.matches('[data-fk-year]'))void fetchResult(Number(event.target.value));
    });
    if(administrator)root.addEventListener('change', onSubjectChange);
    const folderAccess=()=>Object.fromEntries(Object.keys(sourceFolders).map(key=>{
      const id=(rankingOnly&&forms[key]?.folder)||sourceFolders[key];
      return [key,{allowed:operationalContentAllowed(id),state:operationalFolderState(id),
        formAllowed:formAvailable(key)}];
    }));
    let folders=folderAccess();
    const shortcuts=()=>['funcional','desempenho-atividades'].map(operationalFolderState).join('/');
    const shortcutStates=shortcuts();
    cleanup.updateFunctionalView=()=>{
      if(!ownSession()||!isScopeCurrent()||!detailDialog?.isConnected||!operationalContentAllowed('funcional'))return false;
      if(folderControls&&shortcuts()!==shortcutStates)return false;
      if(folderControls?.admin()&&[...root.querySelectorAll('[data-folder-switch]')].some(button=>folderControls.stale(button)))return false;
      const next=folderAccess();
      const active=openSource==='ranking'?'performance':openSource;
      if(folderControls&&folders[active]?.state!==next[active]?.state)return false;
      if(folderControls&&detailDialog.open&&detailDialog.querySelector('[data-fk-survey-receipts][data-rendered]')&&
        functionalResponseTopics.some(key=>folders[key]?.state!==next[key]?.state))return false;
      if(folders[active]?.allowed!==next[active]?.allowed){
        if(!rankingOnly||openSource!=='ranking'||next.performance.allowed)return false;
        // A revoked ranking must disappear immediately without resetting the topics.
        resultRequest++;stopRanking();stopRanking=()=>{};
        detailDialog.classList.remove('functional-ranking-chooser','functional-ranking-list','functional-ranking-person','functional-activity-banner');
        detailDialog.querySelector('#fk-detail-title').removeAttribute('data-fk-ranking-title');
        openActivities();
      }
      if(activeForm&&(folders[activeForm.key].allowed!==next[activeForm.key].allowed||
        !rankingOnly&&!next[activeForm.key].formAllowed))activeForm.close();
      if(!rankingOnly&&detailDialog.open){
        const button=detailDialog.querySelector('[data-fk-edit-own]');
        if(button)button.hidden=!next[active]?.formAllowed;
      }
      if(Object.keys(next).some(key=>folders[key].allowed!==next[key].allowed||folders[key].state!==next[key].state)){
        renderSourceCards();
      }
      folders=next;
      return true;
    };
    // This endpoint generates the first FK profile. Its current sources are
    // placeholders, while the individual panels consult the authoritative data.
    if(rankingOnly){
      const status=root.querySelector('[data-fk-refresh-status]');
      if(status)status.textContent='';
      if(directEntry){
        openTopics();
        if(entryPanel==='dosimetry')openSourcePanel('dosimetry');
        else openActivities();
      }
      return cleanup;
    }
    if(entryPanel==='activities'&&!participationBlocked(uid)&&operationalContentAllowed('desempenho-atividades')){
      openTopics();openActivities();
    }
    if(!profile&&(!folderControls||folderControls.automatic('funcional')))void prepareOverview();
    void waitWithTimeout(getDocFromServer(doc(db,'functionalRecognition',uid)),10000,'FK_RECOGNITION_TIMEOUT')
      .then(snapshot=>{
        if(!ownSession()||!snapshot.exists())return;
        const entry=snapshot.data();
        if(entry.uid!==uid)return;
        if(typeof entry.message==='string'&&entry.message.trim())ownRecognition=entry.message;
        ownJoinedOn=entry.teamJoinedOn;
        if(!selection)showRecognition(ownRecognition);
        showTenure();
      }).catch(()=>{});
  } catch {
    if (activeFunctionalMountCleanup === cleanup) activeFunctionalMountCleanup = null;
    paint('<section class="functional-page"><p class="empty-state" role="status">Não foi possível confirmar sua autorização em FA e abrir seu perfil individual em FK. Tente novamente mais tarde.</p></section>');
  }
  return cleanup;

  async function prepareOverview() {
    let refreshFailed=false;
    try {
      const profile=await refreshFunctionalOverview({faAuth,uid,isCurrent:ownSession});
      if(!ownSession())return;
      if(profile?.uid!==uid)throw new Error('FK_PROFILE_UID_MISMATCH');
      ownSources={...(profile.sources||{}),performance:ownPerformance};
    } catch {refreshFailed=true;}
    if(!ownSession())return;
    ownStatus=refreshFailed?'As fontes não puderam ser atualizadas agora. Os últimos dados disponíveis permanecem exibidos.':'';
    if(!selection)renderOverview(ownSources,ownStatus);
  }

  function renderSourceCards() {
    const host=root.querySelector('[data-fk-sources]');
    if(host){
      const focused = host.ownerDocument?.activeElement?.dataset.fkSource;
      host.innerHTML=visibleSources?sourceCards(!voluntaryParticipant(selection||uid)&&(administrator||effectiveMember||Boolean(selection)),responseStatuses,rankingOnly,forms,folderControls,!selection&&ownSession()?answerable:null):'';
      if(focused)host.querySelector('[data-fk-source="'+focused+'"]')?.focus({preventScroll:true});
    }
  }

  function renderOverview(sources,statusText) {
    visibleSources=sources;
    renderSourceCards();
    const status=root.querySelector('[data-fk-refresh-status]');
    if(status)status.textContent=statusText;
    if(detailDialog?.open){
      if(Object.hasOwn(sourceFolders,openSource)&&!hasSource(openSource))detailDialog.close();
      else if(openSource==='performance')renderSourceDetail();
    }
  }

  function hasSource(key) {
    if(rankingOnly)return Boolean(visibleSources)&&key==='dosimetry';
    return visibleSources&&Object.hasOwn(sourceFolders,key)&&(key!=='performance'||!voluntaryParticipant(selection||uid)&&(administrator||effectiveMember||Boolean(selection)))&&
      (key!=='functionalAssessment'||canOpenFunctionalAssessment());
  }

  function canOpenFunctionalAssessment() {
    if(voluntaryParticipant(selection||uid))return false;
    if(administrator&&!selection&&!rankingOnly)return true;
    const group=selection?roster.find(member=>member.uid===selection)?.group:activityGroup;
    return !rankingOnly&&group==='team'||group==='substitute'&&(evaluationEnabled||administrator&&!rankingOnly);
  }

  function renderSourceDetail(){
    if(!operationalContentAllowed(sourceFolders[openSource])){
      detailDialog.querySelector('[data-fk-detail-body]').innerHTML=renderOperationalFolderDirectory(sourceFolders[openSource],{folderState:operationalFolderState,heading:false});
      return;
    }
    const value=performanceView==='total'?(rankedPerformance??{state:'UNREAD'}):(visibleSources.performance??{state:'PREPARING'});
    const body=detailDialog.querySelector('[data-fk-detail-body]');
    const base=value.state==='READY'?value.data:null;
    const subjectName=selection?roster.find(member=>member.uid===selection)?.name:displayName||'Meu perfil';
    if(administrator&&!selection&&!effectiveMember){
      body.innerHTML='<p>Selecione um integrante da Equipe para consultar seu desempenho.</p>'+
        '<button class="secondary-button" type="button" data-fk-choose-subject>Selecionar integrante da Equipe</button>';
      return;
    }
    const subjectGroup=selection?roster.find(member=>member.uid===selection)?.group:activityGroup;
    if(performanceView==='activities'&&subjectGroup!=='team'){
      body.innerHTML='<p>Selecione um integrante efetivo para consultar o extrato de atividades neste perfil.</p>'+
        '<button class="secondary-button" type="button" data-fk-choose-subject>Selecionar integrante da Equipe</button>';
      return;
    }
    if(performanceView==='total'){
      if(!selection&&ownSession())onPersonalPerformance(base&&!functionalOnly(uid)
        &&base.confirmedForAdvisor?{points:base.points,maximum:base.maximum}:null);
      body.innerHTML=renderFunctionalTotalPerformance({
        functionalOnly: functionalOnly(selection||uid),activityPercentage:base?.percentage,activityGroup:subjectGroup,
        activityPoints:base?.points,activityMaximum:base?.maximum,
        functionalPercentage:evaluationPercentage,
        activityReference:base?formatDisplayDateTime(base.updatedAt)+' · Próxima prevista: '+formatDisplayDateTime(nextPublication()):'',
        activityState:value.state==='UNREAD'?'loading':value.state==='UNAVAILABLE'?'unavailable':'pending',
        canOpenFunctional:canOpenFunctionalAssessment(),
        subjectName
      });
      return;
    }
    const needsMerge=Array.isArray(base?.obligationCredits);
    let summary;
    try{summary=scorecard?.calculate(needsMerge?base:null);}
    catch{scorecardFailed=true;}
    const status=base?'':'<p role="status">'+(
        value.state==='UNREAD'?'Carregando pontuação consolidada…':
        value.state==='UNAVAILABLE'?'A pontuação consolidada ainda não pôde ser confirmada. Reabra o painel para tentar novamente.':
        'Aguardando a consolidação dos pontos de FB, FC, FE, FG e FJ.')+'</p>';
    const topicContributions=(contributions?.rows??[]).map(row=>({...row,topic:contributionActivitySource(row.source,row.title)}))
      .filter(row=>['OCCURRENCE_ANALYSIS','INDICATORS','TRAINING'].includes(row.topic));
    const mandatory=new Map(),obligations=[];
    for(const [key,row] of summary?.activities??[]){
      if(obligationScoreTopic(row)==='MONTHLY')mandatory.set(key,row);
      else obligations.push(row);
    }
    const canRenderDetails=base&&(!needsMerge||summary||scorecardFailed&&!base.centralScoringFrom);
    const details=canRenderDetails&&performanceEntries?.updatedAt===base.updatedAt?performanceEntries:null;
    let activities=renderFunctionalPerformanceDetails(details??{sections:[]},summary?.replacedCredits,{
      available:!!details,topicContributions,obligations
    });
    if(canRenderDetails&&!details){
      activities+='<p role="status">'+(entriesFailed?'O extrato de atividades está indisponível no momento.':'Carregando atividades pontuadas…')+'</p>';
      if(entriesFailed)activities+='<button type="button" class="secondary-button" data-performance-history>Tentar carregar o extrato</button>';
    }
    const reviewTopic=(source,color)=>{
      const rows=(contributions?.rows??[]).filter(row=>contributionActivitySource(row.source,row.title)===source);
      const shortcut=source==='ADMINISTRATIVE_ADJUSTMENT'&&administrator?
        '<p><a href="#/fi-control/pontuacao/ajuste">Lançar ajuste na Central de Pontuação</a></p>':'';
      return renderScoreTopic(scoreActivityCard(source),rows,shortcut+renderScoreHistory(rows),color,{available:!!contributions});
    };
    const reviews=reviewTopic('QUIZ',4)+reviewTopic('CLINICAL_EDUCATION',1)+reviewTopic('CONTRIBUTION',3)+reviewTopic('ADMINISTRATIVE_ADJUSTMENT',2);
    const reviewsStatus=contributions?'':contributionsFailed?'<p role="status">Histórico das contribuições indisponível no momento.</p>'+
        '<button type="button" class="secondary-button" data-contribution-history>Tentar carregar o histórico</button>'
        :'<p role="status">Carregando o histórico das contribuições…</p>';
    body.innerHTML='<div class="functional-performance-actions">'+
      '<p class="functional-activity-owner"><strong>'+escapeHtml(subjectName)+'</strong></p>'+
      status+activities+(summary?scorecard.render(mandatory):renderScoreTopic(scoreActivityCard('MONTHLY'),[],
        scorecardFailed?'<p>As atividades obrigatórias estão indisponíveis no momento.</p>':'',5,{available:false}))+
      reviews+reviewsStatus+
      (activityGroup?'<button type="button" class="secondary-button" data-fk-ranking>Consultar atividades por grupo</button>':'')+'</div>';
    const retryContributions=body.querySelector('[data-contribution-history]');
    if(retryContributions)retryContributions.onclick=()=>void openContributionHistory();
    const retryEntries=body.querySelector('[data-performance-history]');
    if(retryEntries)retryEntries.onclick=()=>void openPerformanceEntries();
  }

  async function openContributionHistory(){
    if(contributionsLoading)return;
    const selected=selection,subjectUid=selected||uid,ticket=resultRequest;
    const current=()=>ownSession()&&detailDialog.open&&openSource==='performance'&&performanceView==='activities'&&ticket===resultRequest&&selection===selected&&operationalContentAllowed(sourceFolders.performance);
    contributionsLoading=true;
    contributionsFailed=false;
    try{
      const {readContributionHistory}=await import('./functional-contribution-scores.js');
      if(!current())return;
      const first=await readContributionHistory(subjectUid);
      if(!current())return;
      const rows=[...first.rows];
      let cursor=first.next;
      while(cursor&&current()){
        const page=await readContributionHistory(subjectUid,cursor);
        if(page.next?.id===cursor.id)throw Error('FK_CONTRIBUTION_CURSOR');
        rows.push(...page.rows);
        cursor=page.next;
      }
      if(!current())return;
      if(Math.round(rows.reduce((sum,row)=>sum+row.points,0)*100)!==Math.round(first.total*100))
        throw Error('FK_CONTRIBUTION_TOTAL_CHANGED');
      contributions={rows};
    }catch{
      if(current())contributionsFailed=true;
    }finally{
      if(current()){
        contributionsLoading=false;
        renderSourceDetail();
      }
    }
  }

  // The leaderboard and the activity percentage share the same group totals.
  // Session-local only. Never cache a statement or reuse a result after the next slot.

  function nextPublication(now=Date.now()){
    const midnight=Math.floor(now/86400000)*86400000;
    return [3,15,21,27].map(hour=>midnight+(hour*60+30)*60000).find(t=>t>now);
  }
  async function readGroupRanking(group,isCurrent,signal,{force=false,bypass=false}={}){
    const viewer=faAuth.currentUser,fkViewer=getFunctionalAuth().currentUser;
    const active=()=>!signal.aborted&&isCurrent()&&viewer===faAuth.currentUser&&fkViewer===getFunctionalAuth()?.currentUser;
    if(!active())throw Error('FK_SESSION_CHANGED');
    const cached=fixedGroups.get(group);
    if(!bypass&&cached&&cached.viewer===viewer&&cached.fkViewer===fkViewer&&cached.expires>Date.now())return cached.value;
    const native=await readFunctionalActivityRanking({faAuth,uid,group,isCurrent:active,fast:!force,fixed:true,signal});
    if(!active())throw Error('FK_SESSION_CHANGED');
    if(native.code==='FK_FIXED'){
      const value={native};
      const now=Date.now(),next=nextPublication(now);
      const prior=nextPublication(native.confirmedAt);
      const expires=Math.min(next,now+(prior<=now?60000:600000));
      fixedGroups.set(group,{value,viewer,fkViewer,expires});
      return value;
    }
    legacyGroups.add(group);
    // Compatibility with an older ranking provider during a rolling update.
    const {fiControlRequest}=await import('./fi-control-client.js');
    const ff=await fiControlRequest('activity.read',{history:'ranking',group},uid,{signal});
    if(!active()||!Array.isArray(ff?.people))throw Error('FK_ACTIVITY_UNAVAILABLE');
    return {native,ff};
  }

  function watchActivityPercentage(group,retry){
    if(functionalOnly(selection||uid)){rankedPerformance=null;renderSourceDetail();return;}
    const selected=selection,subjectUid=selected||uid,ticket=resultRequest;
    let stopped=false,reading,unsubscribe,latest=0;
    const current=()=>!stopped&&ownSession()&&detailDialog.open&&openSource==='performance'&&
      performanceView==='total'&&ticket===resultRequest&&selection===selected&&hasSource('performance')&&
      operationalContentAllowed(sourceFolders.performance);
    stopPerformance=()=>{
      stopped=true;reading?.abort();unsubscribe?.();rankedPerformance=null;
    };
    async function load(force){
      if(!current())return;
      reading?.abort();
      const controller=new AbortController();
      reading=controller;
      const active=()=>current()&&reading===controller&&!controller.signal.aborted;
      if(rankedPerformance?.state!=='UNREAD'){
        const repaint=retry||!!rankedPerformance;
        rankedPerformance={state:'UNREAD'};
        if(repaint)renderSourceDetail();
      }
      try{
        const {native,ff}=await waitWithTimeout(
          readGroupRanking(group,active,controller.signal,{force:true,bypass:!!force}),30000,'FK_ACTIVITY_TIMEOUT',controller.signal);
        if(!active())return;
        if(subjectUid!==uid&&(!administrator||native.canInspectAllActivityScores!==true))throw Error('FK_TEAM_ACCESS_DENIED');
        const data=activityFromRanking(native,group,subjectUid,native.fixed??rankGroup(native,ff,group));
        if(!data||data.updatedAt<latest){
          if(data&&!force)return void load(true);
          throw Error('FK_ACTIVITY_UNAVAILABLE');
        }
        latest=data.updatedAt;
        if(native.code==='FK_FIXED'){
          unsubscribe?.();
          const timer=setTimeout(()=>{if(current())void load(true);},nextPublication()-Date.now()+90000);
          unsubscribe=()=>clearTimeout(timer);
        }
        rankedPerformance={state:'READY',data:{...data,confirmedForAdvisor:!native.refreshNeeded&&!['error','waiting'].includes(native.rankingMonitor?.stage)}};
      }catch{
        if(!active())return;
        rankedPerformance={state:'UNAVAILABLE'};
      }finally{controller.abort();}
      renderSourceDetail();
    }
    void load(retry);
  }

  function watchPerformance(group,retry=false){
    if(performanceView==='total')return watchActivityPercentage(group,retry);
    if(group!=='team')return;
    const selected=selection,subjectUid=selected||uid,ticket=resultRequest;
    let confirmed=false,stopped=false,unsubscribe;
    function publish(source){
      clearTimeout(timeout);
      if(stopped||!ownSession()||!detailDialog.open||openSource!=='performance'||ticket!==resultRequest||selection!==selected||
         !hasSource('performance')||!operationalContentAllowed(sourceFolders.performance))return;
      const previous=visibleSources.performance;
      if(confirmed&&source.state===previous?.state&&source.data?.updatedAt===previous?.data?.updatedAt)return;
      confirmed=true;
      performanceRevision++;
      visibleSources.performance=source;
      if(!selected){ownPerformance=source;ownSources.performance=source;}
      performanceEntries=null;entriesFailed=false;loadingPerformancePages=false;
      renderSourceDetail();
      if(source.data)void openPerformanceEntries();
    }
    const unavailable=()=>publish({state:'UNAVAILABLE'});
    const timeout=setTimeout(unavailable,10000);
    stopPerformance=()=>{stopped=true;clearTimeout(timeout);unsubscribe?.();};
    try{
      if(folderControls&&(!folderControls.automatic(sourceFolders.performance)||!folderControls.automatic('desempenho-atividades'))){
        void getDocFromServer(doc(getFunctionalFirestore(),'functionalPerformance',subjectUid))
          .then(snapshot=>publish(performanceSource(snapshot.data(),subjectUid)),unavailable);
        return;
      }
      unsubscribe=onSnapshot(doc(getFunctionalFirestore(),'functionalPerformance',subjectUid),{includeMetadataChanges:true},snapshot=>{
        if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
        publish(performanceSource(snapshot.data(),subjectUid));
      },unavailable);
    }catch{unavailable();}
  }

  async function openPerformanceEntries(){
    if(loadingPerformancePages)return;
    const selected=selection,subjectUid=selected||uid,ticket=resultRequest,revision=performanceRevision;
    const current=()=>revision===performanceRevision&&ownSession()&&detailDialog.open&&openSource==='performance'&&performanceView==='activities'&&ticket===resultRequest&&selection===selected&&operationalContentAllowed(sourceFolders.performance);
    const db=getFunctionalFirestore();
    async function readScore(){
      const ref=doc(db,'functionalPerformance',subjectUid);
      const result=await waitWithTimeout(getDocFromServer(ref),10000,'FK_PERFORMANCE_TIMEOUT').catch(()=>null);
      const source=result?performanceSource(result.exists()?result.data():null,subjectUid):{state:'UNAVAILABLE'};
      if(current()){
        visibleSources.performance=source;
        if(!selected){ownPerformance=source;ownSources.performance=source;}
        renderSourceDetail();
      }
      return source.data;
    }
    async function readDetail(){
      const snapshot=await getDocFromServer(doc(db,'functionalPerformanceDetails',subjectUid)).catch(()=>null);
      const detail=snapshot?.exists()?snapshot.data():null;
      if(detail?.uid!==subjectUid||!Number.isSafeInteger(detail.updatedAt)||!Array.isArray(detail.sections)||
        detail.pageCount!==undefined&&(!Number.isInteger(detail.pageCount)||detail.pageCount<1||detail.pageCount>100))
        return null;
      return detail;
    }
    loadingPerformancePages=true;
    try{
      let score=visibleSources?.performance?.data;
      if(!score)return;
      let detail=await readDetail();
      if(!current())return;
      if(!detail)throw Error('FK_PERFORMANCE_DETAIL_INVALID');
      if(score?.updatedAt>detail.updatedAt)detail=await readDetail();
      else if(score?.updatedAt!==detail.updatedAt)score=await readScore();
      if(!current())return;
      if(!detail||score?.updatedAt!==detail.updatedAt)throw Error('FK_PERFORMANCE_DETAIL_OUTDATED');
      for(let offset=0;offset<(detail.pageCount??0)&&current();offset+=8){
        const batch=await Promise.all(Array.from({length:Math.min(8,detail.pageCount-offset)},(_,index)=>
          getDocFromServer(doc(db,'functionalPerformanceDetails',subjectUid,'pages',detail.updatedAt+'-'+(offset+index)))));
        if(!current())return;
        for(const document of batch){
          const page=document.exists()?document.data():null;
          const section=detail.sections.find(row=>row.source===page?.source);
          if(page?.uid!==subjectUid||page.updatedAt!==detail.updatedAt||!section||!Array.isArray(page.entries)||!Array.isArray(section.entries))
            throw Error('FK_PERFORMANCE_DETAIL_INVALID');
          section.entries.push(...page.entries);
        }
      }
      if(!current())return;
      performanceEntries=detail;
      entriesFailed=false;
    }catch{
      if(current())entriesFailed=true;
    }finally{
      if(current()){
        loadingPerformancePages=false;
        renderSourceDetail();
      }
    }
  }

  async function openObligationScores(){
    if(!hasSource('performance'))return;
    const subjectUid=selection,ticket=resultRequest;
    const current=()=>ownSession()&&detailDialog.open&&openSource==='performance'&&performanceView==='activities'&&ticket===resultRequest&&selection===subjectUid&&operationalContentAllowed(sourceFolders.performance);
    let request;
    try{
      const {functionalObligationScorecard,renderFunctionalObligationScores}=await import('./functional-obligation-scores.js');
      if(!current())return;
      request=functionalObligationScorecard({uid,subjectUid,isCurrent:current});
      stopObligationScores=request.dispose;
      const calculate=await request.load();
      if(current())scorecard={calculate,render:renderFunctionalObligationScores};
    }catch{
      if(current())scorecardFailed=true;
    }finally{
      request?.dispose();
      if(current())renderSourceDetail();
    }
  }

  async function fetchResult(year,{refresh=false}={}) {
    if(refresh&&detailDialog.querySelector('[data-admin-professional]'))return;
    const key=openSource, ticket=++resultRequest,subjectUid=selection||uid;
    const current=()=>ownSession()&&operationalContentAllowed(sourceFolders[key])&&detailDialog.open&&openSource===key&&resultRequest===ticket&&(selection||uid)===subjectUid;
    const body=detailDialog.querySelector('[data-fk-detail-body]');
    const output=body.querySelector('[data-fk-result]');
    if(!output)return;
    if(!refresh)output.textContent='Consultando…';
    try{
      const result=await loadFunctionalResult({key,year,uid,subjectUid,administrator,faAuth,isCurrent:current});
      if(current()){
        const markup=renderFunctionalResult(key,result);
        if(output.innerHTML!==markup)output.innerHTML=markup;
        if(key==='professionalRegistration'&&administrator&&subjectUid!==uid&&result.record&&result.canAdminEdit){
          const {mountProfessionalEditor}=await import('./admin-professional-editor.js');
          if(current())mountProfessionalEditor(output,{uid,record:result.record,current,reload:()=>fetchResult(year)});
        }
      }
    }catch(error){
      if(!current())return;
      if(error?.code?.endsWith('_FOLDER_DISABLED')){
        detailDialog.querySelector('#fk-detail-title').setAttribute('data-folder-state','inactive');
        output.textContent='';
      }else if(!refresh||[401,403].includes(error?.status))output.textContent='Não foi possível confirmar o resultado agora. Feche e reabra o painel para tentar novamente.';
    }
  }

  function showOwner(name,group=activityGroup) {
    if(!owner)return;
    owner.textContent=name;
    owner.setAttribute('data-member-name','');
    owner.setAttribute('data-member-group',group||'');
    owner.hidden=!name;
  }

  function showRecognition(message) {
    if(!recognition)return;
    recognition.textContent=message||'';
    recognition.hidden=!message;
  }

  function showTenure() {
    if(!tenure||!duration)return;
    const elapsed=formatCalendarDuration(ownJoinedOn);
    duration.textContent=elapsed;
    tenure.hidden=!elapsed;
  }

  function showEntryHeader(show) {
    if(header)header.hidden=!show;
    if(topicsTitle)topicsTitle.hidden=show;
    functionalDialog?.setAttribute('aria-labelledby',show?'functional-title':'fk-topics-title');
  }

  function renderAssessment(markup) {
    const questionnaireLink=evaluationEnabled&&personalAccount&&!selection&&activityGroup==='team'
      ? '<p><a class="secondary-button" href="#/functional-evaluation">Abrir questionários</a></p>' : '';
    detailDialog.querySelector('[data-fk-detail-body]').innerHTML=markup+questionnaireLink;
  }

  async function readEvaluationScore(subjectUid, source) {
    if(!evaluationEnabled||voluntaryParticipant(subjectUid))return;
    const revision=++evaluationRevision;
    const isCurrent=()=>ownSession()&&detailDialog.open&&openSource===source&&
      revision===evaluationRevision&&(selection||uid)===subjectUid;
    try {
      const result=await requestFunctionalEvaluation({faAuth,uid,input:{operation:'RESULT',subjectUid},isCurrent});
      if(!isCurrent())return;
      evaluationPercentage=result.uid===subjectUid?normalizePercentage(result.percentage):null;
    } catch {
      if(!isCurrent())return;
      evaluationUnavailable=true;
    }
    if(source==='functionalAssessment'){
      renderAssessment(renderFunctionalEvaluationScore(evaluationPercentage,evaluationUnavailable));
    }else renderSourceDetail();
  }

  function openTopics() {
    const intro=root.querySelector('[data-fk-intro]');
    const topics=root.querySelector('[data-fk-topics]');
    if(!intro||!topics)return;
    intro.hidden=true;
    topics.hidden=false;
    showEntryHeader(false);
    topicsTitle?.focus({preventScroll:true});
    if(!rankingOnly&&!topicsOpened){
      topicsOpened=true;
      stopResponseWatch=watchRegistrationChanges(refreshResponseStatuses,{
        isCurrent:ownSession,document:root.ownerDocument,intervalMs:0
      });
      void refreshResponseStatuses();
    }
  }

  async function refreshResponseStatuses() {
    if(!topicsOpened||!visibleSources||!ownSession())return;
    const revision=++responseRevision,subjectUid=selection||uid;
    answerable.clear();
    recentReceipts.clear();
    const subjectGroup=selection?roster.find(member=>member.uid===selection)?.group:activityGroup;
    const current=()=>ownSession()&&revision===responseRevision&&(selection||uid)===subjectUid;
    await Promise.all(functionalResponseTopics.map(async key=>{
      const isCurrent=()=>current()&&responseStatusAllowed(key)&&(!folderControls||folderControls.automatic('funcional')&&folderControls.automatic(sourceFolders[key]));
      if(!isCurrent())return;
      let status='';
      try{
        const onReceipt=receipt=>{
          if(isCurrent()&&receipt.status)recentReceipts.set(receiptKey(subjectUid,subjectGroup,key),{receipt,until:Date.now()+receiptReuseMs});
        };
        let open=true;
        status=await waitWithTimeout(loadFunctionalResponseStatus({key,uid,subjectUid,subjectGroup,administrator,faAuth,isCurrent,onReceipt,onAvailability:value=>{open=value;}}),20000,'FK_RESPONSE_STATUS_TIMEOUT')||'';
        if(isCurrent()&&open&&subjectUid===uid&&formAvailable(key))answerable.add(key);
      }catch{/* Leave the status neutral if the source could not be checked. */}
      if(!isCurrent())return;
      responseStatuses[key]=status;
      const card=root.querySelector('[data-fk-source="'+key+'"]');
      const badge=card?.querySelector('.functional-response-status');
      if(badge){
        if(status)delete card.dataset.progressColor;
        card.dataset.responseStatus=status;
        badge.textContent=responseStatusLabels[status]||'';
        badge.classList.toggle('sr-only',status==='complete');
        badge.hidden=!status;
      }
    }));
    // Keep completed (green) activities last even after asynchronous status updates.
    if(current()&&visibleSources){
      renderSourceCards();
      if(!selection){
        const states=functionalResponseTopics.filter(key=>root.querySelector('[data-fk-source="'+key+'"]'))
          .map(key=>responseStatuses[key]);
        const topics=root.querySelector('[data-fk-open-topics]');
        if(topics?.dataset&&states.length){
          topics.dataset.progressSource='functional-topics';
          topics.dataset.progressColor=states.every(s=>s==='complete')?'green':states.some(s=>s==='complete'||s==='incomplete')?'yellow':'red';
        }
      }
    }
  }

  async function openTeamPicker(button) {
    const picker=root.querySelector('[data-fk-picker]');
    if(!picker)return;
    picker.hidden=!picker.hidden;
    button.setAttribute('aria-expanded',String(!picker.hidden));
    if(picker.hidden)return;
    const select=picker.querySelector('[data-fk-subject]');
    const status=picker.querySelector('[data-fk-team-status]');
    if(!select.disabled){select.focus();return;}
    if(loadingRoster)return;
    loadingRoster=true;
    status.textContent='Carregando integrantes…';
    try {
      const members=await listFunctionalTeam();
      if(!ownSession())return;
      roster=members;
      const groups=Object.entries({team:'Efetivos',resident:'Residentes',substitute:'Substitutos'});
      select.innerHTML='<option value="">Meu perfil</option>'+groups.map(([group,label])=>{
        const members=roster.filter(member=>member.group===group).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
        return members.length?'<optgroup label="'+label+'" data-member-group="'+group+'">'+members.map(member=>
          '<option value="'+escapeHtml(member.uid)+'">'+escapeHtml(member.name)+'</option>').join('')+'</optgroup>':'';
      }).join('');
      select.disabled=false;
      status.textContent=roster.length?'':'Nenhum integrante ativo da Equipe foi encontrado.';
      if(!picker.hidden)select.focus();
    } catch {
      if(ownSession())status.textContent='Não foi possível carregar a Equipe. Feche e abra a seleção para tentar novamente.';
    } finally {loadingRoster=false;}
  }

  function onSubjectChange(event) {
    if(event.target.matches('[data-fk-subject]')&&administrator&&ownSession())return selectSubject(event.target.value);
  }

  async function selectSubject(value) {
    const member=roster.find(row=>row.uid===value);
    if(value&&!member)return;
    const revision=++subjectRevision;
    responseRevision++;
    responseStatuses={};
    selection=value;
    if(detailDialog?.open)detailDialog.close();
    activeForm?.close();
    showOwner(member?.name||displayName||'Meu perfil',member?.group||activityGroup);
    const pickerButton=root.querySelector('[data-fk-team]');
    if(pickerButton){
      pickerButton.textContent=member?member.name+' · Trocar integrante':'Selecionar integrante da Equipe';
      pickerButton.setAttribute('data-member-name','');
      pickerButton.setAttribute('data-member-group',member?.group||'');
    }
    showRecognition(member?'':ownRecognition);
    if(!member){renderOverview(ownSources,ownStatus);void refreshResponseStatuses();return;}
    renderOverview(null,'Carregando perfil funcional…');
    const isSelected=()=>ownSession()&&revision===subjectRevision;
    try {
      const {snapshot:profile,recognition,performance}=await readFunctionalTeamOverview({faAuth,uid,subjectUid:member.uid,isCurrent:isSelected});
      if(!isSelected())return;
      showRecognition(recognition);
      renderOverview({...profile?.sources,performance:performanceSource(performance,member.uid,member.group)},'');
      void refreshResponseStatuses();
    } catch (error) {
      if(!isSelected())return;
      renderOverview(null,error?.message==='FK_TEAM_ACCESS_DENIED'
        ?'O acesso a este perfil não foi autorizado.'
        :'Não foi possível carregar este perfil agora. Troque a seleção e volte a este integrante para tentar novamente.');
    }
  }

  function switchDetail(open) {
    if(!ownSession()||!detailDialog||detailTransition)return;
    if(detailDialog.open){
      detailTransition=true;
      detailDialog.addEventListener('close',()=>{detailTransition=false;if(ownSession())open();},{once:true});
      detailDialog.close();
    }else open();
  }

  function openPerformanceView(view) {
    if(!ownSession()||!detailDialog||detailDialog.open||!hasSource('performance'))return;
    openSource='performance';
    performanceView=view;
    if(view==='activities')detailDialog.classList.add('functional-activity-banner');
    evaluationPercentage=null;evaluationUnavailable=false;
    const title=detailDialog.querySelector('#fk-detail-title');
    title.textContent=view==='activities'?'Desempenho em Atividades':sourceLabels.performance;
    title.setAttribute('data-folder-state',operationalFolderState(sourceFolders.performance)||'');
    detailDialog.querySelector('[data-fk-detail-icon]').innerHTML=sourceIcon('performance');
    renderSourceDetail();
    detailDialog.showModal();
    const group=selection?roster.find(member=>member.uid===selection)?.group:activityGroup;
    if(!operationalContentAllowed(sourceFolders.performance))return;
    if(view==='total'&&!selection&&administrator&&!effectiveMember)return;
    if(view==='total'&&['team','substitute'].includes(group))void readEvaluationScore(selection||uid,'performance');
    watchPerformance(group);
    if(view==='total'||group!=='team')return;
    if(view==='activities'){
      void openObligationScores();
      void openContributionHistory();
    }
  }

  function toggleParticipation(topic){
    const panel=topic.parentElement?.nextElementSibling;
    const host=panel?.querySelector?.('[data-fk-survey-receipts]');
    if(!host)return;
    if(panel.hidden){host.replaceChildren();delete host.dataset.rendered;return;}
    const subjectUid=selection||uid,ticket=resultRequest;
    const subject=openSource==='ranking'?surveySubject:openSource==='performance'&&performanceView==='activities'?{
      uid:subjectUid,group:selection?roster.find(member=>member.uid===selection)?.group:activityGroup,
      current:()=>ticket===resultRequest&&(selection||uid)===subjectUid&&(subjectUid===uid||administrator)
    }:null;
    if(!subject)return;
    const current=()=>ownSession()&&detailDialog.open&&host.isConnected&&!panel.hidden&&subject.current();
    const allowed=key=>!folderControls||['funcional','desempenho-atividades',sourceFolders.performance,sourceFolders[key]].every(folderControls.automatic);
    void showSurveyParticipation(host,{current,allowed,administrator,async read(key,isCurrent){
      const id=receiptKey(subject.uid,subject.group,key),cached=recentReceipts.get(id);
      if(cached&&cached.until>Date.now())return cached.receipt;
      let receipt;
      const status=await waitWithTimeout(loadFunctionalResponseStatus({key,uid,subjectUid:subject.uid,
        subjectGroup:subject.group,administrator,faAuth,isCurrent,onReceipt:value=>{receipt=value;}}),20000,'FK_RESPONSE_STATUS_TIMEOUT');
      if(status&&isCurrent()){
        receipt??={status};
        recentReceipts.set(id,{receipt,until:Date.now()+receiptReuseMs});
      }
      return receipt;
    }});
  }

  function openActivities() {
    if(participationBlocked(uid))return;
    if(rankingOnly&&!operationalContentAllowed(sourceFolders.performance)){
      openSource='ranking';
      const title=detailDialog.querySelector('#fk-detail-title');
      title.textContent='Desempenho em Atividades';
      title.setAttribute('data-folder-state','inactive');
      detailDialog.querySelector('[data-fk-detail-body]').innerHTML=renderOperationalFolderDirectory(sourceFolders.performance,{folderState:operationalFolderState,heading:false});
      if(!detailDialog.open)detailDialog.showModal();
      else title.focus({preventScroll:true});
      return;
    }
    if(activityGroup)void openRanking();
    else if(administrator)openPerformanceView('activities');
  }

  function openRanking() {
    const ids={team:'EFETIVO',resident:'RESIDENTE',substitute:'SUBSTITUTO'};
    if(!Object.hasOwn(ids,activityGroup))return;
    let selected='', rows=[], request=0, detailRequest=0, showingPerson=false, savedScroll=0, memberButton;
    let canInspectAllActivityScores=false,reading;
    const ticket=++resultRequest;
    openSource='ranking';
    const current=()=>ownSession()&&detailDialog.open&&openSource==='ranking'&&ticket===resultRequest;
    const title=detailDialog.querySelector('#fk-detail-title');
    title.textContent='Desempenho em Atividades';
    title.removeAttribute('data-folder-state');
    title.setAttribute('data-fk-ranking-title','');
    detailDialog.classList.add('functional-ranking-chooser');
    detailDialog.querySelector('[data-fk-detail-icon]').innerHTML=sourceIcon('performance');
    const body=detailDialog.querySelector('[data-fk-detail-body]');
    body.innerHTML='<section data-ranking-chooser><h3>Consultar atividades por grupo</h3><div class="functional-ranking-groups"></div></section>'+
      '<section data-ranking-results aria-live="polite" hidden></section>'+
      '<section data-activity-banner aria-live="polite" hidden></section>';
    const chooser=body.querySelector('[data-ranking-chooser]');
    const result=body.querySelector('[data-ranking-results]');
    const content=body.querySelector('[data-activity-banner]');
    const name=detailDialog.querySelector('[data-ranking-person-name]');
    const back=detailDialog.querySelector('.functional-detail-back');
    const listing=()=>current()&&selected!=='';
    const buttons=body.querySelector('.functional-ranking-groups');
    // Watch authorized FK documents. Other projects (including FF) publish
    // independently, so also reconcile while this specific view is visible.
    let stopLive=()=>{},busy=false,personId='',detailMarkup='',listMarkup='';
    const incomplete=value=>['error','waiting'].includes(value?.rankingMonitor?.stage);
    function batchNotice(pending){
      const notice=body.querySelector('[data-ranking-partial]');
      if(!pending){notice?.remove();return;}
      if(notice||!body.prepend)return;
      const message=root.ownerDocument.createElement('p');
      message.dataset.rankingPartial='';
      message.setAttribute('role','status');
      message.textContent='Consolidação geral pendente. Os créditos já confirmados continuam sendo consultados.';
      body.prepend(message);
    }
    function watchRanking(delay=600000){
      stopLive();
      const page=root.ownerDocument,win=page.defaultView;
      if(!win)return;
      let timer,controller,batch,queued=false,closed=false,failures=0;
      const watches=[];
      const group=selected;
      const allowed=()=>!closed&&listing()&&selected===group&&!page.hidden&&win.navigator.onLine!==false&&
        (!folderControls||['funcional','desempenho-atividades',sourceFolders.performance].every(id=>folderControls.automatic(id)));
      function schedule(ms){
        clearTimeout(timer);
        if(allowed())timer=setTimeout(reconcile,ms);
      }
      function changed(){
        if(controller){queued=true;return;}
        schedule(180);
      }
      function pause(){
        clearTimeout(timer);
        controller?.abort();
        batch?.abort();
        batch=null;
        for(const off of watches.splice(0))off();
      }
      function subscribe(){
        if(!legacyGroups.has(group))return;
        if(!allowed()||watches.length)return;
        const target=personId||uid;
        for(const collection of ['functionalContributionTotals',...(group==='team'&&activityGroup==='team'?['functionalPerformance']:[])]){
          let initial=true,previous;
          try{
            watches.push(onSnapshot(doc(getFunctionalFirestore(),collection,target),snapshot=>{
              if(!allowed()||snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
              const row=snapshot.data();
              const key=JSON.stringify([row?.updatedAt,row?.total,row?.cents]);
              if(!initial&&key!==previous)changed();
              initial=false;
              previous=key;
            },()=>{}));
          }catch{/* Reconciliation is independently authorized. */}
        }
      }
      function resume(){
        if(!allowed())return pause();
        // pageshow, online and visibilitychange may describe the same return.
        // Keep a live FI/FK read and its subscriptions until a real pause.
        subscribe();
        if(!controller||controller.signal.aborted)changed();
      }
      // The batch check can exceed a refresh interval. It may invalidate the
      // view but must never replace newer direct balances with its older rows.
      // A newly published cutoff needs one repaint, never another source consolidation.
      let repaintOnly=false,manual=false;
      async function checkBatch(cutoff){
        if(batch||!allowed())return;
        const check=batch=new AbortController();
        const valid=()=>allowed()&&check===batch&&!check.signal.aborted;
        try{
          const latest=await waitWithTimeout(readFunctionalActivityRanking({faAuth,uid,group,isCurrent:valid,signal:check.signal}),
            30000,'FK_RANKING_TIMEOUT',check.signal);
          if(!valid())return;
          batchNotice(incomplete(latest));
          if(!incomplete(latest)&&latest.rankingMonitor?.cutoff>cutoff){repaintOnly=true;changed();}
        }catch(error){
          if(!valid())return;
          if(/DENIED|FORBIDDEN|SESSION_CHANGED/.test(error?.message)){detailDialog.close();return;}
          batchNotice(true);
        }finally{
          check.abort();
          if(batch===check)batch=null;
        }
      }
      async function reconcile(){
        if(!allowed())return pause();
        if(busy||controller){queued=true;schedule(600);return;}
        queued=false;
        const repaint=repaintOnly,forceCheck=manual;repaintOnly=false;manual=false;
        const turn=controller=new AbortController();
        const valid=()=>allowed()&&!turn.signal.aborted&&controller===turn;
        try{
          const {native,ff}=await waitWithTimeout(readGroupRanking(group,valid,turn.signal,{bypass:forceCheck}),30000,'FK_RANKING_TIMEOUT',turn.signal);
          if(!valid())return;
          const next=rankGroup(native,ff,group);
          const inspect=administrator&&native.canInspectAllActivityScores===true;
          const person=personId&&next.find(row=>row.uid===personId);
          if(personId&&(!person||personId!==uid&&!inspect)){
            detailDialog.close();
            return;
          }
          paintList({...native,refreshNeeded:false},next,inspect,group);
          if(native.code!=='FK_FIXED'&&(forceCheck||native.refreshNeeded&&!repaint))void checkBatch(native.rankingMonitor?.cutoff);
          else batchNotice(incomplete(native));
          if(person){
            const data=await waitWithTimeout(readFunctionalActivityRanking({faAuth,uid,group,fixed:true,subjectUid:person.uid,isCurrent:valid,fast:true,signal:turn.signal}),
              25000,'FK_RANKING_TIMEOUT',turn.signal);
            if(!valid())return;
            paintDetails(person,data.sections);
          }
          failures=0;
          body.querySelector('[data-ranking-retry]')?.remove();
        }catch(error){
          if(!valid())return;
          if(/DENIED|FORBIDDEN|SESSION_CHANGED/.test(error?.message)){detailDialog.close();return;}
          failures++;
          if(!body.querySelector('[data-ranking-retry]')){
            const notice=page.createElement('p');
            notice.dataset.rankingRetry='';
            notice.setAttribute('role','status');
            notice.textContent='Últimos dados disponíveis. Tentando reconectar…';
            (showingPerson?content:result).append(notice);
          }
        }finally{
          turn.abort();
          controller=null;
          schedule(queued?300:failures?Math.min(600000,15000*2**failures):(legacyGroups.has(group)?600000:nextPublication()-Date.now()+90000));
        }
      }
      const updates=[];
      for(const event of updates)win.addEventListener(event,changed);
      const refresh=page.createElement?.('button');
      if(refresh){
        refresh.type='button';
        refresh.textContent='Atualizar classificação';
        refresh.onclick=()=>{manual=true;changed();};
        body.append?.(refresh);
      }
      let rebuild;
      if(administrator&&page.createElement){
        rebuild=page.createElement('button');
        rebuild.type='button';
        rebuild.textContent='Consolidar agora';
        rebuild.onclick=async()=>{
          if(!allowed()||rebuild.disabled||!win.confirm('Consolidar os resultados de todos os grupos antes do próximo horário?'))return;
          rebuild.disabled=true;
          try{
            const outcome=await refreshFunctionalRanking({faAuth,uid,isCurrent:allowed});
            if(!allowed())return;
            fixedGroups.clear();manual=true;changed();
            rebuild.textContent=outcome==='FK_PERFORMANCE_ALREADY_CURRENT'?'Consolidação recente · verificar novamente':'Consolidar agora';
          }catch{if(allowed())rebuild.textContent='Falha ao consolidar · tentar novamente';}
          finally{rebuild.disabled=false;}
        };
        body.append?.(rebuild);
      }
      page.addEventListener('visibilitychange',resume);
      win.addEventListener('online',resume);
      win.addEventListener('offline',pause);
      win.addEventListener('pageshow',resume);
      win.addEventListener('pagehide',pause);
      stopLive=()=>{
        closed=true;
        pause();
        refresh?.remove?.();rebuild?.remove?.();
        for(const event of updates)win.removeEventListener(event,changed);
        page.removeEventListener('visibilitychange',resume);
        win.removeEventListener('online',resume);
        win.removeEventListener('offline',pause);
        win.removeEventListener('pageshow',resume);
        win.removeEventListener('pagehide',pause);
      };
      subscribe();
      schedule(delay===600000&&!legacyGroups.has(group)?nextPublication()-Date.now()+90000:delay);
    }
    function paintList(native,next,inspect,group){
      if(ownSession()&&group===activityGroup&&!functionalOnly(uid)){
        const score=!native.refreshNeeded&&!incomplete(native)&&activityFromRanking(native,group,uid,next);
        onPersonalPerformance(score?{points:score.points,maximum:score.maximum}:null);
      }
      rows=next;
      canInspectAllActivityScores=inspect;
      const list=renderActivityRanking(rows,ids[group],uid,inspect);
      const monitorOpen=result.querySelector?.('.functional-ranking-monitor')?.open;
      const confirmed=native.liveChecklist?'<p role="status">Checklist atualizado com os lançamentos confirmados.</p>':native.confirmedAt?'<p role="status">Classificação de '+escapeHtml(formatDisplayDateTime(native.confirmedAt))+
        (native.refreshNeeded?' · Atualizando…':'')+'</p>':'';
      const markup=confirmed+renderRankingMonitor(native.code==='FK_FIXED'?{...native.rankingMonitor,fixed:true}:native.rankingMonitor,native.totals)+list;
      if(listMarkup===markup)return;
      const existing=result.querySelector?.('.functional-activity-ranking');
      if(existing&&listMarkup.endsWith(list)&&list.startsWith('<ol')){
        const template=root.ownerDocument.createElement('template');
        template.innerHTML=markup;
        const updated=template.content.querySelector('.functional-ranking-monitor');
        if(monitorOpen)updated.open=true;
        const old=result.querySelector('.functional-ranking-monitor');
        if(old&&old.outerHTML!==updated.outerHTML){
          const focused=old.contains(root.ownerDocument.activeElement);
          old.replaceWith(updated);
          if(focused)updated.querySelector('summary').focus({preventScroll:true});
        }
        const status=result.querySelector('[role=status]'),nextStatus=template.content.querySelector('[role=status]');
        if(status&&!nextStatus)status.remove();
        else if(nextStatus&&!status)updated.before(nextStatus);
        else if(status&&status.outerHTML!==nextStatus.outerHTML)status.replaceWith(nextStatus);
        listMarkup=markup;
        return;
      }
      const top=body.scrollTop,focused=root.ownerDocument.activeElement?.dataset?.fkActivityPerson;
      listMarkup=markup;
      result.innerHTML=markup;
      const monitor=result.querySelector?.('.functional-ranking-monitor');
      if(monitor&&monitorOpen)monitor.open=true;
      if(personId||focused){
        const button=Array.from(result.querySelectorAll?.('[data-fk-activity-person]')||[]).find(el=>el.dataset.fkActivityPerson===(personId||focused));
        if(personId&&button)memberButton=button;
        else button?.focus({preventScroll:true});
      }
      body.scrollTop=top;
    }
    function paintDetails(person,sections){
      const markup=renderRankingActivityDetails(person,sections);
      if(detailMarkup===markup)return;
      const top=body.scrollTop;
      const expanded=new Set(Array.from(content.querySelectorAll?.('.fk-topic-button[aria-expanded=true]')||[],b=>b.firstElementChild.textContent));
      if(detailMarkup)recentReceipts.clear();
      detailMarkup=markup;
      content.innerHTML=markup;
      for(const button of content.querySelectorAll?.('.fk-topic-button')||[]){
        if(expanded.has(button.firstElementChild.textContent)){
          button.setAttribute('aria-expanded','true');
          button.parentElement.nextElementSibling.hidden=false;
          if(button.parentElement.nextElementSibling.querySelector('[data-fk-survey-receipts]'))toggleParticipation(button);
        }
      }
      body.scrollTop=top;
    }
    let groupButton;
    function returnToGroups(event){
      if(!listing())return;
      if(directEntry&&!showingPerson)return;
      event.preventDefault();
      stopLive();busy=false;personId='';
      reading?.abort();
      if(showingPerson){
        showingPerson=false;
        watchRanking();
        surveySubject=null;
        detailRequest++;
        name.textContent='';
        name.hidden=true;
        content.replaceChildren();
        content.hidden=true;
        result.hidden=false;
        detailDialog.classList.remove('functional-ranking-person','functional-activity-banner');
        detailDialog.classList.add('functional-ranking-list');
        title.textContent='Classificação · '+rankingGroups[ids[selected]];
        back.textContent=directEntry?'Voltar à Governança':'Voltar aos grupos';
        body.scrollTop=savedScroll;
        memberButton?.focus({preventScroll:true});
        return;
      }
      request++;
      selected='';
      batchNotice(false);
      rows=[];
      canInspectAllActivityScores=false;
      result.replaceChildren();
      result.hidden=true;
      chooser.hidden=false;
      detailDialog.classList.remove('functional-ranking-list');
      detailDialog.classList.add('functional-ranking-chooser');
      title.textContent='Desempenho em Atividades';
      title.removeAttribute('data-member-group');
      back.textContent='Voltar';
      body.scrollTop=0;
      groupButton?.focus({preventScroll:true});
    }
    back.addEventListener('click',returnToGroups);
    detailDialog.addEventListener('cancel',returnToGroups);
    for(const [group,id] of Object.entries(ids)){
      if(activityGroup!=='team'&&group!==activityGroup)continue;
      const button=root.ownerDocument.createElement('button');
      button.type='button';
      button.className='secondary-button';
      button.textContent=rankingGroups[id];
      button.onclick=()=>{
        if(button.disabled||!current()||selected)return;
        groupButton=button;
        selected=group;
        listMarkup='';
        watchRanking();
        rows=[];
        chooser.hidden=true;
        result.hidden=false;
        detailDialog.classList.remove('functional-ranking-chooser');
        detailDialog.classList.add('functional-ranking-list');
        title.textContent='Classificação · '+rankingGroups[id];
        title.setAttribute('data-member-group',group);
        back.textContent=directEntry?'Voltar à Governança':'Voltar aos grupos';
        result.textContent='Carregando pontuação…';
        body.scrollTop=0;
        title.focus({preventScroll:true});
        void load(false);
      };
      buttons.append(button);
    }
    result.onclick=event=>{
      const button=event.target.closest('[data-fk-activity-person]');
      if(button)return openRankedPerson(rows.find(row=>row.uid===button.dataset.fkActivityPerson),button);
    };

    async function openRankedPerson(person,button){
      if(!person||(!canInspectAllActivityScores&&person.uid!==uid)||!listing()||showingPerson)return;
      const target=++detailRequest,group=selected;
      showingPerson=true;
      request++;
      personId=person.uid;detailMarkup='';busy=true;
      watchRanking();
      memberButton=button;
      savedScroll=body.scrollTop;
      result.hidden=true;
      content.hidden=false;
      name.textContent=person.name;
      name.setAttribute('data-member-group',group);
      name.hidden=false;
      title.textContent=voluntaryParticipant(person.uid)?'Extrato privado':'Atividades pontuadas';
      back.textContent='Voltar aos integrantes';
      detailDialog.classList.remove('functional-ranking-list');
      detailDialog.classList.add('functional-ranking-person','functional-activity-banner');
      const summary=Number.isFinite(person.total)
        ? '<p><strong>'+escapeHtml(pointLabel(person.total))+'</strong> '+(voluntaryParticipant(person.uid)?'em atividades opcionais':'na classificação')+'</p>' : '';
      content.innerHTML=summary+'<p role="status">Carregando atividades…</p>';
      body.scrollTop=0;
      title.focus({preventScroll:true});
      const isCurrent=()=>listing()&&showingPerson&&target===detailRequest&&selected===group;
      surveySubject={uid:person.uid,group,current:()=>isCurrent()&&(person.uid===uid||administrator&&canInspectAllActivityScores)};
      try{
        reading?.abort();
        reading=new AbortController();
        const data=await waitWithTimeout(readFunctionalActivityRanking({faAuth,uid,group,fixed:true,subjectUid:person.uid,isCurrent,fast:true,signal:reading.signal}),
          25000,'FK_RANKING_TIMEOUT',reading.signal);
        if(isCurrent()){
          paintDetails(person,data.sections);
        }
      }catch{
        if(isCurrent()){
          reading?.abort();
          content.innerHTML=renderRankingActivityDetails(person,[],{available:false})+'<p>O extrato consolidado está indisponível neste momento.</p>';
        }
      }finally{if(isCurrent())busy=false;}
    }
    if(!detailDialog.open)detailDialog.showModal();
    else title.focus({preventScroll:true});
    stopRanking=()=>{
      stopLive();
      surveySubject=null;
      reading?.abort();
      name.textContent='';
      name.hidden=true;
      back.removeEventListener('click',returnToGroups);
      detailDialog.removeEventListener('cancel',returnToGroups);
      back.textContent='Voltar';
      title.removeAttribute('data-member-group');
    };
    if(directEntry)buttons.querySelector('button')?.click();
    async function load(force=true){
      if(!listing())return;
      busy=true;listMarkup='';
      const revision=++request,group=selected;
      const isCurrent=()=>listing()&&revision===request&&group===selected;
      try{
        reading?.abort();
        reading=new AbortController();
        const controller=reading;
        if(force)result.innerHTML='<p role="status">Atualizando a classificação…</p>';
        // Bound both sources and their session checks. Retry a stalled fast read once.
        const {native,ff}=await waitWithTimeout(readGroupRanking(group,isCurrent,controller.signal,{force}),
          force?25000:12000,'FK_RANKING_TIMEOUT',controller.signal);
        if(!isCurrent()||showingPerson)return;
        const display=value=>paintList(value,rankGroup(value,ff,group),administrator&&value.canInspectAllActivityScores===true,group);
        display(native);
        if(legacyGroups.has(group))watchRanking();
        batchNotice(incomplete(native));
        if(native.refreshNeeded){
          const valid=()=>isCurrent()&&!showingPerson;
          try{
            const latest=await waitWithTimeout(readFunctionalActivityRanking({faAuth,uid,group,isCurrent:valid,signal:controller.signal}),
              25000,'FK_RANKING_TIMEOUT',controller.signal);
            if(!valid())return;
            batchNotice(incomplete(latest));
            if(!incomplete(latest)&&(!native.liveChecklist||latest.rankingMonitor?.stage==='ok'&&latest.rankingMonitor.cutoff>native.rankingMonitor.cutoff))display(latest);
            else display({...native,refreshNeeded:false});
          }catch{
            controller.abort();
            if(valid()){
              const status=result.querySelector('[role="status"]');
              if(status)status.textContent='Não foi possível atualizar. Exibindo a última classificação confirmada.';
            }
          }
        }
      }catch(error){
        if(!isCurrent()||showingPerson)return;
        reading?.abort();
        if(error?.message==='FK_RANKING_TIMEOUT'&&!force)return load(true);
        const message=error?.message==='FK_RANKING_TIMEOUT'
          ?'A consulta demorou mais que o esperado.'
          :'Não foi possível carregar a pontuação.';
        watchRanking(15000);
        result.innerHTML='<p role="status" data-ranking-retry>'+message+' Nova tentativa automática em breve.</p>';
      }finally{if(isCurrent())busy=false;}
    }
  }
  function formAvailable(key) {
    return Object.hasOwn(ownEditableFormLabels,key)&&Object.hasOwn(forms,key)&&(!selection||selection===uid)&&
      operationalContentAllowed(sourceFolders[key])&&operationalContentAllowed(forms[key].folder);
  }
  // Returning from a form preserves the current topics, session and scroll position.
  function openParticipantForm(key) {
    if(participationBlocked(uid))return;
    if(activeForm||detailDialog.open||!Object.hasOwn(forms,key)||!ownSession()||(!rankingOnly&&!formAvailable(key)))return;
    const host=root.ownerDocument.createElement('div');
    root.append(host);
    let unmount;
    const close=completed=>{
      if(activeForm?.close!==close)return;
      activeForm=null;
      unmount?.();host.remove();
      if(!ownSession())return;
      const status=root.querySelector('[data-fk-refresh-status]');
      if(status)status.textContent=completed?'Sua participação foi registrada.':'';
      if(!rankingOnly)void refreshResponseStatuses();
      root.querySelector('[data-fk-source="'+key+'"]')?.focus({preventScroll:true});
    };
    activeForm={key,close};
    unmount=forms[key].mount(host,close,()=>activeForm?.close===close&&ownSession()&&(rankingOnly||formAvailable(key)));
  }

  function openSourcePanel(key) {
    if(!ownSession()||!detailDialog||detailDialog.open||!hasSource(key))return;
    if(key==='performance'){openPerformanceView('total');return;}
    openSource=key;
    const title=detailDialog.querySelector('#fk-detail-title');
    title.textContent=sourceLabels[key];
    title.setAttribute('data-folder-state',operationalFolderState(sourceFolders[key])||'');
    detailDialog.querySelector('[data-fk-detail-icon]').innerHTML=sourceIcon(key);
    if(!operationalContentAllowed(sourceFolders[key])){
      detailDialog.querySelector('[data-fk-detail-body]').innerHTML=renderOperationalFolderDirectory(sourceFolders[key],{folderState:operationalFolderState,heading:false});
      detailDialog.showModal();
      return;
    }
    if(key==='functionalAssessment'){
      const member=selection?roster.find(row=>row.uid===selection):null;
      const group=member?.group||activityGroup;
      const needsSelection=administrator&&!selection&&!['team','substitute'].includes(group);
      evaluationPercentage=null;evaluationUnavailable=false;
      renderAssessment(evaluationEnabled&&!needsSelection?'<p role="status">Consultando o Desempenho Funcional…</p>':
        functionalAssessmentMarkup(member?.name||(!needsSelection?displayName||'Meu perfil':''),needsSelection));
      detailDialog.showModal();
      if(!needsSelection)void readEvaluationScore(selection||uid,'functionalAssessment');
      return;
    }
    if(key==='dosimetry'){
      detailDialog.querySelector('[data-fk-detail-body]').innerHTML='<div data-fk-dose-host></div>';
      detailDialog.showModal();
      const subjectUid=selection||uid;
      const current=()=>ownSession()&&detailDialog.open&&openSource==='dosimetry'&&(selection||uid)===subjectUid;
      cleanupDosimetry=mountFunctionalDosimetry(detailDialog.querySelector('[data-fk-dose-host]'),{subjectUid,administrator,isCurrent:current,
        request:input=>requestFunctionalDosimetry({faAuth,uid,input,isCurrent:current})});
      return;
    }
    const years=resultYears(key);
    const canOpenForm=Object.hasOwn(ownEditableFormLabels,key)&&Object.hasOwn(forms,key)&&(!selection||selection===uid);
    const actionLabel=ownEditableFormLabels[key];
    const action=canOpenForm?'<button class="secondary-button" type="button" data-fk-edit-own="'+key+'"'+(formAvailable(key)?'':' hidden')+'>'+actionLabel+'</button>':'';
    detailDialog.querySelector('[data-fk-detail-body]').innerHTML=action+(years.length
      ?'<label class="functional-result-year">Ano <select data-fk-year>'+years.map(year=>'<option>'+year+'</option>').join('')+'</select></label>':'')
      +'<div data-fk-result aria-live="polite"></div>';
    attachYearPicker(detailDialog.querySelector('[data-fk-year]'));
    detailDialog.showModal();
    void fetchResult(resultYears(key)[0]);
    if(key==='professionalRegistration'&&(!folderControls||folderControls.automatic(sourceFolders[key])))stopRegistrationWatch=watchRegistrationChanges(
      ()=>fetchResult(undefined,{refresh:true}),
      {isCurrent:()=>ownSession()&&detailDialog.open&&openSource===key&&operationalContentAllowed(sourceFolders[key]),document:root.ownerDocument}
    );
  }

  function onFunctionalClick(event) {
    if(event.target.closest('[data-fk-retry-activity]')&&rankedPerformance?.state==='UNAVAILABLE'&&
       ownSession()&&detailDialog?.open&&openSource==='performance'&&performanceView==='total'&&
       hasSource('performance')&&operationalContentAllowed(sourceFolders.performance)){
      const group=selection?roster.find(member=>member.uid===selection)?.group:activityGroup;
      stopPerformance();
      watchPerformance(group,true);
      return;
    }
    const scorePage=event.target.closest('[data-score-next]');
    if(scorePage&&ownSession())return showNextScorePage(scorePage);
    const topic=event.target.closest('.fk-topic-button');
    if(topic&&ownSession()){toggleScoreTopic(topic);toggleParticipation(topic);return;}
    if(ownSession()&&event.target.closest('[data-fk-open-topics]')){openTopics();return;}
    if(event.target.closest('[data-fk-activities]')&&(activityGroup||administrator)&&ownSession()&&operationalContentAllowed('desempenho-atividades')){
      // When coming from DESEMPENHO, reuse its open dialog. On iOS,
      // closing and waiting for the native close event can leave this action inert.
      if(detailDialog?.open&&openSource==='performance'&&Object.hasOwn({team:1,resident:1,substitute:1},activityGroup)){
        stopPerformance();stopPerformance=()=>{};
        stopObligationScores();stopObligationScores=()=>{};
        openActivities();
      }else switchDetail(openActivities);
      return;
    }
    if(event.target.closest('[data-fk-ranking]')&&activityGroup&&ownSession()){
      switchDetail(()=>void openRanking());
      return;
    }
    if(event.target.closest('[data-fk-choose-subject]')&&administrator&&ownSession()){
      switchDetail(()=>{
        const picker=root.querySelector('[data-fk-picker]');
        const button=root.querySelector('[data-fk-team]');
        if(picker?.hidden&&button)void openTeamPicker(button);
        else picker?.querySelector('[data-fk-subject]')?.focus();
      });
      return;
    }
    const doseAdmin=event.target.closest('[data-fk-dose-admin]');
    if(doseAdmin&&administrator&&operationalContentAllowed(sourceFolders.dosimetry)&&ownSession()&&detailDialog&&!detailDialog.open&&hasSource('dosimetry')){
      openSource='dosimetry';
      const title=detailDialog.querySelector('#fk-detail-title');
      title.textContent='Atualizar histórico de dosimetria';
      title.removeAttribute('data-folder-state');
      detailDialog.querySelector('[data-fk-detail-icon]').innerHTML=sourceIcon('dosimetry');
      detailDialog.querySelector('[data-fk-detail-body]').innerHTML='<div data-fk-dose-host></div>';
      detailDialog.showModal();
      const current=()=>ownSession()&&detailDialog.open&&openSource==='dosimetry';
      cleanupDosimetry=mountFunctionalDosimetryImport(detailDialog.querySelector('[data-fk-dose-host]'),{isCurrent:current,request:input=>requestFunctionalDosimetry({faAuth,uid,input,isCurrent:current})});
      return;
    }
    const teamButton=event.target.closest('[data-fk-team]');
    if(teamButton&&administrator&&ownSession()){void openTeamPicker(teamButton);return;}
    const editButton=event.target.closest('[data-fk-edit-own]');
    if(editButton&&ownSession()&&detailDialog.open&&openSource===editButton.dataset.fkEditOwn&&formAvailable(openSource)){
      const key=openSource;
      switchDetail(()=>openParticipantForm(key));
      return;
    }
    const sourceButton=event.target.closest('[data-fk-source]');
    if(sourceButton&&rankingOnly&&Object.hasOwn(forms,sourceButton.dataset.fkSource))return openParticipantForm(sourceButton.dataset.fkSource);
    if(sourceButton&&ownSession()&&hasSource(sourceButton.dataset.fkSource)){
      switchDetail(()=>openSourcePanel(sourceButton.dataset.fkSource));
    }
  }
}
