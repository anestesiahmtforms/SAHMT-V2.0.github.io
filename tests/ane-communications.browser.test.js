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
    Ane.mountLuna({uid:'one',mode:'team',route:'home',active:()=>true,available:()=>true,request:async()=>({items:[]})});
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
   await page.locator('#communications').click();
   assert.equal(await title.innerText(),'Aviso 3');
   await page.close();
  }
 }finally{await browser.close();}
});
