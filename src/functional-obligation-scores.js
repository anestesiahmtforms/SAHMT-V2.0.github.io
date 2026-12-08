import {createCommunicationClient} from './communication-client.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime} from './date-format.js';
import {activityScoreLabel,summarizeActivityScore,toRankedActivity} from './functional-activity-ranking.js';
import {loadOwnActivityRules} from './functional-score-rules.js';

const pointsFormat=new Intl.NumberFormat('pt-BR',{signDisplay:'always',maximumFractionDigits:2});

export function functionalObligationScorecard({isCurrent,uid,subjectUid}){
  const client=createCommunicationClient({isCurrent});
  return {
    async load(){
      const {uid:owner,items}=await client.request('ACTIVITY_SCORECARD',subjectUid?{subjectUid}:{});
      if(owner!==(subjectUid||uid)||!Array.isArray(items)||!isCurrent())throw Error('FK_SCORECARD_INVALID');
      const rules=new Map();
      // An overdue survey can still have an on-time receipt in consolidated FE
      // data. Training doesn't use that reconciliation and needs no rule here.
      await loadOwnActivityRules(items.filter(row=>row.status==='COMPLETED'||
        row.status==='OVERDUE'&&row.kind==='SURVEY').map(toRankedActivity),rules);
      return base=>summarizeActivityScore(base,items,rules);
    },
    dispose:()=>client.dispose()
  };
}

export function renderFunctionalObligationScores(activities){
  const ordered=[...activities.values()].sort((a,b)=>(b.completedAt||b.deadlineAt)-(a.completedAt||a.deadlineAt));
  return '<section class="functional-obligation-scores" data-obligation-scores><h3>Atividades obrigatórias</h3>'+
    (ordered.length?'<ul>'+ordered.map(row=>{
      const points=pointsFormat.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      const date=(row.status==='MONTHLY_PENDING'?'Apuração em ':row.completedAt?'Entrega em ':'Prazo encerrado em ')+formatDisplayDateTime(row.completedAt||row.deadlineAt);
      return '<li><strong>'+esc(row.title)+'</strong> · '+activityScoreLabel(row.status)+' · '+points+'<small>'+esc(date)+'</small></li>';
    }).join('')+'</ul>':'<p>Nenhuma atividade obrigatória pontuada.</p>')+'</section>';
}
