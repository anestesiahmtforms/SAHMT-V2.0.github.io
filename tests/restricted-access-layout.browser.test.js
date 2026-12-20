import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createYearEndStartupPreview} from './helpers/year-end-startup-preview.js';

test('Pesquisas fits all five buttons and the footer on phone and desktop',{timeout:60000},async()=>{
 const preview=await createYearEndStartupPreview({activeGovernance:true});let browser;
 try{
  preview.release();const safari=process.env.SAHMT_BROWSER_ENGINE==='webkit';browser=await (safari?webkit:chromium).launch({headless:true,...(process.env.CI||safari?{}:{channel:'msedge'})});
  const page=await browser.newPage();page.setDefaultTimeout(12000);
  const origin=new URL(preview.url).origin;
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(preview.url);await page.locator('.app-shell--home [data-route="schedule"]').waitFor();
  await page.evaluate(()=>location.hash='#/management-hub/surveys');
  await page.getByRole('button',{name:'PESQUISAS',exact:true}).click();
  await page.locator('.management-hub-dialog[data-panel="enquetes"]').waitFor();
  for(const viewport of [{width:320,height:568},{width:390,height:650},{width:768,height:900},{width:1440,height:900}]){
   await page.setViewportSize(viewport);
   const metrics=await page.locator('.management-hub-dialog').evaluate(dialog=>{
    const body=dialog.querySelector('.management-hub-body'),footer=dialog.querySelector('footer').getBoundingClientRect();
    return {labels:[...dialog.querySelectorAll('[data-hub-item]')].map(el=>el.textContent),count:dialog.querySelectorAll('[data-hub-item]').length,overflow:body.scrollHeight-body.clientHeight,
     footer:{top:footer.top,bottom:footer.bottom},buttons:[...dialog.querySelectorAll('[data-hub-item]')].map(el=>{
      const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,clipped:el.scrollHeight>el.clientHeight+1};
     })};
   });
   if(process.env.SAHMT_LAYOUT_SCREENSHOTS)await page.screenshot({path:process.env.SAHMT_LAYOUT_SCREENSHOTS+'/restricted-'+viewport.width+'.png'});
   assert.equal(metrics.count,5);
   assert.ok(metrics.labels.some(x=>x.includes('MEU HISTÓRICO VACINAL')));
   assert.ok(metrics.labels.every(x=>!x.includes('BIOSSEGURANÇA')&&!x.includes('DOSIMETRIA')));
   assert.ok(metrics.buttons.every((r,i,rows)=>!i||r.top>=rows[i-1].bottom),JSON.stringify(metrics));
   assert.ok(metrics.overflow<=1,JSON.stringify({viewport,metrics}));
   assert.ok(metrics.buttons.every(r=>r.top>=0&&r.bottom<=metrics.footer.top&&r.left>=0&&r.right<=viewport.width&&!r.clipped),JSON.stringify({viewport,metrics}));
   assert.ok(metrics.footer.bottom<=viewport.height,JSON.stringify({viewport,metrics}));
  }
 }finally{await browser?.close();await preview.close();}
});

test('Efetivo percorre os três banners compactos até a autoavaliação e volta',{timeout:90000},async()=>{
 const preview=await createYearEndStartupPreview({activeGovernance:true,functionalEvaluation:true});
 let browser;
 try{
  preview.release();
  browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
  const page=await browser.newPage();
  page.setDefaultTimeout(10000);
  for(const viewport of [{width:360,height:640},{width:1280,height:900}]){
   await page.setViewportSize(viewport);
   await page.goto(preview.url+'#/management-hub');
   const button=name=>page.getByRole('button',{name,exact:true});
   await button('Grupos de Gestão').click();
   const check=async(selector,action)=>{
    const banner=page.locator(selector);
    const item=banner.getByRole('button',{name:action,exact:true});
    await item.waitFor();
    const box=await banner.boundingBox();
    assert.ok(Math.abs(box.x+box.width/2-viewport.width/2)<2);
    assert.ok(Math.abs(box.y+box.height/2-viewport.height/2)<2);
    assert.ok(box.height<240&&box.width<=435,JSON.stringify(box));
    assert.equal(await banner.locator('[data-hub-item], [data-evaluation-view]').count(),1);
    return item;
   };
   const groups=page.locator('dialog[data-panel="managementGroups"]');
   const people=await check('dialog[data-panel="managementGroups"]','GESTÃO DE PESSOAS');
   const initial=(await groups.boundingBox()).height;
   await groups.locator('.management-hub-grid').evaluate(grid=>grid.append(grid.firstElementChild.cloneNode(true)));
   assert.ok((await groups.boundingBox()).height>=initial+44);
   await groups.locator('.management-hub-grid').evaluate(grid=>{
    for(let n=0;n<20;n++)grid.append(grid.firstElementChild.cloneNode(true));
   });
   const scroll=groups.locator('.management-hub-body'),footer=groups.locator('footer');
   const before=await footer.boundingBox();
   assert.ok(await scroll.evaluate(body=>{body.scrollTop=body.scrollHeight;return body.scrollTop>0;}));
   assert.deepEqual(await footer.boundingBox(),before);
   await groups.locator('.management-hub-grid').evaluate(grid=>grid.replaceChildren(grid.firstElementChild));
   await people.click();
   await (await check('dialog[data-panel="peopleManagement"]','DESEMPENHO FUNCIONAL')).click();
   await (await check('.functional-evaluation--banner','AUTOAVALIAÇÃO')).click();
   await page.getByRole('combobox',{name:/Pergunta 1/}).waitFor();
   await button('Voltar').click();
   await button('AUTOAVALIAÇÃO').waitFor();
   await page.getByRole('link',{name:'Voltar',exact:true}).click();
   await button('DESEMPENHO FUNCIONAL').waitFor();
   await button('VOLTAR').click();
   await button('GESTÃO DE PESSOAS').waitFor();
   await button('VOLTAR').click();
   await button('Grupos de Gestão').waitFor();
  }
 }finally{await browser?.close();await preview.close();}
});

