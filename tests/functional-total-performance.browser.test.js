import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,webkit} from 'playwright';

const engine=process.env.SAHMT_BROWSER_ENGINE==='webkit'?webkit:chromium;
const localChromiumFallback=engine===chromium&&!process.env.CI&&!existsSync(chromium.executablePath())&&
 existsSync('/usr/bin/chromium')&&existsSync('/usr/lib/chromium/chromium');
const executablePath=process.env.SAHMT_TEST_BROWSER_PATH||(localChromiumFallback?'/usr/bin/chromium':undefined);
const launchOptions={headless:true,...(executablePath?{executablePath}:{}),
 ...(engine===chromium&&process.env.QMENTUM_BROWSER_CHANNEL?{channel:process.env.QMENTUM_BROWSER_CHANNEL}:{})};

async function preview(run){
 const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}});let browser;
 try{
  browser=await engine.launch(launchOptions);await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  await run({browser,origin,base:origin+server.config.base});
 }finally{await browser?.close();await server.close();}
}
async function fixture(page,origin,base){
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(base+'tests/fixtures/functional-total-performance.html');
 await page.waitForFunction(()=>typeof window.renderFunctionalTotalFixture==='function');
}

test('esfera preenchida e botões em sequência cabem a 320 px, com faixas acessíveis',{timeout:90000},async()=>{
 await preview(async({browser,origin,base})=>{
  const screenshotDirectory=new URL('../.local-preview/',import.meta.url);
  await mkdir(screenshotDirectory,{recursive:true});
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:1200,height:900}]){
   const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await fixture(page,origin,base);
   for(const [value,tone,fill]of [[40,'low','rgb(180, 35, 42)'],[50,'medium','rgb(240, 195, 60)'],[80,'high','rgb(20, 108, 67)'],[99.99,'high','rgb(20, 108, 67)'],[100,'high','rgb(20, 108, 67)'],[null,'pending','rgb(228, 233, 238)']]){
    await page.evaluate(options=>window.renderFunctionalTotalFixture(options),{activityPercentage:value,functionalPercentage:value,subjectName:'Pessoa sintética para teste de desempenho',
     activityReference:'7 de dezembro de 2026 às 10:30, referência sintética '+ 'x'.repeat(90)});
    await page.locator('.functional-detail-body').evaluate(node=>{node.scrollTop=0;});
    const first=page.locator('[data-fk-activities]'),second=page.locator('[data-fk-source="functionalAssessment"]'),sphere=page.locator('[data-fk-final]');
    const one=await first.boundingBox(),two=await second.boundingBox();
    assert.ok(one.height>=44&&two.height>=44&&two.y>=one.y+one.height,JSON.stringify({viewport,one,two}));
    const geometry=await sphere.evaluate(node=>{
     const r=node.getBoundingClientRect(),style=getComputedStyle(node);
     return {width:r.width,height:r.height,fill:style.backgroundColor,color:style.color,radius:style.borderRadius,
      parentWidth:node.parentElement.clientWidth,textFits:node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight};
    });
    assert.equal(await sphere.getAttribute('data-tone'),tone);
    assert.equal(geometry.fill,fill);assert.equal(geometry.radius,'50%');
    assert.ok(geometry.width>=180&&geometry.width<=geometry.parentWidth&&Math.abs(geometry.width-geometry.height)<1&&geometry.textFits,JSON.stringify({viewport,geometry}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
     document.querySelector('.functional-detail-body').scrollWidth<=document.querySelector('.functional-detail-body').clientWidth));
    const contrast=await sphere.evaluate(node=>{
     const color=value=>value.match(/[\d.]+/g).slice(0,3).map(Number);
     const luminance=rgb=>rgb.map(value=>{value/=255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;})
      .reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
     const style=getComputedStyle(node),a=luminance(color(style.color)),b=luminance(color(style.backgroundColor));
     return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    });
    assert.ok(contrast>=4.5,JSON.stringify({tone,contrast}));
    if(viewport.width===320&&(tone!=='high'||value===100)){
     await sphere.scrollIntoViewIfNeeded();
     await page.screenshot({path:fileURLToPath(new URL(`functional-total-${engine.name()}-${tone}-320.png`,screenshotDirectory)),fullPage:true});
    }
   }
   assert.deepEqual(errors,[]);await page.close();
  }
 });
});

