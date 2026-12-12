import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime} from './date-format.js';
import {activityEditionKey,decemberSurveyReopening,isFunctionalSelfEvaluation,keepActivityScore,monthlyPendingTitle,OBLIGATION_LATE_POINTS} from '../communication/obligations.js';

import {creditActivityRuleIds,obligationScoreTopic,scoreActivityCard,scoredActivityCards,scoreEntryTopic} from './scoring-activity-links.js';
export {activityRuleId} from './scoring-activity-links.js';

export const rankingGroups = {EFETIVO:'Efetivos', RESIDENTE:'Residentes', SUBSTITUTO:'Substitutos'};
export const toRankedActivity=({kind,activityId,edition})=>({kind,id:activityId,
  ...(kind==='TRAINING'?{version:edition}:{cycle:edition})});

function pointsAt(rule,completedAt){
  if(!Array.isArray(rule?.revisions))return rule?.points;
  const at=Number.isFinite(completedAt)?completedAt:Date.parse(completedAt);
  for(let i=rule.revisions.length;i>=0;i--){
    const entry=i===rule.revisions.length?rule:rule.revisions[i];
    const time=entry.updatedAt;
    const start=time?.toMillis?.()??(typeof time==='number'?time:Date.parse(time));
    if(entry.baseline===true||start<=at)return entry.points;
  }
}

export function activityScorePoints(activity,status,rules,pendingCount,completedAt){
  if(status==='MONTHLY_PENDING')return (Number.isSafeInteger(pendingCount)&&pendingCount>0?pendingCount:0)*OBLIGATION_LATE_POINTS;
  if(status==='LATE'||status==='OVERDUE')return OBLIGATION_LATE_POINTS;
  if(isFunctionalSelfEvaluation(activity))return 1;
  for(const id of creditActivityRuleIds(activity)){
    const points=pointsAt(rules.get(id),completedAt);
    if(points!=null)return points;
  }
  return 1;
}

const pointsFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6});
export const pointLabel=points=>pointsFormat.format(points)+(Math.abs(points)===1?' ponto':' pontos');
export const activityScoreLabel=status=>({LATE:'Entregue após o prazo',OVERDUE:'Pendente após o prazo',COMPLETED:'Concluída',MONTHLY_PENDING:'Pendências no início do mês'})[status];

export function activityCreditKey({kind,activityId,edition}){
  // FB issues a single native acknowledgement per training, across versions.
  return JSON.stringify([kind,activityId,kind==='TRAINING'?null:edition]);
}

function monthlyActivityAfterSurveyCredits(row,credits){
  const confirmed=new Set(row.pendingSurveys.map(survey=>activityCreditKey({kind:'SURVEY',...survey})));
  for(const key of confirmed){
    const time=credits.get(key)?.earnedAt;
    if(!Number.isSafeInteger(time)||time<=0||time>row.deadlineAt)confirmed.delete(key);
  }
  const pendingCount=Math.max(0,row.pendingCount-confirmed.size);
  return {...row,pendingCount,title:monthlyPendingTitle(pendingCount)};
}

