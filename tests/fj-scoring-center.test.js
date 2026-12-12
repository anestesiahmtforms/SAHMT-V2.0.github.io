import test from 'node:test';
import {fjPublishedRule} from '../src/fj-scoring-policy.js';
import assert from 'node:assert/strict';
import {scheduleRuleOn,schedulePreview,scheduleValidation} from '../src/fj-scoring-center.js';
const legacy={delayDebit:1,absenceDebit:12};
const draft={effectiveDay:'2026-12-11',delayDebit:0,absenceDebit:8,justification:'Revisão de valores'};
const versions=[{...draft,effectiveDay:'2026-12-10',version:1,delayDebit:3}];
test('simulates the occurrence service day against legacy, published and prospective rules',()=>{
  assert.equal(scheduleRuleOn('2026-12-09',versions,legacy),legacy);
  assert.deepEqual(schedulePreview('2026-12-10',3,versions,legacy,draft),{delay:-9,suggestion:-8,source:'Versão 1'});
  assert.deepEqual(schedulePreview('2026-12-11',6,versions,legacy,draft),{delay:0,suggestion:-8,source:'Rascunho'});
  assert.throws(()=>schedulePreview('2026-12-11',7,versions,legacy,draft));
});
test('accepts unfinished drafts and prevents invalid or overlapping publication',()=>{
  const empty={effectiveDay:'',delayDebit:1,absenceDebit:12,justification:''};
  assert.equal(scheduleValidation(empty,'2026-12-09',versions,false),'');
  assert.ok(scheduleValidation(empty,'2026-12-09',versions,true));
  assert.ok(scheduleValidation({...draft,effectiveDay:'2026-12-10'},'2026-12-09',versions,true));
  assert.ok(scheduleValidation({...draft,delayDebit:0.5},'2026-12-09',versions,true));
  assert.equal(scheduleValidation(draft,'2026-12-09',versions,true),'');
});

test('a regra publicada protege a transição e recusa versões inválidas',()=>{
 assert.equal(fjPublishedRule([],'2026-12-09'),null);
 assert.equal(fjPublishedRule(versions,'2026-12-10').version,1);
 for(const invalid of [[],[{...versions[0],version:2}],[{...versions[0],delayDebit:-1}],[...versions,{...versions[0],version:2}]]){
  assert.throws(()=>fjPublishedRule(invalid,'2026-12-11'),/FJ_RULE_/);
 }
});
