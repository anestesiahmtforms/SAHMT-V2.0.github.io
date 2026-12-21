import {formatDisplayDateTime} from './date-format.js';

export const surveyLabels=Object.freeze({
 professionalRegistration:'Cadastro Profissional',
 epidemiological:'Cadastro Epidemiológico',
 vaccination:'Meu Histórico Vacinal',
 climate:'Pesquisa de Clima Organizacional',
 stress:'Avaliação de Estresse e Fadiga'
});
const statuses={complete:'Completo',incomplete:'Incompleto',unanswered:'Não realizado'};

// Older score statements predate the stable activity and central rule IDs.
const legacyLabels=new Map([
 ...Object.entries(surveyLabels).map(([key,label])=>[label,key]),
 ['Cadastro Profissional - SAHMT','professionalRegistration'],
 ['Comprovante do Cadastro Profissional','professionalRegistration'],
 ['Cadastro Epidemiológico SAHMT','epidemiological'],
 ['Comprovante do Histórico Vacinal','vaccination']
]);
const ruleKeys=new Map([
 ['professional-proof','professionalRegistration'],['vaccination-history','vaccination'],
 ['vaccination-proof','vaccination'],['participation-climate','climate'],
 ['participation-epidemiological','epidemiological'],['participation-stress','stress']
]);
export function surveyScoreKey(row){
 const id=row.credit?.kind==='SURVEY'?row.credit.activityId:row.kind==='SURVEY'?row.activityId:null;
 if(id==='professional')return 'professionalRegistration';
 if(Object.hasOwn(surveyLabels,id))return id;
 return ruleKeys.get(row.ruleId)||legacyLabels.get(row.label??row.title);
}

export function participationDetails(receipt){
 const state=Object.hasOwn(statuses,receipt?.status)?receipt.status:'unknown';
 const cycle=/^\d{4}$/.test(String(receipt?.cycle))?String(receipt.cycle):'';
 const completed=['complete','incomplete'].includes(state);
 const date=completed&&receipt?.completedAt?formatDisplayDateTime(receipt.completedAt,{seconds:true}):'';
 return {state,cycle,date,label:statuses[state]||'Status indisponível'};
}

// Read only when the authorized person opens Pesquisas. The score history
// is separate and stays on screen even when a receipt is missing or paused.
export async function showSurveyParticipation(host,{allowed,read,current,administrator=false}){
 if(!current()||host.dataset.rendered)return;
 const historyFor=key=>host.parentElement?.querySelector('template[data-survey-history="'+key+'"]');
 const keys=Object.keys(surveyLabels).filter(key=>allowed(key)||administrator||historyFor(key));
 if(!keys.length){
  if(!host.parentElement?.querySelector('[data-score-history]'))host.textContent=host.dataset.available==='false'
   ?'O histórico deste cartão ainda não está disponível.':'Nenhum lançamento neste cartão.';
  return;
 }
 host.dataset.rendered='true';
 host.setAttribute('aria-label','Participação nas pesquisas');
 host.setAttribute('role','group');
 host.innerHTML=keys.map(key=>{
  const history=historyFor(key);
  const live=allowed(key);
  const state=live?'loading':history?.dataset.state||'unknown';
  const label=live?'Consultando…':history?.dataset.label||(host.dataset.available==='false'?'Indisponível':'Sem lançamento');
  const points=history?'<small>'+history.dataset.points+'</small>':'';
  return '<details class="fk-activity-receipt fk-survey-receipt" data-survey-receipt="'+key+'" data-state="'+state+'">'+
   '<summary><span>'+surveyLabels[key]+'</span><span class="fk-receipt-status"><strong role="status">'+label+'</strong>'+points+'</span></summary>'+
   (live?'<div data-receipt-summary></div>':history?'':'<div data-receipt-summary>Não foi possível confirmar a participação.</div>')+'</details>';
 }).join('');
 await Promise.all(keys.map(async key=>{
  const row=host.querySelector('[data-survey-receipt="'+key+'"]');
  const history=historyFor(key);
  if(history)row.append(history.content.cloneNode(true));
  if(!allowed(key))return;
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