export function summarizeActivityScore(base,items,rules){
  const credits=new Map((base?.obligationCredits||[]).map(credit=>[activityCreditKey(credit),credit]));
  const activities=new Map();
  for(let row of items){
    // FF receipts and native survey awards can reach the ranking independently.
    if(row.status==='MONTHLY_PENDING'&&row.pendingSurveys?.length){
      row=monthlyActivityAfterSurveyCredits(row,credits);
      if(!row.pendingCount)continue;
    }
    const activity=toRankedActivity(row),key=activityEditionKey(activity);
    const credit=credits.get(activityCreditKey(row));
    const reopening=decemberSurveyReopening(activity,row.deadlineAt);
    const onTime=credit?.kind==='SURVEY'&&Number.isSafeInteger(credit.earnedAt)&&
      (reopening&&row.deadlineAt===reopening.dueAt?credit.earnedAt<=row.deadlineAt:credit.earnedAt<row.deadlineAt);
    const status=row.status==='OVERDUE'&&onTime?'COMPLETED':row.status;
    const completedAt=row.completedAt??(onTime?credit.earnedAt:row.completedAt);
    // The confirmed vaccination record supplies the single credit for this theme.
    if(row.kind==='SURVEY'&&row.activityId==='vaccination'&&status==='COMPLETED')continue;
    keepActivityScore(activities,key,{...row,status,completedAt,
      points:activityScorePoints(activity,status,rules,row.pendingCount,completedAt)});
  }
  const replacedCredits=new Set();
  let otherPoints=base?.total??0,activityPoints=0;
  for(const row of activities.values()){
    const key=activityCreditKey(row),credit=credits.get(key);
    if(credit&&(credit.kind==='SURVEY'||row.status!=='OVERDUE')){
      otherPoints-=credit.points;
      credits.delete(key);
      replacedCredits.add(key);
    }
    activityPoints+=row.points;
  }
  const total=Number((otherPoints+activityPoints).toFixed(6));
  return {total,otherPoints,activities,replacedCredits};
}

export function buildActivityRanking(people,performance,rules,contributionTotals=new Map()){
  return people.flatMap(person=>{
    const group=recipientCategory(person)?.id;
    if(!group||!Object.hasOwn(rankingGroups,group))return [];
    const snapshot=performance.get(person.uid);
    const base=snapshot?.institutionalGroup===person.institutionalGroup||
      (group==='EFETIVO'&&snapshot?.institutionalGroup===undefined)?snapshot:null;
    const rows=base&&!Array.isArray(base.obligationCredits)
      ?person.items.filter(row=>row.kind==='MONTHLY') : person.items;
    const summary=summarizeActivityScore(base,rows,rules);
    const contributionPoints=contributionTotals.get(person.uid)??0;
    summary.total=Number((summary.total+contributionPoints).toFixed(6));
    summary.contributionPoints=contributionPoints;
    summary.occurrencePoints=Number.isFinite(base?.occurrencePoints)?base.occurrencePoints:0;
    summary.performanceUpdatedAt=base?.updatedAt;
    if(group==='EFETIVO'&&!base)return [{...summary,uid:person.uid,name:person.name,group,total:null}];
    return [{...summary,uid:person.uid,name:person.name,group}];
  }).sort((a,b)=>(b.total??-Infinity)-(a.total??-Infinity)||a.name.localeCompare(b.name,'pt-BR'));
}

export function renderActivityRanking(rows,group,viewerUid='',canInspectAllActivityScores=false){
  const people=rows.filter(person=>person.group===group).sort((a,b)=>
    (Number.isFinite(b.total)?b.total:-Infinity)-(Number.isFinite(a.total)?a.total:-Infinity)||
    a.name.localeCompare(b.name,'pt-BR'));
  if(!people.length)return '<p>Nenhum integrante cadastrado neste grupo.</p>';
  return '<ol class="functional-activity-ranking" role="list" data-activity-group="'+esc(group)+'">'+people.map((person,index)=>{
    const confirmed=Number.isFinite(person.total);
    const points=confirmed?pointLabel(person.total):'Aguardando consolidação';
    const position=confirmed?(index+1)+'º':'—';
    const own=viewerUid!==''&&person.uid===viewerUid;
    const canOpen=own||canInspectAllActivityScores;
    const action=own?'. Consultar minhas atividades pontuadas':'. Consultar atividades pontuadas';
    const label=(confirmed?position+' lugar, ':'')+person.name+', '+points+(canOpen?action:'');
    const contents='<span class="functional-ranking-position" aria-hidden="true">'+position+'</span>'+
      '<span class="functional-ranking-name" data-member-name data-member-group="'+esc(group)+'">'+esc(person.name)+'</span>'+
      '<span class="'+(confirmed?'functional-ranking-points':'functional-ranking-pending')+'">'+esc(points)+'</span>';
    return canOpen
      ?'<li><button type="button" class="functional-ranking-member" data-fk-activity-person="'+esc(person.uid)+'" aria-label="'+esc(label)+'">'+contents+'</button></li>'
      :'<li><div class="functional-ranking-member" aria-label="'+esc(label)+'">'+contents+'</div></li>';
  }).join('')+'</ol>';
}


