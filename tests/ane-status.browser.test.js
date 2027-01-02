import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {mountLuna} from './src/luna.js';
 export * from './src/activity-eligibility.js';
 export {sharedStatus,sharedSurvey} from './src/ane-reads.js';
 export {homeFirstPhases} from './src/ane-indicators.js';
`},bundle:true,format:'iife',globalName:'Ane',write:false});
for(const engine of [chromium,webkit])test('Minhas Pendências mostra pendências sem consultar pontos · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
  await page.clock.install();
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.data={score:{points:12,maximum:40},items:[{title:'Atividade disponível',id:'a'}]};
   window.tipCalls=0;window.calls=0;
   Ane.mountLuna({uid:'teste',mode:'team',route:'labels',active:()=>true,available:()=>true,
    readActivities:async(signal,trial,notify,full)=>full?[{id:'event',title:'Análise de ocorrência',progress:'yellow',dueAt:Date.now()-1000,open:()=>window.opened=true}]:[],
    search:async()=>[],request:async()=>{window.tipCalls++;return {items:["Dica solicitada"]}},personal:()=>window.data,readScore:()=>new Promise(resolve=>{
     calls++;window.answer=()=>{data.score={points:31,maximum:40};resolve();};
    })});
  });
  const host=page.locator('[data-luna]'),click=id=>host.locator('#'+id).evaluate(b=>b.click());
  await click('mascot');
  assert.deepEqual(await host.locator('#actions button:visible').allTextContents(),['Minhas pendências','Pesquisar','Dicas']);
  assert.equal(await page.evaluate(()=>window.tipCalls),0);
  assert.ok(await host.locator('#activity-body').isHidden());
  await click('more');
  await host.getByText('Dica solicitada').waitFor({timeout:3000});
  await click('close');await click('mascot');await click('status');
  const text=()=>host.locator('#bubble').innerText();
  assert.match(await text(),/Minhas Pendências/);
  assert.match(await text(),/Atividade disponível/);
  assert.match(await text(),/Análise de ocorrência/);
  assert.match(await text(),/Em andamento · Prazo vencido/);
  await page.clock.fastForward(36000);
  assert.doesNotMatch(await text(),/Desempenho|pontua|pontos|%|classifica/i);
  assert.equal(await page.evaluate(()=>calls),0);
  await host.locator('#personal button[data-id=event]').evaluate(b=>b.click());
  assert.ok(await page.evaluate(()=>window.opened));
  await page.evaluate(()=>data.score=null);
  await click('mascot');await click('status');await click('close');

  assert.ok(await host.locator('#bubble').isHidden());
 }finally{await browser.close();}
});

// Run the Home callbacks with a synthetic participation policy and local services.
const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const progress=main.slice(main.indexOf('function aneScope()'),main.indexOf('const resetActivityColors='));
const mount=main.slice(main.indexOf('  const requestedRoute = currentRoute();'),main.indexOf("  if (!authLimited && requestedRoute.startsWith('modulo/')"))
 .replace("import('./luna.js')","Promise.resolve(Ane)")
 .replace('}).catch(()=>{});','}).catch(error=>{throw error;});')
 .replaceAll("import('./institutional-group-reader.js')","Promise.resolve({readOwnInstitutionalGroup:async()=>'team'})")
 .replace("import('./governance-activity-progress.js')","Promise.resolve(services)")
 .replace("import('./ane-indicators.js')","Promise.resolve(Ane)")
 .replaceAll("import('./training-activity-route.js')","Promise.resolve({trainingActivityRoute:id=>id})")
 .replaceAll("import('./fi-control-client.js')","Promise.resolve(services)");

for(const engine of [chromium,webkit])test('ANE · aviso na abertura e lista pessoal para participação opcional · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:engine===webkit?375:1200,height:720},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.addScriptTag({content:`{
   const {participationKey,setParticipationPolicy,participationBlocked,unscoredParticipant,voluntaryParticipant,exemptFromObligations,sharedStatus,sharedSurvey}=Ane;
   setParticipationPolicy({[participationKey('volunteer')]:{disabled:false,optional:true,privateScore:true,since:1},[participationKey('blocked')]:{disabled:true}});
   const featureEnabledForRoute=()=>false,appFeatures={},localDateKey=()=>"2026-12-29",readReminderAlerts=async()=>[];
   const app=document.body,authLimited=false,deployment={target:'FA'},fiAdminControlEnabled=true,communicationFeatureEnabled=true;
   const currentRoute=()=>'home',current=()=>true,activeObligationId=()=>null,canPreviewAne=()=>false;
   const operationalFolderPolicy=()=>({revision:1}),subscribeOperationalFolderPolicy=f=>{f();return ()=>{};};
   const folderSwitches={automatic:key=>key!=='vaccination',admin:()=>false};
   const can=()=>true,fgChecklistEnabled=true,canInviteHomeOccurrences=()=>!!aneGraInbox,canUseGovernanceHub=()=>true,todayInputValue=()=>'2026-12-29';
   const operationalRouteActivityAllowed=()=>true;
   let aneGraInbox;
   window.mockHomeScan=()=>{
    const button=document.createElement('button');
    button.dataset.route='occurrences';button.dataset.aneChecked='checking';app.append(button);
    aneGraInbox={account:session.user,scope:aneScope(),items:[]};
    button.aneCheck=new Promise(resolve=>setTimeout(()=>{
     button.dataset.aneChecked='confirmed';
     aneGraInbox.checkedAt=Date.now();
     button.aneActivities=[{id:'gra1',activityId:'gra-1',title:'Análise confirmada na Home',valid:()=>true,open(){}}];
     resolve();
    },400));
   };
   app.innerHTML='<button data-route="checklist">Checklist</button>';
   const surveyActivityPanels={professional:'professional',vaccination:'vaccinationHistory'},obligationFolder=a=>a.id;
   let session;
   const obligationBannerUid='regular',obligationBanner=new Proxy({},{get(){throw Error('FF must not be accessed');}});
   window.reads=[];window.done=false;
   const readGovernanceActivityProgress=async id=>{
    reads.push(id);
    if(id==='epidemiological'){await new Promise(resolve=>setTimeout(resolve,4500));throw Error('FE_UNAVAILABLE');}
    return done?'complete':'incomplete';
   };
   window.enterTraining=complete=>{deployment.externalManagementEnabled=true;window.trainingDone=complete;done=true;enter('regular');};
   window.testSurveyOutage=()=>{surveyActivityPanels.epidemiological='epidemiological';done=false;enter('regular');};
   const fiControlRequest=async(action,input)=>{
    if(action==='advisor.trainings')return {items:window.trainingDone?[]:[{id:'test-training',title:'Protocolo de treinamento',label:'Não iniciado',progress:'red'}]};
    if(action==='advisor.checklist'){
     reads.push(action);
     return new Promise(resolve=>setTimeout(()=>resolve({day:todayInputValue(),pending:false}),2000));
    }
    reads.push([action,input.invitations]);
    return {progress:[{period:'2026-1',first:'red',invited:!done&&input.invitations===true}]};
   };
   const services={readGovernanceActivityProgress,fiControlRequest};
   ${progress}
   window.enter=(uid,access=true)=>{
    globalThis.lunaCleanup?.();
    aneGraInbox=null;
    app.querySelector('[data-route="occurrences"]')?.remove();
    session={user:{uid},status:'signed-in',profile:{active:true,access},obligationBannerExempt:exemptFromObligations(uid)};
    ${mount}
   };
  }`});
  const host=page.locator('[data-luna]'),bubble=host.locator('#bubble');
  for(const [id,access] of [['blocked',true],['volunteer',false]]){
   await page.evaluate(([id,access])=>enter(id,access),[id,access]);
   await page.clock.runFor(1200);
   assert.ok(await bubble.isHidden());
   assert.deepEqual(await page.evaluate(()=>reads),[]);
  }
  await page.evaluate(()=>enter('volunteer'));
  await page.clock.runFor(1500);
  assert.ok(await bubble.isVisible(),JSON.stringify(errors));
  assert.match(await bubble.innerText(),/Atividades pendentes.*2 atividades pendentes.*opcional.*extrato é visível para você e para o administrador/s);
  assert.doesNotMatch(await bubble.innerText(),/sem pontuação|obrigatória/i);
  assert.equal(await host.locator('#personal button').count(),2);
  assert.deepEqual(await page.evaluate(()=>reads.slice().sort()),['advisor.checklist','professional',['satisfaction.quarter.list',true]]);
  assert.match(await bubble.innerText(),/Conferindo suas pendências/);
  await page.clock.runFor(1500);
  assert.doesNotMatch(await bubble.innerText(),/Conferindo suas pendências/);
  await host.locator('#status').evaluate(b=>b.click());
  await page.clock.runFor(800);
  assert.match(await bubble.innerText(),/Minhas Pendências.*extrato é visível para você e para o administrador.*Cadastro profissional.*Em andamento/s);
  await host.locator('[data-id="survey-professional"]').evaluate(b=>b.click());
  assert.equal(await page.evaluate(()=>location.hash),'#/management-hub/professional');
  await page.evaluate(()=>{window.done=true;window.dispatchEvent(new Event('sahmt-activities-changed'));});
  await page.clock.runFor(3000);
  assert.ok(await bubble.isHidden());
  await host.locator('#mascot').evaluate(b=>b.click());
  await host.locator('#status').evaluate(b=>b.click());
  await page.clock.runFor(800);
  assert.match(await bubble.innerText(),/Nenhuma atividade opcional pendente/);
  // Ordinary account, Central enabled but every FF lookup would throw.
  await page.evaluate(()=>{done=false;reads.length=0;enter('regular');});
  await page.clock.runFor(3200);
  assert.match(await bubble.innerText(),/Cadastro profissional/);
  await page.evaluate(()=>mockHomeScan());
  await host.locator('#status').evaluate(b=>b.click());
  await page.clock.runFor(3200);
  assert.match(await bubble.innerText(),/Análise confirmada na Home/);
  await page.evaluate(()=>{document.querySelector('[data-route="occurrences"]').aneActivities=[];});
  assert.match(await bubble.innerText(),/Minhas Pendências.*Cadastro profissional/s);
  assert.doesNotMatch(await bubble.innerText(),/Comunicação|Consulta incompleta/);
  await page.evaluate(()=>{done=true;window.dispatchEvent(new Event('sahmt:professional-registration-saved'));});
  await page.clock.runFor(3200);
  assert.match(await bubble.innerText(),/Nenhuma pendência nas atividades consultadas/);
  assert.doesNotMatch(await bubble.innerText(),/Cadastro profissional|Comunicação/);
  await page.evaluate(()=>enterTraining(false));
  await page.clock.runFor(3000);
  assert.match(await bubble.innerText(),/Protocolo de treinamento/);
  await page.evaluate(()=>enterTraining(false));
  await page.clock.runFor(3000);
  assert.match(await bubble.innerText(),/Protocolo de treinamento/);
  await page.evaluate(()=>enterTraining(true));
  await page.clock.runFor(3000);
  assert.equal(await host.locator('[data-id="training-test-training"]').count(),0);
  await page.evaluate(()=>testSurveyOutage());
  await page.clock.runFor(1500);
  assert.match(await bubble.innerText(),/Cadastro profissional/);
  await host.locator('#status').evaluate(b=>b.click());
  await page.clock.runFor(6000);
  assert.match(await bubble.innerText(),/Consulta incompleta em Pesquisas/);
  assert.match(await bubble.innerText(),/Cadastro profissional/);
  assert.doesNotMatch(await bubble.innerText(),/Comunicação|Nenhuma pendência/);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
