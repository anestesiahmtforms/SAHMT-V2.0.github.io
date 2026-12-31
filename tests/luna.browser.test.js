import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
// The permanent bank is independent of optional generation. Keep the latter
// offline (or counted) in these tests while serving actual team reminders.
const withBank=()=>build({stdin:{resolveDir:process.cwd(),contents:`
 export * from './src/luna.js';
 import {topics,extraTips} from './src/luna-topics.js';
 import {teamTips} from './src/ane-repertoire.js';
 export const advisor=(generate,items)=>input=>input.issue==='bank'
  ?{items:items||[...(teamTips[input.topic]||[]),topics[input.topic][1],...extraTips[input.topic]]}
  :generate(input);`},bundle:true,write:false,format:'iife',globalName:'Luna'});
for(const engine of [chromium,webkit])test('ANE · primeiro o rodapé, depois só os links liberados e, ao voltar, o que resta · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:820},reducedMotion:'no-preference'});
  page.setDefaultTimeout(7800);
  await page.setContent(`<footer class="home-welcome" style="position:fixed;bottom:10px;width:94%;height:96px"><div class="home-welcome__copy"></div></footer>
   <button data-ane-pending="Cadastro" data-progress-color="yellow">Cadastro</button>
   <button data-ane-pending="Encerrada" data-progress-color="blue">Encerrada</button>
   <button data-ane-pending="Concluída" data-progress-color="green">Concluída</button>
   <button data-ane-pending="Inativa" disabled>Inativa</button>
   <button data-progress-color="red">Pasta</button><dialog><h2>Participação</h2></dialog>`);
  await page.addScriptTag({content:(await withBank()).outputFiles[0].text});
  await page.evaluate(()=>{
   window.opens=[];window.reads=0;
   const open=()=>{opens.push('Clima');document.querySelector('dialog').showModal();};
   window.tasks=[{id:'clima',title:'Clima',open,dueAt:Date.now()+3600000},
    {id:'prazo',title:'Vencida',dueAt:Date.now()-10000,open:()=>opens.push('Vencida')},
    {id:'livre',title:'Avaliação',open:()=>opens.push('Avaliação')},
    ...['closed','completed','unavailable','opened'].map(id=>({id,title:id,open,[id]:true}))];
   window.home=()=>{
    window.stopAne?.();
    window.stopAne=Luna.mountLuna({uid:'local',route:'home',mode:'team',active:()=>true,available:()=>true,
     request:()=>{reads++;return {items:['Dica solicitada.']};},personal:()=>({items:[]}),readActivities:async()=>tasks});
   };
   home();
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble'),rows=host.locator('#personal button');
  await page.waitForTimeout(950);
  assert.ok(await bubble.isHidden());
  await page.evaluate(()=>{
   const copy=document.querySelector('.home-welcome__copy');
   copy.textContent='Informação do dia';copy.dataset.weekReady='true';
   copy.dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
  });
  await page.locator('[data-injecting]').waitFor();
  await page.waitForTimeout(1050);
  assert.ok(await bubble.isHidden());
  await rows.nth(3).waitFor();
  assert.equal(await page.locator('[data-injecting]').count(),0);
  assert.deepEqual(await rows.evaluateAll(list=>list.map(b=>[b.dataset.id,b.dataset.progress,b.querySelector('b').textContent])),
   [['prazo','red','Abrir ›'],['clima','yellow','Abrir ›'],['screen:Cadastro','yellow','Abrir ›'],['livre','red','Abrir ›']]);
  assert.ok(await rows.evaluateAll(list=>list.every(b=>b.scrollWidth<=b.clientWidth+1)));
  await rows.nth(1).click();
  await page.locator('dialog [data-luna]').waitFor();
  assert.ok(await bubble.isHidden());
  await page.evaluate(()=>{window.tasks=tasks.filter(t=>t.id!=='clima');document.querySelector('dialog').close();});
  await rows.nth(2).waitFor();
  assert.deepEqual(await rows.evaluateAll(list=>list.map(b=>b.dataset.id)),['prazo','screen:Cadastro','livre']);
  await page.evaluate(()=>document.querySelector('[data-ane-pending="Cadastro"]').dataset.progressColor='green');
  await rows.nth(2).waitFor({state:'detached'});
  await rows.first().click();
  await page.evaluate(()=>{window.tasks=tasks.filter(t=>t.id==='livre');home();});
  await rows.first().waitFor();
  assert.equal(await rows.first().getAttribute('data-id'),'livre');
  assert.equal(await page.locator('[data-injecting]').count(),0);
  assert.deepEqual(await page.evaluate(()=>[opens,reads]),[['Clima','Vencida'],0]);
  await page.evaluate(()=>{window.tasks=[];window.dispatchEvent(new Event('sahmt-activities-changed'));});
  await bubble.waitFor({state:'hidden'});
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  await bubble.getByText('Dica solicitada.').waitFor();
  assert.equal(await page.evaluate(()=>reads),1);
 }finally{await browser.close();}
});
for(const engine of [chromium,webkit])test('ANE · falha do rodapé não bloqueia os acessos e um link desativado não abre · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.setContent('<footer class="home-welcome"><div class="home-welcome__copy"></div></footer>');
  await page.addScriptTag({content:(await withBank()).outputFiles[0].text});
  await page.evaluate(()=>{
   window.enabled=true;window.opens=0;window.reads=0;
   window.mount=()=>Luna.mountLuna({uid:'isolated',route:'home',mode:'team',active:()=>true,available:()=>true,
    request:()=>{reads++;return {items:['Dica']};},personal:()=>({items:[
     {id:'item',title:'Minha tarefa',valid:()=>enabled,open:()=>opens++}]})});
   window.cleanup=mount();
  });
  const root=page.locator('[data-luna]'),bubble=root.locator('#bubble');
  await page.clock.runFor(2000);
  assert.ok(await bubble.isHidden());
  await page.clock.runFor(5000);
  assert.ok(await bubble.isVisible());
  await page.evaluate(()=>{
   cleanup();
   window.cleanup=mount();
   const copy=document.querySelector('.home-welcome__copy');
   copy.dataset.weekSettled='true';
   copy.dispatchEvent(new Event('sahmt-week-settled',{bubbles:true}));
  });
  await page.clock.runFor(1000);
  assert.ok(await bubble.isVisible());
  await root.locator('#personal button').evaluate(b=>{window.enabled=false;b.click();});
  await page.clock.runFor(6500);
  assert.ok(await bubble.isHidden());
  assert.deepEqual(await page.evaluate(()=>[opens,reads]),[0,0]);
 }finally{await browser.close();}
});
for(const engine of [chromium,webkit])test('ANE prioriza o vencimento, repete após dispensa e retoma as dicas depois de concluir · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:720},reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.addScriptTag({content:(await withBank()).outputFiles[0].text});
  await page.evaluate(()=>{
   window.opens=0;window.checks=0;window.reads=0;
   window.tasks=[{id:'other',title:'Pesquisa',open:()=>{}},{id:'g',title:'GRA1C 001',priority:true,
    dueAt:Date.parse('2026-12-31T23:59:59-03:00'),open:()=>opens++}];
   window.stopAne=Luna.mountLuna({uid:'local',route:'labels',mode:'team',active:()=>true,available:()=>true,
    request:()=>{reads++;return {items:['Confira a data.']};},personal:()=>({items:tasks}),refreshOccurrences:async()=>checks++});
  });
  await page.clock.runFor(2000);
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  assert.match(await bubble.innerText(),/Prioridade.*Análise de ocorrências.*GRA1C 001.*31\/12\/2026/s);
  assert.ok(await host.locator('#mascot').evaluate(el=>el.hasAttribute('data-urgent')));
  assert.ok(await host.locator('#more').isHidden());
  const iconColor=()=>host.locator('#mascot').evaluate(el=>getComputedStyle(el).backgroundImage);
  assert.ok((await iconColor()).includes('rgb(237, 179, 0)'));
  await host.locator('#mascot').evaluate(el=>el.dataset.messages='1');
  assert.ok((await iconColor()).includes('rgb(171, 16, 29)'));
  assert.ok(await host.locator('#angry').isVisible());
  assert.ok(await host.locator('#alert-letters b').first().isHidden());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await host.locator('#close').evaluate(b=>b.click());
  const drops=host.locator('#alert-letters b');
  assert.ok(await drops.first().isVisible());
  assert.deepEqual(await drops.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color)),['rgb(255, 227, 54)','rgb(255, 72, 72)','rgb(255, 227, 54)','rgb(255, 72, 72)']);
  await page.emulateMedia({reducedMotion:'reduce'});
  await host.locator('#mascot').evaluate(el=>delete el.dataset.messages);
  assert.ok((await iconColor()).includes('rgb(237, 179, 0)'));
  assert.equal(await host.locator('#pose').evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.clock.fastForward(299000);
  assert.ok(await bubble.isHidden());
  await page.clock.runFor(2200);
  assert.ok(await bubble.isVisible());
  await host.locator('#invite').evaluate(b=>b.click());
  assert.deepEqual(await page.evaluate(()=>[opens,checks,reads]),[1,1,0]);
  await page.evaluate(()=>{window.tasks=[];window.dispatchEvent(new Event('sahmt-deadlines-changed'));});
  await page.clock.runFor(1000);
  assert.equal(await host.locator('#mascot').getAttribute('data-urgent'),null);
  await host.locator('#mascot').evaluate(b=>b.click());
  await host.locator('#more').click();
  assert.match(await bubble.innerText(),/Confira a data/);
  await page.evaluate(()=>stopAne());
 }finally{await browser.close();}
});
for(const engine of [chromium,webkit])test('ANE · expressões, ansiedade e retorno ao estado anterior · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:720},reducedMotion:'no-preference'});
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.addScriptTag({content:(await withBank()).outputFiles[0].text});
  await page.evaluate(()=>{
   window.tasks=[];
   window.stopAne=Luna.mountLuna({uid:'mood',route:'home',mode:'team',active:()=>true,available:()=>true,
    personal:()=>({items:tasks})});
   window.react=correct=>window.dispatchEvent(new CustomEvent('sahmt-answer-feedback',{detail:{correct}}));
  });
  const host=page.locator('[data-luna]'),button=host.locator('#mascot');
  const faces=()=>host.locator('#face>g').evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).display!=='none').map(n=>n.id));
  const bounds=await button.boundingBox();
  assert.deepEqual(await faces(),['smile']);
  await button.evaluate(b=>b.click());
  assert.deepEqual(await faces(),['calm']);
  await button.evaluate(b=>b.click());
  await page.evaluate(()=>{tasks.push({id:'g',title:'Ocorrência',priority:true,dueAt:Date.now()+60000,open:()=>{}});
   window.dispatchEvent(new Event('sahmt-deadlines-changed'));});
  await page.clock.runFor(2300);
  assert.deepEqual(await faces(),['alert-face']);
  assert.equal(await host.locator('#pose').evaluate(el=>getComputedStyle(el).animationName),'ane-urgent');
  await page.evaluate(()=>react(false));
  assert.deepEqual(await faces(),['disappointed']);
  await page.clock.runFor(500);
  await page.evaluate(()=>react(true));
  assert.deepEqual(await faces(),['delight']);
  await page.clock.runFor(3300);
  assert.deepEqual(await faces(),['alert-face']);
  assert.deepEqual(await button.boundingBox(),bounds);
  await page.evaluate(()=>stopAne());
 }finally{await browser.close();}
});
for(const engine of [chromium,webkit])test('ANE no cartão, formulário e modal · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
 const bundle=await withBank();
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  page.setDefaultTimeout(3500);
  await page.setContent('<style>body{background:#0c2d41;font:16px system-ui}dialog{border:0;border-radius:12px;padding:24px}input{display:block;padding:10px}</style><dialog><h2>Etiquetas</h2><form><input required type="number" min="0"><button>Salvar</button></form></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.requests=[];
   window.end=Luna.mountLuna({uid:'sample',mode:'team',route:'home',active:()=>true,available:()=>true,
    request:Luna.advisor(async data=>{requests.push(data);return {tip:'Confira a unidade do valor.'}},['Confira o preenchimento.'])});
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
  assert.ok(await root.locator('#alarm').isVisible());
  assert.equal(await page.evaluate(()=>requests.length),0);
  assert.equal(await root.locator('#more').textContent(),'Dicas');
  await root.locator('#more').click();
  await root.getByText('Confira a unidade do valor.').waitFor();
  assert.equal(await root.locator('#more').textContent(),'Dicas');
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'blue');
  assert.deepEqual(await page.evaluate(()=>requests),[{topic:'labels',issue:'range'}]);
  assert.equal(await page.inputValue('input'),'-733');
  const b=await root.locator('section').boundingBox();
  assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=800);
  const box=await page.locator('dialog').boundingBox();
  const outside=b.x+b.width<=box.x||b.x>=box.x+box.width||b.y+b.height<=box.y||b.y>=box.y+box.height;
  assert.ok(outside,'ANE fora do banner em '+width+'px');
  await root.locator('#review').click();
  assert.ok(await root.locator('#bubble').isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'INPUT');
  await page.fill('input','');await page.press('input','Tab');
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'yellow');
  await page.evaluate(()=>document.querySelector('form').checkValidity());
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'red');
  await page.fill('input','2');
  assert.ok(await root.locator('#bubble').isHidden());
  await page.evaluate(()=>document.querySelector('dialog').close());
  await page.locator('body > [data-luna]').waitFor();
  await page.evaluate(()=>{
   document.body.insertAdjacentHTML('beforeend','<footer class="home-welcome" style="position:fixed;bottom:10px;width:95%;height:100px;color:white"><div class="home-welcome__copy" data-week-ready="true">Indicador da semana</div></footer>');
   document.querySelector('footer div').dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
  });
  await page.locator('[data-injecting]').waitFor();
  assert.equal(await page.locator('#wrap').getAttribute('data-tone'),'green');
  assert.equal(await page.locator('[data-injecting] .jet').count(),1);
  const burst=page.locator('[data-injecting] .jet b');
  assert.ok(await burst.count()>=144);
  assert.equal(await burst.evaluateAll(items=>new Set(items.map(i=>getComputedStyle(i).color)).size),5);
  const phases=await page.evaluate(()=>{
   const host=document.querySelector('[data-injecting]'),shadow=host.shadowRoot;
   const target=document.querySelector('footer div');
   const animations=[...shadow.getAnimations(),...target.getAnimations()];
   const card=target.parentElement.getBoundingClientRect();
   for(const a of animations){a.pause();a.currentTime=2100*.56;}
   for(const b of shadow.querySelectorAll('.jet b')){
    const r=b.getBoundingClientRect();
    if(Math.hypot(r.x+r.width/2-card.x-card.width/2,r.y+r.height/2-card.y-card.height/2)>31)
     throw Error('As letras precisam se juntar antes da explosão');
   }
   for(const a of animations)a.currentTime=2100*.76;
   const cells=new Set();
   for(const b of shadow.querySelectorAll('.jet b')){
    const r=b.getBoundingClientRect();
    cells.add(Math.floor(4*(r.x+r.width/2-card.x)/card.width)+'/'+Math.floor(3*(r.y+r.height/2-card.y)/card.height));
   }
   if(cells.size!==12)throw Error('Distribuição das letras incompleta');
   const samples=[.55,.99].map(part=>{
    for(const a of animations){a.pause();a.currentTime=2100*part;}
    const jet=shadow.querySelector('.jet b').getBoundingClientRect();
    return [getComputedStyle(target).opacity,jet.y+jet.height/2-target.getBoundingClientRect().top,shadow.querySelector('#mascot').getBoundingClientRect().x];
   });
   for(const a of animations)a.play();
   return samples;
  });
  assert.equal(phases[0][0],'0');assert.ok(Number(phases[1][0])>.95);
  assert.equal(phases[0][2],phases[1][2]);
  await page.locator('[data-injecting]').waitFor({state:'detached',timeout:6500});
  assert.equal(await page.locator('[data-luna] .jet').count(),0);
  assert.equal(await page.locator('footer div').evaluate(e=>getComputedStyle(e).opacity),'1');
  await page.evaluate(()=>window.end());
  assert.equal(await page.locator('[data-luna]').count(),0);
  await page.close();
 }
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · injeção do rodapé apenas na primeira abertura · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const context=await browser.newContext({viewport:{width:390,height:812},reducedMotion:'no-preference'});
  await context.route('https://ane.test/**',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
  async function open(page,expected){
   await page.goto('https://ane.test/');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   const states=await page.evaluate(()=>{
    function home(mode){
     document.body.innerHTML='<footer class="home-welcome" style="position:fixed;bottom:10px;width:95%"><div class="home-welcome__copy" data-week-ready>Indicador da semana</div></footer>';
     const stop=Luna.mountLuna({uid:'sample',mode,route:'home',active:()=>true,available:()=>true});
     const text=document.querySelector('footer div');
     text.dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
     const active=!!document.querySelector('[data-injecting]');
     const visible=getComputedStyle(text).opacity==='1';
     stop();
     return active?'injection':visible?'visible':'hidden';
    }
    const first=home('team');
    const leave=Luna.mountLuna({uid:'sample',mode:'team',route:'labels',active:()=>true,available:()=>true});
    leave();
    return [first,home('team'),home('admin')];
   });
   assert.deepEqual(states,[expected,'visible','visible']);
  }
  const page=await context.newPage();
  await open(page,'injection');
  await open(page,'visible');
  await page.close();
  await open(await context.newPage(),'injection');
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · minha situação e abertura de pendência · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:{width:390,height:740}});
  page.setDefaultTimeout(4800);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.mine={items:[],score:{points:60,maximum:100}};
   window.stopAne=Luna.mountLuna({uid:'demo',mode:'team',route:'home',active:()=>true,available:()=>true,personal:()=>mine});
  });
  const root=page.locator('[data-luna]');
  const button=root.locator('#mascot');
  for(const color of ['green','yellow']){
   await button.click();
   await page.locator('[data-luna] #status').click();
   assert.equal(await page.locator('[data-luna] #wrap').getAttribute('data-tone'),color);
   assert.equal(await root.getByText('Vamos fazer agora?',{exact:true}).isVisible(),color!=='green');
   if(color==='yellow'){
    await page.locator('[data-luna] #personal button').click();
    assert.ok(await page.evaluate(()=>window.opened));

   }else{
    await page.locator('[data-luna] #close').click();
    await page.evaluate(()=>mine.items=[{id:'abc',dueAt:Date.now(),title:'Atividade',late:true,open:()=>window.opened=true}]);
   }
  }
  await page.evaluate(()=>stopAne());
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · prévia privada na Home, sem ações reais · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:740}});
   page.setDefaultTimeout(6000);
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.calls=0;
    window.startCase=(mode,allowed,route='home')=>{
     window.stopCase?.();
     window.stopCase=Luna.mountLuna({uid:'local',mode,route,active:()=>true,available:()=>true,
      previewAllowed:()=>allowed,personal:()=>null,readScore:()=>calls++,request:Luna.advisor(()=>calls++)});
    };
   });
   const root=page.locator('[data-luna]');
   for(const args of [['administrator',true],['team',false],['team',true,'labels']]){
    await page.evaluate(args=>window.startCase(...args),args);
    await root.locator('#mascot').click();
    assert.equal(await root.locator('#preview').count(),0);
   }
   await page.evaluate(()=>window.startCase('team',true));
   await root.locator('#mascot').click();
  await root.locator('#more').click();
   assert.equal(await root.locator('#status').isVisible(),false);
   for(const [key,color,pattern] of [['preview','yellow',/2 atividades pendentes/],['pending','yellow',/Prazo vencido.*Vence em até 48 h/s],['done','green',/Nenhuma atividade obrigatória pendente/]]){
    await root.locator('#'+key).click();
    assert.equal(await root.locator('#wrap').getAttribute('data-tone'),color);
    assert.match(await root.locator('#bubble').innerText(),pattern);
    assert.doesNotMatch(await root.locator('#bubble').innerText(),/pontos|classificação|desempenho|%/i);
    assert.equal(await root.getByText('Vamos fazer agora?',{exact:true}).isVisible(),color==='yellow');
    assert.equal(await root.locator('#personal button').count(),0);
    assert.equal(await root.locator('#more').isVisible(),false);
    assert.equal(await root.locator('#bubble').evaluate(b=>b.clientWidth>=b.scrollWidth&&b.clientHeight>=b.scrollHeight),true);
   }
   await root.locator('#back').click();
   assert.equal(await root.locator('#preview').isVisible(),true);
   assert.equal(await page.evaluate(()=>window.calls),0);
   await page.close();
  }
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · balão permanece até tocar no X ou na seringa · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:{width:390,height:760},reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-28T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-28T12:01:00Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const bubble=page.locator('[data-luna] #bubble');
  for(const route of ['labels','home']){
   await page.evaluate(route=>{
    window.stopCase?.();
    window.stopCase=Luna.mountLuna({uid:'test',mode:'team',route,active:()=>true,available:()=>true,
     personal:()=>({items:[{title:'Treinamento da equipe',id:'a1',dueAt:Date.now()+86400000,remaining:86400000,late:false,open:route==='home'?()=>{}:null}]})});
   },route);
   await page.clock.runFor(route==='home'?4600:1600);
   if(route==='labels'){
    assert.ok(await bubble.isHidden());
    await page.locator('[data-luna] #mascot').evaluate(b=>b.click());
   }
   assert.ok(await bubble.isVisible());
   const tail=await page.locator('[data-luna] #tail').boundingBox();
   const box=await bubble.boundingBox(),icon=await page.locator('[data-luna] #mascot').boundingBox();
   assert.ok(tail&&tail.x>=0&&tail.x+tail.width<=390);
   assert.ok(icon.x<=16&&icon.y<=16);
   assert.ok(icon.y+icon.height<tail.y&&tail.y+tail.height>=box.y);
   await page.clock.runFor(120000);
   assert.ok(await bubble.isVisible());
   await page.evaluate(()=>{
    const field=document.createElement('input');
    document.body.append(field);
    field.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    field.focus();field.value='exemplo';
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.blur();
    field.remove();
   });
   await page.keyboard.press('Escape');
   assert.ok(await bubble.isVisible());
   await bubble.locator('#close').evaluate(b=>b.click());
   assert.ok(await bubble.isHidden());
   const mascot=page.locator('[data-luna] #mascot');
   await mascot.evaluate(b=>b.click());
   await page.clock.runFor(120000);
   assert.ok(await bubble.isVisible());
   await mascot.evaluate(b=>b.click());
   assert.ok(await bubble.isHidden());
  }
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · resumo local, dicas alternadas e alerta amarelo sem convocação · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:790},reducedMotion:'reduce'});
   page.setDefaultTimeout(5000);
   await page.setContent('<button type="button" id="start">Abrir formulário</button><button disabled data-ane-pending="Fechada">Fechada</button><button data-folder-state="inactive" data-ane-pending="Outro grupo">Outro grupo</button>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.queries=[];window.opened=0;window.loads=0;
    document.querySelector('#start').onclick=()=>{opened++;delete document.querySelector('#start').dataset.anePending;};
    window.stop=Luna.mountLuna({uid:'example',mode:'team',route:'labels',active:()=>true,available:()=>true,
     personal:()=>({items:null}),request:Luna.advisor(async input=>{queries.push(input);throw Error('offline');}),
     readSummary:async()=> 'Etiquetas · dia escolhido · '+(++loads)+' registro(s)'});
   });
   const root=page.locator('[data-luna]');
   await root.locator('#mascot').click();
  await root.locator('#more').click();
   assert.equal(await root.locator('#mute').count(),0);
   await root.locator('#more').click();
   assert.match(await root.locator('p').first().textContent(),/1 registro/);
   assert.deepEqual(await page.evaluate(()=>queries),[]);
   await root.locator('#more').click();
   const first=await root.locator('p').first().textContent();
   await root.locator('#more').click();
   assert.notEqual(await root.locator('p').first().textContent(),first);
   assert.deepEqual(await page.evaluate(()=>queries),[{topic:'labels',issue:'tip'}]);
   await root.locator('#summary').click();
   assert.match(await root.locator('p').first().textContent(),/2 registro/);
   await root.locator('#close').click();
   await page.evaluate(()=>{document.querySelector('#start').dataset.anePending='Treinamento aberto';});
   await root.getByText('Vamos fazer agora?',{exact:true}).waitFor();
   assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'yellow');
   assert.equal(await root.locator('#personal button').count(),1);
   await root.getByText(/Treinamento aberto/).click();
   assert.equal(await page.evaluate(()=>opened),1);
   await page.evaluate(()=>window.stop());
   await page.evaluate(()=>{
    window.end=Luna.mountLuna({uid:'example',mode:'team',route:'home',active:()=>true,available:()=>true,
     personal:()=>({items:[]}),readActivities:async()=>[{id:'survey',title:'Minha pesquisa',open:()=>opened++}]});
   });
   await root.getByText(/Minha pesquisa/).waitFor();
   await root.getByText(/Minha pesquisa/).click();
   assert.equal(await page.evaluate(()=>opened),2);
   await page.close();
  }
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · convite privado usa o alerta automático e abre a atividade pelo nome e pela pergunta sem pontuar · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:{width:390,height:812},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  await page.setContent('<dialog><h1>Homenagem</h1></dialog><main></main>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   document.querySelector('dialog').showModal();
   window.opened=[];window.checks=0;window.scores=0;window.allowed=true;
   window.stopExample=Luna.mountLuna({uid:'owner',mode:'team',route:'home',active:()=>true,available:()=>true,
    personal:()=>null,previewAllowed:()=>allowed,readScore:()=>scores++,
    readActivities:async(signal,trial)=>{
     if(!trial)throw Error('automatic discovery not allowed for this account');
     checks++;
     return [{id:'review',review:true,title:'Já concluída',valid:()=>true,open:()=>opened.push('review')},
      {id:'real',title:'Cadastro profissional',valid:()=>allowed&&!signal.aborted,open:()=>{if(!signal.aborted)opened.push('real');}}];
    }});
  });
  const root=page.locator('dialog [data-luna]');
  for(const selector of ['#personal button','#invite','#invite']){
   await root.locator('#mascot').click();
  await root.locator('#more').click();
   await root.locator('#preview').click();
   await root.locator('#test-invitation').click();
   await root.getByRole('button',{name:'Vamos fazer agora?'}).waitFor();
   assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'yellow');
   assert.equal(await root.locator('#personal button').count(),1);
   assert.match(await root.locator('#personal button').textContent(),/Cadastro profissional/);
   if(await page.evaluate(()=>checks===3))await page.evaluate(()=>{allowed=false;});
   await root.locator(selector).click();
   assert.ok(await root.locator('#bubble').isHidden());
  }
  assert.deepEqual(await page.evaluate(()=>[opened,checks,scores]),[['real','real'],3,0]);
  await page.evaluate(()=>stopExample());
  await page.evaluate(()=>{
   Luna.mountLuna({uid:'two',mode:'team',route:'labels',active:()=>true,available:()=>true,
    personal:()=>({items:['Primeira','Segunda'].map(id=>({id,title:id,open:()=>opened.push(id)}))})});
  });
  await root.getByRole('button',{name:'Vamos fazer agora?'}).click();
  assert.deepEqual(await page.evaluate(()=>opened),['real','real']);
  await root.getByRole('button',{name:/Segunda · Abrir/}).click();
  assert.deepEqual(await page.evaluate(()=>opened),['real','real','Segunda']);
 }finally{await browser.close();}
});


