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
test('Gestão Administrativa abre a seleção do indicador e volta ao painel',async t=>{
  const {page}=await open(t);
  assert.equal(await page.locator('#sat-title').textContent(),'Indicadores da Gestão Administrativa');
  await page.getByRole('button',{name:'Voltar',exact:true}).click();
  await page.waitForURL('**/#/management-hub/results');
});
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

test('Fase II reúne gestor e ação técnica, salva prazo e resultado e libera ciência manualmente',async t=>{
 const browser=await engine.launch(browserOptions);
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:375,height:667}});
 const errors=[],calls=[];
 page.on('pageerror',error=>errors.push(error.message));
 let admin=true,manager='manager';
 const data={version:1,today:'2026-12-22',released:false,releaseDate:null,summary:'',actions:[],comments:[],
   question:{id:'q',prompt:'Pergunta',options:['A','B','C','D']},
   blocks:[{type:'title',text:'Clima'},{type:'table',rows:[['Indicador','Percentual desfavorável'],['Comunicação','12%'],['Carga de trabalho','41%']]}]};
 function view(){return {...data,admin,manage:admin||manager==='manager',manager:admin?{uid:manager,name:'Gestor teste'}:undefined,
   actions:admin||manager==='manager'||data.released?data.actions:[],summary:admin||manager==='manager'||data.released?data.summary:''};}
 await page.exposeFunction('request',async(action,input)=>{
   calls.push({action,input});
   if(action==='satisfaction.open')return view();
   if(action==='satisfaction.add'){
     assert.equal(data.actions.length,0);
     data.actions=[{id:'one',name:'Gestor teste',text:input.text}];
   }else if(action==='satisfaction.schedule'){
     assert.equal(input.version,data.version);
     data.releaseDate=input.releaseDate;data.summary=input.summary;
   }else if(action==='satisfaction.finish'){
     assert.equal(input.id,'one');data.actions[0].finishedAt=1;data.actions[0].outcome=input.outcome;
   }else if(action==='satisfaction.release'){
     assert.ok(data.actions[0].finishedAt&&data.summary&&data.releaseDate<=data.today);
     data.released=true;data.releasedDate=data.today;
   }else if(action==='satisfaction.ack'){
     data.actionsPoints=1;
   }else throw Error('Unexpected '+action);
   data.version++;
   return view();
 });
 await page.route('https://phase2.test/**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+readFileSync('src/satisfaction.css','utf8')+'</style><main></main><script type="module">import {attachYearPicker} from "/src/year-picker.js";import {mountIndicator} from "/src/modules/satisfacao-cliente/index.js";mountIndicator(document.querySelector("main"),{attachYearPicker,uid:"manager",signal:new AbortController().signal,isCurrent:()=>true,request:window.request},[["climate","Clima"]]);</script>'});
   if(/^\/src\/[a-z0-9/-]+\.js$/.test(path))return r.fulfill({contentType:'text/javascript',body:readFileSync('.'+path)});
   return r.abort();
 });
 const open=async()=>{await page.goto('https://phase2.test/');await page.getByRole('button',{name:'Clima',exact:true}).click();await page.locator('.sat-paper').waitFor();};
 const phase=page.getByRole('button',{name:/FASE II -/});
 await open();
 assert.equal(await page.getByRole('button',{name:'Gerenciar ações e responsáveis'}).count(),0);
 await phase.click();
 await page.getByText(/Revisar a distribuição da carga de trabalho/).waitFor();
 assert.equal(calls.length,1,'abrir a Fase II não grava nenhuma ação');
 assert.equal(await page.getByLabel('Ação',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Indicar gestor'}).count(),1);
 // A pessoa indicada acessa a mesma ação sem depender de perguntas ou comentários.
 admin=false;
 await open();await phase.click();
 await page.getByText(/Revisar a distribuição da carga de trabalho/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Indicar gestor'}).count(),0);
 const release=page.getByRole('button',{name:'Liberar para ciência da equipe'});
 assert.ok(await release.isDisabled());
 await page.getByLabel('Prazo da ação').fill('2026-12-22');
 await page.getByRole('button',{name:'Salvar prazo e resultado'}).click();
 await page.getByText(/Dados salvos/).waitFor();
 assert.equal(data.actions.length,1);
 assert.ok(await release.isDisabled());
 await page.getByLabel('Resultado e evidência da ação').fill('Ajuste registrado em ata.');
 await page.getByRole('button',{name:'Salvar prazo e resultado'}).click();
 await page.getByText(/Dados salvos/).waitFor();
 assert.equal(data.actions.length,1);assert.equal(data.actions[0].outcome,'Ajuste registrado em ata.');
 assert.ok(await release.isEnabled());assert.equal(data.released,false);
 assert.ok(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 manager='other';
 await open();assert.ok(await phase.isDisabled());assert.equal(await page.getByText('Ajuste registrado em ata.').count(),0);
 manager='manager';
 await open();await phase.click();await release.click();
 await page.getByText('Ações liberadas para a equipe.').waitFor();
 manager='other';await open();await phase.click();
 await page.getByText('Ajuste registrado em ata.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Estou ciente do resultado apresentado'}).click();
 await page.getByText('Ciência registrada.',{exact:true}).waitFor();
 assert.equal(data.actionsPoints,1);assert.equal(data.actions.length,1);assert.deepEqual(errors,[]);
});
