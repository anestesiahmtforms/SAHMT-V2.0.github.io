import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {monthlyMean} from '../src/quarterly-months.js';
import {quarterFigures} from '../src/quarterly-figures.js';
import {quarterlyRates} from '../src/quarterly-source.js';
import {quarterFor,quarterlyIndicators,quarterlyDisplayFamily,quarterlyAccessPath} from '../src/quarterly-catalog.js';

test('Média mensal simples exige os três percentuais mesmo com volumes diferentes',()=>{
  assert.equal(new Set(quarterlyIndicators.map(i=>i.id)).size,59);
  for(const id of ['pesquisa-cultura-qualidade-seguranca','pesquisa-politica-comunicacao']){
    const item=quarterlyIndicators.find(entry=>entry.id===id);
    assert.equal(item.family,'others');
    assert.equal(quarterlyDisplayFamily(item),'quality');
    assert.equal(item.path,'indicadores/satisfacao-cliente');
  }
  assert.equal(quarterlyAccessPath(quarterFor('tri-2026-1-strategic-faturamento')),'registros/estrategicos');
  const item=quarterFor('tri-2026-1-narcoticos');
  const rows=[1,2,3].map((month,i)=>({month,year:2026,indicatorId:item.id,result:{ratio:i ? .75 : .5,N:i?3:1,D:i?4:2}}));
  assert.deepEqual(quarterlyRates(item,rows),[50,75,75,66.666667,null]);
  rows[0].result.D=null;
  assert.equal(quarterlyRates(item,rows)[3],66.666667);
  assert.deepEqual(quarterlyRates(item,rows.slice(1)),[null,75,75,null,null]);
});