for(const engine of [chromium,webkit])test('ANE · a prévia particular usa só os prazos reais de ocorrências, sem ler pontos · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:720}:{width:1280,height:800},reducedMotion:'no-preference'});
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.addScriptTag({content:(await withBank()).outputFiles[0].text});
  await page.evaluate(()=>{
   window.checks=0;window.scores=0;window.opens=[];window.enabled=true;
   window.mount=mode=>Luna.mountLuna({uid:'test',mode,route:'home',active:()=>true,available:()=>true,
    personal:()=>null,previewAllowed:()=>enabled,readScore:()=>scores++,
    previewOccurrences:async signal=>{
     checks++;
     return ['GRA1C 001','GRA4 002 / 003','Outro mês','Sem permissão'].map((title,i)=>({
      id:String(i),title,priority:true,valid:()=>enabled&&!signal.aborted&&i!==3,
      dueAt:Date.parse(i===2?'2027-01-31T23:59:59-03:00':'2026-12-31T23:59:59-03:00'),open:()=>opens.push(i)
     }));
    }});
   window.stopAne=mount('admin');
  });
  const host=page.locator('[data-luna]'),mascot=host.locator('#mascot');
  const click=selector=>host.locator(selector).evaluate(b=>b.click());
  await click('#mascot');
  assert.equal(await host.locator('#test-occurrences').count(),0);
  await page.evaluate(()=>{stopAne();window.stopAne=mount('team');});
  await page.clock.runFor(2000);
  assert.equal(await page.evaluate(()=>checks),0);
  for(const action of ['#close','#invite','#personal button:first-child']){
   await click('#mascot');await click('#more');await click('#preview');await click('#test-occurrences');
   await page.clock.runFor(2600);
   assert.equal(await host.locator('#personal button').count(),2);
   assert.match(await host.locator('#bubble').innerText(),/Teste privado.*Prioridade.*ocorrências.*Sem pontuação.*GRA1C 001.*31\/12\/2026.*GRA4 002/s);
   assert.equal(await host.locator('#wrap').getAttribute('data-tone'),'yellow');
   assert.equal(await host.locator('#pose').evaluate(el=>getComputedStyle(el).animationName),'ane-urgent');
   assert.ok(await host.locator('#more').isHidden());
   if(action.startsWith('#personal'))await page.evaluate(()=>{enabled=false;});
   await click(action);
   assert.equal(await mascot.getAttribute('data-urgent'),null);
   assert.ok(await host.locator('#bubble').isHidden());
  }
  await page.clock.fastForward(301000);
  assert.deepEqual(await page.evaluate(()=>[checks,scores,opens]),[3,0,[0]]);
  assert.ok(await host.locator('#bubble').isHidden());
  await page.evaluate(()=>stopAne());
 }finally{await browser.close();}
});

