import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

test('administra agenda, textos e emissão manual sem consultar antes do clique',{timeout:60000},async()=>{
 const vite=await createServer({configFile:false,base:'/',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'community-card-admin-fixture',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url!=='/cards')return next();
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body><main id="host"></main></body></html>');
  });}
 }]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1100,height:900}}),origin='http://127.0.0.1:'+vite.httpServer.address().port;
  const calls=[];
  await page.goto(origin+'/cards');
  await page.evaluate(()=>import('/src/community-card-admin.js').then(({mountCommunityCardAdmin})=>{
   const host=document.querySelector('#host');window.calls=[];
   const summary={today:'2026-12-15',settings:{enabled:true,templateId:'birthday-blue',message:'Mensagem padrão.',version:0},
    upcoming:[{date:'2026-12-16',names:['Ana Exemplo']}],roster:[{uid:'person-a',name:'Ana Exemplo'}],manualCard:null};
   window.mount=mountCommunityCardAdmin(host,{isCurrent:()=>true,request:async(action,input)=>{
    window.calls.push({action,input});
    if(action==='BIRTHDAY_ADMIN_SUMMARY')return summary;
    if(action==='BIRTHDAY_SETTINGS_SAVE')return {saved:true,settings:{...input,version:1,updatedAt:1}};
    if(action==='MANUAL_CARD_PUBLISH')return {published:true,manualCard:{id:'manual-card-1234567890abcd',active:true,kind:input.kind,
     templateId:input.templateId,title:input.title,message:input.message,names:['Ana Exemplo'],issuedAt:1}};
    if(action==='MANUAL_CARD_CLOSE')return {closed:true,id:input.id};
    throw Error('Unexpected action '+action);
   }});
  }));
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await page.getByRole('button',{name:'Consultar agenda e configurações'}).click();
  await page.getByText('Ana Exemplo',{exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>window.calls[0].action),'BIRTHDAY_ADMIN_SUMMARY');
  const manual=page.locator('[data-manual-card]');
  await manual.locator('select[name="kind"]').selectOption('SOLIDARITY');
  await manual.locator('input[name="title"]').fill('Estamos com você');
  await manual.locator('textarea[name="message"]').fill('Conte com a equipe.');
  await manual.locator('input[name="honoreeUid"]').check();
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
 }finally{await browser?.close();await vite.close();}
});
