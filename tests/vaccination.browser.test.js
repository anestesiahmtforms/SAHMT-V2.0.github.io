import test from 'node:test';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const base=process.env.VACCINATION_PREVIEW_URL||'http://127.0.0.1:5178/tests/fixtures/vaccination-preview.html';
const options=process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:
 process.env.SAHMT_TEST_BROWSER_CHANNEL?{channel:process.env.SAHMT_TEST_BROWSER_CHANNEL}:{};
async function browserRun(fn){const browser=await chromium.launch({headless:true,...options});try{await fn(browser);}finally{await browser.close();}}

test('entry back returns one level from the simplified vaccine form',()=>browserRun(async browser=>{
 const page=await browser.newPage();await page.goto(base+'?entry');await page.getByText('Atividades existentes',{exact:true}).waitFor();
 await page.getByRole('button',{name:'BIOSSEGURANÇA',exact:true}).click();await page.getByRole('button',{name:'MEU HISTÓRICO VACINAL',exact:true}).click();await page.getByLabel('Hepatite B',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.entryBack()),true);await page.getByRole('button',{name:'MEU HISTÓRICO DOSIMETRIA',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.entryBack()),true);await page.getByText('Atividades de Gestão de Pessoas preservadas',{exact:true}).waitFor();
}));

test('required vaccine states, save confirmation and account invalidation remain functional',()=>browserRun(async browser=>{
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto(base);await page.locator('[data-vac-year]:enabled').waitFor();
 assert.equal(await page.locator('.vac-header,.vac-toolbar nav,[name=awareness],[name=category]').count(),0);
 assert.equal(await page.getByRole('link',{name:'Abrir pasta no Drive',exact:true}).count(),0);
 await page.getByLabel('Hepatite B',{exact:true}).selectOption('UPDATED');await page.getByLabel('Antitetânica',{exact:true}).selectOption('PENDING');await page.getByLabel('Triviral',{exact:true}).selectOption('UPDATED');await page.getByLabel('Influenza',{exact:true}).selectOption('UNKNOWN');
 await page.getByLabel('Declaração sobre os comprovantes',{exact:true}).selectOption('WILL_UPDATE');await page.getByLabel('Confirmo que as informações declaradas são verdadeiras.').check();
 await page.getByRole('button',{name:'Salvar meu cadastro',exact:true}).click();await page.getByText('Cadastro salvo com sucesso.',{exact:true}).waitFor();
 const saved=await page.evaluate(()=>window.lastSaved);assert.ok(!('category'in saved));assert.ok(!('uid'in saved));assert.equal(saved.states.tetanus,'PENDING');assert.equal(saved.awareness,false);
 await page.evaluate(()=>window.invalidate());await page.getByText('Sua sessão mudou. Entre novamente para acessar seu histórico.',{exact:true}).waitFor();assert.equal(await page.locator('form').count(),0);
}));

test('administrators also see the simplified personal form without the old three-button toolbar',()=>browserRun(async browser=>{
 const page=await browser.newPage();await page.goto(base+'?role=admin');await page.locator('[data-vac-year]:enabled').waitFor();
 for(const name of ['Meu cadastro','Painel administrativo','Recarregar'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0);
 assert.equal(await page.locator('.vac-period>span,.vac-header').count(),0);
 await page.evaluate(()=>window.invalidate());assert.equal(await page.locator('form').count(),0);
}));

test('the simplified form stays responsive and preserves private document compression, preview and upload',()=>browserRun(async browser=>{
 const page=await browser.newPage();for(const [width,height]of [[320,568],[390,844],[768,1024],[1440,900]]){
  await page.setViewportSize({width,height});await page.goto(base+'?role=admin');await page.locator('[data-vac-year]:enabled').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,width+'px must fit');
  const picker=page.getByRole('button',{name:'Fotografar/Anexar arquivo',exact:true});
  assert.equal(await page.locator('input[type=file]').count(),1);
  assert.equal(await page.locator('input[type=file]').getAttribute('capture'),null);
  assert.equal(await page.getByRole('button',{name:'Fotografar',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Anexar arquivo',exact:true}).count(),0);
  const buttonBox=await picker.boundingBox();
  const controlsBox=await page.locator('.vac-upload-controls').boundingBox();
  assert.ok(Math.abs(buttonBox.x+buttonBox.width/2-controlsBox.x-controlsBox.width/2)<1,width+'px must center the picker');

 }
 const bytes=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=3200;c.height=2400;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.font='120px Arial';x.fillText('COMPROVANTE DE DEMONSTRAÇÃO',50,250);return Array.from(new Uint8Array(await(await new Promise(r=>c.toBlob(r,'image/png'))).arrayBuffer()));});
 const picker=page.getByRole('button',{name:'Fotografar/Anexar arquivo',exact:true});
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),picker.click()]);
 assert.match(await chooser.element().getAttribute('accept'),/application\/pdf/);
 await chooser.setFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(bytes)});
 await page.locator('.vac-preview img').waitFor();assert.match(await page.locator('.vac-preview').innerText(),/1600 × 1200/);
 await page.getByRole('button',{name:'Enviar comprovante',exact:true}).click();await page.getByText('Comprovante salvo em FE.',{exact:true}).waitFor();
}));

