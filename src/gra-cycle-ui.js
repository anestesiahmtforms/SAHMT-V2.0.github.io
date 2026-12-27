import {formatDisplayDate} from './date-format.js';

export function openGra({batch,entry,request,render,body,back,changed,canInteract}){
 let id=entry.gra?.id||entry.id,current,root,status,busy=false,serial=0;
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
   if(valid()&&!['prepare','generate','open'].includes(action))changed();
   if(valid()){status.textContent='';done(result);}
  }catch(error){
   if(valid()){
    status.textContent=error.code==='FI_AI_LIMIT'?'Limite de uso da IA atingido. Tente novamente mais tarde.':error.code==='FI_ACTION_CHANGED'?'Este registro mudou. Volte e consulte novamente.':
     action==='close'?'Consulte a ocorrência novamente. Se a Fase I já estiver encerrada, retome a análise sem reabrir a votação.':
     'Não foi possível concluir. Verifique os dados, a conexão e tente novamente.';
   }
  }finally{area.inert=false;if(token===serial)busy=false;}
 }
 function start(){
  id=entry.id;
  screen('Análise de ocorrências · SAHMT');
  add('h4',entry.title);add('p','A triagem considera os relatos deste tema ainda sem análise no mês deste registro. Revise os temas antes de publicar.');
  button('Preparar ocorrência',()=>run('prepare',{},triage,'Analisando relevância e recorrência dos relatos do mês…'));
 }
 function triage(batch){
  screen('Prioridades do mês · '+batch.period.split('-').reverse().join('/'),start);
  add('p','Os temas estão em ordem de prioridade. A quantidade representa relatos, que podem tratar do mesmo evento.');
  batch.groups.forEach((group,i)=>{
   add('h4',(i+1)+'º · '+group.title+' · '+group.items.length+' relato(s)');
   add('p',group.reason);
   button(group.items.map(x=>x.protocol).join(' · ')+(group.items.some(x=>x.id===entry.id)?' · Registro aberto':''),()=>choose(batch,group));
  });
 }
 function choose(batch,group,previous=()=>triage(batch)){
  screen(group.title,previous);
  add('p',group.reason);
  add('p','Confirme os relatos deste tema. Cada protocolo só poderá integrar uma análise.');
  const choices=[];
  for(const g of [group,...batch.groups.filter(x=>x!==group)]){
   if(g!==group)add('h4','Outro tema · '+g.title);
   for(const item of g.items){
    const label=add('label'),box=add('input','',label);box.type='checkbox';box.checked=g===group;
    label.append(item.protocol+' · '+item.data.tema);
    const detail=add('details');add('summary','Conferir relato',detail);
    add('p',[item.data.relato,...item.data.dados.map(d=>d.campo+' · '+d.valor)].join('\n'),detail);
    choices.push({item,box});
   }
  }
  button('Gerar análise da Fase I',()=>{
   const ids=choices.filter(x=>x.box.checked).map(x=>x.item.id);
   if(!ids.length){status.textContent='Selecione pelo menos um relato.';return;}
   id=ids[0];
   run('generate',{ids},d=>review(d,ids,()=>choose(batch,group,previous)),'Elaborando a análise e as três ações…');
  });
 }
 const question='Das ações propostas, qual você prioriza?';
 function review(d,ids,previous){
  screen('Revisar análise · Fase I',previous);
  add('p','Confira a análise e remova qualquer informação que identifique pessoas antes de publicar.');
  const analysis=field('Análise crítica',d.analise,6000);
  add('h4',question);
  const actions=d.opcoes.map((s,i)=>field('Ação '+(i+1),s,600));
  const personal=field('Compromisso pessoal',d.compromisso,700);
  button('Publicar Fase I',()=>run('publish',{ids,revision:d.revision,analise:analysis(),opcoes:actions.map(x=>x()),compromisso:personal()},load));
 }
 function load(){
  screen('Análise de ocorrências · SAHMT');
  run('open',{},menu,'Consultando as fases…');
 }
 function menu(c){
  screen('Análise de ocorrências · '+c.period.split('-').reverse().join('/'));
  add('h4',c.protocols.join(' · '));add('p',c.analise);
  button('FASE I – CIÊNCIA E INTERAÇÃO',()=>first(c),c.responded?'green':c.manager?'yellow':'red');
  const available=c.releasedAt||c.manager&&c.result;
  button('FASE II – PLANO DE AÇÃO E RESULTADOS',()=>second(c),c.ackAt?'green':available?'yellow':'red').disabled=!available;
  if(!available)add('p','Fase II aguardando a gestão.');
 }
 function first(c){
  screen('Fase I · Ciência e interação',load);
  add('p',c.analise);add('h4',question);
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
  }else add('p',c.responded?'Sua participação foi registrada.':c.closedAt?'Interações encerradas.':'Consulta disponível.');
  if(!c.manager)return;
  add('h4','Interações da equipe · '+c.responses.length);
  if(!c.result)button(c.closedAt?'Retomar análise da Fase II':'Encerrar interações da Fase I',()=>{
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
  screen('Fase II · Plano de ação e resultados',load);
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
 const suggested=batch?.groups.find(g=>g.items.some(x=>x.id===entry.id));
 if(entry.gra)load();
 else if(suggested)choose(batch,suggested,back);
 else start();
}
