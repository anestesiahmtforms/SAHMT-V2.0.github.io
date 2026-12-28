import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {chromium} from 'playwright';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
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
  await page.addScriptTag({content:"(()=>{const indicatorWeek=()=>({number:1});"+read('src/weekly-indicator.js').replace(/^import .*$/gm,'').replace('export function','function')+
   "window.showWeekly=(...args)=>{window.endHighlight?.();return window.endHighlight=mountWeeklyIndicator(...args)};window.showWeekly(document.querySelector('.home-welcome__copy'),'u','team',()=>true,async()=>({week:1,highlight:{value:'0,111607%',period:'Setembro 2026',description:'Incidência de hipotermia não intencional do intraoperatório até a alta anestésica'}}));})();"});
  assert.match(await page.locator('#home-welcome-title').textContent(),/Incidência de hipotermia/);
  assert.match(await page.locator('[data-home-welcome-message]').textContent(),/0,111607%/);
  assert.equal(await page.locator('[data-home-welcome-message]').evaluate(p=>p.getBoundingClientRect().bottom<=p.closest('.home-welcome').getBoundingClientRect().bottom+1),true);
  await page.evaluate(()=>{window.showWeekly(document.querySelector('.home-welcome__copy'),'second','team',()=>true,async()=>({week:1,highlight:{value:'91,80%',period:'1º sem. 2026',description:'dos clientes foram classificados como promotores no NPS.'}}))});
  assert.equal(await page.locator('#home-welcome-title').textContent(),'Pesquisa de Satisfação do Cliente');
  assert.match(await page.locator('.home-welcome__eyebrow').textContent(),/1º semestre de 2026/);
  assert.match(await page.locator('[data-home-welcome-message]').textContent(),/91,80%.*recomendar o serviço de anestesia/);
  assert.equal(await page.locator('[data-home-welcome-message]').evaluate(p=>p.getBoundingClientRect().bottom<=p.closest('.home-welcome').getBoundingClientRect().bottom+1),true);
  assert.equal(await page.locator('.main-content > .comm-forward').count(),0);
  assert.equal(await page.locator('.schedule-card,.home-header-scale').count(),0);
  assert.deepEqual(await page.locator('.module-card[data-route]').evaluateAll(bs=>bs.map(b=>b.dataset.route)),['checklist','schedule','labels','occurrences','management-hub']);
  const boxes=await page.locator('.module-card').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {y:r.y,width:r.width,height:r.height};}));
  for(let i=0;i<boxes.length;i++){assert.equal(boxes[i].width,boxes[0].width);assert.ok(boxes[i].height>=44);if(i)assert.ok(boxes[i].y>boxes[i-1].y+boxes[i-1].height);}
  for(const b of await page.locator('.module-card,.comm-inbox-shortcut').all()){await b.scrollIntoViewIfNeeded();const box=await b.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=height,JSON.stringify({width,height,box}));}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('.module-card').first().scrollIntoViewIfNeeded();
  assert.equal(await page.locator('.weekly-fireworks').count(),0);
  if(width===390||width===1280){
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.evaluate(()=>{window.endHighlight=window.showWeekly(document.querySelector('.home-welcome__copy'),'second','team',()=>true,()=>{throw Error('unexpected request')})});
   const fx=page.locator('.home-welcome>.weekly-fireworks');
   await fx.waitFor({state:'visible',timeout:3000});
   assert.equal(await fx.evaluate(c=>{
    const r=c.getBoundingClientRect(),b=c.parentElement.getBoundingClientRect();
    return getComputedStyle(c).pointerEvents==='none'&&r.left>=b.left&&r.right<=b.right&&r.top>=b.top&&r.bottom<=b.bottom;
   }),true);
   if(width===390){
    await page.waitForTimeout(5100);
    const snapshot=()=>fx.evaluate(c=>c.toDataURL());
    const before=await snapshot();
    await page.waitForTimeout(180);
    assert.ok(await snapshot()!==before);
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
    assert.equal(await fx.count(),0);
    await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
    await fx.waitFor({state:'visible'});
   }
   await page.emulateMedia({reducedMotion:'reduce'});
   await fx.waitFor({state:'detached',timeout:3000});
   await page.emulateMedia({reducedMotion:'no-preference'});
   await fx.waitFor({state:'visible'});
   await page.evaluate(()=>window.endHighlight());
   assert.equal(await fx.count(),0);
   await page.emulateMedia({reducedMotion:'reduce'});
  }
  if(process.env.HOME_PREVIEW_PATH&&width===390)await page.screenshot({path:process.env.HOME_PREVIEW_PATH});
 }}finally{await browser.close();}
});
