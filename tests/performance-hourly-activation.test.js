import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

for (const {station,file,handler,install} of [
  {station:'FB',file:'apps-script-fb/FbPerformance.gs',handler:'executarDesempenhoFbV1',install:'fbPerformanceEnsureTrigger_'},
  {station:'FC',file:'apps-script-fc/PerformanceActivation.gs',handler:'executarDesempenhoFcV1',install:'fcPerformanceEnsureHourlyTrigger_'}
]) {
  const source = readFileSync(new URL('../'+file,import.meta.url),'utf8');
  test(`${station} replaces only its old trigger and keeps one hourly installation`,()=>{
    const trigger=(name,id)=>({getHandlerFunction:()=>name,getUniqueId:()=>id});
    const previous=trigger(handler,'minute-15'),unrelated=trigger('sincronizarDados','operational');
    const triggers=new Set([previous,unrelated]);
    const settings=new Map();
    const props={getProperty:key=>settings.get(key),setProperty:(key,value)=>settings.set(key,value)};
    let created=0;
    const context=vm.createContext({PropertiesService:{getScriptProperties:()=>props},ScriptApp:{
      getProjectTriggers:()=>[...triggers],deleteTrigger:item=>triggers.delete(item),
      newTrigger:name=>({timeBased:()=>({everyHours:hours=>({create(){
        assert.equal(hours,1);
        const item=trigger(name,String(++created));triggers.add(item);return item;
      }})})})
    }});
    vm.runInContext(source,context);
    context[install](props);
    context[install](props);
    assert.equal(created,1);
    assert.deepEqual([...triggers].map(item=>item.getUniqueId()),['operational','1']);
  });
}
