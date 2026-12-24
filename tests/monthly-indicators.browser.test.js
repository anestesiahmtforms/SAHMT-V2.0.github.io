import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

for(const engine of [chromium,webkit])test('ROPs e Planejamento · lançamentos e gráficos trimestrais · '+engine.name(),{timeout:120000},async()=>{
 const server=await createServer({configFile:false,base:'/',server:{hmr:false,watch:null,host:'127.0.0.1',port:0}});
 const browser=await engine.launch();
 try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/';
  for(const [width,height] of [[360,640],[844,390],[1366,768]]){
   const page=await browser.newPage({viewport:{width,height}}),errors=[];
   page.setDefaultTimeout(7000);
   await page.clock.setFixedTime(new Date('2026-12-23T12:00:00Z'));
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
   await page.goto(base+'tests/fixtures/qmentum-runtime.html');
   for(const family of ['strategy','rops']){
    await page.evaluate(async({base,family})=>{
     window.cleanup?.();
     const {mountManagementHub}=await import(base+'src/management-hub.js');
     const {openQuarterly}=await import(base+'src/quarterly-ui.js');
     await import(base+'src/styles.css');
     window.saves=[];window.reads=[];window.active=false;
     const repository=async()=>({open:async()=>({canWrite:true}),year:async year=>{window.reads.push(year);return [];},
      save:async row=>{
       window.saves.push(row);
       return {...row,version:1,result:{status:'INFORMED',ratio:row.input.percentage/100}};
      }});
     const request=async(op,{period})=>{
      if(op==='satisfaction.quarter.inspect')return {draft:window.active?{enabled:true,published:true}:null};
      if(op==='satisfaction.open')return {period,manage:false,version:1,comments:[],actions:[],released:false,
       blocks:[{type:'h2',text:'Análise crítica',part:'analysis'}],cycle:{closed:false,personalPrompt:'Como você pretende contribuir?'},
       phaseI:{total:4,next:{id:'q1',prompt:'Leia o gráfico',options:['A','B','C','D']},feedback:[]}};
      throw Error('Unexpected '+op);
     };
     window.cleanup=mountManagementHub(document.querySelector('#root'),{
      initialPanel:family==='rops'?'ropIndicators':'strategicIndicators',now:new Date(),isSurveySessionCurrent:()=>true,
      access:{records:true,results:true},openStrategicRepository:repository,openRopRepository:repository,
      showQuarters:async(host,current,family,id,props)=>openQuarterly(host,{uid:'test',admin:true,current,request,family,id,restrictFamily:true,...props})
     });
    },{base,family});
    const check=async selector=>{
     const el=page.locator(selector);
     await el.waitFor();
     const box=await el.boundingBox();
     assert.ok(Math.abs(box.x+box.width/2-width/2)<2&&Math.abs(box.y+box.height/2-height/2)<2,JSON.stringify(box));
     assert.ok(await el.locator('.sat-scroll').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    };
    const hub='.management-hub-dialog',panel='dialog.ip';
    await check(hub);
    assert.equal(await page.locator('[data-strategic-year]').count(),0);
    if(family==='rops'){
     await page.locator('[data-monthly-entry]').click();
     assert.equal(await page.locator('.rop-area-navigation [data-hub-item]').count(),6);
     await page.locator('.rop-area-navigation [data-hub-item]').first().click();
    }else{
     assert.equal(await page.locator('[data-monthly-entry]').count(),0);
     assert.equal(await page.locator('[data-strategic-card]').count(),13);
    }
    assert.deepEqual(await page.evaluate(()=>window.reads),[]);
    await page.locator('[data-rop-card],[data-strategic-card]').first().click();
    if(family==='strategy')await page.locator('[data-strategic-entry]').click();
    const percentage=page.locator('[data-strategic-input=percentage]');
    await percentage.waitFor();
    assert.equal(await percentage.inputValue(),'');
    await page.locator('[data-hub-back]').click();
    await check(hub);
    assert.equal(await page.locator('[data-open-quarter]').count(),4);
    assert.equal(await page.locator('[data-open-quarter="4"]').isDisabled(),true);
    if(family==='strategy'){
     await page.locator('[data-open-quarter="1"]').click();
     await check(panel);
     await page.locator('[data-return]').click();
     for(const [month,value] of [[1,'0'],[2,'20'],[3,'40']]){
      await page.locator('[data-strategic-entry]').click();
      assert.deepEqual(await page.locator('[data-strategic-month] option').evaluateAll(nodes=>nodes.map(node=>node.value)),['1','2','3']);
      await page.locator('[data-strategic-month]').selectOption(String(month));
      await percentage.fill(value);
      await page.locator('[data-strategic-save]').click();
     }
    }
    const second=page.locator('[data-open-quarter="2"]');
    await second.click();
    await check(panel);
    const graph=page.locator('[data-analysis] .sat-bars').first();
    if(family==='strategy')assert.deepEqual(await graph.locator('strong').allTextContents(),['0%','20%','40%','0%','0%','0%']);
    else assert.deepEqual(await graph.locator('[data-missing] strong').allTextContents(),Array(6).fill('0%'));
    assert.equal(await page.locator('[data-analysis] .sat-phase:disabled').count(),2);
    assert.equal(await page.locator('[data-action=draft]').count(),0);
    await page.locator('[data-return]').click();
    const quarterEntries=family==='strategy'?[[4,'87,5'],[5,'50'],[6,'12,5']]:[[1,'0'],[4,'87,5'],[5,'50'],[6,'12,5']];
    for(const [month,value] of quarterEntries){
     await page.locator('[data-strategic-entry]').click();
     if(family==='strategy')assert.deepEqual(await page.locator('[data-strategic-month] option').evaluateAll(nodes=>nodes.map(node=>node.value)),['4','5','6']);
     await page.locator('[data-strategic-month]').selectOption(String(month));
     await percentage.fill(value);
     await page.locator('[data-strategic-save]').click();
    }
    const expected=family==='strategy'?[[1,0],[2,20],[3,40],[4,87.5],[5,50],[6,12.5]]:[[1,0],[4,87.5],[5,50],[6,12.5]];
    assert.deepEqual(await page.evaluate(()=>window.saves.map(r=>[r.month,r.input.percentage])),expected);
    await second.click();
    await page.locator('[data-action=draft]').waitFor();
    assert.deepEqual(await graph.locator('strong').allTextContents(),family==='strategy'?['0%','20%','40%','87,5%','50%','12,5%']:['0%','0%','0%','87,5%','50%','12,5%']);
    assert.equal(await graph.locator('[data-missing]').count(),family==='strategy'?0:2);
    assert.equal(await page.locator('[data-analysis] .sat-bars').nth(1).locator('strong').last().innerText(),'50%');
    await page.locator('[data-return]').click();
    await page.evaluate(()=>window.active=true);
    await second.click();
    await page.locator('.sat-dialog:not(.ip) .sat-phase').first().waitFor();
    await page.locator('.sat-dialog:not(.ip):not(.management-hub-dialog) footer button').click();
    assert.equal(await page.locator('dialog[open]').count(),1);
    await check(hub);
    assert.deepEqual(errors,[]);
   }
   await page.close();
  }
 }finally{await browser.close();await server.close();}
});
