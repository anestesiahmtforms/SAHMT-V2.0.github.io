import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActivityRanking,renderActivityRanking,summarizeActivityScore} from '../src/functional-activity-ranking.js';
import {renderFunctionalPerformanceDetails} from '../src/functional-performance-details.js';

const deadline=Date.parse('2026-11-29T22:30:00-03:00');
const row=(activityId,status,overrides={})=>({activityId,kind:'SURVEY',edition:'2026',title:activityId,
  status,deadlineAt:deadline,completedAt:status==='OVERDUE'?null:deadline-1,...overrides});
const person=(uid,name,institutionalGroup,items=[])=>({uid,name,institutionalGroup,items});
const credit={kind:'SURVEY',activityId:'epidemiological',edition:'2026',points:1,earnedAt:deadline-1};

test('ranking and performance reuse the consolidated total and count each native and mandatory activity only once',()=>{
  const base={total:15,obligationCredits:[credit]};
  const performance=new Map([['e',base]]);
  const items=[row('professional','COMPLETED'),row('epidemiological','COMPLETED'),row('professional','COMPLETED')];
  const rules=new Map([['SURVEY',{points:1}]]);
  const ranked=buildActivityRanking([person('r','Ana','resident',items),person('e','Efetivo','team',items),
    person('s','Bia','substitute'),person('new','Novo','team')],performance,rules);
  assert.deepEqual(ranked.map(({name,total})=>[name,total]),[['Efetivo',16],['Ana',2],['Bia',0],['Novo',null]]);
  const own=summarizeActivityScore(base,items,rules);
  assert.equal(ranked[0].total,own.total);
  assert.equal(own.otherPoints,14);
  assert.equal(own.activities.size,2);
  assert.match(renderActivityRanking(ranked,'EFETIVO'),/16 pontos[\s\S]*14 pontos em outras atividades/);
  assert.doesNotMatch(renderActivityRanking(ranked,'RESIDENTE'),/Efetivo|Bia/);
  const override=new Map([['SURVEY',{points:3}],['SURVEY-professional',{points:5}]]);
  assert.equal(summarizeActivityScore(base,items,override).total,22);
});

test('pending and delivered late cost one point and replace native survey credit once it reaches the consolidation',()=>{
  const rules=new Map();
  const items=[row('professional','OVERDUE'),row('epidemiological','LATE',{completedAt:deadline+1}),
    row('epidemiological','COMPLETED')];
  const base={total:15,obligationCredits:[{...credit,earnedAt:deadline+1}]};
  const summary=summarizeActivityScore(base,items,rules);
  assert.equal(summary.total,12);
  assert.equal(summary.otherPoints,14);
  const rank=buildActivityRanking([person('e','Profissional','team',items)],new Map([['e',base]]),rules);
  assert.equal(rank[0].total,summary.total);
  assert.match(renderActivityRanking(rank,'EFETIVO'),/Pendente após o prazo · -1 ponto/);
  assert.match(renderActivityRanking(rank,'EFETIVO'),/Entregue após o prazo · -1 ponto/);
  assert.equal(summarizeActivityScore({total:15,obligationCredits:[credit]},[row('epidemiological','OVERDUE')],rules).total,15);
  assert.equal(summarizeActivityScore({total:14,obligationCredits:[]},[row('epidemiological','LATE')],rules).total,13);
});

test('training retains the quiz and suggestions while the same native acknowledgement is deducted only once',()=>{
  const training={kind:'TRAINING',activityId:'treino',points:1};
  const base={total:8,obligationCredits:[training]};
  const items=[row('treino','COMPLETED',{kind:'TRAINING',edition:1}),row('treino','LATE',{kind:'TRAINING',edition:2})];
  const result=summarizeActivityScore(base,items,new Map());
  assert.equal(result.total,7);
  assert.equal(result.otherPoints,7);
  assert.equal(result.activities.size,2);
});

test('the functional breakdown lists counted activities and avoids duplicate mandatory credit',()=>{
  const summary=summarizeActivityScore({total:4,obligationCredits:[credit]},[row('epidemiological','COMPLETED')],new Map());
  const markup=renderFunctionalPerformanceDetails({sections:[
    {source:'FC',complete:true,entries:[{label:'Registro de ocorrência',points:3,reference:'GRA 002',when:'2026-11-24'}]},
    {source:'FE',complete:true,entries:[{label:'Cadastro Epidemiológico SAHMT',points:1,credit}]}
  ]},summary.replacedCredits);
  assert.match(markup,/Atividades pontuadas[\s\S]*Registro de ocorrência[\s\S]*GRA 002[\s\S]*24\/11\/2026[\s\S]*\+3 pontos/);
  assert.doesNotMatch(markup,/Cadastro Epidemiológico/);
});
