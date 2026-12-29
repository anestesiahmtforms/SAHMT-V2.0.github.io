import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const bundle=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
for(const engine of [chromium,webkit])test('ANE · lista no alto, retorno e conclusão confirmada · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-29T10:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T10:01Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   const user={};
   window.backCount=0;window.done=false;window.partial=false;
   window.tasks=['001','002','003','004','005','006'];
   window.mount=route=>{
    window.stopAne?.();
    window.stopAne=Ane.mountLuna({uid:'one',mode:'team',route,activitySession:user,active:()=>true,available:()=>true,
     returnHome:()=>{backCount++;mount('home');},
     personal:()=>({items:[],partial}),readActivities:async()=>tasks.map(id=>({
      id:'screen:gra-'+id,activityId:'gra-'+id,priority:true,dueAt:Date.parse('2026-12-31T23:59:59-03:00'),
      title:'Análise de ocorrências · Fase I · GRA4 '+id+(id==='002'?' / GRA4 007 / GRA4 008 · OCORRÊNCIAS AGRUPADAS':''),
      open:()=>mount('occurrences')
     }))});
   };
   window.confirmTask=id=>{
    tasks=tasks.filter(x=>x!==id);
    window.dispatchEvent(new CustomEvent('sahmt-gra-completed',{detail:{id}}));
   };
   mount('home');
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble'),items=host.locator('#personal button');
  const tick=async()=>page.clock.runFor(1800);
  await tick();
  assert.equal(await items.count(),6);
  for(const [width,height] of [[375,667],[320,568],[844,390],[1366,768]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
   const geometry=await bubble.evaluate(el=>{
    const b=el.getBoundingClientRect(),icon=el.getRootNode().host.getBoundingClientRect();
    const list=el.querySelector('#personal'),scroll=el.querySelector('#activity-body');
    return {corner:icon.left<28&&icon.top<28,inside:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,
      fits:el.scrollWidth<=el.clientWidth+1&&[...list.children].every(btn=>btn.scrollWidth<=btn.clientWidth+1),
      expanded:!!scroll&&scroll.scrollHeight<=scroll.clientHeight+1&&el.scrollHeight<=el.clientHeight+1};
   });
   assert.ok(geometry.corner&&geometry.inside&&geometry.fits,JSON.stringify({width,geometry}));
   if(width===375||width===1366)assert.ok(geometry.expanded,'Todos os seis itens em '+width);
  }
  const openFirst=async()=>{await items.first().evaluate(b=>b.click());await tick();};
  await openFirst();
  await page.evaluate(()=>mount('home'));await tick();
  assert.equal(await items.count(),6);
  assert.equal(await page.evaluate(()=>backCount),0);
  for(const id of ['001','002','003','004','005']){
   await openFirst();
   await page.evaluate(id=>confirmTask(id),id);await tick();
   assert.equal(await items.count(),6-Number(id));
   assert.equal(await host.locator('[data-finished]').count(),0);
  }
  await openFirst();
  await page.evaluate(()=>{partial=true;confirmTask('006');});await tick();
  assert.equal(await page.evaluate(()=>backCount),6);
  assert.equal(await host.locator('[data-finished]').count(),0);
  await page.evaluate(()=>{partial=false;window.dispatchEvent(new Event('sahmt-deadlines-changed'));});
  await page.clock.runFor(780);
  assert.match(await bubble.innerText(),/Obrigado!.*contribuição/i);
  assert.ok(await host.locator('.ane-spray i').count()>=12);
  await page.clock.runFor(7000);
  assert.equal(await host.locator('.ane-spray').count(),0);
  assert.ok(await bubble.isVisible());
  await host.locator('#close').evaluate(b=>b.click());await tick();
  await page.evaluate(()=>mount('home'));await tick();
  assert.ok(await bubble.isHidden());
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>{tasks=['007'];mount('home');});await tick();
  await openFirst();await page.evaluate(()=>confirmTask('007'));await tick();
  assert.match(await bubble.innerText(),/Obrigado!/);
  assert.equal(await host.locator('.ane-spray').count(),0);
  await page.evaluate(()=>{tasks=['008'];mount('home');});await tick();
  await openFirst();
  await page.evaluate(()=>{confirmTask('009');tasks=[];mount('home');});await tick();
  assert.ok(await bubble.isHidden(),'Uma atividade que apenas desapareceu não deve iniciar a comemoração');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
