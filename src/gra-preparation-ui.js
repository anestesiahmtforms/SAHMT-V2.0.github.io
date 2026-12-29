import {occurrenceProtocol} from './occurrence-schema.js';
import {graProtocolHeading,graProtocolLabel,renderGraEvent} from './gra-event-ui.js';

function watchDraft({parts,save,notice,retry,active,signal}){
 let dirty=false,task,timer;
 const message=(text,failed=false)=>{
  notice.textContent=text;
  retry.hidden=!failed;
 };
 const warn=e=>{if(dirty||task){e.preventDefault();e.returnValue='';}};
 const flush=()=>{
  clearTimeout(timer);
  if(task)return task;
  if(!dirty)return Promise.resolve(true);
  task=(async()=>{
   try{
    while(dirty&&active()){
     dirty=false;
     message('Salvando rascunho…');
     await save(structuredClone(parts));
    }
    if(!dirty)message('Rascunho salvo · Acesso restrito à gestão');
    return !dirty;
   }catch(error){
    dirty=true;
    const conflict=error.code==='FI_ACTION_CHANGED';
    message(conflict?'Outra sessão alterou este rascunho. Copie suas edições e reabra o mês para consultar a versão salva.':
     'Edições pendentes. Mantenha a janela aberta e tente salvar novamente.',true);
    return false;
   }
  })().finally(()=>{task=null;});
  return task;
 };
 retry.onclick=flush;
 message('Rascunho salvo · Acesso restrito à gestão');
 const opts={signal};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();},opts);
 window.addEventListener('online',flush,opts);
 window.addEventListener('beforeunload',warn,opts);
 signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
 return {flush,edit(){
  dirty=true;
  message('Salvando rascunho…');
  clearTimeout(timer);
  timer=setTimeout(flush,450);
 }};
}

