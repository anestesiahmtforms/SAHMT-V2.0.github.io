import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {chromium} from 'playwright';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('Home aberta troca a explicação à meia-noite de Brasília sem consultar em intervalos',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({timezoneId:'Pacific/Honolulu'});
  await page.clock.install({time:new Date('2026-12-31T02:59:00Z')});
  await page.clock.pauseAt(new Date('2026-12-31T02:59:58Z'));
  await page.setContent('<main><span class="home-welcome__eyebrow"></span><h1></h1><p></p></main>');
  const script=['src/schedule-date.js','src/indicator-week.js','src/weekly-indicator.js']
    .map(path=>read(path).replace(/^import .*$/gm,'').replaceAll('export ','')).join('\n');
  await page.addScriptTag({content:script+`
   window.reads=0;
   window.unmount=mountWeeklyIndicator(document.querySelector('main'),'user','team',()=>true,async(action,input)=>{
    if(!input.lessons)throw Error('missing');
    return ++reads===1?{day:'2026-12-30',highlight:{description:'Indicador A',period:'Abril 2026',value:'55%'}}:
      {day:'2026-12-31',highlight:{kind:'quiz',title:'Checklist',explanation:'Confira a validade.'}};
   });`});
  assert.match(await page.locator('main').innerText(),/55%/);
  await page.clock.runFor(2500);
  assert.match(await page.locator('main').innerText(),/Quiz.*Checklist.*Confira a validade/s);
  assert.doesNotMatch(await page.locator('main').innerText(),/55%/);
  await page.clock.fastForward(3600000);
  assert.equal(await page.evaluate(()=>{unmount();return reads;}),2);
 }finally{await browser.close();}
});
const main=read('src/main.js'),shell=main.slice(main.indexOf('function shellView() {'),main.indexOf('async function loadHome()')).replaceAll('import.meta.env.BASE_URL',"'/SAHMT-V2.0.github.io/'");
test('Home keeps full-width entries separated and auxiliary actions reachable',async()=>{
 const ctx=vm.createContext({currentRoute:()=> 'home',session:{status:'signed-in',accountMode:'administrator',user:{displayName:'Pessoa de teste'},profile:{displayName:'Pessoa de teste',active:true,access:true}},labels:{checklist:['Checklist',''],labels:['Etiquetas',''],occurrences:['REGISTROS DE OCORRÊNCIAS','Relatos e análises'],management:['Governança','']},can:()=>false,canUseGovernanceHub:()=>true,hasOccurrencePermission:()=>true,canUseVacationModule:()=>true,canUseYearEndSchedule:()=>true,fgChecklistEnabled:true,fhLabelsEnabled:true,appFeatures:{},featureEnabledForRoute:()=>true,APP_VERSION:'TEST',escapeHtml:String,notice:'',communicationFeatureEnabled:true});
 const cards=main.slice(main.indexOf('function moduleCards() {'),main.indexOf('function hasOccurrencePermission()')).replaceAll('import.meta.env.BASE_URL',"'/SAHMT-V2.0.github.io/'");
 vm.runInContext(cards+shell+'\nglobalThis.markup=shellView();',ctx);
 ctx.markup=ctx.markup.replace(/src="\/SAHMT-V2.0.github.io\/([^\"]+)"/g,(_,path)=>`src="data:${path.endsWith('.svg')?'image/svg+xml':'image/png'};base64,${readFileSync(new URL('../public/'+path,import.meta.url)).toString('base64')}"`);
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{const page=await browser.newPage();await page.route('**/*',r=>r.abort());await page.emulateMedia({reducedMotion:'reduce'});for(const [width,height]of [[320,568],[390,844],[430,932],[844,390],[1280,900]]){
  await page.setViewportSize({width,height});await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+read('src/styles.css')+read('src/home-layout.css')+read('src/communication.css')+'</style>'+ctx.markup);
  assert.doesNotMatch(await page.locator('.home-welcome').innerText(),/Seu dia começa|Acolher, colaborar|AMBIENTE INTEGRADO/);
  assert.equal(await page.locator('[data-home-welcome-message]').textContent(),'');
  await page.addScriptTag({content:"(()=>{const indicatorDay=()=>({date:'2026-12-29',next:Date.now()+86400000});"+read('src/weekly-indicator.js').replace(/^import .*$/gm,'').replace('export function','function')+
   "window.showWeekly=(...args)=>{window.endHighlight?.();return window.endHighlight=mountWeeklyIndicator(...args)};window.showWeekly(document.querySelector('.home-welcome__copy'),'u','team',()=>true,async()=>({day:'2026-12-29',highlight:{value:'0,111607%',period:'Setembro 2026',description:'Incidência de hipotermia não intencional do intraoperatório até a alta anestésica'}}));})();"});
  assert.match(await page.locator('#home-welcome-title').textContent(),/Incidência de hipotermia/);
  assert.match(await page.locator('[data-home-welcome-message]').textContent(),/0,111607%/);
  assert.equal(await page.locator('[data-home-welcome-message]').evaluate(p=>p.getBoundingClientRect().bottom<=p.closest('.home-welcome').getBoundingClientRect().bottom+1),true);
  await page.evaluate(()=>{window.showWeekly(document.querySelector('.home-welcome__copy'),'second','team',()=>true,async()=>({day:'2026-12-29',highlight:{value:'91,80%',period:'1º sem. 2026',description:'dos clientes foram classificados como promotores no NPS.'}}))});
  assert.equal(await page.locator('#home-welcome-title').textContent(),'Pesquisa de Satisfação do Cliente');
  assert.match(await page.locator('.home-welcome__eyebrow').textContent(),/1º semestre de 2026/);
  assert.match(await page.locator('[data-home-welcome-message]').textContent(),/91,80%.*recomendar o serviço de anestesia/);
  assert.equal(await page.locator('[data-home-welcome-message]').evaluate(p=>p.getBoundingClientRect().bottom<=p.closest('.home-welcome').getBoundingClientRect().bottom+1),true);
  await page.evaluate(()=>{window.showWeekly(document.querySelector('.home-welcome__copy'),'third','team',()=>true,async()=>({day:'2026-12-29',highlight:{kind:'indicator',period:'1º semestre de 2026',title:'Pesquisa de Satisfação do Cliente',explanation:'Na pergunta sobre clareza, 13,37% responderam “não”. Rever o que foi explicado e de que maneira ajuda a investigar o resultado sem presumir a causa.'}}))});
  assert.match(await page.locator('[data-home-welcome-message]').textContent(),/13,37%/);
  assert.ok(await page.locator('[data-home-welcome-message]').evaluate(p=>p.getBoundingClientRect().bottom<=p.closest('.home-welcome').getBoundingClientRect().bottom+1));
  assert.equal(await page.locator('.main-content > .comm-forward').count(),0);
  assert.equal(await page.locator('.schedule-card,.home-header-scale').count(),0);
  assert.deepEqual(await page.locator('.module-card[data-route]').evaluateAll(bs=>bs.map(b=>b.dataset.route)),['checklist','schedule','labels','occurrences','management-hub']);
  const boxes=await page.locator('.module-card').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {y:r.y,width:r.width,height:r.height};}));
  for(let i=0;i<boxes.length;i++){assert.equal(boxes[i].width,boxes[0].width);assert.ok(boxes[i].height>=44);if(i)assert.ok(boxes[i].y>boxes[i-1].y+boxes[i-1].height);}
  assert.equal(await page.locator('.comm-inbox-shortcut').count(),0);
  for(const b of await page.locator('.module-card').all()){await b.scrollIntoViewIfNeeded();const box=await b.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=height,JSON.stringify({width,height,box}));}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('.module-card').first().scrollIntoViewIfNeeded();
  assert.equal(await page.locator('.weekly-fireworks').count(),0);
  if(width===390||width===1280){
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.evaluate(()=>{window.endHighlight=window.showWeekly(document.querySelector('.home-welcome__copy'),'third','team',()=>true,()=>{throw Error('unexpected request')})});
   assert.equal(await page.locator('[data-week-ready]').count(),1);
   assert.equal(await page.locator('canvas.weekly-fireworks').count(),0);
   await page.evaluate(()=>window.endHighlight());
   assert.equal(await page.locator('[data-week-ready]').count(),0);
   await page.emulateMedia({reducedMotion:'reduce'});
  }
  if(process.env.HOME_PREVIEW_PATH&&width===390)await page.screenshot({path:process.env.HOME_PREVIEW_PATH});
 }}finally{await browser.close();}
});

test('FF espera a Home estabilizar e combina foco e retorno em uma consulta',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  await page.clock.install();
  await page.setContent('<div id="notices"></div>');
  await page.addScriptTag({content:'const inboxUnread=()=>undefined,setInboxUnread=()=>{};'+read('src/communication-home-banners.js').replace(/^import .*$/gm,'').replace('export function','function')});
  await page.evaluate(()=>{
   window.calls=0;
   const root=document.querySelector('#notices');
   const client={economy:()=>({level:()=>0}),dispose(){},request:async()=>{calls++;return {ane:true,items:[],unread:{hasUnread:false}}}};
   window.mount=()=>mountCommunicationHomeBanners(root,{user:{uid:'fixture'},client,inboxShortcut:root});
   window.stopHome=mount();
  });
  await page.clock.runFor(60);
  await page.evaluate(()=>stopHome());await page.clock.runFor(220);
  assert.equal(await page.evaluate(()=>calls),0);
  await page.evaluate(()=>{window.stopHome=mount();window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  await page.clock.runFor(220);assert.equal(await page.evaluate(()=>calls),1);
  await page.evaluate(()=>stopHome());
 }finally{await browser.close();}
});
