import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDate} from './date-format.js';
import {pointLabel} from './functional-activity-ranking.js';
import {mountManagementTaskApprovals} from './management-task-approval-ui.js';

const sources=[['qmentumImprovementActions','Ações dos Indicadores'],['occurrencePublishedActions','Ações propostas nas GRAs'],
 ['occurrencePublishedHospitalActions','Ações das ocorrências do NSP']];
const messages={
 FI_SCORING_UNAVAILABLE:'A regra de pontuação está indisponível. Nenhum ponto foi lançado.',
 FI_INPUT_INVALID:'Confira o valor e reabra Ações para consultar o mínimo vigente.',
 FI_ACTION_CHANGED:'A ação foi alterada. Reabra o painel antes de continuar.',
 FI_ACTION_MANAGER_NOT_ELIGIBLE:'O gestor selecionado precisa ter autorização para esta origem.',
 FI_ACTION_MEMBER_NOT_ELIGIBLE:'Selecione um responsável com acesso ativo.',
 FI_ACTION_SELF_REVIEW:'Outro avaliador autorizado deve confirmar e pontuar a execução.',
 FI_FORBIDDEN:'A autorização para esta ação não está ativa.'
};

export function mountFiAnalysisActions(host,{request,current,administrator}){
 const doc=host.ownerDocument;
 async function load(section,source,cursor){
  const status=section.querySelector('[data-actions-status]');
  const more=section.querySelector('[data-actions-more]');
  const cards=section.querySelector('[data-action-cards]');
  more.disabled=true;
  status.textContent='Carregando ações…';
  try{
   const response=await request('actions.list',{source,cursor});
   if(!current())return;
   for(const item of response.items)cards.append(renderCard(item));
   more.hidden=!response.nextCursor;
   more.onclick=()=>void load(section,source,response.nextCursor);
   more.textContent='Carregar mais';
   status.textContent=cards.childElementCount?'':response.nextCursor?'Há mais registros para consultar.':'Nenhuma ação disponível.';
  }catch{
   if(!current())return;
   status.textContent='Não foi possível consultar as ações.';
   more.hidden=false;
   more.textContent='Tentar novamente';
   more.onclick=()=>void load(section,source,cursor);
  }finally{if(current())more.disabled=false;}
 }

 function renderCard(item){
  const {source,reference,index}=item;
  const gra=source==='occurrencePublishedActions';
  const minimumPoints=item.minimumPoints??2;
  const identity={source,reference,index};
  const card=doc.createElement('article');
  card.className='fi-contribution-card';
  card.innerHTML=`<h4>${esc(item.label)}</h4><p>${esc(item.description)}</p>`+
   '<p data-action-deadline hidden></p>'+
   '<div data-action-controls></div><p role="status"></p>';
  const controls=card.querySelector('[data-action-controls]'),message=card.querySelector('[role="status"]');
  let state=item;
  function show(people){
   const deadline=card.querySelector('[data-action-deadline]');
   deadline.hidden=!state.dueDate;
   deadline.textContent=state.dueDate?'Prazo '+formatDisplayDate(state.dueDate):'';
   if(state.points!==null&&state.points!==undefined){
    const name=people?.find(person=>person.uid===state.responsibleUid)?.name??state.responsibleName;
    controls.textContent='Concluída · '+pointLabel(state.points)+(name?' · '+name:'');
    return;
   }
   if(!people){
    controls.innerHTML=(state.managerName?`<p>Gestor indicado · ${esc(state.managerName)}</p>`:'')+
     (state.responsibleName?`<p>Responsável pela execução · ${esc(state.responsibleName)}</p>`:'')+
     '<button type="button" class="secondary-button">Gerenciar ação</button>';
    const button=controls.querySelector('button');
    button.onclick=async()=>{
     button.disabled=true;
     try{
      const directory=await request('actions.people',identity);
      if(current())show(directory.people);
     }catch(error){if(current())message.textContent=messages[error.code]||'Não foi possível consultar os usuários.';}
     finally{if(current())button.disabled=false;}
    };
    return;
   }
   const assignment=(label,name,caption,fields='')=>`<label>${label}<select name="${name}" required></select></label>`+fields+
    `<button class="secondary-button" type="submit">${caption}</button>`;
   controls.innerHTML=(administrator?`<form data-command="MANAGER">${assignment('Gestor indicado','manager','Salvar gestor')}</form>`:'')+
    `<form data-command="ASSIGN">${assignment('Responsável pela execução','responsible','Salvar responsável',gra?
      '<label>Prazo para execução<input type="date" name="dueDate" required></label>':'')}</form>`+
    (state.responsibleUid?`<form data-command="COMPLETE"><label>Pontos pela ação concluída<input type="number" name="points" value="${minimumPoints}" min="${minimumPoints}" max="1000" step="0.01" required></label>`+
      '<button class="primary-button" type="submit">Confirmar conclusão e lançar pontos</button></form>':'');
   for(const [name,uid] of [['manager',state.managerUid],['responsible',state.responsibleUid]]){
    const select=controls.querySelector(`[name="${name}"]`);
    if(!select)continue;
    select.add(new Option('Selecione',''));
    for(const person of people)select.add(new Option(person.name,person.uid));
    select.value=uid??'';
   }
   if(gra)controls.querySelector('[name="dueDate"]').value=state.dueDate??'';
   for(const form of controls.querySelectorAll('form'))form.onsubmit=async event=>{
    event.preventDefault();
    if(!current()||!form.reportValidity())return;
    const input=form.querySelector('select,input');
    const command=form.dataset.command;
    let value=command==='COMPLETE'?input.valueAsNumber:input.value;
    if(command==='ASSIGN'&&gra)value={uid:input.value,dueDate:form.elements.dueDate.value};
    const interactive=[...controls.querySelectorAll('button,select,input')];
    interactive.forEach(control=>{control.disabled=true;});
    message.textContent='Salvando…';
    try{
     state={...state,...await request('actions.update',{...identity,command,value,version:state.version})};
     if(current()){
      message.textContent=command==='COMPLETE'?'Pontuação registrada.':'Designação salva.';
      show(people);
     }
    }catch(error){if(current())message.textContent=messages[error.code]||'Não foi possível salvar a ação.';}
    finally{if(current())interactive.forEach(control=>{control.disabled=false;});}
   };
  }
  show();
  return card;
 }

 host.innerHTML=sources.map(([source,label])=>`<section data-action-source="${source}"><h3>${label}</h3>`+
  '<div data-action-cards></div><p role="status" data-actions-status></p>'+
  '<button type="button" class="secondary-button" data-actions-more hidden>Carregar mais</button></section>').join('')+
  '<section data-management-task-approvals></section>';
 for(const [source] of sources)void load(host.querySelector(`[data-action-source="${source}"]`),source,null);
 mountManagementTaskApprovals(host.querySelector('[data-management-task-approvals]'),{request,current});
}
