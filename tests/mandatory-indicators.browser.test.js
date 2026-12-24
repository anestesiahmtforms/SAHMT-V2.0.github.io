import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

for(const engine of [chromium,webkit])test('Indicadores Obrigatórios · lista, ano, trimestre, participação e retorno · '+engine.name(),{timeout:90000},async()=>{
 const server=await createServer({configFile:false,base:'/',server:{hmr:false,watch:null,host:'127.0.0.1',port:0}});
 const browser=await engine.launch();
 try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/';
  for(const [width,height,admin] of [[360,640,false],[740,390,true],[1366,768,true]]){
   const page=await browser.newPage({viewport:{width,height}}),errors=[];
   page.setDefaultTimeout(7000);
   await page.clock.setFixedTime(new Date('2026-12-23T12:00:00Z'));
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
   await page.goto(base+'tests/fixtures/qmentum-runtime.html');
   await page.evaluate(async({base,admin})=>{
    window.calls=[];
    window.fixtureRequest=async(op,input)=>{
     window.calls.push([op,input]);
     if(op==='satisfaction.quarter.list')return {available:input.year===2026?['tri-2026-2-QM01']:[]};
     if(op==='satisfaction.quarter.inspect')return {draft:null};
     if(op!=='satisfaction.open')throw Error('Unexpected action');
     return {period:input.period,manage:false,version:1,comments:[],actions:[],released:false,
      blocks:[{type:'title',text:'Indicador de teste'},{type:'h2',text:'Resultados de janeiro a junho'},
       {type:'bars',scale:100,showMissing:true,text:'Evolução mensal',rows:[{label:'Janeiro',value:0,display:'0%'},{label:'Fevereiro',value:null}]},
       {type:'h2',text:'Análise crítica',part:'analysis'},{type:'p',text:'Conferir os registros.'}],
      cycle:{closed:false,personalPrompt:'Como você pretende contribuir?'},
      phaseI:{total:4,points:1,next:null,feedback:Array.from({length:4},(_,i)=>({prompt:'Questão '+i,id:String(i),earned:.25,correct:0,choice:0,options:['A','B','C','D'],explanation:'Valor observado.'}))}};
    };
    const root=document.querySelector('#root');
    if(admin){
     const {mountMonthlyFixture}=await import(base+'tests/fixtures/qmentum-monthly-fixture.js');
     window.fixture=await mountMonthlyFixture(root,{mandatory:true});
    }else{
     const {openQuarterly}=await import(base+'src/quarterly-ui.js');
     window.stop= openQuarterly(root,{uid:'fixture',current:()=>true,request:window.fixtureRequest,family:'qmentum',restrictFamily:true});
    }
   },{base,admin});
   const dir=page.locator('[data-mandatory-directory]');
   const check=async()=>{
    const box=await dir.boundingBox();
    assert.ok(Math.abs(box.x+box.width/2-width/2)<2&&Math.abs(box.y+box.height/2-height/2)<2,JSON.stringify(box));
    assert.ok(await dir.locator('.sat-scroll').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    const bottom=await dir.locator('footer button').boundingBox();
    assert.ok(bottom.y+bottom.height<=height+1);
   };
   await check();
   assert.equal(await dir.locator('[data-mandatory]').count(),19);
   assert.equal(await dir.locator('input,select:not([aria-label=Unidade])').count(),0);
   assert.deepEqual(await page.evaluate(()=>window.calls),[]);
   assert.doesNotMatch(await dir.innerText(),/qmentum/i);
   const entry=dir.locator('[data-records-entry]');
   assert.equal(await entry.count(),admin?1:0);
   if(admin){
    assert.equal(await dir.locator('.sat-indicators button').first().innerText().then(t=>t.toLowerCase()),'entrada de dados');
    await entry.click();
    await page.locator('[data-entry-month]').waitFor();
    assert.equal(await page.locator('[data-entry-year]').inputValue(),'2026');
    await page.locator('[data-qm-close]').click();
    await check();
   }
   await dir.locator('[data-mandatory=fasting]').click();
   await check();
   assert.equal(await dir.locator('[data-mandatory-quarter]').count(),4);
   await dir.locator('footer button').click();
   await dir.locator('[data-mandatory=QM01]').click();
   assert.equal(await dir.locator('input').inputValue(),'2026');
   await dir.getByRole('button',{name:'Ano seguinte'}).click();
   assert.match(await dir.innerText(),/Data futura/);
   await dir.getByRole('button',{name:'Ano anterior'}).click();
   assert.ok(await dir.locator('[data-mandatory-quarter="4"]').isDisabled());
   await dir.locator('[data-mandatory-quarter="2"]').click();
   const report=page.locator('dialog[data-view=report]');
   await report.locator('.sat-phase').first().waitFor();
   assert.equal((await page.evaluate(()=>window.calls.at(-1)))[1].period,'tri-2026-2-QM01');
   assert.equal(await report.locator('.sat-phase').count(),2);
   assert.match(await report.innerText(),/Sem medição/);
   assert.ok(await report.locator('.sat-phase').last().isDisabled());
   await report.locator('.sat-phase').first().click();
   const phase=page.locator('dialog[data-view=participation]');
   assert.deepEqual(errors,[]);
   assert.match(await phase.textContent(),/Sugira também/);
   await phase.locator('footer').getByRole('button',{name:'Voltar',exact:true}).click();
   await report.locator('footer').getByRole('button',{name:'Voltar',exact:true}).click();
   await check();
   if(admin){
    await dir.getByText('Registros e histórico').click();
    await dir.getByText('Entrada de dados',{exact:true}).click();
    await page.locator('[data-entry-month]').waitFor();
    await page.locator('[data-qm-close]').click();
    await dir.locator('[data-mandatory-quarter="1"]').click();
    await page.locator('[data-action=source]').waitFor();
    await page.locator('dialog.ip [data-return]').click();
   }else{
    assert.equal(await dir.getByText('Entrada de dados').count(),0);
    assert.ok(await dir.locator('[data-mandatory-quarter="1"]').isDisabled());
   }
   await dir.locator('footer button').click();
   assert.equal(await dir.locator('[data-mandatory]').count(),19);
   await dir.locator('footer button').click();
   assert.equal(await page.locator('dialog[open]').count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();await server.close();}
});
