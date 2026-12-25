import test from 'node:test';
import {assertYearLayout} from './helpers/year-picker-layout.js';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

const engine=process.env.SAHMT_BROWSER_ENGINE==='webkit'||process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
const launchOptions={headless:true,
 ...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),
 ...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})
};
async function fixture(page,base,options={}) {
 await page.goto(base+'tests/fixtures/strategic-indicators.html');
 await page.evaluate(async({base,options})=>{
  const {mountStrategicFixture}=await import(base+'tests/fixtures/strategic-indicators-fixture.js');
  window.strategic=mountStrategicFixture(document.querySelector('#root'),options);
 },{base,options});
}
async function preview(run) {
 const server=await createServer({configFile:false,base:'/',server:{hmr:false,watch:null,host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try{
  browser=await engine.launch(launchOptions);
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  await run({browser,origin,base});
 }finally{await browser?.close();await server.close();}
}

const overviewSizes=[{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1440,height:1000}];

test('strategic overview shows thirteen planning indicators without ROPs',{timeout:180000},async t=>{
 await preview(async({browser,origin,base})=>{
  // Share browser startup, but time and report each 13-indicator walkthrough separately.
  for(const viewport of overviewSizes){
   await t.test(engine.name()+' '+viewport.width+'x'+viewport.height,{timeout:60000},
    subtest=>checkOverview(subtest,browser,origin,base,viewport));
  }
 });
});

async function checkOverview(t,browser,origin,base,viewport){
 const page=await browser.newPage({viewport}),errors=[];
 t.after(()=>page.close());
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await fixture(page,base);
 const dialog=page.locator('.management-hub-dialog'),cards=page.locator('[data-strategic-card]');
 assert.equal(await dialog.getAttribute('data-panel'),'strategicIndicators');
 assert.equal(await page.locator('dialog[open]').count(),1);
 assert.equal(await cards.count(),13);
 assert.equal(await page.locator('[data-monthly-entry]').count(),0);
 assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2026');
 assert.equal(await dialog.locator('.sat-pick .sat-primary').count(),13);
 assert.equal(await page.locator('[data-qm-column]').count(),0);
 const ids=await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.strategicCard));
 assert.equal(new Set(ids).size,13);
 let pending=0;
 for(const [i,id] of ids.entries()){
  await cards.nth(i).click();
  // Read the whole chart in a single browser round trip after the detail opens.
  const chart=await page.locator('[data-strategic-detail]').evaluate(detail=>{
   const count=selector=>document.querySelectorAll(selector).length;
   return {
    id:detail.dataset.strategicDetail,
    awaiting:count('[data-strategic-pending]'),
    limit:count('[data-qm-threshold="limit"]'),
    half:count('[data-qm-threshold="half"]'),
    missing:count('[data-state="missing"]'),
    values:count('[data-state="zero"],[data-state="value"],[data-qm-rate-band]')
   };
  });
  assert.equal(chart.id,id);
  pending+=chart.awaiting;
  assert.equal(chart.limit,chart.awaiting?0:12,id);
  assert.equal(chart.half,chart.awaiting?0:12,id);
  assert.equal(chart.missing,12,id);
  assert.equal(chart.values,0,id);
  if(i===0){
   assert.deepEqual(await page.locator('.qm-annual-month').allTextContents(),['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']);
   const marker=page.locator('[data-qm-threshold="limit"]').first();
   assert.equal(await marker.isVisible(),true);
   assert.equal(await marker.evaluate(node=>getComputedStyle(node).borderTopWidth),'1px');
  }
  await page.locator('[data-hub-back]').click();
 }
 assert.equal(pending,7);
 const metrics=await dialog.evaluate(node=>{
  const bounds=node.getBoundingClientRect(),footer=node.querySelector('footer').getBoundingClientRect(),body=node.querySelector('[data-hub-body]');
  return {left:bounds.left,right:bounds.right,top:bounds.top,bottom:bounds.bottom,footerBottom:footer.bottom,bodyHeight:body.clientHeight,overflow:document.documentElement.scrollWidth>innerWidth};
 });
 assert.ok(metrics.left>=0&&metrics.right<=viewport.width+1&&metrics.top>=0&&metrics.bottom<=viewport.height+1,JSON.stringify({viewport,metrics}));
 assert.ok(metrics.footerBottom<=viewport.height+1&&metrics.bodyHeight>70&&!metrics.overflow,JSON.stringify({viewport,metrics}));
 await page.locator('[data-strategic-year]').fill('2027');await page.locator('[data-strategic-year]').dispatchEvent('change');
 assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2027');
 assert.match(await page.locator('.sahmt-year-notice').textContent(),/Data futura/);
 assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-strategic-year')),true);
 await cards.first().click();
 assert.match(await page.locator('[data-strategic-period]').textContent(),/2027/);
 assert.equal(await page.locator('[data-strategic-detail]').count(),1);
 assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2027');
 assert.equal(await page.getByRole('heading',{name:'Fórmula de cálculo',exact:true}).count(),1);
 assert.equal(await page.locator('[data-qm-column]').count(),12);
 assert.equal(await page.locator('dialog[open]').count(),1);
 await page.locator('[data-hub-back]').click();
 assert.equal(await cards.count(),13);
 assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2027');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.hubItem),'0');
 assert.deepEqual(await page.evaluate(()=>window.strategic.operations),[]);
 assert.deepEqual(errors,[]);
}

test('strategic charts respect profile and folder access while inactive navigation remains available',{timeout:30000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base,{records:false});
  assert.equal(await page.locator('.management-hub-dialog').getAttribute('data-panel'),'home');
  assert.equal(await page.locator('[data-strategic-card],[data-strategic-detail]').count(),0);
  await fixture(page,base,{inactive:true,browseInactive:true,withRepository:true});
  assert.equal(await page.locator('.management-hub-dialog').getAttribute('data-panel'),'strategicIndicators');
  assert.equal(await page.locator('[data-hub-item]').count(),13);
  assert.equal(await page.locator('[data-strategic-card],[data-qm-column]').count(),0);
  await page.locator('[data-hub-item="0"]').click();
  assert.equal(await page.locator('.management-hub-dialog').getAttribute('data-panel'),'strategic-reunioes-administrativas');
  assert.equal(await page.locator('[data-strategic-detail],[data-qm-column]').count(),0);
  await page.locator('[data-hub-back]').click();
  assert.equal(await page.locator('.management-hub-dialog').getAttribute('data-panel'),'strategicIndicators');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.hubItem),'0');
  assert.deepEqual(await page.evaluate(()=>window.strategic.operations),[]);
  assert.equal(await page.evaluate(()=>window.strategic.openCount),0);
 });
});

