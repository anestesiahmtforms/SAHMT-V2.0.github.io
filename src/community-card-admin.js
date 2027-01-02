import {contactActionLinks} from './contact-actions.js';
import {personalBirthdayMessage,COMMUNITY_CARD_TEMPLATES,DEFAULT_BIRTHDAY_MESSAGE,DEFAULT_BIRTHDAY_TEMPLATE,MANUAL_CARD_KINDS,manualCardPreset} from './community-cards.js';
import './community-cards.css';

const templateOptions=(includeBirthday=true)=>COMMUNITY_CARD_TEMPLATES.filter(item=>includeBirthday||item.id!==DEFAULT_BIRTHDAY_TEMPLATE).map(item=>`<option value="${item.id}">${item.label}</option>`).join('');
const kindOptions=()=>MANUAL_CARD_KINDS.map(item=>`<option value="${item.id}">${item.label}</option>`).join('');
const cardTemplateForKind=kind=>({SOLIDARITY:'solidarity-soft',CONGRATULATIONS:'celebration-gold',PRIDE:'pride-colors',GRATITUDE:'gratitude-green',OTHER:'celebration-gold'})[kind]||'celebration-gold';
const formatDate=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return 'Data indisponível';
 return new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
};
const localDate=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'horário indisponível';

function renderPreview(host,{templateId,title,names,message,birthday=false,onMessage}={}){
 host.replaceChildren();
 const card=document.createElement('div');card.className='community-card-preview';card.dataset.template=templateId||DEFAULT_BIRTHDAY_TEMPLATE;
 card.style.setProperty('--birthday-art-url',`url("${import.meta.env.BASE_URL}assets/aniversario-sahmt.png")`);
 const brand=document.createElement('span');brand.className='community-card-preview__brand';brand.textContent='SAHMT';
 const heading=document.createElement('h4');heading.className='community-card-preview__title';heading.textContent=title||'';
 const people=document.createElement('p');people.className='community-card-preview__names';people.textContent=(names||[]).join(' · ')||'Nome(s) da homenagem';
 const copy=document.createElement('p');copy.className='community-card-preview__message';copy.textContent=message||'';
 const actions=document.createElement('div');actions.className='community-card-preview__actions';
 if(birthday){
  if(onMessage)for(const [index,name] of names.entries()){
   const button=document.createElement('button');
   button.type='button';button.className='primary-button';
   button.textContent=names.length===1?'Enviar mensagem no WhatsApp':'WhatsApp · '+name;
   button.addEventListener('click',()=>onMessage(button,index));
   actions.append(button);
  }else actions.textContent='Prévia · WhatsApp disponível no dia do aniversário';
 }else for(const label of ['ENVIAR MENSAGEM!','Sair']){const item=document.createElement('span');item.textContent=label;actions.append(item);}
 card.append(brand,heading,people,copy);
 host.append(card);
 (birthday?host:card).append(actions);
}

function renderUpcoming(host,items){
 host.replaceChildren();
 if(!items?.length){host.textContent='Nenhum aniversário próximo encontrado nos cadastros ativos.';return;}
 for(const item of items){
  const row=document.createElement('li'),date=document.createElement('strong'),names=document.createElement('span');
  date.textContent=formatDate(item.date);names.textContent=item.names.join(', ');row.append(date,names);host.append(row);
 }
}

function renderRecipients(host,people,filter=''){
 const selected=new Set([...host.querySelectorAll('input[name="honoreeUid"]:checked')].map(input=>input.value));
 host.replaceChildren();
 const normalized=filter.trim().toLocaleLowerCase('pt-BR');
 for(const person of people){
  const label=document.createElement('label'),input=document.createElement('input'),name=document.createElement('span');
  input.type='checkbox';input.name='honoreeUid';input.value=person.uid;
  input.checked=selected.has(person.uid);
  input.dataset.honoreeName=person.name;
  name.textContent=person.name;label.append(input,name);
  label.hidden=normalized&&!person.name.toLocaleLowerCase('pt-BR').includes(normalized);
  host.append(label);
 }
 if(!host.childElementCount)host.textContent='Nenhum cadastro ativo disponível.';
}

