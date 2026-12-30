const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
// Ephemeral examples only. No activity IDs, callbacks or live scores.
export function exampleSituation(key,now=Date.now()){
 const day=86400000;
 if(key==='pending')return {items:[
  {title:'Pesquisa de satisfação',dueAt:now-day,remaining:-day,late:true},
  {title:'Avaliação de estresse',dueAt:now+day,remaining:day,late:false}
 ]};
 if(key==='done')return {items:[]};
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
export function situation({items,lastConfirmed,partial=false,checkingTasks=false,missing=[],optional=false,privateScore=false}){
 const priority={late:0,soon:1,active:2};
 const first=row=>row.late?0:row.priority&&row.remaining<=urgentWindow?1:row.remaining<=urgentWindow?2:3;
 const rows=(items||[]).slice().sort((a,b)=>first(a)-first(b)||priority[deadlineBand(a)]-priority[deadlineBand(b)]||
   (a.dueAt??Infinity)-(b.dueAt??Infinity)||Number(b.progress==='yellow')-Number(a.progress==='yellow'));
 const known=Array.isArray(items)&&!partial&&items.every(item=>!item.unavailable);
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
 const tone=tasks.length?'yellow':known?'green':'blue';
 return {tone,activityText,text:activityText,rows:tasks.map(row=>{
  const deadline=Number.isFinite(row.dueAt)&&row.dueAt>0
   ?(row.late?'Prazo vencido':deadlineBand(row)==='soon'?'Vence em até 48 h':'Prazo')+' · '+date.format(row.dueAt)+' (Brasília)':'';
  return {...row,deadline,label:deadline?row.title+' · '+deadline:row.title};
 })};
}
