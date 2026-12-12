import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {projectFbPerformance} from '../fb-performance/domain.js';
import {readFileSync} from 'node:fs';

const script = name => readFileSync(new URL('../apps-script-v2/' + name + '.gs', import.meta.url), 'utf8');

test('FA keeps only the Checklist exclusion gate and cannot run the retired scoring producer', () => {
  const context = vm.createContext({});
  vm.runInContext(script('FaPerformance'), context);
  assert.deepEqual(Object.keys(context), ['faPerformanceOnly_']);
  let mode = 'FA_ONLY';
  context.PropertiesService = {getScriptProperties: () => ({
    getProperty(key) { assert.equal(key, 'SAHMT_FA_PERFORMANCE_MODE'); return mode; }
  })};
  vm.runInContext(script('EvaluationChecklistDelivery'), context);
  const queued = context.evaluationQueueChecklistDelivery_();
  assert.equal(queued.status, 'FA_ONLY_EXCLUDED');
  assert.equal(queued.writes.length, 0);
  assert.equal(context.evaluationDeliverChecklistEvent_('example').pointsAwarded, 0);
  mode = null;
  assert.throws(() => context.evaluationQueueChecklistDelivery_(), /CHECKLIST_DELIVERY_EVIDENCE_INVALID/);
});

test('créditos antigos da FA não entram na projeção da FB por migração ou correção',()=>{
  const origin='sahmt-17a16',uid='member';
  for(const [modality,sourceType,source,ruleId] of [
    ['TRAINING_ACCESS','VALIDATED_FA_SCORE','trainingStart','training-access-v1'],
    ['TRAINING_COMPLETION','VALIDATED_FA_SCORE','trainingCompletion','training-completion-v1'],
    ['MANAGEMENT_TASK','VALIDATED_FA_SCORE','MANAGEMENT_TASK_COMPLETION','management-task-completion-v1'],
    ['CHECKLIST','CHECKLIST_SIGNATURE'],['OCCURRENCE','FA_OCCURRENCE_VERIFIED']
  ]){
    const award={id:'old',uid,category:'PERFORMANCE',modality,sourceType,sourceId:'s',points:1,evidence:{sourceProjectId:origin,scoreId:'s'}};
    const fixture={effectiveFrom:100,configs:[],participations:[],profiles:[{id:uid,uid,active:true,access:true}],
      scores:[{id:'s',uid,originProjectId:origin,sourceType:source,ruleId,points:1,createdAt:110}],
      ledger:[{...award,awardId:award.id,awardVersion:1,createdAt:110}]};
    for(const item of [award,{...award,sourceType:'ADMIN_CORRECTION',points:2}]){
      const result=projectFbPerformance({...fixture,awards:[item]});
      assert.equal(result.excluded,1);
      assert.equal(result.totals[uid],0);
      assert.equal(result.ledger.length,0);
    }
  }
});
