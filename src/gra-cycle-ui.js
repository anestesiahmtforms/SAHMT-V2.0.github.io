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
    if(action==='vote'||action==='ack'||action==='regularize')window.dispatchEvent(new CustomEvent('sahmt-gra-completed',{detail:{id}}));
    if(returnToAne&&(action==='vote'||action==='ack'||action==='regularize')){returnToAne();return;}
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
  const late=c.expired||!!c.closedAt;
  const active=!c.responded&&!c.regularized&&!c.blocked&&canInteract();
  if(c.firstDeadline)add('small','Prazo da Fase I · '+formatDisplayDate(c.firstDeadline)+' às 23h59');
  if(late&&active)add('p','Prazo encerrado. Regularize sem pontos e sem alterar a votação. A cada 30 dias completos de atraso há novo desconto até a regularização.');
  const options=c.opcoes.map(text=>{
   const line=add('label'),radio=add('input','',line);
   radio.type='radio';radio.name='gra-priority';radio.disabled=!active;line.append(text);
   return radio;
  });
  if(active){
   const text=field(c.compromisso,'',1200);
   button(late?'Regularizar Fase I sem pontos':'Enviar escolha e compromisso',()=>{
    const choice=options.findIndex(x=>x.checked);
    if(choice<0||!text()){status.textContent='Escolha uma ação e descreva seu compromisso.';return;}
    run(late?'regularize':'vote',{choice,text:text(),...(late?{phase:1}:{})},load);
   });
  }else{
   add('strong',c.compromisso);
   add('p',c.regularized?'Fase I regularizada sem pontos.':c.responded?'Sua participação foi registrada.':c.closedAt?'Interações encerradas.':'Consulta disponível.');
  }
  if(entry.initialPhase)return;
  const available=c.releasedAt||c.manager&&c.result;
  const nextPhase=button('FASE II – PLANO DE AÇÃO E RESULTADOS',()=>second(c),c.ackAt||c.ackRegularized?'green':available?'yellow':'red');
  nextPhase.disabled=!available;
  if(!entry.paused&&c.releasedAt&&!c.ackAt&&!c.ackRegularized&&!c.blocked&&canInteract())nextPhase.dataset.anePending='Ciência da Fase II · '+graProtocolLabel(c.protocols);
  if(!available)add('p','Fase II aguardando a gestão.');
  if(!c.manager)return;
  add('h4','Interações da equipe · '+c.responses.length);
  for(const r of c.responses){
   add('strong',r.name+(r.cents!=null?' · '+(r.cents/100).toLocaleString('pt-BR')+' ponto(s)':''));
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
  add('h4','Ação II · Gestão');add('strong','Prazo da Fase II · '+formatDisplayDate(c.deadline));
  if(c.manager&&!c.releasedAt){
   const date=add('input','',add('label','Data de fechamento da Fase II'));
   date.type='date';date.value=c.deadline;
   const action=field('Ação do administrador ou gestor',r.acao2),expected=field('Resultados esperados',r.esperado),observed=field('Resultados observados e evidências',r.observado);
   const save=release=>{
    if(!date.value){status.textContent='Informe uma data de fechamento.';return;}
    if(release&&!observed()){status.textContent='Registre os resultados antes de liberar a ciência.';return;}
    if(release&&!confirm('Finalizar o plano e liberar a ciência da equipe?'))return;
    run(release?'finalize':'save',{deadline:date.value,version:c.version,acao2:action(),esperado:expected(),observado:observed()},load);
   };
   button('Salvar plano',()=>save(false));button('Finalizar Fase II e liberar ciência',()=>save(true));
  }else{
   add('p',r.acao2);add('strong','Resultados esperados');add('p',r.esperado);
   add('strong','Resultados observados');add('p',r.observado);
   if(c.ackRegularized)add('p','Fase II regularizada sem pontos.');
   else if(c.ackAt)add('p','Ciência registrada.');
   else if(c.ackExpired&&!c.blocked&&canInteract()){
    add('p','Prazo encerrado. A cada 30 dias completos de atraso há novo desconto até a regularização.');
    button('Regularizar ciência sem pontos',()=>run('regularize',{phase:2},load));
   }
   else if(!c.blocked&&canInteract())button('Estou ciente do resultado apresentado',()=>run('ack',{},load));
  }
 }
 if(entry.initialPhase==='II')refresh(c=>c.releasedAt&&c.result?second(c):first(c));
 else load();
}
