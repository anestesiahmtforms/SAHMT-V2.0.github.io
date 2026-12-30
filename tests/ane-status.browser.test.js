import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const bundle=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
for(const engine of [chromium,webkit])test('Minha situação mostra pendências antes dos pontos e permite nova consulta · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
  await page.clock.install();
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   window.data={score:null,items:[{title:'Atividade disponível',id:'a'}]};
   window.calls=0;
   Ane.mountLuna({uid:'teste',mode:'team',route:'labels',active:()=>true,available:()=>true,
    readActivities:async(signal,trial,notify,full)=>full?[{id:'event',title:'Análise de ocorrência',progress:'yellow',dueAt:Date.now()-1000,open:()=>window.opened=true}]:[],
    personal:()=>window.data,readScore:()=>new Promise(resolve=>{
     calls++;window.answer=()=>{data.score={points:31,maximum:40};resolve();};
    })});
  });
  const host=page.locator('[data-luna]'),click=id=>host.locator('#'+id).evaluate(b=>b.click());
  await click('mascot');await click('status');
  const text=()=>host.locator('#bubble').innerText();
  assert.match(await text(),/Minha situação/);
  assert.match(await text(),/Atividade disponível/);
  assert.match(await text(),/Análise de ocorrência/);
  assert.match(await text(),/Em andamento · Prazo vencido/);
  assert.ok((await text()).indexOf('Análise de ocorrência')<(await text()).indexOf('Desempenho em atividades'));
  assert.match(await text(),/consultando sua pontuação/);
  await page.clock.fastForward(36000);
  assert.match(await text(),/Conferir pendências e pontos/);
  await click('status');await page.evaluate(()=>answer());
  assert.match(await text(),/31 de 40/);
  assert.equal(await page.evaluate(()=>calls),2);
  await host.locator('#personal button[data-id=event]').evaluate(b=>b.click());
  assert.ok(await page.evaluate(()=>window.opened));
  await page.evaluate(()=>data.score=null);
  await click('mascot');await click('status');await click('close');
  await page.evaluate(()=>answer());
  assert.ok(await host.locator('#bubble').isHidden());
 }finally{await browser.close();}
});
