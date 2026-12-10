import test from 'node:test';
import assert from 'node:assert/strict';
import {checklistRulesModel,validateChecklistConfig} from '../src/fg-scoring-center.js';

const day='2026-12-09';
const legacy=new Map([['check-credit',{points:3}],['check-debit',{points:0}]]);
test('legacy values remain in force until the first effective service day',()=>{
  const initial=checklistRulesModel({day,versions:[],draft:null},legacy);
  assert.equal(initial.active.ownCredit,3);
  assert.equal(initial.active.substituteCredit,3);
  assert.equal(initial.active.debit,0);
  const next={...initial.editor,effectiveDay:'2026-12-10',version:1,ownCredit:8};
  const draft={...next,ownCredit:6,revision:2};
  const state=checklistRulesModel({day,versions:[next],draft},legacy);
  assert.equal(state.active.ownCredit,3);
  assert.equal(state.editor.ownCredit,6);
  assert.equal(checklistRulesModel({day:next.effectiveDay,versions:[next],draft:null},legacy).active.ownCredit,8);
});
test('publication validates the service date, local recurring dates, cutoffs and amounts',()=>{
  const config={...checklistRulesModel({day,versions:[],draft:null},legacy).editor,effectiveDay:'2026-12-10',justification:'Nova vigência'};
  assert.equal(validateChecklistConfig(config,day,true),'');
  for(const patch of [{effectiveDay:day},{debit:-1},{extraHolidays:['02-31']},{ownCutoff:'23:59:01',closeTime:'23:58'},{justification:'curta'}])
    assert.ok(validateChecklistConfig({...config,...patch},day,true));
});
