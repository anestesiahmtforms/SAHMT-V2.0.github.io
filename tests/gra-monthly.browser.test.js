import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

for(const mobile of [false,true])test('GRA mensal '+(mobile?'celular':'computador'),async t=>{
 const browser=mobile?await webkit.launch():await chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{channel:'msedge'});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:mobile?{width:375,height:680}:{width:1200,height:820}});
 page.setDefaultTimeout(5000);
 await page.route('**/mock.html',r=>r.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><div class="app-shell"><div id="root"></div></div>'}));
 await page.route('**/src/**',r=>{
  const name=new URL(r.request().url()).pathname.split('/').pop();
  if(!['gra-cycle-ui.js','gra-event-ui.js','gra-event-layout.js','occurrence-schema.js','date-format.js','schedule-date.js','styles.css'].includes(name))return r.abort();
  return r.fulfill({contentType:name.endsWith('css')?'text/css':'application/javascript',body:readFileSync('src/'+name)});
 });
 await page.goto('http://localhost/mock.html');
 await page.evaluate(async()=>{
  const {openGra}=await import('/src/gra-cycle-ui.js');
  document.querySelector('#root').innerHTML='<dialog class="occurrence-dialog occurrence-followup"><div class="occurrence-dialog__form"><header class="occurrence-dialog__header"><h3></h3></header><div class="occurrence-dialog__body"></div><footer class="occurrence-dialog__footer"><button>Voltar</button></footer></div></dialog>';
  const dialog=document.querySelector('dialog'),body=dialog.querySelector('.occurrence-dialog__body');
  dialog.showModal();
  const item={id:'a',protocol:'GRA 001',data:{tema:'Processo',relato:'Comunicação incompleta',dados:[]}};
  const c={period:'2026-12',formId:'F03',campos:{eventClassification:'Evento sem Dano',immediateAction:'Checagem repetida',attendance:'reservado'},analise:'Relatos de comunicação incompleta',opcoes:['Revisar','Conferir','Comunicar'],compromisso:'Como vai conferir?',protocols:[item.protocol],responses:[]};
  openGra({entry:{id:'a',gra:{id:'a'},title:'Processo'},body,back(){},changed(){},canInteract:()=>true,
   render(title,html,back){dialog.querySelector('h3').textContent=title;body.innerHTML=html;dialog.querySelector('footer button').onclick=back;return ()=>true;},
   request:async(action,input)=>{
    if(action==='prepare')return {period:c.period,groups:[{title:'Comunicação',reason:'Problema de processo',items:[item]}]};
    if(action==='vote'){window.vote=input;c.responded=true;}
    return c;
   }});
 });
 const click=s=>page.getByRole('button',{name:s,exact:true}).click();
 await page.locator('input[type=radio]').first().waitFor();
 assert.equal(await page.locator('input[type=radio]').count(),3);
 assert.equal(await page.locator('[data-gra-field=description] p').textContent(),'Relatos de comunicação incompleta');
 assert.equal(await page.locator('[data-gra-field=eventClassification] p').textContent(),'Evento sem Dano');
 assert.equal(await page.locator('[data-gra-field=immediateAction] p').textContent(),'Checagem repetida');
 assert.ok(!(await page.locator('.gra-cycle').textContent()).includes('reservado'));
 assert.equal(await page.locator('.gra-event legend').textContent(),'FATORES CONTRIBUINTES');
 assert.ok(await page.locator('.gra-cycle').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.locator('input[type=radio]').nth(1).check();
 await page.locator('textarea').fill('Vou conferir antes da troca de turno.');
 await click('Enviar escolha e compromisso');
 assert.equal(await page.evaluate(()=>window.vote.choice),1);
 await page.getByText('Sua participação foi registrada.').waitFor();
 const {build}=await import('esbuild');
 const bundle=await build({entryPoints:['src/occurrence-followup-ui.js'],write:false,bundle:true,format:'esm',plugins:[{name:'local',setup(b){b.onResolve({filter:/.*/},a=>a.kind==='dynamic-import'?{external:true}:undefined);}}],logLevel:'error'});
 await page.route('**/followup.js',r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
 await page.evaluate(async()=>{
  window.followup=await import('/followup.js');
  const host=document.querySelector('#root');
  const entries=['2026-12','2027-01','2026-12','2026-11','2026-12'].map((registrationPeriod,i)=>({
    registrationPeriod,analysisClosed:i===1,id:'id'+i,formId:i===3?'F08':'F03',origin:'app',sequence:i+1
  }));
  let saved={version:0,parts:[]};
  const draft=id=>({campos:{immediateAction:'Passagem revisada'},analise:'Analyse '+id,opcoes:['a','b','c'],compromisso:'Como melhorar?',revision:'rev'});
  window.followup.mountOccurrenceFollowup(host,{repository:{listFollowups:async()=>({entries}),
    readOccurrenceFollowup:async({id})=>({entry:{...entries.find(e=>e.id===id),description:'Descrição original '+id}})},
    groupsMarkup:()=>'<button data-occurrence-group="A">A</button>',graRequest:async(action,input)=>{
      if(action==='draftRead')return structuredClone(saved);
      if(action==='draftSave'){
       if(input.version!==saved.version)throw Error('VERSION');
       saved={parts:structuredClone(input.parts),version:saved.version+1};
       return {version:saved.version};
      }
      if(action==='generate'){
       const part={...draft(input.id),ids:input.ids};
       saved.parts.push(structuredClone(part));
       return {...part,version:++saved.version};
      }
      if(action==='publishMonth'){
       if(!window.retryPublish){window.retryPublish=true;throw Error('FI_STORE_UNAVAILABLE');}
       window.published=input.parts.map(p=>p.ids);
       for(const ids of window.published)for(const id of ids)Object.assign(entries.find(e=>e.id===id),{analysisStarted:true,gra:{ids,id:ids[0],protocols:ids}});
       return {ok:true,count:input.parts.length};
      }
      if(action==='open')return {...draft(input.id),period:'2026-12',protocols:[input.id],responses:[]};
      window.comparisons=(window.comparisons||0)+1;
      return {period:'2026-12',groups:[['id0','id2'],['id4']].map(ids=>({title:'Situação',reason:'Teste',items:ids.map(id=>({id,protocol:id}))}))};
    },uid:'tester',
    isCurrent:()=>true,canInteract:()=>true,canShowHospital:()=>true,isAdministrator:()=>true})('app');
 });
 await page.locator('[data-occurrence-group="A"]').click();
 await page.locator('[data-followup-form="F03"]').click();
 await page.locator('[data-gra-month="2027-01"]').waitFor();
 assert.deepEqual(await page.locator('[data-gra-month] span').evaluateAll(els=>els.map(e=>e.firstChild.textContent)),['Janeiro de 2027 · 1 registro','Dezembro de 2026 · 3 registros']);
 assert.equal(await page.locator('[data-gra-month="2027-01"]').getAttribute('data-deadline-color'),'blue');
 assert.match(await page.locator('[data-gra-month="2026-12"]').textContent(),/31\/01\/2027/);
 await page.locator('[data-gra-month="2026-12"]').click();
 const prep=page.locator('[data-gra-prepare]');
 await prep.waitFor();
 assert.equal(await page.locator('[data-followup-record]').count(),3);
 assert.equal(await page.locator('[data-followup-record]:disabled').count(),3);
 await prep.click();
 await page.locator('.gra-prep button').filter({hasText:'GRA 003'}).click();
 await page.getByText('Descrição original id2').waitFor();
 await page.locator('[data-followup-back]').click();
 for(let i=0;i<3;i++)await click('Atualizar registros');
 assert.equal(await page.getByRole('button',{name:'Identificar relatos semelhantes'}).count(),1);
 await click('Identificar relatos semelhantes');
 assert.equal(await page.locator('[data-similar]').count(),2);
 await click('Gerar Fase I de todas as ocorrências');
 await page.getByText('Revisão da Fase I',{exact:true}).waitFor();
 assert.equal(await page.locator('.gra-prep textarea').count(),12);
 assert.equal(await page.evaluate(()=>window.comparisons),1);
 assert.equal(await page.evaluate(()=>window.published),undefined);
 await page.locator('.gra-prep textarea').first().fill('Revisão salva');
 await page.locator('[data-gra-field=immediateAction] textarea').first().fill('Alerta comunicado');
 await page.getByText(/Rascunho salvo · Acesso/).waitFor();
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-followup-back]').click();
 await prep.click();
 await click('Atualizar registros');
 await click('Retomar revisão da Fase I');
 assert.equal(await page.locator('.gra-prep textarea').first().inputValue(),'Revisão salva');
 assert.equal(await page.locator('[data-gra-field=immediateAction] textarea').first().inputValue(),'Alerta comunicado');
 assert.equal(await page.evaluate(()=>window.comparisons),1);
 await click('Liberar a Fase I do mês para a equipe');
 await page.getByText(/Não foi possível confirmar a liberação/).waitFor();
 assert.equal(await page.evaluate(()=>window.published),undefined);
 await click('Liberar a Fase I do mês para a equipe');
 await page.getByText('Fase I liberada · 2 análises publicadas.').waitFor();
 await page.locator('[data-followup-record="id2"]:enabled').waitFor();
 assert.deepEqual(await page.evaluate(()=>window.published),[['id0','id2'],['id4']]);
 assert.equal(await page.locator('[data-followup-record]:enabled').count(),3);
 await page.locator('[data-followup-record="id2"]').click();
 await page.getByText('Analyse id0').waitFor();
 assert.equal(await page.locator('input[type=radio]').count(),3);
 assert.ok(await page.getByRole('button',{name:'FASE II – PLANO DE AÇÃO E RESULTADOS'}).isDisabled());
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-gra-month="2027-01"]').click();
 await page.locator('[data-followup-record="id1"]').waitFor();
 assert.equal(await page.locator('[data-followup-record]').count(),1);
});
