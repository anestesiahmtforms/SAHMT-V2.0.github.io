import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';

const engine=process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
const launchOptions={
 headless:true,
 ...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),
 ...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})
};
const viewports=[['mobile',390,844],['tablet',768,1024],['desktop',1440,1000],['compact',320,568],['landscape',740,430]];
const openYear=page=>page.locator('[data-qm-action="indicators"]').click();
const openMonth=(page,month,action)=>page.locator(`[data-qm-month="${month}"] [data-qm-month-action="${action}"]`).click();
const openIndicators=async(page,month)=>{
 await openYear(page);
 await openMonth(page,month,'indicators');
};

test('legacy manual state and manager print entry keep the selected month in one dialog',async()=>{
 const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;browser=await engine.launch(launchOptions);const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());await fixture(page,base,{withPrints:true,legacy:true});
  await page.getByRole('button',{name:'Entrada manual',exact:true}).click();assert.equal(await page.locator('select[data-state="anestheticProcedures"]').inputValue(),'MISSING');assert.equal(await page.locator('[data-count="anestheticProcedures"]').inputValue(),'');await page.locator('[data-qm-close]').click();
  await page.locator('#qm-date').fill('2026-08');await page.locator('#qm-date').dispatchEvent('change');await page.waitForFunction(()=>document.querySelector('.qm-module-status')?.textContent.includes('Agosto'));
  await page.getByRole('button',{name:'Entrada por prints',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),1);assert.match(await page.locator('[data-print-scope]').innerText(),/2026-08/);
  await page.getByRole('button',{name:'Usar Drive',exact:true}).click();await page.getByRole('button',{name:'Sincronizar alterações',exact:true}).click();await page.waitForFunction(()=>window.monthly.printCalls.length===1);assert.deepEqual(await page.evaluate(()=>window.monthly.printCalls[0]),{unitId:'synthetic-a',year:2026});
  await page.locator('[data-qm-close]').click();assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.locator('#qm-date').inputValue(),'2026-08');
  await fixture(page,base,{role:'collector',withPrints:true});assert.equal(await page.getByRole('button',{name:'Entrada por prints',exact:true}).count(),0);
 }finally{await browser?.close();await server.close();}
});

async function fixture(page,base,options={}) {
 await page.goto(base+'tests/fixtures/qmentum-runtime.html');
 await page.evaluate(async({base,options})=>{
  const {mountMonthlyFixture}=await import(base+'tests/fixtures/qmentum-monthly-fixture.js');
  window.monthly=await mountMonthlyFixture(document.querySelector('#root'),options);
 },{base,options});
}

