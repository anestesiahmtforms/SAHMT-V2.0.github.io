import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardGoal,fastingIndicator} from '../src/qmentum-institutional-targets.js';
import {benchmarkForIndicator} from '../src/qmentum-benchmarks.js';
import {annualColumnChart} from '../src/qmentum-charts.js';

test('metas institucionais usam os percentuais, comparadores e fontes solicitados',()=>{
 const goals=[
  ['QM01',.05,'≤'],['QM02',.02,'≤'],['QM03',.99,'≥'],['QM04',.003,'<'],
  ['QM05',.20,'<'],['QM06',.20,'≤'],['QM07',.90,'≥'],['QM08',.05,'≤'],
  ['QM09',.10,'<'],['QM10',.0013,'≤'],['QM11',.99,'≥'],['QM12',.95,'>'],
  ['QM13',.99,'≥'],['QM14',.95,'>'],['QM15',1e-7,'≤'],['QM16',1e-7,'≤'],['QM17',.90,'≥'],['QM18',.95,'≥']
 ];
 for(const [id,target,symbol] of goals){
  const goal=dashboardGoal(id);
  assert.equal(goal.target,target,id);
  assert.equal(goal.targetInclusive,['≤','≥'].includes(symbol),id);
  assert.equal(goal.direction,['≥','>'].includes(symbol)?'higher':'lower',id);
  assert.deepEqual(goal.sources,benchmarkForIndicator(id).sources,id);
  const chart=annualColumnChart([{month:1,result:{status:'VALID',ratio:target}}],1,goal.direction,{benchmark:goal});
  if(['QM15','QM16'].includes(id))assert.match(chart,/0,00001%/);
  assert.ok(chart.includes(goal.targetInclusive?' · Meta atingida':' · Meta não atingida'),id);
 }
 assert.equal(fastingIndicator.benchmark.target,.95);
});

test('gráficos verdes usam os cortes exatos e aceitam 99% nas metas inclusivas',()=>{
 const series=[0,.49499999,.495,.98999999,.99,.99000001,1,null].map((ratio,i)=>({month:i+1,result:{status:'VALID',ratio}}));
 const chart=annualColumnChart(series,8,'higher',{benchmark:dashboardGoal('QM03'),higherIsBetter:true});
 assert.deepEqual([...chart.matchAll(/data-qm-rate-band="([^"]+)"/g)].map(match=>match[1]),
  ['red','red','yellow','yellow','green','green','green']);
 assert.match(chart,/Mai: 99,00% · Meta atingida · verde/);
 assert.match(chart,/Jun: 99,00% · Meta atingida · verde/);
 assert.match(chart,/50% da meta: 49,50%/);
 const fastingSeries=[.94999,.95].map((ratio,index)=>({month:index+1,result:{status:'VALID',ratio}}));
 const fastingChart=annualColumnChart(fastingSeries,2,'higher',{benchmark:fastingIndicator.benchmark,higherIsBetter:true});
 assert.match(fastingChart,/Limite mínimo: ≥ 95,00%/);
 assert.match(fastingChart,/Jan: 94,999% · Meta não atingida · amarelo/);
 assert.match(fastingChart,/Fev: 95,00% · Meta atingida · verde/);
});
