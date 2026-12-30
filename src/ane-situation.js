const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6});
// Ephemeral examples only. No activity IDs, callbacks or live scores.
export function exampleSituation(key,now=Date.now()){
 const day=86400000;
 if(key==='score')return {score:{points:18,maximum:40},items:[]};
 if(key==='pending')return {score:{points:24,maximum:40},items:[
  {title:'Pesquisa de satisfação',dueAt:now-day,remaining:-day,late:true},
  {title:'Avaliação de estresse',dueAt:now+day,remaining:day,late:false}
 ]};
 if(key==='done')return {score:{points:32,maximum:40},items:[]};
}

export function deadlineBand(item){
 if(item.late)return 'late';
 if(Number.isFinite(item.remaining)&&item.remaining<=48*3600000)return 'soon';
 return 'active';
}
export const urgentWindow=72*3600000;
export function urgentActivity(item,now=Date.now()){
 return !item.unavailable&&!item.opened&&typeof item.open==='function'&&
  Number.isFinite(item.dueAt)&&item.dueAt>0&&item.dueAt-now<=urgentWindow;
}
export function situation({score,items,lastConfirmed,partial=false,checkingScore=false,onlyTasks=false,checkingTasks=false,missing=[],optional=false,privateScore=false}){
 const priority={late:0,soon:1,active:2};
 const first=row=>row.late?0:row.priority&&row.remaining<=urgentWindow?1:row.remaining<=urgentWindow?2:3;
 const rows=(items||[]).slice().sort((a,b)=>first(a)-first(b)||priority[deadlineBand(a)]-priority[deadlineBand(b)]||
   (a.dueAt??Infinity)-(b.dueAt??Infinity)||Number(b.progress==='yellow')-Number(a.progress==='yellow'));
 const known=Array.isArray(items)&&!partial&&items.every(item=>!item.unavailable);
 const messages=[];
 let tone,performanceText;
 if(!onlyTasks){
  const eligible=Number.isFinite(score?.points)&&Number.isFinite(score.maximum)&&score.maximum>0&&score.points<=score.maximum;
  const points=eligible?Math.max(0,Math.round(score.points*1e6)):0;
  const max=eligible?Math.round(score.maximum*1e6):0;
  const low=max>0&&points*5<max*3;
  tone=low?'red':rows.length?'yellow':known&&max?'green':'blue';
  if(low)messages.push('Atenção! Abaixo de 60% da maior pontuação do grupo, você perde o direito a concessões.');
  if(tone==='green')messages.push('Parabéns! Você está em dia com as atividades obrigatórias e atingiu o mínimo para concessões.');
  if(max){
   const pct=number.format(points/max*100);
   messages.push('Você tem '+number.format(points/1e6)+' de '+number.format(max/1e6)+' pontos no grupo ('+(low&&pct==='60'?'<60':pct)+'%).');
   if(low)messages.push('Faltam '+number.format((Math.ceil(max*3/5)-points)/1e6)+' pontos para atingir 60% com a referência atual.');
 }else if(checkingScore)messages.push('Estou consultando sua pontuação.');
 else messages.push('Ainda não há comparação confirmada. Consulte Desempenho em Atividades.');
 if(Number.isSafeInteger(score?.updatedAt)&&score.updatedAt>0&&Number.isFinite(new Date(score.updatedAt).getTime()))
  messages.push('Resumo atualizado em '+date.format(score.updatedAt)+' (Brasília).');
 performanceText=messages.join(' ');
 }
 const tasks=rows.filter(r=>!r.unavailable&&!r.completed&&!r.closed&&!r.opened&&r.active!==false);
 const overdue=tasks.filter(row=>row.late).length;
 const soon=tasks.filter(row=>!row.late&&deadlineBand(row)==='soon').length;
 const activityText=[
  tasks.length?(tasks.length===1?'1 atividade pendente.':tasks.length+' atividades pendentes.'):
   known?(optional?'Nenhuma atividade opcional pendente.':'Nenhuma atividade obrigatória pendente.'):'',
  tasks.length&&optional?(privateScore?'Participação opcional. Seu extrato é visível para você e para o administrador.':'Participação opcional e sem pontuação.'):'',
  overdue?'Com prazo vencido: '+overdue+'.':'',
  soon?'Vencem em até 48 horas: '+soon+'.':'',
  !known&&lastConfirmed&&!checkingTasks?'Última consulta à Comunicação às '+new Date(lastConfirmed.at).toLocaleTimeString('pt-BR')+' · '+lastConfirmed.count+' pendência(s) naquela consulta.':'',
  !known?(checkingTasks?'Conferindo suas pendências…':missing.length?'Consulta incompleta em '+missing.join(', ')+'.':'Ainda não consegui conferir todas as atividades.'):''
 ].filter(Boolean).join(' ');
 if(onlyTasks){
  tone=tasks.length?'yellow':known?'green':'blue';
  messages.push(activityText);
 }else{
  if(!known)messages.push('Ainda não consegui conferir todas as atividades.');
  if(rows.length)messages.push(rows.length===1?'1 atividade pendente.':rows.length+' atividades pendentes.');
  else if(known&&tone!=='green')messages.push('Nenhuma atividade obrigatória pendente.');
 }
 return {tone,activityText,performanceText,text:messages.join(' '),rows:(onlyTasks?tasks:rows).map(row=>{
  const deadline=Number.isFinite(row.dueAt)&&row.dueAt>0
   ?(row.late?'Prazo vencido':deadlineBand(row)==='soon'?'Vence em até 48 h':'Prazo')+' · '+date.format(row.dueAt)+' (Brasília)':'';
  return {...row,deadline,label:deadline?row.title+' · '+deadline:row.title};
 })};
}