export function scoreHistoryTime(value){
  return (typeof value==='number'?value:Date.parse(value))||0;
}

export function renderScoreHistory(entries,renderEntry){
  const sorted=[...entries].sort((a,b)=>scoreHistoryTime(b.when)-scoreHistoryTime(a.when));
  if(!sorted.length)return '';
  const pageSize=20;
  const pages=[];
  for(let start=pageSize;start<sorted.length;start+=pageSize)
    pages.push('<template>'+sorted.slice(start,start+pageSize).map(renderEntry).join('')+'</template>');
  return '<ul data-score-history>'+sorted.slice(0,pageSize).map(renderEntry).join('')+'</ul>'+
    (pages.length?'<div data-score-pages>'+pages.join('')+
     '<button type="button" class="secondary-button" data-score-next>Ver mais lançamentos</button></div>':'');
}

export function showNextScorePage(button){
  const pages=button.parentElement;
  const page=pages.querySelector('template');
  if(!page)return;
  const list=pages.previousElementSibling;
  const first=page.content.firstElementChild;
  list.append(page.content);
  page.remove();
  if(first){
    first.tabIndex=-1;
    first.focus({preventScroll:true});
    first.scrollIntoView({block:'nearest'});
  }
  button.hidden=!pages.querySelector('template');
}

export function renderScoreTopic(theme,entries,html,index,{available=true}={}){
  const subtotal=entries.reduce((sum,entry)=>sum+entry.points,0);
  return '<section class="functional-performance-entries functional-score-topic-card" data-score-card-color="'+(index%6)+'">'+
    '<h4><button type="button" class="fk-topic-button" aria-expanded="false"><span>'+esc(theme)+'</span>'+
    '<strong>'+esc(available?pointLabel(Number(subtotal.toFixed(6))):'Aguardando dados')+'</strong></button></h4>'+
    '<div class="fk-topic-content" hidden>'+(html||(available?'<p>Nenhum lançamento neste cartão.</p>':'<p>O histórico deste cartão ainda não está disponível.</p>'))+'</div></section>';
}

export function toggleScoreTopic(button){
  const panel=button.parentElement.nextElementSibling;
  panel.hidden=!panel.hidden;
  button.setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden)button.scrollIntoView({block:'nearest'});
}

export function monthlyOccurrenceEntry(entry){
  return (entry?.points===8&&entry.label==='Ganho mensal por registros de ocorrências'||
    entry?.points===-4&&entry.label==='Débito mensal por registros de ocorrências')&&
    /^\d{4}-(?:0[1-9]|1[0-2])$/.test(entry.occurrenceMonth)&&
    Number.isSafeInteger(entry.occurrenceCount)&&entry.occurrenceCount>=(entry.points>0?2:0);
}

