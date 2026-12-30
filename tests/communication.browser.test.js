import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url=process.env.COMMUNICATION_PREVIEW_URL||'http://127.0.0.1:5178/SAHMT-V2.0.github.io/tests/fixtures/communication-preview.html';
const open=(p,name)=>p.getByRole('button',{name,exact:true}).click();

test('missing FF session replaces loading with Google recovery and retries only bootstrap',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{const page=await browser.newPage();await page.goto(url+'?common&needs-google');await open(page,'Confirmar Google (teste)');await page.getByText('Nenhuma mensagem recebida.').waitFor();assert.equal(await page.getByText('Confirmando acesso no servidor FF…',{exact:true}).count(),0);assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='BOOTSTRAP').length),2);assert.equal(await page.evaluate(()=>window.calls.some(c=>['SAVE_MESSAGE','SEND_BATCH','REGISTER_DEVICE'].includes(c.action))),false);}finally{await browser.close();}
});
test('o formulário compacto agrupa destinatários e confirma um único envio',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  for(const [width,height] of [[320,460],[390,844],[768,768],[1440,900]]){
   await page.setViewportSize({width,height});await page.goto(url+'?hub');
   await open(page,'CENTRAL DE COMUNICAÇÃO');await open(page,'CRIAR E ENVIAR EVENTO');
   const form=page.locator('[data-comm-form]'),send=form.getByRole('button',{name:'ENVIAR',exact:true}),recipient=form.getByLabel('Destinatário');
   assert.equal(await recipient.isDisabled(),true);
   assert.deepEqual(await form.getByLabel('Público').locator('option').allTextContents(),['TODOS','EQUIPE','RESIDENTES','SUBSTITUTOS','INDIVIDUAL']);
   assert.deepEqual(await form.locator('input, textarea, select').evaluateAll(elements=>elements.map(element=>element.name)),['title','description','audienceType','audienceValue']);
   const beforeColor=await send.evaluate(button=>getComputedStyle(button).backgroundColor);
   await form.getByLabel('Título').fill('Evento de teste');
   const description='Veja #/home e https://example.test/watch?v=abc&list=xyz';
   await form.getByLabel('Descrição do aviso').fill(description);
   await form.getByLabel('Público').selectOption('USER');await recipient.selectOption('ff-resident');
   assert.deepEqual(await recipient.locator('optgroup').evaluateAll(groups=>groups.map(group=>[group.label,group.textContent])),[['EQUIPE','Pessoa da Equipe'],['RESIDENTES','Pessoa Residente'],['SUBSTITUTOS','Pessoa Substituta']]);
   await send.evaluate(button=>{button.click();button.click();button.closest('dialog').dispatchEvent(new Event('cancel',{cancelable:true}));});
   const sent=form.getByRole('button',{name:'ENVIADO',exact:true});await sent.waitFor();
   await page.getByText('Evento publicado no app.',{exact:true}).waitFor();
   assert.equal(await sent.isDisabled(),true);
   assert.equal(beforeColor,'rgb(169, 41, 40)');
   assert.equal(await sent.evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(23, 98, 62)');
   assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.action==='CREATE_EVENT').map(c=>[c.input.description,c.input.recipient])),[[description,'ff-resident']]);
   const fit=await page.locator('dialog[open]').evaluate(dialog=>{
    const body=dialog.querySelector('[data-hub-body]'),footer=body.querySelector('.comm-actions');
    return {fixed:getComputedStyle(dialog).position,overflow:getComputedStyle(body).overflowY,clipped:footer.getBoundingClientRect().bottom>body.getBoundingClientRect().bottom,wide:body.scrollWidth>body.clientWidth};
   });
   assert.deepEqual(fit,{fixed:'fixed',overflow:'hidden',clipped:false,wide:false},`${width}x${height}`);
   assert.equal(await page.locator('.communication--compose footer button').count(),1);
   await open(page,'VOLTAR');
   await page.locator('dialog[data-panel=home]').waitFor();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('ao reabrir após resposta perdida, o mesmo conteúdo retoma o ID original',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:320,height:460}});await page.goto(url+'?hub&lost-response');
  await open(page,'CENTRAL DE COMUNICAÇÃO');
  const fill=async()=>{
   await open(page,'CRIAR E ENVIAR EVENTO');
   await page.getByLabel('Título').fill('Mesmo evento');
   await page.getByLabel('Descrição do aviso').fill('Mesmo texto');
   await open(page,'ENVIAR');
  };
  await fill();await page.getByRole('button',{name:'CONFIRMAR ENVIO'}).waitFor();
  assert.equal(await page.locator('.communication--compose').evaluate(element=>element.getBoundingClientRect().bottom<=element.closest('[data-hub-body]').getBoundingClientRect().bottom),true);
  await open(page,'VOLTAR');
  await open(page,'CENTRAL DE COMUNICAÇÃO');
  await fill();await page.getByRole('button',{name:'ENVIADO'}).waitFor();
  const ids=await page.evaluate(()=>window.calls.filter(call=>call.action==='CREATE_EVENT').map(call=>call.input.id));
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);
 }finally{await browser.close();}
});
test('ordinary users see own inbox only; Governance hides administrative card entirely',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{const page=await browser.newPage();await page.goto(url+'?common');await page.getByRole('dialog',{name:'Mensagens recebidas'}).waitFor();assert.equal(await page.locator('[data-view],[data-enable],[data-disable]').count(),0);assert.equal(await page.evaluate(()=>window.calls.some(c=>['DIRECTORY','GROUPS','MESSAGES'].includes(c.action))),false);
  await page.goto(url+'?common&hub');await page.locator('dialog[open]').waitFor();assert.equal(await page.getByRole('button',{name:'CENTRAL DE COMUNICAÇÃO',exact:true}).count(),0);
  await page.goto(url+'?hub');await open(page,'CENTRAL DE COMUNICAÇÃO');await page.getByRole('button',{name:'CRIAR E ENVIAR EVENTO'}).waitFor();assert.equal(await page.locator('.comm-menu button').count(),4);
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.action==='DIRECTORY')),false);
  await open(page,'CARTÕES E HOMENAGENS');
  assert.equal(await page.evaluate(()=>window.cardsOpened),true);
 }finally{await browser.close();}
});

