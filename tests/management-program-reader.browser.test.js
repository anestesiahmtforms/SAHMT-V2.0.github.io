import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('leitura e edição em janela sobre a área, sem alteração automática na ficha',async t=>{
 const server=createServer(async(req,res)=>{
   if(req.url==='/'){
     res.setHeader('Content-Type','text/html; charset=utf-8');
     res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/management-cards.css"><div class="app-shell app-shell--management"><dialog class="management-area-dialog mp-dialog"><header class="management-area-dialog__header"><h2 id="management-area-dialog-title">Gestão da Qualidade</h2></header><div class="management-area-dialog__body"><main class="management-area-detail" id="management-area-detail"></main></div><div class="management-area-dialog__footer">Voltar</div></dialog></div>');return;
   }
   if(!/^\/src\/[\w-]+\.(js|css)$/.test(req.url)){res.writeHead(404).end();return;}
   try{res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':'text/css');res.end(await readFile(new URL('..'+req.url,import.meta.url)));}
   catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
 const browser=await chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{});
 t.after(()=>browser.close());
 for(const width of [390,1100]){
   const page=await browser.newPage({viewport:{width,height:800},hasTouch:width<500});
   const exercise=page.getByRole('combobox',{name:'Exercício'});
   const external=[];
   page.on('request',req=>{if(new URL(req.url()).hostname!=='127.0.0.1')external.push(req.url());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.evaluate(async()=>{
     const [{mountProgram},{MANAGEMENT_AREA_SEED}]=await Promise.all([import('/src/management-program-ui.js'),import('/src/management-seed.js')]);
     const data=new Map(),user={uid:'u',displayName:'Gestor'};
     window.data=data;
     document.querySelector('dialog').showModal();
     const path='managementAreas/'+MANAGEMENT_AREA_SEED[4].id;
     window.path=path;
     data.set(path+'/programYears/2026',{priority:'Primeiro parágrafo.\n\nSegundo parágrafo com <b>texto</b>. '+('Revisar a atividade. '.repeat(16))});
     data.set(path+'/programDeliveries/2026-S2',{title:'Ação da área',status:'Concluída',result:'Texto concluído',evidence:'https://example.org/doc'});
     data.set(path+'/programYears/2027',{indicator:'Cobertura',target:'95%'});
     window.paths=[];
     const store={
       read:async path=>{window.paths.push(path);return data.get(path)||{};},
       save:async(path,old,changes)=>data.set(path,{...old,...changes})
     };
     const area={...MANAGEMENT_AREA_SEED[4],managerUids:['u'],active:true};
     window.controller=mountProgram(document.querySelector('main'),{area,profile:{role:'administrador_app'},user,store,
       period:{year:2026},current:()=>true,can:()=>true,onPeriod(){}});
   });

   page.setDefaultTimeout(3500);
   const reader=page.locator('dialog.mp-reader[open]');
   const close=reader.getByRole('button',{name:'Fechar'});
   const tap=async el=>width<500?el.tap():el.click();
   await page.locator('[data-program="annual"]').click();
   const field=page.locator('[name="priority"]'),original=await field.inputValue();
   const paths=await page.evaluate(()=>window.paths.length);
   await tap(field);
   await reader.waitFor();
   assert.equal(await reader.locator('.mp-reader-copy').textContent(),original);
   assert.equal(await reader.locator('b').count(),0);
   assert.equal(await reader.locator('textarea').isVisible(),false);
   assert.ok(await reader.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.offsetWidth<=innerWidth&&d.offsetHeight<=innerHeight));
   const font=()=>reader.locator('.mp-reader-copy').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
   const before=await font();
   await reader.getByRole('button',{name:'Aumentar letra'}).click();
   assert.ok((await font())>before);
   await reader.getByRole('button',{name:'Diminuir letra'}).click();
   await reader.getByText('Editar texto').click();
   const draft=reader.locator('textarea');
   assert.equal(await draft.getAttribute('data-limit'),'20000');
   await draft.fill('a'.repeat(20001));
   assert.equal((await draft.inputValue()).length,20001);
   assert.equal(await draft.evaluate(el=>el.checkValidity()),false);
   await draft.fill('a'.repeat(20000));
   assert.equal(await draft.evaluate(el=>el.checkValidity()),true);
   await draft.fill('Alteração ainda não salva');
   await reader.getByText('Aplicar à ficha').click();
   assert.equal(await field.inputValue(),'Alteração ainda não salva');
   assert.equal(await page.evaluate(()=>window.data.get(window.path+'/programYears/2026').priority),original);
   assert.equal(await page.evaluate(()=>window.paths.length),paths);
   await page.getByRole('button',{name:'Ampliar texto'}).press('Enter');
   await reader.getByText('Editar texto').click();
   await draft.fill('Alteração descartada');
   page.once('dialog',d=>d.accept());
   await close.click();
   assert.equal(await field.inputValue(),'Alteração ainda não salva');
   await page.locator('[data-edit="annual"] button.primary-button').click();
   await page.getByText('Prioridade de 2026 salva.',{exact:true}).waitFor();
   await page.evaluate(()=>window.controller.goBack());
   await page.locator('[data-program="action"]').click();
   const result=page.locator('[name="result"]');
   assert.equal(await result.isDisabled(),true);
   await result.scrollIntoViewIfNeeded();
   const box=await result.boundingBox();
   await page.mouse.click(box.x+16,box.y+16);
   assert.equal(await reader.locator('.mp-reader-copy').textContent(),'Texto concluído');
   assert.equal(await reader.getByText('Editar texto').isVisible(),false);
   await page.keyboard.press('Escape');
   await reader.waitFor({state:'hidden'});
   assert.ok(await page.locator('dialog.mp-dialog').isVisible());
   await page.locator('.mp-text:has([name="evidence"]) [data-expand]').click();
   assert.equal(await reader.locator('.mp-reader-copy').textContent(),'https://example.org/doc');
   await close.click();
   await exercise.selectOption('2027');
   await page.selectOption('[name=half]','2');
   await page.locator('[name="due"][max="2027-12-31"]').waitFor();
   await tap(result);
   assert.equal(await reader.count(),0);
   await result.fill('Primeiro resultado real');
   await tap(result);
   assert.equal(await reader.locator('.mp-reader-copy').textContent(),'Primeiro resultado real');
   await close.click();
   await tap(page.locator('[name="owner"]'));
   assert.equal(await reader.locator('.mp-reader-copy').textContent(),'Gestor');
   assert.ok(await page.evaluate(()=>window.controller.goBack()));
   await reader.waitFor({state:'hidden'});
   await page.locator('[name="num"]').click();
   assert.equal(await reader.count(),0);
   assert.deepEqual(external,[]);
   await page.close();
 }
});
