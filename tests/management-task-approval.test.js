import test from 'node:test';
import assert from 'node:assert/strict';
import {createManagementTaskApproval} from '../worker-fi-control/management-task-approval.js';
import {buildActivityRanking} from '../src/functional-activity-ranking.js';

const manager = {uid: 'manager', email: 'manager@example.test'};
const activityId = 'task';
const completedAt = Date.parse('2026-12-10T12:00:00Z');

function fixture() {
  const profile = (uid, email, permissions = {}) => ({uid, email, permissions, active: true, access: true});
  const task = {active: true, managementAreaId: 'area', contextId: 'area', contextType: 'MANAGEMENT_AREA',
    type: 'TASK', status: 'COMPLETED', completedAt, evidenceRequired: false, responsibleUids: ['executor-fb'],
    pointsEnabled: false, points: 0, scoringRuleId: '', scoringRuleVersion: 0};
  const completion = {id: 'completion-task', activityId, uid: 'executor-fb', type: 'COMPLETION', createdAt: completedAt,
    pointsGenerated: 0, pointsClaimed: 0, pointsStatus: 'NOT_APPLICABLE'};
  const area = {active: true, name: 'Área de Gestão', managerUids: ['manager-fb']};
  const fbRows = new Map([
    ['users/manager-fb', profile('manager-fb', manager.email, {managementRead: true})],
    ['users/executor-fb', profile('executor-fb', 'executor@example.test', {managementManage: true})],
    ['users/stranger', profile('stranger', 'stranger@example.test', {managementRead: true})],
    ['activities/task', task], ['managementAreas/area', area], ['activityInteractions/completion-task', completion],
    ['evaluationRuntime/independentFbCutover', {status: 'ACTIVE', release: 'fb-independent-20261022-v1'}]
  ]);
  const fb = {
    get: async (collection, id) => fbRows.get(collection + '/' + id),
    getMany: async keys => Promise.all(keys.map(key => fb.get(...key))),
    list: async (collection, [filter]) => Array.from(fbRows).filter(([path, row]) =>
      path.startsWith(collection + '/') && (filter.op === 'ARRAY_CONTAINS' ?
        row[filter.field]?.includes(filter.value) : row[filter.field] === filter.value))
      .map(([path, row]) => ({id: path.split('/').at(-1), ...row})),
    page: async () => [{path: 'activities/task', data: task}]
  };
  const people = {get: async () => null, list: async () => [
    {id: 'executor', ...profile('executor', 'executor@example.test')}
  ]};
  const ledger = new Map([['functionalPerformanceRuntime/current',{centralScoringFrom:2}],
    ['functionalScoringRules/fi-task-minimum',{points:2,version:1,updatedAt:1,revisions:[]}],['functionalContributionTotals/executor', {uid: 'executor', cents: 175}]]);
  const get = async (collection, id) => ledger.get(collection + '/' + id);
  let current = Promise.resolve();
  const fk = {
    getMany: keys => Promise.all(keys.map(key => get(...key))),
    transaction(callback) {
      const execution = current.then(async () => {
        const writes = [];
        const set = (collection, id, value) => writes.push([collection + '/' + id, value]);
        const result = await callback({get, getMany: fk.getMany, set, create: set});
        for (const [key, value] of writes) ledger.set(key, value);
        return result;
      });
      current = execution.catch(() => {});
      return execution;
    }
  };
  return {tasks: createManagementTaskApproval({fb, fk, people, now: () => completedAt + 1}), task, completion, area, ledger};
}

