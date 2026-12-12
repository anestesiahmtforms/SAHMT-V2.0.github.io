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
      window.savedRules=[];
      window.adjustments=[];
      const {renderFiAdminDialog,mountFiAdminDialog}=await import('/src/fi-admin-dialog.js');
      const main=document.querySelector('main');
      main.innerHTML=renderFiAdminDialog({displayName:'Administrador',title:'Central de pontuação',body:'<section data-score-host></section>'});
      mountFiAdminDialog(main.querySelector('dialog'),{onExit:()=>{window.exited=true;}});
      await mountScoringCenter(main.querySelector('[data-score-host]'),{request:async(_action,{kind})=>({items:kind==='TRAINING'?
        [{kind,id:'treinamento-novo',version:2,title:'Novo treinamento'}]:
        [{kind,id:'vaccination',cycle:'2027',title:'Vacinas do ano'}]})},'admin',()=>true,{adjustment:{
        loadPeople:async()=>[{uid:'member',name:'Integrante de teste',group:'resident'}],
        save:async values=>window.adjustments.push(values)
      }});
    });
    page.setDefaultTimeout(5000);
    const menu=page.locator('.score-menu-button'),modal=page.locator('.score-theme-dialog');
    assert.equal(await menu.count(),13);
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
    for(let i=1;i<=13;i++){
      await open(i);
      assert.ok(await modal.locator('.score-sections').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'tema '+i);
    }
    await open(3);
    const occurrences=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'3. Registros de ocorrências'})});
    const activeRules=occurrences.locator('dl');
    assert.match(await occurrences.locator('.score-source').innerText(),/Ranking: Registros de Ocorrências, Análise de Ocorrências/);
    assert.match(await occurrences.locator('p').innerText(),/primeiro ao último dia de cada mês.*−4 pontos.*\+8 pontos/);
    assert.deepEqual(await activeRules.locator('dd').allTextContents(),[
      'Débito automático de 4 pontos por integrante no ranking.','Crédito único de 8 pontos, com saldo mensal de +4.',
      'O administrador ou gestor autorizado de GRA pode anular um registro a qualquer momento, com justificativa. Se a contagem do mês ficar abaixo de 2, o crédito é revertido.','0 pontos',
      '1 ponto por pessoa em cada GRA','1 ponto por pessoa em cada GRA.',
      'O crédito aprovado em Ações aparece no cartão Análise de Ocorrências.',
      '1 ponto por pessoa dos três grupos após a aprovação de todas as ações da ocorrência.',
      '1 ponto por sugestão aprovada pelo administrador ou gestor autorizado do GRA em Contribuições da Equipe. O crédito aparece em Análise de Ocorrências. Sem aprovação, vale 0.'
    ]);
    assert.equal(await occurrences.getByRole('spinbutton').count(),0);
    await occurrences.getByText('Ajustes de análise do NSP',{exact:true}).click();
    assert.equal(await occurrences.getByRole('spinbutton').count(),2);
    assert.equal(await occurrences.getByLabel('Registro identificado anterior ao rateio').count(),0);
    await open(8);
    const actions=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'8. Ações de melhoria'})});
    assert.deepEqual(await actions.locator('dd').allTextContents(),['2 ou mais pontos','2 ou mais pontos']);
    await open(9);
    const management=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'9. Tarefas de Gestão'})});
    assert.match(await management.locator('p').innerText(),/crédito entra no ranking na aprovação/);
    assert.deepEqual(await management.locator('dd').allTextContents(),['2 ou mais pontos, definidos por quem aprova']);
    assert.equal(await management.getByRole('spinbutton').count(),0);
    await open(11);
    const annual=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'11. Educação Continuada Institucional'})});
    assert.match(await annual.innerText(),/1 ponto por participação, até 25 pontos/);
    await open(10);
    const proofs=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'10. Comprovantes profissionais e vacinais'})});
    assert.match(await proofs.locator('p').innerText(),/0 pontos.*próxima consolidação.*1 ponto por pessoa em cada tema.*envios anteriores/);
    assert.deepEqual(await proofs.locator('dd').allTextContents(),[
      'Até 1 ponto por pessoa pelo primeiro envio confirmado no Cadastro Profissional.',
      '1 ponto por pessoa pelo primeiro registro confirmado, considerando todos os tipos de vacina e anos.',
      '1 ponto por pessoa pelo primeiro envio confirmado, independentemente do número de arquivos, tipos de vacina ou anos.'
    ]);
    await open(6);
    const indicators=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'6. Indicadores – SAHMT'})});
    assert.equal(await indicators.getByLabel('Ciência individual da análise final').inputValue(),'1');
    const indicatorRules=await indicators.locator('dl').innerText();
    assert.match(indicatorRules,/Rodada de análise em equipe[\s\S]*\+1 para quem participa e −1 para quem não participa/);
    assert.match(indicatorRules,/Rodada de ciência em equipe[\s\S]*\+1 para quem dá ciência e −1 para quem fica pendente/);
    await open(4);
    const surveys=page.locator('.score-sections > section').filter({has:page.getByRole('heading',{name:'4. Enquetes e atividades obrigatórias'})});
    assert.equal(await surveys.getByLabel('Valor padrão da enquete obrigatória entregue no prazo').inputValue(),'1');
    const obligations=await surveys.locator('dl').innerText();
    assert.match(obligations,/Autoavaliação funcional no prazo[\s\S]*1 ponto/);
    assert.match(obligations,/Desconto mensal a partir de janeiro de 2027[\s\S]*−1 ponto por atividade obrigatória/);
    await open(12);
    assert.match(await modal.innerText(),/Novo treinamento · Versão 2 · Gestão de Documentos → Treinamentos - SAHMT/);
    assert.doesNotMatch(await modal.innerText(),/Vacinas do ano · Ciclo 2027/);
    await modal.getByText('Regras anteriores e atividades fora do catálogo atual',{exact:true}).click();
    assert.match(await modal.innerText(),/Regra anterior de teste.*sem vínculo/);
    assert.equal(await modal.locator('form').count(),0);
    await open(7);
    const issued=modal.locator('form').filter({has:page.getByLabel('Novo treinamento · Versão 2',{exact:false})});
    await issued.getByRole('spinbutton').fill('3');
    await issued.getByRole('button',{name:'Salvar'}).click();
    await issued.getByText('Salvo.',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.savedRules.at(-1)),[
      'TRAINING-treinamento-novo~2',{module:'Grupos de gestão',activity:'Novo treinamento · Versão 2',points:3},'admin',0
    ]);
    await open(13);
    assert.match(await modal.locator('h3').innerText(),/Ajuste Administrativo/);
    assert.match(await modal.locator('dl').innerText(),/Somente o administrador define o valor/);
    assert.match(await modal.locator('dl').innerText(),/valor registrado uma única vez/);
    await modal.getByLabel('Integrante').selectOption('member');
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
