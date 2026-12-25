import test from 'node:test';
import {assertYearLayout} from './helpers/year-picker-layout.js';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
import {chromium,devices,webkit} from 'playwright';

const engine=process.env.QMENTUM_BROWSER==='webkit'?webkit:chromium;
const launchOptions={
 headless:true,
 ...(process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{}),
 ...(process.env.SAHMT_TEST_BROWSER_PATH?{executablePath:process.env.SAHMT_TEST_BROWSER_PATH}:{})
};
const viewports=[['iphone',440,894],['mobile',390,844],['tablet',768,1024],['desktop',1440,1000],['compact',320,568],['landscape',740,430]];

// The fixtures use local modules and PDFs. Keep their server independent of other
// suites' dependency scans, file watchers and hot reloads.
function createMonthlyServer(){
 return createServer({
  cacheDir:'node_modules/.vite-qmentum-monthly',
  optimizeDeps:{noDiscovery:true,include:[]},
  server:{host:'127.0.0.1',port:0,strictPort:false,hmr:false,watch:null}
 });
}

async function fixture(page,base,options={}) {
 const failures=[];
 const record=(url,reason)=>{
  if(url.startsWith(base))failures.push(new URL(url).pathname+' '+reason);
 };
 const failed=req=>record(req.url(),req.failure()?.errorText);
 const response=res=>{if(res.status()>=400)record(res.url(),res.status());};
 page.on('requestfailed',failed);
 page.on('response',response);
 try{
  await page.goto(base+'tests/fixtures/qmentum-runtime.html');
  await page.evaluate(async({base,options})=>{
   const {mountMonthlyFixture}=await import(base+'tests/fixtures/qmentum-monthly-fixture.js');
   window.monthly=await mountMonthlyFixture(document.querySelector('#root'),options);
  },{base,options});
 }catch(error){
  if(failures.length)throw new Error('Falha ao carregar a tela de teste: '+failures.join(', '),{cause:error});
  throw error;
 }finally{
  page.off('requestfailed',failed);
  page.off('response',response);
 }
}

const openEntry=async(page,month)=>{
 await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
 await page.locator('[data-entry-month]').selectOption(String(month));
};
const close=page=>page.locator('[data-qm-close]').click();
const captionText=async(card,context)=>{
 const caption=card.locator('.qm-benchmark-caption');
 await caption.scrollIntoViewIfNeeded();
 assert.equal(await caption.isVisible(),true,context);
 return caption.textContent();
};

test('provisional and informed monthly rates use the numeric color bands without approving or writing data',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  for(const informedOnly of [false,true]){
   const stateLabel=informedOnly?'Taxa informada (sem contagens)':'Definição pendente';
   await fixture(page,base,{definitionsApproved:false,informedOnly});
   const before=await page.evaluate(()=>({rows:window.monthly.rows,definitions:window.monthly.definitions}));
   assert.ok(Object.values(before.definitions.items).every(definition=>definition.approved===false),stateLabel);
   if(informedOnly)assert.ok(before.rows.every(row=>Object.values(row.inputs.counts).every(count=>count===null)),stateLabel);
   const card=page.locator('[data-qm-card="QM01"]');
   assert.match(await captionText(card,stateLabel),/5,00%/);
   const columns=card.locator('[data-state="value"]');
   const expected=Array(6).fill('green');
   assert.deepEqual(await columns.evaluateAll(items=>items.map(item=>item.dataset.qmRateBand)),expected,stateLabel);
   assert.ok((await columns.evaluateAll(items=>items.map(item=>item.getAttribute('aria-label')))).every(label=>label.includes(stateLabel)),stateLabel);
   const fills=await columns.locator('i').evaluateAll(bars=>bars.map(bar=>getComputedStyle(bar).backgroundColor));
   assert.equal(new Set(fills).size,1,stateLabel);
   assert.equal(await card.locator('[data-state="missing"]').count(),5,stateLabel);
   assert.equal(await card.locator('[data-state="missing"][data-qm-rate-band]').count(),0,stateLabel);
   if(informedOnly){
    assert.equal(await card.locator('[data-qm-column="2"] .qm-annual-value').textContent(),'0,50%');
    assert.equal(await card.locator('[data-qm-column="4"] .qm-annual-value').textContent(),'1,00%');
   }
   assert.deepEqual(await page.evaluate(()=>({rows:window.monthly.rows,definitions:window.monthly.definitions})),before,stateLabel);
   assert.deepEqual(await page.evaluate(()=>window.monthly.writes),[],stateLabel);
  }
 }finally{await browser?.close();await server.close();}
});