test('botões têm navegação por teclado, estados sem zero fictício e bloqueio funcional explícito',{timeout:30000},async()=>{
 await preview(async({browser,origin,base})=>{
  const page=await browser.newPage({viewport:{width:320,height:568}});await fixture(page,origin,base);
  await page.evaluate(()=>window.renderFunctionalTotalFixture({activityState:'loading'}));
  const activities=page.getByRole('button',{name:/DESEMPENHO EM ATIVIDADES/});
  const functional=page.getByRole('button',{name:/DESEMPENHO FUNCIONAL/});
  assert.match(await activities.textContent(),/Carregando/);assert.equal(await activities.getAttribute('aria-busy'),'true');
  assert.match(await page.locator('[data-fk-final]').textContent(),/Aguardando resultados/);
  await activities.focus();await page.keyboard.press('Enter');await page.keyboard.press('Tab');
  assert.equal(await functional.evaluate(node=>document.activeElement===node),true);
  await page.keyboard.press('Space');assert.deepEqual(await page.evaluate(()=>window.functionalActions),['activities','functionalAssessment']);
  await page.evaluate(()=>window.renderFunctionalTotalFixture({activityPercentage:80,canOpenFunctional:false}));
  assert.equal(await functional.isDisabled(),true);assert.equal(await activities.isEnabled(),true);
  assert.match(await page.locator('[data-fk-final]').textContent(),/Aguardando avaliação/);
  assert.doesNotMatch(await page.locator('[data-fk-final]').textContent(),/\d+%/);
  await page.evaluate(()=>window.renderFunctionalTotalFixture({activityPercentage:60,functionalPercentage:60.0078125}));
  assert.equal(await page.locator('[data-fk-final]').getAttribute('data-tone'),'high');
  assert.match(await page.locator('[data-fk-final]').textContent(),/>60%/);
 });
});

test('banner de atividades da classificação se ajusta ao conteúdo e mantém o botão Voltar visível',{timeout:30000},async()=>{
 await preview(async({browser,origin,base})=>{
  for(const viewport of [{width:320,height:568},{width:1200,height:900}]){
   const page=await browser.newPage({viewport});
   await fixture(page,origin,base);
   await page.evaluate(()=>{
    const dialog=document.querySelector('#fk-detail');
    dialog.classList.add('functional-ranking-person','functional-activity-banner');
    const title=dialog.querySelector('h2');
    title.setAttribute('data-fk-ranking-title','');
    title.textContent='Atividades pontuadas';
    const name=document.createElement('p');
    name.setAttribute('data-ranking-person-name','');
    name.textContent='Pessoa integrante do grupo';
    title.after(name);
    dialog.querySelector('.functional-detail-back').textContent='Voltar aos integrantes';
    dialog.querySelector('[data-fk-detail-body]').innerHTML='<section data-activity-banner><p role="status">Carregando atividades…</p></section>';
   });
   const dialog=page.locator('#fk-detail'),content=page.locator('[data-activity-banner]');
   const geometry=()=>dialog.evaluate(node=>{
    const box=node.getBoundingClientRect();
    const body=node.querySelector('[data-fk-detail-body]');
    const footer=node.querySelector('footer').getBoundingClientRect();
    const content=body.firstElementChild.getBoundingClientRect();
    return {centerX:box.left+box.width/2,centerY:box.top+box.height/2,height:box.height,
     footerBottom:footer.bottom,contentCenter:content.left+content.width/2,
     viewportHeight:body.clientHeight,scrollHeight:body.scrollHeight};
   });
   const compact=await geometry();
   assert.ok(compact.height<240&&compact.scrollHeight===compact.viewportHeight,JSON.stringify(compact));
   const card='<section class="functional-score-topic-card"><h4><button class="fk-topic-button">Treinamentos - SAHMT</button></h4></section>';
   await content.evaluate((node,card)=>{node.innerHTML=card.repeat(24);},card);
   const expanded=await geometry();
   assert.ok(expanded.height>compact.height&&expanded.scrollHeight>expanded.viewportHeight,JSON.stringify(expanded));
   for(const state of [compact,expanded]){
    assert.ok(Math.abs(state.centerX-viewport.width/2)<=1&&Math.abs(state.centerY-viewport.height/2)<=1,JSON.stringify(state));
    assert.ok(Math.abs(state.contentCenter-state.centerX)<=5&&state.footerBottom<viewport.height,JSON.stringify(state));
   }
   await page.locator('[data-fk-detail-body]').evaluate(node=>{node.scrollTop=node.scrollHeight;});
   assert.ok(await page.locator('[data-fk-detail-body]').evaluate(node=>node.scrollTop>0));
   assert.deepEqual(await geometry(),expanded);
   await content.evaluate((node,card)=>{node.innerHTML=card;},card);
   const single=await geometry();
   assert.ok(single.height<240&&single.scrollHeight===single.viewportHeight,JSON.stringify(single));
   await page.close();
  }
 });
});
