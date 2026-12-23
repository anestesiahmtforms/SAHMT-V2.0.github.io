import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {buildCalendar} from '../src/indicator-calendar.js';

for(const engine of [chromium,webkit])test('Planejamento administrativo no '+engine.name(),async t=>{
 const browser=await engine.launch({headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:800}});
 page.setDefaultTimeout(6000);
 await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
 const css=['src/styles.css','src/indicator-planning.css'].map(path=>readFileSync(path,'utf8')).join('\n');
 const calls=[],errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 let enabled=false;
 const cycles=buildCalendar(2027).map(x=>({...x,target:65,expected:null,measurement:null,priority:'Alta',source:x.id.replace('2027','2026'),baseline:40,reason:'Conferir dimensão',finding:'Exemplo'}));
 await page.exposeFunction('service',async(action,input)=>{
  calls.push(action);
  if(action.endsWith('toggle'))enabled=input.enabled;
  if(action.endsWith('update'))Object.assign(cycles.find(c=>c.id===input.id),input);
  const review={summary:'Proposta da IA',priorities:'Prioridades',attention:'Atenção',balance:'Equilíbrio'};
  if(action.endsWith('review'))return {...review,number:2};
  if(action.endsWith('document'))return {year:input.year,version:1,owner:'Gestor',number:input.number,cycles,review};
  return {version:1,enabled,...(input.year?{plan:{year:input.year,owner:'Gestor',version:1,summary:'Resumo',cycles},today:'2026-12-22',live:cycles.map(()=>({published:false})),prompt:'Instrução'}:{})};
 });
 await page.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>'+css+'</style><div class="app-shell"><main></main></div><script type="module">import {mountIndicatorPlanning} from "/src/indicator-planning.js";const dispose=mountIndicatorPlanning(document.querySelector("main"),{request:window.service,current:()=>true,exit:()=>dispose()});</script></html>'});
  if(['/src/indicator-planning.js','/src/indicator-calendar.js','/src/indicator-documents.js','/src/year-picker.js'].includes(path))
   return route.fulfill({contentType:'text/javascript',body:readFileSync(path.slice(1))});
  return route.abort();
 });
 await page.goto('https://test.invalid/');
 await page.locator('[data-op=next]').waitFor();
 assert.equal(await page.locator('[data-year]').inputValue(),'2026');
 assert.deepEqual(calls,['satisfaction.plan.status']);
 await page.locator('[data-op=next]').click();
 await page.getByText('Plano anual de 2027').waitFor();
 assert.match(await page.locator('.sahmt-year-notice').innerText(),/Data futura.*2026/);
 assert.equal(await page.locator('form').count(),0);
 await page.locator('[data-op=toggle]').click();
 await page.locator('form').first().waitFor({state:'attached'});
 await page.locator('details').filter({has:page.locator('[data-cycle="0"]')}).locator('summary').first().click();
 assert.ok(await page.locator('dialog').evaluate(d=>{
  const b=d.getBoundingClientRect(),s=d.querySelector('.sahmt-banner-body');
  return Math.abs(b.x+b.width/2-innerWidth/2)<2&&Math.abs(b.y+b.height/2-innerHeight/2)<2&&s.scrollWidth<=s.clientWidth+1;
 }));
 await page.locator('input[name=target]').first().fill('80');
 await page.locator('form button').first().click();
 await page.getByText('Planejamento salvo.').waitFor();
 assert.equal(cycles[0].target,80);
 await page.locator('[data-op=review]').click();
 await page.getByText(/Proposta da IA/).waitFor();
 await page.locator('[data-document=calendar]:not([data-print])').click();
 assert.match(await page.locator('.ip-paper').innerText(),/Calendário anual · 2027/);
 assert.equal(await page.locator('.ip-paper section').count(),5);
 await page.locator('[data-back]').click();
 await page.locator('[data-document=review]:not([data-print])').click();
 await page.locator('[data-number="1"]').click();
 await page.getByText('Parecer da revisão com IA nº 1 · 2027').waitFor();
 assert.match(await page.locator('.ip-paper').innerText(),/Calendário analisado/);
 assert.ok(await page.locator('.sahmt-banner-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.locator('[data-back]').click();
 await page.evaluate(()=>{
   const append=document.body.append.bind(document.body);
   window.printed=[];
   document.body.append=el=>{
     append(el);
     if(el.tagName==='IFRAME')el.contentWindow.print=()=>{window.printed.push(el.contentDocument.body.textContent);};
   };
 });
 await page.locator('[data-document=calendar][data-print]').click();
 await page.locator('[data-document=review][data-print]').click();
 await page.waitForFunction(()=>window.printed.length===2);
 const [dates,review]=await page.evaluate(()=>window.printed);
 assert.match(dates,/Calendário anual · 2027/);
 assert.doesNotMatch(dates,/Proposta da IA|Salvar planejamento/);
 assert.match(review,/Parecer da revisão com IA nº 2 · 2027/);
 assert.match(review,/Proposta da IA/);
 await page.locator('[data-back]').click();
 assert.equal(await page.locator('dialog').count(),0);
 assert.deepEqual(errors,[]);
});