test('published references supersede legacy and future targets without rewriting historical records',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base,{futureDefinition:true});
  const local=page.locator('[data-qm-card="QM01"]');
  assert.match(await captionText(local,'QM01 current reference'),/Limite máximo: ≤ 5,00%/);
  assert.deepEqual(await local.locator('[data-state="value"]').evaluateAll(items=>items.map(item=>item.dataset.qmRateBand)),Array(6).fill('green'));
  assert.match(await local.locator('[data-qm-column="7"] [data-qm-threshold="limit"]').getAttribute('title'),/≤ 5,00%/);
  const adopted=page.locator('[data-qm-card="QM05"]');
  assert.match(await captionText(adopted,'QM05 current reference'),/Limite máximo: < 20,00%/);
  assert.equal(await adopted.locator('[data-qm-reference-adopted]').getAttribute('data-qm-reference-adopted'),'2026-12-08');
  await adopted.locator('.qm-benchmark-details > summary').click();
  assert.match(await adopted.locator('.qm-benchmark-details').innerText(),/aplicada à comparação de todo o período/);
  assert.match(await adopted.locator('.qm-benchmark-details a').first().getAttribute('href'),/einstein\.br/);
  assert.equal(await page.evaluate(()=>window.monthly.writes.length),0);
  // An extreme month must not make artificial minimum bar heights cross the reference.
  await page.evaluate(async base=>{
   const {annualColumnChart}=await import(base+'src/qmentum-charts.js');
   document.querySelector('#root').innerHTML=annualColumnChart([0,.01,1].map((ratio,index)=>({month:index+1,result:{ratio,status:'VALID'}})),3,'lower',{benchmark:{target:.03,targetInclusive:false}});
  },base);
  const lowBars=await page.locator('[data-qm-column]').evaluateAll(columns=>columns.slice(0,2).map(column=>({
   height:column.querySelector('i').getBoundingClientRect().height,
   half:Number.parseFloat(getComputedStyle(column.querySelector('[data-qm-threshold="half"]')).bottom)
  })));
  assert.equal(lowBars[0].height,0);
  assert.ok(lowBars[1].height>0&&lowBars[1].height<lowBars[1].half);
 }finally{await browser?.close();await server.close();}
});

test('users without registry management can give acknowledgement from the team directory',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(base+'tests/fixtures/qmentum-runtime.html');
  await page.evaluate(async base=>{
   const {mountTeamAnalysisDirectory}=await import(base+'src/qmentum-team-directory.js');
   const entry={unitId:'synthetic-a',unitName:'Unidade sintética',year:2026,quarter:1,indicatorId:'QM01'};
   const result={meta:{...entry,target:null},analysis:'Análise sintética.',effectiveness:'Eficácia não verificável.',choices:{},action:null};
   let acknowledged=false;
   await mountTeamAnalysisDirectory(document.querySelector('#root'),{isCurrent:()=>true,repository:{
    teamDirectory:async()=>({entries:[entry],next:null}),
    teamAnalysis:async(_,options)=>{
     if(!options.participantOnly)throw Error('Missing participant scope');
     return {summary:{phase:'ACK_OPEN',meta:result.meta,result},receipt:{acknowledged},manager:false};
    },
    writeTeamAnalysis:async({command,unitId})=>{
     if(command!=='ACK'||unitId!==entry.unitId||acknowledged)throw Error('Invalid acknowledgement');
     acknowledged=true;
    }
   }});
  },base);
  await page.getByRole('button',{name:/Taxa de mudança de técnica anestésica/}).click();
  const dialog=page.locator('dialog[open]');
  const button=name=>dialog.getByRole('button',{name,exact:true});
  assert.equal(await button('RESULTADO FINAL').getAttribute('data-team-tone'),'YELLOW');
  await button('RESULTADO FINAL').click();
  assert.equal(await button('ENCERRAR CIÊNCIA').count(),0);
  await button('DAR CIÊNCIA').click();
  await dialog.getByText('Ciência registrada.',{exact:true}).waitFor();
  await button('VOLTAR').click();
  assert.equal(await button('RESULTADO FINAL').getAttribute('data-team-tone'),'GREEN');
 }finally{await browser?.close();await server.close();}
});