test('monthly data entry confirms one record, preserves other indicators and retains failed drafts',{timeout:45000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const other={indicatorId:'strategic-reunioes-clinicas',year:2026,month:1,version:3,input:{mode:'COUNTS',numerator:8,denominator:10,percentage:null,notes:'Registro anterior'}};
  await fixture(page,base,{withRepository:true,rows:[other]});
  assert.equal(await page.evaluate(()=>window.strategic.openCount),0);
  await page.locator('[data-strategic-card="strategic-reunioes-administrativas"]').click();
  const entry=page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true});
  await entry.waitFor();
  const yearBounds=await page.locator('[data-strategic-year]').boundingBox(),entryBounds=await entry.boundingBox();
  assert.ok(entryBounds.y>=yearBounds.y+yearBounds.height);
  await page.locator('[data-strategic-year]').fill('2027');await page.locator('[data-strategic-year]').dispatchEvent('change');
  await entry.waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-strategic-year')),true);
  await page.locator('[data-strategic-year]').fill('2026');await page.locator('[data-strategic-year]').dispatchEvent('change');
  await entry.waitFor();
  for(const width of [320,390]){
   await page.setViewportSize({width,height:844});
   await assertYearLayout(page, entry);
   assert.ok(await entry.evaluate(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await entry.click();
  assert.equal(await page.locator('dialog[open]').count(),1);
  assert.deepEqual(await page.locator('[data-strategic-month] option').evaluateAll(nodes=>nodes.map(node=>node.value)),['10','11','12']);
  assert.equal(await page.locator('[data-strategic-indicator],[data-strategic-mode],[data-strategic-input="notes"]').count(),0);
  await page.locator('[data-strategic-month]').selectOption('12');
  await page.locator('[data-strategic-input="percentage"]').fill('30');
  await page.locator('[data-strategic-save]').click();
  await page.locator('[data-strategic-data-entry]').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.strategic.operations.length),1);
  assert.deepEqual(await page.evaluate(id=>window.strategic.rows.find(row=>row.indicatorId===id),other.indicatorId),other);
  const card=page.locator('[data-strategic-detail="strategic-reunioes-administrativas"]');
  assert.equal(await card.locator('[data-qm-column="12"]').getAttribute('data-qm-rate-band'),'green');
  assert.equal(await card.locator('[data-qm-column="12"] .qm-annual-value').textContent(),'30,00%');
  assert.match(await card.locator('[data-qm-column="12"]').getAttribute('aria-label'),/30,00%/);
  await entry.click();
  await page.locator('[data-strategic-input="percentage"]').fill('50');
  await page.evaluate(()=>{window.strategic.failWrites=true;});
  await page.locator('[data-strategic-save]').click();
  await page.getByText(/Não foi possível confirmar o salvamento/).waitFor();
  assert.equal(await page.locator('[data-strategic-input="percentage"]').inputValue(),'50');
  assert.equal(await page.evaluate(()=>window.strategic.operations.length),1);
  await page.evaluate(()=>{window.strategic.failWrites=false;});
  await page.locator('[data-strategic-save]').click();
  await page.locator('[data-strategic-data-entry]').waitFor({state:'detached'});
  assert.equal(await card.locator('[data-qm-column="12"]').getAttribute('data-qm-rate-band'),'yellow');
  assert.equal(await card.locator('[data-qm-column="12"] .qm-annual-value').textContent(),'50,00%');
  await page.locator('[data-hub-back]').click();
  await page.locator('[data-strategic-card="strategic-faturamento"]').click();
  await entry.click();
  assert.equal(await page.locator('[data-strategic-indicator]').count(),0);
  assert.deepEqual(await page.locator('[data-strategic-month] option').evaluateAll(nodes=>nodes.map(node=>node.value)),['10','11','12']);
  assert.equal(await page.locator('[data-strategic-save]').isDisabled(),false);
  assert.equal(await page.locator('[data-strategic-mode]').count(),0);
  await page.locator('[data-strategic-input="percentage"]').fill('77,5');
  await page.locator('[data-strategic-save]').click();
  await page.locator('[data-strategic-data-entry]').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.strategic.operations.at(-1).input.percentage),77.5);
  assert.equal(await page.locator('[data-strategic-detail]').count(),1);
  assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-strategic-entry')),true);
  assert.equal(await page.evaluate(()=>window.strategic.openCount),2);
  assert.equal(await page.evaluate(()=>window.strategic.operations.length),3);
  await fixture(page,base,{withRepository:true,canWrite:false,rows:[other]});
  await page.locator('[data-strategic-card="strategic-reunioes-clinicas"]').click();
  await page.locator('[data-strategic-detail="strategic-reunioes-clinicas"] [data-state="value"]').waitFor();
  assert.equal(await page.locator('[data-strategic-entry]').count(),0);
  assert.equal(await page.locator('[data-strategic-card]').count(),0);
 });
});
