import assert from 'node:assert/strict';
import test from 'node:test';
import {chromium,webkit} from 'playwright';
import {createServer} from 'vite';

test('pré-análise mantém o editor durante reconexão e o descarta quando o acesso é recusado',{timeout:30000},async()=>{
  const uid='occurrence-continuity-fixture';
  const stubs={
    'firebase-app.js':'export const firebaseConfigured=false,app=null,appCheckReady=Promise.resolve(null);',
    'auth.js':`
      const user={uid:${JSON.stringify(uid)},email:'fixture@example.test',emailVerified:true};
      const profile={uid:user.uid,email:user.email,active:true,access:true,role:'administrador_app',permissions:{admin:true}};
      const state={status:'signed-in',user,profile,offline:false};
      export function watchSession(fn){
        window.emitProfile=patch=>fn({...state,...patch});
        fn(state);
        return ()=>{};
      }
      export async function retryAuthenticatedProfile(){window.emitProfile({});return true;}
      export async function signInGoogle(){}
      export async function signOutGlobal(){return true;}
    `,
    'data-lite.js':`
      export async function readAppFeatures(){return {occurrences:false};}
      export async function readSchedule(){return null;}
      export async function listActiveContacts(){return [];}
      export async function listVacationsForDate(){return [];}
    `,
    'google-project-auth-runtime.js':'export async function maintainGoogleProjectSessions(){return {status:"ready"};}',
    'fc-module-firebase.js':`
      const auth={currentUser:{uid:${JSON.stringify(uid)}},authStateReady:async()=>{}};
      export const getIndicatorsAuth=()=>auth,getIndicatorsFirestore=()=>({});
      export async function waitForIndicatorsSession(){return true;}
    `,
    'occurrence-data.js':`
      const entry={id:'synthetic',formId:'F08',origin:'app',sequence:1,title:'Evento de teste',
        analysisStarted:true,preparedDescription:'Pré-análise de teste'};
      const questionnaire={questions:[{prompt:'Pergunta de teste',options:['A','B']}],revision:1,canReviseQuestions:false};
      export function createOccurrenceRepository(){return {
        clear(){},
        listFollowups:async({origin})=>({entries:origin==='app'?[entry]:[],next:null}),
        readOccurrenceFollowup:async()=>({entry}),
        readOccurrenceQuestionnaire:async()=>questionnaire,
        readOccurrenceResponse:async()=>false,
        updateOccurrenceInteraction:async input=>{window.savedPreAnalysis=input.description;return questionnaire;}
      };}
    `
  };
  const server=await createServer({configFile:false,base:'/',cacheDir:'.local-preview/vite-occurrence-continuity',
    define:{__SAHMT_DEPLOYMENT__:JSON.stringify({target:'FA',externalManagementEnabled:false})},
    plugins:[{name:'occurrence-continuity-fixture',enforce:'pre',load(id){
      return stubs[id.match(/\/src\/([^/?]+\.js)$/)?.[1]]??null;
    },configureServer(server){
      server.middlewares.use((req,res,next)=>{
        if (req.url!=='/occurrence-fixture') return next();
        res.setHeader('Content-Type','text/html');
        res.end('<!doctype html><meta charset="utf-8"><div id="app"></div><script type="module" src="/src/main.js"></script>');
      });
    }}],
    server:{host:'127.0.0.1',port:0,hmr:false}});
  let browser;
  try {
    await server.listen();
    const origin='http://127.0.0.1:'+server.httpServer.address().port;
    browser=process.env.SAHMT_TEST_BROWSER==='webkit'?await webkit.launch():
      await chromium.launch({executablePath:process.env.SAHMT_CHROMIUM});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/occurrence-fixture#/occurrences');
    const analysesMenu=page.getByRole('button',{name:'ANÁLISES DE OCORRÊNCIAS',exact:true});
    await analysesMenu.click();
    await page.locator('.occurrences-home-button').click();
    await analysesMenu.waitFor();
    assert.equal(new URL(page.url()).hash,'#/occurrences');
    await analysesMenu.click();
    await page.locator('[data-occurrence-followup="app"]').click();
    await page.locator('[data-occurrence-followup-host] [data-occurrence-group="B"]').click();
    const record=page.locator('[data-followup-record="synthetic"]');
    await record.waitFor();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('sahmt-write-rejected')));
    await record.click();
    const editor=page.getByRole('textbox',{name:'Descrição para análise da equipe'});
    await page.locator('[data-interaction-edit]').click();
    await editor.fill('Pré-análise em edição');
    await page.context().setOffline(true);
    const connection=page.getByRole('dialog',{name:'Conexão necessária'});
    await connection.waitFor();
    await page.evaluate(()=>window.emitProfile({
      status:'auth-limited',offline:true,profileFailureCode:'ONLINE_PROFILE_REQUIRED',profile:{active:false,access:false}
    }));
    assert.equal(await editor.inputValue(),'Pré-análise em edição');
    await editor.evaluate(field=>field.form.requestSubmit());
    assert.equal(await page.evaluate(()=>window.savedPreAnalysis),undefined);
    await page.context().setOffline(false);
    await connection.waitFor({state:'hidden'});
    assert.equal(await editor.inputValue(),'Pré-análise em edição');
    assert.equal(new URL(page.url()).hash,'#/occurrences');
    await page.getByRole('button',{name:'SALVAR ALTERAÇÕES',exact:true}).click();
    await page.waitForFunction(()=>window.savedPreAnalysis==='Pré-análise em edição');

    await page.locator('[data-interaction-edit]').click();
    await editor.fill('Texto que deve ser descartado');
    await page.evaluate(()=>window.emitProfile({
      status:'auth-limited',offline:true,profileFailureCode:'PROFILE_PERMISSION_DENIED',profile:{active:false,access:false}
    }));
    await page.locator('[data-occurrence-followup-host]').waitFor({state:'detached'});
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.equal(new URL(page.url()).hash,'#/occurrences');
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await server.close();
  }
});
