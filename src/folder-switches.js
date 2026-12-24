import {governanceSessionReady} from './governance-access.js';
import {operationalFolders,functionalFolders} from './operational-folders.js';

export const folderAdministrator=session=>governanceSessionReady(session)&&session.accountMode!=='team'&&
 (session.profile.role==='administrador_app'||session.profile.permissions?.admin===true);
const managed=id=>Object.hasOwn(operationalFolders,id)&&id!=='comunicacao';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');

const surveyFolders=Object.freeze({
 professional:'consultas/cadastro-profissional',epidemiological:'consultas/epidemiologico',
 climate:'consultas/pesquisas/clima',stress:'consultas/pesquisas/estresse',vaccination:'consultas/biosseguranca/vacinacao',
 'functional-self-evaluation':'gestao/area-gestao-de-pessoas/avaliacao'
});
export function obligationFolder(activity){
 if(activity?.kind==='TRAINING')return 'gestao/area-gestao-de-documentos';
 return activity?.kind==='SURVEY'&&Object.hasOwn(surveyFolders,activity.id)?surveyFolders[activity.id]:null;
}

// All cards share the two existing policy subscriptions. No per-card requests.
export function createFolderSwitches({session,state,policyState=state,policy,functionalPolicy,publish,notify}){
 let saving=false;
 const admin=()=>folderAdministrator(session());
 const source=id=>Object.hasOwn(functionalFolders,id)?functionalPolicy():policy();
 function toggle(id){
  if(!admin()||!managed(id))return '';
  const current=source(id),value=policyState(id),active=value==='active';
  const unavailable=!current||!value||current.revision===0||current.pending;
  const label=escape(operationalFolders[id]);
  const action=!current||!value?'Aguardando confirmação':current.pending?'Atualização pendente':current.revision===0?'Inicialize as pastas':active?'Desativar':'Ativar';
  return '<button type="button" class="folder-switch" role="switch" aria-checked="'+active+'" aria-label="'+action+' '+label+'" title="'+action+' '+label+'" data-folder-switch="'+id+'" data-revision="'+(current?.revision??'')+'" data-state="'+(value||'unknown')+'"'+(unavailable?' disabled':'')+'><span aria-hidden="true"></span></button>';
 }
 function card(id,html,extra=''){
  if(!managed(id))return html;
  const active=state(id)==='active';
  if(!admin())return active?html:'';
  return '<div class="folder-switch-row '+extra+'">'+html+toggle(id)+'</div>';
 }
 function support(){
  if(!admin())return '';
  const current=policy(),fk=functionalPolicy();
  const task=(id,command,text)=>'<button type="button" class="secondary-button" data-folder-switch="'+id+'" data-revision="'+source(id).revision+'" data-folder-command="'+command+'">'+text+'</button>';
  return (current?.pending?task('gestao','resume','Retomar atualização pendente'):current?.revision===0?task('gestao','initialize','Inicializar pastas'):'')+
    (fk?.revision===0?task('funcional','initialize','Inicializar pastas do Funcional'):'');
 }
 // Metadata-only controls for branches that do not have an entry card (e.g.
 // operation groups), including empty folders and roots inherited by shortcuts.
 function otherFolders(ids){
  if(!admin())return '';
  const rows=ids.filter(managed).map(id=>'<div class="folder-switch-row"><span>'+escape(operationalFolders[id])+'</span>'+toggle(id)+'</div>').join('');
  return support()+(rows?'<details class="folder-extras"><summary>Outras pastas</summary>'+rows+'</details>':'');
 }
 async function change(button){
  const {folderSwitch:id,folderCommand:command,revision,state:shown}=button.dataset;
  if(button.disabled||saving||!managed(id)||!admin())return;
  const old=source(id),uid=session().user.uid;
  const valid=()=>admin()&&session().user.uid===uid;
  if(!old||String(old.revision)!==revision)return notify('O estado mudou em outra sessão. Confira a pasta antes de tentar novamente.');
  let data;
  if(command==='resume'&&old.pending)data={resume:true,revision:old.revision};
  else if(command==='initialize'&&old.revision===0)data={initialize:true,revision:0};
  else if(!command&&!old.pending&&old.revision>0&&shown===policyState(id)&&['active','inactive'].includes(shown)){
   data={id,enabled:shown==='inactive',revision:old.revision};
  }else return;
  saving=true;
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  try{
   const result=await publish({functional:Object.hasOwn(functionalFolders,id),data,uid,valid});
   if(!valid())return;
   if(result?.pending)notify('Alguns serviços ainda não confirmaram a mudança. Use Retomar atualização pendente em Governança.');
  }catch(error){
   if(valid())notify(/CONFLICT/.test(error?.code||error?.message)?'Outra sessão alterou as pastas. Confira o estado atual antes de tentar novamente.':'O servidor não confirmou a alteração. Confira a conexão e o estado da pasta.');
  }finally{
   saving=false;
   button.removeAttribute('aria-busy');
   if(valid()&&source(id)===old)button.disabled=false;
  }
 }
 function click(event){
  const button=event.target.closest?.('[data-folder-switch]');
  if(!button)return;
  event.preventDefault();
  event.stopPropagation();
  void change(button);
 }
 const stale=button=>String(source(button.dataset.folderSwitch)?.revision??'')!==button.dataset.revision;
 return {admin,card,toggle,change,click,otherFolders,support,stale,automatic:id=>!managed(id)||state(id)==='active'};
}
