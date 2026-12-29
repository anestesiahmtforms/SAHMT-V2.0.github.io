import {createGraFolderControls} from './gra-folder-controls.js';
import {assertOnlineOperation,unconfirmedWrite} from './online-only.js';
import {OCCURRENCE_GROUPS, getOccurrenceForm, occurrenceFormSections, validateOccurrenceValues, withOccurrencePatientFields} from './occurrence-schema.js';
import {createOccurrenceRepository} from './occurrence-data.js';
import {withinDeadline} from './async-deadline.js';
import {mountOccurrenceFollowup} from './occurrence-followup-ui.js';
import {readOccurrenceChain,setOccurrenceAnalysisState} from './occurrence-analysis-state.js';
import {showOccurrenceConfirmation} from './occurrence-confirmation.js';
import {occurrenceTopicLabel, occurrenceSubtopicMarker} from './occurrence-navigation-labels.js';

const FORM_ORDER = Object.freeze({A:['F01','F02','F03','F04','F05','F06','F07'],B:['F08'],C:['F09'],D:['F10']});
const ICONS = Object.freeze({
  analysis:'<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5M7 11l2-2 2 2 2-3"/>',
  care:'<path d="M12 3 20 6v6c0 5-8 9-8 9s-8-4-8-9V6z"/><path d="M12 8v8M8 12h8"/>',
  ethics:'<path d="M12 3v17M7 21h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>',
  privacy:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  checklist:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 10l1 1 2-2M13 10h3M8 16l1 1 2-2M13 16h3"/>',
  medication:'<path d="m9 5 10 10M5 9l4-4a5 5 0 0 1 7 7l-4 4a5 5 0 0 1-7-7z"/>',
  equipment:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M6 11h3l2-4 3 7 2-3h2"/>',
  supplies:'<path d="m3 7 9-4 9 4v11l-9 4-9-4zM3 7l9 4 9-4M12 11v11M7 5l9 4"/>',
  fall:'<circle cx="15" cy="4" r="2"/><path d="m13 8-4 3-5-1M13 8l4 4h4M13 8l-1 7-5 5M12 15l5 5"/>'
});
const FORM_ICONS=Object.freeze({F01:'medication',F02:'medication',F03:'care',F04:'care',F05:'fall',F06:'equipment',F07:'supplies',F08:'ethics',F09:'privacy',F10:'checklist'});
const iconMarkup = key => `<svg class="occurrence-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[key]}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const dayLocal = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; };
const fieldLabel = item => `${escape(item.label)}${item.required ? ' *' : ''}`;
const searchText = value => value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'');

function occurrenceOptions(catalog, options) {
  if(catalog!=='TIPOS_INCIDENTES')return options;
  const first=options.findIndex(option=>/^evento anestesico\b/.test(searchText(option)));
  return first>0?[options[first],...options.slice(0,first),...options.slice(first+1)]:options;
}

function searchableOccurrenceField(item, options) {
  const id=`occurrence-${item.id}`;
  return `<div class="occurrence-field" data-occurrence-picker>
    <label for="${id}">${fieldLabel(item)}</label>
    <div class="occurrence-picker">
      <input id="${id}" name="${item.id}" type="search" role="combobox" autocomplete="off"
        aria-expanded="false" aria-controls="${id}-options" aria-autocomplete="list"
        placeholder="Pesquise por opções" ${item.required?'required':''}>
      <div class="occurrence-picker__popup" hidden>
        <div id="${id}-options" class="occurrence-picker__options" role="listbox" aria-label="${escape(item.label)}">
          ${options.map((option,index)=>`<button type="button" id="${id}-option-${index}" role="option" tabindex="-1"
            aria-selected="false" data-value="${escape(option)}">${escape(option)}</button>`).join('')}
        </div>
        <p class="occurrence-picker__empty" role="status" hidden>Nenhuma opção encontrada.</p>
      </div>
    </div>
  </div>`;
}

function bindOccurrencePicker(field) {
  const input=field.querySelector('input');
  const popup=field.querySelector('.occurrence-picker__popup');
  const list=field.querySelector('[role="listbox"]');
  const empty=field.querySelector('.occurrence-picker__empty');
  const options=[...list.children].map(button=>({button, text:searchText(button.dataset.value)}));
  let visible=[], active=null;

  function highlight(button, scroll=false) {
    active?.classList.remove('is-active');
    active=button;
    if(!active){input.removeAttribute('aria-activedescendant');return;}
    active.classList.add('is-active');
    input.setAttribute('aria-activedescendant',active.id);
    if(scroll)active.scrollIntoView({block:'nearest'});
  }
  function show(query='') {
    const filter=searchText(query);
    visible=[];
    for(const {button,text} of options) {
      button.hidden=!text.includes(filter);
      button.setAttribute('aria-selected',String(button.dataset.value===input.value));
      if(!button.hidden)visible.push(button);
    }
    empty.hidden=visible.length>0;
    popup.hidden=false;
    input.setAttribute('aria-expanded','true');
    highlight(null);
    list.scrollTop=0;
  }
  function close() {
    popup.hidden=true;
    input.setAttribute('aria-expanded','false');
    highlight(null);
  }
  function choose(button) {
    input.value=button.dataset.value;
    input.dispatchEvent(new Event('change',{bubbles:true}));
    close();
  }
  const open=()=>{if(popup.hidden)show();};
  input.addEventListener('focus',open);
  input.addEventListener('click',open);
  input.addEventListener('input',()=>show(input.value));
  input.addEventListener('blur',close);
  list.addEventListener('mousedown',event=>{if(event.target.closest('[role="option"]'))event.preventDefault();});
  list.addEventListener('click',event=>{
    const button=event.target.closest('[role="option"]');
    if(button)choose(button);
  });
  input.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();
      open();
      const index=visible.indexOf(active);
      const next=event.key==='ArrowDown'?Math.min(index+1,visible.length-1):index<0?visible.length-1:Math.max(index-1,0);
      highlight(visible[next]||null,true);
    } else if(!popup.hidden&&event.key==='Enter') {
      event.preventDefault();
      const option=active||visible[0];
      if(option)choose(option);
    } else if(!popup.hidden&&event.key==='Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
}

export function occurrenceModuleAccess(permissions = {}) {
  return Object.freeze({read:permissions.occurrencesRead === true,write:permissions.occurrencesWrite === true,
    audit:permissions.occurrencesAuditRead === true, any:['occurrencesRead','occurrencesWrite','occurrencesAuditRead'].some(key => permissions[key] === true)});
}

export function occurrenceGroupMarkup() {
  const icons={A:'care',B:'ethics',C:'privacy',D:'checklist'};
  return OCCURRENCE_GROUPS.map(group => `<button type="button" class="occurrence-group" data-occurrence-group="${group.id}" aria-haspopup="dialog">${iconMarkup(icons[group.id])}<span class="occurrence-button-label">${escape(occurrenceTopicLabel(group).toLocaleUpperCase('pt-BR'))}</span><span class="occurrence-group__arrow" aria-hidden="true">›</span></button>`).join('');
}

export function occurrenceCategoryMarkup(groupId,{canWrite=true}={}) {
  const group=OCCURRENCE_GROUPS.find(item=>item.id===groupId);
  if(!group)return '';
  return `<dialog class="occurrence-dialog occurrence-category-dialog" aria-labelledby="occurrence-category-title"><div class="occurrence-dialog__form"><header class="occurrence-dialog__header"><h3 id="occurrence-category-title" tabindex="-1" autofocus>${escape(occurrenceTopicLabel(group).toLocaleUpperCase('pt-BR'))}</h3></header><div class="occurrence-dialog__body"><div class="occurrence-group__items" style="--occurrence-options:${FORM_ORDER[group.id].length}">${FORM_ORDER[group.id].map(id => {
    const form=getOccurrenceForm(id); return `<button type="button" class="occurrence-form-launch" data-occurrence-form="${id}" ${canWrite?'':'disabled'}>${iconMarkup(FORM_ICONS[id])}<span class="occurrence-button-label">${occurrenceSubtopicMarker(form)}${escape(form.title.toLocaleUpperCase('pt-BR'))}</span></button>`;
  }).join('')}</div><p class="occurrence-category-status" role="status" aria-live="polite"></p></div><footer class="occurrence-dialog__footer occurrence-dialog__footer--single"><button type="button" class="secondary-button" data-occurrence-group-cancel>VOLTAR</button></footer></div></dialog>`;
}

export function occurrenceFieldMarkup(item, catalogs = {}) {
  const label=fieldLabel(item), required=item.required?'required':'';
  if(item.type==='select') {
    const values=item.options ?? catalogs[item.catalog];
    const options=occurrenceOptions(item.catalog,Array.isArray(values)?values:[]);
    if(options.length>20)return searchableOccurrenceField(item,options);
    return `<label class="occurrence-field${item.fullWidth?' occurrence-field--full':''}"><span>${label}</span><select name="${escape(item.id)}" ${required}><option value="">Selecione</option>${options.map(option=>`<option value="${escape(option)}">${escape(option)}</option>`).join('')}</select></label>`;
  }
  const type=item.type==='date'?'date':item.type==='time'?'time':'text';
  const id=`occurrence-${item.id}`;
  const hint=item.hint?`<small id="${id}-hint">(${escape(item.hint)})</small>`:'';
  const description=item.hint?`aria-describedby="${id}-hint"`:'';
  const initialValue=item.fixedValue ? `value="${escape(item.fixedValue)}" readonly` :
    item.type==='date'&&item.id==='eventDate' ? `value="${dayLocal()}"` : '';
  const control=item.type==='textarea'?`<textarea id="${id}" name="${escape(item.id)}" rows="3" maxlength="${item.maxLength||5000}" ${required} ${description}></textarea>`:
    `<input id="${id}" name="${escape(item.id)}" type="${type}" ${required} ${description} maxlength="${item.maxLength||180}" ${initialValue}>`;
  return `<div class="occurrence-field occurrence-field--${item.type}${item.fullWidth?' occurrence-field--full':''}"><div><label for="${id}">${label}</label> ${hint}</div>${control}</div>`;
}

function occurrenceInputMarkup(fields,catalogs,followup) {
  return withOccurrencePatientFields(fields).map(item=>{
    const markup=occurrenceFieldMarkup(item,catalogs);
    if(item.id!==followup?.after)return markup;
    const period=item.id==='eventPeriod';
    return (period?'':markup)+followup.fields.map(field=>occurrenceFieldMarkup(field,catalogs)).join('')+
      `<fieldset class="occurrence-factors"><legend>FATORES CONTRIBUINTES</legend><div class="occurrence-form-grid">${followup.factors
        .map(factor=>occurrenceFieldMarkup(factor,catalogs)).join('')}</div></fieldset>`+
      (period?markup:'')+followup.closingFields.map(field=>occurrenceFieldMarkup(field,catalogs)).join('');
  }).join('');
}

export function occurrenceFormMarkup(form, catalogs = {}, displayName = '') {
  const sections=occurrenceFormSections(form);
  const generalInputs=sections.general.map(item=>occurrenceFieldMarkup(item,catalogs)).join('');
  const general=`<section class="occurrence-form-section">${form.noGeneralInformation?'':'<h4>Informações Gerais</h4>'}<div class="occurrence-form-grid">
    ${form.noGeneralInformation?'':`<label class="occurrence-field"><span>Autor</span><input value="${escape(displayName)}" readonly aria-describedby="occurrence-author-note"></label>`}
    ${generalInputs}
    </div></section>`;
  const privacy=`<section class="occurrence-privacy"><label class="occurrence-anonymous"><input type="checkbox" name="anonymous"><span>Realizar registro anônimo</span></label><small id="occurrence-author-note">O nome do autor de um registro identificado fica visível apenas durante a preparação e análise pela equipe para administradores. O modo anônimo oculta o nome também no registro original.</small></section>`;
  const scoring=form.group==='A'?'':'<p class="occurrence-privacy-note">Cada mês começa com −5 pontos. O primeiro registro identificado vale +10 pontos e deixa o saldo em +5. Cada registro válido adicional soma +0,2 ponto.</p>';
  const classification=sections.classification.length?`<section class="occurrence-form-section"><h4>Classificação</h4><div class="occurrence-form-grid">${occurrenceInputMarkup(sections.classification,catalogs,form.actionFollowup)}</div></section>`:'';
  const details=sections.details;
  const additional=details.length?`<section class="occurrence-form-section"><h4>Dados do formulário</h4><div class="occurrence-form-grid">${occurrenceInputMarkup(details,catalogs,form.actionFollowup)}</div></section>`:'';
  return `<dialog class="occurrence-dialog occurrence-registration-form" aria-labelledby="occurrence-form-title"><form class="occurrence-dialog__form" novalidate><header class="occurrence-dialog__header"><h3 id="occurrence-form-title" tabindex="-1" autofocus>${escape(form.title.toLocaleUpperCase('pt-BR'))}</h3></header><div class="occurrence-dialog__body"><p class="occurrence-privacy-note">No texto do relato, evite nomes e outros dados que identifiquem pessoas. O relato será disponibilizado à equipe.</p>${general}${classification}${additional}${scoring}${privacy}<p class="occurrence-form-status" role="status" aria-live="polite"></p></div><footer class="occurrence-dialog__footer"><button type="button" class="secondary-button" data-occurrence-cancel>VOLTAR</button><button type="submit" class="primary-button" data-occurrence-save>SALVAR</button></footer></form></dialog>`;
}

const recoverableCatalogErrors = new Set(['OCCURRENCE_SESSION_INVALID', 'OCCURRENCE_PERMISSION_DENIED',
  'OCCURRENCE_CATALOG_PERMISSION_DENIED']);

export async function loadOccurrenceCatalogForSession({repository,uid,isCurrent,timeoutMs=8000}={}) {
  if(!isCurrent())throw new Error('OCCURRENCE_SESSION_CHANGED');
  const result=await withinDeadline(()=>repository.loadCatalog({uid}),{timeoutMs});
  if(!isCurrent())throw new Error('OCCURRENCE_SESSION_CHANGED');
  return result;
}

export async function submitOccurrenceWithFallback({repository,input,isCurrent=()=>true}={}) {
  assertOnlineOperation();
  if(!isCurrent())throw new Error('OCCURRENCE_SESSION_CHANGED');
  try{return await repository.save(input);}
  catch(error){
    if(error?.message==='OCCURRENCE_TRANSIENT_WRITE_FAILED')throw unconfirmedWrite(Object.assign(error,{code:'unavailable'}),input.recordId);
    throw error;
  }
}

export function occurrenceWriteFailureMessage(error) {
  if(error?.code==='online-required')return 'Conecte-se ao servidor antes de registrar.';
  if(error?.code==='write-unconfirmed')return 'O servidor não confirmou a resposta. Confira o relatório antes de tentar novamente; nenhum reenvio foi agendado.';
  if(error?.message==='OCCURRENCE_PERMISSION_DENIED')return 'O servidor negou esta gravação. Nenhum registro foi confirmado.';
  return 'Não foi possível confirmar o registro. Verifique sua conexão e tente novamente quando ela retornar.';
}

export function occurrenceCatalogErrorMessage(error) {
  if(error?.code==='deadline-exceeded')return 'O catálogo não respondeu no prazo. Toque novamente no formulário para tentar de novo ou use VOLTAR.';
  if (error?.message==='OCCURRENCE_PERMISSION_DENIED'||error?.message==='OCCURRENCE_CATALOG_PERMISSION_DENIED')
    return 'Seu perfil não tem permissão para ler o catálogo. Entre novamente no app.';
  if (error?.message==='OCCURRENCE_FC_CONNECTION_UNAVAILABLE'||error?.message==='OCCURRENCE_SESSION_INVALID')
    return 'Sua sessão não está disponível. Entre novamente no app.';
  if (error?.message==='OCCURRENCE_CATALOG_INVALID') return 'O catálogo está em formato inválido. Avise a administração.';
  return 'Não foi possível ler o catálogo agora. Tente novamente.';
}

export function createOccurrenceSessionGate({auth,uid,isCurrent}={}) {
  return () => {
    if (!isCurrent?.()) return Promise.reject(new Error('OCCURRENCE_SESSION_CHANGED'));
    if (auth?.currentUser?.uid===uid) return Promise.resolve();
    return Promise.reject(new Error('OCCURRENCE_SESSION_INVALID'));
  };
}

export function mountOccurrenceModule(root,{uid,displayName,auth,db,permissions={},isCurrent=()=>false,idGenerator=()=>crypto.randomUUID(),
  graRequest,pendingAnalysis,followupAllowed=false,folderControls=null,canInteract=()=>true,canShowHospital=()=>true,isAdministrator=()=>false,
  connectionReady=()=>true,onReconnect=async()=>{}}={}) {
  const pageCurrent=isCurrent;
  let disposed=false;
  isCurrent=()=>!disposed&&root.isConnected&&pageCurrent();
  const analysisId='registros/ocorrencias/analises';
  const analysisActive=()=>!folderControls||folderControls.automatic(analysisId);
  const analysisAllowed=()=>analysisActive()||folderControls?.admin();
  followupAllowed=followupAllowed&&analysisAllowed();
  const access=occurrenceModuleAccess(permissions);
  if((!access.any&&!followupAllowed)||!uid||!db||!auth||!isCurrent()) { root.innerHTML='<p class="empty-state" role="status">Sessão de Resultados ou autorização específica indisponível.</p>'; return ()=>{}; }
  const graFolders=followupAllowed&&graRequest?createGraFolderControls({
    request:graRequest,admin:isAdministrator,current:isCurrent,onChange:refreshAnalysisButtons
  }):null;
  const repository=createOccurrenceRepository({graRequest,graFolders,db,auth,idGenerator,isCurrent:()=>isCurrent()&&connectionReady()});
  const ensureSession=createOccurrenceSessionGate({auth,uid,isCurrent});
  let catalogs={},saving=false,loading=false,pendingRecordId=null,catalogLoadSequence=0,activeCatalogDialog=null;
  const cancelCatalogLoad=dialog=>{
    if(activeCatalogDialog!==dialog)return;
    catalogLoadSequence++;loading=false;activeCatalogDialog=null;
  };
  const menuTitles={registration:'REGISTRO DE OCORRÊNCIAS EXCLUSIVO DA ANESTESIOLOGIA',analysis:'ANÁLISES DE OCORRÊNCIAS'};
  const menuButton=(view,icon)=>`<button type="button" class="occurrence-group occurrence-menu-choice occurrence-menu-choice--${view}" data-occurrence-open="${view}">${iconMarkup(icon)}<span class="occurrence-button-label">${menuTitles[view]}</span><span class="occurrence-group__arrow" aria-hidden="true">›</span></button>`;
  const choice=menuButton('analysis','analysis');
  const analysisChoice=followupAllowed?(folderControls?.card(analysisId,choice)??choice):'';
  const followupBlock=followupAllowed?
    '<section class="occurrence-menu-block occurrence-analysis-menu" data-occurrence-view="analysis" aria-label="Análises de ocorrências" hidden>'+
    '<button type="button" class="primary-button occurrence-followup-launch" data-occurrence-followup="app">ANÁLISE DE OCORRÊNCIAS - SAHMT</button>'+
    '<button type="button" class="primary-button occurrence-followup-launch" data-occurrence-followup="hospital">ANÁLISE DE OCORRÊNCIAS - NSP</button></section>':'';
  root.innerHTML=`<section class="occurrence-module" aria-label="Registros e análises de ocorrências"><p class="occurrence-module-status" role="status" aria-live="polite"></p><div class="occurrence-menu">
    <div class="occurrence-menu-choices" data-occurrence-view="home">${menuButton('registration','checklist')}${analysisChoice}</div>
    <section class="occurrence-menu-block occurrence-groups" data-occurrence-view="registration" aria-label="Categorias de registro" hidden>${occurrenceGroupMarkup()}</section>${followupBlock}</div><div data-occurrence-category-host></div><div data-occurrence-dialog-host></div></section>`;
  const shell=root.closest('.app-shell--occurrences');
  const title=shell?.querySelector('.occurrences-title'),homeTitle=title?.textContent;
  const backButton=shell?.querySelector('.occurrences-home-button');
  const views=[...root.querySelectorAll('[data-occurrence-view]')];
  let menuView='home';
  function showMenu(view,focus) {
    menuView=view;
    for(const panel of views)panel.hidden=panel.dataset.occurrenceView!==view;
    if(title)title.textContent=menuTitles[view]??homeTitle;
    focus?.focus();
  }
  for(const button of root.querySelectorAll('[data-occurrence-open]')){
    button.addEventListener('click',()=>{
      if(!isCurrent())return;
      const view=button.dataset.occurrenceOpen;
      if(view==='analysis'&&!analysisAllowed())return;
      if(view==='analysis'&&graFolders)void graFolders.load(true).then(()=>{
        if(!isCurrent())return;
        moduleStatus.textContent=analysisButtons.every(b=>b.hidden)?'Nenhuma pasta de análise ativa.':'';
      }).catch(()=>{if(isCurrent())moduleStatus.textContent='Não foi possível consultar o acesso. Volte e tente novamente.';});
      showMenu(view,views.find(panel=>panel.dataset.occurrenceView===view)?.querySelector('button'));
    });
  }
  function backToMenu(event) {
    if(menuView==='home'||!isCurrent())return;
    event.stopImmediatePropagation();
    showMenu('home',root.querySelector(`[data-occurrence-open="${menuView}"]`));
  }
  backButton?.addEventListener('click',backToMenu,true);
  const host=root.querySelector('[data-occurrence-dialog-host]');
  const moduleStatus=root.querySelector('.occurrence-module-status');
  const analysisButtons=[...root.querySelectorAll('[data-occurrence-followup]')];
  const analysesMenuButton=root.querySelector('[data-occurrence-open="analysis"]');
  const appAnalysis=analysisButtons.find(button=>button.dataset.occurrenceFollowup==='app');
  if(analysesMenuButton)analysesMenuButton.dataset.progressSummary='occurrences';
  if(appAnalysis)appAnalysis.dataset.progressSummary='occurrences';
  let analysisRefresh=0;
  function setGraMenuState(state) {
    if(appAnalysis)setOccurrenceAnalysisState(appAnalysis,state,'app');
    if(analysesMenuButton)setOccurrenceAnalysisState(analysesMenuButton,state,'app');
  }
  function refreshAnalysisButtons() {
    const refresh=++analysisRefresh;
    if(!analysisActive())return;
    for(const button of analysisButtons) {
      const origin=button.dataset.occurrenceFollowup;
      void readOccurrenceChain(repository,uid,origin).then(state=>{
        if(!isCurrent()||!analysisActive()||refresh!==analysisRefresh)return;
        if(origin==='app')setGraMenuState(state);
        else setOccurrenceAnalysisState(button,state,origin);
      }).catch(()=>{});
    }
  }
  if (followupAllowed) {
    const module=root.querySelector('.occurrence-module');
    module.insertAdjacentHTML('beforeend','<div data-occurrence-followup-host></div>');
    const openFollowup=mountOccurrenceFollowup(module.querySelector('[data-occurrence-followup-host]'),
      {graRequest,graFolders,repository,uid,isCurrent:()=>isCurrent()&&analysisAllowed(),groupsMarkup:occurrenceGroupMarkup,canInteract:()=>analysisAllowed()&&canInteract(),canShowHospital,isAdministrator,
        onChainChanged:refreshAnalysisButtons,onProgress:color=>{
          if(!isCurrent())return;
          if(appAnalysis){
            appAnalysis.dataset.progressSource='occurrences';
            appAnalysis.dataset.progressColor=color;
          }
          if(analysesMenuButton)analysesMenuButton.dataset.progressColor=color;
        }});
    for(const button of analysisButtons) {
      const path=button.dataset.occurrenceFollowup;
      graFolders?.attach(button,path,{status:moduleStatus});
      button.addEventListener('click',()=>isCurrent()&&analysisAllowed()&&(!graFolders||graFolders.allowed(path))&&openFollowup(path));
    }
    if(pendingAnalysis&&graFolders&&analysisActive()&&canInteract()){
      void graFolders.load().then(()=>{
        if(!isCurrent()||!analysisActive()||!canInteract())return;
        if(!graFolders.open('app')){moduleStatus.textContent='A pasta de análises foi desativada.';return;}
        showMenu('analysis');
        openFollowup('app',pendingAnalysis);
      }).catch(()=>{if(isCurrent())moduleStatus.textContent='Não foi possível abrir a análise. Tente novamente.';});
    }else refreshAnalysisButtons();
  }
  const categoryHost=root.querySelector('[data-occurrence-category-host]');
  const showCategory=groupId=>{
    categoryHost.innerHTML=occurrenceCategoryMarkup(groupId,{canWrite:access.write&&canInteract()});
    const dialog=categoryHost.querySelector('dialog');
    categoryHost.querySelector('[data-occurrence-group-cancel]').addEventListener('click',()=>{if(saving)return;cancelCatalogLoad(dialog);dialog.close();});
    dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();else cancelCatalogLoad(dialog);});
    dialog.addEventListener('close',()=>cancelCatalogLoad(dialog));
    if(access.write)categoryHost.querySelectorAll('[data-occurrence-form]').forEach(launch=>launch.addEventListener('click',()=>void open(launch.dataset.occurrenceForm)));
    dialog.showModal();return dialog;
  };
  const open=async (formId,{direct=false}={})=>{
    if(!isCurrent()||saving||loading)return;
    if(!access.write||!canInteract()){moduleStatus.textContent='Os formulários deste tema estão indisponíveis para preenchimento.';return;}
    const form=getOccurrenceForm(formId);if(!form)return;
    const categoryDialog=direct?showCategory(form.group):categoryHost.querySelector('dialog');
    const categoryStatus=categoryHost.querySelector('.occurrence-category-status');
    const loadSequence=++catalogLoadSequence;
    const currentLoad=()=>loadSequence===catalogLoadSequence&&isCurrent()&&categoryDialog?.open;
    activeCatalogDialog=categoryDialog;
    loading=true;
    if(categoryStatus)categoryStatus.textContent='Carregando opções do formulário…';
    try {
      await ensureSession();
      const result=await loadOccurrenceCatalogForSession({repository,uid,isCurrent:currentLoad});
      if(!currentLoad())return;
      catalogs=result.catalogs;
    } catch(error) {if(currentLoad()&&categoryStatus)categoryStatus.textContent=occurrenceCatalogErrorMessage(error);return;}
    finally {if(loadSequence===catalogLoadSequence){loading=false;activeCatalogDialog=null;}}
    if(!currentLoad())return;
    if(categoryStatus)categoryStatus.textContent='';
    if(direct)categoryDialog.close();
    host.innerHTML=occurrenceFormMarkup(form,catalogs,displayName);
    const dialog=host.querySelector('dialog'), formElement=host.querySelector('form'), status=host.querySelector('.occurrence-form-status'), saveButton=host.querySelector('[data-occurrence-save]'), cancelButton=host.querySelector('[data-occurrence-cancel]');
    host.querySelectorAll('[data-occurrence-picker]').forEach(bindOccurrencePicker);
    cancelButton?.addEventListener('click',()=>{
      if(saving)return;
      if(formElement.dataset.dirty==='true'&&!globalThis.confirm('Descartar o preenchimento? O rascunho não foi salvo.'))return;
      dialog.close('cancel');
    });
    dialog.addEventListener('cancel',event=>{
      if(saving||(formElement.dataset.dirty==='true'&&!globalThis.confirm('Descartar o preenchimento? O rascunho não foi salvo.')))event.preventDefault();
    });
    dialog.addEventListener('close',()=>{if(dialog.returnValue!=='saved')pendingRecordId=null;});
    const markEdited=event=>{
      formElement.dataset.dirty='true';
      event.target.removeAttribute('aria-invalid');
    };
    formElement.addEventListener('input',markEdited);
    formElement.addEventListener('change',markEdited);
    formElement.addEventListener('submit',async event=>{
      event.preventDefault();if(saving||!isCurrent()||!canInteract())return;
      const values=Object.fromEntries([...new FormData(formElement)].filter(([key])=>key!=='anonymous').map(([key,value])=>[key,String(value)]));
      const check=validateOccurrenceValues(formId,values,catalogs);
      if(!check.valid){
        status.textContent='Confira os campos obrigatórios e as opções selecionadas.';
        const invalid=check.errors.map(error=>formElement.elements.namedItem(error.split(':')[1] || '')).filter(Boolean);
        for(const control of invalid)control.setAttribute('aria-invalid','true');
        invalid[0]?.focus();
        return;
      }
      saving=true;saveButton.disabled=true;if(cancelButton)cancelButton.disabled=true;saveButton.textContent='SALVANDO…';status.textContent='';
      try {pendingRecordId ||= idGenerator();const input={uid,displayName,anonymous:formElement.elements.anonymous.checked,formId,values,recordId:pendingRecordId,catalogs};
        const saved=await submitOccurrenceWithFallback({repository,input,isCurrent});
        if(!isCurrent())return;pendingRecordId=null;
        moduleStatus.textContent=saved.pointsStatus==='MONTHLY_REGISTRATION'?
          'Ocorrência registrada e incluída na contagem do mês.':'';
        if(appAnalysis)setGraMenuState('awaiting-preparation');
        refreshAnalysisButtons();
        status.textContent='';
        dialog.close('saved');formElement.reset();formElement.dataset.dirty='false';
        showOccurrenceConfirmation(root,'REGISTRO SALVO');
      } catch(error) {if(isCurrent())status.textContent=occurrenceWriteFailureMessage(error);}
      finally {saving=false;if(saveButton.isConnected){saveButton.disabled=false;saveButton.textContent='SALVAR';}if(cancelButton?.isConnected)cancelButton.disabled=false;}
    });
    dialog.showModal();
  };
  root.querySelectorAll('.occurrence-groups [data-occurrence-group]').forEach(button=>button.addEventListener('click',()=>{
    if(!isCurrent()||saving||loading)return;
    const forms=FORM_ORDER[button.dataset.occurrenceGroup];
    if(forms?.length===1&&access.write&&canInteract()){void open(forms[0],{direct:true});return;}
    showCategory(button.dataset.occurrenceGroup);
  }));
  const connectionDialog = root.ownerDocument.createElement('dialog');
  connectionDialog.className = 'occurrence-confirmation';
  connectionDialog.setAttribute('aria-labelledby','occurrence-connection-title');
  connectionDialog.setAttribute('aria-describedby','occurrence-connection-message');
  connectionDialog.innerHTML = '<strong id="occurrence-connection-title">Conexão necessária</strong>'+
    '<p id="occurrence-connection-message" role="status">A tela foi mantida aberta. Aguarde a reconexão para continuar.</p>'+
    '<button type="button" class="primary-button">Verificar conexão</button>';
  const retryConnection = connectionDialog.querySelector('button');
  connectionDialog.addEventListener('cancel',event=>event.preventDefault());
  retryConnection.addEventListener('click',async()=>{
    retryConnection.disabled=true;
    try {await onReconnect();}
    finally {
      retryConnection.disabled=false;
      updateConnection();
    }
  });
  root.append(connectionDialog);
  function updateConnection() {
    if(!isCurrent())return;
    // A policy revision may finish without changing visibility. Refresh the
    // switch in place so unrelated folder changes keep the open editor intact.
    const toggle=root.querySelector('[data-folder-switch="'+analysisId+'"]');
    if(toggle&&folderControls?.toggle&&connectionReady()&&
      (toggle.disabled||folderControls.stale(toggle)))toggle.outerHTML=folderControls.toggle(analysisId);
    if(connectionReady()) {
      if(connectionDialog.open)connectionDialog.close();
    } else if(!connectionDialog.open)connectionDialog.showModal();
  }
  updateConnection();

  const cleanup = ()=>{
    disposed=true;
    backButton?.removeEventListener('click',backToMenu,true);
    if(title)title.textContent=homeTitle;
    catalogLoadSequence++;loading=false;activeCatalogDialog=null;repository.clear();
    root.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    root.replaceChildren();
  };
  cleanup.updateConnection = updateConnection;
  return cleanup;
}
