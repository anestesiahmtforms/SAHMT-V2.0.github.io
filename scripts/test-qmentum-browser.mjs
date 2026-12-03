import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {QMENTUM_INDICATORS} from '../src/qmentum-catalog.js';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const base=process.env.QMENTUM_PREVIEW_URL||'http://127.0.0.1:5184/SAHMT-V2.0.github.io/tests/fixtures/qmentum-preview.html';
const url=new URL(base);assert.ok(['127.0.0.1','localhost'].includes(url.hostname),'Local preview only');
await mkdir('.local-preview/qmentum',{recursive:true});
const engine=process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true,...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})});let checks=0;
try {
 for(const [label,width,height] of [['mobile',390,844],['tablet',768,1024],['desktop',1440,1000],['compact',320,568]]){
  const context=await browser.newContext({viewport:{width,height}});await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);await page.waitForSelector('html[data-qmentum-ready="true"]');
  assert.equal(await page.locator('.qm-indicator').count(),18);assert.ok(await page.locator('[data-qm-column]').count()>0);checks+=2;
  const layout=await page.evaluate(()=>({scroll:document.documentElement.scrollHeight,viewport:innerHeight,horizontal:document.documentElement.scrollWidth>innerWidth,home:document.querySelector('.qm-home-button').getBoundingClientRect().bottom,panel:document.querySelector('.qm-grid').clientHeight}));
  assert.ok(layout.scroll<=height+1,`${label}: page must not scroll`);assert.equal(layout.horizontal,false);assert.ok(layout.home<=height&&layout.panel>40);checks+=3;
  await page.screenshot({path:`.local-preview/qmentum/${label}-page.png`});
  await page.locator('[data-qm-indicator="QM18"]').scrollIntoViewIfNeeded();const scroll=await page.locator('.qm-grid').evaluate(n=>n.scrollTop);await page.locator('[data-qm-indicator="QM18"]').click();
  const quarterBanner=page.getByRole('dialog',{name:/^Análises trimestrais /});
  await quarterBanner.waitFor();
  const bounds=await quarterBanner.boundingBox();assert.ok(bounds.y>=0&&bounds.x>=0&&bounds.y+bounds.height<=height+1&&bounds.x+bounds.width<=width+1);checks++;
  assert.equal(await quarterBanner.locator('[data-qm-quarter]').count(),4);checks++;
  await page.screenshot({path:`.local-preview/qmentum/${label}-modal.png`});
  await page.locator('[data-qm-close]').click();assert.ok(Math.abs(await page.locator('.qm-grid').evaluate(n=>n.scrollTop)-scroll)<2);assert.equal(await page.evaluate(()=>document.activeElement.dataset.qmIndicator),'QM18');checks+=2;
  const entryMonth=await page.evaluate(()=>window.qmentumPreview.month);
  const openEntry=async()=>{
   await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
   await page.locator('[data-entry-month]').selectOption(String(entryMonth));
   await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  };
  const closeEntry=async()=>{for(let i=0;i<2;i++)await page.locator('[data-qm-close]').click();};
  await openEntry();
  const header=page.locator('dialog .qm-dialog__header');
  assert.equal(await header.locator('small').count(),0);
  assert.equal(await header.locator('h3').evaluate(node=>getComputedStyle(node).textAlign),'center');
  assert.equal(await page.locator('dialog input[type="date"], dialog select').count(),0);
  assert.doesNotMatch(await page.locator('dialog').innerText(),/Um registro por unidade|Origem:|DATA \/ COMPETÊNCIA/);
  for(const {name,numerator} of QMENTUM_INDICATORS){
   assert.equal(await page.getByRole('spinbutton',{name,exact:true}).getAttribute('data-count'),numerator);
  }
  checks+=4+QMENTUM_INDICATORS.length;
  assert.deepEqual(await page.locator('[data-count]').evaluateAll(nodes=>nodes.map(node=>node.dataset.count)),[
   'surgical','anestheticProcedures','diabetes','toxicity','sedation','general','regional','spinal','epidural','local','support',
   ...QMENTUM_INDICATORS.map(({numerator})=>numerator)
  ]);
  assert.equal(await page.getByRole('heading',{name:'Técnicas anestésicas aplicadas'}).evaluate(node=>getComputedStyle(node).textAlign),'center');
  assert.equal(await page.getByRole('heading',{name:'Indicadores',exact:true}).count(),1);
  assert.doesNotMatch(await page.locator('dialog').innerText(),/Salvar rascunho no FC|Fonte, justificativa ou exceções|Condições para fechamento/);
  const procedures=page.getByRole('spinbutton',{name:'Procedimentos cirúrgicos',exact:true});
  const background=()=>procedures.evaluate(node=>getComputedStyle(node).backgroundColor);
  assert.equal(await background(),'rgb(255, 240, 239)');
  await procedures.fill('0');assert.equal(await background(),'rgb(233, 246, 237)');
  await procedures.clear();assert.equal(await procedures.getAttribute('data-filled'),'false');
  await procedures.fill('100');
  await page.locator('[data-count="safeSurgeryCompliant"]').fill('98');
  const original=await header.locator('h3').innerText();
  await page.locator('dialog [data-qm-close]').click();
  await page.getByText(/Competência salva no FC/).waitFor();
  assert.equal(await page.evaluate(()=>window.qmentumPreview.rows.length),1);checks+=8;
  await page.locator('[data-qm-close]').click();await openEntry();
  assert.equal(await page.locator('[data-count="safeSurgeryCompliant"]').inputValue(),'98');
  assert.equal(await header.locator('h3').innerText(),original);checks+=2;
  await page.locator('[data-count="general"]').fill('15');await closeEntry();await openEntry();
  assert.equal(await page.locator('[data-count="general"]').inputValue(),'15');checks++;
  await page.setViewportSize({width,height:Math.max(380,Math.round(height*.6))});const small=await page.locator('[data-qm-close]').boundingBox();assert.ok(small.y+small.height<=Math.max(380,Math.round(height*.6))+1);checks++;
  assert.equal(await page.locator('.qm-references').count(),0);checks++;
  const lines=await page.evaluate(()=>{const el=document.createElement('section');el.className='qm-ai-analysis';const text=('Dados agregados exigem revisão institucional e acompanhamento pela coordenação clínica. ').repeat(4).slice(0,340);el.innerHTML='<p></p><p></p>';el.querySelectorAll('p').forEach(p=>p.textContent=text);document.querySelector('.qm-dialog__body').append(el);return [...el.querySelectorAll('p')].map(p=>Math.round(p.getBoundingClientRect().height/parseFloat(getComputedStyle(p).lineHeight)));});
  assert.ok(lines.every(n=>n<=15),label+': AI paragraphs exceed 15 standard lines');checks++;
  await closeEntry();
  await page.locator('[data-qm-indicator="QM01"]').click();await page.getByRole('button',{name:/^1º TRIMESTRE \d{4}$/}).click();
  await page.getByRole('button',{name:'RESULTADO FINAL',exact:true}).click();
  await page.getByText(/1º trimestre ·/).waitFor();assert.equal(await page.locator('dialog[open]').count(),1);checks++;
  await page.locator('[data-qm-close]').click();await page.getByRole('button',{name:'RESULTADO FINAL',exact:true}).waitFor();
  await page.locator('[data-qm-close]').click();await quarterBanner.waitFor();checks++;
  await page.locator('[data-qm-close]').click();
  await page.evaluate(()=>window.qmentumPreview.enableParticipation());
  await page.locator('#qm-year').selectOption('2026');
  await page.locator('[data-qm-indicator="QM01"]').click();await page.getByRole('button',{name:'1º TRIMESTRE 2026',exact:true}).click();
  await page.getByRole('button',{name:'RESULTADO FINAL',exact:true}).click();
  await page.waitForSelector('[data-qm-action="ack-analysis"]');
  await page.locator('[data-qm-action="ack-analysis"]').click();await page.waitForFunction(()=>document.querySelector('.qm-participation')?.textContent.includes('confirmada · 1 ponto'));assert.equal(await page.locator('[data-qm-action="ack-analysis"]').count(),0);checks++;
  await page.locator('[data-qm-suggestion]').fill('Sugestão local sintética de melhoria.');await page.locator('[data-qm-action="suggest-analysis"]').click();await page.waitForFunction(()=>document.querySelector('.qm-participation')?.textContent.includes('aguardando aprovação'));assert.equal(await page.locator('[data-qm-action="suggest-analysis"]').count(),0);checks++;
  await page.locator('[data-review-reason]').fill('Sugestão sintética aprovada após avaliação.');await page.locator('[data-qm-action="approve"]').click();await page.waitForFunction(()=>!document.querySelector('[data-qm-action="approve"]'));checks++;
  assert.equal(await page.locator('dialog[open]').count(),1);checks++;
  assert.deepEqual(errors,[]);checks++;await context.close();
 }
 console.log(JSON.stringify({code:'QMENTUM_BROWSER_LOCAL_OK',checks,viewports:4,externalRequests:0}));
} finally {await browser.close();}
