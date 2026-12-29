import {pendingOnScreen,mergePending,pendingChange,pendingAttributes,actionable} from './ane-pending.js';
import {situation,exampleSituation,deadlineBand,urgentActivity,urgentWindow} from './ane-situation.js';
import {topics,issues,extraTips,participantTip} from './luna-topics.js';
import {injectBubble,celebrateActivities} from './luna-stream.js';
import {injectWeek} from './luna-week.js';
import {attachSearch,screenLinks} from './ane-search.js';
import {lunaView} from './luna-view.js';
import {measuredRead} from './ane-reads.js';
import {teamTipOrder,teamTips} from './ane-repertoire.js';

const routes={'year-end-schedule':'schedule','modulo/satisfacao-cliente':'indicators','modulo/indicadores-pessoas':'indicators','management-hub':'management','fi-control':'management','functional-evaluation':'performance',
 'community-cards':'communication',notifications:'communication',functional:'performance',qmentum:'indicators',
 'qmentum-team':'indicators','fg-performance':'performance','fc-performance':'performance'};
const themes=[
 [/etiquetas?/i,'labels'],[/checklist|arsenais|arsenal/i,'checklist'],[/eventos? da escala|relatório de eventos/i,'events'],[/escala diária/i,'schedule'],[/quiz|capacitação/i,'training'],[/ocorrências/i,'gra'],
 [/fase i\b|interação da equipe/i,'phase'],[/análise de ocorrências|preparo das ocorrências|incidentes assistenciais/i,'gra'],
 [/indicador|qmentum|qualidade assistencial/i,'indicators'],[/desempenho|classificação|pontuação/i,'performance'],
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
export function mountLuna({uid,mode,route,active,available,controls,search,activitySession,activityScope,returnHome,request,readSummary,readMaintenance,readActivities,personal,retrySources,reloadHomeOccurrences,refreshOccurrences,readScore,previewAllowed,previewActivity,previewOccurrences}){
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
 let current,topic,issue,field,query,drag,skipClick,raf;
 const dialogs=[];
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 let flight;
 const cancelFlight=()=>{flight?.();flight=null;};
 let emotionTimer;
 function resetExpression(){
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
  if(motion.matches||!panel.hidden||drag){afterFooter();return;}
  cancelFlight();tone('green');
  flight=injectWeek(host,copy,afterFooter);
  if(!flight)afterFooter();
 }
 document.addEventListener('sahmt-week-ready',weekly,{signal});
 document.addEventListener('sahmt-week-settled',afterFooter,{signal});
 motion.addEventListener('change',cancelFlight,{signal});
 const admin=controls?.admin()&&route==='home';
 if(admin){
  const area=find('#admin');
  area.insertAdjacentHTML('beforeend',controls.toggle('assessor'));
  area.hidden=false;
  area.addEventListener('click',e=>{if(e.target.closest('[data-folder-switch]'))controls.click(e);});
 }
 const clamp=(v,max)=>Math.max(8,Math.min(v,max));
 const resizeBanner=new ResizeObserver(()=>{
  if(valid()&&!panel.hidden&&!drag&&host.isConnected)position();
 });
 function position(){
  delete panel.dataset.expanded;
  place(false);
  if(panel.hidden)return;
  const viewport=window.visualViewport;
  const top=viewport?.offsetTop||0,left=viewport?.offsetLeft||0;
  const bounds=panel.getBoundingClientRect();
  const outside=bounds.top<top||bounds.left<left||bounds.right>left+(viewport?.width||innerWidth)||bounds.bottom>top+(viewport?.height||innerHeight);
  const clipped=[panel,find('#activity-body'),find('#matches')].some(el=>el.clientHeight&&el.scrollHeight>el.clientHeight+1);
  if(outside||clipped)place(true);
 }
 function place(expand){
  let x=clamp(prefs.x??12,innerWidth-62);
  let y=clamp(prefs.y??12,innerHeight-65);
  if(!panel.hidden&&(expand||panel.hasAttribute('data-queue')||panel.hasAttribute('data-finished'))){
   if(expand)panel.dataset.expanded='';
   // Anchor the full list to the top corner, including when the last tip was below a dialog.
   delete panel.dataset.compact;delete panel.dataset.flank;
   const viewport=window.visualViewport;
   const width=Math.min(innerWidth,viewport?.width||innerWidth);
   const height=Math.min(innerHeight,viewport?.height||innerHeight);
   const left=(viewport?.offsetLeft||0)+12,top=(viewport?.offsetTop||0)+12;
   const landscape=(height<460&&width>=410)||(expand&&width>=690);
   const aboveList=landscape?0:expand?64:82;
   const inset=landscape?84:0;
   const maxWidth=expand?860:panel.hasAttribute('data-finished')?390:landscape?740:490;
   const w=Math.min(maxWidth,width-24-inset);
   const availableHeight=Math.max(1,height-24-aboveList);
   panel.style.width=w+'px';
   if(landscape)panel.dataset.flank='right';
   host.style.setProperty('--bh',availableHeight+'px');
   host.style.setProperty('--lx',left+'px');host.style.setProperty('--ly',top+'px');
   host.style.setProperty('--bx',inset+'px');host.style.setProperty('--by',aboveList+'px');
   host.style.setProperty('--tail-edge','82px');host.style.setProperty('--tail-x','1');host.style.setProperty('--tail-y','-1');
   return;
  }
  const target=field?.isConnected&&!panel.hidden?field:null;
  const r=target?.getBoundingClientRect();
  let above=r?r.top>innerHeight-r.bottom:y>innerHeight/2;
  if(r)y=above?clamp(r.top-68,innerHeight-65):clamp(r.bottom+10,innerHeight-65);
  const gap=34;
  let left;
  if(!panel.hidden){
   const banner=current!==document.body?current:
    target?.closest('[data-banner],.banner,[class$="-banner"],.module-view,form')||
    document.querySelector('.module-view:not([hidden]),.main-content');
   const box=banner?.getBoundingClientRect();
   delete panel.dataset.flank;
   delete panel.dataset.compact;
   panel.style.removeProperty('width');
   const width=panel.offsetWidth;
   left=clamp(x+27-width/2,innerWidth-width-8);
   if(box?.width&&box.height&&!drag&&box.right>0&&box.left<innerWidth&&box.bottom>0&&box.top<innerHeight){
    const before=box.left-20,after=innerWidth-box.right-20;
    const side=x<innerWidth/2?before:after;
    const fits=Math.min(width,256);
    if(Math.max(before,after)>=fits){
     const useLeft=side>=fits?x<innerWidth/2:before>after;
     const w=Math.min(width,useLeft?before:after);
     panel.style.width=w+'px';
     left=useLeft?Math.min(left,box.left-12-w):Math.max(left,box.right+12);
     x=Math.max(left,Math.min(x,left+w-54));
    }else{
     const top=box.top-20,bottom=innerHeight-box.bottom-20;
     let room=Math.floor(Math.max(top,bottom));
     let strip;
     if(room<124&&current!==document.body&&innerWidth>=320){
      // On a tall dialog, look for an unused strip clear of controls and headings.
      const controls=banner.querySelectorAll('header,footer,h1,h2,h3,h4,button,input,select,textarea,a,[role=button]');
      if(controls.length<=120){
       const bounds=Array.from(controls,el=>el.getBoundingClientRect())
        .filter(b=>b.width&&b.height&&b.bottom>0&&b.top<innerHeight).sort((a,b)=>a.top-b.top);
       let start=8;
       for(const b of [...bounds,{top:innerHeight,bottom:innerHeight}]){
        const height=Math.floor(b.top-8-start);
        if(height>=124&&height>room){room=height;strip=start;}
        start=Math.max(start,b.bottom+8);
       }
      }
     }
     if(room>=124){
      above=top>=bottom;
      // In a short margin the syringe and bubble share a row outside the dialog.
      if(strip!=null||room<panel.scrollHeight+4+gap+54&&innerWidth>=320){
       const right=x>=innerWidth/2;
       const w=Math.min(width,innerWidth-16-54-gap);
       panel.dataset.flank=right?'left':'right';
       if(room<200&&w>=240&&[status,summary,review].every(b=>b.hidden))panel.dataset.compact='';
       panel.style.width=w+'px';
       host.style.setProperty('--bh',(strip==null?room:Math.min(room,230))+'px');
       const h=panel.offsetHeight;
       const start=Math.round((innerWidth-w-54-gap)/2);
       x=right?start+w+gap:start;
       const panelTop=strip==null?(above?box.top-12-h:box.bottom+12):strip+(room-h)/2;
       y=panelTop+(h-54)/2;
       host.style.setProperty('--lx',x+'px');host.style.setProperty('--ly',y+'px');
       host.style.setProperty('--bx',(right?-w-gap:54+gap)+'px');
       host.style.setProperty('--by',((54-h)/2)+'px');
       return;
      }
      y=above?box.top-12-54:box.bottom+12;
     }
    }
   }
  }
  host.style.setProperty('--lx',x+'px');host.style.setProperty('--ly',y+'px');
  if(panel.hidden)return;
  const edge=above?-gap:54+gap;
  host.style.setProperty('--bh',Math.max(24,(above?y:innerHeight-y-54)-gap-8)+'px');
  host.style.setProperty('--bx',left-x+'px');
  host.style.setProperty('--by',(above?edge-panel.offsetHeight:edge)+'px');
  // The tail stays anchored to the mascot when the message scrolls or flips.
  host.style.setProperty('--tail-edge',(above?edge-2:edge)+'px');
  host.style.setProperty('--tail-x',x+27>left+panel.offsetWidth/2?'-1':'1');
  host.style.setProperty('--tail-y',above?'1':'-1');
 }
 const details=find('#personal'),status=find('#status'),invite=find('#invite');
 let reminder,checking,homeRead=false,invitations,autoStatus=false,repeatTimer;
 let discovered=[],lookup,maintenanceJob,checkedMaintenance=false,deadlineTimer,discovering=false;
 let incomplete=!!readActivities,scoreJob;
 const homeScreen=()=>route==='home'&&current===document.body;
 const shownInvitations=new Set();
 const clearSearch=search&&attachSearch({find,search,valid:()=>valid()&&available(),close,position,
  activities:()=> [...screenLinks(current),...(mine()?.items||[]).filter(actionable).map(row=>({key:row.id,title:row.title,group:'Atividades pendentes',dynamic:true,
   open:()=>{rememberActivity(row,mine());shownInvitations.clear();row.open();}}))],
  start(){
   close();tone('blue');panel.dataset.queue='';panel.dataset.search='';
   find('header').textContent='Pesquisar no SAHMT';panel.setAttribute('aria-label','Pesquisa no SAHMT');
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
     snapshot.items.some(r=>r.unavailable||r.opened)||drag||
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
  if(!motion.matches)flight=celebrateActivities(host);
  return true;
 }
 async function discover(){
  lookup?.abort();lookup=null;discovered=[];discovering=false;incomplete=!!readActivities;
  if(probe||!readActivities||!personal?.()||!valid()||!available()||document.hidden||
     !['home','checklist'].includes(route)||current!==document.body)return;
  discovering=true;
  const job=lookup=new AbortController();
  const timeout=setTimeout(()=>job.abort(),21000);
  try{
   const rows=await readActivities(job.signal,false,rows=>{
    if(lookup!==job||job.signal.aborted||!valid()||!available()||!homeScreen())return;
    discovered=rows;scheduleInvitations();
   });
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
  const partial=onlyGra?!graChecked:!!(data.partial||!Array.isArray(data.items)||incomplete||discovering||
    (readActivities&&!homeScreen())||local.length!==discovered.length);
  const items=onlyGra?screen:trial?data.items:mergePending(data.items,[...local,...screen]);
  const now=Date.now();
  return {...data,partial,onlyGra,items:items?.map(row=>Number.isFinite(row.dueAt)&&row.dueAt>0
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
  preview.onclick=()=>displayStatus(false,'score');
  find('#actions').prepend(preview);
  examples=document.createElement('div');examples.id='examples';examples.hidden=true;
  const note=document.createElement('small');
  note.textContent='Dados de exemplo · Sem efeito na pontuação';
  examples.append(note);
  for(const [key,label] of [['score','Desempenho'],['pending','Prazos'],['done','Em dia'],['back','Voltar']]){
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
  const state=situation(pending?{...snapshot,items:pending}:snapshot);
  const {tone:color,text,rows}=pending&&state.tone!=='red'?{
   tone:'yellow',text:pending.length===1?'Você tem uma atividade pendente.':'Você tem '+pending.length+' atividades pendentes.',
   rows:state.rows
  }:state;
  const stamp=color+'|'+text+'|'+rows.map(r=>r.id+r.label).join('|');
  if(automatic&&!pending){
   if(color!=='red'||waitForFooter()||rows.some(actionable))return;
   if(!panel.hidden||drag||prefs.seen.has(stamp)||
     document.activeElement?.matches('input,textarea,select')||document.querySelector('[data-obligation-banner][data-blocking=true]'))return;
   prefs.seen.add(stamp);
  }
  close(!!trial&&!!pending);tone(color);find('header').textContent=trial?'ANE · Teste privado':example?'ANE · Prévia privada':pending?'ANE · Atividades pendentes':'ANE · Minha situação';
  if(pending&&!trial){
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
  if(allCases&&color!=='red'){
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
   :'Dados de exemplo · Sem efeito na pontuação';
  for(const row of rows){
   if(example){
    const line=document.createElement('p');line.className='example';line.textContent=row.label;
    details.append(line);continue;
   }
   const b=document.createElement('button');b.type='button';
   b.dataset.id=row.id;
   const link=pending&&(!trial||urgent);
   if(link){
    const band=deadlineBand(row);
    b.dataset.urgency=band;
    b.dataset.progress=band==='late'?'red':row.progress==='yellow'||urgentActivity(row)?'yellow':'red';
    const title=document.createElement('span'),description=document.createElement('small'),open=document.createElement('b');
    title.textContent=allCases?row.title.slice('Análise de ocorrências · '.length).replace(' · OCORRÊNCIAS AGRUPADAS',' · Agrupadas'):row.title;
    const progress=row.progress==='yellow'?'Em andamento':'Não iniciada';
    description.textContent=row.deadline?.replace(' (Brasília)','')||progress;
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
  const retry=!trial&&!example&&(homeScreen()&&snapshot.partial||!snapshot.score&&readScore||snapshot.items?.some(r=>r.unavailable));
  status.hidden=snapshot.onlyGra||(!pending&&!retry)||!!trial;
  if(retry&&!pending)status.textContent='Conferir pendências e pontos';
  autoStatus=automatic&&!pending&&homeScreen();
  panel.hidden=false;panel.scrollTop=0;mascot.setAttribute('aria-expanded','true');position();
  if(!motion.matches)flight=injectBubble(host,panel);
  if(pending&&!trial&&!snapshot.onlyGra&&homeScreen()&&!snapshot.score&&readScore&&!homeRead&&Date.now()-(prefs.checked||0)>60000){
   homeRead=true;prefs.checked=Date.now();
   void checkScore().then(()=>{if(valid()&&available()&&!document.hidden)scheduleInvitations();});
  }
 }
 async function checkScore(){
  if(scoreJob)return scoreJob.promise;
  const job=scoreJob=new AbortController();
  const timeout=setTimeout(()=>job.abort(),35000);
  job.promise=Promise.resolve().then(()=>readScore(job.signal)).catch(()=>{}).finally(()=>{
   clearTimeout(timeout);
   if(scoreJob===job)scoreJob=null;
  });
  return job.promise;
 }
 status.onclick=async()=>{
  autoStatus=false;
  if(!personal?.()||!valid()||!available())return;
  if(mine()?.partial||personal().items?.some(row=>row.unavailable)){
   retrySources?.();
   if(!discovering&&homeScreen()&&incomplete)void discover();
  }
  if(!personal().score&&readScore){
   homeRead=true;
   const job=checking=new AbortController();
   status.disabled=true;status.textContent='Consultando…';
   await checkScore();
   if(checking!==job)return;
   checking=null;status.disabled=false;status.textContent='Minha situação';
  }
  displayStatus();
 };
 function scheduleInvitations(){
  clearTimeout(invitations);
  if(!personal||!valid()||!available()||document.hidden||!current||!host.isConnected)return;
  invitations=setTimeout(()=>{
   if(!valid()||!available()||document.hidden||!host.isConnected||!current)return;
   if(waitForFooter())return;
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
       alert.tone==='red'&&!find('p').textContent.endsWith(alert.text)||rows.length!==details.children.length||rows.some((r,i)=>details.children[i].dataset.id!==r.id)){
     shownInvitations.clear();shownInvitations.add(stamp);
     displayStatus(true,null,rows);
    }
    return;
   }
   if(!rows.length){if(trial)close();shownInvitations.clear();return;}
   if(maintenanceJob||drag||current!==document.body&&current.querySelector('.gra-cycle')||document.activeElement?.matches('input,textarea,select')||
       document.querySelector('[data-obligation-banner][data-blocking=true]')||
       !panel.hidden&&!autoStatus)return;
   if(shownInvitations.has(stamp))return;
   shownInvitations.clear();
   shownInvitations.add(stamp);
   displayStatus(true,null,rows);
  },620);
 }
 function schedulePersonal(){
  scheduleInvitations();
  if(!personal||!valid()||!available())return;
  if(!panel.hidden&&find('header').textContent==='ANE · Minha situação'){
   const data=mine();
   const next=data&&situation(data);
   if(!next)close();
   else if(next.text!==find('p').textContent||next.rows.length!==details.children.length||
     next.rows.some((r,i)=>!details.children[i]?.textContent.startsWith(r.label)))displayStatus();
  }
  if(!(route==='home'&&current===document.body||topic==='performance')||reminder)return;
  reminder=setTimeout(async()=>{
   reminder=null;
   if(!valid()||!available()||document.hidden||checking||trial)return;
   if(!panel.hidden&&find('header').textContent!=='ANE · Atividades pendentes')return;
   const data=mine();
   if(!data||data.onlyGra)return;
   if(!homeRead&&route==='home'&&current===document.body&&!data.score&&readScore&&Date.now()-(prefs.checked||0)>60000){
    homeRead=true;
    prefs.checked=Date.now();
    await checkScore();
    if(!valid()||!available()||document.hidden)return;
    scheduleInvitations();
   }
   if(!discovering)displayStatus(true);
  },topic==='performance'?850:4600);
 }
 window.addEventListener('sahmt-deadlines-changed',schedulePersonal,{signal});
 function close(keepTrial=false){
  bankJob?.abort();bankJob=null;bankReady=null;bank=null;
  maintenanceJob?.abort();maintenanceJob=null;
  delete panel.dataset.maintenance;
  clearSearch?.();delete panel.dataset.search;find('#search').hidden=true;
  delete panel.dataset.queue;delete panel.dataset.finished;
  panel.setAttribute('aria-label','Dica da ANE');
  if(keepTrial!==true)stopTrial();
  summary.hidden=true;summary.disabled=false;summarized=false;offset=0;
  if(examples){examples.hidden=true;preview.hidden=true;}
  clearTimeout(invitations);clearTimeout(reminder);reminder=null;checking?.abort();checking=null;status.disabled=false;status.textContent='Minha situação';details.replaceChildren();details.hidden=true;invite.hidden=true;invite.onclick=null;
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
   // +DICAS starts with the local rotation instead of repeating the maintenance summary.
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
  if(!motion.matches)flight=injectBubble(host,panel);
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
    if(!motion.matches&&valid()&&!panel.hidden)flight=injectBubble(host,panel);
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
  const blocked=parent.matches('.required-app-update,[data-obligation],.startup-logo')||(!available()&&!admin);
  const analysis=route==='occurrences'&&(parent.matches('.occurrence-followup')||
   !!document.querySelector('[data-occurrence-view="analysis"]:not([hidden])'));
  const heading=parent===document.body?'':parent.querySelector('h1,h2,h3,[role=heading],header')?.textContent||'';
  const next=analysis?'gra':topicFor(route,heading);
  if(!blocked&&parent===current&&next===topic&&host.parentElement===parent){
   if(field&&!field.isConnected){close();scheduleInvitations();}
   return;
  }
  resizeBanner.disconnect();
  resetExpression();mascot.removeAttribute('data-urgent');
  shownInvitations.clear();
  lookup?.abort();discovered=[];close();host.remove();current=null;
  if(blocked)return;
  current=parent;topic=next;
  if(parent!==document.body)resizeBanner.observe(parent);
  if(host.showPopover)host.setAttribute('popover','manual');
  parent.append(host);
  if(host.showPopover)host.showPopover();
  position();
  tone('green');weekly();schedulePersonal();void discover();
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
  scoreJob?.abort();lookup?.abort();close();controller.abort();observer.disconnect();resizeBanner.disconnect();cancelAnimationFrame(raf);host.remove();
 }
 const observer=new MutationObserver(changes=>{
  if(changes.some(pendingChange))scheduleInvitations();
  for(const m of changes)if(m.attributeName==='aria-invalid'&&m.target.getAttribute('aria-invalid')==='true'){
   check({type:'invalid',target:m.target});
  }
  if(raf||!changes.some(m=>m.type==='attributes'||m.target.closest?.('dialog[open]')||
    [...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&n!==host&&(n.matches('dialog')||n.querySelector('dialog[open]')))))return;
  raf=requestAnimationFrame(()=>{raf=0;sync();});
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','aria-invalid',...pendingAttributes]});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  const resume=homeScreen();
  sync();
  if(!signal.aborted){
   if(resume&&homeScreen()){
    shownInvitations.clear();
    weekly();
    if(!trial){
     if(!personal?.()?.score)homeRead=false;
     reloadHomeOccurrences?.();
     void discover();
    }
   }
   if(route==='checklist'&&readMaintenance&&!checkedMaintenance&&available()&&current===document.body)void checkMaintenance();
   schedulePersonal();
  }
 },{signal});
 document.addEventListener('focusout',scheduleInvitations,{signal});
 for(const event of ['communication:activity-completed','html-training-score-updated','sahmt-activities-changed','online'])window.addEventListener(event,()=>{
  scoreJob?.abort();scoreJob=null;homeRead=false;prefs.checked=0;
  if((event==='online'||event==='sahmt-activities-changed')&&homeScreen()&&!document.hidden&&!trial)reloadHomeOccurrences?.();
  void discover();schedulePersonal();
 },{signal});
 window.addEventListener('resize',()=>{cancelFlight();position();},{signal});
 window.visualViewport?.addEventListener('scroll',()=>{if(!panel.hidden)position();},{signal});
 window.visualViewport?.addEventListener('resize',()=>{if(!panel.hidden)position();},{signal});
 for(const name of ['invalid','change','focusout','input'])document.addEventListener(name,check,{capture:true,signal});
 // A click on the page, typing or pressing Escape is not a dismissal.
 panel.addEventListener('pointerdown',()=>{autoStatus=false;},{signal});
 panel.onfocusin=()=>{autoStatus=false;};
 mascot.onpointerdown=e=>{
  cancelFlight();const r=host.getBoundingClientRect();skipClick=false;
  drag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};mascot.setPointerCapture(e.pointerId);
 };
 mascot.onpointermove=e=>{
  if(!drag||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  skipClick=true;prefs.x=drag.left+e.clientX-drag.x;prefs.y=drag.top+e.clientY-drag.y;position();
 };
 mascot.onlostpointercapture=()=>{drag=null;if(skipClick&&!panel.hidden)position();};
 function dismiss(){
  const wasMaintenance=panel.hasAttribute('data-maintenance');
  const pending=find('header').textContent==='ANE · Atividades pendentes';
  close();
  if(pending)repeatLater();
  if(wasMaintenance||homeScreen()||priorities().length)scheduleInvitations();
 }
 mascot.onclick=e=>{if(e.detail&&skipClick)return;if(panel.hidden)show('tip',null,true);else dismiss();};
 find('#close').onclick=()=>{dismiss();mascot.focus();};
 review.onclick=()=>{if(field?.isConnected)field.focus();};
 more.onclick=()=>{
  if(find('header').textContent==='ANE · Atividades pendentes')return show('tip',null,true);
  void ask();
 };
 summary.onclick=()=>ask(true);
 sync();return destroy;
}