test('team analysis opens acknowledgement after completion and records one credit or debit per participant',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,origin+server.config.base,{team:true});
  const dialog=page.locator('dialog[open]');
  const button=name=>dialog.getByRole('button',{name,exact:true});
  await page.locator('[data-qm-indicator="QM01"]').click();
  await button('1º TRIMESTRE 2026').click();
  await button('ANÁLISE DA EQUIPE').click();
  await dialog.getByText('USAR MODELO DO CHATGPT',{exact:true}).click();
  assert.match(await dialog.getByLabel('Prompt com dados fictícios').inputValue(),/Exemplo fictício/);
  const template={cause:['Causa A','Causa B','Causa C'],priority:['Prioridade A','Prioridade B','Prioridade C'],
   action:['Revisar formulário A','Revisar formulário B','Revisar formulário C']};
  await dialog.getByLabel('Resposta do ChatGPT em JSON').fill(JSON.stringify(template));
  await button('CARREGAR MODELO').click();
  await button('MONTAR COM O MODELO').waitFor();
  assert.equal(await page.evaluate(()=>window.monthly.team),undefined);
  await button('MONTAR COM O MODELO').click();
  await button('FINALIZAR ANÁLISE').waitFor();
  await close(page);
  assert.equal(await button('ANÁLISE DA EQUIPE').getAttribute('data-team-tone'),'RED');
  await button('ANÁLISE DA EQUIPE').click();
  for(const option of ['Problema A','Causa A','Prioridade A','Revisar formulário A']){
   await dialog.getByRole('radio',{name:option,exact:true}).check();
  }
  await button('ENVIAR').click();
  await dialog.getByText('Resposta enviada.',{exact:true}).waitFor();
  await button('FINALIZAR ANÁLISE').click();
  await dialog.getByLabel('Prazo para execução').fill('2026-07-01');
  await dialog.getByLabel('Tratativas realizadas').fill('Versão revisada e conferida.');
  await button('REGISTRAR RESULTADO').click();
  await dialog.getByText('Votação encerrada.',{exact:true}).waitFor();
  await close(page);
  assert.equal(await button('RESULTADO FINAL').getAttribute('data-team-tone'),'RED');
  await button('RESULTADO FINAL').click();
  assert.equal(await dialog.getByLabel('Prazo para execução').count(),1);
  assert.equal(await dialog.getByLabel('Resultado e evidência da ação').count(),1);
  assert.equal(await dialog.locator('.qm-phase2-action').count(),1);
  const originalViewport=page.viewportSize();
  for(const viewport of [{width:390,height:844},{width:740,height:430},{width:1440,height:1000}]){
   await page.setViewportSize(viewport);
   await dialog.locator('.qm-phase2-release').scrollIntoViewIfNeeded();
   const bounds=await dialog.evaluate(node=>{
    const rect=node.getBoundingClientRect(),body=node.querySelector('.qm-dialog__body'),
     footer=node.querySelector('.qm-dialog__footer').getBoundingClientRect(),
     release=node.querySelector('.qm-phase2-release').getBoundingClientRect();
    const bodyRect=body.getBoundingClientRect();
    return {fits:rect.left>=-1&&rect.right<=innerWidth+1&&rect.top>=-1&&rect.bottom<=innerHeight+1,
     centered:Math.abs((rect.left+rect.right)/2-innerWidth/2)<=2,
     noHorizontalScroll:body.scrollWidth<=body.clientWidth+1,
     footerVisible:footer.bottom<=innerHeight+1,
     releaseReachable:release.top>=bodyRect.top-1&&release.bottom<=bodyRect.bottom+1};
   });
   assert.deepEqual(bounds,{fits:true,centered:true,noHorizontalScroll:true,footerVisible:true,releaseReachable:true},JSON.stringify(viewport));
  }
  await page.setViewportSize(originalViewport);
  await button('LIBERAR CIÊNCIA PARA A EQUIPE').click();
  await button('DAR CIÊNCIA').waitFor();
  await close(page);
  assert.equal(await button('RESULTADO FINAL').getAttribute('data-team-tone'),'YELLOW');
  await button('RESULTADO FINAL').click();
  await button('DAR CIÊNCIA').click();
  await dialog.getByText('Ciência registrada.',{exact:true}).waitFor();
  await close(page);
  assert.equal(await button('RESULTADO FINAL').getAttribute('data-team-tone'),'GREEN');
  await button('RESULTADO FINAL').click();
  await button('ENCERRAR CIÊNCIA').click();
  await button('ENCERRAR CIÊNCIA').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.monthly.team.phase),'CLOSED');
  assert.deepEqual(await page.evaluate(()=>window.monthly.teamScores.map(({stage,points})=>[stage,points])),
   [['team',1],['team',-1],['ack',1],['ack',-1]]);
 }finally{await browser?.close();await server.close();}
});

