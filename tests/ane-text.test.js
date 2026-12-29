import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
for(const engine of [chromium,webkit])test('Texto do acervo · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
 const page=await browser.newPage();page.setDefaultTimeout(5000);
 const bundle=await build({stdin:{contents:"export {attachSearch} from './src/ane-search.js';export {documentLinks} from './src/ane-documents.js'",resolveDir:process.cwd()},external:['./html-training.js','./google-project-auth-runtime.js'],bundle:true,format:'iife',globalName:'Ane',write:false});
 await page.setContent('<button id="search">Buscar</button><div id="search-pane"><input id="search-input"><div id="search-count"></div><div id="matches"></div></div>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{
  window.calls=[];
  const api=async a=>{
   calls.push(a);
   if(a==='LIST')return {trainings:[{id:'x',title:'Manual',status:'PUBLISHED',audienceGroup:'GENERAL',version:1}]};
   return {revision:1,sections:[{title:'Início',html:'<style>secreto</style>'},{title:'Equipamento',html:'<p>Verifique a <b>válvula</b> antes do uso</p>'}]};
  };
  Ane.attachSearch({find:s=>document.querySelector(s),start(){},position(){},activities:()=>[],valid:()=>true,search:async()=>Object.assign([],{catalog:()=>Ane.documentLinks(api,()=>true,false,'x')})});
 });
 await page.click('#search');await page.fill('input','valvula');
 await page.getByText('Pesquisar também',{exact:false}).click();
 const result=page.locator('#matches button');
 await result.waitFor();
 assert.match(await result.innerText(),/Seção 2.*válvula/);
 await page.fill('input','secreto');assert.equal(await result.count(),0);
 await page.fill('input','valvula');await result.click();
 assert.equal(await page.locator('iframe').count(),2);
 assert.deepEqual(await page.evaluate(()=>calls),['LIST','CONTENT','CONTENT']);
 }finally{await browser.close();}
});
