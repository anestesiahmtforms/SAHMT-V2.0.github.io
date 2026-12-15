import {birthdayTime} from './birthday-time.js';
import {contactActionLinks} from './contact-actions.js';
import './birthday-banner.css';

let lastNotice;
const eligible=session=>session?.status==='signed-in'&&session.user?.uid&&session.user.emailVerified===true&&
 session.profile?.uid===session.user.uid&&session.profile.active===true&&session.profile.access===true&&
 !session.offline&&!session.validatingProfile;

export function mountBirthdayBanner({getSession,isCurrent,request,requestWhatsApp,now=Date.now}){
 const user=getSession()?.user;
 if(!eligible(getSession()))return ()=>{};
 const key='sahmt.birthday.closed.'+user.uid;
 const current=()=>!disposed&&isCurrent()&&getSession()?.user===user&&eligible(getSession());
 let disposed=false,timer,dialog,controller,observer,loading=false,shownDay,failedDay;
 const closed=day=>{
  if(lastNotice?.user===user&&lastNotice.day===day&&lastNotice.closed)return true;
  try{return localStorage.getItem(key)===day;}catch{return false;}
 };
 function hide(){
  observer?.disconnect();observer=null;
  if(dialog){dialog.close();dialog.remove();dialog=null;}
 }
 function dismiss(){
  if(shownDay&&current()){
   if(lastNotice?.user===user&&lastNotice.day===shownDay)lastNotice.closed=true;
   try{localStorage.setItem(key,shownDay);}catch{}
  }
  hide();
 }
 function present({day,names}){
  if(!current()||dialog||document.hidden||!names.length||closed(day))return;
  if(document.querySelector('dialog[open]')){
   if(!observer){
    observer=new MutationObserver(()=>{if(!document.querySelector('dialog[open]'))void update();});
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
   }
   return;
  }
  observer?.disconnect();observer=null;
  shownDay=day;
  dialog=document.createElement('dialog');
  dialog.className='sahmt-birthday';
  dialog.setAttribute('aria-label','SAHMT · Feliz aniversário!');
  dialog.innerHTML='<div class="birthday-art">'+
   '<div class="birthday-top"><button type="button" aria-label="Fechar homenagem" class="birthday-x"></button></div>'+
   '<div class="birthday-middle"><div class="birthday-names"></div></div>'+
   '<div class="birthday-bottom"><p>A equipe SAHMT deseja um dia especial, com muita saúde, alegria e muitas conquistas.</p></div>'+
   '</div><div class="birthday-actions"><button type="button" class="birthday-whatsapp">ENVIAR MENSAGEM!</button>'+
   '<button type="button" class="birthday-leave" autofocus>Sair</button><p class="birthday-whatsapp-status" role="status" aria-live="polite"></p></div>';
  const list=dialog.querySelector('.birthday-names');
  for(const [i,name] of names.entries()){
   const line=document.createElement('div');
   line.textContent=name+(i===names.length-1?'!':'');
   list.append(line);
  }
  dialog.querySelector('.birthday-x').addEventListener('click',dismiss);
  dialog.querySelector('.birthday-leave').addEventListener('click',dismiss);
  const whatsappButton=dialog.querySelector('.birthday-whatsapp');
  const whatsappStatus=dialog.querySelector('.birthday-whatsapp-status');
  whatsappButton.addEventListener('click',async()=>{
   if(!current()||!dialog?.isConnected||whatsappButton.disabled)return;
   whatsappButton.disabled=true;
   whatsappStatus.textContent='Preparando a mensagem…';
   let popup;
   try{popup=window.open('about:blank','_blank');}catch{}
   const celebration=names.length>1
    ?names.length===2?`${names[0]} e ${names[1]}`:`${names.slice(0,-1).join(', ')} e ${names.at(-1)}`
    :names[0];
   const message=`Feliz aniversário, ${celebration}! A equipe SAHMT deseja um dia especial, com saúde, alegria e muitas conquistas.`;
   const shareUrl=()=>`https://wa.me/?text=${encodeURIComponent(message)}`;
   let target='',fallback=false;
   if(names.length===1&&request&&recipients.length===1&&requestWhatsApp){
    try{
     const contact=await requestWhatsApp({token:recipients[0].token,uid:user.uid,isCurrent:current});
     if(!current()||!dialog?.isConnected){popup?.close();return;}
     const link=contactActionLinks({phone:contact?.phone}).whatsApp;
     if(link){const url=new URL(link);url.searchParams.set('text',message);target=url.href;}
     else fallback=true;
    }catch{fallback=true;}
   }else target=shareUrl();
   if(!target)target=shareUrl();
   if(popup){
    popup.opener=null;
    try{popup.location.replace(target);}catch{popup.close();fallback=true;}
   }else fallback=true;
   whatsappStatus.textContent=fallback
    ?'Escolha o contato no WhatsApp. Revise a mensagem antes de enviar.'
    :names.length>1
     ?'Escolha o grupo no WhatsApp e digite @ para marcar cada aniversariante.'
     :'Conversa aberta no WhatsApp. Revise a mensagem antes de enviar.';
   if(fallback){
    const link=document.createElement('a');link.href=target;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='ABRIR WHATSAPP';whatsappStatus.append(' ',link);
   }
   whatsappButton.disabled=false;
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
  document.body.append(dialog);
  dialog.showModal();
 }
 async function update(){
  clearTimeout(timer);
  if(!current())return hide();
  const {day,open,delay}=birthdayTime(now());
  if(!open||shownDay&&shownDay!==day||closed(day))hide();
  if(document.hidden)return;
  timer=setTimeout(update,delay);
  if(!open||closed(day)||loading)return;
  if(lastNotice?.user===user&&lastNotice.day===day)return present(lastNotice);
  if(failedDay===day)return;
  loading=true;
  controller=new AbortController();
  try{
   const result=await request({uid:user.uid,isCurrent:current,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
   if(!current()||birthdayTime(now()).day!==day)return;
   if(result?.early||result?.day!==day||!Array.isArray(result.names)||
      !result.names.every(name=>typeof name==='string'&&name.trim()&&name.length<=180))return;
   const recipients=Array.isArray(result.recipients)&&result.recipients.length===result.names.length&&
    result.recipients.every((person,i)=>person?.name===result.names[i]&&typeof person.token==='string'&&/^[-\w]{16,64}$/.test(person.token))
     ?result.recipients:[];
   lastNotice={day,user,names:result.names,recipients};
   present(lastNotice);
  }catch{failedDay=day;}
  finally{loading=false;}
 }
 function resume(){failedDay=null;void update();}
 function storage(event){if(event.key===key)void update();}
 document.addEventListener('visibilitychange',resume);
 window.addEventListener('pageshow',resume);
 window.addEventListener('online',resume);
 window.addEventListener('storage',storage);
 void update();
 return ()=>{
  disposed=true;clearTimeout(timer);controller?.abort();hide();
  document.removeEventListener('visibilitychange',resume);
  window.removeEventListener('pageshow',resume);
  window.removeEventListener('online',resume);
  window.removeEventListener('storage',storage);
 };
}
