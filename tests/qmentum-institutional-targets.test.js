import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardGoal,fastingIndicator} from '../src/qmentum-institutional-targets.js';
import {benchmarkForIndicator} from '../src/qmentum-benchmarks.js';
import {annualColumnChart} from '../src/qmentum-charts.js';

test('metas institucionais usam os percentuais, comparadores e fontes solicitados',()=>{
 const goals=[
  ['QM01',.05,'≤'],['QM02',.02,'≤'],['QM03',1,'≥'],['QM04',.003,'<'],
  ['QM05',.20,'<'],['QM06',.20,'≤'],['QM07',.90,'≥'],['QM08',.05,'≤'],
  ['QM09',.10,'<'],['QM10',.0013,'≤'],['QM11',1,'≥'],['QM12',.95,'>'],
  ['QM13',1,'≥'],['QM14',.95,'>'],['QM15',1e-7,'≤'],['QM16',1e-7,'≤'],['QM17',.90,'≥']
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
 assert.deepEqual(dashboardGoal('QM18'),benchmarkForIndicator('QM18'));
 assert.equal(fastingIndicator.benchmark.target,1);
});