for(const browserType of [chromium,webkit])test('Rascunho trimestral e participação no '+browserType.name(),async t=>{
 const {outputFiles}=await build({stdin:{contents:"import {openQuarterly,openRequiredQuarter} from './src/quarterly-ui.js';import {quarterPhase} from './communication/phase-one.js';Object.assign(window,{openQuarterly,openRequiredQuarter,quarterPhase});",resolveDir:process.cwd()},
  bundle:true,write:false,external:['./quarterly-source.js'],format:'iife',define:{'import.meta.env':'{}'},loader:{'.css':'empty'}});
 const browser=await browserType.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:browserType===webkit?{width:360,height:640}:{width:1280,height:800}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
 await page.route('https://test.local/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><div class="app-shell"><main></main></div>'}));
 await page.goto('https://test.local/');
 for(const file of ['styles','satisfaction','indicator-planning'])await page.addStyleTag({content:readFileSync('src/'+file+'.css','utf8')});
 await page.addScriptTag({content:outputFiles[0].text});
 const period='tri-2026-2-QM01';
 const sent=[];
 await page.exposeFunction('send',async(action,input)=>{
  sent.push([action,input]);
  if(action.endsWith('phaseStatus'))return {items:[1,2,3,4,5].map(n=>({id:'tri-2026-2-QM0'+n,completed:n===1}))};
  if(action.endsWith('list'))return {available:[period]};
  if(action.endsWith('inspect'))return {draft:null};
  if(action.endsWith('draft'))return {draft:{values:input.values,provisional:true,version:1,diagnosis:'Conferir resultados.',items:Array.from({length:4},(_,i)=>({prompt:'Pergunta '+i,options:['A','B','C','D'],correct:1,explanation:'Base'}))}};
  return {period,version:1,blocks:[{type:'title',text:'Análise trimestral'},{type:'h2',text:'Resultados'},{type:'p',text:'Avaliação'}],
    manage:false,comments:[],actions:[],released:false,cycle:{closed:false},phaseI:{total:4,points:0,next:{id:'q',prompt:'Como mudou o resultado?',options:['A','B','C','D']},feedback:[]}};
 });
 const start=admin=>page.evaluate(admin=>window.stopQuarter=window.openQuarterly(document.querySelector('main'),{admin,current:()=>true,uid:'user',request:window.send}),admin);
 await start(true);
 await page.locator('[data-family]').selectOption('rops');
 assert.equal(await page.locator('[data-area] option').count(),6);
 assert.equal(await page.locator('.sat-dialog .sat-pick .sat-primary[data-action=choose]').count(),4);
 await page.locator('[data-area]').selectOption('medicamentos');
 assert.equal(await page.locator('[data-id=narcoticos]').count(),1);
 await page.locator('[data-family]').selectOption('strategy');
 assert.equal(await page.locator('.sat-dialog .sat-pick .sat-primary[data-action=choose]').count(),13);
 assert.ok(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.locator('[data-action=choose]').first().click();
 await page.getByRole('button',{name:'Enviar arquivo e gerar a Fase I'}).waitFor();
 assert.equal(await page.locator('[data-action=draft]').count(),0);
 assert.equal(await page.locator('[data-catalog]').isVisible(),false);
 await page.locator('[data-return]').click();
 assert.equal(await page.locator('.sat-dialog .sat-pick .sat-primary').count(),13);
 assert.equal(await page.locator('[data-area]').count(),0);
 await page.locator('[data-family]').selectOption('qmentum');
 const choose=()=>page.locator('[data-id=QM01]').click();
 await page.locator('[data-q]').selectOption('4');
 await page.getByText(/4º trimestre de 2026 inativo/).waitFor();
 assert.equal(await page.locator('[data-id=QM01]').count(),0);
 await page.locator('[data-q]').selectOption('2');
 await choose();
 await page.locator('[data-analysis] input[type=number]').first().fill('0');
 await page.locator('[data-action=draft]').click();
 await page.getByText('Conferir resultados.').waitFor();
 assert.equal(sent.at(-1)[1].period,period);
 assert.equal(sent.at(-1)[1].values[0],0);
 assert.equal(await page.locator('[data-analysis] details').count(),4);
 assert.ok(await page.locator('.sahmt-banner-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.evaluate(()=>window.stopQuarter());
 await page.evaluate(()=>window.stopQuarter=window.openQuarterly(document.querySelector('main'),{
  uid:'adm',admin:true,current:()=>true,request:window.send,year:2026,family:'strategy',id:'strategic-faturamento',quarter:2,
  direct:true,restrictFamily:true,source:{values:[0,50,100,50,null],provisional:false}}));
 await page.locator('[data-action=draft]').waitFor();
 assert.match(await page.locator('[data-analysis]').textContent(),/Média mensal50%/);
 assert.equal(await page.locator('[data-analysis] input').count(),0);
 assert.equal(await page.locator('[data-action=toggle]').count(),0);
 await page.locator('[data-action=draft]').click();
 await page.locator('[data-action=toggle]').waitFor();
 assert.deepEqual(sent.at(-1)[1].values,[0,50,100,50,null]);
 await page.locator('[data-return]').click();
 await page.evaluate(()=>window.stopQuarter=window.openQuarterly(document.querySelector('main'),{
  uid:'member',current:()=>true,request:async a=>({available:['tri-2026-2-narcoticos']}),family:'rops',restrictFamily:true}));
 assert.equal(await page.locator('[data-action=area]').count(),6);
 assert.equal(await page.locator('input,select').count(),0);
 await page.locator('[data-folder=medicamentos]').click();
 assert.equal(await page.locator('[data-id=narcoticos]').count(),1);
 await page.locator('[data-id=narcoticos]').click();
 assert.equal(await page.locator('[data-mandatory-quarter]').count(),4);
 await page.locator('[data-mandatory-quarter="2"]:enabled').waitFor();
 assert.equal(await page.locator('[data-mandatory-quarter]:enabled').count(),1);
 assert.equal(await page.locator('[data-action=draft]').count(),0);
 await page.locator('[data-return]').click();
 await page.locator('[data-return]').click();
 assert.equal(await page.locator('[data-action=area]').count(),6);
 await page.locator('[data-return]').click();
 await start(false);
 await choose();
 await page.locator('.sat-phase').first().waitFor();
 assert.equal(await page.locator('.sat-phase').last().isDisabled(),true);
 assert.match(await page.locator('#sat-edition').innerText(),/2º trimestre de 2026/i);
 await page.locator('.sat-phase').first().click();
 assert.deepEqual(errors,[]);
 await page.getByText('Como mudou o resultado?').waitFor();
 await page.locator('.sat-footer').getByRole('button',{name:'Voltar'}).click();
 await page.locator('.sat-footer').getByRole('button',{name:'Voltar'}).click();
 assert.equal(await page.locator('.sat-dialog').count(),0);
 assert.equal(await page.locator('[data-action=toggle]').count(),0);
 await page.evaluate(()=>window.stopQuarter());
 await page.evaluate(()=>{
   const id='phase1-qmentum-2026-2-1f';
   window.stopQuarter=window.openRequiredQuarter(document.querySelector('main'),{uid:'member',current:()=>true,
     link:{id,group:window.quarterPhase(id)},request:window.send,exit:()=>{}});
 });
 await page.getByText('1 de 5 indicadores concluídos').waitFor();
 assert.equal(await page.locator('dialog .sat-completed').count(),1);
 const available=page.locator('.ip-required .sat-phase');
 let count=0;
 for(let i=0;i<5;i++){
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
   assert.ok(await page.locator('.ip-required .sahmt-banner-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
   assert.ok(await available.evaluateAll(items=>items.every(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1)));
   count+=await available.count();
   if(!await page.getByRole('button',{name:'Próximos'}).isEnabled())break;
   await page.getByRole('button',{name:'Próximos'}).click();
 }
 assert.equal(count,5);
 await available.last().click();
 await page.locator('.sat-dialog .sat-phase').first().waitFor();
 assert.equal(sent.at(-1)[1].period,'tri-2026-2-QM05');
 await page.locator('.sat-footer').getByRole('button',{name:'Voltar'}).click();
 await page.getByText('1 de 5 indicadores concluídos').waitFor();
 assert.equal(sent.at(-1)[0],'satisfaction.phaseStatus');
 await page.getByRole('button',{name:'Voltar'}).click();
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.deepEqual(errors,[]);
});

test('a média anual considera os doze meses e mantém o histórico semestral',()=>{
 const annual=quarterFor('ano-2026-mapa-de-risco');
 const values=[0,0,0,100,100,100,100,100,100,100,100,100];
 assert.equal(monthlyMean(values),75);
 assert.equal(monthlyMean(values.slice(0,6)),50);
 assert.equal(monthlyMean([...values.slice(0,11),null]),null);
 assert.ok(quarterFigures(annual,values).some(b=>b.rows?.some(r=>r.label==='Ano 2026'&&r.value===75)));
 assert.equal(quarterFor('sem-2026-2-mapa-de-risco').legacyPeriod,true);
});
