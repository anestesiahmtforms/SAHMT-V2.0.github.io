import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createServer} from 'vite';

test('administra agenda, textos e emissão manual sem consultar antes do clique',{timeout:60000},async()=>{
 const vite=await createServer({configFile:false,base:'/',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'community-card-admin-fixture',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url!=='/cards')return next();
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="host"></main></body></html>');
  });}
 }]});
 let browser;
 try{
  await vite.listen();browser=await (process.env.SAHMT_TEST_BROWSER==='webkit'?webkit:chromium).launch();
  const page=await browser.newPage({viewport:{width:1100,height:900}}),origin='http://127.0.0.1:'+vite.httpServer.address().port;
  await page.goto(origin+'/cards');
  await page.evaluate(async()=>{
   await import('/src/styles.css');
   const {mountCommunityCardDialog}=await import('/src/community-card-admin.js');
   const {mountPeopleActivityMenu}=await import('/src/management-people-activities.js');
   const host=document.querySelector('#host');window.calls=[];
   const summary={today:'2026-12-15',settings:{enabled:true,templateId:'birthday-blue',message:'Mensagem padrão.',version:0},
    upcoming:[{date:'2026-12-16',names:['Ana Exemplo']}],roster:[{uid:'person-a',name:'Ana Exemplo'}],manualCard:null};
   const request=async(action,input)=>{
    window.calls.push({action,input});
    if(action==='BIRTHDAY_ADMIN_SUMMARY')return window.today?{...summary,today:'2026-12-16'}:summary;
    if(action==='BIRTHDAYS_TODAY')return {day:'2026-12-16',birthdayCard:{recipients:[{token:'example-token-12345',name:'Ana Exemplo'}]}};
    if(action==='BIRTHDAY_WHATSAPP'&&input.token==='example-token-12345')return {day:'2026-12-16',name:'Ana Exemplo',phone:'5531999990000'};
    if(action==='BIRTHDAY_SETTINGS_SAVE')return {saved:true,settings:{...input,version:1,updatedAt:1}};
    if(action==='MANUAL_CARD_PUBLISH')return {published:true,manualCard:{id:'manual-card-1234567890abcd',active:true,kind:input.kind,
     templateId:input.templateId,title:input.title,message:input.message,names:['Ana Exemplo'],issuedAt:1}};
    if(action==='MANUAL_CARD_CLOSE')return {closed:true,id:input.id};
    throw Error('Unexpected action '+action);
   };
   window.openFromCommunication=()=>mountCommunityCardDialog(host,{sender:"Joana Teste",isCurrent:()=>true,request,loadOnOpen:true,onExit:()=>{}});
   const menu=()=>mountPeopleActivityMenu(host,{current:()=>true,onRecords:()=>{},evaluationHref:'#/functional-evaluation/gestao',onCards:()=>{
    const dispose=mountCommunityCardDialog(host,{isCurrent:()=>true,request,onExit:()=>{dispose();menu();}});
   }});
   mountPeopleActivityMenu(host,{current:()=>true,onRecords:()=>{}})();
   if(host.querySelector('[data-community-card-open]'))throw Error('Atalho sem permissão');
   menu();
  });
  const open=page.getByRole('button',{name:'CARTÕES E HOMENAGENS'});
  const dialog=page.getByRole('dialog',{name:'Cartões e homenagens'});
  const close=dialog.getByRole('button',{name:'Voltar'});
  const sizes=[{width:400,height:301},{width:320,height:568},{width:390,height:844},{width:1100,height:900}];
  async function checkDialog(size){
   const rect=await dialog.boundingBox();
   assert.ok(rect && Math.abs(rect.x+rect.width/2-size.width/2)<2 && Math.abs(rect.y+rect.height/2-size.height/2)<2,JSON.stringify(rect));
   const footer=await close.boundingBox();
   assert.ok(footer.y>=0&&footer.y+footer.height<=size.height);
   assert.equal(await dialog.locator('[data-card-body]').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  }
  for(const size of sizes){
   await page.setViewportSize(size);
   await open.click();
   await checkDialog(size);
   await page.keyboard.press('Escape');
   await open.waitFor();
  }
  await open.click();
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await page.getByRole('button',{name:'Consultar agenda e configurações'}).click();
  await page.getByText('Ana Exemplo',{exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>window.calls[0].action),'BIRTHDAY_ADMIN_SUMMARY');
  for(const size of sizes){
   await page.setViewportSize(size);
   await checkDialog(size);
  }
  assert.equal(await page.evaluate(()=>window.calls.length),1);
  const manual=page.locator('[data-manual-card]');
  assert.match(await dialog.innerText(),/00h01 e 23h59/);
  await manual.locator('select[name="kind"]').selectOption('PRIDE');
  assert.equal(await manual.locator('input[name="title"]').inputValue(),'Nosso orgulho');
  await manual.locator('select[name="kind"]').selectOption('SOLIDARITY');
  await manual.locator('input[name="title"]').fill('Estamos com você');
  await manual.locator('textarea[name="message"]').fill('Conte com a equipe.');
  const honoree=manual.getByRole('checkbox',{name:'Ana Exemplo'});
  await honoree.evaluate(el=>el.scrollIntoView({block:'center'}));
  await honoree.check();
  assert.equal(await honoree.isChecked(),true);
  assert.match(await manual.locator('[data-manual-preview]').innerText(),/Ana Exemplo/);
  await manual.getByRole('button',{name:'Publicar cartão para a equipe'}).click();
  assert.equal(await page.getByText(/Em exibição · Estamos com você/).count(),1);
  const publish=await page.evaluate(()=>window.calls.find(call=>call.action==='MANUAL_CARD_PUBLISH'));
  assert.deepEqual(publish.input.honoreeUids,['person-a']);
  await page.getByRole('button',{name:'Encerrar exibição deste cartão'}).click();
  assert.equal(await page.evaluate(()=>window.calls.at(-1).action),'MANUAL_CARD_CLOSE');
  const birthday=page.locator('[data-birthday-settings]');
  await birthday.locator('textarea[name="message"]').fill('Nova mensagem de aniversário.');
  await birthday.getByRole('button',{name:'Salvar cartão de aniversário'}).click();
  const save=await page.evaluate(()=>window.calls.find(call=>call.action==='BIRTHDAY_SETTINGS_SAVE'));
  assert.equal(save.input.expectedVersion,0);assert.equal(save.input.message,'Nova mensagem de aniversário.');
  assert.equal(await page.locator('[data-card-admin-status]').innerText(),'Cartão de aniversário salvo. A nova versão será usada nas próximas aberturas do banner.');
  await close.click();
  await open.waitFor();
  assert.equal(await dialog.count(),0);
  await page.setViewportSize({width:320,height:568});
  await page.evaluate(()=>{window.calls=[];window.today=true;window.openFromCommunication();});
  await dialog.getByRole('button',{name:'Elogios e homenagens'}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'manual-card-heading');
  assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.action)),['BIRTHDAY_ADMIN_SUMMARY']);
  await page.context().route('https://wa.me/**',route=>route.fulfill({body:'Test'}));
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Enviar mensagem no WhatsApp'}).click();
  const chat=await opened;
  await chat.waitForURL(url=>url.hostname==='wa.me',{waitUntil:'commit'});
  assert.equal(new URL(chat.url()).pathname,'/5531999990000');
  assert.match(new URL(chat.url()).searchParams.get('text'),/Ana Exemplo/);
  assert.match(new URL(chat.url()).searchParams.get('text'),/Joana Teste$/);
  assert.doesNotMatch(new URL(chat.url()).searchParams.get('text'),/SAHMT|Mensagem padrão/);
  await chat.close();
 }finally{await browser?.close();await vite.close();}
});
