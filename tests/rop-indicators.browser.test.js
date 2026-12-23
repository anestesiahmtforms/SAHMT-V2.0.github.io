import test from 'node:test';
import {assertYearLayout} from './helpers/year-picker-layout.js';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';
import {ropIndicatorAreas} from '../src/rop-indicator-catalog.js';

const engine=process.env.SAHMT_BROWSER_ENGINE==='webkit'||process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
const launchOptions={headless:true,
 ...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),
 ...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})
};
async function fixture(page,base,options={}) {
 await page.goto(base+'tests/fixtures/rop-indicators.html');
 await page.evaluate(async({base,options})=>{
  const {mountRopFixture}=await import(base+'tests/fixtures/rop-indicators-fixture.js');
  window.rop=mountRopFixture(document.querySelector('#root'),options);
 },{base,options});
}
async function preview(run) {
 const server=await createServer({configFile:false,base:'/',server:{hmr:false,watch:null,host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try{
  browser=await engine.launch(launchOptions);await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  await run({browser,origin,base});
 }finally{await browser?.close();await server.close();}
}
async function sameLineToolbar(page){
 const entry=page.locator('[data-strategic-entry]');
 await assertYearLayout(page, entry);
 assert.ok(await entry.evaluate(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}

test('ROP dashboard opens six folders before loading charts and the entry toolbar within mobile and desktop views',{timeout:60000},async()=>{
 await preview(async({browser,origin,base})=>{
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1440,height:1000}]){
   const page=await browser.newPage({viewport}),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await fixture(page,base);
   assert.equal(await page.locator('[data-hub-item]').count(),6);
   assert.equal(await page.locator('[data-rop-card]').count(),0);
   assert.equal(await page.evaluate(()=>window.rop.openCount),0);
   await page.locator('[data-hub-item="0"]').click();
   assert.equal(await page.locator('.sat-pick .sat-primary[data-rop-card]').count(),4);
   assert.equal(await page.locator('[data-qm-column]').count(),0);
   assert.equal(await page.evaluate(()=>window.rop.openCount),0);
   await page.locator('[data-rop-card]').first().click();
   await page.locator('[data-strategic-entry]').waitFor();
   assert.equal(await page.locator('[data-qm-limit-state="defined"]').count(),1);
   assert.equal(await page.locator('[data-qm-threshold="limit"]').count(),12);
   assert.equal(await page.locator('[data-qm-threshold="half"]').count(),12);
   assert.equal(await page.locator('[data-state="missing"]').count(),12);
   assert.equal(await page.locator('[data-qm-rate-band],[data-state="zero"],[data-state="value"]').count(),0);
   assert.ok((await page.locator('.qm-annual-track i').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).display))).every(display=>display==='none'));
   assert.deepEqual(await page.locator('[data-rop-detail]').locator('.qm-annual-month').allTextContents(),['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']);
   await sameLineToolbar(page);
   const bounds=await page.locator('dialog').boundingBox(),footer=await page.locator('.management-hub-footer').boundingBox();
   assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1);
   assert.ok(footer.y+footer.height<=viewport.height+1);
   const marker=page.locator('[data-qm-threshold="limit"]').first();await marker.scrollIntoViewIfNeeded();
   assert.equal(await marker.isVisible(),true);
   assert.equal(await marker.evaluate(node=>getComputedStyle(node).borderTopWidth),'1px');
   await page.locator('[data-strategic-year]').fill('2000');await page.locator('[data-strategic-year]').dispatchEvent('change');await page.locator('[data-strategic-entry]').waitFor();
   assert.match(await page.locator('[data-strategic-period]').textContent(),/2000/);
   assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-strategic-year')),true);
   assert.deepEqual(await page.evaluate(()=>window.rop.operations),[]);
   assert.deepEqual(errors,[]);await page.close();
  }
 });
});

test('six ROP areas and direct indicator access preserve the year, return destination and focus',{timeout:60000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base);
  await page.locator('[data-strategic-year]').fill('2025');await page.locator('[data-strategic-year]').dispatchEvent('change');
  assert.match(await page.locator('.sahmt-year-notice').textContent(),/Data passada/);
  assert.equal(await page.evaluate(()=>window.rop.openCount),0);
  for(const [index,area] of ropIndicatorAreas.entries()){
   await page.locator(`[data-hub-item="${index}"]`).click();
   assert.equal(await page.locator('dialog').getAttribute('data-panel'),'rop-area-'+area.id);
   assert.equal(await page.locator('[data-rop-card]').count(),area.items.length);
   assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2025');
   assert.equal(await page.locator('[data-qm-column]').count(),0);
   const id=area.items[0][0];
   await page.locator(`[data-indicator-open="rop-${id}"]`).click();
   assert.equal(await page.locator('[data-rop-detail]').getAttribute('data-rop-detail'),id);
   assert.equal(await page.locator('[data-qm-column]').count(),12);
   assert.equal(await page.getByRole('heading',{name:'Fórmula de cálculo',exact:true}).count(),1);
   await page.locator('.qm-benchmark-details').getByText('Referência e critério',{exact:true}).click();
   assert.ok(await page.locator('.qm-benchmark-details a').count()>0);
   await sameLineToolbar(page);
   await page.locator('[data-hub-back]').click();
   assert.equal(await page.locator('dialog').getAttribute('data-panel'),'rop-area-'+area.id);
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.indicatorOpen),'rop-'+id);
   await page.locator('[data-hub-back]').click();
   assert.equal(await page.locator('dialog').getAttribute('data-panel'),'ropIndicators');
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.hubItem),String(index));
  }
  assert.equal(await page.locator('[data-indicator-open]').count(),0);
  assert.equal(await page.locator('[data-strategic-year]').inputValue(),'2025');
  assert.equal(await page.locator('dialog[open]').count(),1);
  assert.deepEqual(await page.evaluate(()=>window.rop.operations),[]);assert.deepEqual(errors,[]);
 });
});