test('o administrador consulta os remetentes e o gestor vê somente criar evento',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  for(const params of ['hub']){
   await page.goto(url+'?'+params);
   await open(page,'CENTRAL DE COMUNICAÇÃO');
   await open(page,'MENSAGENS ENVIADAS');
   await open(page,'EVENTOS ENVIADOS');
   await page.getByText('Aviso do gestor',{exact:true}).click();
   await page.getByText('Para EQUIPE',{exact:true}).waitFor();
   await open(page,'CARREGAR MAIS');
   await page.getByText('Aviso do administrador',{exact:true}).click();
   await page.getByText('Para TODOS',{exact:true}).waitFor();
   const dialog=page.getByRole('dialog',{name:'MENSAGENS ENVIADAS'});
   const back=dialog.getByRole('button',{name:'VOLTAR',exact:true});
   const before=await back.boundingBox();
   const scroll=await dialog.locator('.comm-content').evaluate(node=>{node.scrollTop=node.scrollHeight;return node.scrollTop;});
   assert.ok(scroll>0);
   assert.deepEqual(await back.boundingBox(),before);
   await back.click();
   await page.getByRole('button',{name:'CRIAR E ENVIAR EVENTO'}).waitFor();
  }
  await page.goto(url+'?hub&manager');
  await open(page,'CENTRAL DE COMUNICAÇÃO');
  await page.getByRole('button',{name:'CRIAR E ENVIAR EVENTO',exact:true}).waitFor();
  assert.deepEqual(await page.locator('.comm-menu button').allTextContents(),['CRIAR E ENVIAR EVENTO']);
  await open(page,'CRIAR E ENVIAR EVENTO');
  await page.getByLabel('Título',{exact:true}).fill('Aviso operacional');
  await page.getByLabel('Descrição do aviso').fill('Descrição operacional de teste');
  await open(page,'ENVIAR');
  await page.getByRole('button',{name:'ENVIADO',exact:true}).waitFor();
 }finally{await browser.close();}
});

test('mensagens recebidas ficam compactas, expandem o texto e carregam mais na rolagem',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:640}});
  await page.goto(url+'?common&received-pages');
  const dialog=page.getByRole('dialog',{name:'Mensagens recebidas'});
  await dialog.getByRole('heading',{name:'Primeiro aviso'}).waitFor();
  const first=dialog.locator('.comm-card').first();
  assert.ok((await first.boundingBox()).height<75);
  assert.equal(await first.locator('.comm-message').isVisible(),false);
  await first.locator('summary').click();
  assert.equal(await dialog.getByRole('link',{name:'ABRIR PÁGINA NO APP'}).count(),0);
  assert.match(await first.locator('.comm-message').innerText(),/Fim do texto/);
  assert.equal(await dialog.getByRole('link',{name:'https://example.test/aviso'}).getAttribute('href'),'https://example.test/aviso');
  const back=dialog.getByRole('button',{name:'VOLTAR PARA HOME'});
  const before=await back.boundingBox();
  await dialog.locator('.comm-content').evaluate(node=>{node.scrollTop=node.scrollHeight;});
  await dialog.getByRole('heading',{name:'Segundo aviso'}).waitFor();
  assert.deepEqual(await dialog.locator('.comm-card h3').allTextContents(),['Primeiro aviso','Segundo aviso']);
  assert.deepEqual(await back.boundingBox(),before);
 }finally{await browser.close();}
});

test('a caixa permite repetir uma leitura interrompida e a ativação fica na Home',async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:640}});
  await page.goto(url+'?common&received-unavailable');
  const dialog=page.getByRole('dialog',{name:'Mensagens recebidas'});
  await dialog.getByRole('button',{name:'TENTAR NOVAMENTE',exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:/ativar notificações/i}).count(),0);
  assert.equal(await dialog.getByText(/Não foi possível carregar as mensagens/).count(),0);
  await dialog.getByRole('button',{name:'TENTAR NOVAMENTE',exact:true}).click();
  await dialog.getByText('Nenhuma mensagem recebida.',{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'TENTAR NOVAMENTE',exact:true}).isVisible(),false);
  assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.action==='INBOX').length),2);
 }finally{await browser.close();}
});

test('a caixa alterna entre individuais e grupos sem alterar o destinatário',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url+'?common');
  await page.locator('[data-switch-inbox]').click();
  await page.getByText('Voltar às individuais').click();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.action==='INBOX').map(c=>c.input.collective?'grupo':'individual')),['individual','grupo','individual']);
 }finally{await browser.close();}
});
