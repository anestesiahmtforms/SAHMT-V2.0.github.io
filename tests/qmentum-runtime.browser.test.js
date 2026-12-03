import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

test('saving on return preserves the entry across write, unit, year and definition failures',async()=>{
 const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}});
 let browser;
 try {
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=server.config.base;
  const engine=process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
  browser=await engine.launch({headless:true,...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})});const page=await browser.newPage();
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+base+'tests/fixtures/qmentum-runtime.html');
  await page.evaluate(async base=>{
   const {mountQmentumModule}=await import(base+'src/qmentum-ui.js'),{initialDefinitions,emptyInputs}=await import(base+'src/qmentum-catalog.js');
   const definitions=initialDefinitions(),year=2026,month=11,period='2026-11';
   const state={year,month,period,failedUnit:null,failedYear:null,failedDefinition:false,failedWrite:true,writes:[],drafts:new Map(),definitionReads:0};
   const record={unitId:'unit-a',year,month,period,version:1,status:'DRAFT',definitionVersion:1,referenceDate:period+'-01',inputs:emptyInputs()};
   record.inputs.counts.electiveEligible=8;
   record.inputs.comment='Nota existente';
   const repo={
    open:async()=>({access:{role:'manager'},units:[{unitId:'unit-a',name:'Unit A'},{unitId:'unit-b',name:'Unit B'}],definitions}),
    year:async(unit,y)=>{if(unit===state.failedUnit||y===state.failedYear)throw Error('synthetic offline');return [{...structuredClone(record),unitId:unit,year:y,definitionVersion:state.failedDefinition?2:1}];},
    definition:async version=>{state.definitionReads++;if(version===2)throw Error('synthetic definition failure');return structuredClone(definitions);},
    save:async input=>{
     if(state.failedWrite)throw Error('QMENTUM_WRITE_UNAVAILABLE');
     if(record.version!==input.baseVersion)throw Error('QMENTUM_VERSION_CONFLICT');
     state.writes.push(structuredClone(input));
     Object.assign(record,{inputs:structuredClone(input.inputs),version:record.version+1});
     return {version:record.version};
    }
   };
   const key=s=>[s.uid,s.unitId,s.period].join(':');
   const drafts={read:s=>structuredClone(state.drafts.get(key(s))||null),save:(s,value)=>state.drafts.set(key(s),structuredClone(value)),remove:s=>state.drafts.delete(key(s))};
   window.runtime=state;window.runtime.cleanup=await mountQmentumModule(document.querySelector('#root'),{repository:repo,uid:'synthetic-runtime',drafts,now:new Date('2026-11-20T12:00:00-03:00')});
  },base);
  const openEditor=async()=>{
   await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
   await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  };
  const returnHome=async()=>{
   for(let level=0;level<2;level++)await page.locator('[data-qm-close]').click();
  };
  await openEditor();
  const originalTitle=await page.locator('#qm-dialog-title').innerText();
  const originalDate=await page.evaluate(()=>window.runtime.period+'-01');
  await page.locator('[data-count="techniqueChanges"]').fill('-1');
  await page.locator('dialog [data-qm-close]').click();
  await page.getByText(/Preencha contagens inteiras/).waitFor();
  await page.locator('[data-count="techniqueChanges"]').fill('7');
  await page.locator('dialog [data-qm-close]').click();
  await page.getByText(/Não foi possível confirmar o salvamento/).waitFor();
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'7');
  assert.equal(await page.evaluate(()=>window.runtime.drafts.size),1);
  await page.evaluate(()=>window.runtime.failedWrite=false);
  await returnHome();
  const originalYear=await page.locator('#qm-year').inputValue();
  await page.evaluate(()=>window.runtime.failedUnit='unit-b');
  await page.locator('#qm-unit').selectOption('unit-b');
  await page.waitForFunction(()=>document.querySelector('.qm-module-status').textContent.includes('Não foi possível'));
  assert.equal(await page.locator('#qm-unit').inputValue(),'unit-a');
  await openEditor();
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'7');
  assert.equal(await page.evaluate(()=>window.runtime.writes[0].unitId),'unit-a');
  assert.equal(await page.evaluate(()=>window.runtime.writes[0].referenceDate),originalDate);
  assert.deepEqual(await page.evaluate(()=>{const {inputs}=window.runtime.writes[0];return [inputs.counts.electiveEligible,inputs.comment];}),[8,'Nota existente']);
  await page.locator('[data-count="techniqueChanges"]').fill('9');
  const nextYear=await page.evaluate(()=>{window.runtime.failedYear=window.runtime.year+1;return window.runtime.failedYear;});
  await returnHome();
  await page.locator('#qm-year').selectOption(String(nextYear));
  await page.waitForFunction(()=>document.querySelector('.qm-module-status').textContent.includes('Não foi possível'));
  assert.equal(await page.locator('#qm-year').inputValue(),originalYear);
  await openEditor();
  assert.equal(await page.locator('#qm-dialog-title').innerText(),originalTitle);
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'9');
  await returnHome();
  await page.evaluate(()=>{window.runtime.failedYear=null;window.runtime.failedDefinition=true;});
  await page.locator('#qm-year').selectOption(String(nextYear));
  await page.waitForFunction(()=>document.querySelector('.qm-module-status').textContent.includes('Não foi possível'));
  assert.equal(await page.locator('#qm-year').inputValue(),originalYear);
  await openEditor();
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'9');
  assert.equal(await page.evaluate(()=>window.runtime.drafts.size),0);
  assert.equal(await page.evaluate(()=>window.runtime.writes.length),2);
  await page.evaluate(()=>window.runtime.cleanup());
 } finally {await browser?.close();await server.close();}
});
