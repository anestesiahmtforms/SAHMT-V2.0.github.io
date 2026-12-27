import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('ROP and clinical quality banners stay centered inside the app shell',async()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const {outputFiles}=await build({
  stdin:{contents:"import {mountManagementHub} from './src/management-hub.js'; window.mount=mountManagementHub;import {openQuarterly} from './src/quarterly-ui.js';window.quarters=openQuarterly;",
    resolveDir:root},
  bundle:true,write:false,format:'esm',define:{'import.meta.env':'{}'},loader:{'.css':'empty'},
  plugins:[{name:'mock-rop-repository',setup(builder){
   builder.onResolve({filter:/rop-indicator-repository\.js$/},()=>({path:'rop-records',namespace:'test'}));
   builder.onLoad({filter:/.*/,namespace:'test'},()=>({contents:
    'export async function openRopIndicatorRepository(){return {load:async()=>null};}'}));
  }}]
 });
 const css=(await Promise.all(['styles','governance-palette','governance-theme','management-hub','client-satisfaction-2026','fe-performance','qmentum-ui','satisfaction','strategic-indicator-ui','indicator-planning'].map(file=>
  readFile(new URL('../src/'+file+'.css',import.meta.url),'utf8')))).join('\n').replace("@import './qmentum-ui.css';",'');
 const browser=await chromium.launch({headless:true,
  ...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})});
 try {
  for(const viewport of [{width:1767,height:823},{width:360,height:640},{width:844,height:390}]){
   const page=await browser.newPage({viewport});
   await page.setContent('<main class="app-shell"><div id="hub"></div></main>');
   await page.addStyleTag({content:css});
   await page.addScriptTag({type:'module',content:outputFiles[0].text});
   await page.waitForFunction(()=>typeof window.mount==='function');
   await page.evaluate(()=>window.mount(document.querySelector('#hub'),{
    access:{results:true,records:true,qmentum:true,clientSatisfaction:true,satisfactionResults:true,peopleIndicators:true},initialPanel:'records',isSurveySessionCurrent:()=>true,
    showQuarters:async(host,current,family,id)=>window.quarters(host,{current,family,id,request:async(op,input)=>{
     if(op.endsWith('quarter.inspect'))return {draft:null,assignment:{editable:true,version:0,people:[{uid:'person',name:'Pessoa de teste'}]}};
     if(op.endsWith('quarter.assign')){window.assigned=input;return {manager:{uid:input.uid,name:'Pessoa de teste'},version:2};}
     if(op.endsWith('quarter.draft')){window.saved=input;return {draft:null};}
     return {available:[]};
    },admin:true,restrictFamily:true,year:2026,folderControls:{toggle:path=>'<button role="switch" data-folder-switch="'+path+'">Ativar</button>'}}),
    openClientSatisfaction:async()=>({load:async()=>({feedback:{},report:{
     result:{period:'01/06/2026 a 31/07/2026',total:718,nps:90,promoters:515,neutral:36,detractors:10,
      monthlyScores:{june:87.96,july:90.51},answers:Array.from({length:6},()=>({yes:9,no:1}))},
     analysis:'Análise de teste',proposal:'Proposta de teste',action:'Ação de teste',proposalVersion:1,actionVersion:1}
    })})
   }));
   async function check(panel){
    const dialog=page.locator('dialog');
    await dialog.locator('h2').waitFor({state:'visible'});
    assert.equal(await dialog.getAttribute('data-panel'),panel);
    const {x,y,width,height}=await dialog.boundingBox();
    assert.ok(Math.abs(x+width/2-viewport.width/2)<2,panel+' must be centered horizontally');
    assert.ok(Math.abs(y+height/2-viewport.height/2)<2,panel+' must be centered vertically');
    const back=await page.locator('[data-hub-back]').boundingBox();
    assert.ok(back.y>=0&&back.y+back.height<=viewport.height,panel+' must keep Voltar on screen');
    const body=dialog.locator('.management-hub-body');
    assert.ok(await body.evaluate(node=>node.scrollWidth<=node.clientWidth+1),panel+' must fit without horizontal scrolling');
   }
   await page.getByRole('button',{name:/Práticas Organizacionais \(ROPs\)/}).click();
   const rops=page.locator('[data-mandatory-directory=rops]');
   await rops.waitFor({timeout:5000});
   assert.equal(await rops.locator('[data-action=area]').count(),6);
   assert.equal(await rops.getByRole('switch').count(),6);
   await rops.getByRole('button',{name:'Comunicação',exact:true}).click();
   assert.equal(await rops.locator('[data-mandatory]').count(),7);
   assert.equal(await rops.getByRole('switch').count(),7);
   await rops.getByRole('button',{name:/pacientes internados/}).click();
   assert.equal(await rops.locator('[data-mandatory-quarter]').count(),4);
   const ropYear=await rops.locator('input[type=number]').inputValue();
   await rops.getByRole('button',{name:'ENTRADA DE DADOS'}).click();
   assert.equal(await rops.locator('[data-quality-upload]').count(),4);
   await rops.locator('[data-quality-upload="2"]').click();
   const ropForm=page.locator('dialog.ip');
   await ropForm.getByLabel('Gestor responsável').waitFor({timeout:4000});
   await ropForm.locator('[data-quality-file]').setInputFiles({name:'dados.csv',mimeType:'text/csv',buffer:Buffer.from('itens;total')});
   await ropForm.getByRole('button',{name:'Enviar arquivo e gerar a Fase I'}).click();
   await page.waitForFunction(p=>window.saved?.period===p,'tri-'+ropYear+'-2-conciliacao-internados',{timeout:4000});
   await ropForm.locator('[data-return]').click();
   for(let step=0;step<4;step++)await rops.locator('[data-return]').click();
   await check('results');
   assert.equal(await page.getByRole('button',{name:/OUTROS INDICADORES/i}).count(),0);
   await page.getByRole('button',{name:/Qualidade Assistencial/}).click();
   await check('qualityIndicators');
   for(const [name,panel] of [
    ['Pesquisa da Cultura da Qualidade e Segurança','pesquisa-cultura-qualidade-seguranca'],
    ['Pesquisa da Política de Comunicação','pesquisa-politica-comunicacao'],
    ['Mapa De Risco do SAHMT','mapa-de-risco'],
    ['Relatórios Trimestrais de Segurança','relatorios-trimestrais-de-seguranca'],
    ['Plano de Segurança do Paciente','plano-de-seguranca-do-paciente']
   ]){
    await page.getByRole('button',{name,exact:true}).click();
    const picker=page.locator('[data-mandatory-directory="quality"]');
    assert.equal(await picker.locator('h2').innerText(),name);
    assert.equal(await picker.locator('input[type=number]').count(),1);
    assert.equal(await picker.locator('[data-mandatory-quarter]').count(),panel==='relatorios-trimestrais-de-seguranca'?4:1);
    const entry=picker.getByRole('button',{name:'ENTRADA DE DADOS',exact:true});
    assert.ok(await entry.isVisible());
    assert.equal(await picker.locator('[data-mandatory-quarter]:enabled').count(),0);
    assert.equal(await picker.locator('[data-quality-upload]').count(),0);
    await entry.click();
    assert.equal(await picker.locator('h2').innerText(),'Entrada de dados');
    assert.equal(await picker.locator('[data-mandatory-quarter]').count(),0);
    assert.equal(await picker.locator('[data-quality-upload]').count(),panel==='relatorios-trimestrais-de-seguranca'?4:1);
    for(const option of await picker.locator('[data-quality-upload]').all()){
     const q=await option.getAttribute('data-quality-upload');
     const period=panel==='relatorios-trimestrais-de-seguranca'?'tri-2026-'+q+'-'+panel:'ano-2026-'+panel;
     await option.click();
     const report=page.locator('dialog.ip');
     const send=report.getByRole('button',{name:'Enviar arquivo e gerar a Fase I',exact:true});
     await send.waitFor({timeout:4000});
     assert.ok(await send.isEnabled());
     assert.equal(await report.locator('input[type=number]').count(),0);
     if(panel==='mapa-de-risco'){
      await report.getByLabel('Gestor responsável').selectOption('person');
      await report.getByRole('button',{name:'Salvar gestor'}).click();
      assert.deepEqual(await page.evaluate(()=>window.assigned),{uid:'person',version:0,period});
     }
     await report.locator('[data-quality-file]').setInputFiles({name:'dados.csv',mimeType:'text/csv',buffer:Buffer.from('risco;total')});
     await send.click({timeout:4000});
     await page.waitForFunction(p=>window.saved?.period===p&&window.saved.file.ext==='csv',period,{timeout:4000});
     await report.locator('[data-return]').click();
    }
    await picker.locator('[data-return]').click();
    assert.equal(await picker.locator('h2').innerText(),name);
    await picker.locator('[data-return]').click();
    await check('qualityIndicators');
   }
   assert.equal(await page.getByRole('button',{name:'PESQUISA DE SATISFAÇÃO DOS CLIENTES - SAHMT',exact:true}).count(),0);
   await page.getByRole('button',{name:'VOLTAR',exact:true}).click();
   await check('results');
   assert.equal(await page.locator('.indicator-analysis-link,.folder-extras').count(),0);
   assert.equal(await page.locator('[data-hub-item]').count(),5);
   await page.getByRole('button',{name:/Qualidade Assistencial/}).click();
   await check('qualityIndicators');
   assert.equal(await page.getByRole('button',{name:'PESQUISA DE SATISFAÇÃO DO CLIENTE - SAHMT',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'Pesquisa da Cultura da Qualidade e Segurança',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'Pesquisa da Política de Comunicação',exact:true}).count(),1);
   await page.evaluate(()=>{
    window.chosen=[];
    window.mount(document.querySelector('#hub'),{
     initialPanel:'strategic-faturamento',access:{results:true,records:true},isSurveySessionCurrent:()=>true,
     now:new Date('2026-12-22T13:00:00Z'),
     openStrategicRepository:async()=>({open:async()=>({canWrite:true}),year:async year=>
      [0,50,100,null,null,null,null,null,null,10,20,30].map((v,i)=>({year,month:i+1,indicatorId:'strategic-faturamento',result:{status:'INFORMED',ratio:v===null?null:v/100}}))}),
     showQuarters:async (host,live,group,id,options)=>{window.chosen.push({group,id,...options});}
    });
   });
   await page.locator('[data-open-quarter="1"]').waitFor();
   assert.equal(await page.locator('[data-open-quarter]:enabled').count(),3);
   assert.match(await page.locator('[data-open-quarter="1"]').textContent(),/Média mensal 50%/);
   assert.equal(await page.locator('[data-open-quarter="4"]').isDisabled(),true);
   await page.locator('[data-open-quarter="1"]').click();
   assert.deepEqual(await page.evaluate(()=>window.chosen[0]),{group:'strategy',id:'strategic-faturamento',
    year:2026,quarter:1,direct:true,source:{values:[0,50,100,50,null],provisional:false,history:[0,50,100]}});
   await page.evaluate(()=>window.mount(document.querySelector('#hub'),{
    initialPanel:'results',access:{results:true,quarterParticipant:true},isSurveySessionCurrent:()=>true,
    openStrategicRepository:()=>{throw Error('unexpected monthly read');},
    showQuarters:async (host,live,group)=>{window.chosen.push(group);}
   }));
   assert.equal(await page.locator('.indicator-analysis-link,.folder-extras').count(),0);
   assert.equal(await page.getByRole('button',{name:/Gestão Administrativa/}).count(),0);
   await page.getByRole('button',{name:/Práticas Organizacionais \(ROPs\)/}).click();
   await page.getByRole('button',{name:/Indicadores do Planejamento Estratégico/}).click();
   assert.deepEqual(await page.evaluate(()=>window.chosen.slice(1)),['rops','strategy']);
   assert.equal(await page.locator('[data-strategic-entry]').count(),0);
   for(const [family,id,count] of [['people','climate',1],['strategy','strategic-faturamento',4]]){
    await page.evaluate(family=>{
     const host=document.createElement('div');document.body.append(host);
     window.quarters(host,{admin:true,current:()=>true,restrictFamily:true,family,request:async(op,input)=>{
      if(op.endsWith('.list'))return {available:family==='people'?['pessoas-'+input.year+'-climate']:[]};
      if(op.endsWith('.inspect'))return {draft:null,assignment:{editable:true,people:[],version:0}};
      if(op.endsWith('.draft')){window.saved=input;return {draft:null};}
      throw Error(op);
     }});
    },family);
    const list=page.locator('[data-mandatory-directory='+family+']');
    assert.equal(await list.locator('[data-mandatory]').count(),family==='people'?3:13);
    await list.locator('[data-mandatory="'+id+'"]').click();
    const year=await list.locator('input[type=number]').inputValue();
    assert.equal(await list.locator('[data-mandatory-quarter]').count(),count);
    if(family==='people')await list.locator('[data-mandatory-quarter]:enabled').waitFor({timeout:4000});
    await list.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
    await list.locator('[data-quality-upload]').first().click();
    const form=page.locator('dialog.ip');
    await form.getByLabel('Gestor responsável').waitFor({timeout:4000});
    await form.locator('[data-quality-file]').setInputFiles({name:'dados.csv',mimeType:'text/csv',buffer:Buffer.from('itens;total')});
    await form.getByRole('button',{name:'Enviar arquivo e gerar a Fase I'}).click();
    await page.waitForFunction(p=>window.saved?.period===p,family==='people'?'pessoas-'+year+'-climate':'tri-'+year+'-1-'+id,{timeout:4000});
    await form.locator('[data-return]').click();
    for(let i=0;i<3;i++)await list.locator('[data-return]').click();
   }
   await page.evaluate(()=>{
    const host=document.createElement('div');document.body.append(host);
    window.quarters(host,{current:()=>true,restrictFamily:true,family:'quality',id:'relatorios-trimestrais-de-seguranca',
     request:async(op,input)=>{
      if(op.endsWith('.list'))return {allowed:[2],available:[]};
      window.period=input.period;
      return {draft:null,assignment:{editable:false,manager:{name:'Pessoa de teste'}}};
     }});
   });
   const manager=page.locator('[data-mandatory-directory=quality]');
   await manager.getByText('ENTRADA DE DADOS',{exact:true}).click({timeout:4000});
   assert.equal(await manager.locator('[data-quality-upload]:enabled').count(),1);
   await manager.locator('[data-quality-upload="2"]').click({timeout:4000});
   const input=page.locator('dialog.ip');
   await input.locator('[data-quality-file]').waitFor({timeout:4000});
   assert.ok(await input.getByRole('button',{name:'Enviar arquivo e gerar a Fase I',exact:true}).isEnabled());
   assert.equal(await input.locator('select,[data-action=assign]').count(),0);
   assert.match(await input.innerText(),/Gestor responsável · Pessoa de teste/);
   assert.match(await page.evaluate(()=>window.period),/^tri-\d{4}-2-relatorios-trimestrais-de-seguranca$/);
   await page.close();
  }
 }finally{await browser.close();}
});

