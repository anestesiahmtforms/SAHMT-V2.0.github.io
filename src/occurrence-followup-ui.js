import {monthlyGraTools} from './gra-month-tools.js';
import {prepareGraMonth} from './gra-preparation-ui.js';
import {graMonthPath,graFormPath} from './gra-folders.js';
import {graMonthStatus,graPresentationEntries} from './gra-month.js';
import {graProtocolLabel} from './gra-event-ui.js';
import {openGra} from './gra-cycle-ui.js';
import {occurrenceStamp,occurrenceTime} from './occurrence-time.js';
import {formatDisplayDate} from './date-format.js';
import {
  OCCURRENCE_FORMS, OCCURRENCE_GROUPS,
  getOccurrenceForm, occurrenceProtocol, occurrenceAuthorLabel, withOccurrencePatientFields, occurrenceActionFollowupFields
} from './occurrence-schema.js';
import {escapeNoticeHtml as escape} from './communication-notice-text.js';
import {mountOccurrenceQuestionnaire} from './occurrence-questionnaire-ui.js';
import {bindOccurrencePromptActions} from './occurrence-ai-ui.js';
import {occurrenceAnalysisState,occurrenceChainState,setOccurrenceAnalysisState,graInvitation} from './occurrence-analysis-state.js';
import {occurrenceTopicLabel, occurrenceSubtopicMarker} from './occurrence-navigation-labels.js';
import {participationContent} from './gra-participation.js';
import {mountGraGroupDocuments,mountGraManagerAccess} from './occurrence-document-workflow-ui.js';

const dateLabel = (value,kind) => kind === 'date' ? formatDisplayDate(value) : value;
const labelFor = entry => entry.title || getOccurrenceForm(entry.formId)?.title || 'Ocorrência';
const originTitles = {app:'OCORRÊNCIAS - SAHMT',hospital:'OCORRÊNCIAS - NÚCLEO DE SEGURANÇA'};
const pageSize = 30;
const protocolLabel = entry => entry.gra?.ids?.length>1?graProtocolLabel(entry.gra.protocols):occurrenceProtocol(entry);

function authorMarkup(original) {
  return '<p data-occurrence-author><strong>Autor do registro:</strong> '+escape(occurrenceAuthorLabel(original))+'</p>';
}

