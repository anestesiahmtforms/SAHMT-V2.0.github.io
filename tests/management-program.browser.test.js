import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('as 12 áreas no celular e no computador usam as dez funções e a mesma ficha',async t=>{
 const server=createServer(async(req,res)=>{
   if(req.url==='/'){
     res.setHeader('Content-Type','text/html; charset=utf-8');
     res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/management-cards.css"><main></main>');return;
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
   await page.clock.setFixedTime(new Date('2027-03-01T12:00:00Z'));
   const exercise=page.getByRole('combobox',{name:'Exercício'});
   const years=['2026','2027','2028','2029','2030'];
   const external=[];
   page.on('request',req=>{if(new URL(req.url()).hostname!=='127.0.0.1')external.push(req.url());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.evaluate(async()=>{
     const [{mountProgram},{MANAGEMENT_AREA_SEED}]=await Promise.all([import('/src/management-program-ui.js'),import('/src/management-seed.js')]);
     const data=new Map(),user={uid:'u',displayName:'Gestor'};
     window.scans=0;window.data=data;
     data.set('managementAreas/'+MANAGEMENT_AREA_SEED[4].id+'/programDeliveries/2026-S1',
       {title:'Plano anterior',result:'Registro antigo',status:'Concluída',num:0,den:1,measuredFor:'Taxa'});
     const store={read:async path=>{window.paths.push(path);return data.get(path)||{};},save:async(path,old,changes)=>{
       if(window.refuseSave)throw Object.assign(Error('denied'),{code:'permission-denied'});
       data.set(path,{...old,...changes});return data.get(path);
     },hasActivities:async()=>{window.scans++;return false;},loadAreas:async()=>{},refresh(){}};
     window.openGroup=i=>{
       window.paths=[];
       window.controller?.();
       const area={...MANAGEMENT_AREA_SEED[i],managerUids:['u'],active:true};
       window.controller=mountProgram(document.querySelector('main'),{area,profile:{role:'administrador_app'},user,store,period:{year:2027},current:()=>true,can:()=>true,onPeriod(){},openLegacy(){}});
     };
   });
   for(let i=0;i<12;i++){
     await page.evaluate(i=>window.openGroup(i),i);
     await page.locator('.mp-grid').waitFor();
     const paths=await page.evaluate(()=>window.paths);
     assert.equal(paths.length,3);
     assert.match(paths[0],/programYears\/2027$/);
     assert.equal(await page.locator('.mp-grid .mp-status').count(),10);
     assert.equal(await page.locator('.mp-summary summary .mp-status').textContent(),'Não iniciado');
     assert.match(paths[1],/programDeliveries\/2027-S1$/);
     assert.match(paths[2],/^managementProgramMeetings\//);
     assert.equal(await page.locator('[name="half"]').count(),1);
     assert.deepEqual(await exercise.locator('option').allTextContents(),years);
     assert.equal(await exercise.inputValue(),'2027');
     await page.locator('.mp-summary summary').click();
     assert.match(await page.locator('.mp-overview').innerText(),/30\/06\/2027/);
     await page.locator('.mp-summary summary').click();
     const sections=await page.locator('.mp-grid button').evaluateAll(bs=>bs.map(b=>b.dataset.program));
     assert.equal(sections.length,10);
     for(const section of sections){
       await page.locator('[data-program="'+section+'"]').evaluate(b=>b.click());
       await page.locator('.mp h3').first().waitFor();
       if(section==='action'){
         assert.equal(await page.locator('[name=due]').inputValue(),'2027-06-30');
         await page.selectOption('[name=half]','2');
         assert.equal(await page.locator('[name=due]').inputValue(),'2027-12-31');
         await page.selectOption('[name=half]','1');
       }
       if(section==='assessment'){
         const field=page.locator('[name=opinion]');
         assert.equal(await field.isEnabled(),i===4);
         assert.match(await page.locator('.mp-meta').innerText(),/Responsável pelo parecer: Gestor da Qualidade/);
         if(i===4){
           await page.selectOption('[name=assessmentArea]','area-gestao-operacional');
           await field.fill('Primeiro');
           await page.locator('[data-edit=assessment] button.primary-button').click();
           await page.selectOption('[name=half]','2');
           assert.equal(await field.inputValue(),'');
           await field.fill('Segundo');
           await page.locator('[data-edit=assessment] button.primary-button').click();
           assert.deepEqual(await page.evaluate(()=>window.data.get('managementAreas/area-gestao-operacional/programYears/2027')),{opinionS1:'Primeiro',opinionS2:'Segundo'});
           await page.selectOption('[name=assessmentArea]','area-gestao-financeira');
           await field.fill('Parecer sintético');
           await page.locator('[data-edit=assessment] button.primary-button').click();
           assert.equal(await page.evaluate(()=>window.data.get('managementAreas/area-gestao-financeira/programYears/2027')?.opinionS2),'Parecer sintético');
         }
       }
       if(section==='routine'&&await page.locator('.mp-activities').count()){
         assert.equal(await page.locator('.mp-activities h3').innerText(),'ATIVIDADES');
         assert.equal(await page.locator('.mp-activities [data-program=legacy]').textContent(),'DOCUMENTOS E TREINAMENTOS');
       }
       if(section==='identity'&&i===2){
         const field=page.getByLabel('Finalidades da gestão');
         assert.match(await field.inputValue(),/8\. Realizar anualmente/);
         const value='A'.repeat(20000);
         await field.fill(value);
         await page.locator('[data-edit="purpose"] button.primary-button').click();
         await page.getByText('Salvo.',{exact:true}).waitFor();
         assert.equal(await field.inputValue(),value);
       }
       if(section==='annual'){
         const field=page.getByLabel('Prioridade 1'),save=page.locator('[data-edit="annual"] button.primary-button');
         const text=i===0?'Ação anual'.repeat(2000):'Prioridade da área '+i;
         await page.getByRole('button',{name:'Ano anterior'}).click();
         assert.equal(await page.getByRole('button',{name:'Ano anterior'}).isDisabled(),true);
         assert.equal(await page.locator('.sahmt-year-notice').innerText(),'Data passada · Ano atual 2027');
         assert.equal(await field.inputValue(),'');
         await field.fill(text);
         if(i===0){
           await page.evaluate(()=>window.refuseSave=true);
           await save.click();
           await page.getByText(/Prioridade não salva/).waitFor();
           await page.evaluate(()=>window.refuseSave=false);
           for(const act of [()=>page.locator('[data-program="refresh"]').click(),()=>exercise.selectOption('2027'),()=>page.getByRole('button',{name:'Ano seguinte'}).click(),()=>page.evaluate(()=>window.controller.goBack())]){
             const confirm=page.waitForEvent('dialog').then(d=>d.dismiss());
             await Promise.all([confirm,act()]);
             assert.equal(await field.inputValue(),text);
             assert.equal(await exercise.inputValue(),'2026');
             assert.equal(await page.getByRole('button',{name:'Ano anterior'}).isDisabled(),true);
           }
         }
         await save.click();
         await page.getByText('Prioridade de 2026 salva.',{exact:true}).waitFor();
         await page.locator('[data-program="refresh"]').click();
         assert.equal(await field.inputValue(),text);
         if(i===2){
           await page.getByText('Adicionar Prioridade 2',{exact:true}).click();
           await page.getByLabel('Prioridade 2').fill('Rever horários');
           await page.getByText('Adicionar Prioridade 3',{exact:true}).click();
           await page.getByLabel('Prioridade 3').fill('Acompanhar indicadores');
           await save.click();
           await page.getByText('Prioridade de 2026 salva.',{exact:true}).waitFor();
           await page.locator('[data-program="refresh"]').click();
           assert.equal(await page.getByLabel('Prioridade 3').inputValue(),'Acompanhar indicadores');
           await page.getByLabel('Prioridade 2').fill('');
           await save.click();
           await page.getByText('Prioridade de 2026 salva.',{exact:true}).waitFor();
           assert.equal(await page.getByLabel('Prioridade 2').inputValue(),'Acompanhar indicadores');
         }
         assert.equal(await page.locator('.mp-meta .mp-status').textContent(),'Prioridade definida');
         assert.match(await page.locator('.mp').innerText(),/Em planejamento/);
         await exercise.selectOption('2027');
         assert.equal(await field.inputValue(),'');
       }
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
   await page.locator('[data-program="indicator"]').click();
   await page.getByLabel('Indicador anual opcional').fill('Taxa');
   await page.locator('[data-edit="indicator"] button.primary-button').click();
   await page.getByText('Salvo.',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>[...window.data.values()].find(r=>r.indicator)?.frequency),'YEARLY');
   await page.evaluate(()=>window.controller.goBack());
   await page.locator('[data-program="action"]').click();
   await page.selectOption('[name=half]','2');
   await page.getByRole('button',{name:'Usar sugestão da área'}).click();
   assert.equal(await page.getByLabel('Até quando?').inputValue(),'2027-12-31');
   await page.getByLabel('Numerador').fill('3');
   await page.getByLabel('Denominador').fill('4');
   await page.getByLabel('Situação').selectOption('Concluída');
   await page.getByLabel('Qual foi o resultado?').fill('Pendência resolvida');
   await page.getByRole('checkbox').check();
   await page.locator('[data-edit="action"] button.primary-button').click();
   await page.getByText('Salvo.',{exact:true}).waitFor();
   await page.evaluate(()=>window.controller.goBack());
   await page.getByRole('button',{name:'Relatórios de Gestão'}).click();
   assert.equal(await page.evaluate(()=>window.paths.some(p=>p.endsWith('2027-S1'))),true);
   await page.getByRole('button',{name:'APRESENTAR',exact:true}).click();
   assert.match(await page.locator('.mp-report').innerText(),/Pendência resolvida/);
   await page.evaluate(()=>window.controller.goBack());
   const report=await page.locator('.mp-report').innerText();
   assert.match(report,/Relatório 2º semestre · 2027/);
   assert.match(report,/75%/);
   assert.equal(await page.locator('.mp-chart-fill').evaluate(el=>el.style.width),'75%');
   assert.equal(await page.locator('.mp-chart').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   assert.doesNotMatch(report,/Registro antigo/i);
   await page.evaluate(()=>window.controller.goBack());
   await page.locator('[data-program="annual"]').click();
   await exercise.selectOption('2026');
   await page.getByText(/Ficha anterior/).click();
   assert.match(await page.locator('.mp details').innerText(),/Registro antigo/);
   assert.equal(await page.locator('.mp details form').count(),0);
   await exercise.selectOption('2027');
   await page.evaluate(()=>window.controller.goBack());
   await page.locator('[data-program="action"]').click();
   assert.equal(await page.getByLabel('O que vamos melhorar?').isDisabled(),true);
   assert.equal(await page.getByLabel('Quem responde?').inputValue(),'Gestor');
   assert.equal(await page.getByLabel('Até quando?').inputValue(),'2027-12-31');
   for(const year of years.filter(y=>y!=='2027')){
     await exercise.selectOption(year);
     await page.waitForFunction(y=>document.querySelector('[name="due"]')?.max===y+'-12-31',year);
     assert.equal(await exercise.inputValue(),year);
     assert.deepEqual(await exercise.locator('option').allTextContents(),years);
     assert.equal(await page.getByLabel('O que vamos melhorar?').inputValue(),'');
     assert.equal(await page.getByLabel('Até quando?').inputValue(),year+'-12-31');
   }
   await exercise.selectOption('2027');
   assert.equal(await page.getByLabel('Qual foi o resultado?').inputValue(),'Pendência resolvida');
   await page.evaluate(async()=>{
     window.controller();
     const {mountProgramBoard}=await import('/src/management-program-ui.js');
     const {MANAGEMENT_AREA_SEED}=await import('/src/management-seed.js');
     const areas=MANAGEMENT_AREA_SEED.map((a,i)=>({...a,active:true,version:2,managerUids:i?[]:['u'],memberUids:['existing']}));
     window.saved=[];window.queries=0;window.programReads=0;window.boardPaths=[];
     const store={loadAreas:async()=>{},people:async()=>{
       window.queries++;
       return [{name:'Júlia Souza',sigla:'JS',id:'new1',ready:true},{name:'Júlia Souza',sigla:'JSS',id:'new2'},{name:'Gestor atual',id:'u',ready:true}];
     },read:async path=>{window.programReads++;window.boardPaths.push(path);return window.data.get(path)||{};}};
     mountProgramBoard(document.querySelector('main'),{areas,store,user:{uid:'u'},period:{year:2027},current:()=>true,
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
   assert.match(await picker.innerText(),/cada gestor recebe acesso a esta área/);
   assert.doesNotMatch(await picker.innerText(),/pendente/);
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
   assert.equal(await page.evaluate(()=>window.programReads),36);
   assert.equal(await page.evaluate(()=>window.boardPaths.filter(p=>p.endsWith('2027-S1')).length),12);
   await page.selectOption('[name=half]','2');
   await page.waitForFunction(()=>window.programReads===72);
   assert.equal(await page.evaluate(()=>window.boardPaths.filter(p=>p.endsWith('2027-S2')).length),12);
   await page.locator('[data-filter="done"]').click();
   assert.equal(await page.locator('tbody tr:visible').count(),1);
   assert.deepEqual(await exercise.locator('option').allTextContents(),years);
   await exercise.selectOption('2030');
   await page.waitForFunction(()=>window.programReads===108);
   assert.equal(await page.locator('tbody tr:visible').count(),0);
   assert.equal(await page.evaluate(()=>window.boardPaths.slice(72).every(path=>path.includes('/2030-')||path.endsWith('/2030'))),true);
   await exercise.selectOption('2027');
   await page.waitForFunction(()=>window.programReads===144);
   assert.equal(await page.locator('tbody tr:visible').count(),1);
   assert.deepEqual(external,[]);
   await page.close();
 }
});
