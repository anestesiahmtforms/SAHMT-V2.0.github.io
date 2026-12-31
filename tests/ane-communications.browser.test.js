import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('ANE aguarda rodapé, ordena, adia, confirma e recupera pendências',async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:720}});
   page.setDefaultTimeout(3000);
   await page.setContent('<div class="home-welcome__copy"></div><div data-comm-home-notices class="comm-home-notices"></div>');
   await page.addStyleTag({path:'src/communication.css'});
   for(const [globalName,file] of [['Ane','luna'],['Home','communication-home-banners']]){
    const bundle=await build({entryPoints:['src/'+file+'.js'],bundle:true,format:'iife',globalName,write:false});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
   }
   await page.evaluate(()=>{
    Ane.mountLuna({uid:'one',mode:'team',route:'home',active:()=>true,available:()=>true,search:async()=>[],personal:()=>({items:[]}),request:async()=>({items:[]})});
    const items=['ALL','GROUP','USER','ALL','ALL'].map((audienceType,i)=>({
     id:String(i%4),title:'Aviso '+i,audienceType,priority:i===3?'URGENT':'NORMAL',message:'Mensagem',publishAt:1
    }));
    window.reads=[];
    Home.mountCommunicationHomeBanners(document.querySelector('.comm-home-notices'),{user:{uid:'one'},client:{
     request:async(action,input)=>{
      if(action==='INBOX')return {items};
      window.reads.push(input.id);
      return {recorded:true};
     }
    }});
   });
   const title=page.locator('article h2');
   assert.equal(await title.count(),0);
   await page.evaluate(()=>{
    document.querySelector('[data-luna]').dataset.injecting='true';
    document.querySelector('.home-welcome__copy').dataset.weekReady='true';
   });
   assert.equal(await title.count(),0);
   await page.evaluate(()=>delete document.querySelector('[data-luna]').dataset.injecting);
   assert.equal(await title.innerText(),'Aviso 3');
   const box=await page.locator('article').boundingBox();
   assert.ok(box.x>=0&&box.x+box.width<=width&&Math.abs(box.x+box.width/2-width/2)<3);
   await page.locator('[data-dismiss-comm]').click();
   for(const i of [2,1,0]){
    assert.equal(await title.innerText(),'Aviso '+i);
    await page.locator('[data-ack-comm]').click();
   }
   assert.deepEqual(await page.evaluate(()=>window.reads),['2','1','0']);
   assert.equal(await title.count(),0);
   await page.locator('#mascot').click();
   const buttons=await page.locator('#actions button:visible').evaluateAll(nodes=>nodes.map(b=>({
    id:b.id,height:b.offsetHeight,width:b.offsetWidth,fill:getComputedStyle(b).backgroundColor
   })));
   assert.deepEqual(buttons.map(b=>b.id),['communications','status','search','more']);
   assert.ok(buttons.every(b=>b.height>=36&&b.height<=40&&b.width<=240&&b.fill.startsWith('rgba(')));
   assert.equal(new Set(buttons.map(b=>b.fill)).size,4);
   await page.locator('#communications').click();
   assert.equal(await title.innerText(),'Aviso 3');
   await page.close();
  }
 }finally{await browser.close();}
});

test('ANE prioriza pendências confirmadas na abertura e libera os avisos ao fechar',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:740},reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  await page.setContent('<div class="home-welcome__copy"></div><div class="comm-home-notices">Aviso da equipe</div><div data-obligation-banner data-blocking="true"></div>');
  await page.addStyleTag({path:'src/communication.css'});
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   const task={id:'primeira',title:'Treinamento',dueAt:Date.now()+10*86400000,open(){}};
   window.tasks=[task,{...task,id:'segunda',title:'Concluída',completed:true}];
   Ane.mountLuna({uid:'one',mode:'team',route:'home',active:()=>true,available:()=>true,
    personal:()=>({items:window.tasks})});
   const footer=document.querySelector('.home-welcome__copy');
   footer.dataset.weekSettled='true';
   footer.dispatchEvent(new Event('sahmt-week-settled',{bubbles:true}));
  });
  const bubble=page.locator('[data-pending-alert] #bubble');
  const notice=page.locator('.comm-home-notices');
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  assert.equal(await bubble.count(),0);
  await page.locator('[data-obligation-banner]').evaluate(el=>el.remove());
  await bubble.waitFor();
  assert.match(await bubble.innerText(),/Treinamento/i);
  assert.doesNotMatch(await bubble.innerText(),/Concluída/);
  assert.ok(await notice.isHidden());
  await page.locator('#mascot').click();
  await notice.waitFor();
  await page.evaluate(()=>{window.tasks=[];window.dispatchEvent(new Event('sahmt-deadlines-changed'));});
  assert.equal(await bubble.count(),0);
 }finally{await browser.close();}
});

test('ANE opens the inbox directly without a Home shortcut, including when tips are off',async()=>{
 const browser=await chromium.launch();
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false,logLevel:'silent'});
  for(const enabled of [true,false]){
   const page=await browser.newPage({viewport:{width:320,height:568}});
   page.setDefaultTimeout(3500);
   await page.setContent('<div data-comm-home-notices data-unread="true"></div>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(on=>{
    window.opens=0;
    Ane.mountLuna({uid:'test',mode:'team',route:'home',active:()=>true,available:()=>on,openInbox:()=>window.opens++});
   },enabled);
   await page.locator('#mascot').click();
   assert.equal(await page.locator('#communications').textContent(),'Mensagens recebidas');
   assert.equal(await page.locator('#mascot').getAttribute('data-messages'),'•');
   await page.locator('#communications').click();
   assert.equal(await page.evaluate(()=>window.opens),1);
   await page.close();
  }
 }finally{await browser.close();}
});