function mountBirthdayContact(form,roster,call,current){
 form.innerHTML='<h4>WhatsApp do aniversário</h4><label>Integrante<select required name="person"><option value="">Selecione uma pessoa</option></select></label>'+
  '<label>Celular com DDD<input type="tel" name="phone" autocomplete="off" maxlength="24" required disabled></label>'+
  '<p role="status" aria-live="polite">Esta alteração vale apenas para o cartão de aniversário.</p>'+
  '<button type="submit" class="primary-button" disabled>Salvar telefone</button> '+
  '<button type="button" class="secondary-button" disabled>Usar telefone do cadastro</button>';
 const person=form.elements.person,phone=form.elements.phone,status=form.querySelector('[role=status]');
 const [save,restore]=form.querySelectorAll('button');
 for(const {uid,name} of roster)person.add(new Option(name,uid));
 let version=null,requestId=0;
 async function contact(mode){
  const uid=person.value,writing=mode!=='read',ticket=++requestId;
  if(writing&&(!uid||version===null||save.disabled))return;
  if(writing&&!window.confirm((mode==='restore'?'Restaurar o telefone do cadastro de ':'Salvar o telefone de ')+person.selectedOptions[0].text+' no cartão de aniversário?'))return;
  const input=writing?{uid,expectedVersion:version,phone:mode==='restore'?'':phone.value.trim()}:{uid};
  phone.disabled=save.disabled=restore.disabled=true;
  person.disabled=writing;
  if(!writing)phone.value='';
  version=null;
  status.textContent=writing?'Salvando…':uid?'Consultando…':'Selecione uma pessoa.';
  if(!uid)return;
  try{
   const result=await call(writing?'BIRTHDAY_CONTACT_SAVE':'BIRTHDAY_CONTACT',input);
   if(!current()||!form.isConnected||ticket!==requestId)return;
   if(result.uid!==uid||!Number.isSafeInteger(result.version))throw Error();
   phone.value=result.phone.replace(/^55(\d{2})(\d{4,5})(\d{4})$/,'($1) $2-$3');
   version=result.version;
   phone.disabled=save.disabled=false;
   restore.disabled=!result.custom;
   status.textContent=(writing?'Alteração salva. ':'')+(result.custom?'Número exclusivo para aniversários.':'Usando o Cadastro Profissional.');
  }catch(error){
   if(!current()||ticket!==requestId)return;
   if(error.code==='REGISTRATION_INVALID_PHONE'){
    version=input.expectedVersion;phone.disabled=save.disabled=false;
    status.textContent='Informe o celular com DDD e nove dígitos.';
   }else{
    person.value='';phone.value='';
    status.textContent=error.status===409?'O número foi alterado. Selecione novamente.':'Selecione a pessoa novamente para conferir o telefone.';
   }
  }finally{if(ticket===requestId)person.disabled=false;}
 }
 person.onchange=()=>contact('read');
 form.onsubmit=e=>{e.preventDefault();if(phone.value.trim())void contact('save');};
 restore.onclick=()=>contact('restore');
}

function renderActiveCard(host,card){
 host.replaceChildren();
 if(!card){host.textContent='Nenhum cartão manual cadastrado.';return;}
 const summary=document.createElement('p');
 summary.textContent=`${card.active?'Em exibição':'Encerrado'} · ${card.title} · Para: ${card.names.join(', ')} · publicado ${localDate(card.issuedAt)}.`;
 host.append(summary);
 if(card.active){
  const button=document.createElement('button');button.type='button';button.className='secondary-button';
  button.dataset.closeManualCard='';button.textContent='Encerrar exibição deste cartão';host.append(button);
 }
}

export function mountCommunityCardDialog(root,{sender,request,isCurrent,onExit,loadOnOpen=false}){
 const dialog=document.createElement('dialog');
 dialog.className='community-card-admin-dialog';
 dialog.setAttribute('aria-labelledby','community-card-admin-title');
 dialog.innerHTML='<div data-card-body></div><footer><button type="button" class="secondary-button">Voltar</button></footer>';
 root.replaceChildren(dialog);
 const close=()=>{if(isCurrent()&&dialog.open)onExit();};
 dialog.querySelector('footer button').addEventListener('click',close);
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 const cleanup=mountCommunityCardAdmin(dialog.querySelector('[data-card-body]'),{
  sender,request,isCurrent:()=>dialog.open&&isCurrent()
 });
 dialog.showModal();
 if(loadOnOpen)dialog.querySelector('[data-card-admin-load]').click();
 return ()=>{cleanup();dialog.close();dialog.remove();};
}

