import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';

const fixture=process.env.SAHMT_SAT_REPORT;
const report=fixture?JSON.parse(readFileSync(fixture,'utf8')):{period:'2026-1',revision:'a',body:JSON.stringify([
  {type:'title',text:'Pesquisa de satisfação'},{type:'h2',text:'Resultado global'},{type:'p',text:'Exemplo de análise.'},
  {type:'table',rows:[['Indicador','Respostas','Meta','Resultado'],['Satisfação','20','90%','95%']]}])};
const css=readFileSync('src/styles.css','utf8')+'\n'+readFileSync('src/satisfaction.css','utf8');
const {period}=report;
test('Indicadores mostram todas as evidências, com índice e faixas sem contagens ocultas',async t=>{
  const browser=await webkit.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:568}});
  await page.clock.setFixedTime(new Date('2027-01-01T03:01:00Z'));
  const blocks=[{type:'title',text:'Pesquisa de teste'}];
  for(let i=1;i<=12;i++){
    blocks.push({type:'h2',text:'Bloco '+i},{type:'bars',text:'Qual a resposta para o item '+i+'?',bands:3,scale:3,
      rows:[{series:'resident',label:'Residentes',value:2,display:'Faixa intermediária'}]});
  }
  blocks.push({type:'h2',text:'Plano de ação',part:'analysis'},
    {type:'action-one',title:'Conscientização da equipe e compromisso pessoal com as melhorias',
      text:'Cada participante analisa os resultados e registra como pretende contribuir com as melhorias.'},
    {type:'h2',text:'Diagnóstico geral'},{type:'p',text:'Leitura institucional.'});
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>'+css+'</style><main></main><script type="module">import {attachYearPicker} from "/year-picker.js";import {mountIndicator} from "/index.js";mountIndicator(document.querySelector("main"),{attachYearPicker,signal:new AbortController().signal,isCurrent:()=>true,request:async()=>({blocks:'+JSON.stringify(blocks)+',comments:[],actions:[],question:{prompt:"Qual prioridade?",options:["A","B","C","D","E"],id:"q"}})},[["climate","Clima"]]);</script></html>'});
    if(['/index.js','/report.js','/improvement.js','/survey-fields.js'].includes(path))return route.fulfill({contentType:'text/javascript',body:readFileSync('src/modules/satisfacao-cliente'+path)});
    if(path==='/year-picker.js')return route.fulfill({contentType:'text/javascript',body:readFileSync('src/year-picker.js')});
    return route.abort();
  });
  await page.goto('https://test.invalid/');
  await page.getByRole('heading',{name:'Resultados gerais'}).waitFor();
  assert.equal(await page.getByLabel('Ano',{exact:true}).inputValue(),'2027');
  await page.getByRole('button',{name:'Ano anterior'}).click();
  assert.equal(await page.locator('.sahmt-year-notice').innerText(),'Data passada · Ano atual 2027');
  await page.getByRole('button',{name:'Clima'}).click();
  const index=page.getByRole('combobox');
  await index.waitFor();
  assert.equal(await page.locator('.sat-bars').count(),12);
  const actionOne=page.locator('.sat-paper .sat-action-one');
  await actionOne.waitFor();
  assert.equal(await actionOne.locator('small').innerText(),'AÇÃO 1 · PRIORIDADE DA FASE I');
  assert.match(await actionOne.locator('h4').innerText(),/Conscientização da equipe e compromisso pessoal com as melhorias/);
  assert.match(await actionOne.innerText(),/Cada participante analisa os resultados/);
  assert.ok(await actionOne.evaluate(el=>getComputedStyle(el).borderLeftWidth==='5px'&&
    el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().height>70));
  assert.equal(await page.locator('.sat-track.sat-range > div').first().evaluate(el=>el.style.gridColumn),'2');
  await index.selectOption({label:'Bloco 10'});
  const position=await page.locator('.sat-scroll').evaluate(el=>({
    gap:el.querySelectorAll('article section')[9].getBoundingClientRect().top-el.querySelector('nav').getBoundingClientRect().bottom,
    overflow:el.scrollWidth-el.clientWidth
  }));
  assert.ok(position.gap>=0&&position.gap<=12,JSON.stringify(position));
  assert.ok(position.overflow<=1);
  await index.selectOption({label:'Interação da equipe'});
  assert.ok(await page.locator('.sat-end').evaluate(el=>el.getBoundingClientRect().top<el.parentElement.getBoundingClientRect().bottom));
  await index.selectOption('top');
  assert.equal(await page.locator('.sat-scroll').evaluate(el=>el.scrollTop),0);
  await index.selectOption('phases');
  assert.ok(await page.getByRole('button',{name:/Aguardando o resultado das ações/}).isDisabled());
  await page.getByRole('button',{name:/FASE I -/}).click();
  assert.equal(await page.getByRole('radio').count(),5);
});
for(const [engine,width,height] of [[chromium,1280,800],[webkit,375,667],[chromium,320,565]]){
 test('Resultado, interação e liberação por gestor em '+engine.name()+' '+width,async t=>{
  const browser=await engine.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height}});
  page.setDefaultTimeout(18000);
  const profile=uid=>({uid,active:true,access:true,displayName:uid==='admin'?'Gestor teste':'Participante teste',permissions:{admin:uid==='admin'}});
  const data=new Map([
   ['functionalSatisfaction/'+period,{period,enabled:true,version:1,revision:report.revision,actions:[],comments:[],phaseQuestion:{revision:report.revision,prompt:'Qual é o tema mais frequente?',options:['A','B','C','D','E'],correct:4,explanation:'Foi o mais citado.'}}],
   ['functionalSatisfactionReports/'+period,report],['functionalPerformanceRuntime/current',{centralScoringFrom:5}],
   ...['satisfaction-result-ack','satisfaction-actions-ack','fi-action-minimum','satisfaction-interaction-minimum'].map(id=>['functionalScoringRules/'+id,
    {updatedAt:2,points:id==='fi-action-minimum'?2:id.endsWith('minimum')?0:1,version:1,revisions:[],module:'Indicadores – SAHMT'}])
  ]);
  const store={get:async(c,k)=>structuredClone(data.get(c+'/'+k)),getMany:keys=>Promise.all(keys.map(k=>store.get(...k))),
   transaction:fn=>fn(store),set:(c,k,v)=>data.set(c+'/'+k,structuredClone(v)),create:(c,k,v)=>store.set(c,k,v)};
  const service=createSatisfaction({fk:store,clock:()=>Date.parse('2026-12-20T13:28:00Z'),guard:{assertOpen:()=>true},people:{get:(_,id)=>profile(id),list:()=>[{...profile('team'),id:'team'}]}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  let actor='team',calls=0;
  await page.exposeFunction('localRequest',async(action,input)=>{
    calls++;
    const ai=action==='satisfaction.closePhase'?{budget:{reserve:async()=>true,settle:async()=>{}},
      model:{enabled:true,generate:async()=>({data:{compromissos:'Combinar pausas.',leitura:'Revisar a cobertura.',acompanhamento:'Avaliar as pausas.',
        acoes:[{acao:'Combinar a cobertura.',prazoDias:30,resultadoEsperado:'Aumentar as pausas realizadas.'}]}})}}:undefined;
    try{return await service({profile:profile(actor),uid:actor},action,input,ai);}
    catch(e){return {error:e.code};}
  });
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+readFileSync('src/styles.css','utf8')+'\n'+css+'</style>'+
    '<div class="app-shell"><main class="main-content"><section class="module-view panel"><div id="module-content" class="module-content"><div id="panel"></div></div></section></main></div>'+
    '<script type="module">import {attachYearPicker} from "/year-picker.js";import {mount} from "/index.js";mount(document.getElementById("panel"),{uid:'+JSON.stringify(actor)+',attachYearPicker,signal:new AbortController().signal,isCurrent:()=>true,request:async(a,i)=>{const r=await localRequest(a,i);if(r.error)throw Object.assign(Error(),{code:r.error});return r;}})</script></html>'});
   if(['/index.js','/report.js','/improvement.js','/survey-fields.js'].includes(path))return route.fulfill({contentType:'text/javascript',body:readFileSync('src/modules/satisfacao-cliente'+path)});
    if(path==='/year-picker.js')return route.fulfill({contentType:'text/javascript',body:readFileSync('src/year-picker.js')});
   return route.abort();
  });
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click();
  const visible=selector=>page.locator(selector).first().waitFor();
  const checkBanner=async()=>{
    const metrics=await page.locator('.sat-dialog').evaluate(d=>{
      const r=d.getBoundingClientRect(),main=d.querySelector('.sat-scroll');
      const heading=d.querySelector('h2').getBoundingClientRect();
      const last=main.lastElementChild.getBoundingClientRect();
      return {x:Math.abs(r.left+r.width/2-innerWidth/2),y:Math.abs(r.top+r.height/2-innerHeight/2),
        clipped:d.scrollHeight-d.clientHeight,footer:Math.abs(d.querySelector('.sat-footer').getBoundingClientRect().bottom-r.bottom),
        title:Math.abs(heading.left+heading.width/2-innerWidth/2),gap:main.getBoundingClientRect().bottom-last.bottom,
        overflow:main.scrollWidth-main.clientWidth,centered:getComputedStyle(d.querySelector('h2')).textAlign};
    });
    assert.ok(metrics.x<2&&metrics.y<2&&metrics.title<2&&metrics.gap<25&&metrics.overflow<=1&&metrics.clipped<=1&&metrics.footer<=1,JSON.stringify(metrics));
    assert.equal(metrics.centered,'center');
  };
  const checkBackNavigation=async()=>{
    assert.ok(await page.locator('.sat-dialog').evaluate(d=>d.scrollHeight<=d.clientHeight+1));
    assert.equal(await page.locator('.sat-head button').count(),0);
    assert.deepEqual(await page.locator('.sat-footer button').allTextContents(),['Voltar']);
    const back=page.getByRole('button',{name:'Voltar',exact:true});
    assert.ok(await back.evaluate(el=>{
      const b=el.getBoundingClientRect();
      const footer=el.closest('footer').getBoundingClientRect(),dialog=el.closest('dialog').getBoundingClientRect();
      return b.top>=0&&b.bottom<=innerHeight&&Math.abs(b.left+b.width/2-innerWidth/2)<2&&Math.abs(footer.bottom-dialog.bottom)<2;
    }));
  };
  const checkBackBanner=async()=>{
    await checkBanner();
    await checkBackNavigation();
  };
  const noCreditText=async()=>assert.doesNotMatch(await page.locator('.sat-dialog').innerText(),/crédito único|\+\s*1\s*ponto/i);
  const open=async()=>{
   await page.goto('https://local.test/');
   await visible('.sat-pick');
   await page.getByLabel('Ano',{exact:true}).fill('2026');
   await click('Primeiro semestre');
   await visible('.sat-paper');
  };
  await page.goto('https://local.test/');
  await visible('.sat-pick');
  assert.equal(calls,0);
  await checkBackBanner();
  assert.equal(await page.getByRole('group',{name:'Semestre'}).getByRole('button').count(),2);
  assert.equal(await page.locator('.sat-pick select').count(),0);
  assert.ok(await page.locator('.sat-semesters').evaluate(el=>{
    const [first,second]=[...el.children].map(b=>b.getBoundingClientRect());
    return second.left-first.right>=14&&el.closest('dialog').querySelector('.sat-footer button').getBoundingClientRect().top-first.bottom>=24;
  }));
  if(width<600){
    await page.setViewportSize({width:height,height:width});
    await checkBackBanner();
    await page.setViewportSize({width,height});
  }
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-select.png'});
  await page.getByLabel('Ano',{exact:true}).fill('2026');
  await click('Ano seguinte');
  assert.equal(await page.getByLabel('Ano',{exact:true}).inputValue(),'2027');
  await click('Ano anterior');
  await click('Segundo semestre');
  await page.getByText(/Não há resultado publicado/).waitFor();
  await click('Primeiro semestre');
  await visible('.sat-paper');
  assert.equal(calls,2);
  await checkBackNavigation();
  const first=page.getByRole('button',{name:/^FASE I - CIÊNCIA E INTERAÇÃO/});
  const second=page.getByRole('button',{name:/^FASE II - PLANO DE AÇÃO E RESULTADOS/});
  const background=el=>el.evaluate(b=>getComputedStyle(b).backgroundColor);
  const fits=async()=>assert.ok(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.ok(await page.locator('.sat-end').evaluate(el=>{
    const [first,second]=el.querySelectorAll('.sat-phase');
    return second.getBoundingClientRect().top-first.getBoundingClientRect().bottom>=14;
  }));
  assert.equal(await second.isDisabled(),true);
  assert.equal(await background(second),'rgb(251, 213, 210)');
  assert.equal(await background(first),'rgb(255, 227, 155)');
  const heading=page.locator('.sat-end > h3:first-child');
  assert.equal(await heading.textContent(),'INTERAÇÃO DA EQUIPE');
  assert.equal(await heading.evaluate(el=>getComputedStyle(el).textAlign),'center');
  assert.equal(await page.locator('textarea').count(),0);
  if(fixture){
    assert.equal(await page.locator('.sat-paper table').count(),5);
    assert.equal(await page.locator('.sat-paper section').count(),7);
    assert.equal(await page.locator('.sat-paper img').count(),4);
    await page.locator('.sat-paper img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
    assert.ok(await page.locator('.sat-paper').getByText(/01\/06\/2026 a 31\/07\/2026/).count());
    assert.ok(await page.locator('.sat-paper').getByText('561',{exact:true}).count());
    await page.screenshot({path:'.local-preview/sat-'+width+'-report.png'});
    if(width===1280){
      const html=await page.locator('.sat-paper').evaluate(el=>el.outerHTML);
      writeFileSync('.local-preview/sat-2026-1.html','<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SAHMT · Pesquisa de satisfação · 1º semestre de 2026</title><style>'+css+'</style></head><body class="sat-standalone">'+html+'<footer class="sat-box"><h3>Participação da equipe</h3><p>Abra o SAHMT e selecione o primeiro semestre de 2026 para registrar ciência, participar da discussão e consultar as ações liberadas.</p><a href="https://anestesiahmtforms.github.io/SAHMT-V2.0.github.io/#/modulo/satisfacao-cliente">Abrir indicador no SAHMT</a></footer></body></html>');
    }
  }
  await fits();
  await first.click();
  await fits();
  await checkBackBanner();
  if(width<600){
    await page.setViewportSize({width:301,height:484});
    await checkBackBanner();
    await fits();
    await page.setViewportSize({width:height,height:width});
    await checkBackBanner();
    await page.setViewportSize({width,height});
  }
  await noCreditText();
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-phase1.png'});
  const interaction=page.getByLabel('Interação e sugestões',{exact:true});
  const suggestion='Sugestão de teste <b>sem marcação</b>';
  assert.equal(await page.getByRole('radio').count(),5);
  assert.ok(await page.getByRole('button',{name:'Enviar resposta'}).isDisabled());
  assert.equal(await interaction.count(),0);
  await page.getByRole('radio').nth(4).check();
  const beforeBack=calls;
  await click('Rever resultados');
  assert.equal(await background(first),'rgb(255, 227, 155)');
  assert.equal(calls,beforeBack);
  await first.click();
  await checkBackBanner();
  assert.equal(await page.getByRole('radio').nth(4).isChecked(),true);
  await click('Enviar resposta');
  await visible('.sat-right');
  assert.match(await page.locator('.sat-right').innerText(),/Você acertou · 1 ponto/);
  assert.equal(await page.getByRole('radio').count(),0);
  assert.equal(await interaction.evaluate(el=>el.required),false);
  await noCreditText();
  await checkBackBanner();
  assert.ok(await page.getByRole('button',{name:'Enviar sugestão',exact:true}).isDisabled());
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-ack.png'});
  await click('Voltar');
  assert.equal(await background(first),'rgb(19, 114, 71)');
  assert.equal(data.get('functionalSatisfaction/'+period).comments.length,0);
  assert.equal(data.get('functionalContributionTotals/team').cents,100);
  await open();
  assert.equal(await background(first),'rgb(19, 114, 71)');
  await first.click();
  await visible('.sat-right');
  await interaction.fill(suggestion);
  await click('Voltar');
  assert.equal(await background(first),'rgb(19, 114, 71)');
  await first.click();
  assert.equal(await interaction.inputValue(),suggestion);
  await click('Enviar sugestão');
  await visible('.sat-row');
  await click('Voltar');
  await visible('.sat-dialog[data-view=report]');
  assert.equal(await background(first),'rgb(19, 114, 71)');
  assert.equal(await page.locator('.sat-feed .sat-person').innerText(),'Participante teste');
  assert.equal(await page.locator('.sat-feed .sat-row p').innerText(),suggestion);
  assert.equal(await page.locator('.sat-row b').count(),0);
  assert.ok(await page.locator('.sat-dialog').evaluate(d=>d.scrollTop===0&&d.querySelector('.sat-head').getBoundingClientRect().top>=0));
  await fits();
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-end.png'});
  actor='admin';
  await open();
  await checkBackNavigation();
  await click('Pontuar Participante teste');
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-score.png'});
  await page.locator('.sat-score input').fill('0.75');
  await click('Confirmar pontuação');
  await visible('.sat-badge');
  await click(/FASE II -/);
  assert.deepEqual(await page.locator('.sat-footer button').allTextContents(),['Voltar ao resultado','Atualizar']);
  await click('Voltar ao resultado');
  await checkBackNavigation();
  await click(/FASE II -/);
  assert.equal(await page.getByRole('button',{name:'Gerenciar ações e responsáveis'}).count(),0);
  await click('Indicar gestor');
  await page.getByLabel('Gestor indicado').selectOption('team');
  await click('Salvar gestor');
  await page.getByText('Responsável: Participante teste').waitFor();
  assert.equal(await page.getByLabel('Ação',{exact:true}).count(),0);
  const release=page.getByRole('button',{name:/Liberar para ciência/});
  assert.ok(await release.isDisabled());
  await page.getByLabel('Prazo da ação').fill('2026-12-20');
  await click('Salvar prazo e resultado');
  await page.getByText(/Dados salvos/).waitFor();
  assert.equal(data.get('functionalSatisfaction/'+period).actions.length,1);
  assert.ok(await release.isDisabled());
  await page.getByLabel('Resultado e evidência da ação').fill('Concluída com a equipe');
  await click('Salvar prazo e resultado');
  await page.getByText(/Dados salvos/).waitFor();
  await click('Pontuar Participante teste');
  await page.locator('.sat-score input').fill('2');
  await click('Confirmar pontuação');
  await visible('.sat-badge');
  assert.equal(data.get('functionalSatisfaction/'+period).actions.length,1);
  await fits();
  await page.getByLabel('Gestor indicado').selectOption('');
  await click('Salvar gestor');
  await page.getByText('A administração gerencia este período.').waitFor();
  actor='team';
  await open();
  assert.ok(await second.isDisabled());
  assert.match(await second.innerText(),/20\/12\/2026/);
  assert.equal(await page.getByText('Síntese do indicador.').count(),0);
  actor='admin';
  await open();
  await click(/FASE II -/);
  await release.click();
  await page.getByText('Ações liberadas para a equipe.').waitFor();
  actor='team';
  await open();
  assert.ok(await second.isEnabled());
  assert.equal(await background(second),'rgb(255, 227, 155)');
  assert.equal(await background(first),'rgb(19, 114, 71)');
  await second.click();
  await page.getByText('Concluída com a equipe',{exact:true}).first().waitFor();
  await fits();
  await noCreditText();
  await checkBackBanner();
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-phase2.png'});
  if(width<600){
    await page.setViewportSize({width:height,height:width});
    await checkBackBanner();
    assert.ok(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.setViewportSize({width,height});
  }
  await click('Voltar');
  assert.equal(await background(second),'rgb(255, 227, 155)');
  await second.click();
  assert.equal(await page.locator('.sat-scroll textarea').count(),0);
  assert.equal(await page.locator('.sat-scroll button').count(),1);
  await click('Estou ciente do resultado apresentado');
  await visible('.sat-dialog[data-view=report]');
  await noCreditText();
  assert.equal(await background(second),'rgb(19, 114, 71)');
  assert.equal(data.get('functionalContributionTotals/team').cents,475);
  await open();
  assert.equal(await background(second),'rgb(19, 114, 71)');
  await second.click();
  await visible('.sat-confirm');
  await checkBackBanner();
  await noCreditText();
  assert.equal(await page.locator('.sat-scroll button').count(),0);
  await click('Voltar');
  const plan=data.get('functionalSatisfaction/'+period);
  plan.actions.push({...plan.actions[0],id:'long-action',outcome:'Orientação detalhada. '.repeat(25)});
  await checkBackNavigation();
  const beforeChoose=calls;
  await click('Voltar');
  await visible('.sat-pick');
  assert.equal(await page.getByLabel('Ano',{exact:true}).inputValue(),'2026');
  assert.equal(calls,beforeChoose);
  await click('Primeiro semestre');
  await visible('.sat-paper');
  await checkBackNavigation();
  await second.click();
  await checkBackBanner();
  assert.equal(await page.locator('.sat-results .sat-row').count(),2);
  await page.locator('.sat-confirm').scrollIntoViewIfNeeded();
  await checkBackBanner();
  await click('Voltar');
  await checkBackNavigation();
  await click('Voltar');
  await visible('.sat-pick');
  await checkBackBanner();
  await click('Voltar');
  await page.waitForURL('**/#/management-hub/qualityIndicators');
  const advanceTo=async locator=>{
    for(let i=0;i<24;i++){
      await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
      const ready=await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1);
      assert.ok(ready,'A tela de participação deve caber no banner');
      if(await locator.isVisible())return;
      const next=page.locator('.sat-footer button').last();
      if(!await next.isEnabled())break;
      await next.click();
    }
    assert.fail('Controle não encontrado nas telas da Fase I · '+locator);
  };
  actor='another';
  Object.assign(plan,{comments:[],actions:[],releasedAt:null,manager:null,releaseDate:null,masterCycle:{
    completed:0,suggestions:0,seen:0,personalPrompt:'Como você vai organizar as pausas neste turno?'}});
  data.set('functionalSatisfaction/'+period,plan);
  plan.phaseQuestion={revision:report.revision,items:Array.from({length:4},(_,i)=>({
    prompt:'Questão de leitura '+i+' · Que ação foi proposta com base nesse resultado?',
    options:['Pausas com cobertura','Pausas sem cobertura','Reuniões','Treinamento'],
    correct:0,explanation:'No gráfico '+i+', a equipe identificou dificuldade para fazer pausas.'
  }))};
  const reactions=[];
  await page.exposeFunction('recordReaction',reaction=>{reactions.push(reaction);});
  await page.addInitScript(()=>window.addEventListener('sahmt-answer-feedback',e=>window.recordReaction(e.detail)));
  await open();
  await first.click();
  for(let i=0;i<4;i++){
    const options=page.getByRole('radio');
    await options.first().waitFor();
    assert.equal(await options.count(),4);
    assert.equal(await page.getByLabel('Interação e sugestões').count(),0);
    assert.equal(await page.locator('.sat-answer').count(),0);
    assert.ok(await page.getByRole('button',{name:'Confirmar resposta'}).isDisabled());
    await page.getByRole('radio',{name:i===1?/Reuniões/:/Pausas com cobertura/}).check();
    await click('Confirmar resposta');
    await visible('.sat-answer');
    assert.deepEqual(reactions,Array.from({length:i+1},(_,j)=>({correct:j!==1})));
    await fits();
    assert.match(await page.locator('.sat-answer').innerText(),i===1?/Você errou/:/Você acertou · 1 ponto/);
    assert.match(await page.locator('.sat-answer').innerText(),/No gráfico/);
    assert.equal(await options.count(),0);
    if(i===0){
      await open();
      assert.equal(await background(first),'rgb(255, 227, 155)');
      await first.click();
      assert.match(await page.locator('.sat-quiz-progress').innerText(),/Questão 2 de 4/);
    }else if(i<3)await click('Próxima questão');
  }
  assert.equal(data.get('functionalContributionTotals/another').cents,300);
  assert.match(await page.locator('.sat-quiz-progress').innerText(),/3 pontos/);
  await page.locator('.sat-quiz-review summary').click();
  assert.equal(await page.locator('.sat-quiz-review article').count(),4);
  await advanceTo(page.getByText('4. Sua contribuição',{exact:true}));
  assert.ok(await page.getByText('4. Sua contribuição',{exact:true}).isVisible());
  await page.getByText('Como você vai organizar as pausas neste turno?').waitFor();
  assert.equal(await page.getByRole('button',{name:'Registrar meu compromisso'}).isDisabled(),true);
  await click('Voltar');
  assert.equal(await background(first),'rgb(255, 227, 155)');
  await first.click();
  await advanceTo(page.getByLabel('Meu compromisso pessoal'));
  await page.getByLabel('Meu compromisso pessoal').fill('Vou combinar as pausas no início do turno.');
  await click('Registrar meu compromisso');
  await page.getByText('Participação registrada.',{exact:true}).waitFor();
  await click('Voltar');
  assert.equal(await background(first),'rgb(19, 114, 71)');
  await first.click();
  assert.equal(await page.getByRole('radio').count(),0);
  actor='admin';
  await open();await first.click();
  await fits();
  page.on('dialog',d=>d.accept());
  await advanceTo(page.getByRole('button',{name:'Encerrar interação da Fase I',exact:true}));
  await click('Encerrar interação da Fase I');
  await visible('.sat-action-one');
  assert.match(await page.locator('.sat-action-one').innerText(),/Uma pessoa/);
  await fits();
  await click('Ver contribuições e nota geral na Fase I');
  await advanceTo(page.getByRole('button',{name:'Nota Geral de Participação',exact:true}));
  await click('Nota Geral de Participação');
  await page.locator('.sat-score input').fill('0.5');
  await click('Confirmar pontuação');
  await page.getByText(/Nota geral aplicada ·/).waitFor();
  await advanceTo(page.getByRole('button',{name:'Pontuar Participante teste',exact:true}));
  await click('Pontuar Participante teste');
  await page.locator('.sat-score input').fill('0.25');
  await click('Confirmar pontuação');
  await visible('.sat-badge');
  await click('Voltar');await second.click();
  assert.equal(await page.getByLabel('Ações da gestão').inputValue(),'1. Até 19/01/2027 · Combinar a cobertura.');
  assert.equal(await page.getByLabel('Resultados esperados para o próximo ciclo').inputValue(),'1. Aumentar as pausas realizadas.');
  assert.equal(await page.getByLabel('Resultados e evidências já disponíveis (opcional)').inputValue(),'');
  await page.getByLabel('Ações da gestão').fill('Revisar as escalas.');
  await page.getByLabel('Resultados esperados para o próximo ciclo').fill('Reduzir pendências na próxima medição.');
  await page.getByLabel('Prazo para as ações').fill('2027-02-18');
  await click('Salvar ações e prazo');
  await page.getByText('Prazo e ações salvos.').waitFor();
  assert.equal(await page.getByLabel('Ações da gestão').inputValue(),'Revisar as escalas.');
  assert.equal(await page.getByLabel('Prazo para as ações').inputValue(),'2027-02-18');
  await page.getByLabel('Resultados e evidências já disponíveis (opcional)').fill('Escalas conferidas.');
  await click('Finalizar Fase II e liberar para ciência');
  await page.getByText('Resultado liberado para ciência.').waitFor();
  actor='another';
  await open();await second.click();
  await page.getByText('Escalas conferidas.').waitFor();
  await page.getByText('Reduzir pendências na próxima medição.').waitFor();
  await fits();
  await click('Estou ciente do resultado apresentado');
  await visible('.sat-end');
  assert.equal(data.get('functionalContributionTotals/another').cents,475);
  assert.deepEqual(errors,[]);
 });
}