test('the annual indicator panel opens directly with read-only charts and dedicated analysis buttons',async()=>{
 await mkdir('.local-preview/qmentum',{recursive:true});
 const server=await createMonthlyServer();let browser;
 try {
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  for(const [name,width,height] of viewports){
   const mobileContext=name==='iphone'&&engine===webkit?devices['iPhone 15 Pro Max']:{};
   const page=await browser.newPage({...mobileContext,viewport:{width,height}}),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await fixture(page,base);
   assert.equal(await page.getByRole('heading',{level:1,name:'Indicadores Essenciais'}).count(),1,name);
   const year=page.locator('#qm-year');
   assert.equal(await year.inputValue(),'2026',name);
   assert.equal(await page.getByText('Ferramentas',{exact:true}).count(),0,name);
   await assertYearLayout(page, page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}));
   assert.ok(await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).evaluate(node=>node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight),name);
   assert.equal(await page.locator('.qm-color-guide').count(),0,name);
   await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
   const entryBanner=page.getByRole('dialog',{name:'Entrada de dados'});
   const entryBounds=await entryBanner.boundingBox();
   assert.ok(Math.abs(entryBounds.x+entryBounds.width/2-width/2)<1&&Math.abs(entryBounds.y+entryBounds.height/2-height/2)<1,name);
   for(const selector of ['h3','.qm-entry-period','.qm-banner__actions']){
    const bounds=await entryBanner.locator(selector).boundingBox();
    assert.ok(Math.abs(bounds.x+bounds.width/2-width/2)<1,name);
   }
   for(const label of ['Entrada Manual','Escanear Imagem'])
    assert.equal(await entryBanner.getByRole('button',{name:label,exact:true}).isVisible(),true,name);
   await close(page);
   await page.locator('dialog[open]').waitFor({state:'detached'});
   assert.equal(await page.locator('.qm-indicator').count(),19,name);
   assert.deepEqual(await page.locator('.qm-indicator').evaluateAll(cards=>cards.map(card=>card.dataset.qmCard)),
    ['QM01','QM02','QM04','QM05','QM06','QM08','QM09','QM10','QM15','QM16','QM03','QM07','QM11','QM12','QM13','QM14','QM17','QM18','fasting'],name);
   assert.equal(await page.locator('[data-qm-month]').count(),0,name);
   const first=page.locator('[data-qm-card="QM01"]');
   assert.equal(await first.evaluate(node=>node.matches('button,a,[role="button"],[tabindex]')),false,name);
   assert.doesNotMatch(await first.innerText(),/QM01|Evolução mensal|Junho de 2026/);
   assert.match(await captionText(first,name),/Limite máximo: ≤ 5,00%/,name);
   assert.equal(await page.locator('[data-qm-limit-state="undefined"]').count(),0,name);
   assert.equal(await page.locator('[data-qm-reference-adopted]').count(),19,name);
   const chart=first.locator('figure[aria-label="Evolução mensal"]');
   assert.equal(await chart.count(),1,name);
   const bands=await chart.locator('[data-state="value"]').evaluateAll(items=>items.map(item=>item.dataset.qmRateBand));
   assert.deepEqual(bands,Array(6).fill('green'),name);
   assert.equal(await chart.locator('[data-state="missing"][data-qm-rate-band]').count(),0,name);
   const fills=await chart.locator('[data-state="value"] i').evaluateAll(bars=>bars.map(bar=>getComputedStyle(bar).backgroundColor));
   assert.equal(new Set(fills).size,1,name);
   assert.equal(await chart.locator('[data-qm-threshold="limit"]').count(),11,name);
   assert.equal(await chart.locator('[data-qm-threshold="half"]').count(),11,name);
   const airway=page.locator('[data-qm-card="QM02"]');
   const airwayCaption=await captionText(airway,name);
   assert.match(airwayCaption,/Limite máximo: ≤ 2,00%/,name);
   assert.match(airwayCaption,/institucional/i,name);
   const safeSurgery=page.locator('[data-qm-card="QM18"]');
   assert.match(await captionText(safeSurgery,name),/Limite mínimo: ≥ 95,00%/,name);
   assert.equal(await safeSurgery.locator('[data-state="value"][data-qm-rate-band="green"]').count(),6,name);
   assert.equal(await first.evaluate(card=>getComputedStyle(card).backgroundColor),'rgb(173, 205, 224)',name);
   assert.equal(await safeSurgery.evaluate(card=>getComputedStyle(card).backgroundColor),'rgb(167, 201, 177)',name);
   const betterWhenHigh=page.locator('[data-qm-card="QM11"] [data-state="value"]');
   assert.deepEqual(await betterWhenHigh.evaluateAll(items=>items.map(item=>item.dataset.qmRateBand)),['green','green','yellow','yellow','yellow','yellow'],name);
   await page.locator('.qm-grid').evaluate(node=>{node.scrollTop=0;});
   const cardBox=await first.boundingBox();
   const analysisButton=first.getByRole('button',{name:/^ANÁLISE DO INDICADOR: /});
   assert.equal(await analysisButton.textContent(),'ANÁLISE DO INDICADOR',name);
   const analysisBox=await analysisButton.boundingBox();
   assert.ok(Math.abs(cardBox.x+cardBox.width/2-analysisBox.x-analysisBox.width/2)<1,name);
   assert.deepEqual(await first.locator('.qm-annual-month').allTextContents(),['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov'],name);
   assert.deepEqual(await first.locator('.qm-annual-value').allTextContents(),['0,25%','0,50%','0,75%','1,00%','1,25%','1,50%','—','—','—','—','—'],name);
   assert.equal(await first.locator('[data-state="missing"]').count(),5,name);
   const columns=await chart.locator('[data-state="value"]').evaluateAll(items=>items.map(item=>{
    const bar=item.querySelector('i').getBoundingClientRect();
    const value=item.querySelector('.qm-annual-value').getBoundingClientRect();
    const month=item.querySelector('.qm-annual-month').getBoundingClientRect();
    return {height:bar.height,labelGap:bar.top-value.bottom,monthGap:month.top-bar.bottom};
   }));
   assert.ok(columns[0].height>0&&columns[0].height<columns.at(-1).height,name);
   assert.ok(columns.every(column=>column.labelGap>=0&&column.labelGap<=4),name);
   assert.ok(columns.every(column=>column.monthGap===columns[0].monthGap),name);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
   const exitButton=await page.locator('.qm-home-button').boundingBox();assert.ok(exitButton.y>=0&&exitButton.y+exitButton.height<=height+1,name);
   if(name==='mobile')await page.screenshot({path:'.local-preview/qmentum/annual-design-mobile.png'});
   await first.locator('h2').click();
   assert.equal(await page.locator('dialog[open]').count(),0,name);
   await page.locator('[data-qm-indicator="QM18"]').scrollIntoViewIfNeeded();
   const scroll=await page.locator('.qm-grid').evaluate(node=>node.scrollTop);
   await page.locator('[data-qm-indicator="QM18"]').click();
   const analysis=page.locator('dialog[open]');
   const indicatorName='Efetividade do Protocolo de Cirurgia Segura';
   const quarterHeading=analysis.getByRole('heading',{name:`Análises trimestrais ${indicatorName}`,exact:true});
   assert.equal(await quarterHeading.count(),1,name);
   assert.equal(await analysis.locator('.qm-banner__icon').isVisible(),true,name);
   if(name==='iphone')await page.screenshot({path:'.local-preview/qmentum/quarter-banner-iphone.png'});
   const quarters=[1,2,3,4].map(quarter=>`${quarter}º TRIMESTRE 2026`);
   assert.deepEqual(await analysis.locator('[data-qm-quarter]').allTextContents(),quarters,name);
   assert.equal(await analysis.getByRole('button').count(),5,name);
   const banner=await analysis.boundingBox();
   const heading=await quarterHeading.boundingBox();
   const grid=await analysis.locator('.qm-banner__actions').boundingBox();
   const bannerCenter=banner.x+banner.width/2;
   assert.ok(Math.abs(bannerCenter-width/2)<1&&Math.abs(banner.y+banner.height/2-height/2)<1,name);
   assert.ok(Math.abs(heading.x+heading.width/2-bannerCenter)<1&&Math.abs(grid.x+grid.width/2-bannerCenter)<1,name);
   assert.ok(banner.y+banner.height-(grid.y+grid.height)<40,name);
   assert.equal(await analysis.getByRole('heading').evaluate(node=>getComputedStyle(node).outlineStyle),'none',name);
   assert.ok(grid.y>heading.y+heading.height&&grid.y+grid.height<banner.y+banner.height,name);
   for(const [index,label] of quarters.entries()){
    await analysis.getByRole('button',{name:label,exact:true}).click();
    const actionsHeading=analysis.getByRole('heading',{name:`${label} ${indicatorName}`,exact:true});
    await actionsHeading.waitFor();
    assert.deepEqual(await analysis.locator('.qm-banner__actions button').allTextContents(),['ANÁLISE DA EQUIPE','RESULTADO FINAL'],name);
    assert.equal(await analysis.getByRole('button',{name:'ANÁLISE DA EQUIPE',exact:true}).isDisabled(),true,name);
    assert.equal(await page.evaluate(()=>window.monthly.quarterlyReads.length),index,name);
    await analysis.getByRole('button',{name:'RESULTADO FINAL',exact:true}).click();
    await analysis.getByText(`${index+1}º trimestre · 2026`,{exact:true}).waitFor();
    assert.equal(await analysis.getByText(indicatorName,{exact:true}).count(),1,name);
    assert.equal(await analysis.getByText('Análise trimestral sintética.',{exact:true}).count(),index===0?1:0,name);
    await close(page);
    await actionsHeading.waitFor();
    await close(page);
    await quarterHeading.waitFor();
   }
   assert.deepEqual(await page.evaluate(()=>window.monthly.quarterlyReads),
    [1,2,3,4].map(quarter=>['synthetic-a',2026,quarter,'QM18']),name);
   await analysis.getByRole('button',{name:'Fechar',exact:true}).click();
   assert.ok(Math.abs(await page.locator('.qm-grid').evaluate(node=>node.scrollTop)-scroll)<2,name);
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.qmIndicator),'QM18',name);
   assert.deepEqual(errors,[],name);
   await page.close();
  }
 }finally{await browser?.close();await server.close();}
});