test('monthly home and single-modal navigation across viewport sizes',async()=>{
 await mkdir('.local-preview/qmentum',{recursive:true});
 const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try {
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  for(const [name,width,height] of viewports) {
   const page=await browser.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await fixture(page,base);
   assert.equal(await page.locator('#qm-date').getAttribute('type'),'month',name);
   assert.equal(await page.locator('#qm-date').inputValue(),'2026-06',name);
   assert.equal(await page.locator('[data-qm-overview] [data-qm-overview-field]').count(),13,name);
   assert.equal(await page.locator('.qm-indicator').count(),0,name);
   assert.equal(await page.locator('[data-qm-overview] input').count(),0,name);
   const homeBounds=await page.locator('.qm-home-button').boundingBox(),openBounds=await page.locator('[data-qm-action="indicators"]').boundingBox();assert.ok(homeBounds.y>=0&&homeBounds.y+homeBounds.height<=height+1,name);assert.ok(openBounds.y>=0&&openBounds.y+openBounds.height<=height+1,name);
   await page.screenshot({path:`.local-preview/qmentum/${engine.name()}-${name}-monthly-home.png`,fullPage:true});
   await openYear(page);
   const yearPicker=page.getByRole('combobox',{name:'Ano dos indicadores QMENTUM'});
   assert.equal(await yearPicker.inputValue(),'2026',name);
   assert.equal(await page.locator('[data-qm-month]').count(),12,name);
   const layout=await page.locator('.qm-dialog--calendar').evaluate(dialog=>{
    const header=dialog.querySelector('header').getBoundingClientRect();
    const year=dialog.querySelector('[data-qm-year]').getBoundingClientRect();
    const body=dialog.querySelector('.qm-dialog__body');
    const calendar=dialog.querySelector('.qm-calendar');
    const months=[...calendar.children];
    const quarterMonths=months.filter(node=>node.querySelector('[data-qm-month-action="analysis"]'));
    const bodyStyle=getComputedStyle(body);
    const available=body.clientHeight-parseFloat(bodyStyle.paddingTop)-parseFloat(bodyStyle.paddingBottom);
    return {centered:Math.abs(year.left+year.width/2-header.left-header.width/2)<1,
     fillsBody:calendar.getBoundingClientRect().height>=available-2,
     colors:new Set(months.filter(node=>!quarterMonths.includes(node)).map(node=>getComputedStyle(node).backgroundImage)).size,
     quarterColors:[...new Set(quarterMonths.map(node=>getComputedStyle(node).backgroundColor))],
     stripeColors:[...new Set(months.map(node=>getComputedStyle(node.querySelector('h4')).backgroundColor))],
     analysisMonths:quarterMonths.map(node=>Number(node.dataset.qmMonth)),
     invalidCards:months.flatMap(node=>{
      const [heading,data,indicators,analysis]=node.children;
      const card=node.getBoundingClientRect(),title=heading.getBoundingClientRect();
      const cardStyle=getComputedStyle(node);
      const entry=data.getBoundingClientRect(),results=indicators.getBoundingClientRect();
      const analysisBounds=analysis?.getBoundingClientRect();
      const tolerance=1;
      const valid=node.scrollWidth<=node.clientWidth+tolerance&&!node.matches('button,a,[role="button"]')
       &&Math.abs(title.left-card.left-parseFloat(cardStyle.borderLeftWidth))<tolerance
       &&Math.abs(card.right-title.right-parseFloat(cardStyle.borderRightWidth))<tolerance
       &&title.bottom<=entry.top+tolerance&&entry.bottom<=results.top+tolerance
       &&entry.height>=36-tolerance&&results.height>=36-tolerance&&results.bottom<=card.bottom+tolerance
       &&(!analysisBounds||(results.bottom<=analysisBounds.top+tolerance&&analysisBounds.height>=36-tolerance
        &&analysisBounds.bottom<=card.bottom+tolerance&&getComputedStyle(analysis).boxShadow!=='none'));
      return valid?[]:[{month:heading.textContent,clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,
       title: title.toJSON(),data:entry.toJSON(),indicators:results.toJSON(),card:card.toJSON()}];
     })};
   });
   assert.deepEqual(layout,{centered:true,fillsBody:true,colors:8,quarterColors:['rgb(194, 223, 239)'],stripeColors:['rgb(217, 234, 244)'],analysisMonths:[3,6,9,12],invalidCards:[]},name);
   await openMonth(page,9,'analysis');
   assert.equal(await page.locator('#qm-dialog-title').innerText(),'Análise · 3º trimestre de 2026',name);
   assert.equal(await page.locator('[data-quarter-indicator] option').count(),19,name);
   assert.equal(await page.getByRole('button',{name:'Abrir análise',exact:true}).isEnabled(),false,name);
   await page.locator('[data-quarter-indicator]').selectOption('QM02');
   await page.getByRole('button',{name:'Abrir análise',exact:true}).click();
   assert.equal(await page.locator('[data-quarter]').inputValue(),'3',name);
   assert.equal(await page.locator('[data-quarter-year]').inputValue(),'2026',name);
   assert.match(await page.locator('#qm-dialog-title').innerText(),/^QM02/,name);
   await page.locator('[data-qm-close]').click();
   assert.equal(await page.locator('[data-quarter-indicator]').inputValue(),'QM02',name);
   await page.locator('[data-qm-close]').click();
   assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Análise de Setembro',name);
   await page.getByRole('heading',{name:'Novembro',exact:true}).click();
   assert.equal(await page.locator('.qm-dialog--calendar[open]').count(),1,name);
   await openMonth(page,11,'data');
   assert.equal(await page.locator('#qm-dialog-title').innerText(),'Dados · Novembro de 2026',name);
   assert.equal(await page.getByRole('button',{name:'Manual',exact:true}).count(),1,name);
   assert.equal(await page.locator('[data-monthly-print]').count(),0,name);
   await page.getByRole('button',{name:'Print',exact:true}).click();
   assert.equal(await page.locator('[data-monthly-print]').count(),4,name);
   await page.getByRole('button',{name:'Executar leitura dos prints',exact:true}).click();
   assert.equal(await page.locator('[data-monthly-errors] li').count(),4,name);
   assert.equal(await page.evaluate(()=>window.monthly.writes.length),0,name);
   await page.locator('[data-qm-close]').click();
   await openMonth(page,6,'indicators');
   assert.equal(await page.locator('.qm-indicator').count(),18,name);
   const prior=page.locator('[data-qm-indicator="QM01"] .qm-indicator__history-month');
   assert.deepEqual(await prior.locator('span').allTextContents(),['Jan','Fev','Mar','Abr','Mai'],name);
   assert.deepEqual(await prior.locator('b').allTextContents(),['0,01%','0,02%','0,03%','0,04%','0,05%'],name);
   await page.screenshot({path:`.local-preview/qmentum/${engine.name()}-${name}-mandatory-selection.png`,fullPage:true});
   await page.locator('[data-qm-indicator="QM18"]').scrollIntoViewIfNeeded();
   const scroll=await page.locator('.qm-grid').evaluate(n=>n.scrollTop);
   await page.locator('[data-qm-indicator="QM18"]').click();
   assert.equal(await page.locator('dialog[open]').count(),1,name);
   assert.equal(await page.locator('.qm-monthly-row').count(),12,name);
   const bars=await page.locator('.qm-monthly-row').first().boundingBox();assert.ok(bars.width>bars.height,name);
   await page.screenshot({path:`.local-preview/qmentum/${engine.name()}-${name}-monthly-bars.png`,fullPage:true});
   await page.locator('[data-count="safeSurgeryCompliant"]').fill('8999');
   await page.locator('[data-qm-close]').click();
   assert.equal(await page.locator('.qm-indicator').count(),18,name);
   assert.ok(Math.abs(await page.locator('.qm-grid').evaluate(n=>n.scrollTop)-scroll)<2,name);
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.qmIndicator),'QM18',name);
   await page.locator('[data-qm-indicator="QM18"]').click();
   assert.equal(await page.locator('[data-count="safeSurgeryCompliant"]').inputValue(),'8999',name);
   await page.locator('[data-qm-action="quarterly"]').click();
   await page.waitForSelector('[data-quarter]');assert.equal(await page.locator('dialog[open]').count(),1,name);
   await page.locator('[data-qm-close]').click();assert.match(await page.locator('#qm-dialog-title').innerText(),/QM18/,name);
   for(let navigation=0;navigation<3;navigation++)await page.locator('[data-qm-close]').click();
   assert.equal(await page.locator('dialog[open]').count(),0,name);
   assert.equal(await page.locator('#qm-date').inputValue(),'2026-06',name);
   await page.locator('#qm-date').fill('2026-08');await page.locator('#qm-date').dispatchEvent('change');
   await page.waitForFunction(()=>document.querySelector('.qm-module-status')?.textContent.includes('Agosto'));
   assert.equal(await page.locator('#qm-overview-title').textContent(),'Agosto de 2026',name);
   assert.match(await page.locator('[data-qm-overview] header p').textContent(),/Sem informações registradas/,name);
   assert.equal(await page.locator('[data-qm-overview] [data-state="value"]').count(),0,name);
   await page.getByRole('button',{name:'Entrada manual',exact:true}).click();
   assert.equal(await page.locator('[data-date]').inputValue(),'2026-08-01',name);
   await page.locator('[data-count="general"]').fill('8123');
   await page.locator('[data-qm-action="save"]').click();
   await page.waitForFunction(()=>window.monthly.writes.length===1&&document.querySelector('.qm-status')?.textContent.includes('salva no FC'));
   assert.deepEqual(await page.evaluate(()=>{const w=window.monthly.writes[0];return [w.unitId,w.year,w.month,w.referenceDate,w.inputs.counts.general,w.action];}),['synthetic-a',2026,8,'2026-08-01',8123,'SAVE'],name);
   await page.locator('[data-qm-close]').click();assert.equal(await page.locator('dialog[open]').count(),0,name);
   await openYear(page);
   await yearPicker.selectOption('2027');
   assert.equal(await page.getByRole('group',{name:'Meses de 2027'}).count(),1,name);
   assert.equal(await page.locator('#qm-date').inputValue(),'2026-08',name);
   await openMonth(page,2,'data');
   assert.equal(await page.locator('#qm-dialog-title').innerText(),'Dados · Fevereiro de 2027',name);
   await page.getByRole('button',{name:'Print',exact:true}).click();
   assert.equal(await page.locator('[data-monthly-print]').count(),4,name);
   await page.getByRole('button',{name:'Manual',exact:true}).click();
   assert.equal(await page.locator('[data-date]').inputValue(),'2027-02-01',name);
   assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'',name);
   await page.locator('[data-count="techniqueChanges"]').fill('3');
   await page.locator('[data-qm-action="save"]').click();
   await page.waitForFunction(()=>window.monthly.writes.length===2&&document.querySelector('.qm-status')?.textContent.includes('salva no FC'));
   assert.deepEqual(await page.evaluate(()=>{const w=window.monthly.writes[1];return [w.year,w.month,w.referenceDate,w.inputs.counts.techniqueChanges,w.baseVersion];}),[2027,2,'2027-02-01',3,0],name);
   await page.locator('[data-qm-close]').click();
   assert.equal(await page.locator('#qm-dialog-title').innerText(),'Dados · Fevereiro de 2027',name);
   await page.locator('[data-qm-close]').click();
   assert.equal(await yearPicker.inputValue(),'2027',name);
   assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Dados de Fevereiro',name);
   await openMonth(page,2,'indicators');
   assert.equal(await page.locator('.qm-indicator').count(),18,name);
   const prior2027=page.locator('[data-qm-indicator="QM01"] .qm-indicator__history-month');
   assert.equal(await prior2027.locator('span').textContent(),'Jan',name);
   assert.equal(await prior2027.locator('b').getAttribute('aria-label'),'Sem resultado',name);
   await page.locator('[data-qm-indicator="QM01"]').click();
   assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'3',name);
   for(let navigation=0;navigation<2;navigation++)await page.locator('[data-qm-close]').click();
   await yearPicker.selectOption('2026');
   await openMonth(page,6,'indicators');
   await page.locator('[data-qm-indicator="QM01"]').click();
   assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'6',name);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name);
   assert.deepEqual(errors,[],name);await page.close();
  }
 } finally {await browser?.close();await server.close();}
});

