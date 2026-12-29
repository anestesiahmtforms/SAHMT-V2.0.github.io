import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
for(const engine of [chromium,webkit])test('Balão acompanha tela e teclado · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:{width:375,height:800}});
 page.setDefaultTimeout(5000);
 const b=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
 await page.addScriptTag({content:b.outputFiles[0].text});
 await page.evaluate(()=>{
  Ane.mountLuna({uid:'one',mode:'team',route:'home',active:()=>true,available:()=>true,
   search:async()=>Array.from({length:35},(_,i)=>({key:String(i),title:'Manual '+i+(i===0?' exclusivo':''),text:'Exemplo',group:'Orientações'})),
   request:async()=>({items:['Dica']})});
 });
 const host=page.locator('[data-luna]');
 const button=host.locator('#mascot');
 assert.equal(await button.evaluate(el=>getComputedStyle(el,'::before').backgroundImage),'none');
 const before=await button.boundingBox();
 await page.mouse.move(before.x+20,before.y+20);await page.mouse.down();await page.mouse.move(200,300);await page.mouse.up();
 assert.deepEqual(await button.boundingBox(),before);
 await host.locator('#mascot').click();await host.locator('#search').click();
 const input=host.locator('#search-input'),panel=host.locator('#bubble');
 await input.fill('exclusivo');
 await host.locator('#matches button').first().waitFor();
 assert.ok(await panel.evaluate(p=>p.clientHeight>=p.scrollHeight-1));
 await input.fill('manual');
 await page.evaluate(()=>{
  Object.defineProperty(visualViewport,'height',{value:362});
  Object.defineProperty(visualViewport,'offsetTop',{value:60});
  visualViewport.dispatchEvent(new Event('resize'));
 });
 assert.ok(await panel.evaluate(p=>{
  const r=p.getBoundingClientRect(),m=p.querySelector('#matches');
  return r.top>=60&&r.bottom<=422&&r.width<=375&&m.clientHeight>0&&m.scrollHeight>m.clientHeight;
 }));
 await host.locator('#matches button').last().scrollIntoViewIfNeeded();
 }finally{await browser.close();}
});
