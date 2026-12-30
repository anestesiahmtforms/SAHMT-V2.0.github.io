import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import fs from 'node:fs';
const bundle=await build({stdin:{contents:"export {mountLuna} from './src/luna.js';export {mountFiControl} from './src/fi-control-ui.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'App'});
for(const engine of [chromium,webkit])test('ANE · recuperação, alerta vermelho com atalho e painel privado · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  for(const width of [375,1280]){
   const page=await browser.newPage({viewport:{width,height:710},reducedMotion:'reduce'});
   await page.setContent('<main></main>');
   await page.clock.install({time:new Date('2026-12-29T12:00:00Z')});
   await page.clock.pauseAt(new Date('2026-12-29T12:01:00Z'));
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.ok=false;window.opens=0;window.score={points:70,maximum:100};
    window.end=App.mountLuna({uid:'a',route:'home',mode:'team',active:()=>true,available:()=>true,
     personal:()=>({items:[],score}),readActivities:async()=>{if(!ok)throw Error();return [];}});
   });
   await page.clock.runFor(5200);
   const root=page.locator('[data-luna]'),tone=()=>root.locator('#wrap').getAttribute('data-tone');
   assert.ok(await root.locator('#bubble').isHidden());
   await root.locator('#mascot').evaluate(b=>b.click());
   assert.equal(await tone(),'blue');assert.doesNotMatch(await root.locator('#bubble').innerText(),/Parabéns/);
   await page.evaluate(()=>window.ok=true);
   await root.locator('#status').evaluate(b=>b.click());
   await page.clock.runFor(1000);assert.equal(await tone(),'green');
   await page.evaluate(()=>{
    end();window.score=null;
    window.end=App.mountLuna({uid:'b',route:'home',mode:'team',active:()=>true,available:()=>true,
     personal:()=>({items:[],score}),readScore:async()=>{await new Promise(r=>setTimeout(r,1500));window.score={points:12,maximum:40};},
     readActivities:async()=>[{id:'demo',title:'Teste',open:()=>opens++}]});
   });
   await page.clock.runFor(750);assert.equal(await tone(),'yellow');
   await page.clock.runFor(2500);assert.equal(await tone(),'yellow');
   assert.doesNotMatch(await root.locator('#bubble').innerText(),/60%/);
   await root.locator('#invite').evaluate(b=>b.click());
   assert.equal(await page.evaluate(()=>opens),1);
   await page.evaluate(()=>end());
   for(const file of ['styles','governance-palette','governance-theme','fi-control'])
    await page.evaluate(css=>{const style=document.createElement('style');style.textContent=css;document.head.append(style);},fs.readFileSync('src/'+file+'.css','utf8'));
   await page.evaluate(()=>{
    const root=document.querySelector('main');
    const stop=App.mountFiControl(root,{profile:{displayName:'Teste'},searchOnly:true});
    if(root.querySelector('[data-fi-ane]'))throw Error('wrong role');
    stop();
    App.mountFiControl(root,{profile:{role:'administrador_app'},request:async(action,input)=>{
     if(action!=='advisor.control')throw Error();
     return {enabled:input.enabled!==false,days:Array.from({length:7},()=>({date:'2026-12-29',requests:1,calls:1,hits:0,micros:60}))};
    }});
    root.querySelector('[data-fi-ane]').click();
   });
   await page.clock.runFor(200);
   const dialog=page.locator('dialog[open]');
   assert.equal(await dialog.locator('details').count(),8);
   assert.equal(await dialog.locator('details').filter({hasText:'chamadas'}).count(),7);
   assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().bottom<=innerHeight+1));
   await dialog.locator('.sahmt-menu-button').evaluate(b=>b.click());
   assert.match(await dialog.innerText(),/pausada/);
   await page.close();
  }
 }finally{await browser.close();}
});