test('cartões inativos do painel sem participação são vermelhos e não consultam o serviço',async t=>{
 const browser=await chromium.launch({headless:true,...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.setContent('<dialog open class="management-hub-dialog" data-panel="results"><button class="management-hub-button" data-indicator-progress="family:quality" data-folder-state="inactive">Qualidade</button></dialog>');
 for(const file of ['styles','management-hub','activity-colors'])await page.addStyleTag({content:await readFile(new URL('../src/'+file+'.css',import.meta.url),'utf8')});
 const {outputFiles}=await build({entryPoints:['src/activity-colors.js'],bundle:true,write:false,format:'iife',globalName:'colors'});
 await page.addScriptTag({content:outputFiles[0].text});
 const result=await page.evaluate(async()=>{
  let reads=0;
  window.colors.installActivityColors(document,()=>({status:'signed-in',user:{uid:'test'}}),async()=>{reads++;return {progress:[]};});
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const button=document.querySelector('button');
  return [reads,button.dataset.progressColor,getComputedStyle(button).backgroundImage];
 });
 assert.deepEqual(result.slice(0,2),[0,'red']);
 assert.match(result[2],/rgb\(255, 237, 235\)/);
});

test('cores das atividades independem da chave, inclusive em cartões pausados e no retorno à Home',async t=>{
 const browser=await chromium.launch({headless:true,...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.setContent('<main class="app-shell--home"><div class="module-grid"></div></main>');
 for(const file of ['styles','management-hub','governance-theme','operations-theme','activity-colors'])await page.addStyleTag({content:await readFile(new URL('../src/'+file+'.css',import.meta.url),'utf8')});
 const {outputFiles}=await build({entryPoints:['src/activity-colors.js'],bundle:true,write:false,format:'iife',globalName:'colors'});
 await page.addScriptTag({content:outputFiles[0].text});
 const result=await page.evaluate(async()=>{
  let reads=0;
  const session={status:'signed-in',accountMode:'team',user:{uid:'test'}};
  const refresh=window.colors.installActivityColors(document,()=>session,async()=>{reads++;return {progress:[]};});
  const host=document.querySelector('.module-grid'),samples=[];
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  for(const state of ['active','inactive']){
   for(const [key,values] of Object.entries({'activity-completion':['unanswered','incomplete','complete'],'response-status':['unanswered','incomplete','complete'],'training-state':['blue','yellow','green'],'activity-state':['red','yellow','green'],'progress-color':['red','yellow','green']})){
    host.innerHTML=values.map(v=>'<button class="module-card" data-folder-state="'+state+'" data-'+key+'="'+v+'">Atividade</button>').join('')+'<button class="folder-switch" role="switch"></button>';
    samples.push([...host.querySelectorAll('.module-card')].map(el=>getComputedStyle(el).backgroundImage.match(/rgb\([^)]+\)/)?.[0]));
    if(host.lastChild.dataset.progressColor)throw Error('A chave recebeu a cor da atividade');
   }
  }
  host.innerHTML='<button data-progress-source="checklist" data-progress-color="yellow"></button>';
  await tick();
  host.innerHTML='<button class="module-card" data-route="checklist" data-folder-state="inactive"></button><button data-route="labels">Consulta</button>';
  await tick();
  const before=host.firstChild.dataset.progressColor;
  session.accountMode='administrator';refresh();await tick();
  return {reads,samples,before,after:host.firstChild.dataset.progressColor,neutral:!host.lastChild.dataset.progressColor};
 });
 for(const row of result.samples)assert.deepEqual(row,['rgb(255, 237, 235)','rgb(255, 246, 216)','rgb(227, 247, 236)']);
 assert.equal(result.reads,0);
 assert.equal(result.before,'yellow');
 assert.equal(result.after,'red');
 assert.ok(result.neutral);
});
