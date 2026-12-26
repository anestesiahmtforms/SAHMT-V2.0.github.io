import {birthdayTime} from './birthday-time.js';
import {contactActionLinks} from './contact-actions.js';
import {personalBirthdayMessage,DEFAULT_BIRTHDAY_MESSAGE,DEFAULT_BIRTHDAY_TEMPLATE,isCommunityCardTemplate} from './community-cards.js';
import './birthday-banner.css';
import './community-cards.css';

const eligible=session=>session?.status==='signed-in'&&session.user?.uid&&session.user.emailVerified===true&&
 session.profile?.uid===session.user.uid&&session.profile.active===true&&session.profile.access===true&&
 !session.offline&&!session.validatingProfile;
const validNames=names=>Array.isArray(names)&&names.length>0&&names.length<=20&&
 names.every(name=>typeof name==='string'&&name.trim()&&name.length<=180);
const validRecipients=(recipients,names)=>Array.isArray(recipients)&&recipients.length===names.length&&
 recipients.every((person,index)=>person?.name===names[index]&&typeof person.token==='string'&&/^[-\w]{16,64}$/.test(person.token));

function birthdayCardFromFeed(feed){
 if(feed?.birthdayCard&&validNames(feed.birthdayCard.names)&&isCommunityCardTemplate(feed.birthdayCard.templateId)&&
   typeof feed.birthdayCard.id==='string'&&typeof feed.birthdayCard.message==='string'){
  const card=feed.birthdayCard;
  return {...card,kind:'BIRTHDAY',names:card.names,recipients:validRecipients(card.recipients,card.names)?card.recipients:[]};
 }
 if(validNames(feed?.names))return {id:`birthday-${feed.day}-0`,kind:'BIRTHDAY',templateId:DEFAULT_BIRTHDAY_TEMPLATE,
  title:'Feliz Aniversário!',message:DEFAULT_BIRTHDAY_MESSAGE,names:feed.names,
  recipients:validRecipients(feed.recipients,feed.names)?feed.recipients:[]};
 return null;
}

function manualCardFromFeed(card){
 if(!card||typeof card.id!=='string'||!/^[-\w]{16,64}$/.test(card.id)||!isCommunityCardTemplate(card.templateId)||
    typeof card.title!=='string'||typeof card.message!=='string'||!validNames(card.names))return null;
 return {...card,kind:'MANUAL',recipients:validRecipients(card.recipients,card.names)?card.recipients:[]};
}

const phrase=names=>names.length===1?names[0]:names.length===2?`${names[0]} e ${names[1]}`:`${names.slice(0,-1).join(', ')} e ${names.at(-1)}`;
const whatsappMessage=(card,session)=>card.kind==='BIRTHDAY'
 ?personalBirthdayMessage(phrase(card.names),session.profile.displayName||session.profile.name||session.user.displayName)
 :`${card.title} ${phrase(card.names)}! ${card.message}`;

