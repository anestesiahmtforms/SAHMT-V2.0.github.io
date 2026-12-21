import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {createServer} from 'vite';

// Exercise the real app shell, native dialogs and ranking on a phone-sized viewport.
test('Funcional mantém a navegação em atualizações e fecha ao perder o acesso',{timeout:120000},async()=>{
 const uid='fixture';
 const stubs={
  'communication-link.js':'export const communicationFeatureEnabled=true,communicationAdminSession=()=>false;',
  'communication-obligation-banner.js':`
    export function mountCommunicationObligationBanner(){
     window.mandatoryBanners=(window.mandatoryBanners||0)+1;
     return {cleanup(){},setActivityActive(){}};
    }
  `,
  'firebase-app.js':'export const firebaseConfigured=false,app=null,appCheckReady=Promise.resolve(null);',
  'firebase-auth.js':'export const auth={currentUser:{uid:"fixture"}};',
  'auth.js':`
    const user={uid:'fixture',email:'fixture@example.test',emailVerified:true};
    const profile={uid:user.uid,email:user.email,displayName:'Teste',active:true,access:true,role:'integrante',permissions:{}};
    export function watchSession(fn){
     window.canInspect=new URLSearchParams(location.search).has('inspect');
     if(window.canInspect){profile.role='administrador_app';profile.permissions.admin=true;}
     window.fixtureGroup=new URLSearchParams(location.search).get('group');
     if(window.fixtureGroup)profile.email=user.email=window.fixtureGroup==='resident'?'wx2901@gmail.com':'sahmtbh@gmail.com';
     window.notifyProfile=patch=>fn({status:'signed-in',user,profile,offline:false,...patch});
     window.notifyProfile({});return ()=>{};
    }
    export async function retryAuthenticatedProfile(){return true;}
    export async function signInGoogle(){}
    export async function signOutGlobal(){return true;}
  `,
  'data-lite.js':`
    export async function readAppFeatures(){return {};}
    export async function readSchedule(){return null;}
    export async function listActiveContacts(){return [];}
    export async function listVacationsForDate(){return [];}
  `,
  'functional-access.js':`
    export async function getFunctionalAccess(){return window.fixtureGroup?{allowed:true,group:window.fixtureGroup,rankingOnly:true}:{allowed:true,group:'EQUIPE',admin:window.canInspect};}
    export async function readOwnInstitutionalGroup(){return window.fixtureGroup||'team';}
    export async function listFunctionalTeam(){return [];}
  `,
  'google-project-auth-runtime.js':`
    export const googleProjectAuth={snapshot:()=>({targets:{FK:{status:'ready'}}})};
    export async function maintainGoogleProjectSessions(){return {status:'ready'};}
    export async function waitForGoogleProjectSession(){return true;}
  `,
  'functional-firebase.js':`
    const auth={currentUser:{uid:'fixture'}};
    export const getFunctionalAuth=()=>auth,getFunctionalFirestore=()=>({});
  `,
  'operational-folder-runtime.js':`
    export const operationalFolderPolicy=()=>null,operationalFolderPolicyEnabled=true,
      operationalFolderRouteAllowed=()=>true,operationalRouteActivityAllowed=()=>true,
      operationalContentAllowed=id=>id!==window.disabledFolder,
      operationalFolderState=id=>operationalContentAllowed(id)?'active':'inactive';
    export function setOperationalFolderSession(){}
    export function watchOperationalFolderPolicy(uid,notify){window.notifyFolders=notify;}
    export function subscribeOperationalFolderPolicy(){return ()=>{};}
    export function assertOperationalContentAllowed(){}
  `,
  'functional-results.js':`
    export const functionalResponseTopics=['climate'],functionalSurveyTopics=['climate'],resultYears=()=>[];
    export async function loadFunctionalResponseStatus({key,onReceipt,subjectUid}){
     if(key==='climate'&&!document.querySelector('[data-fk-survey-receipts] [data-survey-receipt]'))return new Promise(done=>{window.finishStatus=()=>done('complete');});
     window.receiptReads??=[];
     window.receiptReads.push([key,subjectUid]);
     if(key==='stress')throw Error('temporarily unavailable');
     const status=key==='vaccination'?'incomplete':key==='epidemiological'?'unanswered':'complete';
     onReceipt?.({status,cycle:'2026',completedAt:'18/12/2026, 09:10:11'});
     return status;
    }
    export async function loadFunctionalResult(){}
    export function renderFunctionalResult(){return '';}
  `,
  'fi-control-client.js':'export async function fiControlRequest(){return {items:[]};}',
  'functional-client.js':`
    export async function readFunctionalActivityRanking({group,subjectUid}){
     window.rankingReads=(window.rankingReads||0)+1;
     window.requestedGroup=group;
     if(subjectUid)return {sections:[{source:'FC',entries:[{label:'Débito mensal por registros de ocorrências',points:-5,occurrenceCount:0,occurrenceMonth:'2026-12'}]}]};
     return {rows:['fixture','other'].map(uid=>({uid,institutionalGroup:group,total:7,obligationCredits:[]})),rules:[],totals:[],canInspectAllActivityScores:window.canInspect};
    }
    export function refreshFunctionalOverview(){}
    export function refreshFunctionalRanking(){return Promise.resolve();}
    export function readFunctionalTeamOverview(){}
    export async function requestFunctionalDosimetry({input}){
     window.doseReads=(window.doseReads||0)+1;
     window.doseSubject=input.subjectUid;
     return {uid:input.subjectUid,year:input.year,record:null};
    }
    export function requestFunctionalEvaluation(){}
  `,
  'communication-client.js':`
    export function createCommunicationClient(){return {dispose(){},request:async action=>{if(action==='ACTIVITY_RANKING')window.ffReads=(window.ffReads||0)+1;return {people:['fixture','other'].map(uid=>({uid,name:uid==='fixture'?'Teste':'Outra pessoa',institutionalGroup:window.fixtureGroup||'team',items:[]}))};}};}
  `
 };
 const server=await createServer({configFile:false,base:'/',cacheDir:'.local-preview/vite-fk-continuity',
  define:{__SAHMT_DEPLOYMENT__:JSON.stringify({target:'FA',externalManagementEnabled:false}),'import.meta.env.VITE_FK_FUNCTIONAL_ENABLED':'"true"','import.meta.env.VITE_CLIMATE_SURVEY_ENABLED':'"true"'},
  plugins:[{name:'functional-continuity-fixture',enforce:'pre',load(id){
   const file=id.match(/\/src\/([^/?]+\.js)$/)?.[1];
   if(file==='functional-ui.js')return readFileSync(id,'utf8')
    .replace(/import .* from 'firebase\/auth';/,"const onAuthStateChanged=()=>()=>{};")
    .replace(/import .* from 'firebase\/firestore';/,`const doc=(_,c)=>c,onSnapshot=()=>()=>{},getDocFromServer=async c=>({exists:()=>c==='functionalProfiles',data:()=>({uid:'fixture',sources:{}})});`);
   return stubs[file]??null;
  },configureServer(server){
   server.middlewares.use((req,res,next)=>{
    if(req.url!=='/fk-fixture')return next();
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><meta charset="utf-8"><div id="app"></div><script type="module" src="/src/main.js"></script>');
   });
  }}],server:{host:'127.0.0.1',port:0,hmr:false}});
 let browser;
 try{
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=process.env.SAHMT_TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.SAHMT_CHROMIUM});
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+'/fk-fixture#/functional',{timeout:40000});
  const tap=selector=>page.locator(selector).tap();
  await tap('[data-fk-open-topics]');
  const topics=page.locator('[data-fk-topics]');
  const cardKeys=()=>topics.locator('[data-fk-source]').evaluateAll(items=>items.map(item=>item.dataset.fkSource));
  const effectiveKeys=await cardKeys();
  assert.equal(await page.evaluate(()=>window.mandatoryBanners),1);
  // Effective members retain read-only results and get an explicit own-form action.
  const ownTargets={professionalRegistration:'professional',vaccination:'vaccinationHistory'};
  for(const [key,panel] of Object.entries(ownTargets)){
   await tap('[data-fk-source="'+key+'"]');
   await page.locator('#fk-detail').waitFor();
   const edit=page.locator('[data-fk-edit-own="'+key+'"]');
   await edit.waitFor();
   if(key==='professionalRegistration'){
    await page.evaluate(()=>{window.disabledFolder='consultas/cadastro-profissional';window.notifyFolders();});
    await edit.waitFor({state:'hidden'});
    await page.evaluate(()=>{window.disabledFolder='';window.notifyFolders();});
    await edit.waitFor();
   }
   await edit.tap();
   await page.locator('.management-hub-dialog[data-panel="'+panel+'"]').waitFor();
   await tap('[data-hub-back]');
   await topics.waitFor();
   assert.equal(await page.locator('.management-hub-dialog').count(),0);
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.fkSource),key);
  }
  // Anonymized institutional surveys remain reports, without a new edit entry.
  for(const key of ['climate','stress','epidemiological']){
   await tap('[data-fk-source="'+key+'"]');
   await page.locator('#fk-detail').waitFor();
   assert.equal(await page.locator('[data-fk-edit-own]').count(),0);
   await tap('.functional-detail-back');
  }
  await tap('[data-fk-activities]');
  await page.getByRole('button',{name:'Efetivos',exact:true}).tap();
  await tap('[data-fk-activity-person="'+uid+'"]');
  const surveys=page.locator('.fk-topic-button').filter({hasText:'Pesquisas - SAHMT'});
  const total=await surveys.innerText();
  assert.equal(await page.locator('[data-fk-activity-person="other"]').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.receiptReads??[]),[]);
  await surveys.tap();
  await page.locator('[data-survey-receipt="vaccination"][data-state="incomplete"]').waitFor();
  assert.equal(await page.locator('[data-survey-receipt]').count(),5);
  assert.equal(await page.locator('[data-survey-receipt][data-state="complete"]').count(),2);
  assert.equal(await page.locator('[data-survey-receipt="stress"][data-state="unknown"]').count(),1);
  assert.equal(await page.locator('[data-survey-receipt="epidemiological"][data-state="unanswered"]').count(),1);
  await tap('[data-survey-receipt="climate"] summary');
  assert.match(await page.locator('[data-survey-receipt="climate"]').innerText(),/Ciclo 2026.*18\/12\/2026, 09:10:11/);
  assert.equal(await surveys.innerText(),total);
  assert.ok(await page.evaluate(()=>window.receiptReads.every(([,id])=>id==='fixture')));
  await surveys.tap();
  const card=page.locator('.fk-topic-button').filter({hasText:'Registros de Ocorrências'});
  await card.tap();
  const detail=page.locator('#fk-detail');
  const before=await detail.elementHandle();
  await page.evaluate(()=>{window.notifyFolders();});
  assert.equal(await before.evaluate(el=>el.isConnected&&el.open),true,'an unrelated folder update closed the detail dialog');
  await page.evaluate(()=>window.notifyProfile({validatingProfile:false}));
  await page.evaluate(()=>{window.disabledFolder='funcional/biosseguranca/dosimetria';window.notifyFolders();});
  assert.equal(await page.locator('[data-fk-source="dosimetry"]').count(),0);
  assert.equal(await card.getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(()=>window.rankingReads),2);
  await tap('.functional-detail-back');
  await page.locator('[data-fk-activity-person]').waitFor();
  await tap('.functional-detail-back');
  await page.locator('[data-ranking-chooser]').waitFor();
  await tap('.functional-detail-back');
  await page.locator('[data-fk-topics]').waitFor();
  await tap('[data-fk-final-actions]');
  await page.evaluate(()=>window.finishStatus());
  await page.waitForFunction(()=>document.querySelector('[data-fk-source="climate"]')?.dataset.responseStatus==='complete');
  assert.equal(await detail.isVisible(),true,'a delayed badge response closed the active panel');
  await tap('.functional-detail-back');
  await tap('[data-fk-activities]');
  await page.evaluate(()=>window.notifyProfile({status:'blocked',profile:{active:false,access:false}}));
  await page.locator('#functional-dialog').waitFor({state:'detached'});
  const hub=page.locator('.management-hub-dialog[data-panel="home"]');
  const homeLabels=()=>hub.locator('.management-hub-label').allTextContents();
  async function openHome(query){
   await page.goto(origin+'/fk-fixture?'+query+'#/home',{timeout:40000});
   await page.locator('.module-card[data-route="management-hub"]').waitFor();
   const routes=await page.locator('.module-card').evaluateAll(cards=>cards.map(card=>card.dataset.route));
   await tap('.module-card[data-route="management-hub"]');
   return routes;
  }
  const effectiveHome=await openHome('effective=1');
  await hub.waitFor();
  const effectiveMenu=await homeLabels();
  for(const [group,label] of [['resident','Residentes'],['substitute','Substitutos']]){
   assert.deepEqual(await openHome('group='+group),effectiveHome);
   await hub.waitFor();
   assert.equal(await page.getByText(/Perfil de teste|Somente consulta/).count(),0);
   assert.deepEqual(await homeLabels(),effectiveMenu);
   assert.equal(await hub.getByText(/DOSIMETRIA|CADASTRO|VACINAL|CLIMA|FADIGA|DESEMPENHO EM ATIVIDADES/i).count(),0);
   await hub.getByText('FUNCIONAL',{exact:true}).tap();
   await tap('[data-fk-open-topics]');
   assert.deepEqual(await cardKeys(),effectiveKeys.filter(key=>!['performance','notifications'].includes(key)));
   assert.equal(await page.locator('[data-fk-team],[data-fk-dose-admin]').count(),0);
   assert.deepEqual(await page.evaluate(()=>[window.rankingReads||0,window.doseReads||0,window.ffReads||0]),[0,0,0]);
   const activity=async()=>{
    await tap('[data-fk-activities]');
    await page.getByRole('button',{name:label,exact:true}).tap();
   };
   await activity();
   await page.locator('[data-fk-activity-person]').waitFor();
   assert.equal(await page.locator('#fk-detail-title').textContent(),'Classificação · '+label);
   assert.equal(await page.locator('.functional-ranking-groups button').count(),1);
   assert.equal(await page.evaluate(()=>window.requestedGroup),group);
   assert.equal(await page.evaluate(()=>window.ffReads),1);
   await tap('[data-fk-activity-person]');
   await page.evaluate(()=>window.notifyFolders());
   await card.waitFor();
   await tap('.functional-detail-back');
   await tap('[data-fk-activity-person]');
   await card.waitFor();
   assert.equal(await page.evaluate(()=>window.rankingReads),2);
   await tap('.functional-detail-back');
   await tap('.functional-detail-back');
   await tap('.functional-detail-back');
   await topics.waitFor();
   await tap('[data-fk-source="dosimetry"]');
   await page.locator('[data-fk-dose-year]').waitFor();
   assert.equal(await page.evaluate(()=>window.doseSubject),uid);
   assert.equal(await page.evaluate(()=>window.doseReads),1);
   assert.equal(await page.evaluate(()=>window.mandatoryBanners||0),0);
   await tap('.functional-detail-back');
   const targets={professionalRegistration:'professional',vaccination:'vaccinationHistory',climate:'climateForm',stress:'stressForm',epidemiological:'epidemiological'};
   for(const [key,panel] of Object.entries(targets)){
    await tap('[data-fk-source="'+key+'"]');
    await page.locator('.management-hub-dialog[data-panel="'+panel+'"]').waitFor();
    await page.evaluate(()=>window.notifyFolders());
    await tap('[data-hub-back]');
    await topics.waitFor();
    assert.equal(await page.locator('.management-hub-dialog').count(),0);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.fkSource),key);
   }
   assert.equal(await page.evaluate(()=>window.rankingReads),2);
   assert.equal(await page.evaluate(()=>window.ffReads),1);
   await tap('#functional-dialog [data-route="management-hub"]');
   await hub.waitFor();
   await hub.getByText('FUNCIONAL',{exact:true}).tap();
   await tap('[data-fk-open-topics]');
   await activity();
   await page.locator('[data-fk-activity-person]').waitFor();
   await page.evaluate(()=>{window.disabledFolder='funcional/desempenho';window.notifyFolders();});
   await page.locator('[data-fk-activity-person]').waitFor({state:'detached'});
   assert.equal(await page.locator('[data-fk-activity-person]').count(),0);
   assert.equal(await page.evaluate(()=>window.rankingReads),2);
  }
  await page.goto(origin+'/fk-fixture?inspect=1#/functional',{timeout:40000});
  await tap('[data-fk-open-topics]');
  await tap('[data-fk-activities]');
  await page.getByRole('button',{name:'Efetivos',exact:true}).tap();
  for(const person of ['other','fixture']){
   await tap('[data-fk-activity-person="'+person+'"]');
   await surveys.tap();
   await page.locator('[data-survey-receipt="climate"][data-state="complete"]').waitFor();
   assert.equal(await page.locator('[data-survey-receipt]').count(),5);
   assert.deepEqual(await page.evaluate(()=>window.receiptReads.slice(-5).map(([,id])=>id)),Array(5).fill(person));
   await tap('.functional-detail-back');
  }
  assert.deepEqual(errors,[]);
 }catch(error){
  const page=browser?.contexts()[0]?.pages()[0];
  if(page)console.error('Fixture:',page.url(),(await page.locator('body').innerText({timeout:1500}).catch(()=>'' )).slice(0,210),await page.pageErrors?.().then(es=>es.map(e=>e.message).slice(0,3)));
  throw error;
 }finally{await browser?.close();await server.close();}
});