test('year selection and the shared entry modal keep each month isolated',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port,base=origin+server.config.base;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await fixture(page,base,{withPrints:true,legacy:true});
  await page.getByRole('button',{name:'ENTRADA DE DADOS',exact:true}).click();
  assert.equal(await page.locator('[data-entry-year]').inputValue(),'2026');
  assert.equal(await page.locator('[data-entry-month]').inputValue(),'11');
  await close(page);
  await openEntry(page,6);
  await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  assert.equal(await page.locator('[data-count="anestheticProcedures"]').inputValue(),'');
  await close(page);await close(page);
  await openEntry(page,8);
  await page.getByRole('button',{name:'Escanear Imagem',exact:true}).click();
  assert.equal(await page.locator('[data-monthly-print]').count(),4);
  await page.getByRole('button',{name:'Executar leitura dos prints',exact:true}).click();
  assert.equal(await page.locator('[data-monthly-errors] li').count(),4);
  assert.equal(await page.evaluate(()=>window.monthly.writes.length),0);
  await close(page);
  assert.equal(await page.locator('[data-entry-month]').inputValue(),'8');
  await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  assert.equal(await page.locator('#qm-dialog-title').innerText(),'AGOSTO - 2026');
  await page.locator('[data-count="surgical"]').fill('1000');
  await page.locator('[data-count="techniqueChanges"]').fill('0');
  await page.locator('dialog [data-qm-close]').click();
  await page.waitForFunction(()=>window.monthly.writes.length===1&&document.querySelector('.qm-status')?.textContent.includes('salva no FC'));
  assert.deepEqual(await page.evaluate(()=>{const w=window.monthly.writes[0];return [w.unitId,w.year,w.month,w.referenceDate,w.inputs.counts.techniqueChanges];}),['synthetic-a',2026,8,'2026-08-01',0]);
  await close(page);
  const august=page.locator('[data-qm-card="QM01"] [data-qm-column="8"]');
  assert.equal(await august.getAttribute('data-state'),'zero');
  assert.equal(await august.locator('.qm-annual-value').innerText(),'0,00%');
  await openEntry(page,2);
  const entryYear=page.getByLabel('Ano',{exact:true});
  await entryYear.selectOption('2027');
  assert.equal(await page.locator('#qm-year').inputValue(),'2026');
  await page.evaluate(()=>window.monthly.failedYear=2027);
  await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  await page.getByRole('dialog',{name:'Entrada de dados'}).getByText(/Não foi possível concluir/).waitFor();
  assert.equal(await entryYear.inputValue(),'2027');
  assert.equal(await page.locator('#qm-year').inputValue(),'2026');
  await page.evaluate(()=>window.monthly.failedYear=null);
  await page.getByRole('button',{name:'Escanear Imagem',exact:true}).click();
  await page.getByRole('dialog',{name:'Escanear Imagem'}).getByText(/Fevereiro de 2027/).waitFor();
  await close(page);
  assert.equal(await entryYear.inputValue(),'2027');
  assert.equal(await page.locator('[data-entry-month]').inputValue(),'2');
  await page.getByRole('button',{name:'Entrada Manual',exact:true}).click();
  assert.equal(await page.locator('#qm-dialog-title').innerText(),'FEVEREIRO - 2027');
  await page.locator('[data-count="surgical"]').fill('2000');
  await page.locator('dialog [data-qm-close]').click();
  await page.waitForFunction(()=>window.monthly.writes.length===2&&document.querySelector('.qm-status')?.textContent.includes('salva no FC'));
  assert.deepEqual(await page.evaluate(()=>window.monthly.writes.map(w=>[w.year,w.month,w.referenceDate])),[[2026,8,'2026-08-01'],[2027,2,'2027-02-01']]);
  await close(page);
  assert.equal(await page.locator('#qm-year').inputValue(),'2027');
  await page.locator('[data-qm-indicator="QM01"]').click();
  assert.equal(await page.getByRole('button',{name:'1º TRIMESTRE 2027',exact:true}).count(),1);
  await close(page);
  await page.getByText('Nenhuma competência disponível neste ano.').first().waitFor();
  await page.locator('#qm-year').selectOption('2026');
  await page.locator('[data-qm-card="QM01"] [data-qm-column="8"][data-state="zero"]').waitFor();
  await openEntry(page,8);
  await page.getByText('Histórico e outras opções',{exact:true}).click();
  await page.getByRole('button',{name:'Importação histórica de imagens',exact:true}).click();
  await page.getByRole('heading',{name:'ENTRADA POR PRINTS'}).waitFor();
  await close(page);
  await page.getByRole('heading',{name:'Entrada de dados'}).waitFor();
  assert.equal(await page.locator('[data-entry-month]').inputValue(),'8');
  await close(page);
  await fixture(page,base,{closedMonth:6});
  await openEntry(page,6);
  assert.equal(await page.getByRole('button',{name:'Escanear Imagem',exact:true}).isEnabled(),false);
  await page.locator('.qm-entry-period').getByRole('button',{name:'Ano seguinte'}).click();
  assert.equal(await page.locator('[data-entry-year]').inputValue(),'2027');
  assert.equal(await page.locator('.qm-entry-period .sahmt-year-notice').innerText(),'Data futura · Ano atual 2026');
  assert.equal(await page.getByRole('button',{name:'Escanear Imagem',exact:true}).isEnabled(),true);
  await page.locator('[data-entry-year]').selectOption('2026');
  assert.equal(await page.getByRole('button',{name:'Escanear Imagem',exact:true}).isEnabled(),false);
  await page.locator('[data-entry-month]').selectOption('7');
  assert.equal(await page.getByRole('button',{name:'Escanear Imagem',exact:true}).isEnabled(),true);
  await fixture(page,base,{role:'collector',withPrints:true});
  await openEntry(page,11);
  assert.equal(await page.getByRole('button',{name:'Escanear Imagem',exact:true}).isEnabled(),false);
  assert.equal(await page.getByRole('button',{name:'Entrada Manual',exact:true}).isEnabled(),true);
 }finally{await browser?.close();await server.close();}
});

