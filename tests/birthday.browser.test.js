import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createServer} from 'vite';

test('Home mostra a arte às 7h e fecha somente para a conta e o dia atuais',{timeout:90000},async()=>{
 const vite=await createServer({configFile:false,base:'/',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'birthday-fixture',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url!=='/birthday')return next();
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body><main>HOME</main></body></html>');
  });}
 }]});
 let browser;
 try{
  await vite.listen();
  browser=await (process.env.SAHMT_TEST_BROWSER==='webkit'?webkit:chromium).launch();
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  await page.goto(origin+'/birthday');
  await page.clock.install({time:new Date('2026-12-14T09:59:55Z')});
  await page.evaluate(async()=>{
   const {mountBirthdayBanner}=await import('/src/birthday-banner.js');
   const {birthdayTime}=await import('/src/birthday-time.js');
   window.calls=0;
   window.names=['Maria Clara de Albuquerque','João Francisco dos Santos'];
   window.start=uid=>{
    window.stopNotice?.();
    const session={status:'signed-in',user:{uid,emailVerified:true},profile:{uid,active:true,access:true}};
    window.stopNotice=mountBirthdayBanner({getSession:()=>session,isCurrent:()=>true,request:async()=>{
     window.calls++;return {day:birthdayTime().day,names:window.names};
    }});
   };
   window.start('one');
  });
  assert.equal(await page.evaluate(()=>window.calls),0);
  await page.clock.fastForward(6200);
  const dialog=page.locator('.sahmt-birthday');
  await dialog.waitFor({timeout:5000});
  assert.equal(await dialog.locator('.birthday-names div').count(),2);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  if(process.env.BIRTHDAY_PREVIEW)await page.screenshot({path:'.local-preview/birthday-mobile.png'});
  await page.getByRole('button',{name:'Sair'}).click();
  await page.evaluate(()=>window.start('one'));
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>window.calls),1);
  await page.setViewportSize({width:1110,height:720});
  await page.evaluate(()=>{
   document.body.append(document.createElement('dialog'));document.querySelector('dialog').showModal();
   window.names=['Maria Clara de Albuquerque'];window.start('two');
  });
  assert.equal(await dialog.count(),0);
  await page.evaluate(()=>document.querySelector('dialog').close());
  await dialog.waitFor({timeout:5000});
  if(process.env.BIRTHDAY_PREVIEW)await page.screenshot({path:'.local-preview/birthday-desktop.png'});
  await page.getByRole('button',{name:'Fechar homenagem'}).click();
  await page.clock.fastForward(17*3600000);
  assert.equal(await dialog.count(),0);
  await page.clock.fastForward(7*3600000+200);
  await dialog.waitFor({timeout:5000});
  await page.evaluate(()=>{window.names=[];window.start('three');});
  assert.equal(await dialog.count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await vite.close();}
});
