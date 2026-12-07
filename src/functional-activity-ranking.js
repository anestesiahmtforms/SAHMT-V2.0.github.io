import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime} from './date-format.js';
import {activityEditionKey,decemberSurveyReopening,keepActivityScore,OBLIGATION_LATE_POINTS} from '../communication/obligations.js';

export const rankingGroups = {EFETIVO:'Efetivos', RESIDENTE:'Residentes', SUBSTITUTO:'Substitutos'};
export const activityRuleId=activity=>activity.kind+'-'+encodeURIComponent(activity.id);
export const toRankedActivity=({kind,activityId,edition})=>({kind,id:activityId,
  ...(kind==='TRAINING'?{version:edition}:{cycle:edition})});

export const activityScorePoints=(activity,status,rules)=>
  status==='LATE'||status==='OVERDUE'?OBLIGATION_LATE_POINTS:rules.get(activityRuleId(activity))?.points??rules.get(activity.kind)?.points??1;

const pointsFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
export const pointLabel=points=>pointsFormat.format(points)+(Math.abs(points)===1?' ponto':' pontos');
export const activityScoreLabel=status=>({LATE:'Entregue após o prazo',OVERDUE:'Pendente após o prazo',COMPLETED:'Concluída'})[status];

export function activityCreditKey({kind,activityId,edition}){
  // FB issues a single native acknowledgement per training, across versions.
  return JSON.stringify([kind,activityId,kind==='TRAINING'?null:edition]);
}

