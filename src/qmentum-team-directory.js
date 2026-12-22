import {getIndicator} from './qmentum-catalog.js';
import {escapeQ as e} from './qmentum-charts.js';
import {teamAnalysisButtons} from './qmentum-team-analysis.js';
import {bindTeamAnalysis,teamAnalysisView} from './qmentum-team-ui.js';
import './qmentum-ui.css';

export async function mountTeamAnalysisDirectory(root,{repository,isCurrent}){
 let entries=[],next=null,dialog=null,busy=false,disposed=false;
 const current=()=>!disposed&&isCurrent();
 const close=()=>{dialog?.close();dialog?.remove();dialog=null;};
 const status=message=>{
  const target=(dialog||root).querySelector('[data-team-status]');
  if(target)target.textContent=message;
 };
 const perform=async work=>{
  if(busy||!current())return;
  busy=true;
  try{await work();}
  catch(error){
   if(current())status(error.message==='QMENTUM_PERMISSION_DENIED'?'Sua conta não está autorizada nesta etapa.':
    error.message==='QMENTUM_TEAM_ACTION_RECORD_INVALID'?'Informe o prazo e as tratativas realizadas.':
    'Não foi possível concluir. Confira a conexão e tente novamente.');
  }finally{busy=false;}
 };
 function show(title,body){
  close();
  dialog=document.createElement('dialog');
  dialog.className='qm-dialog';
  dialog.setAttribute('aria-labelledby','qm-team-directory-title');
  dialog.innerHTML=`<header class="qm-dialog__header qm-dialog__header--centered">
   <h3 id="qm-team-directory-title" tabindex="-1">${e(title)}</h3></header>
   <div class="qm-dialog__body"><div class="qm-team-form">${body}</div><p role="status" data-team-status></p></div>
   <footer class="qm-dialog__footer"><button type="button" class="secondary-button" data-team-return>VOLTAR</button></footer>`;
  root.append(dialog);
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)close();});
  dialog.showModal();
  dialog.querySelector('h3').focus({preventScroll:true});
 }
 const open=async(entry,view=null)=>{
  const {unitId,year,quarter,indicatorId}=entry;
  const key={unitId,year,quarter,indicatorId},name=getIndicator(indicatorId)?.name;
  const data=await repository.teamAnalysis(key,{participantOnly:true});
  if(!current()||!data||!name)return;
  const {summary,receipt,management,manager}=data;
  const period=`${quarter}º TRIMESTRE ${year}`;
  if(!view){
   const color=teamAnalysisButtons({phase:summary.phase,canCompleteAction:manager,acknowledged:receipt?.acknowledged});
   show(name,`<p>${e(entry.unitName)} · ${period}</p><div class="qm-banner__actions">
    <button type="button" data-team-view="team" data-team-tone="${color.team||''}">ANÁLISE DA EQUIPE</button>
    <button type="button" data-team-view="result" data-team-tone="${color.result||''}">RESULTADO FINAL</button>
   </div>`);
   dialog.querySelectorAll('[data-team-view]').forEach(node=>node.onclick=()=>perform(()=>open(entry,node.dataset.teamView)));
   dialog.querySelector('[data-team-return]').onclick=close;
  }else{
   show(view==='team'?'ANÁLISE DA EQUIPE':'FASE 2 — AÇÃO PRIORITÁRIA',
    teamAnalysisView({view,name,summary,receipt,management,manager}));
   dialog.querySelector('[data-team-return]').onclick=()=>perform(()=>open(entry));
   bindTeamAnalysis({modal:dialog,summary,onCommand:(command,payload)=>perform(async()=>{
    if(!['VOTE','ACK'].includes(command))payload.version=summary.version;
    await repository.writeTeamAnalysis({...key,command,...payload});
    if(current())await open(entry,view);
   })});
  }
 };
 const list=async()=>{
  const page=await repository.teamDirectory(next);
  if(!current())return;
  entries=entries.concat(page.entries);
  next=page.next;
  root.innerHTML=`<div class="qm-team-directory">
   ${entries.map((entry,index)=>`<button type="button" class="secondary-button" data-team-index="${index}">${e(getIndicator(entry.indicatorId)?.name||'')}`
    +`<small>${e(entry.unitName)} · ${entry.quarter}º TRIMESTRE ${entry.year}</small></button>`).join('')}
   ${entries.length?'':'<p>Sem análises de indicadores.</p>'}
   ${next?'<button type="button" class="secondary-button" data-team-more>MAIS ANÁLISES</button>':''}
  </div><p role="status" data-team-status></p>`;
  root.querySelectorAll('[data-team-index]').forEach(node=>node.onclick=()=>perform(()=>open(entries[Number(node.dataset.teamIndex)])));
  const more=root.querySelector('[data-team-more]');
  if(more)more.onclick=()=>perform(list);
 };
 await list();
 return ()=>{disposed=true;close();};
}
