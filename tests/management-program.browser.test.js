import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('as 12 áreas no celular e no computador usam as dez funções e a mesma ficha',async t=>{
 const server=createServer(async(req,res)=>{
   if(req.url==='/'){
     res.setHeader('Content-Type','text/html; charset=utf-8');
     res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/src/management-cards.css"><main></main>');return;
   }
   if(!/^\/src\/[\w-]+\.(js|css)$/.test(req.url)){res.writeHead(404).end();return;}
   try{res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':'text/css');res.end(await readFile(new URL('..'+req.url,import.meta.url)));}
   catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
 const browser=await chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{});
 t.after(()=>browser.close());
 for(const width of [390,1100]){
   const page=await browser.newPage({viewport:{width,height:800}});
   const external=[];
   page.on('request',req=>{if(new URL(req.url()).hostname!=='127.0.0.1')external.push(req.url());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.evaluate(async()=>{
     const [{mountProgram},{MANAGEMENT_AREA_SEED}]=await Promise.all([import('/src/management-program-ui.js'),import('/src/management-seed.js')]);
     const data=new Map(),user={uid:'u',displayName:'Gestor'};
     window.scans=0;
     const store={read:async path=>{window.paths.push(path);return data.get(path)||{};},save:async(path,old,changes)=>{data.set(path,{...old,...changes});},hasActivities:async()=>{window.scans++;return false;},refresh(){}};
     window.openGroup=i=>{
       window.paths=[];
       window.controller?.();
       const area={...MANAGEMENT_AREA_SEED[i],managerUids:['u']};
       window.controller=mountProgram(document.querySelector('main'),{area,profile:{role:'administrador_app'},user,store,period:{year:2027,half:1},current:()=>true,can:()=>true,onPeriod(){},openLegacy(){}});
     };
   });
   for(let i=0;i<12;i++){
     await page.evaluate(i=>window.openGroup(i),i);
     await page.locator('.mp-grid').waitFor();
     const paths=await page.evaluate(()=>window.paths);
     assert.equal(paths.length,2);
     assert.match(paths[0],/programDeliveries\/2027-S1$/);
     assert.match(paths[1],/^managementProgramMeetings\//);
     const sections=await page.locator('.mp-grid button').evaluateAll(bs=>bs.map(b=>b.dataset.program));
     assert.equal(sections.length,10);
     for(const section of sections){
       await page.locator('[data-program="'+section+'"]').evaluate(b=>b.click());
       await page.locator('.mp h3').first().waitFor();
       await page.evaluate(()=>window.controller.goBack());
       await page.locator('.mp-grid').waitFor();
     }
   }
   assert.equal(await page.evaluate(()=>window.scans),0);
   await page.evaluate(()=>window.openGroup(4));
   await page.locator('[data-program="routine"]').click();
   await page.locator('[data-program="checkLegacy"]').click();
   await page.getByText('Nenhuma atividade anterior encontrada.').waitFor();
   assert.equal(await page.evaluate(()=>window.scans),1);
   await page.evaluate(()=>window.controller.goBack());
   await page.locator('[data-program="action"]').click();
   await page.getByRole('button',{name:'Usar sugestão da área'}).click();
   await page.getByLabel('Situação').selectOption('Concluída');
   await page.getByLabel('Qual foi o resultado?').fill('Pendência resolvida');
   await page.getByRole('checkbox').check();
   await page.locator('[data-edit="action"] button.primary-button').click();
   await page.getByText('Salvo.',{exact:true}).waitFor();
   await page.evaluate(()=>window.controller.goBack());
   await page.getByRole('button',{name:'Relatórios de Gestão'}).click();
   assert.equal(await page.evaluate(()=>window.paths.some(p=>p.endsWith('2027-S2'))),false);
   await page.getByRole('button',{name:'APRESENTAR',exact:true}).click();
   assert.match(await page.locator('.mp-report').innerText(),/Pendência resolvida/);
   await page.evaluate(()=>window.controller.goBack());
   await page.getByRole('button',{name:'Ver encerramento anual'}).click();
   assert.match(await page.locator('.mp-report').innerText(),/Pendência resolvida/);
   assert.match(await page.locator('.mp-report').innerText(),/2º semestre/);
   await page.evaluate(()=>window.controller.goBack());
   await page.getByLabel('Semestre').selectOption('2');
   await page.locator('[data-program="action"]').click();
   await page.getByRole('button',{name:'Continuar a ação do 1º semestre'}).click();
   assert.equal(await page.getByLabel('Quem responde?').inputValue(),'Gestor');
   assert.equal(await page.getByLabel('Até quando?').inputValue(),'2027-12-31');
   await page.getByLabel('Exercício').fill('2028');
   await page.getByLabel('Exercício').press('Tab');
   await page.waitForFunction(()=>document.querySelector('[name="due"]')?.max==='2028-12-31');
   assert.equal(await page.getByLabel('O que vamos melhorar?').inputValue(),'');
   await page.evaluate(async()=>{
     window.controller();
     const {mountProgramBoard}=await import('/src/management-program-ui.js');
     const {MANAGEMENT_AREA_SEED}=await import('/src/management-seed.js');
     const areas=MANAGEMENT_AREA_SEED.map((a,i)=>({...a,active:true,version:2,managerUids:i?[]:['u'],memberUids:['existing']}));
     window.saved=[];window.queries=0;window.programReads=0;
     const store={loadAreas:async()=>{},people:async()=>{
       window.queries++;
       return [{name:'Júlia Souza',sigla:'JS',id:'new1',ready:true},{name:'Júlia Souza',sigla:'JSS',id:'new2'},{name:'Gestor atual',id:'u',ready:true}];
     },read:async()=>{window.programReads++;return {};}};
     mountProgramBoard(document.querySelector('main'),{areas,store,user:{uid:'u'},period:{year:2027,half:1},current:()=>true,
       readable:()=>true,mayConsultNames:true,saveAssignments:async(a,input)=>{window.saved.push({area:a.id,...input});return {...input,version:input.version+1};}});
   });
   assert.equal(await page.evaluate(()=>window.queries),0);
   await page.getByRole('button',{name:'Cadastrar gestores'}).click();
   const picker=page.locator('dialog.mp-picker');
   await picker.getByText('11 de 12 áreas sem gestor').waitFor();
   assert.equal(await picker.locator('select').inputValue(),'1');
   assert.equal(await picker.locator('[data-save]').isDisabled(),true);
   await picker.getByRole('searchbox').fill('julia');
   assert.equal(await picker.getByRole('checkbox').count(),2);
   await picker.getByRole('checkbox').first().check();
   await picker.getByRole('searchbox').fill('jss');
   await picker.getByRole('checkbox').check();
   await picker.getByText('Salvar e avançar').click();
   await picker.getByText('10 de 12 áreas sem gestor').waitFor();
   assert.equal(await picker.locator('select').inputValue(),'2');
   assert.deepEqual(await page.evaluate(()=>window.saved),[{area:'area-coordenacao-administrativa',managerUids:['new1','new2'],memberUids:['existing'],version:2}]);
   assert.deepEqual(await page.evaluate(()=>[window.queries,window.programReads]),[1,0]);
   await picker.locator('select').selectOption('0');
   assert.equal(await picker.getByRole('checkbox').first().isChecked(),true);
   await picker.getByText('Fechar').click();
   await page.locator('.mp-board summary').click();
   await page.locator('[data-filter="unassigned"]').click();
   assert.equal(await page.locator('tbody tr:visible').count(),10);
   await page.locator('[data-filter="all"]').click();
   assert.equal(await page.locator('tbody tr:visible').count(),12);
   assert.equal(await page.evaluate(()=>window.programReads),24);
   assert.deepEqual(external,[]);
   await page.close();
 }
});