export function summarizeActivityScore(base,items,rules){
  const credits=new Map((base?.obligationCredits||[]).map(credit=>[activityCreditKey(credit),credit]));
  const activities=new Map();
  for(const row of items){
    const activity=toRankedActivity(row),key=activityEditionKey(activity);
    const credit=credits.get(activityCreditKey(row));
    const reopening=decemberSurveyReopening(activity,row.deadlineAt);
    const onTime=credit?.kind==='SURVEY'&&Number.isSafeInteger(credit.earnedAt)&&
      (reopening&&row.deadlineAt===reopening.dueAt?credit.earnedAt<=row.deadlineAt:credit.earnedAt<row.deadlineAt);
    const status=row.status==='OVERDUE'&&onTime?'COMPLETED':row.status;
    keepActivityScore(activities,key,{...row,status,points:activityScorePoints(activity,status,rules),
      ...(row.completedAt===null&&onTime?{completedAt:credit.earnedAt}:{})});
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
  const total=Number((otherPoints+activityPoints).toFixed(2));
  return {total,otherPoints,activities,replacedCredits};
}

export function buildActivityRanking(people,performance,rules,contributionTotals=new Map()){
  return people.flatMap(person=>{
    const group=recipientCategory(person)?.id;
    if(!group||!Object.hasOwn(rankingGroups,group))return [];
    const snapshot=performance.get(person.uid);
    const base=snapshot?.institutionalGroup===person.institutionalGroup||
      (group==='EFETIVO'&&snapshot?.institutionalGroup===undefined)?snapshot:null;
    const summary=summarizeActivityScore(base,person.items,rules);
    const contributionPoints=contributionTotals.get(person.uid)??0;
    summary.total=Number((summary.total+contributionPoints).toFixed(2));
    summary.contributionPoints=contributionPoints;
    summary.occurrencePoints=Number.isFinite(base?.occurrencePoints)?base.occurrencePoints:0;
    summary.performanceUpdatedAt=base?.updatedAt;
    if(group==='EFETIVO'&&!base)return [{...summary,uid:person.uid,name:person.name,group,total:null}];
    if(base&&!Array.isArray(base.obligationCredits)){
      return [{...summary,uid:person.uid,name:person.name,group,total:Number((base.total+contributionPoints).toFixed(2)),otherPoints:base.total,activities:new Map()}];
    }
    return [{...summary,uid:person.uid,name:person.name,group}];
  }).sort((a,b)=>(b.total??-Infinity)-(a.total??-Infinity)||a.name.localeCompare(b.name,'pt-BR'));
}

export function renderActivityDirectory(rows,group){
  const people=rows.filter(person=>person.group===group).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  if(!people.length)return '<p>Nenhum integrante cadastrado neste grupo.</p>';
  const palettes={
    EFETIVO:{label:'Efetivos',background:'#eaf4ff',border:'#99c7f2',accent:'#19598c'},
    RESIDENTE:{label:'Residentes',background:'#eaf8ef',border:'#9cd7ae',accent:'#226a40'},
    SUBSTITUTO:{label:'Substitutos',background:'#fff7d9',border:'#ecd17c',accent:'#816007'}
  };
  const palette=palettes[group];
  const style='background-color:'+palette.background+';border:2px solid '+palette.border+';border-left:6px solid '+palette.accent+';color:#223547;';
  return '<section class="functional-group-card" data-activity-group="'+esc(group)+'" style="'+style+'">'+
    '<h4 class="functional-group-card-title">'+esc(palette.label)+'</h4>'+
    '<ul class="functional-activity-cards functional-activity-directory">'+people.map(person=>
    '<li><button type="button" class="functional-activity-person-name" data-member-name data-member-group="'+esc(group)+'" data-fk-activity-person="'+esc(person.uid)+'" aria-label="'+
    esc('Consultar atividades pontuadas de '+person.name)+'">'+esc(person.name)+'</button></li>').join('')+'</ul></section>';
}

export function renderActivityRanking(rows,group){
  const people=rows.filter(person=>person.group===group);
  if(!people.length)return '<p>Nenhum integrante cadastrado neste grupo.</p>';
  return '<ol class="functional-activity-cards">'+people.map((person,index)=>{
    const points=person.total===null?'<span>Aguardando consolidação</span>':
      '<button type="button" data-fk-activity-person="'+esc(person.uid)+'" aria-label="'+
      esc('Ver atividades de '+person.name+' · '+pointLabel(person.total))+'">'+esc(pointLabel(person.total))+'</button>';
    return '<li'+(index<5&&person.total!==null?' class="functional-activity-featured"':'')+'>'+
      '<strong data-member-name data-member-group="'+esc(group)+'">'+esc(person.name)+'</strong>'+points+'</li>';
  }).join('')+'</ol>';
}

const activityThemes={TRAINING:'Educação Continuada',SURVEY:'Pesquisas',FB:'Gestão e Educação Continuada',
  FC:'Registros e Indicadores',FE:'Pesquisas',FG:'Checklist Diário',FJ:'Escala',CONTRIBUTION:'Contribuições da Equipe'};

const activityCardColors=[
  ['#edf7ff','#bddcf4','#246b9a'],
  ['#ebf8f0','#b8e2c9','#267c4c'],
  ['#fff5e9','#f2d5ae','#9c6029'],
  ['#f4efff','#d9c8f5','#7355a2'],
  ['#fff0f5','#efc2d3','#a34771'],
  ['#edf9fa','#bde5e8','#277b84']
];
const activityCardStyle=index=>{
  const [background,border,accent]=activityCardColors[index%activityCardColors.length];
  return 'background-color:'+background+';border:1px solid '+border+';border-left:4px solid '+accent+';border-radius:14px;padding:14px 16px;margin:12px 0;color:#263747;';
};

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
      add(entry.credit?.kind??section.source,entry.label,entry.when,entry.points);
  }
  for(const row of person.activities.values())add(row.kind,row.title,row.completedAt??row.deadlineAt,row.points);
  if(!grouped.size)return '<p>Nenhuma atividade pontuada disponível.</p>';
  return [...grouped].map(([theme,entries],index)=>'<section class="functional-performance-entries functional-score-topic-card" data-score-card-color="'+(index%6)+'" style="'+activityCardStyle(index)+'"><h4>'+esc(theme)+'</h4><ul>'+
    entries.sort((a,b)=>(Number(b.when)||Date.parse(b.when)||0)-(Number(a.when)||Date.parse(a.when)||0)).map(entry=>{
      const date=typeof entry.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(entry.when)
        ?entry.when.split('-').reverse().join('/')+' · Horário indisponível'
        :entry.when?formatDisplayDateTime(entry.when):'';
      return '<li><div><strong>'+esc(entry.name)+'</strong><small>'+esc(date||'Data e hora indisponíveis')+
        '</small></div><strong class="functional-entry-points">'+esc(pointLabel(entry.points))+'</strong></li>';
    }).join('')+'</ul></section>').join('');
}
