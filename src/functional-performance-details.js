import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime, formatDisplayDate} from './date-format.js';
import {activityCreditKey,activityScoreLabel,monthlyOccurrenceEntry,renderMonthlyOccurrenceCard,renderScoreHistory,renderScoreTopic} from './functional-activity-ranking.js';
import {obligationScoreTopic,scoreActivityCard,scoreEntryTopic} from './scoring-activity-links.js';

const formatter=new Intl.NumberFormat('pt-BR',{signDisplay:'exceptZero',maximumFractionDigits:6});

export function renderFunctionalPerformanceDetails(snapshot,replacedCredits=new Set(),{hasMore=false,topicContributions=[],obligations=[]}={}){
  const monthly=[],grouped=new Map();
  function add(source,entries,complete=true){
    const section=grouped.get(source)??{source,entries:[],complete:true};
    section.entries.push(...entries);
    section.complete&&=complete;
    grouped.set(source,section);
  }
  for(const section of snapshot.sections){
    if(!section.complete)add(section.source==='FC'?'INDICATORS':section.source,[],false);
    for(const entry of section.entries??[]){
      if(section.source==='FC'&&monthlyOccurrenceEntry(entry)){monthly.push(entry);continue;}
      if(section.source==='FC'&&entry.label==='Registro de ocorrência'||!Number.isFinite(entry.points)||!entry.points||
         entry.credit&&replacedCredits.has(activityCreditKey(entry.credit)))continue;
      add(scoreEntryTopic(section.source,entry),[entry]);
    }
  }
  for(const row of topicContributions)if(row.points)add(row.topic,[{...row,label:row.title}]);
  for(const row of obligations)add(obligationScoreTopic(row),[{...row,label:row.title,when:row.completedAt??row.deadlineAt}]);
  const sections=[...grouped.values()].map(({source,entries:list,complete},index)=>{
    const items=renderScoreHistory(list,row=>{
      const date=typeof row.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.when)
        ?formatDisplayDate(row.when)+' · Horário indisponível':formatDisplayDateTime(row.when);
      const points=formatter.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      return '<li><div><strong>'+esc(row.label)+'</strong>'+
        (row.reference?'<span> · '+esc(row.reference)+'</span>':'')+
        (row.status?'<span> · '+esc(activityScoreLabel(row.status)??'')+'</span>':'')+
        (date?'<small>'+esc(date)+'</small>':'')+'</div><strong class="functional-entry-points">'+esc(points)+'</strong></li>';
    });
    return renderScoreTopic(scoreActivityCard(source),list,items+
      (!complete?'<p>Há lançamentos deste módulo aguardando conferência.</p>':''),
      index);
  });
  if(monthly.length)sections.unshift(renderMonthlyOccurrenceCard(monthly));
  return '<section class="functional-performance-entries"><h3>Atividades pontuadas</h3>'+
    (sections.length?sections.join(''):hasMore?'':'<p>Nenhum outro lançamento de pontos no período consolidado.</p>')+'</section>';
}
