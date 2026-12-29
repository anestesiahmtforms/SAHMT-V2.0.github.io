import {graProtocolHeading,graProtocolLabel,renderGraEvent} from './gra-event-ui.js';
import {formatDisplayDate} from './date-format.js';

export function openGra({entry,request,render,body,back,changed,canInteract,returnToAne}){
 const id=entry.gra.id;
 let current,root,status,busy=false,serial=0;
 function screen(title,previous=back){
  current=render(title,'<section class="gra-cycle"></section><p role="status"></p>',previous);
  root=body.querySelector('.gra-cycle');status=root.nextElementSibling;
 }
 function add(tag,text='',parent=root){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 }
 function button(label,fn,color){
  const b=add('button',label);b.type='button';b.className='secondary-button';
  if(color)b.dataset.progressColor=color;
  b.onclick=()=>{if(!busy&&current())fn();};return b;
 }
 function field(label,value='',limit=4000){
  const box=add('label',label),input=add('textarea','',box);
  input.value=value;input.maxLength=limit;input.rows=Math.min(10,Math.max(3,Math.ceil(value.length/58)));
  return ()=>input.value.trim();
 }
 async function run(action,input,done,message='Aguarde…'){
  const valid=current,area=root,token=++serial;
  busy=true;area.inert=true;status.textContent=message;status.scrollIntoView({block:'nearest'});
  try{
   const result=await request(action,{id,...input});
   if(valid()&&!['prepare','generate','open'].includes(action)){
    if(action==='vote'||action==='ack')window.dispatchEvent(new CustomEvent('sahmt-gra-completed',{detail:{id}}));
    if(returnToAne&&(action==='vote'||action==='ack')){returnToAne();return;}
    changed();
   }
   if(valid()){status.textContent='';done(result);}
  }catch(error){
   if(valid()){
    status.textContent=error.code==='GRA_FOLDER_CLOSED'?'A pasta foi desativada. Volte à lista de análises.':error.code==='FI_AI_DAILY_LIMIT'?'Você atingiu a cota diária de análises. Ela é renovada às 21h de Brasília.':
     error.code==='FI_AI_MONTHLY_LIMIT'?'O saldo mensal de análises é insuficiente para esta análise.':
     error.code==='FI_AI_BUDGET_CONFIG'?'A administração precisa verificar a configuração do orçamento de análises.':
     error.code==='FI_AI_LIMIT'?'A cota diária ou o orçamento mensal de análises chegou ao limite.':error.code==='FI_ACTION_CHANGED'?'Este registro mudou. Volte e consulte novamente.':
     action==='close'?'Consulte a ocorrência novamente. Se a Fase I já estiver encerrada, retome a análise sem reabrir a votação.':
     'Não foi possível concluir. Verifique os dados, a conexão e tente novamente.';
   }
  }finally{area.inert=false;if(token===serial)busy=false;}
 }
 const question='Das ações propostas, qual você prioriza?';
 function load(){refresh(first);}
 function first(c){
  screen('Fase I · Ciência e interação');
  graProtocolHeading(add,c.protocols,c.period);
  renderGraEvent(add,c,c.formId||entry.formId);
  add('h4',question);
  const active=!c.closedAt&&!c.responded&&!c.blocked&&canInteract();
  const options=c.opcoes.map(text=>{
   const line=add('label'),radio=add('input','',line);
   radio.type='radio';radio.name='gra-priority';radio.disabled=!active;line.append(text);
   return radio;
  });
  if(active){
   const text=field(c.compromisso,'',1200);
   button('Enviar escolha e compromisso',()=>{
    const choice=options.findIndex(x=>x.checked);
    if(choice<0||!text()){status.textContent='Escolha uma ação e descreva seu compromisso.';return;}
    run('vote',{choice,text:text()},load);
   });
  }else{
   add('strong',c.compromisso);
   add('p',c.responded?'Sua participação foi registrada.':c.closedAt?'Interações encerradas.':'Consulta disponível.');
  }
  if(entry.initialPhase)return;
  const available=c.releasedAt||c.manager&&c.result;
  const nextPhase=button('FASE II – PLANO DE AÇÃO E RESULTADOS',()=>second(c),c.ackAt?'green':available?'yellow':'red');
  nextPhase.disabled=!available;
  if(!entry.paused&&c.releasedAt&&!c.ackAt&&!c.blocked&&canInteract())nextPhase.dataset.anePending='Ciência da Fase II · '+graProtocolLabel(c.protocols);
  if(!available)add('p','Fase II aguardando a gestão.');
  if(!c.manager)return;
  add('h4','Interações da equipe · '+c.responses.length);
  if(!c.result)button(c.closedAt?'Retomar análise da Fase II':'Finalizar Fase I e preparar Fase II',()=>{
   if(c.closedAt||confirm('Encerrar a votação e analisar todos os compromissos?'))run('close',{},load,'Compilando os compromissos e apurando as escolhas…');
  });
  const grade=(target,name)=>{
   const value=prompt('Nota para '+name+' em pontos. A nota será definitiva.');
   if(!value?.trim())return;
   const points=Number(value.replace(',','.'));
   if(!Number.isFinite(points)||points<0||points>1000){status.textContent='Confira a nota.';return;}
   run('grade',{target,cents:Math.round(points*100)},()=>refresh(first));
  };
  const grading=c.closedAt;
  if(grading&&c.responses.some(r=>r.cents==null)){
   add('p','Para dar uma nota individual, clique no nome antes de aplicar a nota geral. A nota geral vale apenas para quem ainda está sem nota.');
   button('Nota geral de participação',()=>grade('group','todos sem nota'));
  }
  for(const r of c.responses){
   if(grading&&r.cents==null)button(r.name,()=>grade(r.uid,r.name));
   else add('strong',r.name+(r.cents!=null?' · '+(r.cents/100).toLocaleString('pt-BR')+' ponto(s)':''));
   add('p',r.text);
  }
 }
 function refresh(fn){screen('Análise de ocorrências');run('open',{},fn);}
 function second(c){
  screen('Fase II · Plano de ação e resultados',entry.initialPhase==='II'?back:load);
  if(c.protocols.length>1)graProtocolHeading(add,c.protocols,c.period);
  const v=c.votes,r=c.result;
  add('h4','Ação 1 · Comprometimento e propostas da equipe');add('p',r.acao1);
  add('h4','Prioridade da equipe · '+v.total+' voto(s)');
  c.opcoes.forEach((s,i)=>add(v.winner===i?'strong':'p',v.counts[i]+' · '+s));
  if(v.tie)add('p','Empate resolvido pela ordem original das alternativas.');
  add('p',r.analise);
  add('h4','Ação II · Gestão');add('strong','Prazo de 90 dias · '+formatDisplayDate(c.deadline));
  if(c.manager&&!c.releasedAt){
   const action=field('Ação do administrador ou gestor',r.acao2),expected=field('Resultados esperados',r.esperado),observed=field('Resultados observados e evidências',r.observado);
   const save=release=>{
    if(release&&!observed()){status.textContent='Registre os resultados antes de liberar a ciência.';return;}
    if(release&&!confirm('Finalizar o plano e liberar a ciência da equipe?'))return;
    run(release?'finalize':'save',{version:c.version,acao2:action(),esperado:expected(),observado:observed()},load);
   };
   button('Salvar plano',()=>save(false));button('Finalizar Fase II e liberar ciência',()=>save(true));
  }else{
   add('p',r.acao2);add('strong','Resultados esperados');add('p',r.esperado);
   add('strong','Resultados observados');add('p',r.observado);
   if(c.ackAt)add('p','Ciência registrada.');
   else if(!c.blocked&&canInteract())button('Estou ciente do resultado apresentado',()=>run('ack',{},load));
  }
 }
 if(entry.initialPhase==='II')refresh(c=>c.releasedAt&&c.result?second(c):first(c));
 else load();
}