test('consulta às autoavaliações rola separadamente do questionário pessoal',{timeout:60000},async()=>{
 const preview=await createYearEndStartupPreview({activeGovernance:true,functionalEvaluation:true});
 let browser;
 try{
  preview.release();
  browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/src/functional-client.js*',route=>route.fulfill({contentType:'application/javascript',body:`
   export async function requestFunctionalEvaluation({input}){
    if(input.operation==='TASKS')return {year:2027,firstYear:2026,selfEligible:true,canReadGroup:true,
     tasks:[{kind:'self',name:'Gestora de teste',group:'team'}]};
    if(input.operation==='SELF_REPORT'&&input.group==='team'){
     return {members:input.year===2027?Array.from({length:18},(_,i)=>({
      name:'Efetivo '+(i+1),questionnaireVersion:2,answers:[4,3,2,1,4]
     })):[]};
    }
    throw Error('Operação inesperada');
   }`}));
  for(const viewport of [{width:360,height:640},{width:1280,height:900}]){
   await page.setViewportSize(viewport);
   await page.goto(preview.url+'#/management-hub');
   for(const name of ['Grupos de Gestão','GESTÃO DE PESSOAS','DESEMPENHO FUNCIONAL']){
    await page.getByRole('button',{name,exact:true}).click();
   }
   await page.getByRole('button',{name:'AUTOAVALIAÇÃO',exact:true}).click();
   const report=page.getByRole('region',{name:'Autoavaliações dos efetivos'});
   const last=report.locator('summary').last();
   await last.waitFor();
   assert.equal(await report.locator('summary').count(),18);
   assert.equal(await report.locator('form').count(),0);
   assert.equal(await page.locator('.functional-evaluation-own select[name^="score"]').count(),5);
   await report.locator('summary').first().click();
   const footer=page.locator('.functional-evaluation footer');
   const initial=await footer.boundingBox();
   await report.focus();
   await page.keyboard.press('End');
   await last.click();
   await report.locator('details[open]').last().locator('dd').last().scrollIntoViewIfNeeded();
   assert.equal(await report.locator('details[open]').count(),2);
   assert.equal(await report.locator('details[open]').last().locator('dd').count(),5);
   assert.ok(await report.evaluate(el=>el.scrollTop>0&&el.scrollWidth<=el.clientWidth+1));
   assert.deepEqual(await footer.boundingBox(),initial);
   await page.getByRole('combobox',{name:'Ano',exact:true}).selectOption('2026');
   await report.getByText('Nenhuma autoavaliação enviada neste grupo.').waitFor();
   assert.equal(await report.locator('details').count(),0);
  }
 }finally{await browser?.close();await preview.close();}
});


test('administrador consulta as três notas administrativas em porcentagem e o total',{timeout:60000},async()=>{
 const preview=await createYearEndStartupPreview({activeGovernance:true,functionalEvaluation:true});
 let browser;
 try{
  preview.release();
  browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
  const page=await browser.newPage({viewport:{width:360,height:640}});
  page.setDefaultTimeout(10000);
  await page.route('**/src/functional-client.js*',route=>route.fulfill({contentType:'application/javascript',body:`
   export async function requestFunctionalEvaluation({input}){
    const admin=new URL(location.href).searchParams.get('account')==='mode-owner';
    if(input.operation==='TASKS')return {year:2027,firstYear:2026,canReadGroup:true,canPublish:admin,canReviewLeadership:true,managerSlot:admin?0:1,tasks:[]};
    if(input.operation==='LEADERSHIP')return {tasks:[
     {name:'Substituto de teste',subjectGroup:'substitute',subjectUid:'substitute',kind:'leadership',group:'leadership',campaign:'demo'},
     {name:'Pessoa avaliada',subjectGroup:'team',subjectUid:'member',kind:'leadership',group:'leadership',campaign:'demo'}
    ]};
    if(input.operation==='AVERAGES'&&input.group==='substitute')return {members:[{name:'Substituto de teste',percentage:75}]};
    if(input.operation==='AVERAGES')return {members:[{name:'Pessoa avaliada',percentage:75}],...(admin?{
     leadershipMembers:input.year===2027?[
      {name:'Substituto de teste',subjectGroup:'substitute',percentages:[75,50,100],ownSlot:-1,total:75},
      {name:'Pessoa avaliada',subjectGroup:'team',percentages:[100,50,75],ownSlot:-1,total:75},
      {name:'Gestor de teste',percentages:[100,null,80],ownSlot:1,total:90},
      {name:'Pessoa com nota pendente',percentages:[75,null,null],ownSlot:-1,total:null}
     ]:[{name:'Pessoa avaliada',percentages:[null,null,null],ownSlot:-1,total:null}]
    }:{})};
    throw Error('Operação inesperada');
   }`}));
  for(const account of ['mode-owner','team']){
   await page.goto(preview.url+'?account='+account+'#/management-hub');
   await page.getByRole('dialog',{name:'Governança'}).waitFor();
   await page.evaluate(()=>{location.hash='#/functional-evaluation/pessoas';});
   const leadership=page.getByRole('button',{name:'AVALIAÇÃO DOS GESTORES ADMINISTRATIVOS E OPERACIONAL',exact:true});
   await leadership.waitFor();
   assert.equal(await page.getByRole('button',{name:'AVALIAÇÃO INDIVIDUAL',exact:true}).count(),0);
   await leadership.click();
   const subject=page.getByRole('combobox',{name:'Usuário'});
   assert.equal(await page.locator('[data-evaluation-group]').count(),0);
   await subject.locator('optgroup[label="Substitutos"]').waitFor({state:'attached'});
   assert.deepEqual(await subject.locator('optgroup').evaluateAll(groups=>groups.map(group=>group.label)),['Efetivos','Substitutos']);
   await subject.selectOption({label:'Substituto de teste'});
   assert.equal(await subject.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 243, 210)');
   await page.getByRole('combobox',{name:/Pergunta 1/}).waitFor();
   await page.getByRole('button',{name:'Voltar',exact:true}).click();
   await page.getByRole('button',{name:'MÉDIA INDIVIDUAL',exact:true}).click();
   assert.equal(await page.locator('[data-evaluation-group]').count(),0);
   const report=page.getByRole('region',{name:'Resultados das avaliações'});
   const cards=report.locator('.functional-score-card:visible');
   await cards.first().waitFor();
   if(account!=='mode-owner'){
    assert.equal(await report.locator('.functional-score-card__grades').count(),0);
    assert.equal(await report.locator('[data-score-group="substitute"] h4').textContent(),'Substituto de teste');
    continue;
   }
   const member=cards.filter({has:page.getByRole('heading',{name:'Pessoa avaliada',exact:true})});
   assert.deepEqual(await member.locator('.functional-score-card__grades dt').allTextContents(),
    ['Nota 1Gestor operacional','Nota 2Adriano','Nota 3Leonardo']);
   assert.deepEqual(await member.locator('.functional-score-card__grades dd').allTextContents(),['100%','50%','75%']);
   assert.equal(await member.locator('.functional-score-card__mean dd').textContent(),'75%');
   const substitute=cards.last();
   assert.equal(await substitute.getByRole('heading').textContent(),'Substituto de teste');
   assert.deepEqual(await substitute.locator('.functional-score-card__grades dd').allTextContents(),['75%','50%','100%']);
   assert.equal(await substitute.locator('.functional-score-card__mean dd').textContent(),'75%');
   assert.equal(await substitute.locator('.functional-score-card__grades div').first().evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 241, 205)');
   assert.equal(await report.getByText('Não se aplica',{exact:true}).count(),1);
   assert.equal(await report.locator('.functional-score-card__mean dd').getByText('Pendente',{exact:true}).count(),1);
   assert.ok(await report.evaluate(node=>node.scrollWidth<=node.clientWidth));
   await page.getByRole('combobox',{name:'Ano',exact:true}).selectOption('2026');
   await report.locator('.functional-score-card__mean dd').getByText('Pendente',{exact:true}).waitFor();
  }
 }finally{await browser?.close();await preview.close();}
});
