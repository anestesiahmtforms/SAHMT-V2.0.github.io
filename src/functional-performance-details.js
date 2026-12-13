import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime, formatDisplayDate} from './date-format.js';
import {centralScoreVersion,activityCreditKey,activityScoreLabel,monthlyOccurrenceEntry,renderMonthlyOccurrenceCard,renderScoreHistory,renderScoreTopic} from './functional-activity-ranking.js';
import {obligationScoreTopic,scoreActivityCard,scoredActivityCards,scoreEntryTopic} from './scoring-activity-links.js';

const formatter=new Intl.NumberFormat('pt-BR',{signDisplay:'exceptZero',maximumFractionDigits:6});

const separateCards=['OCCURRENCES','MONTHLY','QUIZ','CLINICAL_EDUCATION','CONTRIBUTION','ADMINISTRATIVE_ADJUSTMENT'].map(scoreActivityCard);
const detailsCards=scoredActivityCards.filter(theme=>!separateCards.includes(theme));

export function renderFunctionalPerformanceDetails(snapshot,replacedCredits=new Set(),{
  available=true,topicContributions=[],obligations=[]
}={}){
  const monthly=[],grouped=new Map();
  function add(source,entries,complete=true){
    const theme=scoreActivityCard(source);
    const section=grouped.get(theme)??{entries:[],complete:true};
    section.entries.push(...entries);
    section.complete&&=complete;
    grouped.set(theme,section);
  }
  for(const section of snapshot.sections){
    if(!section.complete)add(section.source==='FC'?'INDICATORS':section.source,[],false);
    for(const entry of section.entries??[]){
      if(section.source==='FC'&&monthlyOccurrenceEntry(entry)){monthly.push(entry);continue;}
      const version=centralScoreVersion(section.source,entry);
      if(section.source==='FC'&&entry.label==='Registro de ocorrência'||!Number.isFinite(entry.points)||!entry.points&&!version||
         entry.credit&&replacedCredits.has(activityCreditKey(entry.credit)))continue;
      add(scoreEntryTopic(section.source,entry),[{...entry,centralVersion:version}]);
    }
  }
  for(const row of topicContributions)if(row.points)add(row.topic,[{...row,label:row.title}]);
  for(const row of obligations)add(obligationScoreTopic(row),[{...row,label:row.title,when:row.completedAt??row.deadlineAt}]);
  const themes=new Set([...detailsCards,...grouped.keys()]);
  const sections=[...themes].map((theme,index)=>{
    const {entries:list,complete}=grouped.get(theme)??{entries:[],complete:true};
    const items=renderScoreHistory(list,row=>{
      const date=typeof row.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.when)
        ?formatDisplayDate(row.when)+' · Horário indisponível':formatDisplayDateTime(row.when);
      const points=formatter.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      return '<li><div><strong>'+esc(row.label)+'</strong>'+
        (row.reference?'<span> · '+esc(row.reference)+'</span>':'')+
        (row.status?'<span> · '+esc(activityScoreLabel(row.status)??'')+'</span>':'')+
        (date||row.centralVersion?'<small>'+esc([date,row.centralVersion].filter(Boolean).join(' · '))+'</small>':'')+'</div><strong class="functional-entry-points">'+esc(points)+'</strong></li>';
    });
    return renderScoreTopic(theme,list,items+
      (!complete?'<p>Há lançamentos deste módulo aguardando conferência.</p>':''),
      index,{available:available||list.length>0});
  });
  sections.unshift(monthly.length?renderMonthlyOccurrenceCard(monthly):
    renderScoreTopic(scoreActivityCard('OCCURRENCES'),[],'',5,{available}));
  return '<section class="functional-performance-entries"><h3>Atividades pontuadas</h3>'+sections.join('')+'</section>';
}
