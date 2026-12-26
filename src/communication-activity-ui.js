import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {DEFAULT_OBLIGATION_DAYS, FUNCTIONAL_SELF_EVALUATION_ID, isFunctionalSelfEvaluation, validObligationHours} from '../communication/obligations.js';
import {communicationRecipientOptions} from './communication-recipient-directory.js';
import {isPhaseOne,phaseOneBundle,phaseOneActivities,quarterPhase,phaseFamilies} from '../communication/phase-one.js';
import {activityBreadcrumb, activityDestination} from './communication-activity-selection.js';

const reasons = {VAC_FOLDER_DISABLED:'Histórico Vacinal inativo',VAC_FORBIDDEN:'Sem acesso ao Histórico Vacinal',ALREADY_COMPLETED:'Já preencheu neste período',FOLDER_DISABLED:'Pasta de origem inativa',SURVEY_FOLDER_DISABLED:'Pasta da pesquisa inativa',SURVEY_CYCLE_CLOSED:'Pesquisa encerrada',FORBIDDEN:'Sem permissão para esta atividade',NOT_AUTHORIZED:'Sem permissão para esta atividade',REGISTRATION_FORBIDDEN:'Sem acesso ao Cadastro Profissional',REGISTRATION_FOLDER_DISABLED:'Cadastro Profissional inativo',INACTIVE:'Integrante inativo',ACTIVITY_UNAVAILABLE:'Atividade indisponível',ATTEMPTS_EXHAUSTED:'Tentativas esgotadas',SOURCE_UNAVAILABLE:'Não foi possível verificar a origem'};
const needsGoogle=error=>['COMM_SESSION_INVALID','COMM_IDENTITY_MISMATCH','COMM_SOURCE_SESSION_INVALID','COMM_SOURCE_IDENTITY_MISMATCH'].includes(error?.code);
const refreshBeforeSending=Object.freeze({
  COMM_ACTIVITY_CHANGED:'A atividade foi atualizada. Atualize a lista e confira os destinatários novamente.',
  COMM_ACTIVITY_UNAVAILABLE:'A atividade deixou de estar disponível. Atualize a lista.',
  COMM_INVALID_ACTIVITY:'Confira a atividade e a nota mínima. Atualize a lista se a atividade tiver mudado.'
});
const reviewBeforeSending=Object.freeze({
  COMM_ACTIVITY_PREVIEW_EXPIRED:'A conferência expirou. Confira os destinatários novamente para enviar.',
  COMM_ACTIVITY_AUDIENCE_CHANGED:'Os destinatários elegíveis mudaram. Confira a seleção novamente.',
  COMM_NO_ELIGIBLE_RECIPIENTS:'Nenhum dos destinatários selecionados está elegível. Revise o público.'
});
const activityKey=activity=>activity?`${activity.kind}:${activity.id}`:'';
export const deadlineHoursFromForm=fields=>Number(fields.deadlineAmount.value)*(fields.deadlineUnit.value==='days'?24:1);
export function activityDeadlineFields(label,amount='',unit='days'){
  return `<div class="comm-deadline-fields">
    <label>${label}<input name="deadlineAmount" type="number" min="1" step="1" inputmode="numeric" required value="${esc(amount)}"></label>
    <label>Unidade<select name="deadlineUnit"><option value="days"${unit==='days'?' selected':''}>Dias</option><option value="hours"${unit==='hours'?' selected':''}>Horas</option></select></label>
  </div>`;
}
function activityAccessUrl(activity,messageId,origin){
  const destination=activityDestination(activity,messageId);
  return destination?new URL(destination.base+destination.hash,origin).href:'';
}
function phaseInstructions(activity){
  if(quarterPhase(activity.id))return activity.title+'. Abra cada indicador pendente, confira os gráficos e a análise, responda às quatro questões e registre seu compromisso pessoal. A convocação termina quando todos estiverem concluídos.';
  return (activity.id===phaseOneBundle
    ? 'Consulte Perfil Epidemiológico, Clima Organizacional, Estresse e Fadiga e Satisfação do Cliente. Responda às quatro questões da Fase I em cada pesquisa pendente.'
    : 'Veja os resultados e responda às quatro questões da Fase I.')+' Registre também seu compromisso pessoal de melhoria em cada pesquisa.';
}
function messageWithActivityLink(description,activity,messageId,origin){
  const link=activityAccessUrl(activity,messageId,origin);
  return link?`${isPhaseOne(activity)?phaseInstructions(activity)+'\n\n':''}Caminho no app: ${activityBreadcrumb(activity)}\n\nAcesse a atividade: ${link}`:description.trim();
}
export function activityDescription(activity) {
  if (!activity) return '';
  if(activity.kind==='TRAINING')return `${activity.title} · Versão ${activity.version} · Nota mínima ${activity.minimumScore} de ${activity.maxScore}`;
  if(isFunctionalSelfEvaluation(activity))return `${activity.title} · EQUIPE · +1 ponto em Desempenho em Atividades por envio no prazo`;
  if(quarterPhase(activity.id))return activity.title+' · Conclusão de todos os indicadores da lista';
  if(isPhaseOne(activity))return activity.title+' · '+(activity.id===phaseOneBundle?'Uma convocação para as quatro ciências':'Ciência da Fase I');
  const completion=activity.id==='professional'?'Conclusão ao salvar o cadastro':'Conclusão pelo envio aceito das respostas';
  return `${activity.title} · Ciclo ${activity.cycle} · ${completion}`;
}

