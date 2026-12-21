import {centralScoreVersion,activityCreditKey,monthlyOccurrenceEntry,renderMonthlyOccurrenceCard,renderScoreTopic} from './functional-activity-ranking.js';
import {obligationScoreTopic,scoreActivityCard,scoredActivityCards,scoreEntryTopic} from './scoring-activity-links.js';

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
    return renderScoreTopic(theme,list,null,index,{
      available:available||list.length>0,
      note:complete?'':'<p>Há lançamentos deste módulo aguardando conferência.</p>'
    });
  });
  sections.unshift(monthly.length?renderMonthlyOccurrenceCard(monthly):
    renderScoreTopic(scoreActivityCard('OCCURRENCES'),[],'',5,{available}));
  return '<section class="functional-performance-entries"><h3>Atividades pontuadas</h3>'+sections.join('')+'</section>';
}
