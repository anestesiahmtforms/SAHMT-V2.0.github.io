import {birthdayTime} from './birthday-time.js';
import './birthday-banner.css';

let lastNotice;
const eligible=session=>session?.status==='signed-in'&&session.user?.uid&&session.user.emailVerified===true&&
 session.profile?.uid===session.user.uid&&session.profile.active===true&&session.profile.access===true&&
 !session.offline&&!session.validatingProfile;

export function mountBirthdayBanner({getSession,isCurrent,request,now=Date.now}){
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
   '<div class="birthday-bottom" role="img" aria-label="A equipe SAHMT deseja um dia especial, com muita saúde, alegria e muitas conquistas."></div>'+
   '</div><button type="button" class="birthday-leave" autofocus>Sair</button>';
  const list=dialog.querySelector('.birthday-names');
  for(const [i,name] of names.entries()){
   const line=document.createElement('div');
   line.textContent=name+(i===names.length-1?'!':'');
   list.append(line);
  }
  dialog.querySelectorAll('button').forEach(button=>button.addEventListener('click',dismiss));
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
   lastNotice={day,user,names:result.names};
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