// Run the real Checklist profile loader and the ANE mount block with a slow, local profile.
for(const engine of [chromium,webkit])test('ANE · a dica do Checklist aguarda o perfil e permanece aberta até o fechamento manual · '+engine.name(),async()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 const mount=main.slice(main.indexOf('  const requestedRoute = currentRoute();'),main.indexOf("  if (!authLimited && requestedRoute.startsWith('modulo/')"));
 const loader=main.slice(main.indexOf("let checklistProfileLoadUid = ''"),main.indexOf('watchSession(next=>'));
 const bundle=await withBank();
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({viewport:{width:engine===webkit?375:1280,height:720}});
  await page.clock.install({time:new Date('2026-12-28T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-28T12:01:00Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.addScriptTag({content:`{
   const authLimited=false,deployment={target:'FA'},fgChecklistEnabled=true;
   const currentRoute=()=>'checklist',current=()=>true,operationalContentAllowed=()=>true;
   const subscribeOperationalFolderPolicy=f=>{f();return ()=>{}},folderSwitches={automatic:()=>true,admin:()=>false};
   const operationalFolderPolicy=()=>({revision:1}),personalPerformance=null,participationBlocked=()=>true;
   const reportAllowed=kind=>kind==='checklist',todayInputValue=()=>'2026-12-28';
   window.catalogReads=0;
   const reports={readMaintenanceAlerts:async({current})=>{
    if(!current())throw Error('Sem permissão');
    return ++window.catalogReads===1?[]:['Arsenal 12\\nPreventiva anual · 01/12/2026'];
   }};
   let session={status:'signed-in',accountMode:'team',user:{uid:'member'},profile:{active:true,access:true}};
   const withinDeadline=read=>read(),data={readChecklistModuleProfile:()=>new Promise(resolve=>{window.finishProfile=resolve})};
   ${loader.replace("import('./data.js')","Promise.resolve(data)")}
   function render(){
    globalThis.lunaCleanup?.();
    ${mount.replace("import('./luna.js')","Promise.resolve(Luna)").replaceAll("import('./ane-reports.js')","Promise.resolve(reports)")
      .replaceAll("import('./fi-control-client.js')","Promise.resolve({fiControlRequest:(_,input)=>Luna.advisor()(input)})")}
    if(!session.checklistProfileLoaded)void loadOwnChecklistModuleProfile(session.user.uid);
   }
   window.reenter=render;
   render();
  }`});
  const bubble=page.locator('[data-luna] #bubble');
  await page.clock.runFor(2000);
  assert.equal(await page.evaluate(()=>catalogReads),0);
  assert.equal(await bubble.isVisible(),false,'A dica não deve começar durante a consulta do perfil');
  await page.evaluate(()=>finishProfile({uid:'member'}));
  await page.clock.runFor(1600);
  assert.ok(await bubble.isHidden());
  await page.locator('[data-luna] #mascot').evaluate(b=>b.click());
  await page.locator('[data-luna]').locator('#more').click();
  assert.ok(await bubble.isVisible());
  assert.match(await bubble.locator('p').textContent(),/Confira a estação/);
  await page.clock.runFor(120000);
  assert.ok(await bubble.isVisible());
  await page.locator('[data-luna] #mascot').evaluate(b=>b.click());
  assert.ok(await bubble.isHidden());
  assert.ok(await page.locator('[data-luna] #tail').isHidden());
  await page.evaluate(()=>reenter());
  await page.clock.runFor(2000);
  assert.equal(await page.evaluate(()=>catalogReads),2);
  assert.match(await bubble.innerText(),/Arsenal 12.*Preventiva anual · 01\/12\/2026/s);
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · registro e análise de ocorrências têm dicas próprias mesmo sem geração adicional · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
  page.setDefaultTimeout(5500);
  await page.setContent('<section data-occurrence-view="registration"></section><section data-occurrence-view="analysis" hidden></section><dialog class="occurrence-followup"><h3>Fase I · Ciência e interação</h3></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.queries=[];
   window.stopA=Luna.mountLuna({uid:'sample',mode:'team',route:'occurrences',active:()=>true,available:()=>true,
    request:Luna.advisor(async({topic})=>{queries.push(topic);throw Error('offline');})});
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  await bubble.waitFor();
  const lines=[];
  for(let i=0;i<7;i++){
   if(i)await host.locator('#more').click();
   lines.push(await bubble.locator('p').first().textContent());
  }
  assert.match(lines.join(' '),/Preencha.*mesmo evento.*novo registro.*detalhes.*Anestesiologia.*melhoria.*vermelha/);
  assert.ok(lines.some(t=>/apenas ocorrências ligadas à assistência da Anestesiologia.*Núcleo de Segurança do Paciente.*Enfermagem.*moderados, graves ou que evoluem para óbito.*Comunique riscos imediatamente/.test(t)));
  await host.locator('#close').click();
  await page.evaluate(()=>{
   document.querySelector('[data-occurrence-view="registration"]').hidden=true;
   document.querySelector('[data-occurrence-view="analysis"]').hidden=false;
  });
  await host.locator('#mascot[aria-label*="Análise de ocorrências"]').waitFor();
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  await bubble.waitFor();
  assert.match(await bubble.innerText(),/Qual medida.*priorizaria/);
  await page.evaluate(()=>document.querySelector('dialog').showModal());
  await page.locator('dialog [data-luna]').waitFor();
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  await host.locator('#more').click();
  assert.match(await bubble.innerText(),/compromisso pessoal/);
  await host.locator('#more').click();
  assert.deepEqual(await page.evaluate(()=>queries),['occurrences','gra']);
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · Escala Diária orienta a equipe sem misturar o fim de ano · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:800},reducedMotion:'reduce'});
  page.setDefaultTimeout(5500);
  await page.setContent('<main><input type="date" id="schedule-date" value="2026-11-18"></main>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.queries=[];
   window.openA=route=>Luna.mountLuna({uid:'schedule-user',mode:'team',route,active:()=>true,available:()=>true,
    readSummary:async()=>'Checklist de hoje',request:Luna.advisor(async payload=>{queries.push(payload);throw Error('offline');})});
   window.stopA=openA('schedule');
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  await bubble.waitFor();
  const lines=[];
  for(let i=0;i<12;i++){
   if(i)await host.locator('#more').click();
   lines.push(await bubble.locator('p').first().textContent());
  }
  assert.equal(lines[1],'Checklist de hoje');
  assert.match(lines.join(' '),/Hoje.*Anterior.*Próximo.*função.*WhatsApp.*Contatos vinculados.*DC.*férias.*✓.*Brasília.*Relatório diário.*Relatório mensal.*folga/);
  assert.doesNotMatch(lines.join(' '),/cancelar liberação|lançar evento|administrador|gestor/i);
  assert.deepEqual(await page.evaluate(()=>queries),[{topic:'schedule',issue:'tip'}]);
  assert.equal(await page.locator('#schedule-date').inputValue(),'2026-11-18');
  await page.evaluate(()=>{stopA();window.stopA=openA('year-end-schedule');});
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  assert.doesNotMatch(await bubble.innerText(),/toque em Hoje|Anterior e Próximo/);
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · alerta de vencimentos na entrada do Checklist, inclusive no retorno · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:engine===webkit?{width:320,height:568}:{width:1280,height:720},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  await page.setContent('<dialog><h2>Relatório diário</h2></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.calls=0;window.queries=0;
   window.enter=(route='checklist',enabled=true)=>{
    window.cleanup?.();
    window.cleanup=Luna.mountLuna({uid:'member',mode:'team',route,active:()=>true,available:()=>enabled,
     request:Luna.advisor(async()=>{queries++;}),readMaintenance:signal=>new Promise(resolve=>{
      calls++;window.finish=resolve;window.job=signal;
     })});
   };
   enter();
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  const alerts=Array.from({length:6},(_,i)=>'Arsenal 0'+(i+1)+'\nPreventiva anual · 02/10/2026\nCalibração semestral · 09/2026');
  await page.evaluate(rows=>finish(rows),alerts);
  await bubble.waitFor();
  assert.equal(await host.locator('#wrap').getAttribute('data-tone'),'red');
  assert.equal(await bubble.locator('strong').count(),6);
  assert.match(await bubble.innerText(),/Arsenal 06.*?Preventiva anual · 02\/10\/2026.*?Calibração semestral · 09\/2026/s);
  assert.ok(await bubble.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().top>=0));
  await host.locator('#close').click();
  await page.evaluate(()=>document.querySelector('dialog').showModal());
  await page.locator('dialog [data-luna]').waitFor();
  await page.evaluate(()=>document.querySelector('dialog').close());
  await page.locator('body > [data-luna]').waitFor();
  assert.equal(await page.evaluate(()=>calls),1);
  await page.evaluate(rows=>{enter();finish(rows);},alerts);
  await bubble.waitFor();
  await host.locator('#more').click();
  assert.match(await bubble.innerText(),/Confira a estação/);
  await host.locator('#more').click();
  assert.match(await bubble.innerText(),/validade da cal sodada/);
  await host.locator('#mascot').click();
  assert.ok(await bubble.isHidden());
  await page.evaluate(()=>{
   enter();const delayed=window.finish;window.oldJob=job;
   enter('labels');delayed(['Arsenal oculto']);
   enter('checklist',false);
  });
  assert.deepEqual(await page.evaluate(()=>[calls,queries,oldJob.aborted]),[3,0,true]);
  await page.evaluate(()=>{enter();finish([]);});
  await page.waitForTimeout(1650);
  assert.ok(await bubble.isHidden());
  await host.locator('#mascot').click();
  await bubble.waitFor();
  assert.doesNotMatch(await bubble.innerText(),/vencidas|Arsenal oculto/);
  await page.evaluate(()=>cleanup());
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · Home prioriza atrasos, muda de faixa e reabre na volta sem duplicar · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await withBank();
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:820},reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-28T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-28T12:01:00Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.opened=[];window.reads=0;
   const activity=(id,delta)=>{
    const dueAt=Date.now()+delta;
    return {id,title:id,activityId:id,dueAt,get remaining(){return dueAt-Date.now();},
     get late(){return this.remaining<0;},open:()=>opened.push(id)};
   };
   window.items=[activity('Clima',48*3600000+4500),activity('Pendente',3600000),activity('Atrasada',-1000),
    {...activity('Indisponível',-10),unavailable:true}];
   window.home=(enabled=true)=>{
    window.cleanup?.();
    window.cleanup=Luna.mountLuna({uid:'home',mode:'team',route:'home',active:()=>true,available:()=>true,
     personal:()=>enabled?{items}:null,readActivities:async()=>{reads++;return [
      ...(window.climateDone?[]:[{id:'other',activityId:'Clima',title:'Outra pesquisa',open:()=>{}}]),
      {id:'direct',title:'Cadastro',open:()=>opened.push('Cadastro')}]}
    });
   };
   home();
  });
  const host=page.locator('[data-luna]'),rows=host.locator('#personal button'),bubble=host.locator('#bubble');
  await page.clock.runFor(900);
  assert.deepEqual(await rows.evaluateAll(list=>list.map(b=>b.dataset.urgency)),['late','soon','active','active']);
  assert.match(await bubble.innerText(),/Atrasada.*Prazo vencido.*Pendente.*Vence em até 48 h.*Clima.*Prazo ·.*Cadastro.*Não iniciada/s);
  await host.locator('#close').evaluate(b=>b.click());
  await page.clock.runFor(2600);
  assert.ok(await bubble.isHidden());
  await page.clock.runFor(2200);
  assert.ok(await bubble.isVisible());
  assert.equal(await rows.nth(2).getAttribute('data-urgency'),'soon');
  await rows.nth(2).evaluate(b=>b.click());
  assert.deepEqual(await page.evaluate(()=>[reads,opened]),[1,['Clima']]);
  await page.evaluate(()=>{window.items=[];window.climateDone=true;home();});
  await page.clock.runFor(1000);
  assert.equal(await rows.count(),1);
  await host.locator('#invite').evaluate(b=>b.click());
  assert.deepEqual(await page.evaluate(()=>opened),['Clima','Cadastro']);
  await page.evaluate(()=>home(false));
  await page.clock.runFor(6000);
  assert.ok(await bubble.isHidden());
  assert.equal(await page.evaluate(()=>reads),2);
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE ocupa a margem superior ou inferior e acompanha o banner · '+engine.name(),async t=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 t.after(()=>browser.close());
 const bundle=await withBank();
 const page=await browser.newPage({viewport:{width:375,height:800},reducedMotion:'reduce'});
 page.setDefaultTimeout(4000);
 await page.setContent('<style>body{background:#09253d}dialog{box-sizing:border-box;position:fixed;margin:0;inset:160px 10px auto;width:355px;height:480px;padding:12px;border:0;border-radius:18px;text-align:center}</style><dialog><h2>Checklist</h2><button>Voltar</button></dialog>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{
  window.end=Luna.mountLuna({uid:'outside',mode:'team',route:'checklist',active:()=>true,available:()=>true,request:Luna.advisor(async()=>({tip:'Confira a identificação do equipamento e registre qualquer falha antes de iniciar o uso.'}))});
  document.querySelector('dialog').showModal();
 });
 const root=page.locator('dialog [data-luna]');
 await root.waitFor();
 if(!await root.locator('#bubble').isVisible())await root.locator('#mascot').click();
  await root.locator('#more').click();
 const outside=async side=>page.waitForFunction(side=>{
  const d=document.querySelector('dialog'),box=d.getBoundingClientRect(),s=d.querySelector('[data-luna]').shadowRoot;
  const icon=s.querySelector('#mascot').getBoundingClientRect();
  return icon.x===12&&icon.y===12&&['#bubble'].every(id=>{
   const b=s.querySelector(id).getBoundingClientRect();
   return b.width>0&&b.x>=0&&b.right<=innerWidth&&b.y>=0&&b.bottom<=innerHeight&&
    (side==='above'?b.bottom<=box.top:b.top>=box.bottom);
  });
 },side,{timeout:3000});
 await outside('above');
 const alpha=await root.locator('#bubble').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.match(alpha,/rgba\(.*0\.[0-9]+\)/);
 assert.ok(Number(alpha.match(/0\.\d+/)[0])<.7,alpha);
 assert.equal(await root.locator('#bubble').evaluate(el=>getComputedStyle(el).opacity),'1');
 await page.locator('dialog').evaluate(d=>Object.assign(d.style,{top:'24px',height:'575px'}));
 await outside('below');
 const firstTip=await root.locator('p[role=status]').textContent();
 await root.locator('#more').click();
 assert.notEqual(await root.locator('p[role=status]').textContent(),firstTip);
 await outside('below');
 await root.locator('#close').click();
 assert.ok(await root.locator('#bubble').isHidden());
 await page.evaluate(()=>window.end());
});