/** Every send is preceded by a server-issued recipient preview; the browser never supplies a URL. */
export function openActivityComposer({root,client,render,status,report,isCurrent,audienceOptions,trainingFolderAvailable=()=>true,loadDirectory,state,onRecover}) {
  state.id ??= `activity-${crypto.randomUUID()}`;
  state.title = 'Atividade';
  state.description = 'Acesse a atividade selecionada pelo link abaixo.';
  state.kind ??= 'TRAINING'; state.audience ??= 'ALL';
  const initialActivityOption=state.sourceActivity
    ? `<option value="${esc(activityKey(state.sourceActivity))}">${esc(state.sourceActivity.title)}</option>`
    : '<option value="">Carregando atividades…</option>';
  render('Atividade', `<form data-activity-form>
    <label>Definir atividade<select name="activity" required>${initialActivityOption}</select></label>
    <p data-phase-availability hidden></p>
    <p data-activity-link-row class="comm-activity-link-row" hidden>Link da atividade: <a data-activity-link target="_blank" rel="noopener noreferrer"></a></p>
    <button type="button" data-reload-activities>ATUALIZAR LISTA</button>
    <label data-minimum-label>Nota mínima<input name="minimumScore" type="number" min="0.01" step="any" required value="${esc(state.minimumScore ?? '')}"></label>
    ${activityDeadlineFields('Prazo para esta atividade',state.deadlineAmount??DEFAULT_OBLIGATION_DAYS,state.deadlineUnit)}
    <label>Público<select name="audience">${audienceOptions.map(o=>`<option value="${esc(o.id)}"${o.id===state.audience?' selected':''}>${esc(o.name)}</option>`).join('')}</select></label>
    <label data-recipient-label hidden>Destinatário<select name="recipient" disabled><option value="">Selecione Individual</option></select></label>
    <section data-activity-preview aria-live="polite"></section>
    <button type="submit" name="preview">CONFERIR DESTINATÁRIOS</button>
    <button type="button" data-recover-activity hidden>RECUPERAR ACESSO</button>
  </form>`, {activity:true});
  const form=root.querySelector('[data-activity-form]'),f=form.elements;
  const current=()=>isCurrent()&&form.isConnected;
  let catalog=[],catalogTicket=0,recipientTicket=0;
  const activityLink=form.querySelector('[data-activity-link]');
  const activityLinkRow=form.querySelector('[data-activity-link-row]');
  const selectedActivity=()=>catalog.find(item=>activityKey(item)===f.activity.value);
  const remember=()=>{
    const selected=selectedActivity() || (activityKey(state.sourceActivity)===f.activity.value ? state.sourceActivity:null);
    if(isFunctionalSelfEvaluation(selected))f.audience.value='institutional-team';
    const description=isFunctionalSelfEvaluation(selected) ? 'Envie a autoavaliação pelo link abaixo. A entrega dentro do prazo soma 1 ponto em Desempenho em Atividades.' : 'Acesse a atividade selecionada pelo link abaixo.';
    Object.assign(state,{title:'Atividade',description,kind:selected?.kind||'TRAINING',audience:f.audience.value,recipient:f.recipient.value,activityId:selected?.id||'',minimumScore:f.minimumScore.value});
    state.deadlineAmount=f.deadlineAmount.value;
    state.deadlineUnit=f.deadlineUnit.value;
    if(selected!==state.sourceActivity&&activityKey(selected)!==activityKey(state.sourceActivity))delete state.sourceActivity;
  };
  const busy=()=>{
    const locked=state.sending||state.sent||Boolean(state.pending);
    for(const element of form.querySelectorAll('input[name],textarea[name],select'))element.disabled=locked||Boolean(state.loading);
    f.audience.disabled=locked||Boolean(state.loading)||isFunctionalSelfEvaluation(selectedActivity());
    f.recipient.disabled=locked||state.loading||f.audience.value!=='USER'||!f.recipient.options.length||f.recipient.options.length===1;
    f.preview.disabled=locked||state.loading||state.previewing||!selectedActivity();
    form.querySelector('[data-reload-activities]').disabled=locked||state.loading||state.previewing;
    form.querySelector('[data-recover-activity]').disabled=Boolean(state.sending);
    for(const button of root.querySelectorAll('footer button'))button.disabled=Boolean(state.sending);
    const send=form.querySelector('[data-confirm-activity]');if(send)send.disabled=Boolean(state.sending||state.sent||!state.preview?.recipients?.length);
    const edit=form.querySelector('[data-edit-activity]');if(edit)edit.disabled=Boolean(state.sending||state.pending||state.sent);
  };
  function metadata(){
    const activity=selectedActivity() || state.sourceActivity;
    const notice=form.querySelector('[data-phase-availability]');
    notice.hidden=Boolean(activity)||catalog.some(item=>item.id===phaseOneBundle);
    const team=f.audience.querySelector('option[value="institutional-team"]');
    const all=f.audience.querySelector('option[value="ALL"]');
    if(all)all.textContent=isPhaseOne(activity)?'TODOS · EFETIVOS, RESIDENTES E SUBSTITUTOS':(audienceOptions.find(o=>o.id==='ALL')?.name||'TODOS');
    for(const [group,label] of [['resident','RESIDENTES'],['substitute','SUBSTITUTOS']]){
      const id='institutional-'+group,opt=f.audience.querySelector('option[value="'+id+'"]');
      if(opt)opt.textContent=isPhaseOne(activity)?label:(audienceOptions.find(o=>o.id===id)?.name||label);
    }
    if(team)team.textContent=isPhaseOne(activity)?'EFETIVOS':isFunctionalSelfEvaluation(activity)?'EQUIPE':(audienceOptions.find(option=>option.id==='institutional-team')?.name||'EQUIPE');
    if(isFunctionalSelfEvaluation(activity)){
      f.audience.value='institutional-team';
      form.querySelector('[data-recipient-label]').hidden=true;
    }
    const training=activity?.kind==='TRAINING';
    form.querySelector('[data-minimum-label]').hidden=!training||!selectedActivity();f.minimumScore.required=training&&Boolean(selectedActivity());
    const link=activityAccessUrl(activity,state.id,root.ownerDocument.location.origin);
    activityLink.href=link;
    activityLink.textContent=link||'';
    activityLinkRow.hidden=!link;
    f.minimumScore.max=activity?.maxScore??'';
  }
  function showPreview(){
    const p=state.preview;if(!p)return;
    form.dataset.confirmation='true';
    const activity={...p.activity,folderPath:selectedActivity()?.folderPath};
    const outgoingMessage=messageWithActivityLink(state.description,activity,state.id,root.ownerDocument.location.origin);
    const duration=state.deadlineUnit==='days'?`${state.deadlineAmount} dia(s)`:`${state.deadlineAmount} hora(s)`;
    form.querySelector('[data-activity-preview]').innerHTML=`<p class="comm-activity-preview-title">${esc(activityDescription(p.activity))}</p><p>Prazo: ${esc(duration)} a partir do envio.</p><p class="comm-activity-outgoing-message">${esc(outgoingMessage)}</p>
      <p class="comm-activity-preview-count">${p.recipients.length} destinatário(s) receberão esta atividade${p.excluded.length?` · ${p.excluded.length} excluído(s)`:''}</p>
      <details class="comm-activity-recipient-details"><summary>Conferir destinatários e exclusões</summary><ul class="comm-recipient-preview">${p.recipients.map(person=>`<li><span data-member-name data-member-group="${esc(person.institutionalGroup||'')}">${esc(person.displayName||person.email||person.uid)}</span> · ${esc(person.institutionalGroup)}</li>`).join('')}${p.excluded.map(person=>`<li>${esc(person.displayName||person.email||person.uid)} — ${esc(isPhaseOne(p.activity)&&person.reason==='ALREADY_COMPLETED'?'Ciência já registrada':reasons[person.reason]||'Sem acesso ou já concluiu')}</li>`).join('')}</ul></details>
      <button type="button" data-confirm-activity>${state.sent?'ENVIADO':state.pending?'CONFIRMAR MESMO ENVIO':'ENVIAR ATIVIDADE'}</button><button type="button" data-edit-activity>REVISAR SELEÇÃO</button>`;
    f.preview.hidden=true;
    busy();
  }
  function clearPreview(){
    state.preview=null;
    delete form.dataset.confirmation;
    form.querySelector('[data-activity-preview]').replaceChildren();
    f.preview.hidden=false;
  }
  async function recipients(refresh=false){
    const ticket=++recipientTicket;
    f.recipient.required=f.audience.value==='USER';form.querySelector('[data-recipient-label]').hidden=!f.recipient.required;
    if(!f.recipient.required){f.recipient.innerHTML='<option value="">Selecione Individual</option>';busy();return;}
    f.recipient.innerHTML='<option value="">Carregando destinatários…</option>';busy();
    try{const users=await loadDirectory(refresh);if(!current()||ticket!==recipientTicket)return;
      f.recipient.innerHTML=communicationRecipientOptions(users,{selected:state.recipient});
    }catch(error){if(current()&&ticket===recipientTicket)report(error,'Não foi possível carregar os integrantes. Recarregue as atividades para tentar novamente.');}
    finally{if(current()&&ticket===recipientTicket)busy();}
  }
  async function load(){
    const ticket=++catalogTicket;catalog=[];state.loading=true;busy();
    try{const results=await Promise.allSettled([trainingFolderAvailable()?client.request('ACTIVITY_CATALOG',{kind:'TRAINING'}):{items:[]},client.request('ACTIVITY_CATALOG',{kind:'SURVEY'})]);if(!current()||ticket!==catalogTicket)return;
      const trainings=results[0].status==='fulfilled'?results[0].value.items||[]:[],surveys=results[1].status==='fulfilled'?results[1].value.items||[]:[];
      catalog=[...trainings,...surveys];
      const options=(items)=>items.map(item=>`<option value="${esc(activityKey(item))}">${esc(item.title)}</option>`).join('');
      const quarterOptions=Object.entries(phaseFamilies).map(([family,label])=>{
        const list=surveys.filter(entry=>quarterPhase(entry.id)?.family===family);
        return '<optgroup label="FASE I · '+esc(label)+' · POR TRIMESTRE">'+
          (list.length?options(list):'<option value="" disabled>Sem trimestre liberado</option>')+'</optgroup>';
      }).join('');
      const phaseOptions=phaseOneActivities.map(phase=>{
        const entry=surveys.find(item=>isPhaseOne(item)&&item.id===phase.id);
        return entry?options([entry]):`<option disabled value="">${esc(phase.title)} · indisponível</option>`;
      }).join('');
      form.querySelector('[data-phase-availability]').textContent='Fase I indisponível? Confira as pastas em Indicadores e atualize a lista.';
      f.activity.innerHTML='<option value="">Selecione uma atividade</option>'+
        `<optgroup label="Gestão de Documentos">${options(trainings)}</optgroup>`+
        `<optgroup label="INDICADORES · FASE I · CIÊNCIA OBRIGATÓRIA">${phaseOptions}</optgroup>`+quarterOptions+
        `<optgroup label="PESQUISAS - SAHMT">${options(surveys.filter(item=>!isPhaseOne(item)&&!isFunctionalSelfEvaluation(item)))}</optgroup>`+
        (surveys.some(isFunctionalSelfEvaluation)?`<optgroup label="Gestão de Pessoas">${options(surveys.filter(isFunctionalSelfEvaluation))}</optgroup>`:'');
      const linked=state.sourceActivity;
      const linkedAvailable=catalog.some(item=>activityKey(item)===activityKey(linked));
      if(linked&&!linkedAvailable)f.activity.add(new Option(linked.title,activityKey(linked)));
      f.activity.value=activityKey(catalog.find(item=>item.id===state.activityId&&item.kind===state.kind) || linked);metadata();
      const failures=results.filter(result=>result.status==='rejected'),empty=!catalog.length;
      const unavailableSources=results[1].value?.unavailableSources||[];
      const partial=failures.length>0||unavailableSources.length>0;
      const linkedSourceUnavailable=linked&&(results[linked.kind==='TRAINING'?0:1].status==='rejected'||
        linked.kind==='SURVEY'&&unavailableSources.includes(isPhaseOne(linked)?'PHASE_ONE':({professional:'PROFESSIONAL',vaccination:'VACCINATION',[FUNCTIONAL_SELF_EVALUATION_ID]:'FUNCTIONAL_EVALUATION'})[linked.id]||'SURVEY'));
      form.querySelector('[data-recover-activity]').hidden=!failures.some(result=>needsGoogle(result.reason));
      if(linked&&!linkedAvailable)status(linkedSourceUnavailable
        ? 'Link incluído. Não foi possível confirmar a atividade na origem. Atualize a lista para continuar.'
        : 'Link incluído. Libere a atividade no módulo de origem e atualize a lista antes de enviar.',true);
      else if(empty&&partial)status('Não foi possível consultar todas as origens. Atualize a lista para tentar novamente.',true);
      else if(empty)status('Nenhuma atividade liberada para convocação. Atualize a lista para conferir.');
      else if(partial)status('Uma das origens está indisponível. Você pode usar as atividades carregadas.',true);
      else status('');
    }catch(error){if(current()&&ticket===catalogTicket){catalog=[];f.activity.innerHTML='<option value="">Atividades indisponíveis</option>';form.querySelector('[data-reload-activities]').hidden=false;form.querySelector('[data-recover-activity]').hidden=!needsGoogle(error);report(error,'Não foi possível consultar as atividades. Confira os módulos de origem e atualize a lista.');}}
    finally{if(current()&&ticket===catalogTicket){state.loading=false;busy();}}
  }
  form.addEventListener('change',event=>{
    if(state.pending||state.sent)return;
    remember();clearPreview();
    if(event.target===f.activity){const selected=catalog.find(item=>activityKey(item)===f.activity.value);state.activityId=selected?.id||'';state.kind=selected?.kind||'TRAINING';state.minimumScore='';f.minimumScore.value='';}
    if(event.target===f.audience)void recipients();
    metadata();busy();
  });
  // Input invalidates even an already displayed confirmation, before focus leaves the field.
  form.addEventListener('input',()=>{if(!state.pending&&!state.sent){remember();clearPreview();}});
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(state.previewing||state.pending||state.sent||state.loading)return;
    remember();const selected=catalog.find(item=>activityKey(item)===f.activity.value);if(!selected)return;
    state.activityId=selected.id;state.kind=selected.kind;
    const activity=selected.kind==='TRAINING'
      ? {kind:selected.kind,id:selected.id,title:selected.title,version:selected.version,maxScore:selected.maxScore,minimumScore:Number(state.minimumScore)}
      : selected;
    if(selected.kind==='TRAINING'&&!(activity.minimumScore>0&&activity.minimumScore<=activity.maxScore))return status('Informe uma nota mínima maior que zero e até a pontuação máxima.',true);
    const deadlineHours=deadlineHoursFromForm(f);
    if(!validObligationHours(deadlineHours,Date.now()))return status('Informe um prazo válido em dias ou horas.',true);
    state.previewing=true;busy();status('Conferindo permissão e destinatários…');
    const selection=()=>JSON.stringify([state.title,state.description,state.kind,state.activityId,state.minimumScore,state.audience,state.recipient,state.deadlineAmount,state.deadlineUnit]);
    const reviewed=selection();
    try{const preview=await client.request('PREVIEW_ACTIVITY',{activity,deadlineHours,audience:state.audience,...(state.audience==='USER'?{recipient:state.recipient}:{})});if(!current())return;
      remember();if(reviewed!==selection())return status('A seleção mudou. Confira os destinatários novamente.');
      state.preview=preview;showPreview();status(preview.recipients.length?'Confira a lista completa antes de confirmar o envio.':'Nenhum destinatário elegível. Revise a seleção.',!preview.recipients.length);
    }catch(error){if(current())report(error,'Não foi possível conferir a atividade. Recarregue a origem e tente novamente.');}
    finally{state.previewing=false;if(current())busy();}
  });
  form.addEventListener('click',async event=>{
    if(!current())return;
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.hasAttribute('data-recover-activity')){remember();onRecover();return;}
    if(button.hasAttribute('data-reload-activities')){remember();clearPreview();void load();void recipients(true);return;}
    if(button.hasAttribute('data-edit-activity')){clearPreview();return;}
    if(!button.hasAttribute('data-confirm-activity')||state.sending||state.sent||!state.preview?.recipients.length)return;
    const activity={...state.preview.activity,folderPath:selectedActivity()?.folderPath};
    const description=messageWithActivityLink(state.description,activity,state.id,root.ownerDocument.location.origin);
    if(description.length>4000){status('A orientação excede o limite após incluir o link. Reduza o texto e confira os destinatários novamente.',true);clearPreview();return;}
    state.pending??={id:state.id,previewId:state.preview.previewId,title:state.title,description,confirmed:true};
    state.sending=true;busy();status('Enviando convocação…');
    try{const result=await client.request('CREATE_ACTIVITY',state.pending,{activityKind:state.preview.activity.kind});if(!current())return;state.sent=true;state.pending=null;showPreview();status(result.syncQueued?'Convocação publicada. Arquivamento no histórico pendente de sincronização.':'Convocação publicada no app.');}
    catch(error){if(!current())return;
      const refresh=refreshBeforeSending[error.code],review=reviewBeforeSending[error.code];
      if(refresh||review){
        state.pending=null;
        clearPreview();
        if(refresh)form.querySelector('[data-reload-activities]').hidden=false;
        status(refresh||review,true);
        return;
      }
      if(needsGoogle(error)){onRecover();return;}
      if(state.preview)showPreview();
      report(error,'Envio sem confirmação. Use CONFIRMAR MESMO ENVIO para consultar ou repetir a mesma convocação.');
    }finally{state.sending=false;if(current())busy();}
  });
  metadata();void recipients();void load();if(state.preview)showPreview();
}
