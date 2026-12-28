import {situation,exampleSituation} from './ane-situation.js';
import {topics,issues} from './luna-topics.js';
import {injectBubble} from './luna-stream.js';
import {injectWeek} from './luna-week.js';
import {lunaView} from './luna-view.js';

const routes={'management-hub':'management','fi-control':'management','functional-evaluation':'performance',
 'community-cards':'communication',notifications:'communication',functional:'performance',qmentum:'indicators',
 'qmentum-team':'indicators','fg-performance':'performance','fc-performance':'performance'};
const themes=[
 [/fase i\b|interação da equipe/i,'phase'],[/análise de ocorrências|preparo das ocorrências|incidentes assistenciais/i,'gra'],
 [/indicador|qmentum|qualidade assistencial/i,'indicators'],[/desempenho|classificação|pontuação/i,'performance'],
 [/comunicação|homenagens|mensagens/i,'communication'],[/pesquisa|questionário/i,'surveys'],
 [/documento|evidência/i,'documents'],[/treinamento|educação continuada/i,'training'],
 [/pessoas|gerenciar usuário/i,'people'],[/escala/i,'schedule'],[/etiqueta/i,'labels'],[/checklist/i,'checklist']
];
export function topicFor(route,heading=''){
 return themes.find(([pattern])=>pattern.test(heading))?.[1]||
  (Object.hasOwn(topics,route)?route:Object.hasOwn(routes,route)?routes[route]:'general');
}
const sessions=new Map();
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
export function mountLuna({uid,mode,route,active,available,controls,request,personal,readScore,previewAllowed}){
 const key=uid+'|'+mode;
 if(!sessions.has(key))sessions.set(key,{seen:new Set(),tips:new Map()});
 const prefs=sessions.get(key);
 const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML=lunaView;
 host.dataset.luna='';
 const find=s=>shadow.querySelector(s);
 const mascot=find('#mascot'),panel=find('#bubble'),wrap=find('#wrap'),more=find('#more'),mute=find('#mute'),review=find('#review');
 const controller=new AbortController(),{signal}=controller;
 const valid=()=>!signal.aborted&&active();
 let current,topic,issue,field,timer,arrival,query,drag,skipClick,raf;
 const dialogs=[];
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 let flight;
 const cancelFlight=()=>{flight?.();flight=null;};
 function tone(color){
  const label={green:'Orientação',yellow:'Atenção',red:'Erro',blue:'A pedido'}[color];
  wrap.dataset.tone=color;
  find('header').textContent='ANE · '+label+' · '+topics[topic][0];
  mascot.setAttribute('aria-label','ANE · '+label+' · '+topics[topic][0]);
 }
 function weekly(){
  if(route!=='home'||!valid()||current!==document.body||!available()||document.hidden)return;
  const copy=document.querySelector('.home-welcome__copy[data-week-ready]');
  if(!copy||copy.dataset.injected)return;
  copy.dataset.injected='true';
  if(motion.matches||prefs.muted||!panel.hidden||drag)return;
  cancelFlight();tone('green');
  flight=injectWeek(host,copy);
 }
 document.addEventListener('sahmt-week-ready',weekly,{signal});
 motion.addEventListener('change',cancelFlight,{signal});
 const admin=controls?.admin()&&route==='home';
 if(admin){
  const area=find('#admin');
  area.insertAdjacentHTML('beforeend',controls.toggle('assessor'));
  area.hidden=false;
  area.addEventListener('click',e=>{if(e.target.closest('[data-folder-switch]'))controls.click(e);});
 }
 const clamp=(v,max)=>Math.max(8,Math.min(v,max));
 function position(){
  const x=clamp(prefs.x??(route==='home'?12:innerWidth-64),innerWidth-62);
  let y=clamp(prefs.y??(route==='home'&&current===document.body?16:Math.round(innerHeight*.65)),innerHeight-65);
  if(field?.isConnected&&!panel.hidden){
   const r=field.getBoundingClientRect();
   y=r.top>innerHeight-r.bottom?clamp(r.top-68,innerHeight-65):clamp(r.bottom+10,innerHeight-65);
  }
  host.style.setProperty('--lx',x+'px');host.style.setProperty('--ly',y+'px');
  if(panel.hidden)return;
  const above=field?.isConnected?field.getBoundingClientRect().top>innerHeight-field.getBoundingClientRect().bottom:y>innerHeight/2;
  const gap=Math.max(16,Math.min(57,(above?y:innerHeight-y-54)-220));
  host.style.setProperty('--bh',Math.max(90,(above?y:innerHeight-y-54)-gap-32)+'px');
  host.style.setProperty('--bx',clamp(x+27-panel.offsetWidth/2,innerWidth-panel.offsetWidth-8)-x+'px');
  host.style.setProperty('--by',(above?-panel.offsetHeight-gap:54+gap)+'px');
 }
 const details=find('#personal'),status=find('#status'),invite=find('#invite');
 let reminder,checking,homeRead=false;
 const canPreview=()=>route==='home'&&mode==='team'&&valid()&&available()&&previewAllowed?.()===true;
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
  details.after(examples);
 }
 function displayStatus(automatic=false,example){
  if(example&&(!canPreview()||automatic))return close();
  const snapshot=example?exampleSituation(example):valid()&&available()&&personal?.();
  if(!snapshot||document.hidden||!host.isConnected)return;
  const {tone:color,text,rows}=situation(snapshot);
  const stamp=color+'|'+text+'|'+rows.map(r=>r.id+r.label).join('|');
  if(automatic){
   if(prefs.muted||!panel.hidden||drag||color==='blue'||prefs.seen.has(stamp)||
     document.activeElement?.matches('input,textarea,select')||document.querySelector('[data-obligation-banner][data-blocking=true]'))return;
   prefs.seen.add(stamp);
  }
  close();tone(color);find('header').textContent=example?'ANE · Prévia privada':'ANE · Minha situação';
  if(example){
   examples.hidden=false;
   for(const b of examples.querySelectorAll('button:not(#back)'))b.setAttribute('aria-pressed',String(b.id===example));
  }
  find('p').textContent=text;
  details.hidden=!rows.length;
  invite.hidden=!rows.some(row=>!row.unavailable);
  if(example)examples.querySelector('small').textContent=rows.length
   ?'Exemplo · As atividades não serão abertas aqui.'
   :'Dados de exemplo · Sem efeito na pontuação';
  for(const row of rows){
   if(example){
    const line=document.createElement('p');line.className='example';line.textContent=row.label;
    details.append(line);continue;
   }
   const b=document.createElement('button');b.type='button';
   b.textContent=row.label+(row.unavailable?' · Indisponível':' · Abrir');
   b.disabled=!!row.unavailable;
   b.onclick=()=>{
    if(!valid()||!available())return close();
    const item=personal()?.items?.find(i=>i.id===row.id);
    if(!item||item.unavailable){
     displayStatus();
     return;
    }
    close();
    item.open();
   };
   details.append(b);
  }
  review.hidden=more.hidden=status.hidden=true;mute.hidden=!!example;
  mute.textContent=prefs.muted?'Ativar dicas':'Silenciar dicas';
  panel.hidden=false;panel.scrollTop=0;mascot.setAttribute('aria-expanded','true');position();
  if(!motion.matches)flight=injectBubble(host,panel);
  if(automatic)startReading();
 }
 status.onclick=async()=>{
  stopReading();
  if(!personal?.()||!valid()||!available())return;
  if(!personal().score&&readScore){
   homeRead=true;
   const job=checking=new AbortController();
   status.disabled=true;status.textContent='Consultando…';
   const timeout=setTimeout(()=>job.abort(),22000);
   try{await readScore(job.signal);}catch{}finally{clearTimeout(timeout);}
   if(checking!==job)return;
   checking=null;status.disabled=false;status.textContent='Minha situação';
  }
  displayStatus();
 };
 function schedulePersonal(){
  if(!personal||!valid()||!available())return;
  if(!panel.hidden&&find('header').textContent==='ANE · Minha situação'){
   const data=personal();
   const next=data&&situation(data);
   if(!next||next.text!==find('p').textContent||next.rows.some((r,i)=>!details.children[i]?.textContent.startsWith(r.label)))close();
  }
  if(prefs.muted||!(route==='home'&&current===document.body||topic==='performance')||reminder)return;
  reminder=setTimeout(async()=>{
   reminder=null;
   if(!panel.hidden||prefs.muted||!valid()||!available()||document.hidden||checking)return;
   const data=personal();
   if(!data)return;
   if(!homeRead&&route==='home'&&current===document.body&&!data.score&&readScore&&Date.now()-(prefs.checked||0)>60000){
    homeRead=true;
    prefs.checked=Date.now();
    const job=checking=new AbortController();
    const timeout=setTimeout(()=>job.abort(),20000);
    try{await readScore(job.signal);}catch{}finally{clearTimeout(timeout);}
    if(job!==checking)return;
    checking=null;
   }
   displayStatus(true);
  },topic==='performance'?850:4600);
 }
 window.addEventListener('sahmt-deadlines-changed',schedulePersonal,{signal});
 function close(){
  if(examples){examples.hidden=true;preview.hidden=true;}
  clearTimeout(reminder);reminder=null;checking?.abort();checking=null;status.disabled=false;status.textContent='Minha situação';details.replaceChildren();details.hidden=true;invite.hidden=true;
  cancelFlight();stopReading();clearTimeout(arrival);query?.abort();query=null;
  if(topic)tone('green');
  panel.hidden=true;field=null;mascot.setAttribute('aria-expanded','false');more.disabled=false;more.textContent='Dicas';
 }
 function show(code='tip',target=null,manual=false){
  if(!valid()||document.hidden||!host.isConnected||(!manual&&(prefs.muted||!available())))return;
  close();issue=code;field=target;
  const enabled=available();
  tone(manual?'blue':code==='tip'?'green':['required','year'].includes(code)?'yellow':'red');
  find('p').textContent=!enabled?'O assessor está desativado para a equipe.':code==='tip'?topics[topic][1]:guidance(code,target);
  if(manual&&canPreview()){setupPreview();preview.hidden=false;}
  status.hidden=!enabled||!personal?.();review.hidden=!target;more.hidden=!enabled;mute.hidden=!enabled;
  mute.textContent=prefs.muted?'Ativar dicas':'Silenciar dicas';

  wrap.classList.remove('spray');panel.hidden=false;mascot.setAttribute('aria-expanded','true');
  position();wrap.classList.add('spray');
  if(!motion.matches)flight=injectBubble(host,panel);
  if(!manual)startReading();
 }
 async function ask(){
  stopReading();
  if(!valid()||!available()||query)return;
  cancelFlight();tone('blue');
  const token=topic+':'+issue;
  const cached=prefs.tips.get(token);
  if(cached){find('p').textContent=cached;position();return;}
  const job=query=new AbortController();more.disabled=true;more.textContent='Consultando…';
  const timeout=setTimeout(()=>job.abort(),12000);
  try{
   const result=await request({topic,issue},job.signal);
   if(!valid()||job.signal.aborted||!available()||query!==job)return;
   if(!result?.tip)throw Error();
   prefs.tips.set(token,result.tip);find('p').textContent=result.tip;
  }catch{
   if(query===job&&valid())find('p').textContent='Dicas adicionais indisponíveis agora. '+(issue==='tip'?topics[topic][1]:issues[issue]);
  }finally{
   clearTimeout(timeout);
   if(query===job){query=null;more.disabled=false;more.textContent='Dicas';position();}
  }
 }
 function sync(){
  if(!valid())return destroy();
  const opened=[...document.querySelectorAll('dialog[open]')];
  for(let i=dialogs.length-1;i>=0;i--)if(!opened.includes(dialogs[i]))dialogs.splice(i,1);
  for(const d of opened)if(!dialogs.includes(d))dialogs.push(d);
  const parent=dialogs.at(-1)||document.body;
  const blocked=parent.matches('.required-app-update,[data-obligation],.startup-logo')||document.hidden||(!available()&&!admin);
  const next=topicFor(route,parent===document.body?'':parent.querySelector('h1,h2,h3,[role=heading],header')?.textContent||'');
  if(!blocked&&parent===current&&next===topic&&host.parentElement===parent){
   if(field&&!field.isConnected)close();
   return;
  }
  close();host.remove();current=null;
  if(blocked)return;
  current=parent;topic=next;
  if(host.showPopover)host.setAttribute('popover','manual');
  parent.append(host);
  if(host.showPopover)host.showPopover();
  position();
  tone('green');weekly();schedulePersonal();
  if(topic!=='home'&&topic!=='general'&&!prefs.seen.has(topic)&&!prefs.muted&&available()){
   arrival=setTimeout(()=>{
    if(!panel.hidden||document.activeElement?.matches('input,textarea,select'))return;
    prefs.seen.add(topic);show();
   },1600);
  }
 }
 function check(e){
  if(!valid()||!available()||prefs.muted||!host.isConnected||e.target===host)return;
  const el=e.target;
  if(current!==document.body&&!current?.contains(el))return;
  const code=issueFor(el);
  if(code&&e.type!=='input'){
   if(e.type==='invalid'&&field&&field!==el&&!panel.hidden&&issueFor(field))return;
   show(code,el);
   if(e.type==='invalid')tone('red');
  }else if(!panel.hidden&&(!field||el===field)&&!code)close();
 }
 function destroy(){
  close();controller.abort();observer.disconnect();cancelAnimationFrame(raf);host.remove();
 }
 const observer=new MutationObserver(changes=>{
  for(const m of changes)if(m.attributeName==='aria-invalid'&&m.target.getAttribute('aria-invalid')==='true'){
   check({type:'invalid',target:m.target});
  }
  if(raf||!changes.some(m=>m.type==='attributes'||m.target.closest?.('dialog[open]')||
    [...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&n!==host&&(n.matches('dialog')||n.querySelector('dialog[open]')))))return;
  raf=requestAnimationFrame(()=>{raf=0;sync();});
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','aria-invalid']});
 document.addEventListener('visibilitychange',sync,{signal});
 window.addEventListener('resize',()=>{cancelFlight();position();},{signal});
 for(const name of ['invalid','change','focusout','input'])document.addEventListener(name,check,{capture:true,signal});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();close();mascot.focus();}
 },{capture:true,signal});
 document.addEventListener('pointerdown',e=>{if(e.target!==host&&!panel.hidden)close();},{capture:true,signal});
 mascot.onpointerdown=e=>{
  cancelFlight();const r=host.getBoundingClientRect();skipClick=false;
  drag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};mascot.setPointerCapture(e.pointerId);
 };
 mascot.onpointermove=e=>{
  if(!drag||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  skipClick=true;prefs.x=drag.left+e.clientX-drag.x;prefs.y=drag.top+e.clientY-drag.y;position();
 };
 mascot.onlostpointercapture=()=>{drag=null;};
 mascot.onclick=e=>{if(e.detail&&skipClick)return;if(panel.hidden)show('tip',null,true);else close();};
 find('#close').onclick=()=>{close();mascot.focus();};
 // Only automatic tips expire. A tap or keyboard focus keeps the tip open.
 let readingTime=0;
 function stopReading(){
  clearTimeout(timer);
  readingTime=0;
 }
 function restartReading(){
  clearTimeout(timer);
  if(readingTime&&!panel.hidden&&!panel.matches(':hover'))timer=setTimeout(close,readingTime);
 }
 function startReading(){
  const text=[find('p'),...(invite.hidden?[]:[invite]),...details.children].map(el=>el.textContent).join(' ');
  const words=text.split(/\s+/).filter(word=>/[\p{L}\p{N}]/u.test(word)).length;
  readingTime=15000+Math.max(0,words-25)*500;
  restartReading();
 }
 panel.addEventListener('pointerenter',()=>clearTimeout(timer),{signal});
 panel.addEventListener('pointerleave',restartReading,{signal});
 panel.addEventListener('scroll',restartReading,{passive:true,signal});
 panel.addEventListener('pointerdown',stopReading,{signal});
 panel.onfocusin=stopReading;
 review.onclick=()=>{const target=field;close();position();if(target?.isConnected)target.focus();};
 more.onclick=ask;
 mute.onclick=()=>{prefs.muted=!prefs.muted;close();mascot.focus();};
 sync();return destroy;
}
