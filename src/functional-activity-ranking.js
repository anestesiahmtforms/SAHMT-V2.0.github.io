import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime} from './date-format.js';
import {activityEditionKey,decemberSurveyReopening,isFunctionalSelfEvaluation,keepActivityScore,monthlyPendingTitle,OBLIGATION_LATE_POINTS} from '../communication/obligations.js';

export const rankingGroups = {EFETIVO:'Efetivos', RESIDENTE:'Residentes', SUBSTITUTO:'Substitutos'};
export const activityRuleId=activity=>activity.kind+'-'+encodeURIComponent(activity.id);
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
  return pointsAt(rules.get(activityRuleId(activity)),completedAt)??pointsAt(rules.get(activity.kind),completedAt)??1;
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

const activityThemes={MONTHLY:'Atividades obrigatórias',TRAINING:'Treinamentos obrigatórios',SURVEY:'Pesquisas',FB:'Gestão e treinamentos',CLINICAL_EDUCATION:'Educação Continuada',
  FC:'Registros e Indicadores',FE:'Pesquisas',FG:'Checklist Diário',FJ:'Escala',CONTRIBUTION:'Contribuições da Equipe'};

export function renderScoreTopic(theme,entries,html,index){
  const subtotal=entries.reduce((sum,entry)=>sum+entry.points,0);
  return '<section class="functional-performance-entries functional-score-topic-card" data-score-card-color="'+(index%6)+'">'+
    '<h4><button type="button" class="fk-topic-button" aria-expanded="false"><span>'+esc(theme)+'</span>'+
    '<strong>'+esc(pointLabel(Number(subtotal.toFixed(6))))+'</strong></button></h4>'+
    '<div class="fk-topic-content" hidden>'+html+'</div></section>';
}

export function toggleScoreTopic(button){
  const panel=button.parentElement.nextElementSibling;
  panel.hidden=!panel.hidden;
  button.setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden)button.scrollIntoView({block:'nearest'});
}

export function renderRankingActivityDetails(person, sections=[]){
  const grouped=new Map();
  function add(source,name,when,points){
    if(!Number.isFinite(points)||!name)return;
    const theme=activityThemes[source]??'Outras atividades';
    if(!grouped.has(theme))grouped.set(theme,[]);
    grouped.get(theme).push({name,when,points});
  }
  for(const section of sections)for(const entry of section.entries??[]){
    if(!entry.credit||!person.replacedCredits.has(activityCreditKey(entry.credit)))
      // Older gateways returned annual EAD credits without a separate source.
      add(section.source==='CONTRIBUTION'&&/^Educação Continuada Institucional · EAD \d{4} · \d+\/\d+ participações/.test(entry.label)
        ?'CLINICAL_EDUCATION':entry.credit?.kind??section.source,entry.label,entry.when,entry.points);
  }
  for(const row of person.activities.values())add(row.kind,row.title,row.completedAt??row.deadlineAt,row.points);
  if(!grouped.size)return '<p>Nenhuma atividade pontuada disponível.</p>';
  return [...grouped].map(([theme,entries],index)=>renderScoreTopic(theme,entries,'<ul>'+
    entries.sort((a,b)=>(Number(b.when)||Date.parse(b.when)||0)-(Number(a.when)||Date.parse(a.when)||0)).map(entry=>{
      const date=typeof entry.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(entry.when)
        ?entry.when.split('-').reverse().join('/')+' · Horário indisponível'
        :entry.when?formatDisplayDateTime(entry.when):'';
      return '<li><div><strong>'+esc(entry.name)+'</strong><small>'+esc(date||'Data e hora indisponíveis')+
        '</small></div><strong class="functional-entry-points">'+esc(pointLabel(entry.points))+'</strong></li>';
    }).join('')+'</ul>',index)).join('');
}
