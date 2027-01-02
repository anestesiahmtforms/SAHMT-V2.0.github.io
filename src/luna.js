import {confirmedInvitations} from './confirmed-invitations.js';
import {pendingOnScreen,mergePending,pendingChange,pendingAttributes,actionable} from './ane-pending.js';
import {situation,exampleSituation,deadlineBand,urgentActivity,urgentWindow} from './ane-situation.js';
import {topics,issues,extraTips,participantTip} from './luna-topics.js';
import {letters} from './luna-stream.js';
import {celebratePerformance} from './luna-performance.js';
import {injectWeek} from './luna-week.js';
import {attachSearch,screenLinks} from './ane-search.js';
import {lunaView} from './luna-view.js';
import {measuredRead} from './ane-reads.js';
import {teamTipOrder,teamTips} from './ane-repertoire.js';

const routes={'year-end-schedule':'schedule','modulo/satisfacao-cliente':'indicators','modulo/indicadores-pessoas':'indicators','management-hub':'management','fi-control':'management',
 'community-cards':'communication',notifications:'communication',qmentum:'indicators',
 'qmentum-team':'indicators'};
const themes=[
 [/etiquetas?/i,'labels'],[/checklist|arsenais|arsenal/i,'checklist'],[/eventos? da escala|relatório de eventos/i,'events'],[/escala diária/i,'schedule'],[/quiz|capacitação/i,'training'],[/ocorrências/i,'gra'],
 [/fase i\b|interação da equipe/i,'phase'],[/análise de ocorrências|preparo das ocorrências|incidentes assistenciais/i,'gra'],
 [/indicador|qmentum|qualidade assistencial/i,'indicators'],
 [/comunicação|homenagens|mensagens/i,'communication'],[/pesquisa|questionário/i,'surveys'],
 [/documento|evidência/i,'documents'],[/treinamento|educação continuada/i,'training'],
 [/pessoas|gerenciar usuário/i,'people'],[/escala/i,'schedule']
];
export function topicFor(route,heading=''){
 if(route==='occurrences'){
  if(/análises? (?:de|das) ocorrências|preparo das ocorrências|fase ii?\b|interação da equipe/i.test(heading))return 'gra';
  return 'occurrences';
 }
 return themes.find(([pattern])=>pattern.test(heading))?.[1]||
  (Object.hasOwn(topics,route)?route:Object.hasOwn(routes,route)?routes[route]:'general');
}
const sessions=new Map();
const launched=new WeakMap();
// The footer is rebuilt on each return to Home. Keep the intro scoped to the open app.
const introKey='sahmt:ane:footer-shown';
let introSeen=false;
function needsFooter(){
 if(!introSeen)try{introSeen=sessionStorage.getItem(introKey)==='1';}catch{}
 return !introSeen;
}
function firstFooter(){
 if(!needsFooter())return false;
 introSeen=true;
 try{
  sessionStorage.setItem(introKey,'1');
 }catch{/* In-memory guard for browsers without session storage. */}
 return true;
}
function guidance(code,el){
 if(code==='range'&&el?.type==='number'){
  const {min,max,step}=el;
  if(el.validity.rangeUnderflow&&min)return 'O mínimo permitido é '+min+'. Confira o valor antes de salvar.';
  if(el.validity.rangeOverflow&&max)return 'O máximo permitido é '+max+'. Confira o valor antes de salvar.';
  if(el.validity.stepMismatch&&step)return 'Confira o valor. Este campo aceita incrementos de '+step+'.';
 }
 if(code==='format'&&el?.type==='email')return 'Confira o endereço de e-mail. Inclua o @ e o domínio.';
 return issues[code];
}
function issueFor(el){
 if(!el?.matches?.('input:not([type=password]):not([type=hidden]):not([type=file]),textarea,select')||el.disabled||el.readOnly)return;
 const v=el.validity;
 if(v?.valueMissing)return 'required';
 if(v?.rangeOverflow||v?.rangeUnderflow||v?.stepMismatch)return 'range';
 if(v?.typeMismatch||v?.patternMismatch||v?.badInput)return 'format';
 if(v?.valid===false||el.getAttribute('aria-invalid')==='true')return 'invalid';
 if(el.type==='date'&&el.value&&/fim|final|enddate|end-date|termino/i.test(el.name+' '+el.id)){
  const dates=[...(el.form||el.closest('dialog')||el.parentElement).querySelectorAll('input[type=date]')];
  const first=dates.find(d=>/inicio|inicial|start/i.test(d.name+' '+d.id));
  if(dates.length===2&&first&&first!==el&&first.value&&el.value<first.value)return 'date';
 }
 if(el.closest('.sahmt-year-alert'))return 'year';
}
export function mountLuna({uid,mode,route,active,available,controls,openInbox,openReminders,reminderDate,readReminders,watchReviews,openReviews,search,activitySession,activityScope,returnHome,request,readSummary,readMaintenance,readActivities,personal,retrySources,reloadHomeOccurrences,refreshOccurrences,previewAllowed,previewActivity,previewOccurrences}){
 const key=uid+'|'+mode;
 if(!sessions.has(key))sessions.set(key,{seen:new Set(),tips:new Map(),positions:new Map()});
 const prefs=sessions.get(key);
 const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML=lunaView;
 host.dataset.luna='';
 const find=s=>shadow.querySelector(s);
 const mascot=find('#mascot'),panel=find('#bubble'),wrap=find('#wrap'),more=find('#more'),summary=find('#summary'),review=find('#review');
 const moreLabel=more.textContent;
 const controller=new AbortController(),{signal}=controller;
 const valid=()=>!signal.aborted&&active();
 if(route==='home'){
  const messages=find('#communications');
  const syncMessages=()=>{
   const notices=document.querySelector('[data-comm-home-notices]');
   messages.hidden=!notices&&!openInbox;
   const count=Number(notices?.dataset.pending||0);
   if(count)mascot.dataset.messages=String(count);
   else if(notices?.dataset.unread==='true')mascot.dataset.messages='•';
   else delete mascot.dataset.messages;
   messages.textContent='Mensagens recebidas'+(count?' ('+count+')':'');
   if(!count&&notices?.dataset.unread==='true')messages.setAttribute('aria-label','Mensagens recebidas — há mensagens não lidas');
   else messages.removeAttribute('aria-label');
  };
  syncMessages();
  document.addEventListener('sahmt-ane-inbox',syncMessages,{signal});
  messages.onclick=()=>{
   if(!valid())return;
   close();
   const notices=document.querySelector('[data-comm-home-notices]');
   if(Number(notices?.dataset.pending))notices.dispatchEvent(new Event('ane-review'));
   else openInbox?.();
  };
 }
 let current,topic,issue,field,query,raf;
 const dialogs=[];
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 let flight;
 const cancelFlight=()=>{flight?.();flight=null;};
 let emotionTimer,stopPerformance,lastBand;
 function syncPerformance(){
  const score=current?.matches('dialog#fk-detail[open]')&&current.querySelector('[data-fk-activity-score]');
  if(!score){lastBand=null;if(stopPerformance)resetExpression();return;}
  const band=score.dataset.tone;
  if(band==='pending'){if(stopPerformance)resetExpression();return;}
  if(!['low','medium','high'].includes(band)||band===lastBand||!available()||!panel.hidden)return;
  lastBand=band;
  resetExpression();
  stopPerformance=celebratePerformance(host,current,band,motion.matches);
  emotionTimer=setTimeout(resetExpression,2700);
 }
 function resetExpression(){
  stopPerformance?.();stopPerformance=null;
  clearTimeout(emotionTimer);
  delete mascot.dataset.answer;
  mascot.removeAttribute('aria-description');
 }
 window.addEventListener('sahmt-answer-feedback',event=>{
  const correct=event.detail?.correct;
  if(typeof correct!=='boolean'||!valid()||!available()||document.hidden)return;
  // The Quiz repaints its dialog on every answer. Reattach the same mascot first.
  sync();
  if(!host.isConnected||!current)return;
  cancelFlight();resetExpression();
  mascot.dataset.answer=correct?'right':'wrong';
  mascot.setAttribute('aria-description',correct?'ANE comemora seu acerto.':'ANE mostra desapontamento. Confira a explicação.');
  emotionTimer=setTimeout(resetExpression,3200);
 },{signal});
 function tone(color){
  const label={green:'Orientação',yellow:'Atenção',red:'Erro',blue:'A pedido'}[color];
  wrap.dataset.tone=color;
  find('header').textContent='ANE · '+label+' · '+topics[topic][0];
  mascot.setAttribute('aria-label','ANE · '+label+' · '+topics[topic][0]);
 }
 // The first Home visit gives the footer priority, even when activities load first.
 let footerTimer,footerExpired=false;
 function afterFooter(){
  clearTimeout(footerTimer);footerTimer=null;
  if(valid()&&homeScreen()&&!document.hidden)schedulePersonal();
 }
 function waitForFooter(){
  if(!homeScreen()||trial)return false;
  if(host.hasAttribute('data-injecting'))return true;
  if(footerExpired||!needsFooter())return false;
  const copy=document.querySelector('.home-welcome__copy');
  if(!copy||copy.dataset.weekSettled||copy.dataset.weekReady)return false;
  // A service outage must never hide the list of activities.
  footerTimer??=setTimeout(()=>{footerExpired=true;afterFooter();},5000);
  return true;
 }
 function weekly(){
  if(route!=='home'||!valid()||current!==document.body||!available()||document.hidden)return;
  const copy=document.querySelector('.home-welcome__copy[data-week-ready]');
  if(!copy||!firstFooter())return;
  clearTimeout(footerTimer);footerTimer=null;
  if(motion.matches||!panel.hidden){afterFooter();return;}
  cancelFlight();tone('green');
  flight=injectWeek(host,copy,afterFooter);
  if(!flight)afterFooter();
 }
 document.addEventListener('sahmt-week-ready',weekly,{signal});
 document.addEventListener('sahmt-week-settled',afterFooter,{signal});
 motion.addEventListener('change',cancelFlight,{signal});
 const admin=controls?.admin()&&route==='home';
 if(admin){
  const audit=document.createElement('button');
  audit.type='button';audit.id='fl-report';audit.textContent='Relatório FL';
  find('#actions').append(audit);
  audit.onclick=async()=>{
   if(!valid()||!controls.admin()||audit.disabled)return;
   audit.disabled=true;
   try{
    const {openFlReport}=await import('./fl-admin-report.js');
    if(!valid()||!controls.admin())return;
    close();
    openFlReport({shadow,uid,signal,current:()=>valid()&&controls.admin(),back:openMenu});
   }catch{if(valid())find('header').textContent='Relatório indisponível';}
   finally{audit.disabled=false;}
  };
  const area=find('#admin');
  area.insertAdjacentHTML('beforeend',controls.toggle('assessor'));
  area.hidden=false;
  area.addEventListener('click',e=>{if(e.target.closest('[data-folder-switch]'))controls.click(e);});
 }
 const resizeBanner=new ResizeObserver(()=>{
  if(valid()&&!panel.hidden&&host.isConnected)position();
 });
 function position(){
  const view=window.visualViewport;
  const width=Math.min(innerWidth,view?.width||innerWidth)-24;
  const height=Math.min(innerHeight,view?.height||innerHeight)-24;
  const top=(view?.offsetTop||0)+12,left=(view?.offsetLeft||0)+12;
  const set=(key,value)=>host.style.setProperty('--'+key,value+'px');
  set('lx',left);set('ly',top);
  if(panel.hidden)return;
  delete panel.dataset.expanded;delete panel.dataset.compact;delete panel.dataset.flank;
  const list=panel.hasAttribute('data-queue')||panel.hasAttribute('data-finished');
  const box=current!==document.body?current?.getBoundingClientRect():null;
  let side=width>=550||height<415&&width>=360;
  let x=side?84:0,y=side?0:82;
  let w=Math.min(width-x,list?490:324);
  if(!list&&box?.height){
   const above=box.top-top-8,below=top+height-box.bottom-8;
   if(box.left-left>=340){x=0;y=82;side=false;}
   else if(Math.max(above,below)>=124){
    const room=Math.max(above,below);
    side=room<270&&width>=325;
    x=side?72:0;w=Math.min(width-x,324);
    if(side&&room<205&&[status,summary,review].every(b=>b.hidden))panel.dataset.compact='';
    y=above>=below?(side?0:82):box.bottom-top+8;
   }
  }
  function layout(){
   if(side)panel.dataset.flank='right';else delete panel.dataset.flank;
   panel.style.width=Math.max(1,w)+'px';
   set('bh',Math.max(1,height-y));set('bx',x);set('by',y);
   set('tail-edge',y);host.style.setProperty('--tail-x','1');host.style.setProperty('--tail-y','-1');
   find('#tail').style.visibility=y>90||side&&y>0?'hidden':'';
  }
  layout();
  if([panel,find('#activity-body'),find('#matches')].some(el=>el.clientHeight&&el.scrollHeight>el.clientHeight+1)){
   panel.dataset.expanded='';delete panel.dataset.compact;
   side=width>=550||height<415&&width>=360;
   x=side?84:0;y=side?0:64;w=Math.min(width-x,860);layout();
  }
 }
 function composeMessage(target){
  if(!valid()||panel.hidden||motion.matches||!host.isConnected||!target.textContent.trim())return;
  cancelFlight();position();flight=letters(host,target);
 }
 const messages=new MutationObserver(()=>{
  if(!panel.hasAttribute('data-menu')&&!panel.hasAttribute('data-search'))composeMessage(find('#activity-body'));
 });
 messages.observe(panel,{subtree:true,childList:true,characterData:true});
 signal.addEventListener('abort',()=>messages.disconnect(),{once:true});
 const details=find('#personal'),status=find('#status'),invite=find('#invite');
 let invitations,autoStatus=false,repeatTimer;
 let discovered=[],lookup,maintenanceJob,checkedMaintenance=false,deadlineTimer,discovering=false;
 let incomplete=!!readActivities;
 const homeScreen=()=>route==='home'&&current===document.body;
 const shownInvitations=new Set();
 // Only accelerate startup. Keep the normal delay after the user interacts with ANE.
 let openingHome=route==='home';
 host.addEventListener('pointerdown',()=>{openingHome=false;},{signal,capture:true});
 host.addEventListener('keydown',()=>{openingHome=false;},{signal,capture:true});
 const clearSearch=search&&attachSearch({find,search,composeMessage,valid:()=>valid()&&available(),close,position,
  activities:()=> [...screenLinks(current),...(mine()?.items||[]).filter(actionable).map(row=>({key:row.id,title:row.title,group:'Atividades pendentes',dynamic:true,
   open:()=>{rememberActivity(row,mine());shownInvitations.clear();row.open();}}))],
  start(){
   close();tone('blue');panel.dataset.queue='';panel.dataset.search='';
   find('header').textContent='Pesquisar';panel.setAttribute('aria-label','Pesquisa no SAHMT');
   panel.hidden=false;mascot.setAttribute('aria-expanded','true');
  }
 });
 // Only keep identifiers in memory for the current authenticated visit.
 const owner=activitySession||prefs;
 const run=()=>{const item=launched.get(owner);return item?.key===key&&item.scope===activityScope?item:null;};
 if(!run())launched.delete(owner);
 function rememberActivity(row,snapshot){
  const others=snapshot.items.some(item=>item.id!==row.id&&actionable(item));
  launched.set(owner,{key,scope:activityScope,id:row.id,activityId:row.activityId,periods:row.periods,
   last:!others,confirmed:false});
 }
 function confirmedActivity(event){
  const item=run(),detail=event.detail;
  if(!item||item.confirmed||!detail||!valid()||!available()||trial)return;
  const gra=event.type==='sahmt-gra-completed';
  const match=gra?detail.id&&item.activityId==='gra-'+detail.id:
   detail.id&&detail.id===item.id||detail.activityId&&detail.activityId===item.activityId||
   detail.period&&item.periods?.length===1&&item.periods[0]===detail.period;
  if(!match)return;
  item.confirmed=true;
  shownInvitations.clear();
  // The module owns the submission. Let it finish recording the receipt before returning.
  queueMicrotask(()=>{
   if(!valid()||run()!==item||!available())return;
   if(!homeScreen()&&returnHome&&!document.hidden&&!document.querySelector('[data-obligation-banner][data-blocking=true]')){
    returnHome();
   }else schedulePersonal();
  });
 }
 for(const name of ['sahmt-gra-completed','sahmt-ane-confirmed'])window.addEventListener(name,confirmedActivity,{signal});
 function finishIfReady(snapshot,rows){
  const item=run();
  if(panel.hasAttribute('data-search')||!item?.confirmed||trial||!homeScreen()||!snapshot||snapshot.partial||!Array.isArray(snapshot.items)||
     snapshot.items.some(r=>r.unavailable||r.opened)||
     document.querySelector('[data-obligation-banner][data-blocking=true]'))return false;
  if(rows.length||!item.last){launched.delete(owner);return false;}
  if(!panel.hidden&&!panel.hasAttribute('data-queue')&&!autoStatus)return false;
  launched.delete(owner);
  close();shownInvitations.clear();
  mascot.removeAttribute('data-urgent');
  tone('green');
  const title='ANE · Atividades concluídas';
  find('header').textContent=title;
  mascot.setAttribute('aria-label',title);
  panel.dataset.finished='';
  panel.setAttribute('aria-label','Atividades concluídas');
  find('p').textContent='Obrigado! Sua contribuição é muito importante para o nosso serviço.';
  panel.hidden=false;mascot.setAttribute('aria-expanded','true');position();
  return true;
 }
 async function discover(full=false){
  lookup?.abort();lookup=null;discovered=[];discovering=false;incomplete=!!readActivities;
  if(probe||!readActivities||!personal?.()||!valid()||!available()||document.hidden||
     !full&&(!['home','checklist'].includes(route)||current!==document.body))return;
  discovering=true;
  const job=lookup=new AbortController();job.full=full;
  const timeout=setTimeout(()=>job.abort(),21000);
  try{
   const rows=await readActivities(job.signal,false,rows=>{
    if(lookup!==job||job.signal.aborted||!valid()||!available()||!full&&!homeScreen())return;
    discovered=rows;schedulePersonal();
   },full);
   if(lookup!==job||!valid()||job.signal.aborted||!available())return;
   discovered=rows;
   incomplete=rows.partial===true;
   scheduleInvitations();
  }catch{/* Other confirmed sources remain available. */}
  finally{
   clearTimeout(timeout);
   if(lookup===job){discovering=false;schedulePersonal();}
  }
 }
 function mine(){
  if(trial&&!canPreview())return null;
  const data=trial?{items:trial.filter(item=>item.valid())}:personal?.();
  // The Home launcher already checked the profile, active month and current phase.
  // Exempt accounts may receive these links without opting into scores or obligations.
  const onlyGra=!data&&homeScreen()&&available();
  if(!data&&!onlyGra)return null;
  const screen=trial?[]:pendingOnScreen(current,onlyGra);
  const graChecked=onlyGra&&!!current.querySelector('[data-route="occurrences"][data-ane-checked="confirmed"]');
  if(onlyGra&&!screen.length&&!(run()?.confirmed&&graChecked))return null;
  const local=discovered.filter(row=>!row.valid||row.valid());
  const missing=[...(discovered.missing||[])];
  if(!onlyGra&&!trial){
   if(data.items?.some(r=>r.unavailable))missing.push('Atividades');
   if(data.graPartial&&!discovered.checkedGra)missing.push('Ocorrências');
  }
  const partial=onlyGra?!graChecked:!!(missing.length||data.partial||!Array.isArray(data.items)||incomplete||discovering||
    (readActivities&&!homeScreen()&&!lookup?.full)||local.length!==discovered.length);
  const campaigns=!onlyGra&&!trial&&data.nativeActivities?confirmedInvitations(activitySession):[];
  const native=onlyGra?screen:trial?data.items:mergePending(data.items,
    [...local,...screen.filter(row=>!discovered.checkedGra||!row.activityId?.startsWith('gra-'))]);
  // Only confirmed campaigns can add a Central-only deadline. Their absence never gates native results.
  const items=campaigns.length?mergePending(campaigns,native||[]):native;
  const now=Date.now();
  return {...data,partial,onlyGra,checkingTasks:discovering,missing:[...new Set(missing)],items:items?.map(row=>Number.isFinite(row.dueAt)&&row.dueAt>0
   ?{...row,remaining:row.dueAt-now,late:row.dueAt<now}:row)??null};
 }
 function priorities(){
  if(trial||!available())return [];
  return mine()?.items?.filter(item=>actionable(item)&&urgentActivity(item))||[];
 }
 function repeatLater(){
  clearTimeout(repeatTimer);
  if(!priorities().length)return;
  repeatTimer=setTimeout(async()=>{
   if(!valid()||!available()||document.hidden||!host.isConnected||!panel.hidden)return;
   const due=priorities();
   if(!due.length)return;
   try{
    if(due.some(row=>row.priority))await refreshOccurrences?.(signal);
   }catch{if(valid())repeatLater();return;}
   if(!valid()||!available()||document.hidden)return;
   shownInvitations.clear();scheduleInvitations();
  },300000);
 }

 const canPreview=()=>route==='home'&&mode==='team'&&valid()&&available()&&previewAllowed?.()===true;
 let trial,probe;
 function stopTrial(){
  if(trial)mascot.removeAttribute('data-urgent');
  probe?.abort();probe=null;trial=null;
 }
 async function testInvitation(occurrences=false){
  if(!canPreview()||!(occurrences?previewOccurrences:readActivities)||probe)return;
  close();
  const job=probe=new AbortController();
  const active=()=>probe===job&&canPreview()&&host.isConnected&&!document.hidden;
  tone('blue');
  find('header').textContent='ANE · Teste privado';
  find('p').textContent='Consultando as atividades disponíveis para você…';
  review.hidden=status.hidden=more.hidden=true;
  panel.hidden=false;panel.scrollTop=0;mascot.setAttribute('aria-expanded','true');position();
  const timer=setTimeout(()=>job.abort(),22000);
  let rows=[],failed=false;
  try{
   rows=await Promise.race([occurrences?previewOccurrences(job.signal):readActivities(job.signal,true),new Promise(resolve=>
    job.signal.addEventListener('abort',()=>resolve([]),{once:true}))]);
  }catch{failed=true;}
  finally{clearTimeout(timer);}
  if(!active()){if(probe===job)close();return;}
  const allowed=(rows||[]).filter(r=>!r.unavailable&&r.open&&r.valid?.());
  trial=occurrences?allowed.filter(row=>urgentActivity(row)):
   [allowed.find(r=>!r.review)||allowed[0]||previewActivity?.()].filter(Boolean);
  if(!trial.length){
   find('p').textContent=occurrences?(failed||job.signal.aborted?'Não consegui consultar as ocorrências. Tente novamente.':
    'Nenhuma análise pendente com prazo vencido ou a vencer nas próximas 72 horas.'):'Nenhuma atividade disponível para este teste agora.';
   stopTrial();position();return;
  }
  // Use the regular alert renderer, scoped to this explicit preview until dismissed.
  panel.hidden=true;mascot.setAttribute('aria-expanded','false');
  shownInvitations.clear();
  scheduleInvitations();
 }
 let preview,examples;
 function setupPreview(){
  if(preview||!canPreview())return;
  preview=document.createElement('button');
  preview.id='preview';preview.type='button';preview.textContent='Prévia dos alertas';
  preview.onclick=()=>displayStatus(false,'pending');
  find('#actions').prepend(preview);
  examples=document.createElement('div');examples.id='examples';examples.hidden=true;
  const note=document.createElement('small');
  note.textContent='Dados de exemplo · Prévia privada';
  examples.append(note);
  for(const [key,label] of [['pending','Prazos'],['done','Em dia'],['back','Voltar']]){
   const button=document.createElement('button');
   button.type='button';button.id=key;button.textContent=label;
   button.onclick=()=>key==='back'?show('tip',null,true):displayStatus(false,key);
   examples.append(button);
  }
  if(readActivities){
   const run=document.createElement('button');
   run.id='test-invitation';run.type='button';run.textContent='Testar convite com atividade real';
   run.onclick=()=>testInvitation();
   examples.querySelector('#back').before(run);
  }
  if(previewOccurrences){
   const run=document.createElement('button');
   run.id='test-occurrences';run.type='button';run.textContent='Testar prazos de ocorrências';
   run.onclick=()=>testInvitation(true);
   examples.querySelector('#back').before(run);
  }
  details.after(examples);
 }
 function displayStatus(automatic=false,example,pending){
  if(example&&(!canPreview()||automatic))return close();
  const snapshot=example?exampleSituation(example):valid()&&available()&&mine();
  if(!snapshot||document.hidden||!host.isConnected)return;
  const personalView=!automatic&&!example&&!pending&&!trial;
  const state=situation({...snapshot,items:pending||snapshot.items});
  const {tone:color,text,rows}=pending&&state.tone!=='red'?{
   tone:'yellow',text:pending.length===1?'Você tem uma atividade pendente.':'Você tem '+pending.length+' atividades pendentes.',
   rows:state.rows
  }:state;
  const stamp=color+'|'+text+'|'+rows.map(r=>r.id+r.label).join('|');
  if(automatic&&!pending){
   if(color!=='red'||waitForFooter()||rows.some(actionable))return;
   if(!panel.hidden||prefs.seen.has(stamp)||
     document.activeElement?.matches('input,textarea,select')||document.querySelector('[data-obligation-banner][data-blocking=true]'))return;
   prefs.seen.add(stamp);
  }
  close(!!trial&&!!pending);tone(color);find('header').textContent=trial?'ANE · Teste privado':example?'ANE · Prévia privada':pending?'ANE · Atividades pendentes':'ANE · Minhas Pendências';
  if(personalView){
   panel.dataset.queue='';
   panel.setAttribute('aria-label','Minhas Pendências');
   find('#activity-body').scrollTop=0;
  }
  if(pending&&!trial){
   if(homeScreen())host.dataset.pendingAlert='true';
   panel.dataset.queue='';
   find('#search').hidden=!search;
   panel.setAttribute('aria-label','Atividades pendentes');
   find('#activity-body').scrollTop=0;
  }
  if(example){
   examples.hidden=false;
   for(const b of examples.querySelectorAll('button:not(#back)'))b.setAttribute('aria-pressed',String(b.id===example));
  }
  const urgent=!example&&rows.some(row=>actionable(row)&&urgentActivity(row));
  const priorityText=urgent?(rows[0].priority?'Prioridade · Análise de ocorrências. ':'Prioridade · ')+
    (rows[0].late?'O prazo venceu.':'O prazo está próximo.')+' Conclua sua participação.'+(color==='red'?' '+text:''):text;
  find('p').textContent=trial?(urgent?priorityText:trial[0].review?'Teste de abertura com uma atividade disponível. Nenhuma pendência foi criada.':
   'Você tem uma atividade pendente.')+' Sem pontuação.':priorityText;
  const allCases=pending&&!trial&&rows.every(row=>row.title.startsWith('Análise de ocorrências · '));
  if(personalView||snapshot.optional){
   find('p').textContent=(allCases?'Análise de ocorrências · ':'')+state.activityText;
  }else if(allCases&&color!=='red'){
   const count=rows.length===1?'1 pendência':rows.length+' pendências';
   find('p').textContent=(urgent?'Prioridade · ':'')+'Análise de ocorrências · '+count;
  }
  details.hidden=!rows.length;
  invite.hidden=example?!rows.length:!rows.some(actionable);
  invite.textContent='Vamos fazer agora?';
  invite.disabled=!!example;
  invite.onclick=example?null:()=>{
   if(!valid()||!available())return close();
   const choices=details.querySelectorAll('button:not(:disabled)');
   if(choices.length===1||urgent&&choices.length)return choices[0].click();
   if(choices.length>1){
    invite.textContent='Escolha uma atividade abaixo';
    choices[0].focus();
   }
  };
  if(example)examples.querySelector('small').textContent=rows.length
   ?'Exemplo · As atividades não serão abertas aqui.'
   :'Dados de exemplo · Prévia privada';
  for(const row of rows){
   if(example){
    const line=document.createElement('p');line.className='example';line.textContent=row.label;
    details.append(line);continue;
   }
   const b=document.createElement('button');b.type='button';
   b.dataset.id=row.id;
   if(personalView)b.dataset.state=JSON.stringify([row.label,row.progress,!!actionable(row)]);
   const link=personalView&&actionable(row)||pending&&(!trial||urgent);
   if(link){
    const band=deadlineBand(row);
    b.dataset.urgency=band;
    b.dataset.progress=band==='late'?'red':row.progress==='yellow'||urgentActivity(row)?'yellow':'red';
    const title=document.createElement('span'),description=document.createElement('small'),open=document.createElement('b');
    title.textContent=allCases?row.title.slice('Análise de ocorrências · '.length).replace(' · OCORRÊNCIAS AGRUPADAS',' · Agrupadas'):row.title;
    const progress=row.progress==='yellow'?'Em andamento':'Não iniciada';
    description.textContent=personalView?progress+' · '+(row.deadline||'Sem prazo informado'):row.deadline?.replace(' (Brasília)','')||progress;
    b.setAttribute('aria-label',row.title+' · Abrir · '+(row.deadline||progress));
    open.textContent='Abrir ›';
    title.append(description);b.append(title,open);
   }else b.textContent=row.label+(row.unavailable?' · Indisponível':' · Abrir');
   b.disabled=!actionable(row);
   b.onclick=()=>{
    if(!valid()||!available())return close();
    const latest=mine();
    const item=latest?.items?.find(i=>i.id===row.id);
    if(!actionable(item)){
     close();shownInvitations.clear();scheduleInvitations();
     return;
    }
    if(trial){try{item.open();}finally{close();}return;}
    rememberActivity(item,latest);
    // The next view must recheck participation, even if it has the same heading.
    shownInvitations.clear();
    close();
    item.open();
   };
   details.append(b);
  }
  review.hidden=true;more.hidden=urgent||!pending||!!trial;
  const retry=!trial&&!example&&(snapshot.partial||snapshot.items?.some(r=>r.unavailable));
  status.hidden=snapshot.onlyGra||(!pending&&!retry)||!!trial;
  if(retry&&!pending)status.textContent='Atualizar pend\u00eancias';
  autoStatus=automatic&&!pending&&homeScreen();
  panel.hidden=false;panel.scrollTop=0;mascot.setAttribute('aria-expanded','true');position();
 }
 status.onclick=()=>{
  autoStatus=false;
  if(!valid()||!available())return;
  const data=personal?.();
  if(!data){
   close();tone('blue');find('header').textContent='ANE · Minhas Pendências';
   find('p').textContent='A consulta não está disponível para o perfil atual.';
   status.hidden=more.hidden=review.hidden=true;
   panel.hidden=false;mascot.setAttribute('aria-expanded','true');position();return;
  }
  const retry=mine()?.partial||data.items?.some(row=>row.unavailable);
  if(readActivities&&(!lookup?.full||!discovering))void discover(true);
  displayStatus();
  if(retry){
   try{void Promise.resolve(retrySources?.()).catch(()=>{});}catch{}
  }
 };
 const reviewAlert=find('#review-alert');
 let reviewJob,reviewData;
 const reviewTitle='ANE · Avaliação da Gestão';
 function stopReviews(){
  reviewJob?.abort();reviewJob=null;reviewData=null;reviewAlert.hidden=true;
  if(find('header').textContent===reviewTitle&&!panel.hidden)close();
 }
 signal.addEventListener('abort',stopReviews,{once:true});
 function startReviews(){
  if(!watchReviews||reviewJob||!homeScreen()||trial)return;
  const job=reviewJob=new AbortController();
  Promise.resolve(watchReviews(job.signal,data=>{
   if(job.signal.aborted||!valid()||!available())return;
   const stamp=JSON.stringify([reminderDate?.(),data?.pending]);
   const pending=prefs.reviewStamp===stamp?[]:data?.pending||[];
   reviewData=pending.length||data?.published.length||data?.operational?{...data,stamp,pending}:null;
   if(!reviewData){
    reviewAlert.hidden=true;
    if(!panel.hidden&&find('header').textContent===reviewTitle)close();
   }
   scheduleInvitations();
  })).catch(()=>{});
 }
 function acknowledgeReviews(){
  if(!reviewData||reviewAlert.hidden)return;
  if(reviewData.pending.length)prefs.reviewStamp=reviewData.stamp;
  reviewData.acknowledge();
  reviewData=null;reviewAlert.hidden=true;
 }
 function presentReviews(){
  if(!reviewData||!valid()||!available()||!homeScreen()||trial||document.hidden||
    document.querySelector('[data-obligation-banner][data-blocking=true]')||
    document.activeElement?.matches('input,textarea,select')||
    !panel.hidden&&![reviewTitle,'ANE · Atividades pendentes','ANE · Meus Lembretes'].includes(find('header').textContent))return;
  const {pending,published,year}=reviewData;
  if(panel.hidden){
   close();tone(pending.length?'yellow':'green');
   find('header').textContent=reviewTitle;
   panel.setAttribute('aria-label','Avaliação da Gestão');
   panel.dataset.queue='';find('p').textContent='';
   status.hidden=more.hidden=review.hidden=true;
   panel.hidden=false;mascot.setAttribute('aria-expanded','true');autoStatus=true;
  }
  reviewAlert.textContent='Avaliação da Gestão · '+year;
  for(const [names,label] of [[published,'Parecer registrado'],[pending,'Aguardando seu parecer']]){
   if(!names.length)continue;
   const line=document.createElement('span');
   line.toggleAttribute('data-pending',names===pending);
   line.textContent=label+' · '+names.join(' • ');
   reviewAlert.append(line);
  }
  if(reviewData.operational){
   const line=document.createElement('span');
   line.textContent='Gestão Operacional · consulte o gráfico da escala de '+reviewData.operational+' no Plano de Ações.';
   reviewAlert.append(line);
  }
  reviewAlert.append('Abrir Grupos de Gestão');
  reviewAlert.hidden=false;position();
 }
 reviewAlert.onclick=()=>{if(valid()&&available()){dismiss();openReviews?.();}};
 const reminderAlert=find('#reminder-alert');
 let upcoming,loadingDay,retryAfter=0;
 function requestUpcoming(){
  if(!homeScreen()||!openReminders||!readReminders||!reminderDate||!available()||document.hidden)return;
  const day=reminderDate();
  if(loadingDay===day||prefs.reminderChecked===day||Date.now()<retryAfter)return;
  upcoming=null;
  loadingDay=day;
  readReminders(day).then(result=>{
   if(!valid()||result.date!==day||day!==reminderDate()||!available())return;

   if(!result.notes.length){prefs.reminderChecked=day;return;}
   upcoming={day,result,pending:result.notes.filter(n=>n.pending).length};
   scheduleInvitations();
  }).catch(()=>{loadingDay=null;retryAfter=Date.now()+60000;});
 }
 function presentUpcoming(){
  if(!upcoming||!homeScreen()||trial||!available()||!valid()||document.hidden||
    document.querySelector('[data-obligation-banner][data-blocking=true]')||
    document.activeElement?.matches('input,textarea,select')||
    (!panel.hidden&&find('header').textContent!=='ANE · Atividades pendentes'))return;
  const {day,pending,result}=upcoming;
  if(day!==reminderDate())return;
  if(panel.hidden){
   close();tone(pending?'red':'blue');
   find('header').textContent='ANE · Meus Lembretes';
   panel.setAttribute('aria-label','Meus Lembretes');
   panel.dataset.queue='';
   find('p').textContent='';
   status.hidden=more.hidden=review.hidden=true;
   panel.hidden=false;mascot.setAttribute('aria-expanded','true');
   autoStatus=true;
  }
  reminderAlert.textContent='Lembretes · Ver detalhes';
  const groups=new Map();
  for(const note of result.notes){
   const label=note.date<day?'Vencidos':note.date===day?'Hoje':note.date.split('-').reverse().join('/');
   const key=label+':'+note.pending;
   if(!groups.has(key))groups.set(key,{label,flag:!!note.pending,count:0,date:note.date<day?'':note.date});
   groups.get(key).count++;
  }
  for(const {label,count,flag} of [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||Number(b.flag)-Number(a.flag))){
   const row=document.createElement('span');
   row.dataset.pending=String(flag);
   row.textContent=label+' · '+count+(flag?' com pendências':' sem pendências');
   reminderAlert.append(row);
  }
  reminderAlert.hidden=false;
  reminderAlert.onclick=()=>{if(valid()&&available()){dismiss();openReminders(signal,result);}};
  prefs.reminderChecked=day;
  position();
 }
 function scheduleInvitations(){
  clearTimeout(invitations);
  if(!personal||!valid()||!available()||document.hidden||!current||!host.isConnected)return;
  invitations=setTimeout(()=>{
   if(!valid()||!available()||document.hidden||!host.isConnected||!current)return;
   if(waitForFooter())return;
   requestUpcoming();startReviews();
   queueMicrotask(presentUpcoming);queueMicrotask(presentReviews);
   const snapshot=mine();
   const items=snapshot?.items?.filter(actionable)||[];
   const alert=situation({...snapshot,items}),rows=alert.rows;
   clearTimeout(deadlineTimer);
   if(!trial){
    // Re-evaluate the next change of urgency locally, without polling the services.
    const delays=rows.filter(row=>!row.late&&Number.isFinite(row.remaining)&&row.remaining>0)
     .map(row=>row.remaining>urgentWindow?row.remaining-urgentWindow:
       row.remaining>48*3600000?row.remaining-48*3600000:row.remaining);
    if(delays.length)deadlineTimer=setTimeout(scheduleInvitations,Math.min(2147483647,Math.min(...delays)+100));
   }
   if(!trial)mascot.toggleAttribute('data-pending',rows.length>0);
   if(finishIfReady(snapshot,rows))return;
   if(rows.length&&panel.hasAttribute('data-finished'))close();
   const urgent=rows.some(row=>urgentActivity(row));
   mascot.toggleAttribute('data-urgent',urgent);
   if(panel.hidden&&urgent)tone('yellow');
   if(panel.hidden&&!urgent&&wrap.dataset.tone==='yellow')tone('green');
   const stamp='pending:'+route+':'+topic+':'+urgent+':'+JSON.stringify(rows.map(r=>[r.id,r.title,r.dueAt,deadlineBand(r),r.progress]));
   if(!panel.hidden&&find('header').textContent==='ANE · Atividades pendentes'){
    if(!rows.length){
     shownInvitations.clear();
     close();
     return;
    }
    if(!shownInvitations.has(stamp)||(alert.tone==='red')!==(wrap.dataset.tone==='red')||
       snapshot.optional&&!find('p').textContent.endsWith(alert.activityText)||
       alert.tone==='red'&&!find('p').textContent.endsWith(alert.text)||rows.length!==details.children.length||rows.some((r,i)=>details.children[i].dataset.id!==r.id)){
     shownInvitations.clear();shownInvitations.add(stamp);
     displayStatus(true,null,rows);
    }
    return;
   }
   if(!rows.length){if(trial)close();shownInvitations.clear();return;}
   if(maintenanceJob||current!==document.body&&current.querySelector('.gra-cycle')||document.activeElement?.matches('input,textarea,select')||
       document.querySelector('[data-obligation-banner][data-blocking=true]')||
       !panel.hidden&&!autoStatus)return;
   if(shownInvitations.has(stamp))return;
   shownInvitations.clear();
   shownInvitations.add(stamp);
   displayStatus(true,null,rows);
  },openingHome&&homeScreen()&&panel.hidden?0:620);
 }
 function schedulePersonal(){
  scheduleInvitations();
  if(!personal||!valid()||!available())return;
  if(!panel.hidden&&find('header').textContent==='ANE · Minhas Pendências'){
   const data=mine();
   const next=data&&situation({...data});
   if(!next)close();
   else if(next.activityText!==find('p').textContent||
     next.rows.length!==details.children.length||next.rows.some((r,i)=>details.children[i]?.dataset.id!==String(r.id)||
      details.children[i]?.dataset.state!==JSON.stringify([r.label,r.progress,!!actionable(r)])))displayStatus();
  }
 }
 window.addEventListener('sahmt-deadlines-changed',schedulePersonal,{signal});
 function close(keepTrial=false){
  delete host.dataset.pendingAlert;
  bankJob?.abort();bankJob=null;bankReady=null;bank=null;
  maintenanceJob?.abort();maintenanceJob=null;
  reviewAlert.hidden=true;
  reminderAlert.hidden=true;
  find('#my-reminders').hidden=true;
  delete panel.dataset.menu;
  delete panel.dataset.maintenance;
  clearSearch?.();delete panel.dataset.search;find('#search').hidden=true;
  delete panel.dataset.queue;delete panel.dataset.finished;
  panel.setAttribute('aria-label','Dica da ANE');
  if(keepTrial!==true)stopTrial();
  summary.hidden=true;summary.disabled=false;summarized=false;offset=0;
  if(examples){examples.hidden=true;preview.hidden=true;}
  clearTimeout(invitations);
  status.disabled=false;status.textContent='Minhas Pendências';details.replaceChildren();details.hidden=true;invite.hidden=true;invite.onclick=null;
  cancelFlight();autoStatus=false;query?.abort();query=null;
  if(topic)tone(mascot.hasAttribute('data-urgent')?'yellow':'green');
  panel.hidden=true;field=null;mascot.setAttribute('aria-expanded','false');more.disabled=false;more.textContent=moreLabel;
  panel.style.removeProperty('width');
 }
 let bankJob,bankReady,bank;
 const emptyBank='Ainda não há dicas nesta área.';
 async function loadBank(alerts){
  const job=bankJob=new AbortController(),area=topic;
  const live=()=>bankJob===job&&valid()&&available()&&area===topic&&!panel.hidden;
  const timer=setTimeout(()=>job.abort(),10000);
  try{
   let data;
   try{data=await request({topic:area,issue:'bank'},job.signal);}
   catch(error){
    // Only an older FI rejecting the new issue may use the bundled list.
    // Never reintroduce deleted tips on network errors or an empty bank.
    if(error.code!=='FI_INPUT_INVALID')throw error;
    data={items:[...(teamTips[area]||[]),topics[area][1],...extraTips[area]]};
   }
   if(!live()||job.signal.aborted)return;
   if(!Array.isArray(data?.items))throw Error();
   const items=data.items.filter(tip=>typeof tip==='string'&&tip.trim()&&
    !(area==='schedule'&&route!=='schedule'&&teamTips.schedule.includes(tip)));
   const start=(prefs.positions.get(area)||0) % (items.length||1);
   bank=items.slice(start).concat(items.slice(0,start));
   if(issue==='tip'&&!alerts&&!summarized){
    prefs.positions.set(area,start+1);
    offset=bank.length>1?1:0;
    find('p').textContent=bank[0]||emptyBank;
    position();
   }
   for(const [key,value] of prefs.tips){
    if(key.startsWith(area+':')&&!items.includes(value.tip))prefs.tips.delete(key);
   }
  }catch{
   if(live()&&issue==='tip'&&!alerts&&!summarized){
    find('p').textContent='Não foi possível consultar as dicas desta área.';
    position();
   }
  }finally{clearTimeout(timer);}
 }
 function show(code='tip',target=null,manual=false,alerts=null){
  if(!valid()||document.hidden||!host.isConnected||(!manual&&(!available())))return;
  if(code==='tip'&&!manual&&!alerts)return;
  close();issue=code;field=target;
  const enabled=available();
  reminders=!request&&enabled&&code==='tip'&&(topic!=='schedule'||route==='schedule')?teamTipOrder(topic,prefs.positions):[];
  tone(manual?'blue':code==='tip'?'green':['required','year'].includes(code)?'yellow':'red');
  find('p').textContent=!enabled?'O assessor está desativado para a equipe.':code==='tip'?(request?'Consultando dicas…':reminders[0]||topics[topic][1]):guidance(code,target);
  if(alerts){
   // Dicas starts with the local rotation instead of repeating the maintenance summary.
   summarized=true;summary.hidden=!readSummary;
   reminders.unshift('');
   const title=alerts.length?'ANE · Manutenções vencidas':'ANE · Verifique a manutenção';
   tone(alerts.length?'red':'yellow');
   find('header').textContent=title;
   mascot.setAttribute('aria-label',title);
   panel.dataset.maintenance='';
   const message=find('p');
   message.replaceChildren();
   if(!alerts.length)message.textContent='Não consegui conferir os vencimentos. Confira o cadastro dos arsenais no Relatório diário.';
   for(const block of alerts){
    const [name,...items]=block.split('\n');
    const heading=document.createElement('strong');heading.textContent=name;
    message.append(heading,items.join('\n'));
   }
   if(alerts.length){
    const note=document.createElement('small');
    note.textContent='Confira as datas no equipamento e comunique qualquer divergência.';
    message.append(note);
   }
  }
  find('#search').hidden=!manual||!enabled||!search;
  if(manual&&canPreview()){setupPreview();preview.hidden=false;}
  status.hidden=!enabled||!personal?.();review.hidden=!target;more.hidden=!enabled||!!priorities().length;

  panel.hidden=false;mascot.setAttribute('aria-expanded','true');position();
  if(enabled&&manual&&request&&code==='tip'&&!alerts)bankReady=loadBank(false);
  panel.scrollTop=0;
  if(!manual)scheduleInvitations();
 }
 let summarized=false,offset=0,reminders=[];
 const hasSummary=()=>readSummary&&issue==='tip'&&['checklist','labels','events','schedule'].includes(topic)&&
   (route===topic||route==='schedule'&&topic==='events');
 async function ask(refresh=false){
  autoStatus=false;
  if(!valid()||!available()||query)return;
  delete panel.dataset.maintenance;
  cancelFlight();tone('blue');
  const token=topic+':'+issue;
  const report=hasSummary()&&(!summarized||refresh);
  const job=query=new AbortController();
  const current=()=>query===job&&valid()&&available()&&!document.hidden;
  more.disabled=summary.disabled=true;
  more.textContent='Consultando…';
  const timeout=setTimeout(()=>job.abort(),report?14000:35000);
  if(prefs.tips.get(token)?.expiresAt<=Date.now())prefs.tips.delete(token);
  const untilClosed=promise=>Promise.race([promise,new Promise((_,reject)=>{
   job.signal.addEventListener('abort',()=>reject(job.signal.reason),{once:true});
  })]);
  const guidance=extraTips[topic]||extraTips.general;
  const display=text=>{
   if(!current())return;
   find('p').textContent=text;
   panel.scrollTop=0;position();
  };
  const [,first,...others]=reminders;
  const advance=()=>{
   const rotation=bank||[];
   const candidates=request?rotation:first
    ?[first,prefs.tips.get(token)?.tip||guidance[0],...others,...guidance,topics[topic][1],reminders[0]]
    :[prefs.tips.get(token)?.tip,...guidance].filter(Boolean);
   const previous=find('p').textContent;
   for(let i=0;i<candidates.length;i++){
    const next=candidates[offset++%candidates.length];
    if(next!==previous)return next;
   }
   return request?(rotation[0]||(bank?emptyBank:'Não foi possível consultar as dicas desta área.')):topics[topic][1];
  };
  try{
   if(report){
    summarized=true;
    const result=await untilClosed(measuredRead('summary',()=>readSummary(topic,job.signal)));
    if(!current())return;
    if(job.signal.aborted)throw Error();
    if(result){summary.hidden=false;display(result);return;}
   }
   if(request){
    bankReady??=loadBank(true);
    await untilClosed(bankReady);
    if(!bank)bankReady=null;
    if(!current()||job.signal.aborted)return;
   }
   // Offer a saved reminder before asking for an optional generated suggestion.
   if(bank?.length&&!prefs.tips.has(token)&&offset===(bank.length>1?2:0)){
    const response=await untilClosed(request({topic,issue},job.signal));
    if(!current()||job.signal.aborted||typeof response?.tip!=='string'||!response.tip.trim())throw Error();
    const clean=participantTip(response.tip,topic);
    if(clean!==response.tip)throw Error();
    if(bank&&!bank.includes(clean))bank.splice(offset,0,clean);
    prefs.tips.set(token,{tip:clean,expiresAt:Math.min(Date.now()+604800000,response.expiresAt||Date.now()+604800000)});
   }
   display(advance());
  }catch{
   if(current()){
    if(report)summary.hidden=false;
    display((report?'Não foi possível confirmar o resumo. Tente atualizar em instantes.\n':'')+advance());
   }
  }finally{
   clearTimeout(timeout);
   if(query===job){
    job.abort();query=null;more.disabled=summary.disabled=false;more.textContent=moreLabel;position();
   }
  }
 }
 // One confirmed catalog per Checklist entry. Never interrupt an open form or a manual tip.
 async function checkMaintenance(){
  checkedMaintenance=true;
  const job=maintenanceJob=new AbortController();
  const timeout=setTimeout(()=>job.abort(),14000);
  let alerts;
  try{
   alerts=await measuredRead('maintenance',()=>readMaintenance(job.signal));
  }catch{alerts=null;}
  finally{clearTimeout(timeout);}
  if(maintenanceJob!==job)return;
  maintenanceJob=null;
  if(!valid()||!available()||!host.isConnected||current!==document.body)return;
  if(document.hidden){checkedMaintenance=false;return;}
  if(!panel.hidden||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select'))return;
  if(alerts===null||alerts?.length){
   show('tip',null,false,alerts||[]);
  }else{
   scheduleInvitations();
  }
 }
 function sync(){
  if(!valid())return destroy();
  if(document.hidden)return;
  const opened=[...document.querySelectorAll('dialog[open]')];
  for(let i=dialogs.length-1;i>=0;i--)if(!opened.includes(dialogs[i]))dialogs.splice(i,1);
  for(const d of opened)if(!dialogs.includes(d))dialogs.push(d);
  const parent=dialogs.at(-1)||document.body;
  const blocked=parent.matches('.required-app-update,[data-obligation],.startup-logo')||(!available()&&!admin&&!(openInbox&&parent===document.body));
  const analysis=route==='occurrences'&&(parent.matches('.occurrence-followup')||
   !!document.querySelector('[data-occurrence-view="analysis"]:not([hidden])'));
  const heading=parent===document.body?'':parent.querySelector('h1,h2,h3,[role=heading],header')?.textContent||'';
  const next=analysis?'gra':topicFor(route,heading);
  if(!blocked&&parent===current&&next===topic&&host.parentElement===parent){
   syncPerformance();
   if(field&&!field.isConnected){close();scheduleInvitations();}
   return;
  }
  resizeBanner.disconnect();
  lastBand=null;
  resetExpression();mascot.removeAttribute('data-urgent');mascot.removeAttribute('data-pending');
  shownInvitations.clear();
  lookup?.abort();discovered=[];close();host.remove();current=null;
  if(blocked)return;
  current=parent;topic=next;
  if(parent!==document.body)resizeBanner.observe(parent);
  if(host.showPopover)host.setAttribute('popover','manual');
  parent.append(host);
  if(host.showPopover)host.showPopover();
  position();
  tone('green');syncPerformance();weekly();schedulePersonal();void discover();
  if(route==='checklist'&&readMaintenance&&available()&&parent===document.body){
   if(!document.hidden&&!checkedMaintenance)void checkMaintenance();
  }
 }
 function check(e){
  if(!valid()||!available()||!host.isConnected||e.target===host||
     e.type==='focusout'&&e.relatedTarget===host)return;
  const el=e.target;
  // The bank validates on submit. Cancelling or leaving the empty editor is allowed.
  if(el.matches?.('.ane-bank textarea')&&e.type!=='invalid')return;
  if(current!==document.body&&!current?.contains(el))return;
  const code=issueFor(el);
  if(code&&e.type!=='input'){
   if(e.type==='invalid'&&field&&field!==el&&!panel.hidden&&issueFor(field))return;
   show(code,el);
   if(e.type==='invalid')tone('red');
  }else if(!panel.hidden&&field===el&&!code){
   close();scheduleInvitations();
  }
 }
 function destroy(){
  resetExpression();
  clearTimeout(repeatTimer);
  clearTimeout(deadlineTimer);clearTimeout(footerTimer);
  lookup?.abort();close();controller.abort();observer.disconnect();resizeBanner.disconnect();cancelAnimationFrame(raf);host.remove();
 }
 const observer=new MutationObserver(changes=>{
  const unblocked=homeScreen()&&changes.some(change=>
   change.attributeName==='data-blocking'&&change.target.matches('[data-obligation-banner]')||
   [...change.removedNodes].some(node=>node.matches?.('[data-obligation-banner]')));
  if(unblocked||changes.some(pendingChange))scheduleInvitations();
  for(const m of changes)if(m.attributeName==='aria-invalid'&&m.target.getAttribute('aria-invalid')==='true'){
   check({type:'invalid',target:m.target});
  }
  if(raf||!changes.some(m=>m.type==='attributes'||m.target.closest?.('dialog[open]')||
    [...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&n!==host&&(n.matches('dialog')||n.querySelector('dialog[open]')))))return;
  raf=requestAnimationFrame(()=>{raf=0;sync();});
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','aria-invalid','data-blocking',...pendingAttributes]});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){stopReviews();return;}
  const resume=homeScreen();
  sync();
  if(!signal.aborted){
   if(resume&&homeScreen()){
    openingHome=true;
    if(reminderDate&&loadingDay&&loadingDay!==reminderDate()){
     prefs.reminderChecked=null;loadingDay=null;upcoming=null;reminderAlert.hidden=true;
     if(find('header').textContent==='ANE · Meus Lembretes')close();
    }
    shownInvitations.clear();
    weekly();
    if(!trial){
     reloadHomeOccurrences?.();
     void discover();
    }
   }
   if(route==='checklist'&&readMaintenance&&!checkedMaintenance&&available()&&current===document.body)void checkMaintenance();
   schedulePersonal();
  }
 },{signal});
 document.addEventListener('focusout',scheduleInvitations,{signal});
 document.addEventListener('indicator-updated',()=>{void discover(!panel.hidden);schedulePersonal();},{signal});
 for(const event of ['communication:activity-completed','html-training-score-updated','sahmt:professional-registration-saved','sahmt-activities-changed','online'])window.addEventListener(event,()=>{
  if((event==='online'||event==='sahmt-activities-changed')&&homeScreen()&&!document.hidden&&!trial)reloadHomeOccurrences?.();
  void discover(!panel.hidden&&find('header').textContent==='ANE · Minhas Pendências');schedulePersonal();
 },{signal});
 window.addEventListener('resize',()=>{cancelFlight();position();},{signal});
 window.visualViewport?.addEventListener('scroll',position,{signal});
 window.visualViewport?.addEventListener('resize',position,{signal});
 for(const name of ['invalid','change','focusout','input'])document.addEventListener(name,check,{capture:true,signal});
 // A click on the page, typing or pressing Escape is not a dismissal.
 panel.addEventListener('pointerdown',()=>{autoStatus=false;},{signal});
 panel.onfocusin=()=>{autoStatus=false;};
 function dismiss(){
  acknowledgeReviews();
  if(!reminderAlert.hidden)upcoming=null;
  const wasMaintenance=panel.hasAttribute('data-maintenance');
  const pending=find('header').textContent==='ANE · Atividades pendentes';
  close();
  if(pending)repeatLater();
  if(wasMaintenance||homeScreen()||priorities().length)scheduleInvitations();
 }
 function openMenu(){
  if(!reminderAlert.hidden)upcoming=null;
  if(!valid()||document.hidden||!host.isConnected)return;
  close();
  const enabled=available();
  panel.dataset.menu='';
  const reminders=find('#my-reminders');
  reminders.hidden=!enabled||!openReminders||!!document.querySelector('#ane-reminders[open]');
  reminders.onclick=()=>{if(valid()&&available()){close();openReminders?.(signal);}};
  status.textContent='Minhas pendências';
  panel.setAttribute('aria-label','Menu da ANE');
  tone('blue');find('header').textContent='ANE';
  find('p').replaceChildren();
  find('#search').hidden=!search||!enabled;
  status.hidden=!enabled||!personal?.();
  review.hidden=true;
  more.hidden=!enabled;
  if(!enabled&&(!openInbox||admin)){
   delete panel.dataset.menu;
   find('p').textContent='O assessor está desativado para a equipe.';
  }
  panel.hidden=false;panel.scrollTop=0;mascot.setAttribute('aria-expanded','true');position();
 }
 mascot.onclick=()=>{if(panel.hidden)openMenu();else dismiss();};
 find('#close').onclick=()=>{dismiss();mascot.focus();};
 review.onclick=()=>{if(field?.isConnected)field.focus();};
 more.onclick=()=>{
  if(panel.hasAttribute('data-menu')||find('header').textContent==='ANE · Atividades pendentes')return show('tip',null,true);
  void ask();
 };
 summary.onclick=()=>ask(true);
 sync();return destroy;
}
