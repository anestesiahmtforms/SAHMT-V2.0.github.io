import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('a Central apresenta a regra mensal de registros e preserva os ajustes de análise do NSP',async()=>{
  const sources=new Set(['functional-scoring-center.js','functional-adjustment-form.js','scoring-activity-links.js','scoring-sections.js','clinical-annual.js','communication-notice-text.js','functional-ui.css','fi-admin-dialog.css','fi-admin-dialog.js','styles.css']);
  const stubs={
    '/communication/obligations.js':'export const SURVEY_ACTIVITIES={};',
    '/src/functional-activity-ranking.js':'export const activityRuleId=activity=>activity.id;',
    '/src/functional-score-rules.js':`export const readScoreRules=async()=>new Map([
      ['SURVEY',{module:'Enquetes',activity:'Enquete padrão',points:1,version:3,updatedAt:'2026-11-25T15:00:00.000Z'}],
      ['document-read',{module:'Grupos de gestão',activity:'Ciência',points:0,version:2,revisions:[],updatedAt:'2026-11-25T15:00:00.000Z'}],
      ['event-report',{module:'Ocorrências',activity:'Notificação',points:4,version:2}],
      ['event-pre',{module:'Ocorrências',activity:'Análise',points:2,version:1}],
      ['custom-old',{module:'Histórico',activity:'Regra anterior de teste',points:3,version:1}]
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
        '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/functional-ui.css"><link rel="stylesheet" href="/src/fi-admin-dialog.css"><main></main>'});
      const name=path.replace(/^\/src\//,'');
      if(sources.has(name))return route.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',
        body:await readFile(new URL('../src/'+name,import.meta.url),'utf8')});
      if(Object.hasOwn(stubs,path))return route.fulfill({contentType:'text/javascript',body:stubs[path]});
      return route.abort();
    });
    await page.goto('https://fixture.test/');
    await page.evaluate(async()=>{
      const {mountScoringCenter}=await import('/src/functional-scoring-center.js');
      window.catalogCalls=[];window.savedRules=[];
      window.adjustments=[];
      const {renderFiAdminDialog,mountFiAdminDialog}=await import('/src/fi-admin-dialog.js');
      const main=document.querySelector('main');
      main.innerHTML=renderFiAdminDialog({displayName:'Administrador',title:'Central de pontuação',body:'<section data-score-host></section>'});
      mountFiAdminDialog(main.querySelector('dialog'),{onExit:()=>{window.exited=true;}});
      await mountScoringCenter(main.querySelector('[data-score-host]'),{catalog:async kind=>(window.catalogCalls.push(kind),{items:kind==='TRAINING'?
        [{kind,id:'treinamento-novo',version:2,title:'Novo treinamento'}]:
        [{kind,id:'vaccination',cycle:'2027',title:'Vacinas do ano'}]})},'admin',()=>true,{adjustment:{
        loadPeople:async()=>[{uid:'member',name:'Integrante de teste',group:'resident'}],
        save:async values=>window.adjustments.push(values)
      }});
    });
    page.setDefaultTimeout(5000);
    const menu=page.locator('.score-menu-button'),modal=page.locator('.score-theme-dialog');
    assert.equal(await menu.count(),15);
    assert.deepEqual(await page.evaluate(()=>window.catalogCalls),[]);
    const coverage=page.locator('.score-coverage');
    assert.match(await coverage.locator('summary').textContent(),/2 de 27 cadastradas/);
    await coverage.locator('summary').click();
    assert.equal(await coverage.locator('li').count(),25);
    assert.equal(await coverage.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await coverage.locator('summary').click();
    const open=async n=>{
      if(await modal.isVisible())await modal.locator('footer button').click();
      await menu.nth(n-1).click();
      assert.equal(await modal.locator('section').count(),1);
      assert.equal(await modal.locator('h3').textContent(),await menu.nth(n-1).textContent());
    };
    for(const [width,height] of [[320,568],[1280,800]]){
      await page.setViewportSize({width,height});
      const center=async locator=>{
        const box=await locator.boundingBox();
        assert.ok(Math.abs(box.x+box.width/2-width/2)<2&&Math.abs(box.y+box.height/2-height/2)<2);
      };
      await center(page.locator('[data-fi-admin-dialog]'));
      await open(4);
      await center(modal);
      const footer=modal.locator('footer'),pos=await footer.boundingBox();
      await modal.locator('.score-sections').evaluate(el=>el.scrollTop=el.scrollHeight);
      assert.deepEqual(await footer.boundingBox(),pos);
      await page.keyboard.press('Escape');
      await modal.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>!!window.exited),false);
      assert.ok(await menu.nth(3).evaluate(el=>document.activeElement===el));
    }
    await page.setViewportSize({width:320,height:568});
    for(let i=1;i<=15;i++){
      await open(i);
      assert.ok(await modal.locator('.score-sections').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'tema '+i);
    }
    assert.deepEqual(await page.evaluate(()=>window.catalogCalls.sort()),['SURVEY','TRAINING']);
    await open(3);
    const occurrences=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'3. Registros de ocorrências'})});
    const activeRules=occurrences.locator('dl');
    assert.match(await occurrences.locator('.score-source').innerText(),/Ranking: Registros de Ocorrências, Análise de Ocorrências/);
    assert.match(await occurrences.locator('p').innerText(),/primeiro ao último dia de cada mês.*−5 pontos.*\+10 pontos.*\+0,2 ponto/);
    assert.deepEqual(await activeRules.locator('dd').allTextContents(),[
      'Débito automático de 5 pontos por integrante no ranking.','Crédito único de 10 pontos, com saldo mensal de +5.','Cada nova ocorrência válida soma +0,2 ponto. Com três registros, o saldo é +5,4.',
      'O administrador ou gestor autorizado de GRA pode anular um registro com justificativa. O saldo é recalculado pelos registros válidos restantes. Sem registros válidos, fica em −5.','0 pontos',
      '1 ponto por pessoa em cada GRA','1 ponto por pessoa em cada GRA.',
      'A participação na Fase I vale 1 ponto por análise. O compromisso recebe nota individual ou coletiva. A ciência da Fase II vale 1 ponto.',
      'O crédito aprovado em Ações aparece no cartão Análise de Ocorrências.',
      'Após a aprovação de todas as ações, vale o crédito por pessoa definido em Ações de melhoria.',
      '1 ponto por sugestão aprovada pelo administrador ou gestor autorizado do GRA em Contribuições da Equipe. O crédito aparece em Análise de Ocorrências. Sem aprovação, vale 0.'
    ]);
    assert.equal(await occurrences.getByRole('spinbutton').count(),0);
    await occurrences.getByText('Ajustes de análise do NSP',{exact:true}).click();
    assert.equal(await occurrences.getByRole('spinbutton').count(),2);
    assert.equal(await occurrences.getByLabel('Registro identificado anterior ao rateio').count(),0);
    await open(8);
    const actions=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'8. Ações de melhoria'})});
    assert.equal(await actions.getByLabel('Mínimo por ação').getAttribute('min'),'1');
    await open(9);
    const management=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'9. Tarefas de Gestão'})});
    assert.match(await management.locator('p').innerText(),/crédito entra no ranking na aprovação/);
    const minimum=management.getByLabel('Mínimo por tarefa aprovada');
    assert.equal(await minimum.inputValue(),'');
    await minimum.fill('4');
    await management.getByRole('button',{name:'Salvar'}).click();
    await management.getByText('Salvo.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.savedRules.at(-1)[0]),'fi-task-minimum');
    await open(11);
    const annual=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'11. Educação Continuada Institucional'})});
    assert.match(await annual.innerText(),/1 ponto por participação, até 25 pontos/);
    await open(10);
    const proofs=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'10. Comprovantes profissionais e vacinais'})});
    assert.match(await proofs.locator('p').innerText(),/0 pontos.*próxima consolidação.*único crédito por tema/);
    assert.equal(await proofs.getByText(/Sem regra publicada/).count(),3);
    const firstProof=proofs.getByLabel('Primeiro comprovante do Histórico Vacinal');
    assert.equal(await firstProof.inputValue(),'');
    await firstProof.fill('0');
    await proofs.locator('form').filter({hasText:'Primeiro comprovante do Histórico Vacinal'}).getByRole('button').click();
    await proofs.getByText('Salvo.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.savedRules.at(-1)[0]),'vaccination-proof');
    assert.match(await coverage.locator('summary').textContent(),/4 de 27 cadastradas/);
    await open(6);
    const indicators=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'6. Indicadores – SAHMT'})});
    assert.equal(await indicators.getByLabel('Ciência individual da análise final').inputValue(),'');
    assert.equal(await indicators.getByText(/Sem regra publicada/).count(),5);
    assert.equal(await indicators.getByLabel(/Indicadores · Fase I · resposta correta/).getAttribute('min'),'1');
    assert.equal(await indicators.getByLabel(/Indicadores · Fase II · ciência das ações liberadas/).getAttribute('min'),'1');
    assert.equal(await indicators.getByLabel(/Indicadores · Fase I · mínimo por sugestão avaliada/).getAttribute('min'),'0');
    const indicatorRules=await indicators.locator('dl').innerText();
    assert.match(indicatorRules,/Rodada de análise em equipe[\s\S]*\+1 para quem participa e −1 para quem não participa/);
    assert.match(indicatorRules,/Rodada de ciência em equipe[\s\S]*\+1 para quem dá ciência e −1 para quem fica pendente/);
    await open(4);
    assert.equal(await modal.getByLabel('Participação em Clima Organizacional').inputValue(),'');
    assert.equal(await modal.getByText(/Sem regra publicada/).count(),3);
    await open(12);
    assert.match(await modal.innerText(),/sem bônus por antecipação/);
    const surveys=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'12. Prazos e Convocações'})});
    assert.equal(await surveys.getByLabel('Valor padrão da enquete obrigatória entregue no prazo').inputValue(),'1');
    assert.equal(await surveys.getByText(/Sem regra publicada/).count(),4);
    assert.equal(await surveys.getByLabel('Autoavaliação funcional no prazo').inputValue(),'');
    const penalty=surveys.locator('form').filter({hasText:'Desconto por atividade vencida'});
    assert.equal(await penalty.getByRole('spinbutton').getAttribute('max'),'0');
    await penalty.getByRole('spinbutton').fill('-4');
    await penalty.getByRole('button').click();
    await penalty.getByText('Salvo.',{exact:true}).waitFor();
    const savedPenalty=await page.evaluate(()=>window.savedRules.at(-1));
    assert.equal(savedPenalty[0],'obligation-late');
    assert.equal(savedPenalty[1].points,4);
    assert.equal(await surveys.getByLabel('Desconto mensal por atividade ainda pendente').inputValue(),'');
    assert.match(await surveys.locator('dl').innerText(),/Desconto mensal a partir de janeiro de 2027/);
    await open(13);
    assert.match(await modal.innerText(),/Quiz de Conhecimentos/);
    assert.equal(await modal.getByRole('spinbutton').getAttribute('min'),'1');
    await open(14);
    assert.match(await modal.innerText(),/Novo treinamento · Versão 2 · Gestão de Documentos → Treinamentos - SAHMT/);
    assert.doesNotMatch(await modal.innerText(),/Vacinas do ano · Ciclo 2027/);
    await modal.getByText('Regras anteriores e atividades fora do catálogo atual',{exact:true}).click();
    assert.match(await modal.innerText(),/Regra anterior de teste.*sem vínculo/);
    assert.equal(await modal.locator('form').count(),0);
    await open(7);
    const read=modal.locator('form').filter({hasText:'Ciência do treinamento'});
    assert.equal(await read.getByRole('spinbutton').inputValue(),'0');
    assert.match(await read.innerText(),/Versão 2.*25\/11\/2026.*12:00/);
    const exam=modal.locator('form').filter({hasText:'Avaliação do conteúdo'});
    assert.equal(await exam.getByRole('spinbutton').inputValue(),'');
    assert.match(await exam.innerText(),/Sem regra publicada/);
    await exam.getByRole('spinbutton').fill('8');
    await exam.getByRole('button',{name:'Salvar'}).click();
    await exam.getByText('Salvo.',{exact:true}).waitFor();
    assert.match(await exam.innerText(),/Versão 1/);
    assert.doesNotMatch(await exam.innerText(),/Sem regra publicada/);
    await open(12);
    const issued=modal.locator('form').filter({has:page.getByLabel('Novo treinamento · Versão 2',{exact:false})});
    await issued.getByRole('spinbutton').fill('3');
    await issued.getByRole('button',{name:'Salvar'}).click();
    await issued.getByText('Salvo.',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.savedRules.at(-1)),[
      'TRAINING-treinamento-novo~2',{module:'Grupos de gestão',activity:'Novo treinamento · Versão 2',points:3},'admin',0
    ]);
    await open(15);
    assert.match(await modal.locator('h3').innerText(),/Ajuste Administrativo/);
    assert.match(await modal.locator('dl').innerText(),/Somente o administrador define o valor/);
    assert.match(await modal.locator('dl').innerText(),/valor registrado uma única vez/);
    await modal.getByLabel('Integrante').selectOption('member');
    assert.equal(await modal.getByLabel('Tema pontuado').locator('option').filter({hasText:'Enquetes e atividades obrigatórias'}).count(),1);
    await modal.getByLabel('Tema pontuado').selectOption('Checklist diário');
    await modal.getByLabel('Ajuste em pontos').fill('-2.75');
    await modal.getByLabel('Justificativa que aparecerá no extrato').fill('Ajuste confirmado em auditoria');
    await modal.getByRole('button',{name:'Lançar ajuste'}).click();
    await modal.getByText(/^Ajuste lançado/).waitFor();
    assert.deepEqual(await page.evaluate(()=>adjustments.map(({requestId,...entry})=>entry)),[
      {uid:'member',theme:'Checklist diário',points:-2.75,reason:'Ajuste confirmado em auditoria',actorUid:'admin'}
    ]);
    await open(3);
    assert.equal(await occurrences.getByLabel('Registro identificado anterior ao rateio').count(),0);
    await modal.locator('footer button').click();
    await page.locator('[data-fi-admin-back]').click();
    assert.equal(await page.evaluate(()=>window.exited),true);
  }finally{await browser.close();}
});
