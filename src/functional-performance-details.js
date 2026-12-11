import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime, formatDisplayDate} from './date-format.js';
import {activityCreditKey,monthlyOccurrenceEntry,renderMonthlyOccurrenceHistory,renderScoreHistory,renderScoreTopic} from './functional-activity-ranking.js';
import {occurrenceActivityEntry,scoreActivityCard} from './scoring-activity-links.js';

const sourceLabels=Object.freeze({OCCURRENCE_ANALYSIS:scoreActivityCard('OCCURRENCE_ANALYSIS'),FB:'Gestão e treinamentos',FC:'Registros e indicadores',FE:'Pesquisas',
  FG:'Checklist diário',FJ:'Escala diária'});
const formatter=new Intl.NumberFormat('pt-BR',{signDisplay:'exceptZero',maximumFractionDigits:6});

export function renderFunctionalPerformanceDetails(snapshot,replacedCredits=new Set(),{hasMore=false,occurrenceContributions=[]}={}){
  const monthly=[],occurrenceEntries=occurrenceContributions.map(row=>({...row,label:row.title}));
  const combined=snapshot.sections.map(section=>{
    if(section.source!=='FC'||!Array.isArray(section.entries))return section;
    const entries=section.entries.filter(row=>{
      if(monthlyOccurrenceEntry(row))monthly.push(row);
      else if(occurrenceActivityEntry(section.source,row?.label))occurrenceEntries.push(row);
      else return row?.label!=='Registro de ocorrência';
      return false;
    });
    return {...section,entries};
  });
  if(occurrenceEntries.length)combined.push({source:'OCCURRENCE_ANALYSIS',entries:occurrenceEntries,complete:true});
  const sections=combined.flatMap(({source,entries,complete})=>{
    if(!Object.hasOwn(sourceLabels,source)||!Array.isArray(entries))return [];
    const list=entries.filter(row=>Number.isFinite(row?.points)&&(source==='OCCURRENCE_ANALYSIS'||row.points!==0)&&
      (!row.credit||!replacedCredits.has(activityCreditKey(row.credit))));
    if(!list.length&&complete)return [];
    const items=renderScoreHistory(list,row=>{
      const date=typeof row.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.when)
        ?formatDisplayDate(row.when)+' · Horário indisponível':formatDisplayDateTime(row.when);
      const points=formatter.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      return '<li><div><strong>'+esc(row.label)+'</strong>'+
        (row.reference?'<span> · '+esc(row.reference)+'</span>':'')+
        (date?'<small>'+esc(date)+'</small>':'')+'</div><strong class="functional-entry-points">'+esc(points)+'</strong></li>';
    });
    return [renderScoreTopic(sourceLabels[source],list,items+
      (!complete?'<p>Há lançamentos deste módulo aguardando conferência.</p>':''),
      {OCCURRENCE_ANALYSIS:5,FB:1,FC:0,FE:4,FG:2,FJ:3}[source]??5)];
  });
  if(monthly.length)sections.unshift(renderScoreTopic(scoreActivityCard('OCCURRENCES'),monthly,renderMonthlyOccurrenceHistory(monthly),5));
  return '<section class="functional-performance-entries"><h3>Atividades pontuadas</h3>'+
    (sections.length?sections.join(''):hasMore?'':'<p>Nenhum outro lançamento de pontos no período consolidado.</p>')+'</section>';
}
