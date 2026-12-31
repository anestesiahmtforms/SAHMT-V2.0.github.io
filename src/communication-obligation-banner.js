import {level as flLevel} from './fl-read-control.js';
import {invitationPublisher} from './confirmed-invitations.js';
import {decemberSurveyReopening,obligationDeadlinePassed,effectiveObligationDueAt,legacyRegistrationDeadline,obligationStage,OBLIGATION_SCORING_START_AT,registrationConvocationAffiliation,registrationConvocationScope,validateObligation} from '../communication/obligations.js';
import {isPhaseOne,phaseOneBundle,quarterPhase} from '../communication/phase-one.js';
import {activityBreadcrumb} from './communication-activity-selection.js';
import {APP_UPDATE_LOCK_EVENT} from './app-updates.js';
import {isAppUpdateRequired} from './router.js';
import './communication-obligation-banner.css';

const activityOrder=(a,b)=>a.publishAt-b.publishAt||a.id.localeCompare(b.id);
function restoredActivity(item,serverNow){
 if(typeof item?.id!=='string'||!item.id||item.id.length>120||
  !Number.isSafeInteger(item.publishAt)||item.publishAt<0||item.publishAt>serverNow)return null;
 try{
  return {id:item.id,publishAt:item.publishAt,dueAt:effectiveObligationDueAt(item,undefined,serverNow),activity:validateObligation(item.activity),
   ...(item.deadlineAdjusted===true?{deadlineAdjusted:true}:{}),
   ...registrationConvocationScope(registrationConvocationAffiliation(item)),completed:item.completed===true};
 }catch{return null;}
}

