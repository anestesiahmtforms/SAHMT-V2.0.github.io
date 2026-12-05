import {formatDisplayDate} from './date-format.js';
import {managementPeriods,plannedDeadlines} from './management-planning.js';

const placeholder='Escolha uma opção';
const sortLabel=row=>row.name||row.title||row.description||row.id;

export async function mountFiManagementPlanning(host,{mode,store,current}){
 const action=mode==='acoes';
 host.innerHTML='<form class="fi-planning-form"><div class="fi-planning-fields">'+
  '<div><label for="fi-planning-area">Área</label><select id="fi-planning-area" name="area" required disabled></select></div>'+
  (action?'<div><label for="fi-planning-plan">Plano de ação</label><select id="fi-planning-plan" name="plan" required disabled></select></div>':'')+
  '<div><label for="fi-planning-record">'+(action?'Ação':'Atividade')+' delegada</label><select id="fi-planning-record" name="record" required disabled></select></div></div>'+
  '<button type="button" class="secondary-button" data-planning-edit aria-expanded="false" aria-controls="fi-planning-schedule" hidden>DEFINIR PERIODICIDADE E PRAZO</button>'+
  '<fieldset id="fi-planning-schedule" hidden disabled><legend>Periodicidade e prazo</legend><div class="fi-planning-fields">'+
  '<div><label for="fi-planning-periodicity">Periodicidade</label><select id="fi-planning-periodicity" name="periodicity" required>'+Object.entries(managementPeriods).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')+'</select></div>'+
  '<div><label for="fi-planning-dueAt">Prazo</label><input id="fi-planning-dueAt" name="dueAt" type="date" required></div></div>'+
  '<p data-planning-preview></p><button type="submit" class="primary-button">SALVAR</button></fieldset>'+
  '<button type="button" class="secondary-button" data-planning-retry hidden>Tentar novamente</button><p role="status" aria-live="polite"></p></form>';
 const form=host.querySelector('form'),{area,plan,record,periodicity,dueAt}=form.elements;
 const schedule=form.querySelector('fieldset'),edit=form.querySelector('[data-planning-edit]');
 const status=form.querySelector('[role="status"]'),preview=form.querySelector('[data-planning-preview]');
 const retry=form.querySelector('[data-planning-retry]');
 let generation=0,items=new Map(),saving=false;
 const setOptions=(control,rows=[])=>{
  if(!control)return;
  const option=(text,value)=>{
   const node=host.ownerDocument.createElement('option');
   node.textContent=text;
   node.value=value;
   return node;
  };
  control.replaceChildren(option(placeholder,''),...rows.map(row=>option(sortLabel(row),row.id)));
  control.disabled=rows.length===0;
 };
 const showSchedule=visible=>{
  schedule.hidden=!visible;
  schedule.disabled=!visible||saving;
  edit.setAttribute('aria-expanded',String(visible));
 };
 const setRecord=()=>{
  const selected=items.get(record.value);
  showSchedule(false);
  edit.hidden=!selected;
  if(!selected)return;
  dueAt.value=selected.dueAt||'';
  periodicity.value=Object.hasOwn(managementPeriods,selected.periodicity)?selected.periodicity:'ONCE';
  edit.textContent=selected.dueAt?'EDITAR PERIODICIDADE E PRAZO':'DEFINIR PERIODICIDADE E PRAZO';
  status.textContent=selected.dueAt?'Prazo registrado · '+formatDisplayDate(selected.dueAt)+' · '+managementPeriods[periodicity.value]:'';
 };
 const showPreview=()=>{
  const dates=plannedDeadlines(dueAt.value,periodicity.value).slice(1).map(date=>formatDisplayDate(date));
  preview.textContent=dates.length?'Próximos prazos previstos · '+dates.join(' · '):'';
  preview.hidden=dates.length===0;
 };
 const load=async(control,read,empty,apply=()=>{})=>{
  const ticket=++generation;
  setOptions(control);
  retry.hidden=true;
  status.textContent='Carregando…';
  try{
   const rows=await read();
   if(!current()||ticket!==generation)return;
   setOptions(control,rows);
   apply(rows);
   status.textContent=rows.length?'':empty;
  }catch{
   if(!current()||ticket!==generation)return;
   status.textContent='Não foi possível carregar. Confira a conexão e tente novamente.';
   retry.hidden=false;
   retry.onclick=()=>void load(control,read,empty,apply);
  }
 };
 const loadRecords=read=>load(record,read,action?'Nenhuma ação delegada em aberto neste plano.':'Nenhuma atividade delegada em aberto nesta área.',
  rows=>{items=new Map(rows.map(row=>[row.id,row]));});
 const clearRecords=()=>{
  items=new Map();
  setOptions(record);
  setRecord();
 };
 area.onchange=()=>{
  generation++;
  retry.hidden=true;
  status.textContent='';
  clearRecords();
  if(action)setOptions(plan);
  if(!area.value)return;
  const areaId=area.value;
  if(action)void load(plan,()=>store.plans(areaId),'Nenhum plano em aberto nesta área.');
  else void loadRecords(()=>store.activities(areaId));
 };
 if(action)plan.onchange=()=>{
  generation++;
  retry.hidden=true;
  status.textContent='';
  clearRecords();
  const planId=plan.value;
  if(planId)void loadRecords(()=>store.actions(planId));
 };
 record.onchange=()=>{status.textContent='';setRecord();};
 edit.onclick=()=>{
  if(!items.has(record.value))return;
  showSchedule(schedule.hidden);
  if(!schedule.hidden){showPreview();periodicity.focus();}
 };
 periodicity.onchange=dueAt.oninput=showPreview;
 form.onsubmit=async event=>{
  event.preventDefault();
  const selected=items.get(record.value);
  if(!selected||saving||schedule.hidden||!form.reportValidity()||!current())return;
  const input={mode,areaId:area.value,planId:plan?.value,id:selected.id,version:selected.version??0,dueAt:dueAt.value,periodicity:periodicity.value};
  saving=true;
  for(const control of [area,plan,record,edit,schedule].filter(Boolean))control.disabled=true;
  status.textContent='Salvando…';
  try{
   const updated=await store.save(input);
   if(!current())return;
   items.set(selected.id,updated);
   edit.textContent='EDITAR PERIODICIDADE E PRAZO';
   status.textContent='Periodicidade e prazo salvos.';
  }catch(error){
   if(current())status.textContent=error.code==='permission-denied'?
    'O servidor não autorizou salvar o prazo e a periodicidade.':error.message||'Não foi possível salvar.';
  }finally{
   saving=false;
   if(current())for(const control of [area,plan,record,edit,schedule].filter(Boolean))control.disabled=false;
  }
 };
 setOptions(record);
 setOptions(plan);
 await load(area,()=>store.areas(),'Nenhuma área de Gestão disponível.');
}
