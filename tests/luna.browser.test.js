import test from 'node:test';
import {readFileSync} from 'node:fs';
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
  assert.equal(await root.locator('#more').textContent(),'+DICAS');
  await root.locator('#more').click();
  await root.getByText('Confira a unidade do valor.').waitFor();
  assert.equal(await root.locator('#more').textContent(),'+DICAS');
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'blue');
  assert.deepEqual(await page.evaluate(()=>requests),[{topic:'labels',issue:'range'}]);
  assert.equal(await page.inputValue('input'),'-733');
  const b=await root.locator('section').boundingBox();
  assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=800);
  await root.locator('#review').click();
  assert.ok(await root.locator('#bubble').isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'INPUT');
  await page.fill('input','');await page.press('input','Tab');
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'yellow');
  await page.evaluate(()=>document.querySelector('form').checkValidity());
  assert.equal(await root.locator('#wrap').getAttribute('data-tone'),'red');
  await page.fill('input','2');
  assert.ok(await root.locator('#bubble').isVisible());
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

for(const engine of [chromium,webkit])test('ANE · injeção do rodapé apenas na primeira abertura · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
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
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  const page=await browser.newPage({viewport:{width:390,height:740}});
  page.setDefaultTimeout(4800);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.mine={items:[],score:{points:60,maximum:100}};
   window.stopAne=Luna.mountLuna({uid:'demo',mode:'team',route:'home',active:()=>true,available:()=>true,personal:()=>mine});
  });
  const root=page.locator('[data-luna]');
  const button=root.locator('#mascot');
  for(const color of ['green','yellow','red']){
   await button.click();
   await page.locator('[data-luna] #status').click();
   assert.equal(await page.locator('[data-luna] #wrap').getAttribute('data-tone'),color);
   assert.equal(await root.getByText('Vamos fazer agora?',{exact:true}).isVisible(),color!=='green');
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

for(const engine of [chromium,webkit])test('ANE · prévia privada na Home, sem ações reais · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:740}});
   page.setDefaultTimeout(6000);
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.calls=0;
    window.startCase=(mode,allowed,route='home')=>{
     window.stopCase?.();
     window.stopCase=Luna.mountLuna({uid:'local',mode,route,active:()=>true,available:()=>true,
      previewAllowed:()=>allowed,personal:()=>null,readScore:()=>calls++,request:()=>calls++});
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
   assert.equal(await root.locator('#status').isVisible(),false);
   for(const [key,color,pattern] of [['preview','red',/45%/],['pending','yellow',/Prazo vencido.*Vence em até 48 h/s],['done','green',/Parabéns/]]){
    await root.locator('#'+key).click();
    assert.equal(await root.locator('#wrap').getAttribute('data-tone'),color);
    assert.match(await root.locator('#bubble').innerText(),pattern);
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
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  const page=await browser.newPage({viewport:{width:390,height:760},reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-28T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-28T12:01:00Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const bubble=page.locator('[data-luna] #bubble');
  for(const route of ['labels','home']){
   await page.evaluate(route=>{
    window.stopCase?.();
    window.stopCase=Luna.mountLuna({uid:'test',mode:'team',route,active:()=>true,available:()=>true,
     personal:()=>({items:[{title:'Treinamento da equipe',id:'a1',dueAt:Date.now()+86400000,remaining:86400000,late:false}],score:{points:10,maximum:40}})});
   },route);
   await page.clock.runFor(route==='home'?4600:1600);
   assert.ok(await bubble.isVisible());
   const tail=await page.locator('[data-luna] #tail').boundingBox();
   const box=await bubble.boundingBox(),icon=await page.locator('[data-luna] #mascot').boundingBox();
   assert.ok(tail&&tail.x>=0&&tail.x+tail.width<=390);
   if(route==='home')assert.ok(icon.y+icon.height<tail.y&&tail.y+tail.height>=box.y);
   else assert.ok(box.y+box.height>=tail.y&&tail.y+tail.height<icon.y);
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
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:790},reducedMotion:'reduce'});
   page.setDefaultTimeout(5000);
   await page.setContent('<button type="button" id="start">Abrir formulário</button><button disabled data-ane-pending="Fechada">Fechada</button><button data-folder-state="inactive" data-ane-pending="Outro grupo">Outro grupo</button>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.queries=[];window.opened=0;window.loads=0;
    document.querySelector('#start').onclick=()=>{opened++;delete document.querySelector('#start').dataset.anePending;};
    window.stop=Luna.mountLuna({uid:'example',mode:'team',route:'labels',active:()=>true,available:()=>true,
     personal:()=>({items:null}),request:async input=>{queries.push(input);throw Error('offline');},
     readSummary:async()=> 'Etiquetas · dia escolhido · '+(++loads)+' registro(s)'});
   });
   const root=page.locator('[data-luna]');
   await root.locator('#mascot').click();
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
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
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


// Run the real Checklist profile loader and the ANE mount block with a slow, local profile.
for(const engine of [chromium,webkit])test('ANE · a dica do Checklist aguarda o perfil e permanece aberta até o fechamento manual · '+engine.name(),async()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 const mount=main.slice(main.indexOf('  const requestedRoute = currentRoute();'),main.indexOf("  if (!authLimited && requestedRoute.startsWith('modulo/')"));
 const loader=main.slice(main.indexOf("let checklistProfileLoadUid = ''"),main.indexOf('watchSession(next=>'));
 const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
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
   const operationalFolderPolicy=()=>({revision:1}),personalPerformance=null,functionalOnly=()=>true;
   let session={status:'signed-in',accountMode:'team',user:{uid:'member'},profile:{active:true,access:true}};
   const withinDeadline=read=>read(),data={readChecklistModuleProfile:()=>new Promise(resolve=>{window.finishProfile=resolve})};
   ${loader.replace("import('./data.js')","Promise.resolve(data)")}
   function render(){
    globalThis.lunaCleanup?.();
    ${mount.replace("import('./luna.js')","Promise.resolve(Luna)")}
    if(!session.checklistProfileLoaded)void loadOwnChecklistModuleProfile(session.user.uid);
   }
   render();
  }`});
  const bubble=page.locator('[data-luna] #bubble');
  await page.clock.runFor(2000);
  assert.equal(await bubble.isVisible(),false,'A dica não deve começar durante a consulta do perfil');
  await page.evaluate(()=>finishProfile({uid:'member'}));
  await page.clock.runFor(1600);
  assert.ok(await bubble.isVisible());
  assert.match(await bubble.locator('p').textContent(),/Confira a estação/);
  await page.clock.runFor(120000);
  assert.ok(await bubble.isVisible());
  await page.locator('[data-luna] #mascot').evaluate(b=>b.click());
  assert.ok(await bubble.isHidden());
  assert.ok(await page.locator('[data-luna] #tail').isHidden());
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · registro e análise de ocorrências têm dicas próprias mesmo sem conexão com o serviço de dicas · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
  page.setDefaultTimeout(5500);
  await page.setContent('<section data-occurrence-view="registration"></section><section data-occurrence-view="analysis" hidden></section><dialog class="occurrence-followup"><h3>Fase I · Ciência e interação</h3></dialog>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.queries=[];
   window.stopA=Luna.mountLuna({uid:'sample',mode:'team',route:'occurrences',active:()=>true,available:()=>true,
    request:async({topic})=>{queries.push(topic);throw Error('offline');}});
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  await bubble.waitFor();
  const lines=[];
  for(let i=0;i<7;i++){
   if(i)await host.locator('#more').click();
   lines.push(await bubble.locator('p').first().textContent());
  }
  assert.match(lines.join(' '),/Preencha.*mesmo evento.*novo registro.*detalhes.*Anestesiologia.*melhoria.*vermelha/);
  await host.locator('#close').click();
  await page.evaluate(()=>{
   document.querySelector('[data-occurrence-view="registration"]').hidden=true;
   document.querySelector('[data-occurrence-view="analysis"]').hidden=false;
  });
  await bubble.waitFor();
  assert.match(await bubble.innerText(),/Qual medida.*priorizaria/);
  await page.evaluate(()=>document.querySelector('dialog').showModal());
  await page.locator('dialog [data-luna]').waitFor();
  await host.locator('#mascot').click();
  await host.locator('#more').click();
  assert.match(await bubble.innerText(),/compromisso pessoal/);
  await host.locator('#more').click();
  assert.deepEqual(await page.evaluate(()=>queries),['occurrences','gra']);
 }finally{await browser.close();}
});

for(const engine of [chromium,webkit])test('ANE · Escala Diária orienta a equipe sem misturar o fim de ano · '+engine.name(),async()=>{
 const browser=await engine.launch(engine===chromium&&!process.env.CI?{channel:'msedge'}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:800},reducedMotion:'reduce'});
  page.setDefaultTimeout(5500);
  await page.setContent('<main><input type="date" id="schedule-date" value="2026-11-18"></main>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.queries=[];
   window.openA=route=>Luna.mountLuna({uid:'schedule-user',mode:'team',route,active:()=>true,available:()=>true,
    readSummary:async()=>'Checklist de hoje',request:async payload=>{queries.push(payload);throw Error('offline');}});
   window.stopA=openA('schedule');
  });
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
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
  assert.doesNotMatch(await bubble.innerText(),/toque em Hoje|Anterior e Próximo/);
 }finally{await browser.close();}
});
