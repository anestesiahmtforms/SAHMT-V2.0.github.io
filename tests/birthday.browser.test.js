import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createServer} from 'vite';

test('Home mostra a arte a partir das 00:01 e também no primeiro acesso às 23:59',{timeout:90000},async()=>{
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
  await page.context().route(url=>['wa.me','api.whatsapp.com'].includes(new URL(url).hostname),
   route=>route.fulfill({status:200,contentType:'text/html',body:'<title>WhatsApp fixture</title>'}));
  page.on('pageerror',error=>errors.push(error.message));
  const origin='http://127.0.0.1:'+vite.httpServer.address().port;
  await page.goto(origin+'/birthday');
  await page.clock.install({time:new Date('2026-12-14T03:00:55Z')});
  await page.evaluate(async()=>{
   const {mountBirthdayBanner}=await import('/src/birthday-banner.js');
   const {birthdayTime}=await import('/src/birthday-time.js');
   window.calls=0;
   window.whatsappRequests=0;
   window.cardWhatsappRequests=0;
   window.names=['Maria Clara de Albuquerque','João Francisco dos Santos'];
   window.recipients=window.names.map((name,i)=>({name,token:'birthday-token-123'+i}));
   window.start=uid=>{
    window.stopNotice?.();
    const session={status:'signed-in',user:{uid,emailVerified:true},profile:{uid,displayName:"Joana Teste",active:true,access:true}};
    window.stopNotice=mountBirthdayBanner({getSession:()=>session,isCurrent:()=>true,request:async()=>{
     window.calls++;
     if(window.failOnce){window.failOnce=false;throw Error('offline');}
     if(window.manualCard)return {day:birthdayTime().day,birthdayCard:null,manualCard:window.manualCard};
     return {day:birthdayTime().day,names:window.names,recipients:window.recipients};
    },requestWhatsApp:async({token})=>{
     window.whatsappRequests++;window.whatsappToken=token;return {phone:'(31) 99999-0000'};
    },requestCardWhatsApp:async({cardId,token})=>{
     window.cardWhatsappRequests++;window.manualCardToken=token;window.manualCardId=cardId;return {phone:'(31) 99999-1111'};
    }});
   };
   window.start('one');
  });
  assert.equal(await page.evaluate(()=>window.calls),1);
  await page.clock.fastForward(6200);
  const dialog=page.locator('.sahmt-birthday');
  await dialog.waitFor({timeout:5000});
  assert.equal(await dialog.locator('.birthday-names div').count(),2);
  const greeting=dialog.locator('.birthday-bottom p');
  assert.match(await greeting.innerText(),/A equipe SAHMT deseja um dia especial/);
  assert.doesNotMatch(await dialog.innerText(),/Este aviso|00:01|pode ser fechado/i);
  assert.notEqual(await dialog.locator('.birthday-bottom').evaluate(el=>{
   const style=getComputedStyle(el,'::before');
   return style.maskImage||style.webkitMaskImage;
  }),'none');
  assert.ok((await greeting.boundingBox()).y>=(await dialog.locator('.birthday-names').boundingBox()).y+
   (await dialog.locator('.birthday-names').boundingBox()).height-1);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  if(process.env.BIRTHDAY_PREVIEW)await page.screenshot({path:'.local-preview/birthday-mobile.png'});
  assert.equal(await dialog.locator('button').count(),1);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(),1);
  await dialog.locator('.birthday-whatsapp').click();
  assert.equal(await page.evaluate(()=>window.whatsappRequests),0);
  await dialog.getByRole('combobox').selectOption('1');
  const multiPopup=page.waitForEvent('popup');
  await dialog.getByRole('button',{name:'ENVIE UMA MENSAGEM'}).click();
  const multiWindow=await multiPopup;
  await multiWindow.waitForURL(url=>['wa.me','api.whatsapp.com'].includes(url.hostname),{waitUntil:'commit'});
  assert.equal(new URL(multiWindow.url()).pathname,'/5531999990000');
  assert.equal(!new URL(multiWindow.url()).searchParams.get('text')?.includes('Maria Clara de Albuquerque')&&
   new URL(multiWindow.url()).searchParams.get('text')?.includes('João Francisco dos Santos'),true);
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>window.whatsappRequests),1);
  assert.equal(await page.evaluate(()=>window.whatsappToken),'birthday-token-1231');
  await multiWindow.close();
  await page.evaluate(()=>window.start('one'));
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>window.calls),3);
  await page.setViewportSize({width:1110,height:720});
  await page.evaluate(()=>{
   document.body.append(document.createElement('dialog'));document.querySelector('dialog').showModal();
   window.names=['Maria Clara de Albuquerque'];window.recipients=[{name:window.names[0],token:'birthday-token-single-1'}];window.start('two');
  });
  assert.equal(await dialog.count(),0);
  await page.evaluate(()=>document.querySelector('dialog').close());
  await dialog.waitFor({timeout:5000});
  if(process.env.BIRTHDAY_PREVIEW)await page.screenshot({path:'.local-preview/birthday-desktop.png'});
  const directPopup=page.waitForEvent('popup');
  await dialog.getByRole('button',{name:'ENVIE UMA MENSAGEM'}).click();
  const directWindow=await directPopup;
  await directWindow.waitForURL(url=>['wa.me','api.whatsapp.com'].includes(url.hostname),{waitUntil:'commit'});
  const directUrl=new URL(directWindow.url());
  assert.equal(directUrl.hostname==='wa.me'?directUrl.pathname.slice(1):directUrl.searchParams.get('phone'),'5531999990000');
  assert.match(directUrl.searchParams.get('text'),/Joana Teste$/);
  assert.doesNotMatch(directUrl.searchParams.get('text'),/SAHMT/);
  assert.match(directUrl.searchParams.get('text')||'',/Feliz aniversário, Maria Clara de Albuquerque!/);
  assert.equal(await page.evaluate(()=>window.whatsappRequests),2);
  assert.equal(await page.evaluate(()=>window.whatsappToken),'birthday-token-single-1');
  assert.equal(await dialog.count(),0);
  await directWindow.close();
  await page.clock.fastForward(17*3600000);
  assert.equal(await dialog.count(),0);
  await page.clock.fastForward(23*3600000+200);
  await dialog.waitFor({timeout:5000});
  await page.evaluate(()=>{window.names=[];window.start('three');});
  assert.equal(await dialog.count(),0);
  await page.evaluate(()=>{
   window.manualCard={id:'manual-card-1234567890abcd',kind:'SOLIDARITY',templateId:'solidarity-soft',
    title:'Estamos com você',message:'Conte com o carinho da equipe.',names:['Ana Exemplo'],
    recipients:[{name:'Ana Exemplo',token:'manual-token-123456789'}]};
   window.start('four');
  });
  await dialog.waitFor({timeout:5000});
  assert.equal(await dialog.getAttribute('data-template'),'solidarity-soft');
  assert.match(await dialog.locator('.birthday-headline').innerText(),/Estamos com você/);
  assert.match(await dialog.locator('.birthday-bottom p').innerText(),/Conte com o carinho/);
  const manualPopup=page.waitForEvent('popup');
  await dialog.getByRole('button',{name:'ENVIAR MENSAGEM!'}).click();
  const manualWindow=await manualPopup;await manualWindow.waitForURL(url=>url.hostname==='wa.me',{waitUntil:'commit'});
  assert.equal(new URL(manualWindow.url()).pathname.slice(1),'5531999991111');
  assert.match(new URL(manualWindow.url()).searchParams.get('text')||'',/Estamos com você Ana Exemplo!/);
  assert.equal(await page.evaluate(()=>window.cardWhatsappRequests),1);
  await manualWindow.close();await dialog.getByRole('button',{name:'Sair'}).click();
  await page.evaluate(()=>window.start('four'));assert.equal(await dialog.count(),0);
  // A pending request can still be active when the opening at 00:01 arrives.
  await page.evaluate(async()=>{
   window.stopNotice();
   const {mountBirthdayBanner}=await import('/src/birthday-banner.js');
   const session={status:'signed-in',user:{uid:'five',emailVerified:true},profile:{uid:'five',active:true,access:true}};
   let time=Date.parse('2026-12-16T03:00:59Z');
   window.crossing=0;
   window.stopNotice=mountBirthdayBanner({getSession:()=>session,isCurrent:()=>true,now:()=>time,request:async()=>{
    if(++window.crossing===1)return new Promise(resolve=>{window.releaseEarly=()=>resolve({early:true});});
    return {day:'2026-12-16',names:['Pessoa de teste']};
   }});
   time+=2000;window.dispatchEvent(new Event('pageshow'));window.releaseEarly();
  });
  assert.equal(await page.evaluate(()=>window.crossing),2);
  await dialog.waitFor({timeout:3000});
  await page.evaluate(()=>{window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('pageshow'));});
  assert.equal(await page.evaluate(()=>window.crossing),2);
  await page.evaluate(()=>{window.failOnce=true;window.start('retry-after-connection');});
  assert.equal(await dialog.count(),0);
  const beforeRecovery=await page.evaluate(()=>window.calls);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await dialog.waitFor({timeout:3000});
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  assert.equal(await page.evaluate(()=>window.calls),beforeRecovery+1);
  await page.evaluate(()=>window.stopNotice());
  await page.clock.setSystemTime(new Date('2026-12-15T02:59:50Z'));
  await page.evaluate(()=>{window.names=['Ana no fim do dia'];window.manualCard=null;window.start('late-first-open');});
  await dialog.waitFor({timeout:5000});
  assert.match(await dialog.locator('.birthday-names div').first().innerText(),/Ana no fim do dia/);
  assert.equal(await page.evaluate(()=>window.calls>=1),true);
  await page.evaluate(async()=>{
   window.stopNotice();
   const {mountBirthdayBanner}=await import('/src/birthday-banner.js');
   window.privateCalls=0;
   window.asMode=mode=>{
    window.stopNotice?.();
    const session={status:'signed-in',accountMode:mode,user:{uid:'demo',emailVerified:true},profile:{uid:'demo',displayName:'Pessoa',phone:'+55 (31) 99999-2222',active:true,access:true}};
    window.stopNotice=mountBirthdayBanner({getSession:()=>session,isCurrent:()=>true,request:async()=>({}),requestPrivate:async()=>{
     window.privateCalls++;
     return {birthday:{id:'private-self-12345678',title:'Aniversario',names:['Pessoa'],templateId:'birthday-blue',message:'Parabens!'},
      card:{id:'private-praise-1234',title:'Teste privado',names:['Pessoa'],templateId:'pride-colors',message:'Teste de entrega.'}};
    }});
   };
   window.asMode('administrator');
  });
  assert.equal(await page.evaluate(()=>window.privateCalls),0);
  await page.evaluate(()=>window.asMode('team'));
  await dialog.waitFor({timeout:3500});
  assert.equal(await dialog.getAttribute('data-template'),'birthday-blue');
  assert.equal(await dialog.locator('button').count(),1);
  const birthdayPopup=page.waitForEvent('popup');
  await dialog.locator('.birthday-whatsapp').click();
  const birthdayWindow=await birthdayPopup;
  await birthdayWindow.waitForURL(url=>url.hostname==='wa.me',{waitUntil:'commit'});
  assert.equal(new URL(birthdayWindow.url()).pathname,'/5531999992222');
  assert.match(new URL(birthdayWindow.url()).searchParams.get('text'),/Feliz aniversário, Pessoa!/);
  await birthdayWindow.close();
  assert.equal(await dialog.getAttribute('data-template'),'pride-colors');
  assert.equal(await dialog.locator('.birthday-whatsapp').count(),0);
  await dialog.locator('.birthday-leave').click();
  await page.evaluate(()=>window.asMode('team'));
  assert.equal(await dialog.count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await vite.close();}
});
