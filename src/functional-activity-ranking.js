import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {activityEditionKey,keepActivityScore,OBLIGATION_LATE_POINTS} from '../communication/obligations.js';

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
    const onTime=credit?.kind==='SURVEY'&&Number.isSafeInteger(credit.earnedAt)&&credit.earnedAt<row.deadlineAt;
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
    if(group==='EFETIVO'&&!base)return [{...summary,name:person.name,group,total:null}];
    if(base&&!Array.isArray(base.obligationCredits)){
      return [{...summary,name:person.name,group,total:Number((base.total+contributionPoints).toFixed(2)),otherPoints:base.total,activities:new Map()}];
    }
    return [{...summary,name:person.name,group}];
  }).sort((a,b)=>(b.total??-Infinity)-(a.total??-Infinity)||a.name.localeCompare(b.name,'pt-BR'));
}

export function renderActivityRanking(rows,group){
  const people=rows.filter(person=>person.group===group);
  if(!people.length)return '<p>Nenhum integrante cadastrado neste grupo.</p>';
  let previous,rank;
  return people.map((person,index)=>{
    const points=person.total;
    if(previous!==points)rank=index+1;
    previous=points;
    const label=points===null?'Aguardando consolidação':pointLabel(points);
    const position=points===null?'':rank+'º · ';
    const items=[...(person.occurrencePoints?[pointLabel(person.occurrencePoints)+' em registros de ocorrências']:[]),
      ...(points!==null&&(group==='EFETIVO'||person.otherPoints!==person.occurrencePoints)?
        [pointLabel(person.otherPoints-(person.occurrencePoints??0))+' em outras atividades']:[]),
      ...(person.contributionPoints?[pointLabel(person.contributionPoints)+' em Contribuições da Equipe']:[]),
      ...[...person.activities.values()].map(row=>row.title+' · '+(row.kind==='TRAINING'?'Versão ':'')+row.edition+
        ' · '+activityScoreLabel(row.status)+' · '+pointLabel(row.points))];
    return '<details><summary><strong>'+position+esc(person.name)+'</strong> · '+label+'</summary>'+
      (items.length?'<ul>'+items.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':'<p>Nenhuma atividade pontuada.</p>')+'</details>';
  }).join('');
}
