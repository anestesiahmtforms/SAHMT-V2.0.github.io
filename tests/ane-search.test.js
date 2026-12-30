import test from 'node:test';
import assert from 'node:assert/strict';
import {aneDirectory} from '../src/ane-directory.js';
import {matchAne} from '../src/ane-search.js';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

test('ANE · pesquisa local por termo, permissão e pasta',()=>{
 const list=review=>aneDirectory({flags:{review,hub:true,participant:true,labels:true,checklist:true,admin:review,tools:true,quarters:true},
  allowed:key=>!['operacao/etiquetas','indicadores'].includes(key),resolve:()=>false,go(){}});
 for(const word of ['etiqueta','rop']){
  const blocked=matchAne(list(false),word);
  assert.ok(blocked.length&&blocked.every(r=>r.text&&!r.open));
 }
 assert.equal(list(false).some(r=>r.key.startsWith('fi-control|')),false);
 assert.match(matchAne(list(true),'etiqueta')[0].group,/desativada/i);
 assert.match(matchAne(list(false),'vacina').find(r=>r.open).title,/VACINAL/);
 assert.match(matchAne(list(false),'manutencao').find(r=>r.open).title,/Checklist/);
 assert.match(matchAne(list(false),'checklis').find(r=>r.open).title,/Checklist/);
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
   search:async()=>allowed?[{key:'read',title:'Manual',text:'Somente consulta',group:'Orientações'},{key:'x',title:'Escala diária',group:'Operação',open:()=>opens++}]:[],
   request:async input=>{if(input.issue!=='bank')calls++;return {items:['Dica','Outra dica']}}});
 });
 const host=page.locator('[data-luna]');
 for(const allowed of [false,true]){
  await page.emulateMedia({reducedMotion:allowed?"reduce":"no-preference"});
  const checkBurst=async selector=>{
   if(allowed){assert.equal(await host.locator('.jet').count(),0);return;}
   await host.locator(selector).evaluate(el=>{
    const root=el.getRootNode(),letters=root.querySelectorAll('.jet b');
    if(letters.length<144||!el.getAnimations().length)throw Error('Sequência ausente em '+[el.id,letters.length,el.getAnimations().length,el.innerText,root.querySelector('header').innerText]);
    for(const anim of root.getAnimations()){anim.pause();anim.currentTime=1220*.56;}
    if(getComputedStyle(el).opacity!=='0')throw Error('O texto apareceu antes da explosão');
    for(const anim of root.getAnimations())if(Number.isFinite(anim.effect.getComputedTiming().endTime))anim.finish();
   });
  };
  await host.locator('#mascot').click();
  assert.ok(await host.locator('#activity-body').isHidden());
  assert.equal(await host.locator('.jet').count(),0);
  await host.locator('#more').click();
  await checkBurst('#activity-body');
  await host.locator('#search').click();
  await checkBurst('#search-count');
  await host.locator('#search-input').fill('manual');
  await host.locator('#matches button').waitFor();
  await checkBurst('#matches');
  await host.locator('#matches button').click();
  await checkBurst('#matches');
  assert.equal(await host.locator('article').innerText(),'Somente consulta');
  await host.locator('#search-pane > button').click();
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
test('ANE mantém Governança sem oferecer Funcional ou classificação',()=>{
 const list=aneDirectory({flags:{hub:true,functional:true,scores:true,review:true,team:true},
  allowed:()=>true,resolve:()=>true,go(){}});
 assert.ok(list.some(row=>row.key.startsWith('management-hub|')));
 assert.ok(!list.some(row=>/^functional[|/-]/.test(row.key)));
});