test('saves without a receipt while documents load and accepts a later upload without resaving',()=>browserRun(async browser=>{
 const page=await browser.newPage();
 await page.goto(base+'?holdDocuments');
 await page.getByText('Consultando comprovantes…',{exact:true}).waitFor();
 const form=page.locator('[data-vac-form]');
 for(const name of ['hepatitisB','tetanus','mmr','influenza'])await form.locator('[name="'+name+'"]').selectOption('UPDATED');
 await form.locator('[name="declaration"]').selectOption('UP_TO_DATE');
 await form.locator('[name="truth"]').check();
 await form.getByRole('button',{name:'Salvar meu cadastro',exact:true}).click();
 await page.getByText('Cadastro salvo com sucesso.',{exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>window.lastSaved.expectedVersion===0));
 await page.evaluate(()=>window.releaseDocuments());
 await page.locator('[data-vac=attach]:enabled').waitFor();
 await page.locator('[data-vac-file]').setInputFiles({
  name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\n%%EOF')
 });
 await page.getByRole('button',{name:'Enviar comprovante',exact:true}).click();
 await page.getByText('Comprovante salvo em FE.',{exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>window.lastSaved.expectedVersion===0));
}));

test('Enquetes uses the same card treatment and vaccination scroll keeps title, period and footer fixed',()=>browserRun(async browser=>{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(base+'?hub');
 const professional=page.getByRole('button',{name:'CADASTRO PROFISSIONAL - SAHMT',exact:true});
 const vaccination=page.getByRole('button',{name:'MEU HISTÓRICO VACINAL',exact:true});
 const style=button=>button.evaluate(el=>{
  const s=getComputedStyle(el),label=getComputedStyle(el.querySelector('.management-hub-label'));
  return [s.height,s.background,s.borderRadius,s.padding,label.fontSize,label.fontWeight];
 });
 assert.deepEqual(await style(professional),await style(vaccination));
 await vaccination.click();
 await page.locator('[data-vac-year]:enabled').waitFor();
 const dialog=page.getByRole('dialog',{name:'Meu histórico vacinal',exact:true});
 const title=dialog.locator('.management-hub-header'),period=dialog.locator('.vac-period');
 const footer=dialog.locator('.management-hub-footer'),body=dialog.locator('.vac-scroll');
 const before=await Promise.all([title.boundingBox(),period.boundingBox(),footer.boundingBox()]);
 assert.ok(before[0].height<=79);
 const row=await period.locator('.sahmt-year').boundingBox();
 assert.ok(row.height>=44 && before[1].height<=85);
 assert.ok(Math.abs(row.x+row.width/2-before[1].x-before[1].width/2)<1);
 assert.ok(before[1].y+before[1].height<=(await body.boundingBox()).y);
 assert.equal(await dialog.evaluate(el=>getComputedStyle(el).overflowY),'hidden');
 assert.equal(await body.evaluate(el=>getComputedStyle(el).scrollbarWidth),'thin');
 assert.ok(await body.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;}));
 assert.deepEqual(await Promise.all([title.boundingBox(),period.boundingBox(),footer.boundingBox()]),before);
 await footer.getByRole('button',{name:'VOLTAR',exact:true}).click();
 await vaccination.waitFor();
}));