function descriptionMarkup(entry,original) {
  const form = getOccurrenceForm(entry.formId);
  const record=original??entry;
  const values={...record.classification,...record.details,...record.details?.actionFollowup};
  const fields=original
    ? [...withOccurrencePatientFields([...form.classification,...form.fields]),...occurrenceActionFollowupFields(form)]
    : [...form.classification,...form.fields];
  const details = fields.flatMap(field => {
    const value = values[field.id];
    return typeof value === 'string' && value ? [[field.label,dateLabel(value,field.type)]] : [];
  });
  if(record.occurredOn)details.unshift(['Data da ocorrência',formatDisplayDate(record.occurredOn)]);
  const description=original?original.description:entry.analysisStarted===true?(entry.preparedDescription??entry.description):entry.description;
  return '<article class="occurrence-followup-report"><h4'+(entry.origin==='hospital'?' class="occurrence-hospital-title"':'')+'>'+
    escape(entry.origin==='app'&&entry.analysisStarted?'ANÁLISE PELA EQUIPE':original?.occurrence||labelFor(entry))+
    '</h4><p data-occurrence-description'+(description?'':' hidden')+'>'+escape(description)+'</p>'+
    '<dl>'+details.map(([label,value])=>'<div><dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl></article>';
}

export function mountOccurrenceFollowup(host,{
  graRequest,graFolders,repository,uid,isCurrent,groupsMarkup,canInteract,canShowHospital,isAdministrator,onChainChanged,onProgress
}) {
  host.innerHTML='<dialog class="occurrence-dialog occurrence-followup" aria-labelledby="occurrence-followup-title">'+
    '<div class="occurrence-dialog__form"><header class="occurrence-dialog__header">'+
    '<h3 id="occurrence-followup-title" tabindex="-1">OCORRÊNCIAS - SAHMT</h3></header>'+
    '<div class="occurrence-dialog__body" data-followup-body></div>'+
    '<footer class="occurrence-dialog__footer occurrence-dialog__footer--single"><div data-followup-interaction hidden></div>'+
    '<div class="occurrence-ai-actions" data-occurrence-ai-actions hidden></div><div class="occurrence-result-actions" data-followup-result hidden></div>'+
    '<button type="button" class="secondary-button" data-followup-back>VOLTAR</button></footer></div></dialog>';
  const dialog=host.querySelector('dialog'),body=host.querySelector('[data-followup-body]'),heading=host.querySelector('h3');
  const promptActions=host.querySelector('[data-occurrence-ai-actions]');
  const interactionActions=host.querySelector('[data-followup-interaction]');
  const resultActions=host.querySelector('[data-followup-result]');
  let graController;
  let revision=0,group='',origin='app',formId='',shown=pageSize,back=()=>dialog.close(),writing=false;
  let overview=null,overviewRequest=null,graEditor=Promise.resolve(false);
  const responses=new Set();
  function paintProgress(button,entries){
    if(origin!=='app'||!entries.length)return;
    const complete=e=>e.acknowledged===true;
    button.dataset.progressColor=entries.every(complete)?'green':
      entries.some(e=>complete(e)||e.responded||responses.has(e.id))?'yellow':'red';
  }
  function updateParent(){
    if(origin!=='app'||!overview)return;
    const colors=overview.map(e=>e.acknowledged?'green':responses.has(e.id)||e.responded?'yellow':'red');
    onProgress?.(colors.every(c=>c==='red')?'red':colors.every(c=>c==='green')?'green':'yellow');
  }
  const groupForms=()=>OCCURRENCE_FORMS.filter(form=>form.group===group);
  function render(title,markup,nextBack) {
    graController?.abort();
    graController=new AbortController();
    const version=++revision;
    heading.textContent=title;
    body.innerHTML=markup;
    for(const actions of [promptActions,interactionActions,resultActions]){
      actions.replaceChildren();
      actions.hidden=true;
    }
    body.scrollTop=0;
    back=nextBack;
    heading.focus({preventScroll:true});
    return ()=>isCurrent()&&dialog.open&&version===revision;
  }

  async function fetchOverview(source) {
    const records=[];
    let after=null;
    do {
      const page=await repository.listFollowups({uid,origin:source,after});
      if (!isCurrent()||!dialog.open) throw new Error('OCCURRENCE_SESSION_CHANGED');
      records.push(...page.entries.filter(entry=>entry.origin===source));
      after=page.next;
    } while(after);
    if (source==='app') records.sort((first,second)=>(second.sequence??0)-(first.sequence??0));
    return records;
  }

  function getOverview(refresh=false) {
    if (overviewRequest) return overviewRequest;
    if (overview&&!refresh) return Promise.resolve(overview);
    const request=fetchOverview(origin).then(records=>{
      if(overviewRequest===request){overview=records;updateParent();}
      return records;
    }).finally(()=>{
      if(overviewRequest===request)overviewRequest=null;
    });
    overviewRequest=request;
    return request;
  }

  async function participation(){
    if(origin!=='app'||!isAdministrator()||!canInteract())return;
    const current=render('Participação da Equipe','<p role="status">Conferindo as análises ativas…</p>',groups);
    try{
      const data=await graRequest('participation',{},graController.signal);
      if(!current()||!isAdministrator())return;
      body.innerHTML=participationContent(data);
    }catch(error){
      if(!current())return;
      const code=/^(FI|FK|GRA)_[A-Z0-9_]{1,64}$/.test(error?.code)?error.code:'CONSULTA_INDISPONIVEL';
      body.innerHTML='<p role="status">Não foi possível conferir a participação da equipe. ('+code+')</p><button type="button" class="secondary-button" data-refresh-team>Tentar novamente</button>';
    }
    body.querySelector('[data-refresh-team]').onclick=participation;
  }

  function groups() {
    const current=render(originTitles[origin],
      '<div class="occurrence-followup-list">'+groupsMarkup()+'</div><p role="status" data-followup-status></p>'+
        '<div data-gra-group-tools></div><div data-gra-access></div>',
      ()=>dialog.close());
    heading.classList.toggle('occurrence-hospital-heading',origin==='hospital');
    if(origin==='app'&&isAdministrator()&&canInteract())
      mountGraManagerAccess(body.querySelector('[data-gra-access]'),{repository,uid,current,onParticipation:participation});
    const buttons=[...body.querySelectorAll('[data-occurrence-group]')];
    const status=body.querySelector('[data-followup-status]');
    for(const button of buttons)graFolders?.attach(button,origin+'/'+button.dataset.occurrenceGroup,{status});
    if(buttons.every(b=>b.hidden))status.textContent='Nenhum grupo de análise ativo.';
    for(const button of buttons)button.addEventListener('click',()=>{
      if(button.hidden)return;
      group=button.dataset.occurrenceGroup;
      const forms=groupForms();
      if (forms.length!==1) {categories();return;}
      formId=forms[0].id;
      months();
    });
    void Promise.all([getOverview(),graEditor]).then(([items,canEdit])=>{
      if(!current())return;
      for(const button of buttons) {
        const theme=button.dataset.occurrenceGroup;
        const groupEntries=items.filter(entry=>getOccurrenceForm(entry.formId)?.group===theme);
        setOccurrenceAnalysisState(button,occurrenceChainState(groupEntries,origin),origin);
        paintProgress(button,groupEntries);
      }
      if(origin==='app'&&(canEdit||isAdministrator())&&canInteract())showGroupTools(items,current,groups,true);
    }).catch(()=>{
      if(current())body.querySelector('[data-followup-status]').textContent='Não foi possível consultar a situação das análises.';
    });
  }

  function categories() {
    const title=occurrenceTopicLabel(OCCURRENCE_GROUPS.find(item=>item.id===group));
    const current=render(title,'<div class="occurrence-followup-list">'+groupForms().map(form=>
      '<button type="button" class="occurrence-form-launch" data-followup-form="'+form.id+'">'+
      '<span>'+occurrenceSubtopicMarker(form)+escape(form.title)+'</span></button>'
    ).join('')+'</div><div data-gra-group-tools></div>',groups);
    const buttons=[...body.querySelectorAll('[data-followup-form]')];
    const notice=document.createElement('p');notice.setAttribute('role','status');body.append(notice);
    for(const button of buttons)graFolders?.attach(button,graFormPath(origin,button.dataset.followupForm),{status:notice});
    if(buttons.every(b=>b.hidden))notice.textContent='Nenhum tema ativo neste grupo.';
    for(const button of buttons)button.addEventListener('click',()=>{
      if(button.hidden)return;
      formId=button.dataset.followupForm;
      months();
    });
    void Promise.all([getOverview(),graEditor]).then(([items,canEdit])=>{
      if(!current())return;
      for(const button of buttons) {
        const groupEntries=items.filter(entry=>entry.formId===button.dataset.followupForm);
        setOccurrenceAnalysisState(button,occurrenceChainState(groupEntries,origin),origin);
        paintProgress(button,groupEntries);
      }
      if(origin==='app'&&canEdit&&canInteract())
        showGroupTools(items.filter(entry=>getOccurrenceForm(entry.formId)?.group===group),current,categories);
    }).catch(()=>{});
  }

  function showGroupTools(items,current,reopen,all=false) {
    if(graRequest)items=items.filter(e=>!e.gra&&e.analysisStarted);
    if(!items.length)return;
    mountGraGroupDocuments(body.querySelector('[data-gra-group-tools]'),{
      items,repository,uid,all,current:()=>current()&&canInteract(),
      onPublished:entry=>{
        entry.analysisStarted=true;
        overview=null;
        onChainChanged?.();
      },
      onComplete:()=>{if(current())reopen();}
    });
  }

  const comparisons=new Map();
  let selectedPeriod=null;
  function monthLabel(period){
    if(!period)return 'Mês de registro indisponível';
    const [year,month]=period.split('-');
    const name=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(+year,+month-1,1)));
    return name[0].toUpperCase()+name.slice(1)+' de '+year;
  }
  function months(){
    selectedPeriod=null;
    if(origin!=='app'||!graRequest){records();return;}
    const current=render(getOccurrenceForm(formId).title,
      '<div class="occurrence-followup-list" data-gra-months></div><p role="status">Consultando meses de registro…</p>',
      groupForms().length===1?groups:categories);
    const list=body.querySelector('[data-gra-months]'),status=body.querySelector('[role=status]');
    getOverview().then(items=>{
      if(!current())return;
      const rows=items.filter(e=>e.formId===formId);
      if(rows.length&&rows.every(e=>e.registrationPeriod===undefined)){records();return;}
      const periods=[...new Set(rows.map(e=>e.registrationPeriod||''))].sort().reverse();
      status.textContent=rows.length?'':isAdministrator()?'Nenhuma ocorrência registrada neste tema.':'Nenhuma análise disponível neste tema.';
      for(const period of periods){
        const entries=rows.filter(e=>(e.registrationPeriod||'')===period);
        const button=document.createElement('button');
        button.className='occurrence-form-launch';button.type='button';button.dataset.graMonth=period;
        const label=document.createElement('span');
        label.textContent=monthLabel(period)+' · '+entries.length+(entries.length===1?' registro':' registros');
        const rowsForMonth=graPresentationEntries(entries);
        if(rowsForMonth.length<entries.length){
          const count=rowsForMonth.filter(e=>occurrenceAnalysisState(e)!=='preparing').length;
          label.textContent+=' · '+count+(count===1?' análise':' análises');
        }
        button.append(label);
        const state=graMonthStatus(period,entries);
        button.dataset.analysisState='monthly-deadline';
        button.dataset.deadlineColor=state.color;
        const detail=document.createElement('small');
        detail.textContent=state.label+(state.deadline?' · Prazo até '+formatDisplayDate(state.deadline):'');
        label.append(detail);
        button.onclick=()=>{if(current()&&!button.hidden){selectedPeriod=period;records();}};
        list.append(button);
        if(period)graFolders?.attach(button,graMonthPath(formId,period),{id:entries[0].id,label:monthLabel(period),status});
      }
    }).catch(()=>{if(current())status.textContent='Não foi possível consultar os meses. Volte e tente novamente.';});
  }

  function records(resume=false,publishedCount=0) {
    if (!resume) shown=pageSize;
    const current=render(getOccurrenceForm(formId).title+(selectedPeriod===null?'':' · '+monthLabel(selectedPeriod)),
      '<button type="button" class="secondary-button" data-gra-prepare hidden>PREPARO DAS OCORRÊNCIAS</button><div class="occurrence-followup-list" data-followup-entries></div>'+
      '<p role="status" data-followup-status></p><div class="occurrence-followup-list">'+
      '<button type="button" class="secondary-button" data-followup-more hidden>CARREGAR MAIS</button>'+
      '<button type="button" class="secondary-button" data-followup-refresh>ATUALIZAR REGISTROS</button></div>'+
      '<div data-gra-group-tools></div>',selectedPeriod!==null?months:groupForms().length===1?groups:categories);
    const list=body.querySelector('[data-followup-entries]'),status=body.querySelector('[data-followup-status]'),
      more=body.querySelector('[data-followup-more]'),refresh=body.querySelector('[data-followup-refresh]');
    if(Number.isInteger(publishedCount)&&publishedCount>0){
      const notice=document.createElement('p');
      notice.setAttribute('role','status');notice.className='gra-release-notice';
      notice.textContent=graFolders&&!graFolders.open(graMonthPath(formId,selectedPeriod))?
        'Fase I preparada. A equipe terá acesso quando a pasta do mês e as pastas superiores estiverem ativas.':
        'Fase I liberada · '+publishedCount+(publishedCount===1?' análise publicada.':' análises publicadas.');
      body.prepend(notice);
    }
    let originals=[],found=[],loading=false;
    const editorAccess=()=>origin==='app'?(isAdministrator()?Promise.resolve(true):graEditor):canShowHospital()
      ?repository.descriptionAccess({uid}).catch(()=>false):Promise.resolve(false);
    let editor=editorAccess();
    const monthly=selectedPeriod!==null&&origin==='app'&&graRequest;
    const prepare=body.querySelector('[data-gra-prepare]');
    const inMonth=items=>items.filter(e=>e.formId===formId&&(selectedPeriod===null||(e.registrationPeriod||'')===selectedPeriod));
    function startPreparation(entries){
      const active=render('Preparo das ocorrências',
        '<p role="status">Abrindo o preparo…</p><button type="button" class="secondary-button" hidden>Tentar novamente</button>',
        ()=>records(true));
      const message=body.querySelector('[role=status]'),retry=body.querySelector('button');
      let monthOff;
      try{
        monthOff=graFolders&&!graFolders.open(graMonthPath(formId,selectedPeriod));
      }catch{
        message.textContent='Não foi possível verificar a pasta do mês.';
        retry.hidden=false;
        retry.onclick=async()=>{
          if(!active()||!canInteract()){
            message.textContent='Reabra o acompanhamento para verificar sua sessão e seu acesso.';
            return;
          }
          retry.disabled=true;
          message.textContent='Atualizando acesso…';
          try{
            await graFolders.load(true);
            if(!active())return;
            if(!canInteract()){records(true);return;}
            startPreparation(entries);
          }catch{
            if(active()){
              message.textContent='Não foi possível atualizar o acesso. Verifique a conexão.';
              retry.disabled=false;
            }
          }
        };
        return;
      }
      prepareGraMonth({
        getSignal:()=>graController.signal,isAdministrator,entries,body,monthOff,period:selectedPeriod,title:getOccurrenceForm(formId).title+' · '+monthLabel(selectedPeriod),
        render:(...args)=>{
          const check=render(...args);
          return ()=>check()&&canInteract();
        },
        cache:comparisons,back:count=>records(true,count),
        request:(action,input)=>{
          if(!canInteract())throw Error('OCCURRENCE_PERMISSION_DENIED');
          return graRequest(action,input,graController.signal);
        },
        refresh:async()=>{
          const [items,allowed]=await Promise.all([getOverview(true),isAdministrator()||repository.graAccess({uid})]);
          if(!allowed)throw Error('OCCURRENCE_PERMISSION_DENIED');
          return ()=>startPreparation(inMonth(items));
        },
        original:async entry=>{
          const options={uid,id:entry.id};
          let data;
          try{data=await repository.readOccurrenceFollowup({...options,includeOriginal:isAdministrator()});}
          catch(error){
            if(!isAdministrator()||error.code!=='permission-denied')throw error;
            data=await repository.readOccurrenceFollowup(options);
          }
          if(!data.entry)throw Error('OCCURRENCE_RECORD_NOT_FOUND');
          const admin=isAdministrator()&&data.entry.origin==='app';
          return (admin?authorMarkup(data.original):'')+
            descriptionMarkup({...data.entry,analysisStarted:false},admin?data.original:undefined);
        },
        changed:()=>{overview=null;onChainChanged?.();}
      });
    }
    function showEntries(canEdit=false) {
      if(monthly){
        prepare.hidden=!canEdit||!canInteract();
        prepare.onclick=()=>{
          if(!current()||!canEdit||!canInteract()){
            prepare.after(status);
            status.textContent='Preparo indisponível. Reabra o acompanhamento para verificar sua sessão e seu acesso.';
            return;
          }
          startPreparation(originals);
        };
        refresh.hidden=true;
        shown=found.length;
      }
      list.innerHTML=found.slice(0,shown).map(entry=>
        '<button type="button" class="occurrence-form-launch" data-followup-record="'+escape(entry.id)+'">'+
        '<span class="'+(entry.origin==='hospital'?'occurrence-hospital-title':'')+'"><strong>'+escape(protocolLabel(entry))+
        '</strong> · '+escape(monthly?
          occurrenceAnalysisState(entry)==='preparing'?'Aguardando preparo':entry.analysisClosed?'Fase II disponível':entry.gra?.prepared&&canEdit?'Fase II · Revisar e liberar':entry.responsesClosedAt||entry.gra?.expired?'Fase I encerrada':'Fase I disponível':labelFor(entry))+
        occurrenceStamp('Registro',entry.createdAt)+occurrenceStamp('Resultado',entry.resultAt)+
        occurrenceStamp('Sua ciência',entry.acknowledgedAt)+'</span></button>').join('');
      for(const [index,button] of [...list.querySelectorAll('button')].entries()) {
        const state=occurrenceAnalysisState(found[index]);
        setOccurrenceAnalysisState(button,state,origin);
        paintProgress(button,[found[index]]);
        const row=found[index];
        const phase=row.gra?.expired!==undefined?(graInvitation(row.gra)?'Fase '+graInvitation(row.gra).phase:null):state==='awaiting-acknowledgement'?'Fase II':
          state==='pre-analysis'&&!row.responded&&!responses.has(row.id)?'Fase I':null;
        if(phase&&canInteract()&&row.origin==='app'&&(!graFolders||graFolders.open(graMonthPath(row.formId,row.registrationPeriod)))){
          button.dataset.aneKey='gra-'+(row.gra?.id||row.id);
          const task=graInvitation(row.gra);
          if(task?.priority)button.dataset.aneDue=String(task.dueAt);
          button.dataset.anePending=protocolLabel(row)+' · '+phase;
        }
        button.disabled=state==='preparing'&&(!!monthly||!canEdit);
      }

      status.textContent=found.length?'':'Nenhuma ocorrência registrada neste tema.';
      more.hidden=shown>=found.length;
      if(monthly&&canEdit&&canInteract()){
        const host=body.querySelector('[data-gra-group-tools]');
        host.className='occurrence-followup-list';
        monthlyGraTools({host,entries:found,period:selectedPeriod,formId,current,canInteract,
          request:(action,input)=>graRequest(action,input,graController.signal),reload:()=>records(true),
          changed:()=>{overview=null;onChainChanged?.();}});
      }
    }
    async function load(force=false) {
      if (loading || !current()) return;
      loading=true;refresh.disabled=true;
      if(force)editor=editorAccess();
      status.textContent='Carregando ocorrências…';
      try {
        const [items,canEdit]=await Promise.all([getOverview(force),editor]);
        if (!current()) return;
        originals=inMonth(items);
        found=monthly?graPresentationEntries(originals):originals;
        if(force)shown=pageSize;
        showEntries(canEdit);
        if(!monthly&&origin==='app'&&canEdit&&canInteract())showGroupTools(found,current,()=>records(true));
      } catch {
        if(current())status.textContent='Não foi possível consultar as ocorrências.';
      } finally {loading=false;refresh.disabled=false;}
    }
    list.addEventListener('click',event=>{
      const button=event.target.closest('[data-followup-record]');
      if(button&&!button.disabled&&current())void openDetail(found.find(entry=>entry.id===button.dataset.followupRecord),editor,current);
    });
    more.addEventListener('click',()=>void editor.then(canEdit=>{if(current()){shown+=pageSize;showEntries(canEdit);}}));
    refresh.addEventListener('click',()=>void load(true));
    void load();
  }

  async function openDetail(entry,editor,current,returnToAne) {
    if(entry.origin!=='app'){detail(entry,editor,entry);return;}
    const canEdit=await editor;
    if(!current())return;
    if(graRequest&&entry.gra){
      return openGra({entry:{...entry,title:entry.title||labelFor(entry),paused:graFolders&&!graFolders.open(graMonthPath(entry.formId,entry.registrationPeriod))},request:(action,input)=>{
          graController=new AbortController();
          return graRequest(action,input,graController.signal);
        },render,body,canInteract,
        changed:()=>{overview=null;onChainChanged?.();},returnToAne,back:returnToAne||(()=>records(true))});
    }
    if(!canEdit){detail(entry,editor,entry);return;}
    const pending=render(occurrenceProtocol(entry),'<p role="status">Abrindo ocorrência…</p>',()=>records(true));
    try{
      const {entry:promptSource,original}=await repository.readOccurrenceFollowup({uid,id:entry.id,
        includeOriginal:isAdministrator()&&!entry.responsesClosedAt&&!entry.analysisClosed});
      if(!pending())return;
      if(!promptSource)throw Error('OCCURRENCE_RECORD_NOT_FOUND');
      detail(entry,editor,promptSource,original);
    }catch{
      if(pending())body.querySelector('[role="status"]').textContent='Não foi possível abrir a ocorrência. Volte e tente novamente.';
    }
  }

  async function registrationReview(host,entry,isCurrent){
    if(!host||!repository.readRegistrationReview)return;
    host.innerHTML='<h4>Registro para a meta mensal</h4><p role="status">Consultando revisão…</p>';
    const status=host.querySelector('[role="status"]');
    let review;
    try{review=await repository.readRegistrationReview({uid,id:entry.id});}
    catch{if(isCurrent())status.textContent='Não foi possível consultar a revisão.';return;}
    if(!isCurrent())return;
    const showStatus=()=>{
      status.textContent=review?.status==='ANNULLED'?'Registro anulado para a pontuação.':'Registro identificado conta automaticamente para a meta mensal.';
      if(occurrenceTime(review?.updatedAt))status.textContent+=' Revisão em '+occurrenceTime(review.updatedAt)+'.';
      if(review?.reason)status.textContent+=' Motivo: '+review.reason;
    };
    showStatus();
    if(review?.status==='ANNULLED')return;
    const form=document.createElement('form');
    form.innerHTML='<label>Motivo para anular<textarea name="reason" minlength="5" maxlength="500"></textarea></label>'+
      '<small>Ao anular uma duplicata, informe o protocolo original no motivo.</small>'+
      '<button type="submit" class="secondary-button" value="ANNULLED">Anular registro para pontuação</button>';
    host.append(form);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!isCurrent()||writing||!event.submitter)return;
      const reason=form.elements.reason.value.trim();
      if(reason.length<5){status.textContent='Informe o motivo da anulação.';return;}
      writing=true;
      const buttons=[...form.querySelectorAll('button')];
      buttons.forEach(button=>button.disabled=true);
      try{
        await repository.reviewRegistration({uid,id:entry.id,status:'ANNULLED',reason});
        if(isCurrent()){
          review={status:'ANNULLED',reason};
          showStatus();
          form.remove();
        }
      }catch{
        if(isCurrent())status.textContent='Não foi possível confirmar a revisão. Confira se o registro é identificado e se sua autorização está ativa.';
      }finally{
        writing=false;
        if(isCurrent())buttons.forEach(button=>button.disabled=false);
      }
    };
  }

  function detail(entry,canEdit,promptSource,original) {
    const label=occurrenceProtocol(entry);
    const sahmt=entry.origin==='app';
    const mayShowOriginal=!sahmt||isAdministrator()&&!entry.analysisStarted&&!entry.analysisClosed;
    const report=sahmt&&entry.analysisClosed?'':descriptionMarkup(
      !sahmt||!entry.analysisStarted?promptSource:entry,mayShowOriginal?original:undefined);
    // Keep identity separate from the redacted description, questionnaire and AI context.
    const author=sahmt&&isAdministrator()&&!entry.responsesClosedAt&&!entry.analysisClosed&&
      !promptSource.responsesClosedAt&&!promptSource.analysisClosed?authorMarkup(original):'';
    const questionnaire='<div data-occurrence-questionnaire></div>';
    const times=occurrenceStamp('Registro',promptSource.createdAt??entry.createdAt)+
      occurrenceStamp('Encerramento das respostas',promptSource.responsesClosedAt);
    const current=render(label,times+author+(entry.analysisClosed===true?questionnaire+report:report+questionnaire)+
      (sahmt?'<section data-occurrence-registration-review hidden></section>':'')+
      '<div data-occurrence-ai-panel></div>',()=>records(true));
    heading.classList.toggle('occurrence-hospital-heading',entry.origin==='hospital');
    const promptPanel=body.querySelector('[data-occurrence-ai-panel]');
    let closePromptInteraction;
    const editor=canEdit.then(allowed=>allowed&&current());
    if(sahmt&&original?.anonymous!==true)void editor.then(async allowed=>{
      if(!allowed)return;
      const standard=promptSource.createdAt?.toMillis?.()>=Date.parse('2026-12-01T03:00:00Z');
      if(!standard&&!await repository.hasRegistrationException?.({uid,id:entry.id}).catch(()=>false))return;
      if(!current())return;
      const panel=body.querySelector('[data-occurrence-registration-review]');
      if(!panel)return;
      panel.hidden=false;
      void registrationReview(panel,entry,current);
    });
    const isWriting=()=>writing;
    mountOccurrenceQuestionnaire(body.querySelector('[data-occurrence-questionnaire]'),{
      repository,uid,id:entry.id,entry,label:label+' · '+labelFor(entry),editor,
      interactionActions:sahmt?interactionActions:null,resultActions,
      confirmationHost:host,
      isCurrent:current,canInteract,isWriting,setWriting:value=>{writing=value;},
      onWordPublished:()=>{
        overview=null;
        onChainChanged?.();
        records(true);
      },
      onParticipation:()=>{responses.add(entry.id);updateParent();},
      onPrepared:()=>{
        const description=body.querySelector('[data-occurrence-description]');
        description.textContent=entry.preparedDescription;
        description.hidden=false;
        if(sahmt){
          body.querySelector('.occurrence-followup-report h4').textContent='ANÁLISE PELA EQUIPE';
          body.querySelector('.occurrence-followup-report dl').replaceChildren();
          closePromptInteraction?.();
          onChainChanged?.();
        }
      },
      onResponsesClosed:()=>{
        closePromptInteraction?.();
        if(sahmt){body.querySelector('[data-occurrence-author]')?.remove();onChainChanged?.();}
      },
      onResultDraft:()=>{
        if(sahmt){
          closePromptInteraction?.();
          promptActions.hidden=true;
          body.querySelector('[data-occurrence-author]')?.remove();
          const report=body.querySelector('.occurrence-followup-report');
          if(report)report.hidden=true;
        }
      },
      onResultPublished:resultAt=>{
        promptActions.hidden=true;promptPanel.replaceChildren();
        if(sahmt){
          body.querySelector('[data-occurrence-author]')?.remove();
          body.prepend(body.querySelector('[data-occurrence-questionnaire]'));
          entry.resultAt=resultAt;entry.acknowledged=false;onChainChanged?.();
        }
      },
      onAcknowledged:()=>{if(sahmt){entry.acknowledged=true;updateParent();onChainChanged?.();}},
      onEventFinalized:()=>onChainChanged?.(),
      onEditorReady:options=>{closePromptInteraction=bindOccurrencePromptActions(promptActions,promptPanel,{
        ...options,entry,original:promptSource,isCurrent:current,isWriting,setWriting:value=>{writing=value;},
        readPreparationContext:(includeClinical=false)=>entry.origin==='app'&&entry.formId!=='F08'
          ? repository.readPreparationContext({uid,id:entry.id,formId:entry.formId,includeClinical}) : {}
      });}
    });
  }

  function goBack() {
    if (writing) return;
    heading.classList.remove('occurrence-hospital-heading');
    back();
  }
  host.querySelector('[data-followup-back]').addEventListener('click',goBack);
  dialog.addEventListener('close',()=>{graController?.abort();comparisons.clear();});
  dialog.addEventListener('cancel',event=>{event.preventDefault();goBack();});
  return (source,target)=>{
    if(!isCurrent()||dialog.open)return;
    origin=source==='hospital'?'hospital':'app';
    overview=null;
    overviewRequest=null;
    graEditor=origin==='app'&&(graRequest||canShowHospital())
      ?isAdministrator()?Promise.resolve(true):Promise.resolve(repository.graAccess?.({uid})??false).catch(()=>false)
      :Promise.resolve(false);
    dialog.showModal();
    if(target&&origin==='app'){
      const current=render('Análise de ocorrências','<p role="status">Conferindo sua participação…</p>',target.returnToAne||groups);
      void getOverview().then(items=>{
        if(!current())return;
        const entry=graPresentationEntries(items).find(e=>e.gra?.id===target.cycle);
        const form=entry&&getOccurrenceForm(entry.formId);
        const pending=entry&&(target.phase==='I'?!entry.gra.regularized&&entry.gra.responded===false:
          entry.gra.releasedAt&&!entry.gra.ackRegularized&&entry.gra.ackAt===0);
        if(!pending||!form||!canInteract()||!graFolders?.open(graMonthPath(entry.formId,entry.registrationPeriod))){
          body.querySelector('[role=status]').textContent='Esta análise já foi respondida ou não está mais disponível.';
          return;
        }
        group=form.group;formId=entry.formId;selectedPeriod=entry.registrationPeriod;
        return openDetail({...entry,initialPhase:target.phase},graEditor,current,target.returnToAne);
      }).catch(()=>{if(current())body.querySelector('[role=status]').textContent='Não foi possível conferir a análise. Volte e tente novamente.';});
      return;
    }
    groups();
  };
}