export function mountCommunityCardAdmin(host,{sender,request,isCurrent=()=>true}={}){
 if(!host||typeof request!=='function')return ()=>{};
 const controller=new AbortController(),signal=controller.signal;
 let state=null,disposed=false;
 const current=()=>!disposed&&!signal.aborted&&isCurrent()&&host.isConnected;
 const setStatus=(message,error=false)=>{
  const status=host.querySelector('[data-card-admin-status]');
  if(status){status.textContent=message;status.classList.toggle('is-error',error);}
 };
 host.innerHTML='<section class="community-card-admin" aria-labelledby="community-card-admin-title"><header><h2 id="community-card-admin-title">Cartões e homenagens</h2><p>Consulte a agenda de aniversários, ajuste o cartão automático e prepare uma homenagem manual.</p></header><button type="button" class="secondary-button" data-card-admin-load>Consultar agenda e configurações</button><p class="community-card-admin__status" data-card-admin-status role="status" aria-live="polite">Os dados são consultados somente quando você solicitar.</p><div class="community-card-admin__workspace" data-card-admin-workspace hidden></div></section>';
 const workspace=host.querySelector('[data-card-admin-workspace]'),loadButton=host.querySelector('[data-card-admin-load]');
 const call=async(action,input={})=>request(action,input,{signal});

 function drawActive(){
  const panel=workspace.querySelector('[data-manual-active]');if(!panel)return;
  renderActiveCard(panel,state.manualCard);
  panel.querySelector('[data-close-manual-card]')?.addEventListener('click',async event=>{
   const button=event.currentTarget;button.disabled=true;setStatus('Encerrando o cartão para os próximos acessos…');
   try{
    await call('MANUAL_CARD_CLOSE',{id:state.manualCard.id});
    if(!current())return;
    state.manualCard={...state.manualCard,active:false};drawActive();setStatus('Cartão encerrado. Quem já o abriu poderá fechá-lo no próprio banner.');
   }catch(error){if(current()){button.disabled=false;setStatus(error.code==='REGISTRATION_BIRTHDAY_CONFLICT'?'O cartão mudou. Atualize a agenda antes de tentar novamente.':'Não foi possível encerrar o cartão.',true);}}
  },{signal});
 }

 function drawWorkspace(){
  workspace.hidden=false;
  workspace.innerHTML='<nav class="card-section-links" aria-label="Acessos aos cartões"><button class="secondary-button" type="button" data-section-link="birthday-admin-heading">Aniversários</button><button class="secondary-button" type="button" data-section-link="manual-card-heading">Elogios e homenagens</button></nav><div class="community-card-admin__grid"><section class="community-card-admin__panel" aria-labelledby="birthday-admin-heading"><h3 id="birthday-admin-heading">Aniversário automático</h3><p>O banner aparece no primeiro acesso entre 00h01 e 23h59, no horário de Brasília. Cada pessoa pode fechá-lo para si.</p><div class="community-card-admin__next"><strong>Próximos aniversários</strong><ul data-upcoming-birthdays></ul></div><form data-birthday-settings><label class="community-card-admin__toggle"><input type="checkbox" name="enabled"><span>Exibir homenagem automática de aniversário</span></label><label>Modelo visual<select name="templateId">'+templateOptions()+'</select></label><label>Mensagem<textarea name="message" rows="3" maxlength="600" required></textarea></label><div data-birthday-preview></div><button type="submit" class="primary-button">Salvar cartão de aniversário</button></form></section><section class="community-card-admin__panel" aria-labelledby="manual-card-heading"><h3 id="manual-card-heading">Homenagem manual</h3><p>Escolha elogio e reconhecimento, agradecimento, solidariedade, congratulações ou outra mensagem. Selecione até 20 pessoas.</p><p>O cartão aparece para toda a equipe ativa na próxima abertura do PWA. As pessoas selecionadas são homenageadas e aparecem no botão do WhatsApp.</p><div class="community-card-admin__active" data-manual-active></div><form data-manual-card><label>Tipo de mensagem<select name="kind">'+kindOptions()+'</select></label><label>Modelo visual<select name="templateId">'+templateOptions(false)+'</select></label><label>Título<input name="title" maxlength="100" required></label><label>Mensagem<textarea name="message" rows="4" maxlength="700" required></textarea></label><label>Filtrar pessoas<input type="search" data-recipient-search placeholder="Digite um nome"></label><fieldset class="community-card-admin__recipients"><legend>Pessoas homenageadas</legend><div data-recipient-list></div></fieldset><div data-manual-preview></div><button type="submit" class="primary-button">Publicar cartão para a equipe</button></form></section></div>';
  for(const link of workspace.querySelectorAll('[data-section-link]')){
   link.addEventListener('click',()=>{
    const heading=workspace.querySelector('#'+link.dataset.sectionLink);
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
   });
  }
  renderUpcoming(workspace.querySelector('[data-upcoming-birthdays]'),state.upcoming);
  if(state.canEditBirthdayPhone){
   const contactForm=document.createElement('form');
   workspace.querySelector('[data-birthday-settings]').before(contactForm);
   mountBirthdayContact(contactForm,state.roster,call,current);
  }
  const birthdayForm=workspace.querySelector('[data-birthday-settings]'),settings=state.settings||{};
  birthdayForm.elements.enabled.checked=settings.enabled!==false;
  birthdayForm.elements.templateId.value=settings.templateId||DEFAULT_BIRTHDAY_TEMPLATE;
  birthdayForm.elements.message.value=settings.message||DEFAULT_BIRTHDAY_MESSAGE;
  const upcoming=state.upcoming?.[0];
  const birthdayPreview=workspace.querySelector('[data-birthday-preview]');
  async function openBirthdayContact(button,index){
   if(!current()||button.disabled)return;
   button.disabled=true;
   let popup;
   try{
    popup=window.open('about:blank','_blank');
    if(popup)popup.opener=null;
    const feed=await call('BIRTHDAYS_TODAY');
    if(!current()||!button.isConnected){popup?.close();return;}
    const recipients=feed.birthdayCard?.recipients;
    if(feed.day!==upcoming.date||!Array.isArray(recipients)||recipients.length!==upcoming.names.length||
       !recipients.every((r,i)=>r.name===upcoming.names[i]))throw Error();
    const {token,name}=recipients[index];
    const contact=await call('BIRTHDAY_WHATSAPP',{token});
    if(!current()||!button.isConnected){popup?.close();return;}
    if(contact.day!==feed.day||contact.name!==name)throw Error();
    const url=new URL(contactActionLinks({phone:contact.phone}).whatsApp);
    url.searchParams.set('text',personalBirthdayMessage(name,sender));
    if(popup&&!popup.closed)popup.location.replace(url.href);
    else window.location.assign(url.href);
   }catch{
    popup?.close();
    if(current())setStatus('Não foi possível confirmar o contato de hoje. Confira o cartão ativo e o cadastro profissional.',true);
   }finally{button.disabled=false;}
  }
  const drawBirthdayPreview=()=>renderPreview(birthdayPreview,{birthday:true,
   onMessage:upcoming&&upcoming.date===state.today&&state.settings?.enabled?openBirthdayContact:null,templateId:birthdayForm.elements.templateId.value,
   title:'Feliz Aniversário!',names:upcoming?.names||[],message:birthdayForm.elements.message.value});
  birthdayForm.addEventListener('input',drawBirthdayPreview,{signal});
  drawBirthdayPreview();
  birthdayForm.addEventListener('submit',async event=>{
   event.preventDefault();const button=birthdayForm.querySelector('[type="submit"]');button.disabled=true;
   setStatus('Salvando configuração do banner automático…');
   try{
    const result=await call('BIRTHDAY_SETTINGS_SAVE',{expectedVersion:state.settings?.version||0,enabled:birthdayForm.elements.enabled.checked,
     templateId:birthdayForm.elements.templateId.value,message:birthdayForm.elements.message.value});
    if(!current())return;
    state.settings=result.settings;drawBirthdayPreview();setStatus('Cartão de aniversário salvo. A nova versão será usada nas próximas aberturas do banner.');
   }catch(error){if(current())setStatus(error.code==='REGISTRATION_BIRTHDAY_CONFLICT'?'A configuração foi alterada em outra sessão. Consulte a agenda novamente.':'Não foi possível salvar. Confira a mensagem e tente novamente.',true);}
   finally{if(current())button.disabled=false;}
  },{signal});

  const manualForm=workspace.querySelector('[data-manual-card]'),recipientList=workspace.querySelector('[data-recipient-list]');
  renderRecipients(recipientList,state.roster||[]);
  const drawManualPreview=()=>{
   const selected=[...manualForm.querySelectorAll('input[name="honoreeUid"]:checked')].map(item=>item.dataset.honoreeName);
   renderPreview(workspace.querySelector('[data-manual-preview]'),{templateId:manualForm.elements.templateId.value,
    title:manualForm.elements.title.value,names:selected,message:manualForm.elements.message.value});
  };
  const changeKind=()=>{
   const preset=manualCardPreset(manualForm.elements.kind.value);
   manualForm.elements.title.value=preset.title;manualForm.elements.message.value=preset.message;
   manualForm.elements.templateId.value=cardTemplateForKind(preset.id);drawManualPreview();
  };
  manualForm.elements.kind.addEventListener('change',changeKind,{signal});
  // Replacing the preview again on blur shifts the next tap target in WebKit.
  manualForm.addEventListener('input',drawManualPreview,{signal});
  manualForm.querySelector('[data-recipient-search]').addEventListener('input',event=>renderRecipients(recipientList,state.roster||[],event.currentTarget.value),{signal});
  changeKind();
  manualForm.addEventListener('submit',async event=>{
   event.preventDefault();
   const honoreeUids=[...manualForm.querySelectorAll('input[name="honoreeUid"]:checked')].map(item=>item.value);
   if(honoreeUids.length>20){setStatus('Selecione até 20 pessoas para cada cartão.',true);return;}
   if(!honoreeUids.length){setStatus('Escolha ao menos uma pessoa para homenagear.',true);return;}
   if(state.manualCard?.active===true&&!window.confirm('Publicar este cartão substituirá o que está atualmente ativo. Deseja continuar?'))return;
   const button=manualForm.querySelector('[type="submit"]');button.disabled=true;setStatus('Publicando o cartão manual…');
   try{
    const result=await call('MANUAL_CARD_PUBLISH',{kind:manualForm.elements.kind.value,templateId:manualForm.elements.templateId.value,
     title:manualForm.elements.title.value,message:manualForm.elements.message.value,honoreeUids,replaceId:state.manualCard?.id||''});
    if(!current())return;
    state.manualCard=result.manualCard;drawActive();setStatus('Cartão publicado. A equipe o verá ao abrir o PWA; o envio pelo WhatsApp continua manual.');
   }catch(error){if(current())setStatus(error.code==='REGISTRATION_BIRTHDAY_RECIPIENT_INVALID'?'Uma das pessoas está sem cadastro profissional ativo. Atualize a agenda e escolha novamente.':error.code==='REGISTRATION_BIRTHDAY_CONFLICT'?'O cartão ativo mudou. Atualize a agenda antes de publicar.':'Não foi possível publicar o cartão. Confira os campos e tente novamente.',true);}
   finally{if(current())button.disabled=false;}
  },{signal});
  drawActive();
 }

 async function load(){
  if(!current())return;
  if(loadButton.disabled||workspace.querySelector('button:disabled'))return;
  if(state&&!window.confirm('Atualizar a agenda vai substituir os textos e as seleções ainda não salvos. Continuar?'))return;
  loadButton.disabled=true;workspace.inert=true;setStatus('Consultando os cadastros ativos e a configuração…');
  try{
   const result=await call('BIRTHDAY_ADMIN_SUMMARY');
   if(!current())return;
   state=result;drawWorkspace();loadButton.textContent='Atualizar agenda e configurações';setStatus('Agenda e configuração atualizadas.');
  }catch(error){if(current())setStatus(error.code==='REGISTRATION_FORBIDDEN'?'Apenas a administração pode gerenciar os cartões.':'Não foi possível consultar a agenda. Tente novamente.',true);}
  finally{if(current()){loadButton.disabled=false;workspace.inert=false;}}
 }
 loadButton.addEventListener('click',load,{signal});
 return ()=>{disposed=true;controller.abort();host.replaceChildren();};
}
