import test from 'node:test';
import assert from 'node:assert/strict';
import {aneDirectory} from '../src/ane-directory.js';
import {matchAne} from '../src/ane-search.js';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

test('ANE · pesquisa local por termo, permissão e pasta',()=>{
 const list=review=>aneDirectory({flags:{review,hub:true,participant:true,labels:true,checklist:true,admin:review,tools:true,quarters:true},
  allowed:key=>!['operacao/etiquetas','indicadores'].includes(key),resolve:()=>false,go(){}});
 assert.equal(matchAne(list(false),'etiqueta').length,0);
 assert.equal(matchAne(list(false),'rop').length,0);
 assert.equal(matchAne(list(false),'administrativa').length,0);
 assert.match(matchAne(list(true),'etiqueta')[0].group,/Desativada/);
 assert.match(matchAne(list(false),'vacina')[0].title,/VACINAL/);
 assert.match(matchAne(list(false),'manutencao')[0].title,/Checklist/);
 assert.match(matchAne(list(false),'checklis')[0].title,/Checklist/);
});
for(const engine of [chromium,webkit])test('Pesquisa · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
 page.setDefaultTimeout(4300);
 const b=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
 await page.addScriptTag({content:b.outputFiles[0].text});
 await page.evaluate(()=>{
  window.allowed=true;window.opens=0;window.calls=0;
  Ane.mountLuna({uid:'one',mode:'team',route:'home',active:()=>true,available:()=>true,
   search:async()=>allowed?[{key:'x',title:'Escala diária',group:'Operação',open:()=>opens++}]:[],
   request:async input=>{if(input.issue!=='bank')calls++;return {items:['Dica']}}});
 });
 const host=page.locator('[data-luna]');
 for(const allowed of [false,true]){
  await host.locator('#mascot').click();await host.locator('#search').click();
  await host.locator('#search-input').fill('diaria');
  const link=host.locator('#matches button');await link.waitFor();
  assert.equal(await host.locator('#bubble').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.evaluate(value=>window.allowed=value,allowed);await link.click();
  if(!allowed){
   await host.locator('#close').click();await page.evaluate(()=>window.allowed=true);
   assert.equal(await page.evaluate(()=>opens),0);
  }
 }
 assert.deepEqual(await page.evaluate(()=>[opens,calls]),[1,0]);
 }finally{await browser.close()}
});