test('jejum usa as próprias contagens por competência, separado de cirurgia segura',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const base='http://127.0.0.1:'+server.httpServer.address().port+server.config.base;
  browser=await engine.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await fixture(page,base);
  const card=page.locator('[data-qm-card="fasting"]');
  assert.equal(await card.locator('[data-state="value"]').count(),0);
  await card.getByRole('button',{name:'Dados mensais de jejum'}).click();
  await page.locator('[data-fasting-month]').selectOption('4');
  await page.getByLabel('Total de pacientes avaliados').fill('20');
  await page.getByLabel('Pacientes com jejum de até 8 horas').fill('18');
  await page.getByRole('button',{name:'Salvar dados de jejum'}).click();
  await page.getByText('Dados de jejum salvos.').waitFor();
  await close(page);
  assert.equal(await card.locator('[data-qm-column="4"] .qm-annual-value').textContent(),'90,00%');
  assert.equal(await card.locator('[data-qm-column="4"]').getAttribute('data-qm-rate-band'),'yellow');
  assert.match(await captionText(card,'Jejum'),/Limite mínimo: ≥ 95,00%/);
  assert.equal(await card.locator('[data-state="missing"]').count(),10);
  assert.ok(await page.locator('[data-qm-card="QM18"]').count());
  await openEntry(page,4);
  await page.getByRole('button',{name:'Jejum pré-operatório',exact:true}).click();
  assert.equal(await page.getByLabel('Total de pacientes avaliados').inputValue(),'20');
 }finally{await browser?.close();await server.close();}
});

