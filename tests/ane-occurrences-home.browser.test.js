import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

// Use the actual Home producer, inbox, mascot and direct Phase I dialog.
// The only synthetic data are the authenticated session and repository results.
const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const source=main.slice(main.indexOf('let aneGraTarget,aneGraInbox;'),main.indexOf('// The dialog lives on document.body'))
 .replace("import('./fc-module-firebase.js')","Promise.resolve(mockFc)")
 .replace("import('./occurrence-data.js')","Promise.resolve({createOccurrenceRepository:()=>mockRepository})")
 .replace("import('./occurrence-analysis-state.js')","Promise.resolve(App)");
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
 export * from './src/occurrence-analysis-state.js';
 export {mountOccurrenceFollowup} from './src/occurrence-followup-ui.js';
 export {mountLuna} from './src/luna.js';`},bundle:true,write:false,format:'iife',globalName:'App',define:{'import.meta.env':'{}'},
 plugins:[{name:'isolated',setup(build){
  build.onResolve({filter:/\/firebase(-lite|-auth)?\.js$|fi-control-client\.js$/},args=>({path:args.path,namespace:'offline'}));
  build.onLoad({filter:/.*/,namespace:'offline'},()=>({contents:'export const auth={},db={},app={},fiControlRequest=()=>{throw Error("No network")};'}));
 }}]});
for(const engine of [chromium,webkit])test('Home · convites de ocorrências, grupos isentos e abertura da Fase I · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:engine===webkit?375:1180,height:720},reducedMotion:'reduce'});
  page.setDefaultTimeout(4200);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-29T12:00Z')});
  await page.clock.pauseAt(new Date('2026-12-29T12:01Z'));
  await page.setContent('<main class="app-shell--home"><button data-route="occurrences">Eventos</button><button data-ane-pending="Outro convite">Outro</button></main><div id="details"></div>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.addScriptTag({content:`{
   const button=document.querySelector('[data-route]'),session={profile:{active:true,access:true},status:'signed-in'};
   const mockFc={waitForIndicatorsSession:async()=>true,getIndicatorsFirestore(){},getIndicatorsAuth(){}};
   const currentRoute=()=>'home',folderSwitches={automatic:()=>true},operationalRouteActivityAllowed=()=>true,aneScope=()=>'scope',graClient=()=>{};
   const participationBlocked=uid=>uid==='blocked',voluntaryParticipant=uid=>uid==='voluntary';
   const isObligationBannerExempt=mail=>mail.startsWith('test-'),canPreviewAne=()=>false;
   window.reads=0;window.scoreReads=0;window.actions=[];
   const mockRepository={listFollowups:async()=>{
    reads++;
    const entry=(id,closedAt,responded)=>({id,formId:'F03',origin:'app',registrationPeriod:'2026-11',analysisStarted:true,
      gra:{id,closedAt,responded,ids:[id],protocols:['GRA1C '+id],period:'2026-11'}});
    return {entries:window.released?[entry('001',0,false),entry('001',0,false),entry('002',0,true),entry('003',1,false)]:[]};
   }};
   ${source}
   const reload=()=>updateHomeOccurrenceState(()=>true);
   window.enter=async group=>{
    window.cleanup?.();
    session.user={uid:group,email:group+'@example.invalid'};
    session.accountMode='team';session.obligationBannerExempt=group.startsWith('test-')||group==='blocked'||voluntaryParticipant(group);
    window.released=false;
    window.cleanup=App.mountLuna({uid:group,mode:'team',route:'home',active:()=>true,available:()=>true,
     reloadHomeOccurrences:reload,personal:()=>group==='blocked'?null:{items:[],optional:voluntaryParticipant(group),score:{points:61,maximum:100}},readScore:()=>scoreReads++});
    await reload();
   };
   button.onclick=()=>{
    const open=App.mountOccurrenceFollowup(document.querySelector('#details'),{repository:mockRepository,uid:session.user.uid,
     graFolders:{open:()=>true},canInteract:()=>true,canShowHospital:()=>false,isCurrent:()=>true,
     graRequest:async(action,input)=>{
      actions.push([action,input.id]);return {protocols:['GRA1C '+input.id],period:'2026-11',analise:'Registro de teste',opcoes:['A','B','C'],compromisso:'Como participar?'};
     }});
    open('app',{...aneGraTarget,returnToAne:()=>{window.returned=true;document.querySelector('dialog[open]').close();}});
   };
  }`});
  const links=page.locator('[data-luna] #personal button');
  for(const group of ['blocked','voluntary','test-resident','test-substitute','team','resident','substitute']){
   await page.evaluate(name=>enter(name),group);
   await page.clock.runFor(1200);
   assert.equal(await links.filter({hasText:'GRA1C'}).count(),0);
   await page.evaluate(()=>{window.released=true;window.dispatchEvent(new Event('sahmt-activities-changed'));});
   await page.clock.runFor(1300);
   if(group==='blocked'){assert.equal(await links.count(),0);continue;}
   if(group.startsWith('test-'))assert.equal(await links.count(),2,JSON.stringify([errors,await page.evaluate(()=>[reads,document.querySelector('[data-route]').dataset])]));
   if(group.startsWith('test-')){
    const status=page.locator('[data-luna] #status');
    assert.ok(await status.isVisible());
    await status.evaluate(b=>b.click());
    assert.match(await page.locator('[data-luna] #bubble').innerText(),/Minhas Pendências/);
   }
   const pending=links.filter({hasText:'GRA1C'});
   assert.equal(await pending.count(),1,group);
   if(group==='voluntary'){
    const text=await page.locator('[data-luna] #bubble').innerText();
    assert.match(text,/Participação opcional e sem pontuação/);
    assert.doesNotMatch(text,/Conclua sua participação|obrigatória|Teste privado/);
   }
   assert.match(await pending.innerText(),/001.*31\/12\/2026/s);
   await pending.evaluate(button=>button.click());
   await page.clock.runFor(250);
   assert.equal(await page.locator('dialog[open] input[type=radio]:enabled').count(),3,JSON.stringify(errors));
   assert.equal(await page.locator('input:checked').count(),0);
   assert.equal(await page.locator('dialog[open] button').filter({hasText:'FASE II'}).count(),0);
   if(group==='substitute'){
    await page.evaluate(()=>{window.returned=false;const d=document.querySelector('dialog[open]');d.querySelector('input').click();d.querySelector('textarea').value='Compromisso fictício';});
    await page.locator('dialog[open] button').filter({hasText:'Enviar escolha'}).evaluate(b=>b.click());
    await page.clock.runFor(100);
   }else await page.locator('dialog[open] button').filter({hasText:/^voltar$/i}).evaluate(b=>{window.returned=false;b.click();});
   assert.equal(await page.evaluate(()=>window.returned),true);
   await page.clock.runFor(200);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>actions),[...Array(6).fill(['open','001']),['vote','001']]);
  assert.equal(await page.evaluate(()=>scoreReads),0);
 }finally{await browser.close();}
});
