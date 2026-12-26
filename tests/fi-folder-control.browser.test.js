import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {createFiControlWorker} from '../worker-fi-control/worker.js';

const fixture=`
import {mountManagementHub} from './src/management-hub.js';
import {createFolderSwitches} from './src/folder-switches.js';
import {operationalFolderAllowed} from './src/operational-folders.js';
import {renderFiControl} from './src/fi-control-ui.js';
import './src/folder-switches.css';
const panel=document.querySelector('#panel');
let policy=await window.readPolicy(),role='admin',cleanup;
window.progress=[];window.errors=[];window.routes=[];
const session=()=>({status:'signed-in',accountMode:role==='team'?'team':'administrator',user:{uid:'admin',email:'a@example.test',emailVerified:true},
 profile:{uid:'admin',email:'a@example.test',active:true,access:true,permissions:{admin:role!=='member'}}});
const state=id=>operationalFolderAllowed(policy,id)?'active':'inactive';
const controls=createFolderSwitches({session,state,policy:()=>policy,functionalPolicy:()=>({revision:3}),notify:text=>window.errors.push(text),
 publish:async({functional,data})=>{
  if(functional)throw Error('wrong service');
  const result=await window.change(data);
  policy=await window.readPolicy();window.openHub(document.querySelector('dialog').dataset.panel,role);
  return result;
 }});
document.addEventListener('click',controls.click,true);
window.openHub=(initialPanel='home',mode='admin')=>{
 cleanup?.();role=mode;
 cleanup=mountManagementHub(panel,{initialPanel,displayName:'Equipe',folderControls:controls,
   folderAllowed:id=>controls.admin()||state(id)==='active',folderState:state,communicationAllowed:true,climateEnabled:true,
   access:{functional:true,records:true,groups:true,results:true,satisfactionResults:true,peopleIndicators:true,fiControl:controls.admin(),professional:true,participantSurveys:true,
    surveyDirectory:true,epidemiological:true,clientSatisfaction:true,qmentum:true,institutionalSurveys:true,yearEndSchedule:true,vacations2027:true},
   readActivityProgress:key=>{window.progress.push(key);return 'complete';},isSurveySessionCurrent:()=>true,
   onExit:()=>window.routes.push('home'),onNavigate:route=>window.routes.push(route)});
};
window.central=renderFiControl({profile:{permissions:{admin:true}},scoreAdministrator:true});
window.openHub();window.ready=true;
`;
for(const engine of [chromium,webkit])test('Controles nas próprias pastas, revisão administrativa e navegação da equipe – '+engine.name(),async t=>{
 const {outputFiles}=await build({stdin:{contents:fixture,resolveDir:process.cwd()},format:'esm',bundle:true,write:false,outdir:'dist',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl','.png':'dataurl'}});
 const browser=await engine.launch({headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:680}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(6000);
 const records=new Map([['FA',{value:{schemaVersion:1,revision:1,disabled:[]},version:'1'}]]);
 let admin=true;
 const worker=createFiControlWorker({verifyActor:async()=>({uid:'admin',fiUid:'admin-fi',profile:{active:true,access:true,role:admin?'administrador_app':'usuario'}}),
  buildServices:()=>assert.fail('unexpected service'),
  buildFolderPublisher:()=>({read:async id=>records.get(id)||null,write:async(id,value,version)=>{
   assert.equal(records.get(id)?.version??null,version);
   const record={version:String(Number(version)+1),value};
   records.set(id,record);return record;
  }})});
 const publish=async input=>worker.fetch(new Request('https://local.test/v1/control',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
  body:JSON.stringify({action:'folders.publish',input})}),{FI_CONTROL_ENABLED:'true',FI_FOLDER_MANAGEMENT_ENABLED:'true'});
 await page.exposeFunction('readPolicy',()=>records.get('FA').value);
 await page.exposeFunction('change',async data=>{const r=await publish(data);assert.equal(r.status,200);return r.json();});
 await page.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body><div class="app-shell"><main class="main-content"><section class="module-view panel"><div id="panel"></div></section></main></div><script type="module" src="/fixture.js"></script></body></html>'});
  if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:outputFiles.find(f=>f.path.endsWith('.js')).text});
  if(path==='/fixture.css')return route.fulfill({contentType:'text/css',body:readFileSync('src/styles.css','utf8')+'\n'+outputFiles.find(f=>f.path.endsWith('.css')).text});
  return route.abort();
 });
 await page.goto('https://local.test/');
 await page.waitForFunction(()=>window.ready);
 const toggle=id=>page.locator('[data-folder-switch="'+id+'"]');
 const show=(panel,role='admin')=>page.evaluate(([p,r])=>window.openHub(p,r),[panel,role]);
 const click=async(id,next)=>{
  await toggle(id).click();
  await page.locator('[data-folder-switch="'+id+'"][data-state="'+next+'"]').waitFor();
 };
 const central=await page.evaluate(()=>window.central);
 assert.doesNotMatch(central,/Controle de pastas|data-fi-folder/);
 assert.match(central,/Central de pontuação/);assert.doesNotMatch(central,/Contribuições da Equipe/);
 assert.equal(await toggle('comunicacao').count(),0);
 assert.equal(await toggle('fi-control').count(),0);
 for(const [width,height] of [[320,565],[390,680],[812,375],[1280,850]]){
  await page.setViewportSize({width,height});
  assert.ok(await page.locator('.management-hub-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.ok(await toggle('gestao').evaluate(el=>el.getBoundingClientRect().height>=42));
  if(process.env.SAHMT_FOLDER_SHOTS&&width===390)await page.screenshot({path:'.local-preview/folder-home-'+engine.name()+'.png'});
 }
 await page.setViewportSize({width:375,height:667});
 await click('indicadores','inactive');
 assert.deepEqual(await page.evaluate(()=>window.routes),[]);
 await page.getByRole('button',{name:'PAINEL DE INDICADORES',exact:true}).click();
 assert.equal(await toggle('indicadores/satisfacao-cliente').getAttribute('aria-checked'),'false');
 await page.locator('[data-hub-item="0"]').click();
 assert.equal(await page.locator('#management-hub-title').textContent(),'Qualidade Assistencial');
 await page.locator('[data-hub-item="0"]').click();
 assert.deepEqual(await page.evaluate(()=>window.routes),['modulo/satisfacao-cliente']);
 // The moved records retain their independent activation policy.
 await show('results','member');
 assert.equal(await page.getByRole('button',{name:/Práticas Organizacionais \(ROPs\)/}).count(),1);
 assert.equal(await page.getByRole('button',{name:/Qualidade Assistencial/}).count(),0);
 await show('results');
 assert.equal(await page.locator('.folder-extras').count(),0);
 await show('home');
 await page.getByText('Outras pastas',{exact:true}).click();
 assert.equal(await toggle('registros/analises-indicadores').count(),1);
 await toggle('registros').click();
 await page.locator('[data-folder-switch="registros"][data-state="inactive"]').waitFor({state:'attached'});
 for(const role of ['team','member']){
  await show('home',role);
  assert.equal(await page.getByRole('switch').count(),0);
  assert.equal(await page.getByRole('button',{name:'PAINEL DE INDICADORES',exact:true}).count(),0);
  assert.equal(await page.locator('[data-comm-hub]').count(),1);
  await show('results',role);
  assert.equal(await page.locator('dialog').getAttribute('data-panel'),'home');
 }
 await show('home');await click('indicadores','active');
 await page.getByText('Outras pastas',{exact:true}).click();
 await toggle('registros').click();
 await page.locator('[data-folder-switch="registros"][data-state="active"]').waitFor({state:'attached'});
 for(const role of ['admin','member']){
  for(const [width,height] of [[320,568],[390,844],[740,360],[1280,850]]){
   await page.setViewportSize({width,height});
   await show('results',role);
   assert.equal(await page.locator('.folder-extras,.indicator-analysis-link').count(),0);
   for(const [panel,title,route] of [
    ['qualityIndicators','Qualidade Assistencial','modulo/satisfacao-cliente'],
    ['results','Gestão Administrativa','modulo/indicadores-pessoas']]){
    const centered=async()=>{
     const view=await page.locator('dialog[open]').evaluate(el=>{
      const r=el.getBoundingClientRect(),body=el.querySelector('.management-hub-body');
      const rows=[...el.querySelectorAll('.management-hub-button')].map(b=>b.getBoundingClientRect());
      const back=el.querySelector('[data-hub-back]').getBoundingClientRect();
      return Math.abs(r.x+r.width/2-innerWidth/2)<2&&Math.abs(r.y+r.height/2-innerHeight/2)<2&&
       rows.length>0&&rows.every((row,i)=>!i||row.top-rows[i-1].bottom>=19)&&
       (body.scrollHeight>body.clientHeight?back.top>=body.getBoundingClientRect().bottom:back.top-rows.at(-1).bottom>=22)&&back.bottom<=r.bottom&&
       r.height<=(['results','qualityIndicators'].includes(el.dataset.panel)?innerHeight:Math.min(390,innerHeight))&&body.scrollWidth<=body.clientWidth+1&&
       [...el.querySelectorAll('.management-hub-label')].every(label=>label.scrollHeight<=label.closest('button').clientHeight+1);
     });
     assert.equal(view,true,[role,width,height,panel].join(' '));
     assert.equal(await page.locator('.management-hub-footer button').count(),1);
    };
    await centered();
    if(process.env.SAHMT_FOLDER_SHOTS&&width===320)await page.screenshot({path:'.local-preview/indicator-results-'+role+'-'+engine.name()+'.png'});
    await page.getByRole('button',{name:title,exact:true}).click();
    assert.equal(await page.locator('dialog[open]').getAttribute('data-panel'),panel);
    await centered();
    if(process.env.SAHMT_FOLDER_SHOTS&&width===320)await page.screenshot({path:'.local-preview/indicator-'+panel+'-'+role+'-'+engine.name()+'.png'});
    if(panel!=='results')await page.locator('[data-hub-item="0"]').click();
    assert.equal(await page.evaluate(()=>window.routes.at(-1)),route);
    if(panel!=='results')await page.locator('[data-hub-back]').click();
    assert.equal(await page.locator('dialog[open]').getAttribute('data-panel'),'results');
   }
  }
 }
 await page.setViewportSize({width:375,height:667});
 await show('enquetes');await click('consultas/pesquisas/clima','inactive');
 await page.evaluate(()=>window.progress=[]);
 await show('enquetes');assert.ok(!(await page.evaluate(()=>window.progress)).includes('climate'));
 assert.ok(await page.locator('.management-hub-grid').evaluate(grid=>{
  const [first,second]=grid.children;
  return second.getBoundingClientRect().top-first.getBoundingClientRect().bottom>=19;
 }));
 if(process.env.SAHMT_FOLDER_SHOTS)await page.screenshot({path:'.local-preview/folder-surveys-'+engine.name()+'.png'});
 await show('enquetes','member');
 assert.equal(await page.locator('[data-hub-item="1"]').count(),0);
 await show('qualityIndicators');
 await click('registros/outros/mapa-de-risco','inactive');
 await show('results');
 assert.equal(await toggle('registros/outros').count(),0);
 await click('indicadores/satisfacao-cliente','inactive');
 await show('qualityIndicators','member');
 assert.equal(await page.getByRole('button',{name:/Relatórios Trimestrais/}).count(),0);
 await show('results');await click('indicadores/satisfacao-cliente','active');
 await show('qualityIndicators','member');
 assert.equal(await page.getByRole('button',{name:/Mapa De Risco/}).count(),0);
 assert.equal(await page.getByRole('button',{name:/Relatórios Trimestrais/}).count(),1);
 assert.equal(await page.getByRole('button',{name:/Plano de Segurança/}).count(),1);
 await show('strategicIndicators');
 assert.equal(await page.locator('[data-strategic-card]').count(),13);
 assert.equal(await page.locator('[data-folder-switch^="registros/estrategicos/"]').count(),0);
 await show('results');
 assert.equal(await toggle('registros/estrategicos').count(),1);
 await show('strategicIndicators');
 await show('ropIndicators');
 assert.equal(await page.locator('[data-rop-card]').count(),0);
 assert.equal(await page.locator('.rop-area-navigation [data-hub-item]').count(),6);
 for(const [id,row] of records)assert.deepEqual(row.value,records.get('FA').value,id);
 assert.equal(records.size,10);
 admin=false;
 const before=records.get('FA').value;
 assert.equal((await publish({id:'gestao',enabled:false,revision:before.revision})).status,403);
 assert.deepEqual(records.get('FA').value,before);
 assert.deepEqual(await page.evaluate(()=>window.errors),[]);
 assert.deepEqual(errors,[]);
});
