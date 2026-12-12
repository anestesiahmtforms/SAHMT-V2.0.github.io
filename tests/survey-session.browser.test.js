import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {readFile} from 'node:fs/promises';import {resolve,extname,sep} from 'node:path';import {build} from 'vite';import {chromium} from 'playwright';
import {createSurveyService} from '../worker-training/survey-service.js';import {vaccinationMemoryStore} from './helpers/vaccination-memory-store.js';import {institutionalAssignmentKey} from '../src/institutional-group.js';
test('existing app session opens embedded FE without another login; simultaneous tabs and later visits cannot submit twice',async()=>{
 const profiles=vaccinationMemoryStore(),responses=vaccinationMemoryStore(),identity={uid:'synthetic-one',email:'one@example.invalid',emailVerified:true,provider:'google.com'};
 profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true});profiles.seed('userCategories',await institutionalAssignmentKey(identity.email),{schemaVersion:1,identityStatus:'LINKED',uid:identity.uid,email:identity.email,memberCategories:['RESIDENTE']});responses.seed('stressCycles','2026',{status:'open'});responses.seed('climateCycles','2026',{status:'open'});
 const service=createSurveyService({profileStore:profiles,responseStore:responses}),apiCalls=[],outDir=resolve('.local-preview/survey-embedded-browser');
 let appOrigin,feOrigin;
 const surveyFiles=async(req,res)=>{
  const path=new URL(req.url,'http://local').pathname.replace(/^\/test-surveys/,'');
  const file=resolve(outDir,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(outDir+sep))throw Error();
  res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[extname(file)]||'text/plain');res.end(await readFile(file));
 };
 const appServer=http.createServer(async(req,res)=>{try{
  if(/^\/(test-surveys|assets)\//.test(req.url))return await surveyFiles(req,res);
  if(req.url==='/api'){
   assert.equal(req.headers.authorization,'Bearer synthetic-app-session');let raw='';for await(const part of req)raw+=part;const body=JSON.parse(raw);apiCalls.push(body);const result=await service.execute(body.action,body.input,identity);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;
  }
  if(req.url==='/management-hub.css'){res.setHeader('Content-Type','text/css');res.end(await readFile('src/management-hub.css'));return;}
  if(req.url==='/operational-folder-runtime.js'){res.setHeader('Content-Type','text/javascript');res.end('export const operationalContentAllowed=()=>true;');return;}
  if(req.url==='/management-hub.js'){res.setHeader('Content-Type','text/javascript');res.end((await readFile('src/management-hub.js','utf8')).replace("import './management-hub.css';",'').replace("import './fe-performance.css';",'').replace("import './client-satisfaction-2026.css';",'').replace("import './strategic-indicator-ui.css';",''));return;}
  if(/^\/(governance-navigation|operational-folder-directory|operational-folders|management-seed|rop-indicator-catalog|rop-indicator-ui|strategic-indicator-ui|strategic-indicator-catalog|qmentum-charts|qmentum-catalog|qmentum-engine|qmentum-thresholds|schedule-date)\.js$/.test(req.url)){res.setHeader('Content-Type','text/javascript');res.end(await readFile('src'+req.url));return;}
  if(req.url==='/server/folder-read-policy.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile('server/folder-read-policy.js'));return;}
  if(req.url==='/survey-session-bridge.js'){res.setHeader('Content-Type','text/javascript');res.end((await readFile('src/survey-session-bridge.js','utf8')).replace('https://outros-48120.web.app',feOrigin));return;}
  res.setHeader('Content-Type','text/html');res.end('<html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/management-hub.css"><body style="margin:0;font-family:Arial"><main class="app-shell" id="app"></main><script type="module">import {mountManagementHub} from "/management-hub.js";const local=location.search==="?draft";window.cleanup=mountManagementHub(document.querySelector("#app"),{...(local?{surveyBase:"/test-surveys/",performanceUid:"synthetic-one",onPanelChange:panel=>history.replaceState(null,"","#/"+panel)}:{}),access:{surveys:true,institutionalSurveys:true,participantSurveys:true},initialPanel:location.hash.slice(2)||"institutional",climateEnabled:true,displayName:"Sessão de teste já autenticada",isSurveySessionCurrent:()=>true,onExit:()=>{},performSurvey:async(survey,action,response)=>{const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer synthetic-app-session"},body:JSON.stringify({action,input:{survey,cycle:"2026",...(action==="SUBMIT"?{response}:{})}})});if(!r.ok)throw Error();return r.json();}});</script></html>');
 }catch{res.writeHead(500).end();}});
 const feServer=http.createServer((req,res)=>surveyFiles(req,res).catch(()=>res.writeHead(404).end()));
 await new Promise(done=>appServer.listen(0,'127.0.0.1',done));await new Promise(done=>feServer.listen(0,'127.0.0.1',done));appOrigin='http://127.0.0.1:'+appServer.address().port;feOrigin='http://127.0.0.1:'+feServer.address().port;
 let browser;
 try{
  await build({configFile:'vite.climate.config.js',configLoader:'native',logLevel:'silent',build:{outDir},plugins:[{name:'local-origin-boundary-test-only',enforce:'pre',transform(source,id){if(id.endsWith('/src/survey-session-bridge.js'))return source.replace('https://anestesiahmtforms.github.io',appOrigin);}}]});
  browser=await chromium.launch({headless:true,...(process.env.SAHMT_TEST_CHROMIUM?{executablePath:process.env.SAHMT_TEST_CHROMIUM}:{channel:'msedge'})});const context=await browser.newContext({viewport:{width:390,height:900}}),pages=[await context.newPage(),await context.newPage()],errors=[];
  await context.route('https://outros-48120.web.app/**',route=>route.fulfill({status:302,headers:{location:feOrigin+'/stress.html'}}));
  const drafts=await context.newPage();
  drafts.on('pageerror',e=>errors.push(e.message));
  const localFrame=drafts.frameLocator('iframe');
  await drafts.goto(appOrigin+'/?draft');
  for(const survey of [
   {title:'PESQUISA DE CLIMA ORGANIZACIONAL',field:'input[type=radio][value="NA"]',extra:'textarea',value:'Comentário de teste'},
   {title:'AVALIAÇÃO DE ESTRESSE E FADIGA',field:'input[type=radio][value="2"]',extra:'[name=stress_rating]',value:'0'}
  ]){
   await drafts.getByRole('button',{name:survey.title}).click();
   await localFrame.locator('[name=consent]').check();
   await localFrame.getByRole('button',{name:'Iniciar Pesquisa'}).click();
   await localFrame.locator(survey.field).first().check();
   const extra=localFrame.locator(survey.extra).first();
   if(survey.extra==='textarea')await extra.fill(survey.value);
   else await extra.selectOption(survey.value);
   await drafts.waitForFunction(()=>window.cleanup.canPreserveSurveyView());
   await drafts.keyboard.press('Escape');
   assert.equal(await localFrame.locator('dialog').isVisible(),true);
   assert.equal(await drafts.evaluate(()=>window.cleanup.canPreserveSurveyView()),true);
   await drafts.reload();
   await localFrame.getByRole('button',{name:'Continuar pesquisa'}).click();
   assert.equal(await localFrame.locator(survey.field).first().isChecked(),true);
   assert.equal(await extra.inputValue(),survey.value);
   await localFrame.getByRole('button',{name:'Voltar',exact:true}).click();
   await drafts.getByRole('button',{name:'VOLTAR',exact:true}).click();
  }
  assert.equal(apiCalls.filter(c=>c.action==='SUBMIT').length,0);
  await drafts.close();
  for(const page of pages){page.on('pageerror',e=>errors.push(e.message));await page.goto(appOrigin);await page.getByRole('button',{name:'AVALIAÇÃO DE ESTRESSE E FADIGA'}).click();const frame=page.frameLocator('iframe');await frame.getByRole('heading',{name:'Residentes',exact:true}).waitFor();assert.equal(await frame.locator('form').isVisible(),false);assert.doesNotMatch(await page.locator('[data-hub-user]').innerText(),/Sessão de teste|example.invalid/);assert.equal(await frame.getByRole('button',{name:/Google|Entrar/}).count(),0);assert.equal(await frame.locator('[name=group]').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await frame.locator('[name=consent]').check();await frame.getByRole('button',{name:'Iniciar Pesquisa'}).click();await frame.locator('[name=stress_rating]').selectOption('0');await frame.locator('input[type=radio][value="2"]').evaluateAll(inputs=>inputs.forEach(input=>{input.checked=true;}));}
  await Promise.all(pages.map(page=>page.frameLocator('iframe').locator('[type=submit]').click()));
  for(const page of pages)await page.getByRole('status').filter({hasText:'Sua participação foi registrada.'}).waitFor();
  assert.equal((await responses.list('stressResponses')).length,1);assert.equal((await responses.list('surveyParticipation')).length,1);
  const third=await context.newPage();await third.goto(appOrigin+'/?draft');await third.getByRole('button',{name:'AVALIAÇÃO DE ESTRESSE E FADIGA'}).click();await third.frameLocator('iframe').getByText('Você já participou desta pesquisa neste ciclo. Não é possível enviar outra resposta.').waitFor();assert.equal(await third.frameLocator('iframe').locator('form').isVisible(),false);
  assert.deepEqual(await third.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('sahmt:survey-draft:')).map(key=>key.split(':')[2])),['climate']);
  assert.ok(apiCalls.filter(c=>c.action==='SUBMIT').every(c=>!Object.hasOwn(c.input.response,'uid')&&!Object.hasOwn(c.input.response,'email')));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(done=>appServer.close(done));await new Promise(done=>feServer.close(done));}
});
