import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';import {chromium} from 'playwright';
test('Pessoas centers the administration heading and retains category group filters',{timeout:60000},async()=>{
 const base='/SAHMT-V2.0.github.io/';const stubs={
  'firebase-app.js':'export const firebaseConfigured=false,app=null,appCheckReady=Promise.resolve(null);',
  'auth.js':`export function watchSession(fn){fn({status:'signed-in',offline:false,user:{uid:'administrator',email:'admin@example.test',emailVerified:true},profile:{uid:'administrator',email:'admin@example.test',active:true,access:true,role:'administrador_app',displayName:'Admin fictício',permissions:{admin:true,usersManage:true}}});return()=>{};}export async function retryAuthenticatedProfile(){}export async function signInGoogle(){}export async function signOutGlobal(){return true;}`,
  'data-lite.js':`export async function readAppFeatures(){return {};}export async function readSchedule(){return null;}export async function listActiveContacts(){return [];}export async function listVacationsForDate(){return [];}`,
  'data.js':`export async function listUserProfiles(){return [{uid:'one',email:'one@example.test',displayName:'Pessoa Um',active:true,access:true,role:'anestesiologista',permissions:{}},{uid:'two',email:'two@example.test',displayName:'Pessoa Dois',active:true,access:true,role:'residente',permissions:{}}];}export async function listContactCatalog(){return [];}export async function listMemberCategoryAssignments(){return [{schemaVersion:1,uid:'one',email:'one@example.test',identityStatus:'LINKED',memberCategories:['EFETIVO','ADMINISTRADOR']},{schemaVersion:1,uid:'two',email:'two@example.test',identityStatus:'LINKED',memberCategories:['RESIDENTE_1']},{schemaVersion:1,uid:null,email:'pending@example.test',identityStatus:'PENDING_ACCOUNT',memberCategories:['SUBSTITUTO']}];}export async function syncQueuedOperations(){return {};}export async function listUnsentChecklistTransfers(){return [];}export async function flushOperationalSheetDelivery(){}export async function listModuleRecords(){return [];}export async function getAppFeatures(){return {};}`,
  'google-project-auth-runtime.js':'export async function maintainGoogleProjectSessions(){return {status:"ready"};}'
 };
 const server=await createServer({configFile:false,base,cacheDir:'.local-preview/vite-member-categories-admin',define:{__SAHMT_DEPLOYMENT__:JSON.stringify({target:'FA'}),'import.meta.env.VITE_GOOGLE_PROJECT_AUTH_ENABLED':JSON.stringify('false'),'import.meta.env.VITE_FI_ADMIN_ENABLED':JSON.stringify('false')},plugins:[{name:'isolated-member-categories-admin',enforce:'pre',load(id){const m=id.replaceAll('\\','/').match(/\/src\/([^/?]+\.js)$/);if(m&&stubs[m[1]])return stubs[m[1]];},configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url?.split('?')[0]!==base+'tests/member-categories.html')return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><div id="app"></div><script type="module" src="'+base+'src/main.js"></script>');});}}],server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.local-preview/**']}}});
 let browser;try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;browser=await chromium.launch({headless:true,...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{channel:'msedge'})});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await page.goto(origin+base+'tests/member-categories.html#/people');
  const heading=page.getByRole('heading',{name:'CENTRAL ADMINISTRATIVA E PESSOAS',exact:true});
  await heading.waitFor({timeout:12000}).catch(async error=>{
    throw new Error(await page.locator('body').innerText()+' '+errors.join(' '),{cause:error});
  });
  assert.equal(await heading.evaluate(el=>getComputedStyle(el).textAlign),'center');
  await page.locator('[data-people-card]').first().waitFor();
  assert.deepEqual(await page.locator('[data-people-group] h3').allTextContents(),['Residentes','Administradores']);
  assert.equal(await page.locator('.people-card-body > .people-account-actions').count(),2);
  assert.equal(await page.locator('.people-card-body > :not(.people-account-actions)').count(),0);
  assert.equal(await page.locator('[data-person-registration],[data-person-participation]').count(),0);
  const admin=page.locator('[data-people-group]').last();
  assert.equal(await admin.locator('h3').evaluate(el=>getComputedStyle(el).textAlign),'center');
  assert.equal(await admin.getByText('Gerenciar usuário',{exact:true}).isVisible(),false);
  await admin.locator('.people-card-name').click();
  await admin.getByText('Gerenciar usuário',{exact:true}).click();
  await admin.getByText('Última conexão com o PWA',{exact:true}).waitFor();
  await page.getByRole('searchbox').fill('residentes');
  assert.equal(await page.locator('[data-people-card]:visible').count(),1);
  assert.match(await page.locator('[data-people-card]:visible').innerText(),/Pessoa Dois/);
  for(const label of ['Configurar opções de Eventos','Cadastrar usuário','Atualização dos aparelhos',
    'ATUALIZAR TODOS OS USUÁRIOS','CONFERIR CONFIRMAÇÕES DA EQUIPE','Disponibilidade dos módulos','Categorias dos membros',
    'Consultar como usuário','Atualização do aparelho']) {
    assert.equal(await page.getByText(label,{exact:true}).count(),0,label);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
