import {formatDisplayDate, formatDisplayDateTime} from './date-format.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function fgPerformanceMarkup(data){
  if(!data)return '<p role="status">Confirmando pontuação do Checklist…</p>';
  return `<section class="fc-performance"><h2>Desempenho FG</h2><label>Profissional <select data-fg-subject>${data.team.map(p=>`<option value="${esc(p.uid)}" ${p.uid===data.summary.uid?'selected':''}>${esc(p.displayName)}</option>`).join('')}</select></label><h3>${data.summary.total.toLocaleString('pt-BR')} pontos</h3><p>Quando outra pessoa da Equipe dá ciência diária, ela recebe 1 ponto e o escalado perde 1 ponto. O escalado recebe 1 ponto até as 11h. Se ele próprio conferir depois das 11h, o saldo do dia é zero.</p><p>O prazo de ciência inclui todo o minuto das 23h59, no horário de São Paulo. Se ninguém der ciência, o escalado perde 1 ponto.</p><p>Aos sábados, domingos e feriados nacionais ou locais (15 de agosto e 8 de dezembro), a ciência é registrada sem ganho ou perda de pontos. Nos demais dias, a primeira ciência encerra a apuração. Se não houver ciência, a apuração ocorre no encerramento do dia.</p><p>Contagem iniciada em ${esc(formatDisplayDateTime(data.effectiveFrom))}. Os registros anteriores foram preservados sem nova pontuação.</p><button class="secondary-button" type="button" data-fg-refresh>Atualizar</button><div class="fc-performance-table"><table><thead><tr><th>Dia do relatório</th><th>Ajuste</th><th>Motivo</th></tr></thead><tbody>${data.ledger.map(row=>`<tr><td>${esc(formatDisplayDate(row.day))}</td><td>${row.delta>0?'+':''}${row.delta}</td><td>${row.reason==='NO_ACKNOWLEDGEMENT'?'Sem ciência até 23h59':'Ciência diária'}</td></tr>`).join('')}</tbody></table></div>${data.ledger.length?'':'<p>Nenhum lançamento neste período.</p>'}<p>Até 200 lançamentos recentes. O saldo inclui todos os lançamentos.</p></section>`;
}
export function mountFgPerformanceModule(root,{uid,load,isCurrent=()=>true}){
  let disposed=false,subjectUid=uid,generation=0,directory=null;
  const current=()=>!disposed&&isCurrent();
  const refresh=async({reloadDirectory=false}={})=>{
    const seq=++generation,subject=subjectUid,active=()=>current()&&seq===generation;
    if(!active())return;
    if(reloadDirectory)directory=null;
    root.innerHTML=fgPerformanceMarkup(null);
    try{
      const data=await load(subject,{directory,isCurrent:active});
      if(active()){directory=data.team;root.innerHTML=fgPerformanceMarkup(data);}
    }catch{if(active())root.innerHTML='<p role="status">Não foi possível confirmar a pontuação de FG. Volte ao Checklist e tente novamente.</p>';}
  };
  const change=event=>{if(event.target.matches('[data-fg-subject]')){subjectUid=event.target.value;void refresh();}};
  const click=event=>{if(event.target.closest('[data-fg-refresh]'))void refresh({reloadDirectory:true});};
  root.addEventListener('change',change);root.addEventListener('click',click);void refresh();
  return()=>{disposed=true;generation++;root.removeEventListener('change',change);root.removeEventListener('click',click);root.replaceChildren();};
}
