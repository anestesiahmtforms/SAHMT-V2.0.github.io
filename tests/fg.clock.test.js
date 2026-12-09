import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {isChecklistScienceOpen} from '../src/checklist-science-clock.js';

const [clockSource,runtimeSource]=await Promise.all(['ScoringClock.gs','Runtime.gs'].map(file=>
  readFile(new URL('../apps-script-fg/'+file,import.meta.url),'utf8')));

function fixture(){
  const props=new Map([['FG_SCORING_TRIGGER',JSON.stringify({triggerUid:'legacy',dueAt:'2026-12-10T03:00:00Z'})]]);
  const makeTrigger=(handler,id)=>({getUniqueId:()=>id,getHandlerFunction:()=>handler});
  const triggers=new Map([['legacy',makeTrigger('validarCienciaChecklistFG','legacy')],['pull',makeTrigger('receberChecklistFG','pull')]]);
  let sequence=0;
  const c=vm.createContext({fgNativeOwner_(){},sahmtV2Properties_:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)}),
    ScriptApp:{getProjectTriggers:()=>[...triggers.values()],deleteTrigger:trigger=>triggers.delete(trigger.getUniqueId()),
      newTrigger:handler=>({timeBased:()=>({everyHours:hours=>({create(){
        assert.equal(hours,1);const id=String(++sequence),trigger=makeTrigger(handler,id);triggers.set(id,trigger);return trigger;
      }})})})}});
  vm.runInContext(clockSource,c);return {c,triggers};
}

test('science is allowed through 23:59 São Paulo, including the UTC date boundary',()=>{
  assert.equal(isChecklistScienceOpen('2026-11-07',new Date('2026-11-08T02:59:59.999Z')),true);
  assert.equal(isChecklistScienceOpen('2026-11-07',new Date('2026-11-08T03:00:00Z')),false);
});

test('native scoring replaces the one-off deadline with one persistent hourly trigger',()=>{
  const f=fixture();
  assert.equal(f.c.fgClaimScoringClock_({triggerUid:'legacy'}),false);
  const scheduled=f.c.instalarApuracaoChecklistFG_();
  assert.equal(scheduled.intervalMinutes,60);
  assert.equal(f.c.instalarApuracaoChecklistFG_().triggerUid,scheduled.triggerUid);
  assert.deepEqual([...f.triggers.keys()],['pull',scheduled.triggerUid]);
  assert.equal(f.c.fgClaimScoringClock_(null),false);
  assert.equal(f.c.fgClaimScoringClock_({triggerUid:'legacy'}),false);
  assert.equal(f.c.fgClaimScoringClock_({triggerUid:scheduled.triggerUid}),true);
  assert.equal(f.c.fgClaimScoringClock_({triggerUid:scheduled.triggerUid}),true);
});

test('hourly Checklist recovery processes saved conferences without charging the scheduled person by time',()=>{
  const context=vm.createContext({console:{log(){}},sahmtRequireFolders_(){},
    LockService:{getUserLock:()=>({waitLock(){},releaseLock(){}})},
    fgClaimScoringClock_:()=>true,recuperarConferenciasPendentesFG_:()=>({processed:1,remaining:0,outcomes:{VALIDATED:1}}),
    apurarDiaEncerradoChecklistFG_:()=>assert.fail('The recovery job cannot infer an absence')});
  vm.runInContext(runtimeSource,context);
  context.checklistScienceAssertOperator_=()=>{};
  assert.equal(context.validarCienciaChecklistFG({triggerUid:'hourly'}).processed,1);
});