test('Banner conjunto em tela pequena abre as quatro edições corretas e acompanha a Fase I sem exigir sugestões',async t=>{
  const browser=await webkit.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:640}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>${css}</style><main></main><script type="module">
      import {phaseOneLink,phaseOneHash} from '/src/phase-one-link.js';
      import {phaseOneBundle,phaseOneReports} from '/communication/phase-one.js';
      import {attachYearPicker} from '/src/year-picker.js';
      import {mount as people} from '/src/modules/indicadores-pessoas/index.js';
      import {mount as client} from '/src/modules/satisfacao-cliente/index.js';
      const receipts=new Set(['pessoas-2026-epidemiological']);
      let life;
      window.confirmations=0;
      addEventListener('communication:activity-completed',()=>window.confirmations++);
      function show(){
        life?.abort();
        const main=document.querySelector('main');
        main.replaceChildren();
        life=new AbortController();
        const link=phaseOneLink(location.hash);
        if(!link)return;
        const mount=link.report?.module==='satisfacao-cliente'?client:people;
        mount(main,{attachYearPicker,signal:life.signal,isCurrent:()=>true,requiredPhase:link,request:async(action,input)=>{
          if(action==='satisfaction.phaseStatus')return {items:phaseOneReports.map(r=>({id:r.id,completed:receipts.has(r.period)}))};
          if(action==='satisfaction.answer')receipts.add(input.period);
          else if(action!=='satisfaction.open')throw Error('Unexpected action');
          return {blocks:[{type:'title',text:'Teste'},{type:'p',text:input.period}],comments:[],actions:[],question:{id:'q',prompt:'Qual prioridade?',options:['A','B','C','D','E'],...(receipts.has(input.period)?{choice:0,correct:1,earned:0,explanation:'A segunda opção foi a mais citada.'}:{})},resultPoints:receipts.has(input.period)?0:null};
        }});
      }
      addEventListener('hashchange',show);
      location.hash=phaseOneHash(phaseOneBundle,'activity-synthetic');
    </script></html>`});
    if(/^\/(?:src\/year-picker|src\/phase-one-link|communication\/phase-one|src\/modules\/(?:indicadores-pessoas|satisfacao-cliente)\/(?:index|report|improvement|survey-fields))\.js$/.test(path))
      return route.fulfill({contentType:'text/javascript',body:readFileSync(path.slice(1))});
    return route.abort();
  });
  await page.goto('https://test.invalid/');
  await page.getByText('1 de 4 ciências registradas').waitFor();
  assert.equal(await page.locator('.sat-indicators .sat-completed').count(),1);
  assert.ok(await page.locator('.sat-indicators').evaluate(el=>{
    const rows=[...el.children].map(b=>b.getBoundingClientRect());
    return rows.every((row,i)=>!i||row.top-rows[i-1].bottom>=14);
  }));
  const back=()=>page.getByRole('button',{name:'Voltar',exact:true}).click();
  for(const [i,period] of ['pessoas-2026-climate','pessoas-2026-stress','2026-1'].entries()){
    await page.locator('.sat-indicators .sat-pending').first().click();
    await page.getByText(period,{exact:true}).waitFor();
    await page.getByRole('button',{name:/^FASE I -/}).click();
    await page.getByRole('radio').first().check();
    await page.getByRole('button',{name:'Enviar resposta'}).click();
    await page.getByText('Você não acertou · 0 pontos',{exact:true}).waitFor();
    await page.getByText('A segunda opção foi a mais citada.').waitFor();
    assert.equal(await page.getByRole('radio').count(),0);
    assert.equal(await page.getByLabel('Interação e sugestões',{exact:true}).isEnabled(),true);
    await back();await back();
    await page.getByText((i+2)+' de 4 ciências registradas').waitFor();
  }
  assert.equal(await page.evaluate(()=>window.confirmations),3);
  assert.equal(await page.locator('.sat-indicators .sat-completed').count(),4);
  assert.equal(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.deepEqual(errors,[]);
});

test('Dados semestrais · escolha do gestor, lançamento e retorno',async t=>{
 for(const [engine,width] of [[chromium,1280],[webkit,360]]){
  const browser=await engine.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:720}});
  page.setDefaultTimeout(6000);
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style><main></main>
   <script type="module">
    import {attachYearPicker} from '/src/year-picker.js';
    import {mount} from '/src/modules/satisfacao-cliente/index.js';
    mount(document.querySelector('main'),{customerEntry:true,attachYearPicker,signal:new AbortController().signal,isCurrent:()=>true,request:async(_,input)=>{
     if(input.mode==='access')return {allowed:[1,2]};
     if(input.mode==='read')return {admin:true,people:[{uid:'a',name:'Gestor'}],published:false,version:0};
     window.last=input;return {};
    }});
   </script>`});
   if(/^\/src\/(?:year-picker|modules\/satisfacao-cliente\/(?:index|improvement|report|survey-fields))\.js$/.test(path))
    return route.fulfill({contentType:'text/javascript',body:readFileSync(path.slice(1))});
   return route.abort();
  });
  await page.goto('http://localhost/');
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('ENTRADA DE DADOS');
  await click('Segundo semestre');
  await page.locator('select').selectOption('a');
  await click('Salvar gestor');
  assert.equal(await page.evaluate(()=>window.last.uid),'a');
  const form=page.locator('.sat-entry');
  assert.ok(await form.evaluate(f=>f.scrollWidth<=f.clientWidth+1));
  assert.equal(await form.locator('input[type=number]').count(),0);
  await form.locator('input[type=file]').setInputFiles({name:'pesquisa.csv',mimeType:'text/csv',buffer:Buffer.from('total;promotores')});
  page.on('dialog',d=>d.accept());
  await click('Enviar arquivo e gerar a Fase I');
  await page.locator('.sat-data-button').waitFor();
  assert.equal(await page.evaluate(()=>window.last.version),1);
  assert.equal(await page.evaluate(()=>window.last.mode),'publish');
  assert.equal(await page.evaluate(()=>window.last.data.ext),'csv');
  await browser.close();
 }
});
