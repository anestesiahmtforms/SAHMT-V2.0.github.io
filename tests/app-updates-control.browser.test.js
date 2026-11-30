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
 const administration=main.slice(main.indexOf('async function preparePeopleAdministration('),main.indexOf('async function loadLabelPermissionDirectory('));
 const runtime=prefix+'\n'+router.replace(/^import .*;\r?\n/gm,'').replaceAll('export ','')+'\n'+render+'\n'+click+'\n'+administration+
  "\nwindow.addEventListener('hashchange',()=>render());await render();window.controlFixture.ready=true;";
 const reads=[],requests=[],profileChanges=[],errors=[];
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
    .replaceAll("import('./app-updates-targeted-admin.js')",'fixtureAppUpdates()')
    .replaceAll("import('./fi-control-","import('/src/fi-control-").replaceAll("import('./fi-control.css')","import('/src/fi-control.css')").replaceAll('import.meta.env.BASE_URL',"'/'");
   res.setHeader('Content-Type','text/javascript');res.end(source);return;
  }
  if(path!=='/__control-updates')return next();
  let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body);let value={};
  if(input.action==='users'){reads.push(input);value=users;}
  if(input.action==='categories'){reads.push(input);value=assignments;}
  if(input.action==='read'){reads.push(input);value={request:null,devices:input.target==='FA'&&input.uid==='member'?[
   {uid:'member',deviceId:'00000001-0000-4000-8000-000000000001',target:'FA',platform:'Android',displayMode:'standalone',appVersion:'V2.2',loadedRelease:200,confirmedRequestId:'',lastSeenAt:Date.parse('2026-11-13T12:30:00Z')},
   {uid:'member',deviceId:'00000002-0000-4000-8000-000000000002',target:'FA',platform:'iOS',displayMode:'browser',appVersion:'V2.1',loadedRelease:190,confirmedRequestId:'',lastSeenAt:Date.parse('2026-11-12T15:00:00Z')},
  ]:[]};}
  if(input.action==='request')requests.push(input);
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
  assert.deepEqual((await page.locator('[data-people-card] strong').allTextContents()).slice(0,2),['Álvaro FA','Beatriz FA']);
  assert.deepEqual(reads.map(read=>read.action).sort(),['categories','users']);
  await page.getByRole('searchbox').fill('alvaro');
  assert.equal(await page.locator('[data-people-card]:visible').count(),1);
  await page.locator('[data-people-card]:visible summary').filter({hasText:'Gerenciar usuário'}).click();
  await page.locator('[data-edit-user="member"]').click();
  const card=page.locator('[data-people-card]:visible');
  await card.locator('form [name=displayName]').fill('Álvaro Editado');
  assert.equal(await card.locator('form [name=email]').getAttribute('readonly'),'');
  const profileSaved=page.waitForResponse(response=>response.url().endsWith('/__control-updates')&&response.request().postDataJSON()?.action==='saveProfile');
  await card.getByRole('button',{name:'Atualizar perfil'}).click();
  await profileSaved;
  assert.deepEqual(profileChanges.map(profile=>[profile.uid,profile.displayName]),[['member','Álvaro Editado']]);
  await page.locator('[data-people-card] form').waitFor({state:'detached'});
  await page.locator('[data-user-app-updates="member"]').waitFor({state:'attached'});
  await page.locator('[data-people-card]').filter({hasText:'Álvaro FA'}).locator('summary').filter({hasText:'Gerenciar usuário'}).click();
  await page.locator('[data-user-app-updates="member"]').click();
  await page.locator('[data-request-update]:enabled').waitFor();
  const dialog=page.locator('.admin-app-updates');
  assert.match(await dialog.innerText(),/Android.*App instalado/s);
  assert.match(await dialog.locator('[data-device-list]').innerText(),/Último acesso:.*13.11.2026.*09:30/);
  assert.ok(reads.every(read=>read.target==='FA'));
  assert.deepEqual(reads.filter(read=>read.action==='read').map(read=>read.uid),['member']);
  const saved=page.waitForResponse(response=>response.url().endsWith('/__control-updates')&&response.request().postDataJSON()?.action==='request');
  await page.locator('[data-request-update]').click();await saved;await page.getByText('Consulta confirmada no servidor.',{exact:true}).waitFor();
  assert.equal(requests.length,1);assert.equal(requests[0].target,'FA');assert.deepEqual(requests[0].uids,['member']);
  await page.locator('[data-close-updates]').click();
  await page.waitForURL(origin+base+'#/people');
  assert.equal(await page.locator('.admin-app-updates').count(),0);
  const before=reads.length;await page.evaluate(()=>sessionStorage.setItem('control-fixture-role','anestesiologista'));
  await page.goto(origin+base+'?fixture=denied#/app-updates-control');await page.waitForURL(origin+base+'?fixture=denied#/home');
  assert.equal(await page.locator('[data-people-card]').count(),0);assert.equal(reads.length,before);
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser?.close();await server.close();}
});
