import {registrationField,isRegistrationList} from './registration-fields.js';
import {professionalRecordFields,professionalTextAnswer} from './registration-domain.js';
import {callRegistrationApi} from './registration-client.js';
import './registration-ui.css';

export function mountProfessionalEditor(host,{uid,record,current,reload}){
 const edit=document.createElement('button');
 edit.type='button';
 edit.className='secondary-button';
 edit.textContent='Editar cadastro profissional';
 host.prepend(edit);
 edit.onclick=()=>{
  if(!current())return;
  const fields=professionalRecordFields(record.answers,record.formVariant==='resident');
  const form=document.createElement('form');
  form.className='reg-form';
  form.dataset.adminProfessional='';
  form.noValidate=true;
  form.autocomplete='off';
  form.innerHTML='<h3></h3><div class="reg-grid">'+fields.map(f=>registrationField({...f,label:f.label||f.id},
   professionalTextAnswer(f.id,record.answers[f.id]))).join('')+
   '</div><p role="status"></p><button type="submit" class="primary-button">Salvar alterações</button> <button type="button" class="secondary-button">Cancelar</button>';
  form.querySelector('h3').textContent=record.answers.fullName;
  const status=form.querySelector('[role=status]'),[save,cancel]=form.querySelectorAll('button.primary-button,button.secondary-button');
  const snapshot=()=>{
   const data=new FormData(form);
   return Object.fromEntries(fields.map(f=>[f.id,isRegistrationList(f)?data.getAll(f.id):String(data.get(f.id)??'')]));
  };
  const original=snapshot();
  const changes=()=>Object.fromEntries(Object.entries(snapshot()).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(original[k])));
  cancel.onclick=()=>{if(!Object.keys(changes()).length||window.confirm('Descartar alterações?'))reload();};
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!current()||save.disabled)return;
   const patch=changes();
   if(!Object.keys(patch).length){status.textContent='Nenhum campo alterado.';return;}
   if(!window.confirm('Salvar as alterações no cadastro de '+record.answers.fullName+'?'))return;
   const controls=[...form.elements].filter(c=>!c.disabled);
   controls.forEach(c=>c.disabled=true);
   status.textContent='Salvando…';
   try{
    const result=await callRegistrationApi({uid,kind:'professional',action:'ADMIN_SAVE',
     input:{uid:record.uid,expectedVersion:record.version,changes:patch},isCurrent:current});
    if(!current())return;
    if(result.record?.uid!==record.uid||result.record.version!==record.version+1)throw Error();
    await reload();
    if(host.isConnected&&!host.querySelector('[data-admin-professional]')){
     const message=document.createElement('p');
     message.setAttribute('role','status');message.textContent='Cadastro atualizado.';host.prepend(message);
    }
   }catch(error){
    if(!current())return;
    controls.forEach(c=>c.disabled=false);
    const field=fields.find(f=>error.code==='REGISTRATION_INVALID_'+f.id.toUpperCase());
    status.textContent=error.status===409?'O cadastro mudou. Reabra a ficha antes de editar.':
     field?'Confira o campo '+field.label+'.':'Não foi possível confirmar a alteração. Reabra a ficha para conferir.';
    if(field)form.querySelector('[name="'+field.id+'"]')?.focus();
   }
  };
  host.replaceChildren(form);
  form.scrollIntoView({block:'start'});
 };
}
