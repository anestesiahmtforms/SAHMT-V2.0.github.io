import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import fs from 'node:fs';
import {manageBank} from '../worker-fi-control/ane-bank.js';

test('Banco da ANE · cadastro, edição, rotação e exclusão no celular e computador',async()=>{
 const bundle=await build({stdin:{contents:"export {mountLuna} from './src/luna.js';export {mountFiControl} from './src/fi-control-ui.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'App'});
 const browser=await chromium.launch();
 try{
  for(const width of [375,1280]){
   const page=await browser.newPage({viewport:{width,height:710},reducedMotion:'reduce'});
   page.setDefaultTimeout(4000);
   const rows=new Map();
   const store={get:async(c,k)=>structuredClone(rows.get(k)),getMany:async()=>[],
    transaction:async fn=>fn({...store,set:(c,k,v)=>rows.set(k,v)})};
   await page.exposeFunction('bank',input=>manageBank(store,input));
   await page.setContent('<main></main>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   for(const file of ['styles','governance-palette','governance-theme','fi-control'])
    await page.evaluate(css=>{const style=document.createElement('style');style.textContent=css;document.head.append(style);},fs.readFileSync('src/'+file+'.css','utf8'));
   await page.evaluate(()=>App.mountFiControl(document.querySelector('main'),{profile:{role:'administrador_app'},
    request:async(action,input)=>action==='advisor.bank'?window.bank(input):{enabled:false,days:[]}}));
   await page.click('[data-fi-ane]');
   await page.click('[data-bank]');
   const d=page.locator('.ane-bank');
   await d.locator('select').selectOption('labels');
   await page.evaluate(()=>{window.watchBank=App.mountLuna({uid:'editor',mode:'administrator',route:'fi-control',active:()=>true,available:()=>true});});
   await d.locator('[data-add]').click();
   await d.getByRole('button',{name:'Cancelar'}).click();
   assert.equal(await d.getByText(/Falta preencher este campo/).count(),0);
   await page.evaluate(()=>window.watchBank());
   await d.locator('[data-add]').click();
   await d.locator('textarea').fill('Dica de exemplo.');
   await d.locator('[type=submit]').click();
   await d.getByText('Dica de exemplo.').waitFor();
   await d.getByText('Editar',{exact:true}).first().click();
   await d.locator('textarea').fill('Confira a data da etiqueta.');
   await d.locator('[type=submit]').click();
   await d.getByText('Confira a data da etiqueta.').waitFor();
   assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().bottom<=innerHeight));
   await d.locator('footer button').click();
   await page.click('dialog[open] footer button');
   await page.evaluate(()=>{
    window.stopAne=App.mountLuna({uid:'test',mode:'team',route:'labels',active:()=>true,available:()=>true,
     request:({topic})=>window.bank({op:'list',topic})});
   });
   await page.locator('#mascot').evaluate(el=>el.click());
   await page.locator('#more').click();
   await page.locator('#bubble').getByText('Confira a data da etiqueta.').waitFor();
   await page.evaluate(()=>window.stopAne());
   await page.click('[data-fi-ane]');
   await page.click('[data-bank]');
   await d.locator('select').selectOption('labels');
   await d.getByText('Confira a data da etiqueta.').waitFor();
   page.once('dialog',prompt=>prompt.accept());
   await d.getByText('Excluir',{exact:true}).first().click();
   await d.getByText('Confira a data da etiqueta.').waitFor({state:'detached'});
   assert.ok(!rows.get('ane-bank-labels').items.includes('Confira a data da etiqueta.'));
   await page.close();
  }
 }finally{await browser.close();}
});
