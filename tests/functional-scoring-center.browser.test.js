import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('a Central apresenta as regras vigentes da GRA e limita os ajustes aos registros anteriores e ao NSP',async()=>{
  const sources=new Set(['functional-scoring-center.js','scoring-sections.js','clinical-annual.js','communication-notice-text.js','functional-ui.css']);
  const stubs={
    '/communication/obligations.js':'export const SURVEY_ACTIVITIES={};',
    '/src/functional-activity-ranking.js':'export const activityRuleId=activity=>activity.id;',
    '/src/functional-score-rules.js':`export const readScoreRules=async()=>new Map([
      ['event-report',{module:'Ocorrências',activity:'Notificação',points:4,version:2}],
      ['event-pre',{module:'Ocorrências',activity:'Análise',points:2,version:1}]
    ]);
    export const saveScoreRule=async(...args)=>window.savedRules.push(args);`,
    '/src/operational-session-route.js':'export const absenceScoreRoute="#/ausencias";',
    '/src/fg-scoring-center.js':'export const mountChecklistRules=async()=>{};',
    '/src/fg-scoring-client.js':'export const requestFgScoring=async()=>{};',
    '/src/fj-scoring-center.js':'export const mountScheduleRules=async()=>{};',
    '/src/fj-scoring-config.js':'export const readFjScoring=()=>{},saveFjScoring=()=>{};',
    '/src/data.js':'export const getManagementTaskScoringRule=async()=>null;'
  };
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:375,height:700}});
    await page.route('https://fixture.test/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/')return route.fulfill({contentType:'text/html',body:
        '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/src/functional-ui.css"><main></main>'});
      const name=path.replace(/^\/src\//,'');
      if(sources.has(name))return route.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',
        body:await readFile(new URL('../src/'+name,import.meta.url),'utf8')});
      if(Object.hasOwn(stubs,path))return route.fulfill({contentType:'text/javascript',body:stubs[path]});
      return route.abort();
    });
    await page.goto('https://fixture.test/');
    await page.evaluate(async()=>{
      const {mountScoringCenter}=await import('/src/functional-scoring-center.js');
      window.savedRules=[];
      await mountScoringCenter(document.querySelector('main'),{request:async()=>({items:[]})},'admin',()=>true);
    });
    const occurrences=page.locator('section').filter({has:page.getByRole('heading',{name:'3. Registros de ocorrências'})});
    const activeRules=occurrences.locator('dl');
    assert.match(await occurrences.locator('p').innerText(),/três meses/);
    assert.deepEqual(await activeRules.locator('dd').allTextContents(),[
      '3 pontos por tema, rateados entre os autores','0 pontos','1 ponto por pessoa em cada GRA',
      '1 ponto por pessoa em cada GRA','0 ou mais pontos, atribuídos em Contribuições da Equipe'
    ]);
    assert.equal(await occurrences.getByRole('spinbutton').count(),0);
    await occurrences.getByText('Ajustes de registros anteriores e do NSP',{exact:true}).click();
    const form=occurrences.locator('form').filter({has:page.getByLabel('Registro identificado anterior ao rateio')});
    const prior=form.getByRole('spinbutton');
    assert.equal(await prior.inputValue(),'4');
    await prior.fill('5');
    await form.getByRole('button',{name:'Salvar'}).click();
    await form.getByRole('status').getByText('Salvo.').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.savedRules),[
      ['event-report',{module:'Ocorrências',activity:'Notificação',points:5},'admin',2]
    ]);
    assert.match(await activeRules.innerText(),/3 pontos por tema/);
    const actions=page.locator('section').filter({has:page.getByRole('heading',{name:'8. Ações de melhoria'})});
    assert.deepEqual(await actions.locator('dd').allTextContents(),['1 ou mais pontos','2 ou mais pontos']);
    const management=page.locator('section').filter({has:page.getByRole('heading',{name:'9. Tarefas de Gestão'})});
    assert.match(await management.locator('p').innerText(),/crédito entra no ranking na aprovação/);
    assert.deepEqual(await management.locator('dd').allTextContents(),['2 ou mais pontos, definidos por quem aprova']);
    assert.equal(await management.getByRole('spinbutton').count(),0);
    const annual=page.locator('section').filter({has:page.getByRole('heading',{name:'11. Educação Continuada Institucional'})});
    assert.match(await annual.innerText(),/1 ponto por participação, até 12 pontos/);
    const proofs=page.locator('section').filter({has:page.getByRole('heading',{name:'10. Comprovantes profissionais e vacinais'})});
    assert.match(await proofs.locator('p').innerText(),/0 pontos.*próxima consolidação.*conta uma vez/);
    assert.deepEqual(await proofs.locator('dd').allTextContents(),[
      '1 ponto por comprovante distinto com armazenamento confirmado.',
      '1 ponto por comprovante distinto confirmado. A verificação de reenvio considera também o ano informado.'
    ]);
    const indicators=page.locator('section').filter({has:page.getByRole('heading',{name:'6. Indicadores – SAHMT'})});
    assert.equal(await indicators.getByLabel('Ciência individual da análise final').inputValue(),'1');
    const indicatorRules=await indicators.locator('dl').innerText();
    assert.match(indicatorRules,/Rodada de análise em equipe[\s\S]*\+1 para quem participa e −1 para quem não participa/);
    assert.match(indicatorRules,/Rodada de ciência em equipe[\s\S]*\+1 para quem dá ciência e −1 para quem fica pendente/);
    const surveys=page.locator('section').filter({has:page.getByRole('heading',{name:'4. Enquetes e atividades obrigatórias'})});
    assert.equal(await surveys.getByLabel('Valor padrão da enquete obrigatória entregue no prazo').inputValue(),'1');
    const obligations=await surveys.locator('dl').innerText();
    assert.match(obligations,/Autoavaliação funcional no prazo[\s\S]*1 ponto/);
    assert.match(obligations,/Desconto mensal a partir de janeiro de 2027[\s\S]*−1 ponto por atividade obrigatória/);
  }finally{await browser.close();}
});