/** One controller per authenticated session. Responses, never the device clock, advance age. */
export function mountCommunicationObligationBanner({client,uid,invitationOwner,confirmBeforeDisplay=false,isCurrent=()=>true,activityAvailable=()=>true,onOpenActivity,root=document.body}={}){
 const doc=root.ownerDocument,win=doc.defaultView;
 const publishInvitations=invitationPublisher(invitationOwner);
 let confirmedIds=null, disabled=false;
 let participationConfirmed=!confirmBeforeDisplay;
 let disposed=false,items=[],completed=[],activeId=null,serverNow=null,error='',inFlight=null,position=null,drag=null,blocking=false,interacting=0,completionPending=false;
 let lastAttempt=-Infinity,lastSummary=null,temporary=false;
 let confirmedAt=win.performance.now(),refreshTimer;
 let omittedCursor=0,verificationCursor=0;
 const verifiedCompletedIds=new Set();
 // A paused folder is neither a cancellation nor a completion receipt.
 let paused=[];
 function applyAvailability(){
  const all=[...items,...paused];
  items=all.filter(item=>activityAvailable(item.activity)).sort(activityOrder);
  paused=all.filter(item=>!activityAvailable(item.activity));
  if(!items.length)error='';
 }
 function policyChanged(){lastSummary=null;
  if(!alive())return;
  const resumed=paused.some(item=>activityAvailable(item.activity));
  applyAvailability();
  render();scheduleRefresh();
  if(resumed&&!inFlight)void refresh();
 }
 const cacheKey='sahmt:activity-obligations:v1:'+uid;
 const legacyCacheKey='sahmt:professional-obligation:2026:'+uid;
 const inertBefore=new Map(),modals=[],listeners=[];
 const node=doc.createElement('section');node.className='communication-obligation';node.dataset.obligationBanner='';node.setAttribute('aria-label','Atividades obrigatórias');node.setAttribute('popover','manual');
 node.innerHTML='<div class="communication-obligation__move" role="group" tabindex="0" aria-label="Mover aviso com as setas do teclado">⋮⋮ ATIVIDADE OBRIGATÓRIA</div><div class="communication-obligation__content"><p role="status" aria-live="polite" data-status></p><ul data-activity-list aria-label="Lista de atividades"></ul></div>';
 const find=selector=>node.querySelector(selector),list=find('[data-activity-list]'),handle=find('.communication-obligation__move');
 const listen=(target,type,fn,options)=>{target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));};
 const alive=()=>{if(disposed)return false;if(!uid||!isCurrent()){cleanup();return false;}return true;};
 const registrationNow=()=>serverNow===null?0:serverNow+Math.floor(win.performance.now()-confirmedAt);
 const reopeningFor=activity=>decemberSurveyReopening(activity,registrationNow());
 const legacyDeadline=item=>legacyRegistrationDeadline(item,registrationNow());
 const dueFor=item=>effectiveObligationDueAt(item,undefined,registrationNow());
 const mandatoryRegistration=()=>items.find(item=>legacyDeadline(item)&&registrationNow()>=legacyDeadline(item));
 const stage=()=>items.length&&serverNow!==null?Math.max(...items.map(item=>{
  const reopening=reopeningFor(item.activity);
  if(reopening){
   const now=registrationNow();
   return obligationDeadlinePassed(item,now)?5:now>=reopening.bannerExpandsAt?4:0;
  }
  const registrationLockAt=legacyDeadline(item);
  if(!registrationLockAt)return obligationStage(item.publishAt,registrationNow(),item.dueAt);
  if(registrationNow()>=registrationLockAt)return 5;
  return Math.min(4,obligationStage(item.publishAt,serverNow,registrationLockAt));
 })):0;
 function restoreActivities(){
  try{
   const saved=JSON.parse(win.localStorage.getItem(cacheKey)||win.localStorage.getItem(legacyCacheKey));
   if(!isCurrent()||!Number.isSafeInteger(saved?.serverNow)||saved.serverNow<0||!Array.isArray(saved.items))return;
   const restored=saved.items.map(item=>restoredActivity(item,saved.serverNow)).filter(Boolean).sort(activityOrder);
   items=restored.filter(item=>!item.completed);
   completed=restored.filter(item=>item.completed);
   if(items.length)confirmedClock(saved.serverNow);
   applyAvailability();
  }catch{/* Storage can be unavailable on this device. */}
 }
 function persistActivities(){
  try{
   const confirmedNow=registrationNow();
   const rows=[...items,...paused,...completed].map(item=>restoredActivity(item,confirmedNow)).filter(Boolean);
   if(items.length||paused.length)win.localStorage.setItem(cacheKey,JSON.stringify({items:rows,serverNow:confirmedNow}));
   else win.localStorage.removeItem(cacheKey);
   win.localStorage.removeItem(legacyCacheKey);
  }catch{/* The live inbox remains authoritative. */}
 }
 function scheduleRefresh(){
  win.clearTimeout(refreshTimer);
  const now=registrationNow();
  const deadlines=items.flatMap(item=>[dueFor(item),reopeningFor(item.activity)?.bannerExpandsAt])
   .map(value=>value-now).filter(value=>value>0);
  if(!items.length&&!error)return;
  const remaining=Math.min(...deadlines,60_000);
  refreshTimer=win.setTimeout(()=>{
   if(!alive())return;
   persistActivities();
   render();
   // Keep deadlines current locally. Push, completion and foreground events refresh independently.
   const elapsed=win.performance.now()-lastAttempt;
   const level=client.economy?.()?.level()||0;
   if(doc.visibilityState!=='hidden'&&win.navigator.onLine!==false&&!inFlight&&
      (elapsed>=[15,30,60,120,Infinity][level]*60_000||deadlines.some(delay=>delay<=remaining)))void refresh();
   else scheduleRefresh();
  },remaining);
 }
 function restoreInert(){for(const [el,previous]of inertBefore)el.inert=previous;inertBefore.clear();}
 function applyBlocking(){
  restoreInert();if(!blocking||!node.isConnected)return;
  // Inert only sibling branches, preserving the host modal and the banner itself.
  for(let branch=node;branch&&branch!==doc.body;branch=branch.parentElement){for(const sibling of branch.parentElement?.children||[]){if(sibling!==branch&&!['SCRIPT','STYLE','LINK'].includes(sibling.tagName)){inertBefore.set(sibling,sibling.inert);sibling.inert=true;}}}
  if(!node.contains(doc.activeElement))find('[data-open]:enabled')?.focus({preventScroll:true});
 }
 function bound(){
  if(!node.isConnected||blocking)return;
  const viewport=win.visualViewport,w=viewport?.width||win.innerWidth,h=viewport?.height||win.innerHeight,ox=viewport?.offsetLeft||0,oy=viewport?.offsetTop||0;
  const rect=node.getBoundingClientRect();
  const x=position?.x??w-rect.width-12,y=position?.y??h-rect.height-12;
  position={x:Math.max(ox,Math.min(x,ox+w-rect.width)),y:Math.max(oy,Math.min(y,oy+h-rect.height))};
  node.style.left=position.x+'px';node.style.top=position.y+'px';
 }
 function host(){
  if(!alive()||!node.isConnected)return;
  if(isAppUpdateRequired(doc)){
   blocking=false;
   restoreInert();
   if(typeof node.hidePopover==='function'&&node.matches(':popover-open'))node.hidePopover();
   node.hidden=true;
   return;
  }
  const open=[...doc.querySelectorAll('dialog:modal')].filter(el=>el!==node);
  for(let i=modals.length-1;i>=0;i--)if(!open.includes(modals[i]))modals.splice(i,1);
  for(const modal of open)if(!modals.includes(modal))modals.push(modal);
  const target=modals.at(-1)||root;
  if(node.parentElement!==target){restoreInert();node.remove();target.append(node);}
  const required=mandatoryRegistration();
  const editingRegistration=Boolean(required&&target.closest('dialog:modal[data-panel="professional"]'));
  const updatingAccess=target.matches('dialog.ecosystem-access-update');
  const active=items.some(item=>item.id===activeId);
  const editing=active||interacting>0||editingRegistration;
  blocking=!updatingAccess&&!editing&&Boolean(required||stage()===5);
  node.dataset.blocking=String(blocking);
  node.dataset.active=String(!blocking&&(active||interacting>0));
  handle.tabIndex=blocking?-1:0;
  if(blocking){node.style.left='0px';node.style.top='0px';}
  node.hidden=editing||updatingAccess;
  if(node.hidden){
   if(typeof node.hidePopover==='function'&&node.matches(':popover-open'))node.hidePopover();
   restoreInert();
   return;
  }
  // Popover enters the top layer after its containing modal and remains non-modal itself.
  if(typeof node.showPopover==='function'&&!node.matches(':popover-open'))try{node.showPopover();}catch{/* Older engines retain the positioned fallback. */}
  applyBlocking();bound();
 }
 function render(){
  if(!alive())return;
  if(invitationOwner)publishInvitations(personalDeadlines()||[]);
  if(typeof win.CustomEvent==='function')win.dispatchEvent(new win.CustomEvent('sahmt-deadlines-changed'));
  if(!participationConfirmed||!items.length){blocking=false;restoreInert();node.remove();return;}
  if(!node.isConnected)root.append(node);
  const required=mandatoryRegistration();
  const focusedId=list.contains(doc.activeElement)?doc.activeElement.dataset.open:null;
  const rows=[...items,...completed.filter(item=>activityAvailable(item.activity))].sort(activityOrder);
  list.replaceChildren(...rows.map(item=>{
   const row=doc.createElement('li'),button=doc.createElement('button');
   const activity=item.activity, status=item.completed?'Concluída':'Pendente';
   button.type='button';
   button.dataset.open=item.id;
   button.dataset.state=item.completed?'completed':'pending';
   button.disabled=item.completed||interacting>0;
   button.textContent=activity.title+' · '+status;
   row.append(button);
   const reopening=reopeningFor(activity);
   if(reopening&&registrationNow()<reopening.bannerExpandsAt)row.dataset.reopeningCompact='true';
   if(item.completed)return row;
   const path=doc.createElement('p'),deadline=doc.createElement('p');
   path.dataset.path='';
   path.textContent=item.message?.match(/^Caminho no app: (Home › [^\r\n]+)$/m)?.[1]||activityBreadcrumb(activity);
   deadline.dataset.deadline='';
   const dueAt=dueFor(item);
   deadline.textContent='Prazo: '+new Date(dueAt).toLocaleString('pt-BR',{
    timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'
   })+'.';
   row.append(path,deadline);
   if(dueAt>=OBLIGATION_SCORING_START_AT&&obligationDeadlinePassed(item,registrationNow(),dueAt)){
    const late=doc.createElement('p');
    late.textContent='Prazo encerrado. Consulte o desconto no Desempenho Funcional.';
    row.append(late);
   }
   if(isPhaseOne(activity)){
    const criterion=doc.createElement('p');
    criterion.textContent=quarterPhase(activity.id)?
      'Para cada indicador, responda às quatro questões e registre seu compromisso de melhoria. Consulte os pendentes na lista do trimestre.':
      (activity.id===phaseOneBundle?'Responda às quatro questões da Fase I de cada pesquisa.':'Responda às quatro questões da Fase I.')+' Para concluir, registre também seu compromisso pessoal de melhoria.';
    row.append(criterion);
   }
   if(activity.kind==='TRAINING'){
    const criterion=doc.createElement('p');
    criterion.dataset.criterion='';
    criterion.textContent='Nota mínima: '+activity.minimumScore+' de '+activity.maxScore+'.';
    row.append(criterion);
   }
   if(item.unavailable){
    const unavailable=doc.createElement('p');
    unavailable.textContent='Atividade indisponível. Procure o administrador.';
    row.append(unavailable);
   }
   if(item.id===focusedId&&!button.disabled)queueMicrotask(()=>{if(button.isConnected&&!node.hidden)button.focus({preventScroll:true});});
   return row;
  }));
  const compactReopening=items.map(item=>reopeningFor(item.activity)).find(window=>window&&registrationNow()<window.bannerExpandsAt);
  find('[data-status]').textContent=error||(required?'Selecione uma atividade obrigatória para preencher.':
   stage()===5?'Conclua as atividades obrigatórias vencidas para liberar a navegação.':
   compactReopening?'Atividades valem pontos até 07/12/2026 às 18h.':'');
  node.dataset.stage=String(stage());
  host();
 }
 function confirmedClock(value){if(!Number.isSafeInteger(value)||value<0)throw Error('COMM_INVALID_SERVER_TIME');serverNow=value;confirmedAt=win.performance.now();}
 async function refresh(){
  if(!alive())return;if(inFlight)return inFlight;
  const run=async()=>{
   try{
    lastAttempt=win.performance.now();
    const pending=await client.request('PENDING_ACTIVITIES',{});if(!alive())return;
    confirmedClock(pending.serverNow);temporary=false;
    if(!Array.isArray(pending.items))throw Error('COMM_INVALID_PENDING');
    participationConfirmed=true;
    disabled=pending.participationDisabled===true;
    confirmedIds=new Set(pending.items.map(item=>item?.id));
    if(disabled){
     lastSummary=null;items=[];paused=[];completed=[];activeId=null;error='';
     verifiedCompletedIds.clear();
     persistActivities();
     return;
    }
    if(Number.isSafeInteger(pending.participationSince)){
     const recent=item=>item.publishAt>pending.participationSince;
     items=items.filter(recent);paused=paused.filter(recent);completed=completed.filter(recent);
    }
    const live=new Map(pending.items.filter(item=>item?.activity&&(!pending.participationSince||item.publishAt>pending.participationSince)&&typeof item.id==='string'&&Number.isSafeInteger(item.publishAt)&&item.publishAt>=0&&!verifiedCompletedIds.has(item.id)&&!['COMPLETED','CANCELLED'].includes(item.status)).map(item=>[item.id,item]));
    const dismissed=new Set(Array.isArray(pending.dismissedIds)?pending.dismissedIds:[]);
    const known=new Map([...items,...paused].filter(item=>!dismissed.has(item.id)&&!verifiedCompletedIds.has(item.id)).map(item=>[item.id,item]));
    for(const [id,item] of live)known.set(id,item);
    completed=completed.filter(item=>!live.has(item.id)&&!dismissed.has(item.id));
    items=[...known.values()];paused=[];
    applyAvailability();
    error='';
    // Check omitted rows individually. An empty list is not a completion receipt.
    const omitted=items.filter(item=>!live.has(item.id));
    const start=omitted.length?omittedCursor%omitted.length:0;
    const missing=[...omitted.slice(start),...omitted.slice(0,start)].slice(0,4);
    omittedCursor=start+missing.length;
    const listed=items.filter(item=>live.has(item.id));
    const selected=items.find(item=>item.id===activeId)||mandatoryRegistration()||items.find(item=>legacyDeadline(item))||
     (listed.length?listed[verificationCursor++%listed.length]:null);
    if(selected&&!missing.includes(selected))missing.push(selected);
    for(const item of missing){
     if(!alive()||!activityAvailable(item.activity))continue;
     try{
      const receipt=await client.request('VERIFY_ACTIVITY',{id:item.id},{activityKind:item.activity.kind,...(item.activity.id==='professional'?{activityId:item.activity.id}:{})});
      if(!alive())return;
      if(!activityAvailable(item.activity))continue;
      confirmedClock(receipt.serverNow);
      if(receipt.completed===true||receipt.reason==='ACTIVITY_CANCELLED'){
       verifiedCompletedIds.add(item.id);
       items=items.filter(value=>value.id!==item.id);
       if(receipt.completed===true&&typeof win.CustomEvent==='function')
        win.dispatchEvent(new win.CustomEvent('sahmt-ane-confirmed',{detail:{id:item.id}}));
       if(receipt.completed===true&&item.activity.kind==='TRAINING')completed.push({...item,completed:true});
       if(!items.length)completed=[];
       persistActivities();
      }else item.unavailable=Boolean(receipt.unavailable);
     }catch{if(alive())error='Não foi possível verificar a conclusão agora.';}
    }
    if(!error&&!items.some(item=>item.unavailable))lastSummary={at:Date.now(),count:items.filter(item=>confirmedIds.has(item.id)).length};
   }catch(e){
    temporary=e?.status===429||e?.status>=500||e?.name==='TypeError'||e?.name==='AbortError';
    if(!temporary)lastSummary=null;
    if(alive())error='Não foi possível verificar a conclusão agora.';
   }
  };
  inFlight=run();
  try{await inFlight;}finally{
   inFlight=null;
   if(alive()){
    render();scheduleRefresh();
    if(completionPending){completionPending=false;void refresh();}
   }
  }
 }
 async function openActivity(id){
  if(!alive()||interacting||isAppUpdateRequired(doc))return;
  const item=items.find(value=>value.id===id);
  if(!item||!activityAvailable(item.activity))return;
  const previous=activeId;
  activeId=id;
  error='';interacting++;position=null;render();
  try{await onOpenActivity(item);}
  catch{if(alive()){
   if(activeId===id)activeId=previous;
   error='Não foi possível abrir a atividade. Tente novamente.';
  }}
  finally{interacting--;if(alive())render();}
 }
 listen(list,'click',event=>{
  const button=event.target.closest('[data-open]:enabled');
  if(button)void openActivity(button.dataset.open);
 });
 listen(doc,APP_UPDATE_LOCK_EVENT,host);
 listen(handle,'keydown',event=>{if(blocking||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const step=event.shiftKey?40:10,rect=node.getBoundingClientRect();position={x:rect.x+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),y:rect.y+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)};bound();});
 listen(handle,'pointerdown',event=>{if(blocking||event.button>0)return;event.preventDefault();const rect=node.getBoundingClientRect();drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};try{handle.setPointerCapture(event.pointerId);}catch{/* Synthetic/older pointer implementations. */}});
 listen(handle,'pointermove',event=>{if(drag?.id!==event.pointerId)return;position={x:drag.left+event.clientX-drag.x,y:drag.top+event.clientY-drag.y};bound();});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(handle,type,()=>{drag=null;});
 const gate=event=>{if(blocking&&!isAppUpdateRequired(doc)&&!node.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();}};
 listen(doc,'click',gate,true);listen(doc,'submit',gate,true);
 listen(win,'resize',bound);if(win.visualViewport){listen(win.visualViewport,'resize',bound);listen(win.visualViewport,'scroll',bound);}
 // One foreground transition can fire pageshow, visibilitychange and focus.
 // Push notifications, explicit refresh and completion receipts bypass this gate.
 const resume=()=>{
  if(doc.visibilityState==='hidden'||win.navigator.onLine===false||!alive())return;
  const now=win.performance.now();
  const interval=[30,60,120,300,900][Math.max(client.economy?.()?.level()||0,Math.min(2,flLevel('FF')))]*1000;
  if(!error&&confirmedIds&&now-lastAttempt<interval){
   const serverTime=registrationNow();
   if(!items.some(item=>dueFor(item)>serverNow&&dueFor(item)<=serverTime)){
    render();return;
   }
  }
  void refresh();
 };
 for(const type of ['pageshow','online','focus'])listen(win,type,resume);
 if(win.navigator.serviceWorker)listen(win.navigator.serviceWorker,'message',event=>{
  if(event.data?.source==='SAHMT_FF'&&event.data.type==='NEW_COMMUNICATION'&&event.data.communicationId?.startsWith('activity-'))void refresh();
 });
 for(const type of ['communication:activity-completed','html-training-score-updated'])listen(win,type,()=>{
  lastSummary=null;
  if(!inFlight&&confirmedIds&&!items.length&&!paused.length&&!activeId&&!error)return;
  if(inFlight)completionPending=true;
  else void refresh();
 });
 listen(doc,'visibilitychange',resume);
 const observer=new MutationObserver(records=>{if(!alive())return;for(const record of records){if(record.type==='attributes'&&record.target.matches('dialog')){const index=modals.indexOf(record.target);if(index>=0)modals.splice(index,1);if(record.target.matches(':modal'))modals.push(record.target);}}const relevant=records.some(record=>record.type==='attributes'||[...record.addedNodes,...record.removedNodes].some(el=>el!==node&&!node.contains(el)));if(relevant){if(node.isConnected)host();else if(items.length||error)render();}});
 observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
 function cleanup(){if(disposed)return;disposed=true;publishInvitations(null);win.clearTimeout(refreshTimer);observer.disconnect();for(const remove of listeners)remove();restoreInert();node.remove();items=[];paused=[];completed=[];verifiedCompletedIds.clear();serverNow=null;activeId=null;position=drag=null;blocking=false;}
 function setActivityActive(idOrNull){
  if(!alive()||activeId===idOrNull)return;
  activeId=idOrNull||null;
  if(activeId)position=null;
  render();
 }
 if(uid&&isCurrent()){restoreActivities();render();scheduleRefresh();void refresh();}else cleanup();
 function personalDeadlines(){
  if(disposed||!isCurrent()||!participationConfirmed||serverNow===null||error||disabled||!confirmedIds||inFlight)return null;
  const now=registrationNow();
  if(items.some(item=>!confirmedIds.has(item.id)))return null;
  return items.filter(item=>confirmedIds.has(item.id)&&!item.completed&&activityAvailable(item.activity)).map(item=>{
   const dueAt=dueFor(item);
   return {id:item.id,activityId:item.activity.id,opened:item.id===activeId,title:item.activity.title,dueAt,remaining:dueAt-now,
    late:obligationDeadlinePassed(item,now,dueAt),unavailable:!!item.unavailable,
    open:()=>openActivity(item.id)};
  });
 }
 function lastConfirmed(){
  return alive()&&temporary&&error&&lastSummary&&Date.now()-lastSummary.at<1800000?lastSummary:null;
 }
 return {cleanup,refresh,setActivityActive,policyChanged,personalDeadlines,lastConfirmed};
}
