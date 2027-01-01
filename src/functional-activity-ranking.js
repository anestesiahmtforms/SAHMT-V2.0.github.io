import {functionalOnly,participation,afterReset,canSeeActivityScore,privateActivityScore,voluntaryParticipant} from './activity-eligibility.js';
import {recipientCategory} from './communication-recipient-directory.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDate,formatDisplayDateTime} from './date-format.js';
import {surveyScoreKey} from './functional-survey-participation.js';
import {activityEditionKey,decemberSurveyReopening,isFunctionalSelfEvaluation,keepActivityScore,monthlyPendingTitle} from '../communication/obligations.js';

import {creditActivityRuleIds,obligationScoreTopic,scoreActivityCard,scoredActivityCards,scoreEntryTopic} from './scoring-activity-links.js';
export {activityRuleId} from './scoring-activity-links.js';

export const rankingGroups = {EFETIVO:'Efetivos', RESIDENTE:'Residentes', SUBSTITUTO:'Substitutos'};
export const toRankedActivity=({kind,activityId,edition})=>({kind,id:activityId,
  ...(kind==='TRAINING'?{version:edition}:{cycle:edition})});

const legacyLatePoints=-1;
const ruleTime=value=>value?.toMillis?.()??(typeof value==='number'?value:Date.parse(value));

function revisionAt(rule,at,strict){
  if(!rule)return;
  if(!strict&&!Array.isArray(rule.revisions))return rule;
  if(strict&&rule.revisions!==undefined&&!Array.isArray(rule.revisions))throw Error('FK_OBLIGATION_RULE_INVALID');
  const entries=[...(rule.revisions??[]),rule];
  let applied,previous;
  for(const entry of entries){
    const start=ruleTime(entry?.updatedAt);
    if(strict&&(!Number.isSafeInteger(start)||start<=0||!Number.isInteger(entry.points)||entry.points<0||entry.points>1000||
        !Number.isSafeInteger(entry.version)||entry.version<1||
        previous&&(start<ruleTime(previous.updatedAt)||entry.version!==previous.version+1||entry.baseline===true)))
      throw Error('FK_OBLIGATION_RULE_INVALID');
    if(entry.baseline===true||start<=at)applied=entry;
    previous=entry;
  }
  return applied;
}

