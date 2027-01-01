import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

for(const engine of [chromium,webkit])test('ANE reage uma vez por faixa de atividades em '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:760}});
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
   export {mountLuna} from './src/luna.js';
   export {renderFunctionalTotalPerformance as render} from './src/functional-total-performance.js';
  `},bundle:true,format:'iife',globalName:'Ane',write:false,define:{'import.meta.env':'{}'}});
  await page.setContent('<dialog id="fk-detail" style="width:300px;height:550px"><h2>DESEMPENHO</h2><div id="scores"></div></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.draw=(value)=>document.querySelector('#scores').innerHTML=Ane.render({activityPercentage:value,functionalPercentage:100});
   window.stopAne=Ane.mountLuna({uid:'test',mode:'team',route:'functional',active:()=>true,available:()=>true});
   draw(null);document.querySelector('dialog').showModal();
  });
  const jet=page.locator('.performance-jet'),letters=jet.locator('b');
  await page.locator('dialog [data-luna]').waitFor();
  assert.equal(await jet.count(),0);
  for(const [value,color] of [[40,'rgb(255, 48, 60)'],[60,'rgb(255, 218, 0)'],[90,null]]){
   await page.evaluate(v=>draw(v),value);
   await page.waitForFunction(c=>{
    const layer=document.querySelector('[data-luna]').shadowRoot.querySelector('.performance-jet');
    return layer&&(c?layer.querySelector('b')?.style.color===c:layer.textContent.includes('PARABÉNS!'));
   },color,{timeout:4000});
   assert.equal(await jet.count(),1);
   assert.equal(await letters.count(),color?32:54);
   assert.equal(await jet.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
   if(!color)assert.equal(await letters.evaluateAll(nodes=>new Set(nodes.map(n=>n.style.color)).size),5);
  }
  await jet.waitFor({state:'detached',timeout:5000});
  await page.evaluate(()=>draw(95));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await jet.count(),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>document.querySelector('dialog').close());
  await page.locator('body > [data-luna]').waitFor();
  await page.evaluate(()=>document.querySelector('dialog').showModal());
  await jet.locator('strong').waitFor();
  assert.equal(await letters.count(),0);
  await page.evaluate(()=>stopAne());
  assert.equal(await jet.count(),0);
 }finally{await browser.close();}
});