test('ROP monthly entry edits legacy data, preserves other records and confirms rates before repainting charts',{timeout:60000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const other={indicatorId:'gestao-incidentes',year:2025,month:3,version:3,input:{mode:'COUNTS',numerator:8,denominator:10,percentage:null,notes:'Outro registro'}};
  await fixture(page,base,{initialPanel:'rop-responsabilizacao-qualidade',rows:[other],legacy:[{indicatorId:'responsabilizacao-qualidade',period:'2025-03',data:{version:4,evaluated:10,compliant:8,notes:'Histórico'}}]});
  const entry=page.locator('[data-strategic-entry]');await entry.waitFor();
  await page.locator('[data-strategic-year]').fill('2025');await page.locator('[data-strategic-year]').dispatchEvent('change');await entry.waitFor();await entry.click();
  await page.locator('[data-strategic-month]').selectOption('3');
  assert.equal(await page.locator('[data-strategic-input="numerator"]').inputValue(),'8');
  assert.equal(await page.locator('[data-strategic-input="denominator"]').inputValue(),'10');
  await page.locator('[data-strategic-input="numerator"]').fill('10');await page.locator('[data-strategic-save]').click();
  await page.locator('[data-strategic-data-entry]').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.rop.operations[0].baseVersion),4);
  assert.deepEqual(await page.evaluate(id=>window.rop.rows.find(row=>row.indicatorId===id),other.indicatorId),other);
  const column=page.locator('[data-rop-detail="responsabilizacao-qualidade"] [data-qm-column="3"]');
  assert.equal(await column.getAttribute('data-qm-rate-band'),'yellow');
  assert.equal(await column.locator('.qm-annual-value').textContent(),'100,00%');
  assert.match(await column.getAttribute('aria-label'),/Contagens informadas/);
  await entry.click();await page.locator('[data-strategic-mode]').selectOption('RATE');
  await page.locator('[data-strategic-input="percentage"]').fill('40');
  await page.evaluate(()=>{window.rop.unconfirmedWrites=true;});await page.locator('[data-strategic-save]').click();
  await page.getByText(/Gravação enviada; não foi possível confirmar/).waitFor();
  assert.equal(await page.locator('[data-strategic-input="percentage"]').inputValue(),'40');
  assert.equal(await page.locator('[data-strategic-data-entry]').count(),1);
  await page.locator('[data-strategic-entry-reload]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-strategic-save]').disabled);
  assert.equal(await page.locator('[data-strategic-input="percentage"]').inputValue(),'40');
  await page.locator('[data-hub-back]').click();
  assert.equal(await column.getAttribute('data-qm-rate-band'),'green');
  assert.equal(await column.locator('.qm-annual-value').textContent(),'40,00%');
  assert.equal(await page.evaluate(()=>window.rop.operations.length),2);
  assert.equal(await page.evaluate(()=>document.activeElement.hasAttribute('data-strategic-entry')),true);
  await page.evaluate(()=>{window.rop.unconfirmedWrites=false;});await entry.click();
  await page.locator('[data-strategic-month]').selectOption('4');
  await page.locator('[data-strategic-input="numerator"]').fill('0');
  await page.locator('[data-strategic-input="denominator"]').fill('0');await page.locator('[data-strategic-save]').click();
  await page.locator('[data-strategic-data-entry]').waitFor({state:'detached'});
  const noBase=page.locator('[data-rop-detail="responsabilizacao-qualidade"] [data-qm-column="4"]');
  assert.match(await noBase.getAttribute('aria-label'),/Sem base de cálculo/);
  assert.equal(await noBase.getAttribute('data-qm-rate-band'),null);
  assert.equal(await page.evaluate(()=>window.rop.openCount),1);
 });
});

test('ROP profile, inactive-folder and read-only gates prevent unintended data access or writes',{timeout:30000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base,{records:false});
  assert.equal(await page.locator('dialog').getAttribute('data-panel'),'home');
  assert.equal(await page.locator('[data-rop-card],[data-rop-detail]').count(),0);
  assert.equal(await page.evaluate(()=>window.rop.openCount),0);
  await fixture(page,base,{inactive:true,browseInactive:true});
  assert.equal(await page.locator('[data-rop-card]').count(),0);
  await page.locator('[data-hub-item="0"]').click();await page.locator('[data-hub-item="0"]').click();
  assert.equal(await page.locator('dialog').getAttribute('data-panel'),'rop-responsabilizacao-qualidade');
  assert.equal(await page.locator('[data-rop-detail],[data-qm-column]').count(),0);
  assert.equal(await page.evaluate(()=>window.rop.openCount),0);
  await page.locator('[data-hub-back]').click();
  assert.equal(await page.locator('dialog').getAttribute('data-panel'),'rop-area-cultura');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.hubItem),'0');
  await fixture(page,base,{initialPanel:'rop-responsabilizacao-qualidade',canWrite:false});await page.getByText(/Acesso somente para consulta/).waitFor();
  assert.equal(await page.locator('[data-rop-detail]').count(),1);
  assert.equal(await page.locator('[data-strategic-entry]').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.rop.operations),[]);
 });
});