export function prepareGraMonth({getSignal,isAdministrator,monthOff,period,title,entries,render,body,request,back,refresh,original,changed,cache}){
 const pending=entries.filter(e=>!e.analysisStarted&&!e.analysisClosed);
 const key=JSON.stringify([title,period,pending.map(e=>e.id).sort()]);
 const state=cache.get(key)||{groups:[],drafts:new Map()};
 cache.set(key,state);
 let root,status,valid,busy=false;
 function add(tag,text='',parent=root){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 }
 function screen(heading,previous){
  valid=render(heading,'<section class="gra-cycle gra-prep"></section><p role="status"></p>',previous);
  root=body.querySelector('.gra-prep');status=root.nextElementSibling;
 }
 function button(label,fn,master=false){
  const b=add('button',label);b.type='button';b.className='secondary-button';
  if(master)b.dataset.master='true';
  b.onclick=()=>{if(valid()&&!busy)fn();};
  return b;
 }
 async function run(message,work,publishing=false){
  const current=valid,area=root;
  busy=true;area.inert=true;status.textContent=message;
  if(publishing){
   area.after(status);
   status.setAttribute('tabindex','-1');
   status.focus();status.scrollIntoView({block:'nearest'});
  }else{area.before(status);body.scrollTop=0;}
  try{await work(current);}
  catch(error){
   if(current())status.textContent=error.code==='FI_ACTION_CHANGED'?'Os registros mudaram. Atualize e revise o mês novamente.':
    error.code==='FI_AI_DAILY_LIMIT'?'Você atingiu a cota diária de análises. Ela é renovada às 21h de Brasília. Os rascunhos salvos foram preservados.':
    error.code==='FI_AI_MONTHLY_LIMIT'?'O saldo mensal de análises é insuficiente para esta análise. Os rascunhos salvos foram preservados.':
    error.code==='FI_AI_BUDGET_CONFIG'?'A administração precisa verificar a configuração do orçamento de análises. Os rascunhos salvos foram preservados.':
    error.code==='FI_AI_LIMIT'?'A cota diária ou o orçamento mensal de análises chegou ao limite. Os rascunhos salvos foram preservados.':
    error.code==='FI_FORBIDDEN'?'Seu perfil não tem permissão para esta operação.':
    error.code==='FI_INPUT_INVALID'?'Confira os campos e as três opções de cada análise.':
    publishing?'Não foi possível confirmar a liberação da Fase I. Reabra o mês para verificar os protocolos antes de repetir.':
    'Não foi possível concluir. Atualize os registros para confirmar a situação do mês.';
   if(current()&&publishing)status.scrollIntoView({block:'nearest'});
  }finally{
   area.inert=false;busy=false;
   if(current()&&status.textContent===message)status.textContent='';
  }
 }
 function savedGroups(){
  return state.groups.filter(g=>state.drafts.has(partKey(g)));
 }
 function remaining(){
  const done=new Set(savedGroups().flatMap(g=>g.items.map(i=>i.id)));
  return pending.filter(e=>!done.has(e.id));
 }
 async function restore(){
  if(!pending.length){list();return;}
  screen('Preparo das ocorrências',back);
  const retry=button('Consultar rascunhos novamente',restore);
  retry.hidden=true;
  await run('Consultando rascunhos…',async current=>{
   const saved=await request('draftRead',{id:pending[0].id,period});
   if(!current())return;
   const entriesById=new Map(pending.map(e=>[e.id,e]));
   const groups=saved.parts.map(part=>{
    const items=part.ids.map(id=>{
     const entry=entriesById.get(id);
     if(!entry)throw Object.assign(Error(),{code:'FI_ACTION_CHANGED'});
     return {id,protocol:occurrenceProtocol(entry)};
    });
    return {items,title:'Rascunho salvo',reason:items.length>1?graProtocolLabel(items.map(item=>item.protocol)):'Análise individual'};
   });
   state.version=saved.version;
   state.groups=groups;
   state.drafts=new Map(groups.map((g,i)=>[partKey(g),saved.parts[i]]));
   list();
  });
  retry.hidden=false;
 }
 async function identify(current){
  const todo=remaining();
  if(todo.length===1){
   const [entry]=todo;
   state.groups=[...savedGroups(),{title:'Análise individual',reason:'Um relato pendente',
    items:[{id:entry.id,protocol:occurrenceProtocol(entry)}]}];
   return;
  }
  const result=await request('prepare',{id:todo[0].id});
  if(!current())return;
  const ids=result.groups.flatMap(g=>g.items.map(i=>i.id)).sort();
  if(result.period!==period||JSON.stringify(ids)!==JSON.stringify(todo.map(e=>e.id).sort()))
   throw Object.assign(Error(),{code:'FI_ACTION_CHANGED'});
  state.groups=[...savedGroups(),...result.groups];
 }
 function partKey(group){return JSON.stringify(group.items.map(i=>i.id));}
 // Keep names local to this preparation screen, separate from comparisons, drafts and prompts.
 const authors=new Map();
 async function showAuthors(labels,current){
  if(!labels.size)return;
  const needed=[...labels.keys()].filter(id=>!authors.has(id));
  for(let start=0;start<needed.length;start+=450){
   const ids=needed.slice(start,start+450);
   let result;
   try{result=await request('originalAuthors',{ids,formId:entries[0].formId,period});}
   catch{result=null;}
   if(!current()||!isAdministrator())return;
   for(const {id,label} of result?.authors||[])if(labels.has(id))authors.set(id,label);
  }
  if(!current()||!isAdministrator())return;
  for(const [id,line] of labels)line.textContent='Autor do registro: '+(authors.get(id)||'Consulte o original');
 }
 function list(){
  screen('Preparo das ocorrências',back);
  add('h4',title);
  button('Atualizar registros',()=>run('Atualizando registros…',async current=>{
   const latest=await refresh();
   if(current()){cache.delete(key);latest();}
  }));
  const todo=remaining();
  if(state.drafts.size)button('Retomar revisão da Fase I',()=>run('Consultando os registros…',review),true);
  button('Identificar relatos semelhantes',()=>run('Comparando relatos…',async current=>{
   await identify(current);if(current())list();
  })).disabled=todo.length<2;
  if(todo.length)button(state.drafts.size?'Preparar análises restantes':'Gerar Fase I de todas as ocorrências',()=>run('Preparando as análises do mês…',async current=>{
   if(state.groups.length===savedGroups().length)await identify(current);
   if(!current())return;
   const queue=state.groups.filter(g=>!state.drafts.has(partKey(g)));
   let completed=state.groups.length-queue.length,stopped=false;
   const generate=async()=>{
    while(!stopped&&queue.length&&current()){
     const group=queue.shift(),ids=group.items.map(i=>i.id);
     const {version,...draft}=await request('generate',{id:ids[0],ids,persist:true}).catch(error=>{
      stopped=true;
      throw error;
     });
     state.version=Math.max(state.version,version);
     if(!current())return;
     state.drafts.set(partKey(group),{...draft,ids});
     status.textContent='Análises preparadas · '+(++completed)+' de '+state.groups.length;
    }
   };
   const results=await Promise.allSettled([generate(),generate()]);
   const failure=results.find(r=>r.status==='rejected');
   if(failure)throw failure.reason;
   if(current())await review(current);
  }),true).disabled=!pending.length;
  if(!pending.length)add('p','Todas as ocorrências já têm análise iniciada.');
  else add('p',state.drafts.size+' rascunho(s) salvo(s) · '+todo.length+' registro(s) para preparar. A equipe só terá acesso após a revisão e a liberação.');
  const byId=new Map(entries.map(e=>[e.id,e])),labels=new Map();
  function row(entry,number){
   const b=button(occurrenceProtocol(entry)+(entry.analysisStarted||entry.analysisClosed?' · Análise já iniciada':''),()=>{
    const check=render(occurrenceProtocol(entry),'<p role="status">Abrindo relato…</p>',list);
    original(entry).then(html=>{
     if(check())body.innerHTML=html;
    }).catch(()=>{if(check())body.querySelector('p').textContent='Não foi possível consultar o registro original.';});
   });
   if(isAdministrator()){
    const line=add('span','Autor do registro: …',b);
    line.dataset.graAuthor='';
    labels.set(entry.id,line);
   }
   if(number){
    b.dataset.similar=String(number);
    b.style.setProperty('--gra-hue',String((268+137*(number-1))%360));
   }
   byId.delete(entry.id);
  }
  add('h4','Ocorrências originais');
  state.groups.forEach((group,i)=>{
   add('strong',(i+1)+' · '+group.title);
   add('p',group.reason);
   group.items.forEach(item=>row(byId.get(item.id),group.items.length>1?i+1:0));
   if(group.items.length>1&&!state.drafts.has(partKey(group)))button('Analisar estes relatos separadamente',()=>{
    state.groups.splice(i,1,...group.items.map(item=>({title:item.protocol,reason:'Análise individual',items:[item]})));
    list();
   });
  });
  for(const entry of byId.values())row(entry,0);
  void showAuthors(labels,valid);
 }
 async function review(current){
  const {parts:views}=await request('reviewFields',{id:pending[0].id,period,version:state.version});
  if(!current())return;
  screen('Revisão da Fase I',async()=>{
   if(busy)return;
   if(await watcher.flush()&&valid())list();
   else if(valid()&&confirm('Sair sem salvar as alterações pendentes?'))back();
  });
  add('h4',title);
  add('p','Confira cada protocolo. Os dados do registro são apenas para leitura. Mantenha o nome do autor fora da análise.');
  const prepared=savedGroups();
  const parts=prepared.map(group=>state.drafts.get(partKey(group)));
  const saveBar=add('div');saveBar.className='gra-draft-state';
  const notice=add('span','',saveBar);notice.setAttribute('role','status');
  const retry=add('button','Tentar salvar novamente',saveBar);retry.type='button';retry.className='secondary-button';
  const watcher=watchDraft({parts,active:valid,notice,retry,signal:getSignal(),save:async copy=>{
   const result=await request('draftSave',{id:pending[0].id,period,parts:copy,version:state.version});
   state.version=result.version;
  }});
  const inputs=[];
  function field(label,obj,k,max,parent=root){
   const box=add('label',label,parent),input=add('textarea','',box);
   input.value=obj[k];input.maxLength=max;input.rows=Math.min(14,Math.max(3,Math.ceil(input.value.length/48)));
   input.oninput=()=>{obj[k]=input.value;watcher.edit();};input.onblur=watcher.flush;inputs.push(input);
  }
  prepared.forEach((g,i)=>{
   const d=parts[i];
   const protocols=g.items.map(x=>x.protocol);
   if(protocols.length>1)graProtocolHeading(add,protocols);
   else add('h4',(i+1)+' · '+protocols[0]);
   renderGraEvent(add,d,d.formId||pending[0].formId,field,views.find(v=>v.revision===d.revision));
   add('strong','Das ações propostas, qual você prioriza?');
   d.opcoes.forEach((_,n)=>field('Ação '+(n+1),d.opcoes,n,600));
   field('Compromisso pessoal',d,'compromisso',700);
  });
  if(remaining().length){
   add('p','Há registros pendentes. Volte e prepare as análises restantes antes de liberar o mês.');
   return;
  }
  if(monthOff)add('p','A pasta está desativada. A finalização mantém a Fase I reservada até a ativação do mês e das pastas superiores.');
  button(monthOff?'Finalizar revisão e manter a Fase I reservada':'Liberar a Fase I do mês para a equipe',()=>{
   const empty=inputs.find(x=>!x.value.trim());
   if(empty){empty.focus();status.textContent='Preencha todos os campos.';return;}
   if(parts.some(p=>new Set(p.opcoes.map(x=>x.trim().toLowerCase())).size!==3)){
    status.textContent='Cada análise precisa de três ações diferentes.';return;
   }
   run('Liberando o mês…',async current=>{
    if(!await watcher.flush()||!current()){status.textContent='Salve as edições antes de liberar.';return;}
    const receipt=await request('publishMonth',{id:pending[0].id,period,parts,version:state.version});
    if(!receipt?.ok||receipt.count!==parts.length)throw Error('GRA_RECEIPT_INVALID');
    if(current()){cache.clear();changed();back(receipt.count);}
   },true);
  },true);
 }
 void restore();
}
