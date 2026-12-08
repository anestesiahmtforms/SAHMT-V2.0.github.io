import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createYearEndStartupPreview} from './helpers/year-end-startup-preview.js';

test('Pesquisas fits all five buttons and the footer on phone and desktop',{timeout:60000},async()=>{
 const preview=await createYearEndStartupPreview();let browser;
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