export function mountBirthdayBanner({getSession,isCurrent,request,requestPrivate,requestWhatsApp,requestCardWhatsApp,now=Date.now}){
 const user=getSession()?.user;
 if(!eligible(getSession()))return ()=>{};
 const current=()=>!disposed&&isCurrent()&&getSession()?.user===user&&eligible(getSession());
 let disposed=false,timer,dialog,controller,observer,loading=false,shownCard,failedKey,lastFeed,queue=[];
 const closeKey=id=>`sahmt.community-card.closed.${user.uid}.${id}`;
 const closed=id=>{
  try{return localStorage.getItem(closeKey(id))==='1';}catch{return false;}
 };
 const rememberClosed=id=>{try{localStorage.setItem(closeKey(id),'1');}catch{}};
 function hide(){
  observer?.disconnect();observer=null;
  if(dialog){dialog.close();dialog.remove();dialog=null;}
 }
 let personal,privateBirthday;
 const privateLoad=new AbortController();
 function findNextCard(){return privateBirthday&&!closed(privateBirthday.id)?privateBirthday:personal&&!closed(personal.id)?personal:queue.find(card=>!closed(card.id));}
 function presentNext(){
  if(!current()||dialog||document.hidden)return;
  const card=findNextCard();if(card)present(card);
 }
 function dismiss(){
  if(shownCard&&current())rememberClosed(shownCard.id);
  shownCard=null;hide();presentNext();
 }
 function waitForDialog(){
  if(observer)return;
  observer=new MutationObserver(()=>{if(!document.querySelector('dialog[open]')){observer?.disconnect();observer=null;presentNext();}});
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 }
 function present(card){
  if(!current()||dialog||document.hidden||closed(card.id))return;
  if(document.querySelector('dialog[open]')){waitForDialog();return;}
  observer?.disconnect();observer=null;shownCard=card;
  dialog=document.createElement('dialog');dialog.className='sahmt-birthday';
  dialog.dataset.template=card.templateId;
  dialog.style.setProperty('--birthday-art-url',`url("${import.meta.env.BASE_URL}assets/aniversario-sahmt.png")`);
  dialog.setAttribute('aria-label',`SAHMT · ${card.title}`);
  dialog.innerHTML='<div class="birthday-art"><div class="birthday-top"><button type="button" aria-label="Fechar homenagem" class="birthday-x"></button><h1 class="birthday-headline"></h1></div><div class="birthday-middle"><div class="birthday-names"></div></div><div class="birthday-bottom"><p></p></div></div><div class="birthday-actions"><button type="button" class="birthday-whatsapp">ENVIAR MENSAGEM!</button><button type="button" class="birthday-leave" autofocus>Sair</button><p class="birthday-whatsapp-status" role="status" aria-live="polite"></p></div>';
  dialog.querySelector('.birthday-headline').textContent=card.title;
  dialog.querySelector('.birthday-bottom p').textContent=card.message;
  const list=dialog.querySelector('.birthday-names');
  for(const [index,name] of card.names.entries()){
   const line=document.createElement('div');line.textContent=name+(index===card.names.length-1?'!':'');list.append(line);
  }
  dialog.querySelector('.birthday-x').addEventListener('click',dismiss);
  dialog.querySelector('.birthday-leave').addEventListener('click',dismiss);
  const whatsappButton=dialog.querySelector('.birthday-whatsapp'),whatsappStatus=dialog.querySelector('.birthday-whatsapp-status');
  const birthday=card.kind==='BIRTHDAY';
  // Only the account owner can receive this private self-test in team mode.
  const selfContact=()=>{
   if(card!==privateBirthday||!card.id.startsWith('private-self-'))return '';
   const {profile,accountMode}=getSession();
   if(accountMode!=='team'||profile?.uid!==user.uid||profile.displayName!==card.names[0])return '';
   return contactActionLinks({phone:profile.phone}).whatsApp;
  };
  let picker;
  if(birthday){
   if(card.recipients.length>1){
    picker=document.createElement('select');
    picker.className='birthday-contact';
    picker.setAttribute('aria-label','Aniversariante no WhatsApp');
    picker.add(new Option('Escolha o aniversariante',''));
    card.recipients.forEach(({name},index)=>picker.add(new Option(name,String(index))));
    whatsappButton.before(picker);
   }
   dialog.querySelector('.birthday-x').remove();
   dialog.querySelector('.birthday-leave').remove();
   whatsappButton.textContent='ENVIE UMA MENSAGEM';
   whatsappButton.autofocus=!picker;
   if(picker)picker.autofocus=true;
   whatsappStatus.textContent=selfContact()?'Teste privado · A conversa será aberta com o seu próprio número.':card.recipients.length?'Abra a conversa no WhatsApp e revise a mensagem antes de enviar.':'Escolha o contato no WhatsApp.';
  }
  if(card===personal){whatsappButton.remove();whatsappStatus.remove();}
  else whatsappButton.addEventListener('click',async()=>{
   if(!current()||!dialog?.isConnected||whatsappButton.disabled)return;
   if(picker&&!picker.value){whatsappStatus.textContent='Selecione quem vai receber a mensagem.';picker.focus();return;}
   const recipient=picker?card.recipients[Number(picker.value)]:card.recipients[0];
   if(picker)picker.disabled=true;
   whatsappButton.disabled=true;whatsappStatus.textContent='Preparando a mensagem…';
   let popup;try{popup=window.open('about:blank','_blank');}catch{}
   const message=whatsappMessage(picker?{...card,names:[recipient.name]}:card,getSession()),shareUrl=()=>`https://wa.me/?text=${encodeURIComponent(message)}`;
   let target='',fallback=false;
   const directRequest=picker||card.names.length===1&&card.recipients.length===1
    ?card.kind==='BIRTHDAY'?requestWhatsApp:requestCardWhatsApp:null;
   const ownLink=selfContact();
   if(ownLink){
    const url=new URL(ownLink);
    url.searchParams.set('text',message);
    target=url.href;
   }else if(directRequest){
    try{
     const options=card.kind==='BIRTHDAY'?{token:recipient.token,uid:user.uid,isCurrent:current,signal:AbortSignal.timeout(15000)}
      :{cardId:card.id,token:card.recipients[0].token,uid:user.uid,isCurrent:current};
     const contact=await directRequest(options);
     if(!current()||!dialog?.isConnected){popup?.close();return;}
     if(birthday&&contact?.name&&contact.name!==recipient.name)throw Error('Contato divergente');
     const link=contactActionLinks({phone:contact?.phone}).whatsApp;
     if(link){const url=new URL(link);url.searchParams.set('text',message);target=url.href;}else fallback=true;
    }catch{fallback=true;}
   }else target=shareUrl();
   if(!target)target=shareUrl();
   if(!current()||shownCard!==card||!whatsappButton.isConnected){popup?.close();return;}
   if(birthday){
    dismiss();
    if(popup&&!popup.closed){
     try{popup.opener=null;popup.location.replace(target);return;}catch{popup.close();}
    }
    window.location.assign(target);
    return;
   }
   if(popup){popup.opener=null;try{popup.location.replace(target);}catch{popup.close();fallback=true;}}
   else fallback=true;
   whatsappStatus.textContent=fallback?'Escolha o contato no WhatsApp. Revise a mensagem antes de enviar.'
    :card.names.length>1?'Escolha a conversa no WhatsApp e digite @ para marcar cada pessoa homenageada.'
    :'Conversa aberta no WhatsApp. Revise a mensagem antes de enviar.';
   if(fallback){const link=document.createElement('a');link.href=target;link.target='_blank';link.rel='noopener noreferrer';link.textContent='ABRIR WHATSAPP';whatsappStatus.append(' ',link);}
   whatsappButton.disabled=false;
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!birthday)dismiss();});
  document.body.append(dialog);dialog.showModal();
 }
 function normalizedFeed(result,day,open){
  const birthday=open?birthdayCardFromFeed(result):null;
  const manual=manualCardFromFeed(result?.manualCard);
  return {day,open,cards:[...(birthday?[{...birthday,day}]:[]),...(manual?[manual]:[])]};
 }
 async function update(){
  clearTimeout(timer);
  if(!current())return hide();
  const {day,open,delay}=birthdayTime(now());
  const sameWindow=()=>{
   const latest=birthdayTime(now());
   return latest.day===day&&latest.open===open;
  };
  if(lastFeed&&(lastFeed.day!==day||lastFeed.open!==open)){lastFeed=null;queue=[];}
  if(shownCard!==privateBirthday&&shownCard?.kind==='BIRTHDAY'&&(!open||shownCard.day!==day)){shownCard=null;hide();}
  if(document.hidden||navigator.onLine===false)return;
  timer=setTimeout(update,delay);
  if(lastFeed?.day===day&&lastFeed.open===open){queue=lastFeed.cards;presentNext();return;}
  if(loading||failedKey===`${day}:${open}`)return;
  loading=true;controller=new AbortController();
  try{
   const result=await request({uid:user.uid,isCurrent:current,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(45000)])});
   if(!current()||!sameWindow())return;
   lastFeed=normalizedFeed(result,day,open);queue=lastFeed.cards;failedKey=null;presentNext();
  }catch{failedKey=`${day}:${open}`;}
  finally{
   loading=false;
   // A pending request can outlive the 00:01 opening or midnight.
   if(current()&&!sameWindow())void update();
  }
 }
 function resume(event){
  // A failed read may recover with connectivity. Reuse successful feeds for the current day.
  if(event.type==='online'&&current())failedKey=null;
  void update();
 }
 function storage(event){if(event.key?.startsWith(`sahmt.community-card.closed.${user.uid}.`))void update();}
 document.addEventListener('visibilitychange',resume);
 window.addEventListener('pageshow',resume);
 window.addEventListener('online',resume);
 window.addEventListener('storage',storage);
 if(requestPrivate&&getSession().accountMode==='team'){
  void requestPrivate(AbortSignal.any([privateLoad.signal,AbortSignal.timeout(20000)])).then(value=>{
   if(!current()||getSession().accountMode!=='team')return;
   personal=manualCardFromFeed(value?.card);
   const birthday=manualCardFromFeed(value?.birthday);
   if(birthday)privateBirthday={...birthday,kind:'BIRTHDAY',recipients:[]};
   presentNext();
  }).catch(()=>{ /* Public cards remain independent of private delivery. */ });
 }
 void update();
 return ()=>{
  disposed=true;privateLoad.abort();clearTimeout(timer);controller?.abort();hide();
  document.removeEventListener('visibilitychange',resume);
  window.removeEventListener('pageshow',resume);
  window.removeEventListener('online',resume);
  window.removeEventListener('storage',storage);
 };
}
