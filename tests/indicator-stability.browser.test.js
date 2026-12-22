import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

const engine=process.env.SAHMT_BROWSER_ENGINE==='webkit'?webkit:chromium;
const browserOptions={headless:true,...(engine===chromium&&process.env.SAHMT_CHROMIUM_PATH?{executablePath:process.env.SAHMT_CHROMIUM_PATH}:{})};
const html=`<!doctype html><meta charset="utf-8"><main></main><script type="module">
import {createModuleHost} from '/src/module-runtime.js';
import {mountIndicator} from '/src/modules/satisfacao-cliente/index.js';
const route='modulo/indicadores-pessoas',folder='indicadores/gestao-pessoas';
const session={status:'signed-in',user:{uid:'test',email:'test@example.test',emailVerified:true,providerData:[{providerId:'google.com'}]},profile:{uid:'test',email:'test@example.test',active:true,access:true}};
const result={blocks:[{type:'title',text:'Indicador publicado'},{type:'h2',text:'Resultado geral'},{type:'p',text:'Resultado de teste'}],comments:[],actions:[],question:{id:'q',prompt:'Escolha a prioridade',options:['A','B','C','D']}};
const states=new Map();
window.calls=0;
let stop;
window.host=createModuleHost([{id:'indicadores-pessoas',enabled:true,folder,access:'members',actions:['satisfaction.open'],
  load:async()=>({mount:(panel,context)=>mountIndicator(panel,context,[['climate','Clima']])}),
  adapter:async()=>({request:async()=>{
    window.calls++;
    if(window.fail){window.fail=false;throw Object.assign(Error(),{code:'INDICATOR_TIMEOUT'});}
    if(window.delay){await new Promise(resolve=>{window.finish=resolve;});}
    return result;
  }})
}],{target:'FA',folderState:id=>states.get(id)||'active'});
window.refresh=(phase=null)=>{
  if(stop?.canPreserveIndicatorView?.())return true;
  stop?.();
  const hash=location.hash;
  stop=window.host.open(route,document.querySelector('main'),()=>session,()=>location.hash===hash,null,phase);
  return false;
};
window.policy=(id,state)=>states.set(id,state);
window.refresh();
</script>`;
async function open(t){
  const browser=await engine.launch(browserOptions);
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:667}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://indicator.test/**',r=>{
    const path=new URL(r.request().url()).pathname;
    if(path==='/')return r.fulfill({contentType:'text/html',body:html});
    if(/^\/src\/[a-z0-9/-]+\.js$/.test(path)){
      return r.fulfill({contentType:'text/javascript',body:readFileSync('.'+path)});
    }
    return r.abort();
  });
  await page.goto('https://indicator.test/#/modulo/indicadores-pessoas');
  await page.getByRole('button',{name:'Clima',exact:true}).waitFor();
  return {page,errors};
}
test('Uma atualização alheia não apaga o relatório, a fase nem a alternativa escolhida',async t=>{
  const {page,errors}=await open(t);
  await page.getByLabel('Ano',{exact:true}).fill('2026');
  await page.evaluate(()=>{window.delay=true;});
  await page.getByRole('button',{name:'Clima',exact:true}).click();
  await page.waitForFunction(()=>typeof window.finish==='function');
  assert.equal(await page.evaluate(()=>{window.policy('consultas/escalas','inactive');return window.refresh();}),true);
  await page.evaluate(()=>{window.delay=false;window.finish();});
  await page.locator('.sat-paper').waitFor();
  await page.getByRole('button',{name:/FASE I - CIÊNCIA/}).click();
  await page.getByRole('radio').nth(1).check();
  assert.equal(await page.evaluate(()=>window.refresh()),true);
  assert.ok(await page.getByRole('radio').nth(1).isChecked());
  assert.equal(await page.locator('.sat-dialog').getAttribute('data-view'),'participation');
  assert.equal(await page.evaluate(()=>window.calls),1);
  // A mudança real de subpasta ou link continua encerrando o contexto anterior.
  assert.equal(await page.evaluate(()=>{window.policy('indicadores/gestao-pessoas/climate','inactive');return window.refresh();}),false);
  await page.locator('.sat-pick').waitFor();
  assert.deepEqual(errors,[]);
});
test('O link direto exibe nova tentativa depois de falha transitória',async t=>{
  const {page,errors}=await open(t);
  await page.evaluate(()=>{
    window.fail=true;
    location.hash='#/modulo/indicadores-pessoas?required=activity-test';
    window.refresh({route:'modulo/indicadores-pessoas',report:{key:'climate',cycle:'2026',label:'Clima · 2026'}});
  });
  await page.getByText(/A conexão foi interrompida/).waitFor();
  await page.getByRole('button',{name:'Tentar novamente'}).click();
  await page.locator('.sat-paper').waitFor();
  assert.equal(await page.evaluate(()=>window.calls),2);
  assert.deepEqual(errors,[]);
});
