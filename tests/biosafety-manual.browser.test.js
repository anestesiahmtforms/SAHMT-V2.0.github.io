import test from 'node:test';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const base=process.env.VACCINATION_PREVIEW_URL||'http://127.0.0.1:5178/tests/fixtures/vaccination-preview.html';
async function run(fn){const browser=await chromium.launch({headless:true,channel:process.env.SAHMT_TEST_BROWSER_CHANNEL||'msedge'});try{await fn(browser);}finally{await browser.close();}}
test('the standalone manual in Gestão de Pessoas opens directly and returns to its area',()=>run(async browser=>{
 const page=await browser.newPage();await page.goto(base+'?entry&manualOnly');
 const manual=page.getByRole('button',{name:'MANUAL DE BIOSSEGURANÇA - HMT',exact:true});
 await manual.click();
 await page.frameLocator('iframe').getByRole('heading',{name:'Manual de demonstração',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'MEU HISTÓRICO VACINAL'}).count(),0);
 await page.getByRole('button',{name:'VOLTAR PARA GESTÃO DE PESSOAS',exact:true}).click();
 await page.getByText('Atividades de Gestão de Pessoas preservadas',{exact:true}).waitFor();
}));

async function menu(page,query=''){await page.goto(base+'?entry'+query);await page.getByRole('button',{name:'BIOSSEGURANÇA',exact:true}).click();}
test('manual button is above both histories, has an icon and opens an isolated HTML reader with one-level back',()=>run(async browser=>{
 const page=await browser.newPage();
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});await menu(page);const manual=page.getByRole('button',{name:'MANUAL DE BIOSSEGURANÇA - HMT',exact:true});
  const a=await manual.boundingBox(),b=await page.getByRole('button',{name:'MEU HISTÓRICO VACINAL',exact:true}).boundingBox();assert.ok(a.y+a.height<=b.y);assert.equal(await manual.locator('svg').count(),1);assert.equal(await page.evaluate(()=>window.manualRequests||0),0);
  await manual.click();await page.frameLocator('iframe').getByRole('heading',{name:'Manual de demonstração',exact:true}).waitFor();await page.frameLocator('iframe').getByRole('link',{name:'Ir à referência',exact:true}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Referência',exact:true}).waitFor();assert.equal(await page.locator('iframe').getAttribute('sandbox'),'');assert.equal(await page.locator('iframe').getAttribute('referrerpolicy'),'no-referrer');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'VOLTAR PARA BIOSSEGURANÇA',exact:true}).click();assert.equal(await page.locator('iframe').count(),0);await page.getByRole('button',{name:'MEU HISTÓRICO DOSIMETRIA',exact:true}).waitFor();
 }
}));
test('session change removes the complete manual and denied access never mounts an iframe',()=>run(async browser=>{
 const page=await browser.newPage();await menu(page);await page.getByRole('button',{name:'MANUAL DE BIOSSEGURANÇA - HMT',exact:true}).click();await page.frameLocator('iframe').getByRole('heading',{name:'Manual de demonstração',exact:true}).waitFor();await page.evaluate(()=>window.invalidate());await page.getByText('Sua sessão mudou. Entre novamente para consultar o manual.',{exact:true}).waitFor();assert.equal(await page.locator('iframe').count(),0);
 await menu(page,'&manualDenied');await page.getByRole('button',{name:'MANUAL DE BIOSSEGURANÇA - HMT',exact:true}).click();await page.getByText('Sua sessão mudou. Entre novamente para consultar o manual.',{exact:true}).waitFor();assert.equal(await page.locator('iframe').count(),0);
}));
test('Gestão de Pessoas abre o menu compacto com Desempenho Funcional primeiro e mantém o Manual',()=>run(async browser=>{
 const page=await browser.newPage();
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:800});
  await page.goto(base+'?peopleActivities');
  const launcher=page.getByRole('button',{name:'NOVA ATIVIDADE',exact:true});
  const menu=page.getByRole('navigation',{name:'Atividades de Gestão de Pessoas'});
  const banner=page.getByRole('dialog',{name:'GESTÃO DE PESSOAS'});
  assert.equal(await launcher.getAttribute('aria-expanded'),'false');
  assert.equal(await menu.isVisible(),false);
  await launcher.click();
  assert.equal(await launcher.getAttribute('aria-expanded'),'true');
  assert.deepEqual(await menu.locator('a,button').allTextContents(),
   ['DESEMPENHO FUNCIONAL','MANUAL DE BIOSSEGURANÇA - HMT','ATIVIDADES DA ÁREA']);
  assert.equal(await menu.getByRole('link').getAttribute('href'),'#/functional-evaluation/gestao');
  const box=await banner.boundingBox();
  assert.ok(box.height<325);
  assert.ok(Math.abs(box.x+box.width/2-width/2)<2);
  assert.ok(Math.abs(box.y+box.height/2-400)<2);
  assert.equal(await page.getByText('Formulário existente').isVisible(),false);
 }
 await menuClick(page,'MANUAL DE BIOSSEGURANÇA - HMT');
 await page.frameLocator('iframe').getByRole('heading',{name:'Manual de demonstração',exact:true}).waitFor();
 await page.getByRole('button',{name:'VOLTAR PARA GESTÃO DE PESSOAS',exact:true}).click();
 await menuClick(page,'ATIVIDADES DA ÁREA');
 await page.getByText('Atividades de Gestão de Pessoas preservadas',{exact:true}).waitFor();
 await page.goto(base+'?peopleActivities&regular');
 await page.getByRole('button',{name:'NOVA ATIVIDADE',exact:true}).click();
 assert.equal(await page.getByRole('link',{name:'DESEMPENHO FUNCIONAL',exact:true}).count(),0);
 await page.getByRole('button',{name:'MANUAL DE BIOSSEGURANÇA - HMT',exact:true}).waitFor();
}));

function menuClick(page,name){
 return page.getByRole('navigation',{name:'Atividades de Gestão de Pessoas'}).getByRole('button',{name,exact:true}).click();
}
