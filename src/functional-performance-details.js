import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDate} from './date-format.js';
import {activityCreditKey} from './functional-activity-ranking.js';

const sourceLabels=Object.freeze({FB:'Gestão e treinamentos',FC:'Registros e indicadores',FE:'Pesquisas',
  FG:'Checklist diário',FJ:'Escala diária'});
const formatter=new Intl.NumberFormat('pt-BR',{signDisplay:'exceptZero',maximumFractionDigits:6});
const order=value=>typeof value==='number'?value:Date.parse(value)||0;

export function renderFunctionalPerformanceDetails(snapshot,replacedCredits=new Set(),{hasMore=false}={}){
  const sections=snapshot.sections.flatMap(({source,entries,complete})=>{
    if(!Object.hasOwn(sourceLabels,source)||!Array.isArray(entries))return [];
    const list=entries.filter(row=>Number.isFinite(row?.points)&&row.points!==0&&
      (!row.credit||!replacedCredits.has(activityCreditKey(row.credit)))).sort((a,b)=>order(b.when)-order(a.when));
    if(!list.length&&complete)return [];
    const items=list.map(row=>{
      const date=formatDisplayDate(row.when);
      const points=formatter.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      return '<li><div><strong>'+esc(row.label)+'</strong>'+
        (row.reference?'<span> · '+esc(row.reference)+'</span>':'')+
        (date?'<small>'+esc(date)+'</small>':'')+'</div><strong class="functional-entry-points">'+esc(points)+'</strong></li>';
    }).join('');
    return ['<section class="functional-score-topic-card" data-score-card-color="'+({FB:1,FC:0,FE:4,FG:2,FJ:3}[source]??5)+'" style="'+({FB:'background-color:#ebf8f0;border-color:#b8e2c9;border-left-color:#267c4c',FC:'background-color:#edf7ff;border-color:#bddcf4;border-left-color:#246b9a',FE:'background-color:#fff0f5;border-color:#efc2d3;border-left-color:#a34771',FG:'background-color:#fff5e9;border-color:#f2d5ae;border-left-color:#9c6029',FJ:'background-color:#f4efff;border-color:#d9c8f5;border-left-color:#7355a2'}[source]||'background-color:#edf9fa')+'"><h4>'+sourceLabels[source]+'</h4>'+
      (items?'<ul>'+items+'</ul>':'')+
      (!complete?'<p>Há lançamentos deste módulo aguardando conferência.</p>':'')+'</section>'];
  });
  return '<section class="functional-performance-entries"><h3>Atividades pontuadas</h3>'+
    (sections.length?sections.join(''):hasMore?'':'<p>Nenhum outro lançamento de pontos no período consolidado.</p>')+'</section>';
}