function obligationDecision(activity,row,rules,from){
  const monthly=row.status==='MONTHLY_PENDING';
  const debit=monthly||row.status==='LATE'||row.status==='OVERDUE';
  const at=debit?row.deadlineAt:row.completedAt;
  const count=monthly?row.pendingCount:1;
  if(from!=null&&(!Number.isSafeInteger(from)||from<=0||!Number.isSafeInteger(at)||at<=0||
    !Number.isSafeInteger(count)||count<1||!debit&&row.status!=='COMPLETED'))throw Error('FK_OBLIGATION_EVIDENCE_REQUIRED');
  const active=from!=null&&at>=from;
  const self=isFunctionalSelfEvaluation(activity);
  if(!active&&debit)return {points:(Number.isSafeInteger(count)&&count>0?count:0)*legacyLatePoints};
  if(!active&&self)return {points:1};
  const ids=monthly?['obligation-monthly']:debit?['obligation-late']:self?['obligation-self']:creditActivityRuleIds(activity);
  for(const id of ids){
    const selected=revisionAt(rules.get(id),at,active);
    if(selected?.points==null)continue;
    if(!active)return {points:selected.points};
    return {points:selected.points===0?0:(debit?-count:1)*selected.points,
      ruleId:id,ruleVersion:selected.version,centralVersion:'Central · versão '+selected.version};
  }
  if(active)throw Error('FK_OBLIGATION_RULE_REQUIRED');
  return {points:1};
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

export function summarizeActivityScore(base,items,rules,from=base?.centralScoringFrom){
  const credits=new Map((base?.obligationCredits||[]).map(credit=>[activityCreditKey(credit),credit]));
  const activities=new Map();
  for(let row of items){
    if(row.status==='CANCELLED')continue;
    // FF receipts and native survey awards can reach the ranking independently.
    if(row.status==='MONTHLY_PENDING'&&row.pendingSurveys?.length){
      row=monthlyActivityAfterSurveyCredits(row,credits);
      if(!row.pendingCount)continue;
    }
    const activity=toRankedActivity(row),key=activityEditionKey(activity);
    const credit=credits.get(activityCreditKey(row));
    const reopening=decemberSurveyReopening(activity,row.deadlineAt);
    const onTime=credit?.kind==='SURVEY'&&Number.isSafeInteger(credit.earnedAt)&&
      (reopening?credit.earnedAt<=row.deadlineAt:credit.earnedAt<row.deadlineAt);
    const status=row.status==='OVERDUE'&&onTime?'COMPLETED':row.status;
    const completedAt=row.completedAt??(onTime?credit.earnedAt:row.completedAt);
    // The confirmed vaccination record supplies the single credit for this theme.
    if(row.kind==='SURVEY'&&row.activityId==='vaccination'&&status==='COMPLETED')continue;
    keepActivityScore(activities,key,{...row,status,completedAt,
      ...obligationDecision(activity,{...row,status,completedAt},rules,from)});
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

export function buildActivityRanking(people,performance,rules,contributionTotals=new Map(),from,policy){
  return people.flatMap(person=>{
    if(functionalOnly(person.uid,policy))return [];
    const group=recipientCategory(person)?.id;
    if(!group||!Object.hasOwn(rankingGroups,group))return [];
    const snapshot=performance.get(person.uid);
    const base=snapshot?.institutionalGroup===person.institutionalGroup||
      (group==='EFETIVO'&&snapshot?.institutionalGroup===undefined)?snapshot:null;
    const rows=base&&!Array.isArray(base.obligationCredits)
      ?person.items.filter(row=>row.kind==='MONTHLY') : person.items;
    const {since,optional}=participation(person.uid,policy);
    const summary=summarizeActivityScore(base,optional?[]:since?rows.filter(row=>afterReset(row,since)):rows,rules,from);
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
  const people=rows.filter(person=>person.group===group&&canSeeActivityScore(person.uid,viewerUid)).sort((a,b)=>
    (Number.isFinite(b.total)?b.total:-Infinity)-(Number.isFinite(a.total)?a.total:-Infinity)||
    a.name.localeCompare(b.name,'pt-BR'));
  // Administrative access must not insert private balances into the public order.
  const statements=canInspectAllActivityScores?rows.filter(row=>row.group===group&&row.uid!==viewerUid&&
    privateActivityScore(row.uid)&&canSeeActivityScore(row.uid,viewerUid,true))
    .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')):[];
  const privateList=statements.length?'<section data-private-statements><h3>Extratos privados</h3>'+
    '<ul class="functional-activity-ranking" role="list">'+statements.map(person=>
      '<li><button type="button" class="functional-ranking-member" data-fk-activity-person="'+esc(person.uid)+'" aria-label="Abrir extrato privado de '+esc(person.name)+'">'+
      '<span class="functional-ranking-position" aria-hidden="true">—</span><span class="functional-ranking-name" data-member-name data-member-group="'+esc(group)+'">'+esc(person.name)+'</span>'+
      '<span class="functional-ranking-points">Ver extrato</span></button></li>').join('')+'</ul></section>':'';
  if(!people.length)return privateList||'<p>Nenhum integrante cadastrado neste grupo.</p>';
  let publicPosition=0;
  return '<ol class="functional-activity-ranking" role="list" data-activity-group="'+esc(group)+'">'+people.map((person,index)=>{
    const confirmed=Number.isFinite(person.total);
    const points=confirmed?pointLabel(person.total):'Aguardando consolidação';
    const privateRow=privateActivityScore(person.uid);
    const position=confirmed?(person.rank??(privateRow?index+1:++publicPosition))+'º':'—';
    const note=privateRow?'Posição privada':'';
    const own=viewerUid!==''&&person.uid===viewerUid;
    const canOpen=own||canInspectAllActivityScores;
    const action=own?'. Consultar minhas atividades pontuadas':'. Consultar atividades pontuadas';
    const label=(confirmed?position+' lugar, ':'')+person.name+', '+points+(note?'. '+note:'')+(canOpen?action:'');
    const contents='<span class="functional-ranking-position" aria-hidden="true">'+position+'</span>'+
      '<span class="functional-ranking-name" data-member-name data-member-group="'+esc(group)+'">'+esc(person.name)+'</span>'+
      '<span class="'+(confirmed?'functional-ranking-points':'functional-ranking-pending')+'">'+esc(points)+(note?'<br><small>'+note+'</small>':'')+'</span>';
    return canOpen
      ?'<li><button type="button" class="functional-ranking-member" data-fk-activity-person="'+esc(person.uid)+'" aria-label="'+esc(label)+'">'+contents+'</button></li>'
      :'<li><div class="functional-ranking-member" aria-label="'+esc(label)+'">'+contents+'</div></li>';
  }).join('')+'</ol>'+privateList;
}


export function scoreHistoryTime(value){
  return (typeof value==='number'?value:Date.parse(value))||0;
}

function entryState(row){
  if(row.status==='LATE')return ['incomplete','Fora do prazo'];
  if(row.status==='OVERDUE'||row.status==='MONTHLY_PENDING')return ['unanswered','Pendente'];
  if(row.status==='COMPLETED')return ['complete','Concluída'];
  if(row.points<0)return ['unanswered','Débito'];
  if(row.points>0)return ['complete','Crédito'];
  return ['unknown','Sem pontos'];
}

function entryDetails(row){
  const day=typeof row.when==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.when);
  const date=formatDisplayDateTime(row.when);
  const prefix=row.status==='MONTHLY_PENDING'?'Apuração em ':row.status==='OVERDUE'?'Prazo encerrado em ':
    row.completedAt?'Entrega em ':'Lançamento em ';
  const cycle=row.credit?.edition??row.edition;
  return [row.reference,activityScoreLabel(row.status),/^20\d\d$/.test(cycle)?'Ciclo '+cycle:'',
    date?prefix+date+(day?' · Horário indisponível':''):'Data e hora indisponíveis',row.centralVersion].filter(Boolean).join(' · ');
}

const signedPoints=points=>(points>0?'+':'')+pointLabel(points);
function renderScoreEntry(row,{title=row.label??row.title,subtitle=formatDisplayDate(row.when),body}={}){
  const [state,label]=entryState(row);
  return '<li><details class="fk-activity-receipt" data-activity-receipt data-state="'+state+'">'+
    '<summary><span>'+esc(title)+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span>'+
    '<span class="fk-receipt-status"><strong>'+label+'</strong><small class="functional-entry-points">'+esc(signedPoints(row.points))+'</small></span></summary>'+
    '<div data-receipt-summary>'+(body??esc(entryDetails(row)))+'</div></details></li>';
}

// Keep each posting exactly once, including old proof credits. An unknown
// survey remains visible as a separate entry, never assigned by point value.
function renderSurveyRecords(entries,available){
  const groups=new Map(),other=[];
  for(const row of entries){
    const key=surveyScoreKey(row);
    if(!key){other.push(row);continue;}
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  let html='<div data-fk-survey-receipts data-available="'+available+'"></div>';
  for(const [key,rows] of groups){
    const latest=rows.reduce((a,b)=>scoreHistoryTime(a.when)>=scoreHistoryTime(b.when)?a:b);
    const [color,status]=entryState(latest);
    const label=(latest.status||latest.points<0)?status:'Registrado';
    const points=rows.reduce((total,row)=>total+row.points,0);
    const history=renderScoreHistory(rows,row=>'<li><div><strong>'+esc(row.label??row.title)+'</strong>'+
      '<small>'+esc(entryDetails(row))+'</small></div><strong class="functional-entry-points">'+esc(signedPoints(row.points))+'</strong></li>');
    html+='<template data-survey-history="'+key+'" data-state="'+color+'" data-label="'+label+'" data-points="'+esc(pointLabel(Number(points.toFixed(6))))+'">'+
      '<h5 class="fk-survey-history">Histórico de pontos</h5>'+history+'</template>';
  }
  return html+renderScoreHistory(other);
}

export function renderScoreHistory(entries,renderEntry=row=>renderScoreEntry(row)){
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

export function renderScoreTopic(theme,entries,html,index,{available=true,note=''}={}){
  const subtotal=entries.reduce((sum,entry)=>sum+entry.points,0);
  const content=html??(theme===scoreActivityCard('FE')?renderSurveyRecords(entries,available):renderScoreHistory(entries));
  return '<section class="functional-performance-entries functional-score-topic-card" data-score-card-color="'+(index%6)+'">'+
    '<h4><button type="button" class="fk-topic-button" aria-expanded="false"><span>'+esc(theme)+'</span>'+
    '<strong>'+esc(available?pointLabel(Number(subtotal.toFixed(6))):'Aguardando dados')+'</strong></button></h4>'+
    '<div class="fk-topic-content" hidden>'+(content||(available?'<p>Nenhum lançamento neste cartão.</p>':'<p>O histórico deste cartão ainda não está disponível.</p>'))+note+'</div></section>';
}

export function toggleScoreTopic(button){
  const panel=button.parentElement.nextElementSibling;
  panel.hidden=!panel.hidden;
  button.setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden)button.scrollIntoView({block:'nearest'});
}

export function monthlyOccurrenceEntry(entry){
  if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(entry?.occurrenceMonth)||
    !Number.isSafeInteger(entry.occurrenceCount)||entry.occurrenceCount<0)return false;
  if(entry.label==='Débito mensal por registros de ocorrências')return entry.points===-5||entry.points===-4;
  if(entry.label!=='Ganho mensal por registros de ocorrências')return false;
  // Accept previous publications during the cutover. Only FK awards points.
  return entry.points===8&&entry.occurrenceCount>=2||
    entry.occurrenceCount>=1&&entry.points===(1000+20*(entry.occurrenceCount-1))/100;
}

function renderMonthlyOccurrenceHistory(entries,optional){
  const timeZone='America/Sao_Paulo';
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{timeZone,year:'numeric',month:'long'});
  return renderScoreHistory(entries,entry=>renderScoreEntry(entry,{
    title:entry.points<0?'Débito mensal para NÃO registro de ocorrência':'Ganho mensal por registros de ocorrências',
    subtitle:monthLabel.format(new Date(entry.occurrenceMonth+'-10T12:00:00Z')),
    body:entry.points<0?
    '<p class="fk-occurrence-count"><strong>'+entry.occurrenceCount+'</strong> '+
    (entry.occurrenceCount===1?'ocorrência computada.':'ocorrências computadas.')+'</p>'+
    (entry.points===-4&&entry.occurrenceCount<2?'<p class="fk-occurrence-requirement"><strong>Para recuperar seu crédito, é necessário registrar, no mínimo, duas ocorrências.</strong></p>':
      entry.points===-5&&!entry.occurrenceCount?'<p class="fk-occurrence-requirement"><strong>O primeiro registro identificado do mês vale +10 pontos. Seu saldo passará a +5.</strong></p>':''):
    (entry.points===8?'<p>VOCÊ REALIZOU: '+entry.occurrenceCount+' OCORRÊNCIAS · 8 pontos</p>':
      '<p>Primeiro registro do mês · +10 pontos</p>'+
      (entry.occurrenceCount>1?'<p>'+(entry.occurrenceCount-1)+(entry.occurrenceCount===2?' registro extra':' registros extras')+
        ' × 0,2 · +'+pointLabel(Number((entry.points-10).toFixed(2)))+'</p>':'<p>Cada novo registro válido no mês vale +0,2 ponto.</p>')+
      (optional?'<p>Participação opcional, sem débito mensal.</p>':
       '<p>Saldo do mês com o débito inicial · <strong>+'+pointLabel(Number((entry.points-5).toFixed(2)))+'</strong></p>'))+
    '<p><strong>O SAHMT agradece sua colaboração na identificação de oportunidades de melhoria, contribuindo para o fortalecimento da cultura de segurança, da qualidade assistencial e da excelência em nosso trabalho.</strong></p>'+
    '<p>Juntos, construímos um serviço cada vez mais seguro, eficiente e comprometido com a melhoria contínua.</p>'
  }));
}

export function renderMonthlyOccurrenceCard(entries,optional=false){
  if(!entries.length)return '';
  const latest=entries.reduce((month,entry)=>entry.occurrenceMonth>month?entry.occurrenceMonth:month,'');
  return renderScoreTopic(scoreActivityCard('OCCURRENCES'),entries.filter(entry=>entry.occurrenceMonth===latest),
    renderMonthlyOccurrenceHistory(entries,optional),5);
}

function rankingEntrySource(source,entry){
  // Older published versions grouped these entries under Contribuições.
  if(source==='CONTRIBUTION'){
    if(/^Ajuste administrativo · /.test(entry.label))return 'ADMINISTRATIVE_ADJUSTMENT';
    if(/^Educação Continuada Institucional · EAD \d{4} · \d+\/\d+ participações/.test(entry.label))return 'CLINICAL_EDUCATION';
  }
  return scoreEntryTopic(source,entry);
}

export function centralScoreVersion(source,entry){
  return (source==='FB'&&['document-read','document-exam'].includes(entry.ruleId)||
    source==='FC'&&['event-pre','event-final','indicator-input','indicator-analysis','indicator-pre','indicator-final','professional-proof'].includes(entry.ruleId)||
    source==='FE'&&['participation-climate','participation-stress','participation-epidemiological','vaccination-history','vaccination-proof'].includes(entry.ruleId))&&
    Number.isSafeInteger(entry.ruleVersion)&&entry.ruleVersion>0?'Central · versão '+entry.ruleVersion:'';
}

export function renderRankingActivityDetails(person, sections=[], {available=true}={}){
  const grouped=new Map(),monthly=[];
  function add(source,entry){
    const {points,label,title}=entry;
    if(!Number.isFinite(points)||!(label||title))return;
    const theme=scoreActivityCard(source);
    if(!grouped.has(theme))grouped.set(theme,[]);
    grouped.get(theme).push(entry);
  }
  for(const section of sections)for(const entry of section.entries??[]){
    if(section.source==='FC'&&monthlyOccurrenceEntry(entry))monthly.push(entry);
    else if(!(section.source==='FC'&&entry.label==='Registro de ocorrência')&&
      (!entry.credit||!person.replacedCredits.has(activityCreditKey(entry.credit))))
      add(rankingEntrySource(section.source,entry),{...entry,centralVersion:centralScoreVersion(section.source,entry)});
  }
  for(const row of person.activities.values())add(obligationScoreTopic(row),{...row,when:row.completedAt??row.deadlineAt});
  const occurrenceTheme=scoreActivityCard('OCCURRENCES');
  const optional=voluntaryParticipant(person.uid);
  const occurrenceCard=monthly.length?renderMonthlyOccurrenceCard(monthly,optional):
    renderScoreTopic(occurrenceTheme,[],'',5,{available});
  const themes=new Set([...scoredActivityCards.filter(theme=>theme!==occurrenceTheme),...grouped.keys()]);
  const balance=optional&&Number.isFinite(person.total)?'<p><strong>'+esc(pointLabel(person.total))+'</strong> em atividades opcionais</p>':'';
  return balance+occurrenceCard+[...themes].map((theme,index)=>{
    const entries=grouped.get(theme)??[];
    return renderScoreTopic(theme,entries,null,index,{available:available||entries.length>0});
  }).join('');
}

export function rankGroup(native,ff,group){
    if(native.code==='FK_FIXED')return native.fixed.map(row=>({...row,activities:new Map(row.activities),replacedCredits:new Set(row.replacedCredits)}));
    const people=ff.people.filter(person=>person.institutionalGroup===group);
    const performance=new Map(native.rows.map(row=>[row.uid,row]));
    const rules=new Map(native.rules.map(row=>[row.documentId,row]));
    const contributions=new Map();
    for(const row of native.totals){
      if(!row.uid||contributions.has(row.uid)||!Number.isSafeInteger(row.cents))throw Error('FK_ACTIVITY_UNAVAILABLE');
      contributions.set(row.uid,row.cents/100);
    }
    return buildActivityRanking(people,performance,rules,contributions,native.centralScoringFrom,native.scoredPolicy);
  }
