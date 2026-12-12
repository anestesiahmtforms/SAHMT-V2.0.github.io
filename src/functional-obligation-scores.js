import {createCommunicationClient} from './communication-client.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {formatDisplayDateTime} from './date-format.js';
import {renderScoreHistory,renderScoreTopic,activityScoreLabel,summarizeActivityScore,toRankedActivity} from './functional-activity-ranking.js';
import {isFunctionalSelfEvaluation} from '../communication/obligations.js';
import {loadOwnActivityRules} from './functional-score-rules.js';

const pointsFormat=new Intl.NumberFormat('pt-BR',{signDisplay:'always',maximumFractionDigits:2});

export function functionalObligationScorecard({isCurrent,uid,subjectUid}){
  const client=createCommunicationClient({isCurrent});
  return {
    async load(){
      const {uid:owner,items}=await client.request('ACTIVITY_SCORECARD',subjectUid?{subjectUid}:{});
      if(owner!==(subjectUid||uid)||!Array.isArray(items)||!isCurrent())throw Error('FK_SCORECARD_INVALID');
      const rules=new Map();
      const activities=[],additional=new Set();
      for(const row of items){
        if(row.status==='MONTHLY_PENDING')additional.add('obligation-monthly');
        if(['LATE','OVERDUE'].includes(row.status))additional.add('obligation-late');
        // A matching FE receipt can confirm an overdue survey on time.
        if(row.status==='COMPLETED'||row.status==='OVERDUE'&&row.kind==='SURVEY'){
          const activity=toRankedActivity(row);
          if(isFunctionalSelfEvaluation(activity))additional.add('obligation-self');
          else if(activity.kind!=='SURVEY'||activity.id!=='vaccination')activities.push(activity);
        }
      }
      await loadOwnActivityRules(activities,rules,[...additional]);
      return base=>summarizeActivityScore(base,items,rules);
    },
    dispose:()=>client.dispose()
  };
}

export function renderFunctionalObligationScores(activities){
  const ordered=[...activities.values()].map(row=>({...row,when:row.completedAt||row.deadlineAt}));
  return renderScoreTopic('Atividades obrigatórias',ordered,'<div data-obligation-scores>'+
    (ordered.length?renderScoreHistory(ordered,row=>{
      const points=pointsFormat.format(row.points)+' '+(Math.abs(row.points)===1?'ponto':'pontos');
      const date=(row.status==='MONTHLY_PENDING'?'Apuração em ':row.completedAt?'Entrega em ':'Prazo encerrado em ')+formatDisplayDateTime(row.completedAt||row.deadlineAt);
      return '<li><strong>'+esc(row.title)+'</strong> · '+activityScoreLabel(row.status)+' · '+points+'<small>'+esc([date,row.centralVersion].filter(Boolean).join(' · '))+'</small></li>';
    }):'<p>Nenhuma atividade obrigatória pontuada.</p>')+'</div>',5);
}