test('abre as fichas técnicas vinculadas em outra aba e mantém acesso em anos sem dados',async()=>{
 const server=await createMonthlyServer();let browser;
 try{
  await server.listen();const base='http://127.0.0.1:'+server.httpServer.address().port+server.config.base;
  browser=await engine.launch(launchOptions);
  const context=await browser.newContext({viewport:{width:360,height:760}});
  const page=await context.newPage();
  const pdfUrl='https://drive.google.com/file/d/1tqlIXDnWLLqM_oSVpSeSwp883113xgpH/view';
  await context.route('https://drive.google.com/file/d/**',route=>route.fulfill({contentType:'text/plain',body:'Prévia externa'}));
  await fixture(page,base);
  assert.equal(await page.locator('.qm-benchmark-caption .qm-technical-sheet').count(),19);
  const card=page.locator('[data-qm-card="QM01"]');
  const link=card.getByRole('link',{name:/Ficha Técnica/});
  assert.equal(await link.getAttribute('href'),pdfUrl);
  const placement=await link.evaluate(node=>{
   const linkBox=node.getBoundingClientRect(),textBox=node.previousElementSibling.getBoundingClientRect();
   return {beside:linkBox.left>=textBox.right,aligned:Math.abs(linkBox.top-textBox.top)<2};
  });
  assert.deepEqual(placement,{beside:true,aligned:true});
  const [opened]=await Promise.all([page.waitForEvent('popup'),link.click()]);
  await opened.waitForURL(pdfUrl);
  assert.ok(page.url().startsWith(base));
  await opened.close();
  const localSheets={
   QM08:'ficha-tecnica-hipoglicemia-perioperatoria.pdf',
   QM18:'ficha-tecnica-cirurgia-segura.pdf',
   fasting:'ficha-tecnica-jejum-pre-operatorio.pdf'
  };
  for(const [id,file] of Object.entries(localSheets)){
   const sheet=page.locator('[data-qm-card="'+id+'"]').getByRole('link',{name:/Ficha Técnica/});
   const pdfUrl=new URL(await sheet.getAttribute('href'),base).href;
   assert.equal(pdfUrl,base+'assets/qmentum/'+file);
   assert.equal(await sheet.getAttribute('target'),'_blank');
   const response=await context.request.get(pdfUrl);
   assert.equal(response.status(),200);
   assert.match(response.headers()['content-type'],/^application\/pdf/);
   assert.equal((await response.body()).toString('ascii',0,5),'%PDF-');
  }
  await page.locator('#qm-year').selectOption('2027');
  await card.getByText('Nenhuma competência disponível neste ano.').waitFor();
  assert.equal(await link.getAttribute('href'),pdfUrl);
 }finally{await browser?.close();await server.close();}
});
