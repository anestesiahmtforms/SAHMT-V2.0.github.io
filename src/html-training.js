import {authorizeDrive} from './html-training-drive.js';
import {participationBlocked,unscoredParticipant,voluntaryParticipant} from './activity-eligibility.js';
import {formatDisplayDate} from './date-format.js';
import './html-training.css';
import { deployment } from './deployment-context.js';
import { escapeHtml as h, canManageTraining, isTrainingAdmin, readerDocument } from './html-training-model.js';
import { mountTrainingAudit } from './html-training-audit.js';
import {trainingDocumentAllowed,manualDocumentId,trainingCategories,trainingFolderLevel,trainingPathAllowed,trainingAccessPath,validTrainingFolderPath,parseTrainingFolderAccess,initialTrainingFolderAccess,otherInstitutionalDocuments} from './html-training-folders.js';
import {renderTrainingDocumentCard} from './html-training-card.js';
import {htmlTrainingActivityState,htmlTrainingFolderActivityState,unconfirmedTrainingActivity,loadHtmlTrainingDocument,hydrateHtmlTrainingActivities} from './html-training-activity.js';
import {mountReadingTracker} from './html-training-reading.js';

const categories = trainingCategories;
const folderErrorMessages={FOLDER_INDEX_REQUIRED:'O controle de pastas precisa ser atualizado pelo administrador. Seu acesso ao conteúdo permanece suspenso até essa atualização.',FOLDER_INDEX_TOO_LARGE:'O acervo excede o limite desta preparação. O administrador precisa organizar a migração antes de desativar pastas.'};
const uuid = () => globalThis.crypto.randomUUID();
const button = (action, label, extra='') => `<button type="button" data-ht="${action}" ${extra}>${label}</button>`;
const field = (name,label,value='',type='text',extra='') => `<label class="ht-field">${h(label)}<input name="${h(name)}" type="${type}" value="${h(value)}" ${extra}></label>`;
const area = (name,label,value='',extra='') => `<label class="ht-field">${h(label)}<textarea name="${h(name)}" ${extra}>${h(value)}</textarea></label>`;

export function createHtmlTrainingApi(auth,uid,current=()=>true) {
  const endpoint = String(import.meta.env.VITE_HTML_TRAINING_ENDPOINT || '').trim();
  if (!endpoint) throw new Error('Treinamentos indisponíveis: o serviço HTML ainda não foi configurado neste ambiente.');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(['localhost','127.0.0.1'].includes(url.hostname) && import.meta.env.DEV)) throw new Error('Endereço do serviço de treinamentos inválido.');
  const valid = () => current()&&auth?.currentUser?.uid === uid && auth.app?.options?.projectId === 'sahmt-gestao-5ae66';
  return async (action,input,{signal}={})=>{
    if(participationBlocked(uid)&&['BEGIN','SUBMIT'].includes(action))throw Error('Perfil sem participação em atividades pontuadas.');
    if (!valid()) throw Object.assign(new Error('Sua sessão mudou. Entre novamente.'),{code:'SESSION_CHANGED'});
    const user=auth.currentUser,token=await user.getIdToken();
    if (!valid()||auth.currentUser!==user) throw Object.assign(new Error('Sua sessão mudou.'),{code:'SESSION_CHANGED'});
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,input}),cache:'no-store',credentials:'omit',signal});
    if (!valid()||auth.currentUser!==user) throw Object.assign(new Error('Sua sessão mudou.'),{code:'SESSION_CHANGED'});
    const data = await response.json();
    if(!response.ok&&folderErrorMessages[data.code])throw Object.assign(new Error(folderErrorMessages[data.code]),{code:data.code,status:response.status});
    if (!response.ok) throw Object.assign(new Error(data.message || ({TRAINING_DRIVE_CONFLICT:'O Drive ou a publicação mudou. Confira os dois arquivos antes de tentar novamente.',TRAINING_DRIVE_LAYOUT:'A estrutura, imagens ou as tabelas mudaram. É necessária revisão manual no Drive.',TRAINING_DRIVE_ACCESS:'Confira a conta Google, os acessos individuais e a pasta dos dois arquivos.',TRAINING_READING_REQUIRED:'Atualize o aplicativo e reabra o documento para validar a leitura completa.',TRAINING_READING_INCOMPLETE:'Percorra todos os trechos e aguarde o tempo de leitura antes de continuar.',TRAINING_READING_SESSION_CHANGED:'A leitura foi aberta em outro acesso. Reabra o documento para continuar aqui.',TRAINING_READING_PLAN_UNAVAILABLE:'A validação deste material está sendo preparada. Tente novamente em instantes.'}[data.code]) || 'Não foi possível concluir a operação.'),{code:data.code || data.error?.code,status:response.status});
    return data;
  };
}

export async function createHtmlTrainingClient(user) {
  if (deployment.target !== 'FB' || deployment.projectId !== 'sahmt-gestao-5ae66') throw new Error('Treinamentos disponíveis somente no ambiente FB.');
  const [{ auth },{onAuthStateChanged}] = await Promise.all([import('./firebase-auth.js'),import('firebase/auth')]);
  const valid = () => auth?.currentUser?.uid === user.uid && auth.app?.options?.projectId === 'sahmt-gestao-5ae66';
  return {
    valid,
    subscribeInvalidated(callback) { return onAuthStateChanged(auth,()=>{if(!valid())callback();}); },
    subscribeFolderAccess(callback) {
      let disposed=false, unsubscribe;
      const offline=()=>callback(null);
      globalThis.addEventListener?.('offline',offline);
      Promise.all([import('./firebase.js'),import('firebase/firestore')]).then(([{db},{doc,onSnapshot}])=>{
        if(disposed)return;
        unsubscribe=onSnapshot(doc(db,'htmlTrainingSettings','folders'),{includeMetadataChanges:true},snapshot=>{
          if(disposed)return;
          if(!valid()||snapshot.metadata.fromCache||globalThis.navigator?.onLine===false)return offline();
          callback(snapshot.exists()?parseTrainingFolderAccess(snapshot.data()):initialTrainingFolderAccess);
        },()=>{if(!disposed)offline();});
      }).catch(()=>{if(!disposed)offline();});
      return ()=>{disposed=true;unsubscribe?.();globalThis.removeEventListener?.('offline',offline);};
    },
    api:createHtmlTrainingApi(auth,user.uid)
  };
}

