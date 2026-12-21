import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

const engine=process.env.SAHMT_BROWSER_ENGINE==='webkit'?webkit:chromium;
const base='/SAHMT-V2.0.github.io/';

test('legacy FB entry opens Pessoas and only reads receipts for the selected card',{timeout:60000},async()=>{
 const [main,router,prefix]=await Promise.all(['src/main.js','src/router.js','tests/app-updates-control.fixture.js'].map(path=>readFile(path,'utf8')));
 const render=main.slice(main.indexOf('async function render() {'),main.indexOf('function renderOnlineGate()'));
 const click=main.slice(main.lastIndexOf("document.addEventListener('click',async event=>{"),main.indexOf('const targetedAppUpdates='));
 const administration=main.slice(main.indexOf('async function preparePeopleAdministration('),main.indexOf('async function loadDailyChecklist('));
 const runtime=prefix+'\n'+router.replace(/^import .*;\r?\n/gm,'').replaceAll('export ','')+'\n'+render+'\n'+click+'\n'+administration+
  "\nwindow.addEventListener('hashchange',()=>render());await render();window.controlFixture.ready=true;";
 const reads=[],profileChanges=[],errors=[];
 const people=[
  ['member','Álvaro FA','z-fixture','EFETIVO'], ['other','Beatriz FA','a-fixture','EFETIVO'],
  ['r1','Residente A','r1','RESIDENTE_1'], ['r2','Residente B','r2','RESIDENTE_2'],
  ['r3','Residente C','r3','RESIDENTE_3'], ['sub','Substituta','sub','SUBSTITUTO'],
  ['uncategorized','Conta administrativa','admin','ADMINISTRADOR'],
  ...Array.from({length:18},(_,i)=>['staff-'+i,'Pessoa '+i,'staff-'+i,'EFETIVO']),
 ].reverse();
 const users=people.map(([uid,displayName,email])=>({uid,displayName,email:email+'@example.invalid',active:true,access:true}));
 const assignments=people.map(([uid,,email,category])=>({schemaVersion:1,identityStatus:'LINKED',uid,email:email+'@example.invalid',memberCategories:[category]}));
 const plugin={name:'control-route-preview',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const path=req.url?.split('?')[0];
  if(path===base||path===base+'gestao/'){
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/app-updates-targeted.css?direct"><div id="app"></div><script type="module" src="/__control-runtime.js"></script></html>');return;
  }
  if(path==='/__control-runtime.js'){
   const source=runtime.replaceAll("import('./management-entry-session.js')",'fixtureManagementSession()')
    .replaceAll("import('./fi-admin-data.js')",'fixtureAdminData()')
    .replaceAll("import('./app-installation-status.js')","import('/src/app-installation-status.js')")
    .replaceAll("import('./fi-control-","import('/src/fi-control-").replaceAll("import('./fi-control.css')","import('/src/fi-control.css')").replaceAll('import.meta.env.BASE_URL',"'/'");
   res.setHeader('Content-Type','text/javascript');res.end(source);return;
  }
  if(path!=='/__control-updates')return next();
  let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body);let value={};
  if(input.action==='users'){reads.push(input);value=users;}
  if(input.action==='categories'){reads.push(input);value=assignments;}
  if(input.action==='read'){reads.push(input);value={request:null,devices:input.target==='FA'&&input.uid==='member'?[
   {uid:'member',deviceId:'00000001-0000-4000-8000-000000000001',target:'FA',platform:'Android',displayMode:'standalone',appVersion:'V2.2',loadedRelease:200,confirmedRequestId:'',lastSeenAt:Date.parse('2026-11-13T12:30:45Z')},
   {uid:'member',deviceId:'00000002-0000-4000-8000-000000000002',target:'FA',platform:'iOS',displayMode:'browser',appVersion:'V2.1',loadedRelease:190,confirmedRequestId:'',lastSeenAt:Date.parse('2026-11-14T15:00:00Z')},
   {uid:'member',deviceId:'00000001-0000-8000-8000-000000000001',target:'FA',platform:'Android',displayMode:'standalone',appVersion:'V2.9',loadedRelease:290,lastSeenAt:Date.parse('2026-11-15T12:30:00Z')},
   {uid:'member',deviceId:'00000003-0000-4000-8000-000000000003',target:'FB',platform:'Android',displayMode:'standalone',appVersion:'V2.8',loadedRelease:280,lastSeenAt:Date.parse('2026-11-17T12:30:00Z')},
  ]:[]};}
  if(input.action==='push'){reads.push(input);value={active:input.uid==='member'};}
  if(input.action==='saveProfile')profileChanges.push(input.profile);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));
 });}};
 const server=await createServer({configFile:false,appType:'custom',root:process.cwd(),base:'/',cacheDir:'.local-preview/vite-control-route',optimizeDeps:{noDiscovery:true,entries:[]},plugins:[plugin],server:{host:'127.0.0.1',port:0,strictPort:false}});
 let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch({headless:true,...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:process.env.CI||process.env.SAHMT_BROWSER_ENGINE==='webkit'?{}:{channel:'msedge'})});const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+base+'gestao/#/management');await page.waitForFunction(()=>window.controlFixture?.ready);
  assert.deepEqual(await page.evaluate(()=>({target:window.controlFixture.target,cutover:window.controlFixture.cutover})),{target:'FB',cutover:true});
  await page.locator('[data-app-update-panel]').click();await page.waitForURL(origin+base+'#/people');
  await page.getByRole('heading',{name:'Efetivos'}).waitFor();
  assert.equal(await page.evaluate(()=>window.controlFixture.target),'FA');
  assert.deepEqual(await page.locator('[data-people-group] h3').allTextContents(),['Efetivos','Residentes','Substitutos','Administradores']);
  assert.equal(await page.locator('[data-people-card]').count(),25);
  assert.equal(await page.locator('[data-person-registration],[data-person-participation],[data-people-activity-label]').count(),0);
  assert.equal(await page.locator('.people-card-body > :not(.people-account-actions)').count(),0);
  assert.deepEqual((await page.locator('[data-people-card] strong').allTextContents()).slice(0,2),['Álvaro FA','Beatriz FA']);
  assert.deepEqual(reads.map(read=>read.action).sort(),['categories','users']);
  assert.equal(await page.getByText('Atualização do aparelho',{exact:true}).count(),0);
  assert.equal(await page.getByText('Consultar como usuário',{exact:true}).count(),0);
  await page.getByRole('searchbox').fill('alvaro');
  assert.equal(await page.locator('[data-people-card]:visible').count(),1);
  const card=page.locator('[data-people-card]:visible');
  assert.equal((await card.innerText()).trim(),'Álvaro FA');
  assert.equal(await card.locator('.people-manage-trigger').isVisible(),false);
  await card.locator('.people-card-name').click();
  assert.equal(await card.locator('[data-people-push]').isVisible(),false);
  await card.locator('.people-manage-trigger').click();
  await card.getByText('Ativado',{exact:true}).waitFor();
  assert.equal(await card.locator('[data-people-push]').getAttribute('data-push-state'),'active');
  await card.getByText('13/11/2026, 09:30:45',{exact:true}).waitFor();
  assert.equal(await card.locator('[data-pwa-version]').innerText(),'V2.2');
  assert.equal(await card.locator('[data-browser-last-seen]').innerText(),'14/11/2026, 12:00:00');
  assert.equal(await card.locator('[data-browser-version]').innerText(),'Versão: V2.1');
  assert.deepEqual(await page.evaluate(()=>window.controlFixture.peopleConnections()),['member']);
  await page.evaluate(()=>window.controlFixture.publishConnections('member',[
   {uid:'member',deviceId:'00000001-0000-4000-8000-000000000001',target:'FA',platform:'Android',displayMode:'standalone',appVersion:'V2.2',loadedRelease:200,lastSeenAt:Date.parse('2026-11-13T12:30:45Z')},
   {uid:'member',deviceId:'00000002-0000-4000-8000-000000000002',target:'FA',platform:'iOS',displayMode:'browser',appVersion:'V3.50',loadedRelease:350,lastSeenAt:Date.parse('2026-12-03T17:05:06Z')},
  ]));
  await card.getByText('Versão: V3.50',{exact:true}).waitFor();
  assert.equal(await card.locator('[data-browser-last-seen]').innerText(),'03/12/2026, 14:05:06');
  assert.equal(await card.locator('[data-pwa-version]').innerText(),'V2.2');
  await card.locator('.people-card-name').click();
  await page.waitForFunction(()=>window.controlFixture.peopleConnections().length===0);
  await card.locator('.people-card-name').click();
  await page.waitForFunction(()=>window.controlFixture.peopleConnections().includes('member'));
  await card.getByRole('button',{name:'Editar',exact:true}).click();
  const editor=card.locator('.people-permission-form');
  assert.deepEqual(await editor.locator('input').evaluateAll(inputs=>inputs.map(input=>[input.name,input.value])),
    [['permission','admin'],['permission','usersManage'],['permission','scheduleRead']]);
  await editor.getByRole('checkbox',{name:'Consultar escala'}).check();
  const profileSaved=page.waitForResponse(response=>response.url().endsWith('/__control-updates')&&response.request().postDataJSON()?.action==='saveProfile');
  await editor.getByRole('button',{name:'Salvar permissões'}).click();
  await profileSaved;
  assert.deepEqual(profileChanges,[{uid:'member',changes:{scheduleRead:true}}]);
  assert.ok(reads.every(read=>read.target==='FA'));
  assert.deepEqual(reads.filter(read=>read.action==='read').map(read=>read.uid),['member','member']);
  await page.getByRole('searchbox').fill('beatriz');
  await card.locator('.people-card-name').click();
  await card.locator('.people-manage-trigger').click();
  await card.getByText('Não ativado',{exact:true}).waitFor();
  await card.locator('[data-pwa-last-seen]').getByText('Sem conexão registrada',{exact:true}).waitFor();
  const before=reads.length;await page.evaluate(()=>sessionStorage.setItem('control-fixture-role','anestesiologista'));
  await page.goto(origin+base+'?fixture=denied#/app-updates-control');await page.waitForURL(origin+base+'?fixture=denied#/home');
  assert.equal(await page.locator('[data-people-card]').count(),0);assert.equal(reads.length,before);
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser?.close();await server.close();}
});
