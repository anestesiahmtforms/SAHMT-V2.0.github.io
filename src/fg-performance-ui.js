import {formatDisplayDate, formatDisplayDateTime} from './date-format.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reasons={
  NO_ACKNOWLEDGEMENT:'Sem ciência até o fechamento',
  PRECEPTOR_DEADLINE:'Prazo do escalado encerrado',
  CHECKLIST_INCIDENT:'Ausência ou atraso registrado',
  CHECKLIST_INCIDENT_REVERSAL:'Estorno de ausência ou atraso',
  CHECKLIST_SUBSTITUTION:'Conferência por outro integrante',
  CHECKLIST_LATE_COMPENSATION:'Compensação por conferência tardia'
};
function ruleSummary(rule){
  if(!rule)return '<p role="status">Regra vigente indisponível. O saldo e os lançamentos confirmados continuam visíveis.</p>';
  const exemptions=[rule.exemptWeekends&&'sábados e domingos',rule.exemptNational&&'feriados nacionais',...rule.extraHolidays.map(date=>date.slice(3)+'/'+date.slice(0,2))].filter(Boolean);
  return '<p>Regra '+esc(rule.version)+' vigente desde '+esc(formatDisplayDate(rule.effectiveDay))+'. O escalado recebe '+esc(rule.ownCredit)+' até '+esc(rule.ownCutoff)+'. Se outro integrante efetivo conferir, recebe '+esc(rule.substituteCredit)+' e o escalado perde '+esc(rule.debit)+'.</p>'+
    '<p>Ausência ou atraso validado gera débito de '+esc(rule.debit)+'. Se o próprio escalado conferir depois de receber o débito, ele é compensado até o fim do minuto das '+esc(rule.closeTime)+' (São Paulo).</p>'+
    (exemptions.length?'<p>Dias isentos · '+esc(exemptions.join(', '))+'.</p>':'');
}
export function fgPerformanceMarkup(data){
  if(!data)return '<p role="status">Confirmando pontuação do Checklist…</p>';
  const people=data.personalOnly?
    `<p>${esc(data.summary.displayName)}</p><button class="secondary-button" data-fg-directory>Consultar outro profissional</button>`:
    `<label>Profissional <select data-fg-subject>${data.team.map(p=>`<option value="${esc(p.uid)}" ${p.uid===data.summary.uid?'selected':''}>${esc(p.displayName)}</option>`).join('')}</select></label>`;
  const warning=data.recoveryPending?'<p role="status">Há pendências de conferência ou a verificação não terminou. Exibindo o saldo confirmado. Use Atualizar para tentar novamente.</p>':'';
  return `<section class="fc-performance"><h2>Desempenho FG</h2>${people}${warning}<h3>${data.summary.total.toLocaleString('pt-BR')} pontos</h3>${ruleSummary(data.rule)}<p>Contagem iniciada em ${esc(formatDisplayDateTime(data.effectiveFrom))}. Os registros anteriores foram preservados sem nova pontuação.</p><button class="secondary-button" type="button" data-fg-refresh>Atualizar</button><div class="fc-performance-table"><table><thead><tr><th>Dia do relatório</th><th>Ajuste</th><th>Motivo</th></tr></thead><tbody>${data.ledger.map(row=>`<tr><td>${esc(formatDisplayDate(row.day))}</td><td>${row.delta>0?'+':''}${row.delta}</td><td>${esc(reasons[row.reason]||'Ciência diária') + (row.ruleVersion ? ' · Regra ' + esc(row.ruleVersion) : '')}</td></tr>`).join('')}</tbody></table></div>${data.ledger.length?'':'<p>Nenhum lançamento neste período.</p>'}<p>Até 200 lançamentos recentes. O saldo inclui todos os lançamentos.</p></section>`;
}
export function mountFgPerformanceModule(root,{uid,load,isCurrent=()=>true}){
  let disposed=false,subjectUid=uid,generation=0,directory=null,personalOnly=true;
  const current=()=>!disposed&&isCurrent();
  const refresh=async({reloadDirectory=false,recover=false}={})=>{
    const seq=++generation,subject=subjectUid,active=()=>current()&&seq===generation;
    if(!active())return;
    if(reloadDirectory)directory=null;
    root.innerHTML=fgPerformanceMarkup(null);
    try{
      const data=await load(subject,{directory,isCurrent:active,personalOnly,recover});
      if(active()){directory=data.team;root.innerHTML=fgPerformanceMarkup(data);}
    }catch{if(active())root.innerHTML='<p role="status">Não foi possível confirmar a pontuação de FG. Volte ao Checklist e tente novamente.</p>';}
  };
  const change=event=>{if(event.target.matches('[data-fg-subject]')){subjectUid=event.target.value;void refresh();}};
  const click=event=>{
    if(event.target.closest('[data-fg-refresh]'))void refresh({reloadDirectory:true,recover:true});
    if(event.target.closest('[data-fg-directory]')){personalOnly=false;void refresh({reloadDirectory:true});}
  };
  root.addEventListener('change',change);root.addEventListener('click',click);void refresh({recover:true});
  return()=>{disposed=true;generation++;root.removeEventListener('change',change);root.removeEventListener('click',click);root.replaceChildren();};
}