test('uma aprovação pela Gestão credita 2,75 imediatamente no ranking da identidade correta, uma única vez', async () => {
  const {tasks, ledger} = fixture();
  assert.equal(await tasks.authorized(manager), true);
  assert.equal((await tasks.list(manager, {cursor: null})).items[0].points, null);
  const results = await Promise.all([tasks.approve(manager, {activityId, points: 2.75}),
    tasks.approve(manager, {activityId, points: 2.75})]);
  assert.deepEqual(results, [{points: 2.75}, {points: 2.75}]);
  await assert.rejects(tasks.approve(manager, {activityId, points: 3}), {code: 'FI_ACTION_CHANGED'});
  const credit = ledger.get('functionalContributionScores/management-task-fb-task');
  assert.equal(credit.uid, 'executor');
  assert.equal(credit.cents, 275);
  assert.equal(credit.source, 'actions');
  assert.equal((await tasks.list(manager, {})).items[0].points, 2.75);
  const aggregate = ledger.get('functionalContributionTotals/executor');
  assert.equal(aggregate.cents, 450);
  const ranking = buildActivityRanking([{uid: 'executor', name: 'Pessoa', institutionalGroup: 'team', items: []}],
    new Map([['executor', {institutionalGroup: 'team', total: 20, obligationCredits: []}]]),
    new Map(), new Map([['executor', aggregate.cents / 100]]));
  assert.equal(ranking[0].total, 24.5);
});

test('o crédito exige conclusão autenticada, autorização vigente e pelo menos 2 pontos', async () => {
  const {tasks, task, completion, area, ledger} = fixture();
  const request = {activityId, points: 2};
  assert.deepEqual(await tasks.list({uid: 'stranger', email: 'stranger@example.test'}, {}), {items: [], nextCursor: null});
  await assert.rejects(tasks.approve({...manager, email: 'executor@example.test'}, request), {code: 'FI_ACTION_SELF_REVIEW'});
  await assert.rejects(tasks.approve(manager, {...request, points: 1.99}), {code: 'FI_INPUT_INVALID'});
  completion.createdAt++;
  await assert.rejects(tasks.approve(manager, request), {code: 'FI_TASK_NOT_REVIEWABLE'});
  completion.createdAt--;
  task.pointsEnabled = true;
  await assert.rejects(tasks.approve(manager, request), {code: 'FI_TASK_NOT_REVIEWABLE'});
  task.pointsEnabled = false;
  area.managerUids = [];
  await assert.rejects(tasks.approve(manager, request), {code: 'FI_FORBIDDEN'});
  assert.deepEqual([...ledger.keys()],['functionalPerformanceRuntime/current','functionalScoringRules/fi-task-minimum','functionalContributionTotals/executor']);
});

test('saldo negativo aceita créditos uma só vez, mesmo sem zerar o débito',async()=>{
  for(const points of [2,5]){
    const {tasks,ledger}=fixture();
    const id='functionalContributionTotals/executor';
    ledger.set(id,{uid:'executor',cents:-300});
    await Promise.all([1,2].map(()=>tasks.approve(manager,{activityId,points})));
    assert.equal(ledger.get(id).cents,(points-3)*100);
  }
});

test('FI aplica o mínimo da Central vigente na aprovação e preserva a versão em reenvios',async()=>{
 const {tasks,ledger}=fixture(),key='functionalScoringRules/fi-task-minimum';
 const request={activityId,points:3.5};
 ledger.set(key,{points:3,version:1,updatedAt:1,revisions:[]});
 ledger.set('functionalPerformanceRuntime/current',{});
 await assert.rejects(tasks.list(manager,{}),{code:'FI_SCORING_UNAVAILABLE'});
 ledger.set('functionalPerformanceRuntime/current',{centralScoringFrom:2});
 assert.equal((await tasks.list(manager,{})).items[0].minimumPoints,3);
 ledger.set(key,{points:5,version:2,updatedAt:3,revisions:[{points:3,version:1,updatedAt:1}]});
 await assert.rejects(tasks.approve(manager,request),{code:'FI_INPUT_INVALID'});
 request.points=5.25;
 await tasks.approve(manager,request);
 const score=ledger.get('functionalContributionScores/management-task-fb-task');
 assert.equal(score.ruleId,'fi-task-minimum');
 assert.equal(score.ruleVersion,2);
 assert.equal(score.minimumPoints,5);
 ledger.delete(key);
 await tasks.approve(manager,request);
 assert.equal(ledger.get('functionalContributionTotals/executor').cents,700);
});