/** Mount returns cleanup immediately, including while startup/auth is pending. */
export function mountHtmlTrainings(root, {user,profile={},api:providedApi,subscribeFolderAccess:providedSubscription,initialTrainingId='',isAreaInactive=()=>false,onActivityExit=()=>{},activitySelection=null,documentManager=false,showBiosafetyManual=false,loadBiosafetyManual=()=>import('./biosafety-manual.js')} = {}) {
  const dialog=root.closest?.('dialog.management-area-dialog');
  const banner=dialog?root.ownerDocument.createElement('section'):null;
  if(banner){
    banner.className='management-document-banner';
    banner.append(...dialog.childNodes);
    dialog.append(banner);
    dialog.classList.add('management-area-dialog--document-library');
  }
  let alive=true, revision=0, api=providedApi, valid=()=>true, auditCleanup=null, unsubscribe=null, busy=false, operationId=0;
  let catalog=[], inactiveTrainings=[], active=null, state=null, questions=[], content=null, editor=null, mode='catalog', error='', notice='', folderPath=[], readIndex=0, confirm=false, answers={}, suggestion='', submitRequest=null, editorParent='catalog';
  const uid=user?.uid, activityStates=new Map(),progressRequests=new Map();
  let requestedTraining=initialTrainingId;
  let areaInactive=false,restrictedNavigationAllowed=false;
  let progressGeneration=0,folderAccess=initialTrainingFolderAccess,folderControlAvailable=false,folderPaths=[],folderIndexReady=true;
  let watchingPolicy=false, confirmedPolicy=null, unsubscribePolicy;
  let readingPlan=null,readingTracker=null;
  let manualCleanup;
  const stopReading=()=>{readingTracker?.cleanup();readingTracker=null;};
  const stopManual=()=>{manualCleanup?.();manualCleanup=null;};
  const accessAdmin=()=>isTrainingAdmin(profile)&&folderControlAvailable;
  const folderOperator=()=>accessAdmin()||documentManager&&folderControlAvailable;
  const pathAllowed=path=>accessAdmin()||!areaInactive&&!isAreaInactive()&&trainingPathAllowed(folderAccess,path);
  const documentOn=t=>!areaInactive&&!isAreaInactive()&&trainingDocumentAllowed(folderAccess,trainingAccessPath(t),t.id);
  const contentAllowed=t=>accessAdmin()||documentOn(t);
  const manualItem={id:manualDocumentId,folderPath:[otherInstitutionalDocuments],title:'Manual de Biossegurança',status:'PUBLISHED'};
  const branchOpen=path=>folderOperator()||pathAllowed(path)||[...catalog,...(showBiosafetyManual&&!activitySelection?[manualItem]:[])].some(t=>
    documentOn(t)&&path.every((name,i)=>trainingAccessPath(t)[i]===name));
  function documentToggle(t){
    if(!folderOperator()||t.status!=='PUBLISHED'||!folderIndexReady)return '';
    const on=documentOn(t),label=(on?'Desativar':'Ativar')+' · '+t.title;
    return button('toggle-document','<span aria-hidden="true"></span>',`class="ht-doc-switch" role="switch" aria-checked="${on}" aria-label="${h(label)}" title="${h(label)}" data-id="${h(t.id)}" data-enabled="${!on}"`);
  }
  const folderInactive=path=>areaInactive||isAreaInactive()||!trainingPathAllowed(folderAccess,path);
  const folderState=path=>folderInactive(path)?'inactive':'active';
  const manualVisible=()=>showBiosafetyManual&&!activitySelection&&folderPath.length===1&&folderPath[0]===otherInstitutionalDocuments;
  const manualAllowed=()=>manualVisible()&&(!watchingPolicy||confirmedPolicy!==null)&&(accessAdmin()||documentOn(manualItem));
  const canCheckProgress=training=>training.status==='PUBLISHED'&&contentAllowed(training)
    &&documentOn(training);
  const titleTint=path=>' data-folder-state="'+folderState(path)+'"';
  const canSelectActivity=training=>Boolean(activitySelection&&training?.status==='PUBLISHED'&&contentAllowed(training)&&documentOn(training));
  const navigationAllowed=path=>path[0]!=='Documentos administrativos'||path[1]!=='Acesso restrito'||accessAdmin()||restrictedNavigationAllowed;
  const folderLevel=()=>{
    const level=trainingFolderLevel(folderOperator()?[...catalog,...inactiveTrainings]:catalog.filter(contentAllowed),folderPath,folderOperator()?folderPaths:[]);
    const folders=level.folders.filter(folder=>navigationAllowed(folder.path)&&branchOpen(folder.path)).map(folder=>({...folder,materials:[]}));
    const byName=new Map(folders.map(folder=>[folder.name,folder]));
    for(const training of catalog){
      if(!canCheckProgress(training)&&!(accessAdmin()&&training.status==='PUBLISHED'&&!documentOn(training)))continue;
      const path=trainingAccessPath(training);
      if(!navigationAllowed(path)||!folderPath.every((part,i)=>part===path[i]))continue;
      byName.get(path[folderPath.length])?.materials.push(training);
    }
    return {...level,folders};
  };
  const activityFor=training=>{
    const entry=activityStates.get(training.id);
    return entry?.version===training.version?entry.activity:unconfirmedTrainingActivity;
  };
  const rememberActivity=(training,state)=>activityStates.set(training.id,{
    version:training.version,activity:htmlTrainingActivityState(training,state,uid)
  });
  const folderActivity=folder=>htmlTrainingFolderActivityState(folder.materials.map(t=>{
    const activity=activityFor(t);
    return activity.color==='unknown'&&!documentOn(t)?{color:'red'}:activity;
  }));
  const folderCaption={red:'Não iniciado',yellow:'Incompleto',green:'Concluído',unknown:'Consultando…'};
  function readTrainingProgress(training,token) {
    const prior=progressRequests.get(training.id);
    if(prior?.token===token&&prior.version===training.version)return prior.request;
    const pending={token,version:training.version};
    pending.request=call('OPEN',{trainingId:training.id},token,{signal:AbortSignal.timeout?.(15000)})
      .finally(()=>{if(progressRequests.get(training.id)===pending)progressRequests.delete(training.id);});
    progressRequests.set(training.id,pending);
    return pending.request;
  }
  function refreshVisibleActivities(){
    const token=revision,generation=++progressGeneration;
    const level=folderLevel();
    const documents=new Map(Array.from(root.querySelectorAll('[data-ht="open"]'),button=>[button.dataset.id,button]));
    const folders=new Map(Array.from(root.querySelectorAll('[data-ht="folder"]'),button=>[button.dataset.folder,button]));
    const folderByDocument=new Map(level.folders.flatMap(folder=>folder.materials.map(training=>[training.id,folder])));
    const visible=[...level.trainings.filter(canCheckProgress),
      ...level.folders.flatMap(folder=>folder.materials)].filter(training=>canCheckProgress(training)&&activityFor(training).color==='unknown');
    const validProgress=()=>current(token)&&mode==='catalog'&&generation===progressGeneration;
    const paint=(button,activity,statusSelector)=>{
      if(!button)return;
      button.dataset.activityState=activity.color;
      button.setAttribute('aria-description',activity.label);
      const status=button.querySelector(statusSelector);
      if(status)status.textContent=statusSelector==='.ht-folder-progress'
        ?folderCaption[activity.color]:activity.label;
      if(statusSelector==='.ht-document-status'){
        const icon=button.querySelector('.ht-document-chevron');
        if(icon)icon.textContent=activity.complete?'✓':'↗';
      }
    };
    const updateFolder=training=>{
      const folder=folderByDocument.get(training.id);
      if(!folder)return;
      const button=folders.get(JSON.stringify(folder.path)),activity=folderActivity(folder);
      paint(button,activity,'.ht-folder-progress');
      if(activity.color==='unknown'&&folder.materials.some(item=>activityFor(item).unavailable)){
        const status=button?.querySelector('.ht-folder-progress');
        if(status)status.textContent='Progresso indisponível';
        button?.setAttribute('aria-description','Não foi possível confirmar todo o progresso desta pasta.');
      }
    };
    const unavailable=training=>{
      activityStates.set(training.id,{version:training.version,activity:{...unconfirmedTrainingActivity,unavailable:true}});
      paint(documents.get(training.id),activityFor(training),'.ht-document-status');
      updateFolder(training);
    };
    void hydrateHtmlTrainingActivities({trainings:visible,isCurrent:validProgress,read:t=>readTrainingProgress(t,token),
      onResult(training,result){
        if(result.training?.version!==training.version||result.training.id!==training.id||result.state?.uid!==uid){
          unavailable(training);return;
        }
        rememberActivity(training,result.state);
        paint(documents.get(training.id),activityFor(training),'.ht-document-status');
        updateFolder(training);
      },onError:unavailable});
  }
  const current = token => alive && root.isConnected && token===revision && user?.uid===uid && valid();
  const stop = () => {stopReading();stopManual();alive=false;revision++;progressGeneration++;activityStates.clear();unsubscribe?.();unsubscribePolicy?.();auditCleanup?.();auditCleanup=null;root.classList.remove('html-trainings','ht-reading','ht-catalog-view','ht-navigation-view','ht-leaf-catalog');root.removeAttribute('aria-busy');root.replaceChildren();if(banner){banner.replaceWith(...banner.childNodes);dialog.classList.remove('management-area-dialog--document-library','management-area-dialog--catalog-banner','management-area-dialog--leaf-banner');}};
  async function call(action,input={},token=revision,options) {
    if(!current(token))throw Object.assign(new Error('Sua sessão mudou. Entre novamente.'),{code:'SESSION_CHANGED'});
    if(watchingPolicy&&!confirmedPolicy)throw Object.assign(new Error('Aguardando a confirmação de acesso às pastas.'),{code:'STALE_RESPONSE'});
    const result=await api(action,input,options);
    if(!current(token)) throw Object.assign(new Error('Resposta de sessão encerrada.'),{code:'STALE_RESPONSE'});
    return result;
  }
  function fail(err) {
    if(!alive || err?.code==='STALE_RESPONSE') return;
    if(mode==='opening'){mode='catalog';active=null;content=null;state=null;}
    if(err?.status===401 || err?.status===403 || ['SESSION_CHANGED','FORBIDDEN','UNAUTHORIZED','ACCESS_DENIED'].includes(err?.code)) {
      stopManual();
      revision++;progressGeneration++;activityStates.clear();active=null;content=null;editor=null;questions=[];state=null;catalog=[];inactiveTrainings=[];mode='denied';
      auditCleanup?.();auditCleanup=null;
    }
    error=err?.code==='VERSION_CHANGED'?'O treinamento foi atualizado. Reabra o item para continuar a versão atual; nenhuma tentativa foi consumida.':err?.code==='VERSION_CONFLICT'?'Outro acesso alterou este registro. Reabra o treinamento para carregar a versão atual antes de salvar.':err?.message || 'O serviço não respondeu. Tente novamente.';
    if(folderErrorMessages[err?.code])error=folderErrorMessages[err.code];
    render();
  }
  async function perform(fn) {
    if(busy) return;
    const operation=++operationId; busy=true; error=''; renderBusy();
    try {await fn();} catch(err){if(operation===operationId)fail(err);} finally {if(operation===operationId){busy=false;if(alive)renderBusy();}}
  }
  function goBack(){
    if(!current(revision))return false;
    if(mode==='manual'){
      stopManual();mode='catalog';render();refreshVisibleActivities();
      root.querySelector('[data-ht="open-biosafety-manual"]')?.focus();
      return true;
    }
    // Leaving a pending read invalidates its response without trapping the modal.
    if(busy){revision++;operationId++;busy=false;if(mode==='opening'||mode==='participant'){mode='catalog';active=null;state=null;content=null;}render();if(mode==='catalog')refreshVisibleActivities();return true;}
    if(mode==='editor'){mode=editorParent;editor=null;error='';render();if(mode==='catalog')refreshVisibleActivities();return true;}
    if(mode==='select-activity'){active=null;mode='catalog';render();refreshVisibleActivities();return true;}
    if(mode!=='catalog'&&mode!=='denied'){onActivityExit();void perform(()=>loadCatalog({keepProgress:true}));return true;}
    if(mode==='catalog'&&folderPath.length){folderPath=folderPath.slice(0,-1);render();refreshVisibleActivities();return true;}
    if(activitySelection){activitySelection.cancel();return true;}
    return false;
  }
  function renderBusy(){root.setAttribute('aria-busy',String(busy));root.querySelectorAll('button[data-ht]').forEach(b=>{if(!b.dataset.locked)b.disabled=busy&&b.dataset.ht!=='back';});}
  function top(){
    if(mode==='manual')return '';
    if(mode==='catalog'){
      const titles={Protocolos:'PROTOCOLOS',Diretrizes:'DIRETRIZES',ROPs:'ROPs','Documentos administrativos':'Documentos Administrativos','Outros Documentos Institucionais':'OUTROS DOCUMENTOS INSTITUCIONAIS'};
      const title=folderPath.length>1?folderPath.at(-1):folderPath.length?(titles[folderPath[0]]||folderPath[0]):'GESTÃO DE DOCUMENTOS';
      const activation=folderPath.length&&folderOperator()?trainingFolderToggle(folderPath,true):'';
      return `<header class="ht-head"><div><h2${titleTint(folderPath)}>${h(title)}</h2></div>${activation}${activitySelection&&!folderPath.length?button('cancel-activity','VOLTAR À CONVOCAÇÃO','class="ht-secondary"'):''}</header>`;
    }
    if(mode==='select-activity')return `<header class="ht-head"><div><h2${titleTint(trainingAccessPath(active))}>${h(active.title)}</h2></div>${button('back','VOLTAR','class="ht-secondary"')}</header>`;
    return `<header class="ht-head"><div><p class="ht-eyebrow">ACERVO INSTITUCIONAL · FB</p><h2${active?titleTint(trainingAccessPath(active)):''}>${h(active?.title || 'Treinamentos')}</h2><p>Leitura · Avaliação · Sugestão</p></div>${mode!=='denied'?button('back','VOLTAR','class="ht-secondary"'):''}</header>`;
  }
  function catalogue(){
    const level=folderLevel(),visible=level.trainings.filter(t=>folderOperator()||contentAllowed(t)),hasManual=manualVisible()&&(folderOperator()||manualAllowed());
    const documentCount=visible.length+Number(hasManual),leaf=level.folders.length===0&&documentCount>0;
    const folderButton=(path,label,extra='')=>
      button('folder',label,'data-folder="'+h(JSON.stringify(path))+'" data-folder-enabled="'+!folderInactive(path)+'"'+titleTint(path)+' '+extra);
    const book='<span class="ht-book-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5C8 2 4 3 2 4v16c3-2 7-2 10 0 3-2 7-2 10 0V4c-2-1-6-2-10 1Zm0 0v15M6 8h3M6 12h3m6-4h3m-3 4h3"/></svg></span>';
    const folders=level.folders.map(folder=>{
      const activity=folderActivity(folder);
      const caption=activity?folderCaption[activity.color]:folderInactive(folder.path)?'Pasta inativa':'Sem treinamento';
      const entry=folderButton(folder.path,`${book}<span class="ht-folder-copy"><strong>${h(folder.name)}</strong><small class="ht-folder-progress">${h(caption)}</small></span><span class="ht-folder-arrow" aria-hidden="true">›</span>`,`class="ht-folder ht-navigation-book" aria-label="${h(folder.name)}" aria-description="${h(folderInactive(folder.path)?'Pasta inativa':activity?.label||caption)}"${activity?` data-activity-state="${activity.color}"`:''}`);
      if(!folderOperator())return entry;
       return `<div class="ht-navigation-card">${entry}${trainingFolderToggle(folder.path)}</div>`;
    }).join('');
    const documents=visible.map(t=>contentAllowed(t)
      ?renderTrainingDocumentCard(t,{compact:leaf,canManage:canManageTraining(t,user,profile),activity:activityFor(t),folderState:documentOn(t)?'active':'inactive',toggle:documentToggle(t)})
      :renderTrainingDocumentCard(t,{compact:leaf,inactive:true,toggle:documentToggle(t)})).join('');
    const manual=hasManual?`<article class="ht-card ht-document-card"><h3>${button('open-biosafety-manual',
      '<span class="ht-document-face"><span class="ht-document-title">MANUAL DE BIOSSEGURANÇA - HMT</span></span>',
      'class="ht-document-folder" '+(manualAllowed()?'data-folder-state="active"':'data-folder-state="inactive" disabled data-locked="true"'))}</h3>${documentToggle(manualItem)}</article>`:'';
    const count=level.folders.length+documentCount;
    const grid=count?`<div class="ht-browser-grid ht-folders${!folderPath.length?' ht-root-folders':''}${documentCount?' ht-catalog':''}${leaf?' ht-compact-documents':''}" style="--ht-grid-rows:${Math.ceil(count/2)};--ht-document-count:${Math.max(1,documentCount)};--ht-document-rows:${Math.max(1,Math.ceil(documentCount/2))}" role="group" aria-label="Pastas e documentos">${folders}${manual}${documents}</div>`:'<div class="ht-empty"><h3>Nenhum documento disponível nesta pasta</h3><p>Somente os materiais autorizados para seu perfil aparecem aqui.</p></div>';
    const preparation=accessAdmin()&&!folderIndexReady
      ?'<p class="ht-notice">Prepare o controle de pastas para liberar a desativação.</p>'+button('build-folder-index','Preparar controle de pastas','class="ht-secondary"')
      :'';
    return preparation+(folderPath.length?`<div class="ht-folder-toolbar">${button('back','VOLTAR','class="ht-secondary"')}</div>`:'')+grid;
  }
  function trainingFolderToggle(path,activity=false){
    const enabled=!trainingPathAllowed(folderAccess,path);
    const inherited=!trainingPathAllowed(folderAccess,path.slice(0,-1));
    const label=activity?(enabled?'ATIVAR ATIVIDADE':'DESATIVAR ATIVIDADE'):(enabled?'Ativar':'Desativar');
    const aria=activity?label+' · pasta '+path.at(-1):label+' '+path.at(-1);
    return button('toggle-folder',label,`class="ht-access-toggle ht-secondary" role="switch" aria-checked="${!enabled}" data-folder="${h(JSON.stringify(path))}" data-enabled="${enabled}" ${activity?'data-training-activity-toggle':''} aria-label="${h(aria)}" ${!folderIndexReady&&(!enabled||inherited)?'disabled data-locked="true"':''}`);
  }
  function summary(){const attempts=state?.attempts?.length || 0;return `<div class="ht-summary"><span><b>${attempts}/2</b> tentativas concluídas</span><span><b>${h(state?.bestScore ?? 0)}</b> maior nota</span><span><b>${h(state?.ackPoints ?? 0)}</b> ponto de ciência</span></div>`;}
  function manageBar(){return canManageTraining(active,user,profile)?`<aside class="ht-management">${button('edit','Editar treinamento',`data-id="${h(active.id)}" class="ht-secondary"`)}${active.hasAudit?`<div class="ht-audit-banner"><div><strong>Auditoria desta ROP</strong><p>Instrumento operacional vinculado ao tema. A conclusão não concede pontos.</p></div>${button('audit','Realizar auditoria')}</div>`:''}</aside>`:'';}
  function readingView(){
    const sections=content?.sections||[],section=sections[readIndex];if(!section)return '';
    const reading=state?.run?.stage==='READING';
    const gated=reading&&readingPlan&&readIndex>=(state.run.readCount||0);
    return `<section class="ht-panel ht-reader"><div class="ht-reading-head"><div><span class="ht-eyebrow">LEITURA · SEÇÃO ${readIndex+1} DE ${sections.length}</span><h3>${h(section.title||'Conteúdo')}</h3></div></div>${gated?'<div class="ht-reading-validation"><progress max="100" value="0" aria-label="Progresso validado da leitura"></progress><p data-reading-status role="status">Preparando a validação da leitura…</p><small>Percorra todo o texto. A contagem pausa ao sair do documento.</small></div>':''}<iframe class="ht-content-frame" title="Conteúdo protegido do treinamento" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe><div class="ht-actions">${readIndex>0?button('previous','← Seção anterior','class="ht-secondary"'):''}${reading?button('read',readIndex<(state.run.readCount||0)?'Próxima seção →':'Li esta seção e desejo continuar',gated?'data-reading-next disabled data-locked="true"':''):readIndex<sections.length-1?button('browse-next','Próxima seção →','class="ht-secondary"'):''}</div></section>`;
  }
  function participation(){
    const run=state?.run, attempts=state?.attempts?.length||0;
    let view='';
    if(!run || run.stage==='COMPLETED')view=attempts?`<section class="ht-panel"><h3>Resultado registrado</h3><p>A maior nota é preservada. Para a pasta ficar verde, conclua a leitura, obtenha pelo menos 60% na avaliação e envie uma sugestão.</p>${attempts<2?button('begin','Iniciar segunda tentativa'):'<p>As duas tentativas deste treinamento foram concluídas.</p>'}</section>`:error?`<section class="ht-panel">${button('begin','Retomar registro da leitura')}</section>`:'<p class="ht-muted" role="status">Preparando o registro da leitura…</p>';
    else if(run.stage==='READING')view='';
    else if(run.stage==='ACK')view=`<section class="ht-panel"><h3>Ciência da leitura</h3><p>Você percorreu todas as seções. Este registro não comprova compreensão do conteúdo.</p><label class="ht-check"><input type="checkbox" name="ack"> Declaro ciência da leitura integral deste treinamento.</label>${button('ack','Confirmar ciência e ir à avaliação')}</section>`;
    else if(run.stage==='QUIZ')view=`<form class="ht-panel" data-quiz><span class="ht-eyebrow">AVALIAÇÃO · CINCO QUESTÕES</span><h3>Responda antes de continuar</h3>${questions.map((q,i)=>`<fieldset class="ht-question"><legend>${i+1}. ${h(q.stem)} <small>(${h(q.points)} ponto(s))</small></legend>${q.options.map(o=>`<label class="ht-option"><input type="radio" name="${h(q.id)}" value="${h(o.id)}" ${answers[q.id]===o.id?'checked':''} required>${h(o.text)}</label>`).join('')}</fieldset>`).join('')}${button('quiz','Continuar para sugestões')}</form>`;
    else if(run.stage==='SUGGESTIONS')view=`<section class="ht-panel"><span class="ht-eyebrow">SUGESTÃO · TERCEIRA ATIVIDADE</span><h3>Como podemos melhorar este material?</h3>${area('suggestion','Sua sugestão',suggestion,'maxlength="6000"')}<p>Envie uma sugestão para concluir as três atividades. A pontuação da sugestão depende da análise do responsável.</p>${confirm?`<div class="ht-confirm" role="group" aria-label="Confirmação do envio"><h4>Confirmar o envio da tentativa ${attempts+1} de 2?</h4><p>As cinco respostas serão registradas. Esta confirmação consome uma tentativa.</p>${!suggestion.trim()?'<p>Sem sugestão, a pasta permanecerá amarela.</p>':''}${button('submit','Confirmar e enviar tentativa')}${button('cancel-confirm','Revisar sugestão','class="ht-secondary"')}</div>`:button('confirm','Revisar envio final')}</section>`;
    return readingView()+view+summary()+manageBar();
  }
  function editorView(){
    const e=editor,t=e.training,admin=isTrainingAdmin(profile);
    return `<form class="ht-editor" data-editor><div class="ht-editor-toolbar"><span class="ht-eyebrow">EDIÇÃO · VERSÃO ${h(t.version)}</span>${button('draft','Salvar rascunho','class="ht-secondary"')}${button('publish','Publicar treinamento')}${admin&&t.status==='PUBLISHED'&&t.syncStatus==='PENDING'&&t.source?.documentId&&t.source?.questionDocumentId?button('sync-drive','Sincronizar com o Drive','class="ht-secondary"'):''}</div><p class="ht-muted">A publicação usa a versão atual para detectar conflitos. O banco completo é preservado; selecione cinco questões.</p>${t.source?.pendingReviewPublication?'<p class="ht-notice">Publicado por decisão administrativa. A revisão institucional continua pendente e pode ser concluída neste editor.</p>':''}${t.source?.pendingInstitutionalReview?'<label class="ht-check ht-notice"><input name="institutionalReviewConfirmed" type="checkbox"> Conferi as pendências e as referências institucionais deste material para publicação.</label>':''}<div class="ht-form-grid">${field('title','Título',t.title)}<label class="ht-field">Categoria<select name="category">${categories.map(c=>`<option${c===t.category?' selected':''}>${h(c)}</option>`).join('')}</select></label>${field('subcategory','Subcategoria',t.subcategory)}<label class="ht-field">Público<select name="audienceGroup"><option value="GENERAL"${t.audienceGroup==='GENERAL'?' selected':''}>Geral</option><option value="RESTRICTED"${t.audienceGroup==='RESTRICTED'?' selected':''}>Restrito</option></select></label>${admin?field('managerUid','UID do gestor (opcional; vazio mantém com o administrador)',t.managerUid):`<p>Gestor responsável: ${h(t.managerUid || 'Administrador')}</p>`}</div><h3>Conteúdo</h3>${e.sections.map((s,i)=>`<section class="ht-panel">${field(`section-title-${i}`,'Título da seção',s.title)}<div class="ht-format" role="toolbar" aria-label="Formatação da seção ${i+1}">${[['bold','Negrito'],['italic','Itálico'],['insertUnorderedList','Lista'],['formatBlock','Título']].map(([c,l])=>button('format',l,`data-index="${i}" data-command="${c}" class="ht-secondary"`)).join('')}</div><iframe class="ht-edit-frame" title="Editor de conteúdo da seção ${i+1}" data-section="${i}" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe></section>`).join('')}${button('add-section','+ Adicionar seção','class="ht-secondary"')}<h3>Banco completo de questões</h3><p>Selecione exatamente cinco. As questões desmarcadas permanecem no banco.</p>${e.bank.map((q,i)=>`<fieldset class="ht-panel ht-bank"><legend>Questão ${i+1}</legend><label class="ht-check"><input type="checkbox" data-selected="${h(q.id)}"${e.selectedQuestionIds.includes(q.id)?' checked':''}> Incluir na avaliação</label>${area(`stem-${i}`,'Enunciado',q.stem)}${field(`points-${i}`,'Pontos',q.points,'number','min="0" max="100" step="0.01"')}${q.options.map((o,j)=>`<div class="ht-bank-option"><label class="ht-check"><input type="radio" name="correct-${i}" value="${h(o.id)}"${q.correctOptionId===o.id?' checked':''}>Correta</label>${field(`option-${i}-${j}`,`Alternativa ${j+1}`,o.text)}</div>`).join('')}${area(`comment-${i}`,'Comentário do gabarito',q.comment)}</fieldset>`).join('')}${button('add-question','+ Adicionar questão ao banco','class="ht-secondary"')}<h3>Sugestões recebidas</h3><p>Concessão manual única, de 0 a 2. Correções administrativas substituem o registro vigente.</p>${(e.suggestions||[]).map((s,i)=>`<section class="ht-panel"><h4>${h(s.uid)}</h4>${(s.attempts||[]).filter(a=>a.suggestion).map(a=>`<blockquote>${h(a.suggestion)}</blockquote>`).join('')||'<p>Sem sugestão registrada.</p>'}${s.suggestionDecision?`<p>Decisão vigente: ${h(s.suggestionDecision.points)} ponto(s) · ${h(s.suggestionDecision.note)}</p>`:''}${voluntaryParticipant(s.uid)?'<p>Participação opcional.</p>':s.uid===uid?'<p>A pontuação da própria sugestão não é permitida.</p>':s.suggestionDecision&&!admin?'<p>Decisão registrada. Correções são exclusivas do administrador.</p>':`${field(`review-points-${i}`,'Pontos',s.suggestionDecision?.points??0,'number','min="0" max="2" step="0.5"')}${area(`review-note-${i}`,'Justificativa da decisão',s.suggestionDecision?.note)}${button('review',s.suggestionDecision?'Corrigir decisão':'Registrar decisão',`data-index="${i}" class="ht-secondary"`)}`}</section>`).join('')||'<p>Nenhuma sugestão recebida.</p>'}<p class="ht-muted">Referências no Drive: ${h(({SYNCED:'Sincronizado',PENDING:'Pendente de solicitação'})[t.syncStatus] || t.sync?.status || t.syncStatus || 'estado de sincronização não informado pelo serviço')}. Publicar no PWA não indica sincronização concluída.</p></form>`;
  }
  let labelFrame;
  function scheduleCompactLabels(){
    if(!globalThis.requestAnimationFrame)return;
    globalThis.cancelAnimationFrame(labelFrame);
    labelFrame=globalThis.requestAnimationFrame(()=>{
      if(!alive||!root.classList.contains('ht-leaf-catalog'))return;
      for(const label of root.querySelectorAll('.ht-document-title')){
        if(!label.clientWidth)continue;
        const height=label.closest('button').getBoundingClientRect().height;
        const base=Math.min(13,Math.max(9,height*.32));
        label.style.fontSize=base+'px';
        const range=root.ownerDocument.createRange();range.selectNodeContents(label);
        const width=range.getBoundingClientRect().width;
        label.style.fontSize=Math.max(8,Math.min(base,base*(label.clientWidth-2)/Math.max(1,width)))+'px';
      }
    });
  }
  function render(){
    if(!alive)return;
    stopReading();
    dialog?.classList.toggle('management-area-dialog--catalog-banner',mode==='catalog');
    const level=mode==='catalog'?folderLevel():null;
    const leaf=Boolean(level&&!level.folders.length&&(level.trainings.length||manualVisible()));
    root.classList.toggle('ht-leaf-catalog',leaf);
    dialog?.classList.toggle('management-area-dialog--leaf-banner',leaf);
    root.classList.add('html-trainings');
    root.classList.toggle('ht-reading',mode==='participant'&&Boolean(content?.sections?.length));
    root.classList.toggle('ht-catalog-view',mode==='catalog');
    root.classList.toggle('ht-navigation-view',mode==='catalog'&&(folderPath.length<=1||folderLevel().folders.length>0));
    if(mode==='participant'&&active&&state?.uid===uid)rememberActivity(active,state);
    const selectionAction=canSelectActivity(active)?button('select-activity','USAR NESTA CONVOCAÇÃO'):'';
    root.innerHTML=top()+(error?`<p class="ht-error" role="alert">${h(error)}</p>`:'')+(notice?`<p class="ht-notice" role="status">${h(notice)}</p>`:'')+(mode==='catalog'?catalogue():mode==='select-activity'?selectionAction:mode==='participant'?participation():mode==='editor'&&editor?editorView():mode==='opening'?'<p class="ht-notice" role="status">Abrindo o texto do documento…</p>':'');
    if(mode==='participant'&&content?.sections?.length){
      const frame=root.querySelector('.ht-content-frame');
      if(frame){frame.addEventListener('load',()=>{
        if(!alive)return;const doc=frame.contentDocument;if(!doc)return;
        for(const name of ['copy','cut','contextmenu','dragstart','selectstart'])doc.addEventListener(name,e=>e.preventDefault());
        doc.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&['c','x','p','s','a'].includes(e.key.toLowerCase()))e.preventDefault();});
        if(readingPlan&&state?.run?.stage==='READING'){
          const token=revision;
          readingTracker=mountReadingTracker({frame,plan:readingPlan,section:readIndex,runId:state.run.id,
            call:(action,input)=>call(action,{trainingId:active.id,...input},token),
            onState(next){if(current(token))state=next;},
            onUpdate(progress){
              if(!current(token))return;
              const bar=root.querySelector('.ht-reading-validation progress'),label=root.querySelector('[data-reading-status]'),next=root.querySelector('[data-reading-next]');
              if(bar)bar.value=progress.percent;
              if(label){const seconds=Math.ceil(progress.remainingMs/1000);label.textContent=progress.paused||`Leitura validada: ${progress.percent}% · ${seconds?`tempo restante estimado: ${Math.floor(seconds/60)}min ${String(seconds%60).padStart(2,'0')}s`:'confirmando conclusão…'}`;if(progress.complete)label.textContent='Leitura desta seção validada. Você pode continuar.';}
              if(next){if(progress.complete)delete next.dataset.locked;else next.dataset.locked='true';next.disabled=busy||!progress.complete;}
            },
            onError(err){if(!current(token))return;if(err.status===401||err.status===403){fail(err);return;}const label=root.querySelector('[data-reading-status]');if(label)label.textContent=err.message||'Não foi possível validar a leitura. Reabra o documento para continuar.';}
          });
        }
      });frame.srcdoc=readerDocument(content?.sections?.[readIndex]?.html,uid,formatDisplayDate(new Date()));}
    }
    if(mode==='editor')root.querySelectorAll('[data-section]').forEach(frame=>{frame.srcdoc=readerDocument(editor.sections[Number(frame.dataset.section)].html,uid,'',true);});
    renderBusy();
    scheduleCompactLabels();
  }
  function resetCatalog({keepProgress=false}={}){
    stopReading();stopManual();revision++;progressGeneration++;
    if(!keepProgress)activityStates.clear();
    catalog=[];inactiveTrainings=[];active=null;content=null;editor=null;questions=[];state=null;readingPlan=null;
    answers={};suggestion='';submitRequest=null;mode='catalog';error='';notice='';
    auditCleanup?.();auditCleanup=null;
  }
  async function loadCatalog(options){
    resetCatalog(options);render();
    const res=await call('LIST',documentManager?{folderControl:true}:{},revision);
    const access=res.folderAccess||initialTrainingFolderAccess;
    if(watchingPolicy&&access.version!==confirmedPolicy?.version)return;
    folderAccess=watchingPolicy?confirmedPolicy:access;
    folderControlAvailable=res.canManageFolders===true;
    areaInactive=res.areaInactive===true&&!accessAdmin();
    restrictedNavigationAllowed=res.restrictedNavigationAllowed===true;
    if(!navigationAllowed(folderPath))folderPath=folderPath.slice(0,1);

    folderPaths=res.folderPaths||[];folderIndexReady=res.folderIndexReady!==false;
    catalog=(res.trainings||[]).filter(contentAllowed);
    inactiveTrainings=folderOperator()?(res.inactiveTrainings||[]):[];
    while(folderPath.length&&!branchOpen(folderPath))folderPath=folderPath.slice(0,-1);
    if(requestedTraining){
      const id=requestedTraining;
      requestedTraining='';
      if(catalog.some(training=>training.id===id)){await open(id);return;}
      const inactive=inactiveTrainings.find(training=>training.id===id);
      if(inactive){
        folderPath=trainingAccessPath(inactive);
        while(folderPath.length&&!branchOpen(folderPath))folderPath=folderPath.slice(0,-1);
      }else error='O treinamento indicado está indisponível para esta conta.';
      onActivityExit();
    }
    render();refreshVisibleActivities();
  }
  function applyFolderPolicy(next){
    if(!alive||!valid())return;
    if(!next){
      confirmedPolicy=null;operationId++;busy=false;resetCatalog();mode='denied';
      error='Não foi possível confirmar o acesso às pastas. Aguarde a conexão com o servidor.';render();
      return;
    }
    if(confirmedPolicy?.version===next.version&&JSON.stringify(confirmedPolicy.disabled)===JSON.stringify(next.disabled))return;
    confirmedPolicy={...next,disabled:[...next.disabled]};
    folderAccess=confirmedPolicy;
    operationId++;busy=false;
    void perform(loadCatalog);
  }
  async function open(id){
    const selected=catalog.find(t=>t.id===id);
    if(!selected||!contentAllowed(selected))return;
    revision++;progressGeneration++;const token=revision;error='';notice='';
    active=selected||null;content=null;state=null;mode='opening';render();
    const loaded=await loadHtmlTrainingDocument((action,input)=>call(action,input,token),{trainingId:id,version:selected?.version});
    if(!current(token))return;
    const opened=loaded.opened;
    active=opened.training;state=opened.state;questions=opened.questions||[];content=loaded.content;readingPlan=opened.readingPlan||null;
    if(readingPlan&&state?.run&&state.run.stage!=='COMPLETED'&&state.run.reading?.hash!==readingPlan.hash){state.run={...state.run,stage:'READING',readCount:0};}
    answers={...(state?.run?.answers||{})};suggestion='';confirm=false;submitRequest=null;editorParent='catalog';
    readIndex=state?.run?.stage==='READING'?Math.min(state.run.readCount||0,Math.max(0,content.sections.length-1)):0;
    mode='participant';render();
    // Show the authorized text before registering a new read. No attempt is consumed here.
    if((state?.attempts?.length||0)===0&&(!state?.run||state.run.stage==='COMPLETED')){
      const begun=await call('BEGIN',{trainingId:id,requestId:uuid()},token);
      state=begun.state;readIndex=0;render();
    }
  }
  async function edit(id){revision++;const token=revision;const result=await call('EDIT',{trainingId:id},token);editor={...result,selectedQuestionIds:[...(result.training.selectedQuestionIds||[])]};active=result.training;mode='editor';error='';notice='';render();}
  function collectEditor(){
    const form=root.querySelector('[data-editor]');if(!form)return;
    const f=new FormData(form),e=editor;
    for(const k of ['title','category','subcategory','audienceGroup'])e.training[k]=String(f.get(k)||'');
    if(e.training.folderPath){
      const rootPath=trainingAccessPath({category:e.training.category,subcategory:e.training.subcategory});
      e.training.folderPath=rootPath.length>1?[...rootPath,...e.training.folderPath.slice(2)]:rootPath;
    }
    if(isTrainingAdmin(profile))e.training.managerUid=String(f.get('managerUid')||'');
    e.sections.forEach((s,i)=>{s.title=String(f.get(`section-title-${i}`)||'');s.html=form.querySelector(`[data-section="${i}"]`)?.contentDocument?.querySelector('.material')?.innerHTML ?? s.html;});
    e.selectedQuestionIds=[...form.querySelectorAll('[data-selected]:checked')].map(el=>el.dataset.selected);
    e.institutionalReviewConfirmed=form.elements.institutionalReviewConfirmed?.checked===true;
    e.bank.forEach((q,i)=>{q.stem=String(f.get(`stem-${i}`)||'');q.points=Number(f.get(`points-${i}`));q.correctOptionId=String(f.get(`correct-${i}`)||'');q.comment=String(f.get(`comment-${i}`)||'');q.options.forEach((o,j)=>o.text=String(f.get(`option-${i}-${j}`)||''));});
  }
  async function publish(status){collectEditor();if(editor.selectedQuestionIds.length!==5)throw new Error('Selecione exatamente cinco questões do banco.');const e=editor;const res=await call('PUBLISH',{trainingId:active.id,expectedVersion:e.training.version,training:{...e.training,status},institutionalReviewConfirmed:e.institutionalReviewConfirmed===true,deferInstitutionalReview:isTrainingAdmin(profile)&&!!e.training.source?.pendingReviewPublication&&e.institutionalReviewConfirmed!==true,reviewDeferralReason:e.training.source?.pendingReviewPublication?.reason,sections:e.sections,bank:e.bank,selectedQuestionIds:e.selectedQuestionIds,auditSchema:e.auditSchema});active=res.training;catalog=catalog.map(t=>t.id===active.id?active:t);activityStates.delete(active.id);await edit(active.id);notice=status==='DRAFT'?'Rascunho salvo no serviço.':'Treinamento publicado no PWA. Consulte o estado da sincronização com o Drive.';render();}
  const click=event=>{
    const b=event.target.closest('[data-ht]');if(!b||!root.contains(b))return;
    if(b.disabled)return;
    const action=b.dataset.ht;
    if(action==='back'){goBack();return;}
    if(busy)return;
    if(action==='cancel-activity'&&activitySelection){activitySelection.cancel();return;}
    if(action==='format'){event.preventDefault();const frame=root.querySelector(`[data-section="${b.dataset.index}"]`);frame?.contentWindow?.focus();frame?.contentDocument?.execCommand(b.dataset.command,false,b.dataset.command==='formatBlock'?'h2':null);return;}
    perform(async()=>{
      if(action==='catalog'){onActivityExit();return loadCatalog();}
      if(action==='build-folder-index'){
        if(!accessAdmin())return;
        await call('BUILD_FOLDER_INDEX');await loadCatalog();return;
      }
      if(action==='toggle-document'){
        if(!folderOperator())return;
        const item=[...catalog,...inactiveTrainings,manualItem].find(t=>t.id===b.dataset.id);
        if(!item||item.status!=='PUBLISHED')return;
        const result=await call('SET_FOLDER_ACCESS',{path:trainingAccessPath(item),documentId:item.id,enabled:b.dataset.enabled==='true',expectedVersion:folderAccess.version});
        if(!watchingPolicy){folderAccess=result.folderAccess;await loadCatalog();}
        return;
      }
      if(action==='toggle-folder'){
        if(!folderOperator())return;
        const path=JSON.parse(b.dataset.folder),enabled=b.dataset.enabled==='true';
        const result=await call('SET_FOLDER_ACCESS',{path,enabled,expectedVersion:folderAccess.version});
        if(!watchingPolicy){folderAccess=result.folderAccess;await loadCatalog();}
        return;
      }

      if(action==='folder'){const path=JSON.parse(b.dataset.folder);if(!Array.isArray(path)||(path.length&&!validTrainingFolderPath(path))||!navigationAllowed(path)||path.length&&!branchOpen(path))return;folderPath=path;render();refreshVisibleActivities();return;}
      if(action==='open-biosafety-manual'&&mode==='catalog'&&manualAllowed()){
        const token=revision;
        const {mountBiosafetyManual}=await loadBiosafetyManual();
        if(!current(token)||!manualAllowed())return;
        mode='manual';render();
        const host=root.ownerDocument.createElement('div');
        root.append(host);
        manualCleanup=mountBiosafetyManual(host,{user,onBack:goBack,backLabel:'VOLTAR PARA OUTROS DOCUMENTOS'});
        return;
      }
      if(action==='select-activity'&&mode==='select-activity'&&canSelectActivity(active)){
        activitySelection.select(active.id,active.title);return;
      }
      if(action==='open'){
        if(!activitySelection)return open(b.dataset.id);
        const training=catalog.find(item=>item.id===b.dataset.id);
        if(training?.status==='PUBLISHED'&&contentAllowed(training)){
          active=training;mode='select-activity';render();
          root.querySelector('[data-ht="select-activity"]')?.focus();
        }
        return;
      }
      if(action==='edit'){
        const training=catalog.find(t=>t.id===b.dataset.id)||((active?.id===b.dataset.id)?active:null);
        if(!training||!contentAllowed(training)||!canManageTraining(training,user,profile))return;
        editorParent=mode==='participant'?'participant':'catalog';return edit(b.dataset.id);
      }
      if(action==='audit'){
        const result=await call('EDIT',{trainingId:active.id});
        if(!result.auditSchema)throw new Error('Modelo de auditoria não disponível para esta ROP.');
        auditCleanup?.();auditCleanup=mountTrainingAudit(root,{training:active,schema:result.auditSchema,api:async(...args)=>{try{return await call(...args);}catch(err){if(err.status===401||err.status===403||err.code==='SESSION_CHANGED')fail(err);throw err;}},isActive:()=>current(revision)});return;
      }
      if(action==='begin'){const res=await call('BEGIN',{trainingId:active.id,requestId:uuid()});state=res.state;readIndex=0;answers={};suggestion='';render();return;}
      if(action==='previous'){readIndex=Math.max(0,readIndex-1);render();return;}
      if(action==='browse-next'){readIndex=Math.min(content.sections.length-1,readIndex+1);render();return;}
      if(action==='read'){
        if(readIndex<(state.run.readCount||0)){readIndex++;render();return;}
        if(readingPlan&&(!readingTracker||!await readingTracker.flush()))throw new Error('Percorra todos os trechos e conclua o tempo de leitura antes de continuar.');
        const res=await call('READ',{trainingId:active.id,runId:state.run.id,index:readIndex});state=res.state;
        if(state.run.stage==='READING')readIndex=Math.min(state.run.readCount,content.sections.length-1);render();return;
      }
      if(action==='ack'){if(!root.querySelector('[name=ack]')?.checked)throw new Error('Marque a declaração de ciência para continuar.');state=(await call('ACK',{trainingId:active.id,runId:state.run.id,accepted:true})).state;render();return;}
      if(action==='quiz'){const form=root.querySelector('[data-quiz]');if(!form.reportValidity())return;answers=Object.fromEntries(new FormData(form));state=(await call('QUIZ',{trainingId:active.id,runId:state.run.id,answers})).state;render();return;}
      if(['confirm','cancel-confirm','submit'].includes(action)){
        suggestion=root.querySelector('[name=suggestion]')?.value || '';
        if(action==='confirm'){confirm=true;render();return;}
        if(action==='cancel-confirm'){confirm=false;render();return;}
        submitRequest??=uuid();
        const res=await call('SUBMIT',{trainingId:active.id,runId:state.run.id,requestId:submitRequest,suggestion});
        state=res.state;confirm=false;
        const item=res.score?.items?.[active.id];
        const points=item?[item.acknowledgement,item.test,item.suggestion]:[];
        notice=voluntaryParticipant(uid)&&!unscoredParticipant(uid)?'Tentativa registrada. Sua pontuação é privada.':unscoredParticipant(uid)?'Tentativa registrada sem pontuação no desempenho.':points.length&&points.every(Number.isFinite)
          ?'Tentativa registrada. Pontuação deste treinamento: '+points.reduce((sum,value)=>sum+value,0).toLocaleString('pt-BR',{maximumFractionDigits:2})+'.'
          :'Tentativa registrada. Consulte a pontuação em Desempenho.';
        root.dispatchEvent(new CustomEvent('html-training-score-updated',{bubbles:true,detail:{trainingId:active.id,score:res.score}}));render();return;
      }
      if(action==='sync-drive'){
        const t=editor?.training;
        if(!isTrainingAdmin(profile)||t?.status!=='PUBLISHED'||t.syncStatus!=='PENDING')return;
        collectEditor();
        if(!window.confirm('Sincronizar a versão publicada '+t.version+' de “'+t.title+'” e seu gabarito nos dois arquivos vinculados? Alterações não publicadas ficam de fora. Use a conta com acesso de edição e aguarde a confirmação.'))return;
        const token=await authorizeDrive();
        if(editor?.training!==t)return;
        const result=await call('SYNC_DRIVE',{trainingId:t.id,expectedVersion:t.version,token});
        t.source=result.source;t.syncStatus=result.syncStatus;
        notice='Documento, questões e gabarito conferidos no Google Drive.';render();return;
      }
      if(action==='publish'||action==='draft')return publish(action==='publish'?'PUBLISHED':'DRAFT');
      if(action==='add-section'){collectEditor();editor.sections.push({id:uuid(),title:'Nova seção',html:'<p>Escreva o conteúdo.</p>'});render();return;}
      if(action==='add-question'){collectEditor();const id=uuid();editor.bank.push({id,stem:'',points:1,correctOptionId:'a',options:['a','b','c','d'].map(id=>({id,text:''}))});render();return;}
      if(action==='review'){
        const i=Number(b.dataset.index),s=editor.suggestions[i];const points=Number(root.querySelector(`[name="review-points-${i}"]`).value),note=root.querySelector(`[name="review-note-${i}"]`).value;
        collectEditor();await call('REVIEW',{trainingId:active.id,uid:s.uid,expectedVersion:s.version,points,note});const fresh=await call('EDIT',{trainingId:active.id});editor.suggestions=fresh.suggestions;notice='Decisão manual registrada. O valor vigente substitui a concessão anterior.';render();
      }
    });
  };
  root.addEventListener('click',click);
  const preventSubmit=event=>event.preventDefault();
  root.addEventListener('submit',preventSubmit);
  const resize=()=>{if(alive&&mode==='catalog')scheduleCompactLabels();};
  globalThis.addEventListener?.('resize',resize);
  globalThis.visualViewport?.addEventListener('resize',resize);
  root.ownerDocument?.fonts?.ready.then(()=>{if(alive)scheduleCompactLabels();});
  root.classList.add('html-trainings');root.innerHTML='<p class="ht-notice" role="status">Consultando treinamentos autorizados…</p>';
  (async()=>{
    try{
      if(!uid)throw new Error('Entre com sua conta institucional para acessar os treinamentos.');
      let subscribe=providedSubscription;
      if(!api){
        const client=await createHtmlTrainingClient(user);if(!alive)return;
        api=client.api;valid=client.valid;subscribe=client.subscribeFolderAccess;
        unsubscribe=client.subscribeInvalidated(()=>fail(Object.assign(new Error('Sua sessão mudou. Entre novamente.'),{code:'SESSION_CHANGED'})));
      }
      if(!current(revision))return;
      if(subscribe){
        watchingPolicy=true;unsubscribePolicy=subscribe(applyFolderPolicy);return;
      }
      await loadCatalog();
    }catch(err){fail(err);}
  })();
  const cleanup = () => {globalThis.cancelAnimationFrame?.(labelFrame);globalThis.removeEventListener?.('resize',resize);globalThis.visualViewport?.removeEventListener('resize',resize);root.removeEventListener('click',click);root.removeEventListener('submit',preventSubmit);stop();};
  cleanup.goBack=goBack;
  return cleanup;
}

