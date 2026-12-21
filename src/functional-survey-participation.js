import {formatDisplayDateTime} from './date-format.js';

export const surveyLabels=Object.freeze({
 professionalRegistration:'Cadastro Profissional',
 epidemiological:'Cadastro Epidemiológico',
 vaccination:'Meu Histórico Vacinal',
 climate:'Pesquisa de Clima Organizacional',
 stress:'Avaliação de Estresse e Fadiga'
});
const statuses={complete:'Completo',incomplete:'Incompleto',unanswered:'Não realizado'};

export function participationDetails(receipt){
 const state=Object.hasOwn(statuses,receipt?.status)?receipt.status:'unknown';
 const cycle=/^\d{4}$/.test(String(receipt?.cycle))?String(receipt.cycle):'';
 const completed=['complete','incomplete'].includes(state);
 const date=completed&&receipt?.completedAt?formatDisplayDateTime(receipt.completedAt,{seconds:true}):'';
 return {state,cycle,date,label:statuses[state]||'Status indisponível'};
}

// Read only when the authorized person opens Pesquisas. The score history
// is separate and stays on screen even when a receipt is missing or paused.
export async function showSurveyParticipation(host,{allowed,read,current}){
 if(!current()||host.dataset.rendered)return;
 const keys=Object.keys(surveyLabels).filter(allowed);
 if(!keys.length)return;
 host.dataset.rendered='true';
 host.setAttribute('aria-label','Participação nas pesquisas');
 host.setAttribute('role','group');
 host.innerHTML=keys.map(key=>'<details class="fk-survey-receipt" data-survey-receipt="'+key+'">'+
  '<summary><span>'+surveyLabels[key]+'</span><strong role="status">Consultando…</strong></summary>'+
  '<div data-receipt-summary></div></details>').join('');
 await Promise.all(keys.map(async key=>{
  const row=host.querySelector('[data-survey-receipt="'+key+'"]');
  const valid=()=>current()&&allowed(key)&&host.contains(row);
  if(!valid())return;
  let receipt;
  try{receipt=await read(key,valid);}catch{/* One unavailable source leaves the others intact. */}
  if(!valid())return;
  const {state,cycle,date,label}=participationDetails(receipt);
  row.dataset.state=state;
  row.querySelector('strong').textContent=label;
  const description=[cycle?'Ciclo '+cycle:''];
  if(state==='complete'||state==='incomplete')description.push(date?'Realizado em '+date:'Data e hora indisponíveis');
  if(state==='incomplete')description.push('Comprovante pendente');
  if(state==='unknown')description.push('Não foi possível confirmar a participação. Feche e reabra Pesquisas para tentar novamente.');
  row.querySelector('[data-receipt-summary]').textContent=description.filter(Boolean).join(' · ')||'Sem registro de conclusão.';
 }));
}