function renderMonthlyOccurrenceHistory(entries){
  const timeZone='America/Sao_Paulo';
  const monthKey=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit'}).format(new Date());
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{timeZone,year:'numeric',month:'long'});
  return renderScoreHistory(entries,entry=>entry.points<0?
    '<li><div><strong>Débito mensal por registros de ocorrências</strong><small>'+esc(monthLabel.format(new Date(entry.occurrenceMonth+'-10T12:00:00Z')))+'</small>'+
    '<p class="fk-occurrence-count"><strong>'+entry.occurrenceCount+'</strong> '+
    (entry.occurrenceCount===1?'ocorrência computada.':'ocorrências computadas.')+'</p>'+
    (entry.occurrenceCount<2?'<p class="fk-occurrence-requirement"><strong>Para recuperar seu crédito, é necessário registrar, no mínimo, duas ocorrências.</strong></p>':'')+
    '</div><strong class="functional-entry-points">−4 pontos</strong></li>':
    '<li><div><strong>GANHO MENSAL POR REGISTROS DE OCORRÊNCIAS</strong>'+
    (entry.occurrenceMonth===monthKey?'':'<small>'+esc(monthLabel.format(new Date(entry.occurrenceMonth+'-10T12:00:00Z')))+'</small>')+
    '<p>VOCÊ REALIZOU: '+entry.occurrenceCount+' OCORRÊNCIAS · '+entry.points+' pontos</p>'+
    '<p><strong>O SAHMT agradece sua colaboração na identificação de oportunidades de melhoria, contribuindo para o fortalecimento da cultura de segurança, da qualidade assistencial e da excelência em nosso trabalho.</strong></p>'+
    '<p>Juntos, construímos um serviço cada vez mais seguro, eficiente e comprometido com a melhoria contínua.</p></div></li>');
}

export function renderMonthlyOccurrenceCard(entries){
  if(!entries.length)return '';
  const latest=entries.reduce((month,entry)=>entry.occurrenceMonth>month?entry.occurrenceMonth:month,'');
  return renderScoreTopic(scoreActivityCard('OCCURRENCES'),entries.filter(entry=>entry.occurrenceMonth===latest),
    renderMonthlyOccurrenceHistory(entries),5);
}

function rankingEntrySource(source,entry){
  // Older published versions grouped these entries under Contribuições.
  if(source==='CONTRIBUTION'){
    if(/^Ajuste administrativo · /.test(entry.label))return 'ADMINISTRATIVE_ADJUSTMENT';
    if(/^Educação Continuada Institucional · EAD \d{4} · \d+\/\d+ participações/.test(entry.label))return 'CLINICAL_EDUCATION';
  }
  return scoreEntryTopic(source,entry);
}

export function renderRankingActivityDetails(person, sections=[], {available=true}={}){
  const grouped=new Map(),monthly=[];
  function add(source,name,when,points){
    if(!Number.isFinite(points)||!name)return;
    const theme=scoreActivityCard(source);
    if(!grouped.has(theme))grouped.set(theme,[]);
    grouped.get(theme).push({name,when,points});
  }
  for(const section of sections)for(const entry of section.entries??[]){
    if(section.source==='FC'&&monthlyOccurrenceEntry(entry))monthly.push(entry);
    else if(!(section.source==='FC'&&entry.label==='Registro de ocorrência')&&
      (!entry.credit||!person.replacedCredits.has(activityCreditKey(entry.credit))))
      add(rankingEntrySource(section.source,entry),entry.label,entry.when,entry.points);
  }
  for(const row of person.activities.values())add(obligationScoreTopic(row),row.title,row.completedAt??row.deadlineAt,row.points);
  const occurrenceTheme=scoreActivityCard('OCCURRENCES');
  const occurrenceCard=monthly.length?renderMonthlyOccurrenceCard(monthly):
    renderScoreTopic(occurrenceTheme,[],'',5,{available});
  const themes=new Set([...scoredActivityCards.filter(theme=>theme!==occurrenceTheme),...grouped.keys()]);
  return occurrenceCard+[...themes].map((theme,index)=>{
    const entries=grouped.get(theme)??[];
    return renderScoreTopic(theme,entries,renderScoreHistory(entries,entry=>{
        const date=typeof entry.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(entry.when)
          ?entry.when.split('-').reverse().join('/')+' · Horário indisponível'
          :entry.when?formatDisplayDateTime(entry.when):'';
        return '<li><div><strong>'+esc(entry.name)+'</strong><small>'+esc(date||'Data e hora indisponíveis')+
          '</small></div><strong class="functional-entry-points">'+esc(pointLabel(entry.points))+'</strong></li>';
    }),index,{available:available||entries.length>0});
  }).join('');
}
