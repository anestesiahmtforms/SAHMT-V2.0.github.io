import {occurrenceProtocol} from './occurrence-schema.js';

export function prepareGraMonth({period,title,entries,render,body,request,back,refresh,original,changed,cache}){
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
 async function run(message,work){
  const current=valid,area=root;
  busy=true;area.inert=true;status.textContent=message;
  area.before(status);body.scrollTop=0;
  try{await work(current);}
  catch(error){
   if(current())status.textContent=error.code==='FI_ACTION_CHANGED'?'Os registros mudaram. Atualize e revise o mês novamente.':
    error.code==='FI_AI_LIMIT'?'Limite da IA atingido. Os rascunhos desta sessão foram preservados.':
    error.code==='FI_FORBIDDEN'?'Seu perfil não tem permissão para esta operação.':
    error.code==='FI_INPUT_INVALID'?'Confira os campos e as três opções de cada análise.':
    'Não foi possível concluir. Atualize os registros para confirmar a situação do mês.';
  }finally{
   area.inert=false;busy=false;
   if(current()&&status.textContent===message)status.textContent='';
  }
 }
 async function identify(current){
  const result=await request('prepare',{id:pending[0].id});
  if(!current())return;
  const ids=result.groups.flatMap(g=>g.items.map(i=>i.id)).sort();
  if(result.period!==period||JSON.stringify(ids)!==JSON.stringify(pending.map(e=>e.id).sort()))
   throw Object.assign(Error(),{code:'FI_ACTION_CHANGED'});
  state.groups=result.groups;
 }
 function partKey(group){return JSON.stringify(group.items.map(i=>i.id));}
 function list(){
  screen('Preparo das ocorrências',back);
  add('h4',title);
  button('Atualizar registros',()=>run('Atualizando registros…',async current=>{
   const latest=await refresh();
   if(current()){cache.delete(key);latest();}
  }));
  button('Identificar relatos semelhantes',()=>run('Comparando relatos…',async current=>{
   await identify(current);if(current())list();
  })).disabled=pending.length<2;
  button('Gerar Fase I de todas as ocorrências',()=>run('Preparando as análises do mês…',async current=>{
   if(!state.groups.length)await identify(current);
   if(!current())return;
   const queue=state.groups.filter(g=>!state.drafts.has(partKey(g)));
   let completed=state.groups.length-queue.length;
   const generate=async()=>{
    while(queue.length&&current()){
     const group=queue.shift(),ids=group.items.map(i=>i.id);
     const draft=await request('generate',{id:ids[0],ids});
     if(!current())return;
     state.drafts.set(partKey(group),{...draft,ids});
     status.textContent='Análises preparadas · '+(++completed)+' de '+state.groups.length;
    }
   };
   const results=await Promise.allSettled([generate(),generate()]);
   const failure=results.find(r=>r.status==='rejected');
   if(failure)throw failure.reason;
   if(current())review();
  }),true).disabled=!pending.length;
  if(!pending.length)add('p','Todas as ocorrências já têm análise iniciada.');
  else add('p',pending.length+' de '+entries.length+' para preparar. A equipe só terá acesso após a revisão e a liberação.');
  const byId=new Map(entries.map(e=>[e.id,e]));
  function row(entry,number){
   const b=button(occurrenceProtocol(entry)+(entry.analysisStarted||entry.analysisClosed?' · Análise já iniciada':''),()=>{
    const check=render(occurrenceProtocol(entry),'<p role="status">Abrindo relato…</p>',list);
    original(entry).then(html=>{
     if(check())body.innerHTML=html;
    }).catch(()=>{if(check())body.querySelector('p').textContent='Não foi possível consultar o registro original.';});
   });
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
   if(group.items.length>1)button('Analisar estes relatos separadamente',()=>{
    state.groups.splice(i,1,...group.items.map(item=>({title:item.protocol,reason:'Análise individual',items:[item]})));
    list();
   });
  });
  for(const entry of byId.values())row(entry,0);
 }
 function review(){
  screen('Revisão da Fase I',list);
  add('h4',title);
  add('p','Confira os protocolos e as análises. Remova qualquer identificação de pessoas antes de liberar o mês.');
  const parts=state.groups.map(group=>state.drafts.get(partKey(group)));
  const inputs=[];
  function field(label,obj,k,max){
   const box=add('label',label),input=add('textarea','',box);
   input.value=obj[k];input.maxLength=max;input.rows=Math.min(14,Math.max(3,Math.ceil(input.value.length/48)));
   input.oninput=()=>{obj[k]=input.value;};inputs.push(input);
  }
  state.groups.forEach((g,i)=>{
   const d=parts[i];
   add('h4',(i+1)+' · '+g.items.map(x=>x.protocol).join(' · '));
   field('Análise crítica',d,'analise',6000);
   add('strong','Das ações propostas, qual você prioriza?');
   d.opcoes.forEach((_,n)=>field('Ação '+(n+1),d.opcoes,n,600));
   field('Compromisso pessoal',d,'compromisso',700);
  });
  button('Liberar a Fase I do mês para a equipe',()=>{
   const empty=inputs.find(x=>!x.value.trim());
   if(empty){empty.focus();status.textContent='Preencha todos os campos.';return;}
   if(parts.some(p=>new Set(p.opcoes.map(x=>x.trim().toLowerCase())).size!==3)){
    status.textContent='Cada análise precisa de três ações diferentes.';return;
   }
   run('Liberando o mês…',async current=>{
    await request('publishMonth',{id:pending[0].id,period,parts});
    if(current()){cache.clear();changed();back();}
   });
  },true);
 }
 list();
}
