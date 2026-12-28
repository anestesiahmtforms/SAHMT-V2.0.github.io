import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
for(const engine of [chromium,webkit])test('ANE no cartão, formulário e modal · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
 const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  page.setDefaultTimeout(3500);
  await page.setContent('<style>body{background:#0c2d41;font:16px system-ui}dialog{border:0;border-radius:12px;padding:24px}input{display:block;padding:10px}</style><dialog><h2>Etiquetas</h2><form><input required type="number" min="0"><button>Salvar</button></form></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.requests=[];
   window.end=Luna.mountLuna({uid:'sample',mode:'team',route:'home',active:()=>true,available:()=>true,
    request:async data=>{requests.push(data);return {tip:'Confira a unidade do valor.'}}});
   document.querySelector('dialog').showModal();
  });
  const root=page.locator('dialog [data-luna]');
  await root.waitFor();
  assert.match(await root.locator('#mascot').getAttribute('aria-label'),/^ANE /);
  assert.match(await root.locator('header').textContent(),/^ANE /);
  await page.fill('input','-733');
  await page.press('input','Tab');
  await root.locator('#review').waitFor();
  assert.equal(await root.locator('.jet').count(),1);
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'red');
  assert.equal(await page.evaluate(()=>requests.length),0);
  assert.equal(await root.locator('#more').textContent(),'Dicas');
  await root.locator('#more').click();
  await root.getByText('Confira a unidade do valor.').waitFor();
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'blue');
  assert.deepEqual(await page.evaluate(()=>requests),[{topic:'labels',issue:'range'}]);
  assert.equal(await page.inputValue('input'),'-733');
  const b=await root.locator('section').boundingBox();
  assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=800);
  await root.locator('#review').click();
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'INPUT');
  await page.fill('input','');await page.press('input','Tab');
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'yellow');
  await page.evaluate(()=>document.querySelector('form').checkValidity());
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'red');
  await page.fill('input','2');
  await page.evaluate(()=>document.querySelector('dialog').close());
  await page.locator('body > [data-luna]').waitFor();
  await page.evaluate(()=>{
   document.body.insertAdjacentHTML('beforeend','<footer class="home-welcome" style="position:fixed;bottom:10px;width:95%;color:white"><div class="home-welcome__copy" data-week-ready="true">Indicador da semana</div></footer>');
   document.querySelector('footer div').dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
  });
  await page.locator('[data-injecting]').waitFor();
  assert.equal(await page.locator('#wrap').getAttribute('data-tone'),'green');
  assert.equal(await page.locator('[data-injecting] .jet').count(),1);
  const phases=await page.evaluate(()=>{
   const host=document.querySelector('[data-injecting]'),shadow=host.shadowRoot;
   const animations=shadow.getAnimations();
   const levels=[.4,.53,.69].map(part=>{
    for(const a of animations){a.pause();a.currentTime=3450*part;}
    const read=id=>new DOMMatrix(getComputedStyle(shadow.querySelector(id)).transform);
    const jet=shadow.querySelector('.jet b').getBoundingClientRect();
    return [read('#liquid').d,read('#plunger').f,jet.y+jet.height/2-document.querySelector('footer').getBoundingClientRect().top];
   });
   for(const a of animations)a.play();
   return levels;
  });
  assert.ok(phases[0][0]>phases[1][0]&&phases[1][0]>phases[2][0]&&phases[2][0]<.05);
  assert.ok(phases[0][1]<phases[1][1]&&phases[2][1]>20&&phases[1][2]>5);
  await page.locator('[data-injecting]').waitFor({state:'detached',timeout:6500});
  assert.equal(await page.locator('[data-luna] .jet').count(),0);
  assert.equal(await page.locator('footer div').evaluate(e=>getComputedStyle(e).opacity),'1');
  await page.evaluate(()=>window.end());
  assert.equal(await page.locator('[data-luna]').count(),0);
  await page.close();
 }
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · minha situação e abertura de pendência · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  const page=await browser.newPage({viewport:{width:390,height:740}});
  page.setDefaultTimeout(4800);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.mine={items:[],score:{points:60,maximum:100}};
   window.stopAne=Luna.mountLuna({uid:'demo',mode:'team',route:'home',active:()=>true,available:()=>true,personal:()=>mine});
  });
  const button=page.locator('[data-luna] #mascot');
  for(const color of ['green','yellow','red']){
   await button.click();
   await page.locator('[data-luna] #status').click();
   assert.equal(await page.locator('[data-luna] #wrap').getAttribute('data-tone'),color);
   if(color==='yellow'){
    await page.locator('[data-luna] #personal button').click();
    assert.ok(await page.evaluate(()=>window.opened));
    await page.evaluate(()=>mine.score.points=59);
   }else{
    await page.locator('[data-luna] #close').click();
    await page.evaluate(()=>mine.items=[{id:'abc',dueAt:Date.now(),title:'Atividade',late:true,open:()=>window.opened=true}]);
   }
  }
  await page.evaluate(()=>stopAne());
 }finally{await browser.close();}
});