test('unit defaults, explicit month scope, read-only home and failed loads preserve edits',async()=>{
 const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try {
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);const page=await browser.newPage();
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base,{role:'collector'});
  assert.equal(await page.getByRole('button',{name:'Entrada manual',exact:true}).count(),0);
  await page.locator('#qm-unit').selectOption('synthetic-b');await page.waitForFunction(()=>document.querySelector('#qm-date').value==='2025-09');
  await page.locator('#qm-date').fill('2026-05');await page.locator('#qm-date').dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('.qm-module-status')?.textContent.includes('Maio'));
  await page.locator('#qm-unit').selectOption('synthetic-a');await page.waitForFunction(()=>document.querySelector('.qm-module-status')?.textContent.includes('Synthetic A'));
  assert.equal(await page.locator('#qm-date').inputValue(),'2026-05');
  await openIndicators(page,5);await page.locator('[data-qm-indicator="QM01"]').click();
  await page.locator('[data-count="techniqueChanges"]').fill('81');
  await page.evaluate(()=>window.monthly.failedYear=2027);
  await page.locator('[data-date]').fill('2027-02-10');await page.locator('[data-date]').dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('.qm-status')?.textContent.includes('Não foi possível'));
  assert.equal(await page.locator('[data-date]').inputValue(),'2026-05-17');
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'81');
  for(let navigation=0;navigation<3;navigation++)await page.locator('[data-qm-close]').click();
  await page.evaluate(()=>window.monthly.failedUnit='synthetic-b');await page.locator('#qm-unit').selectOption('synthetic-b');
  await page.waitForFunction(()=>document.querySelector('.qm-module-status')?.textContent.includes('Não foi possível'));
  assert.equal(await page.locator('#qm-unit').inputValue(),'synthetic-a');assert.equal(await page.locator('#qm-date').inputValue(),'2026-05');
  await openIndicators(page,5);await page.locator('[data-qm-indicator="QM01"]').click();
  assert.equal(await page.locator('[data-count="techniqueChanges"]').inputValue(),'81');
  for(let navigation=0;navigation<3;navigation++)await page.locator('[data-qm-close]').click();
  await openYear(page);await openMonth(page,6,'data');
  assert.equal(await page.getByRole('button',{name:'Print',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Manual',exact:true}).click();
  assert.equal(await page.locator('[data-date]').inputValue(),'2026-06-17');
  for(let navigation=0;navigation<3;navigation++)await page.locator('[data-qm-close]').click();
 } finally {await browser?.close();await server.close();}
});
