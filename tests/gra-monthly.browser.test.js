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
  const c={period:'2026-12',formId:'F03',registro:{attendance:'ATD-123',eventDate:'22/11/2026',description:'Descrição inicial',diagnosisOrTreatment:'Diagnóstico registrado'},campos:{eventClassification:'Evento sem Dano',immediateAction:'Checagem repetida',attendance:'reservado'},analise:'Relatos de comunicação incompleta',opcoes:['Revisar','Conferir','Comunicar'],compromisso:'Como vai conferir?',protocols:[item.protocol],responses:[]};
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
 assert.deepEqual(await page.locator('[data-gra-field=description] p').allTextContents(),['Descrição inicial','Relatos de comunicação incompleta']);
 assert.equal(await page.locator('[data-gra-field=attendance] p').textContent(),'ATD-123');
 assert.equal(await page.locator('[data-gra-field=eventDate] p').textContent(),'22/11/2026');
 assert.equal(await page.locator('[data-gra-field=diagnosisOrTreatment] p').textContent(),'Diagnóstico registrado');
 assert.equal(await page.locator('[data-gra-field=author]').count(),0);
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
 await page.addStyleTag({content:readFileSync('src/folder-switches.css','utf8')});
 const bundle=await build({stdin:{contents:"export * from './src/occurrence-followup-ui.js';export * from './src/gra-folder-controls.js';",resolveDir:process.cwd()},write:false,bundle:true,format:'esm',plugins:[{name:'local',setup(b){b.onResolve({filter:/.*/},a=>a.kind==='dynamic-import'?{external:true}:undefined);}}],logLevel:'error'});
 await page.route('**/followup.js',r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
 await page.evaluate(async()=>{
  window.followup=await import('/followup.js');
  const host=document.querySelector('#root');
  const entries=['2026-12','2027-01','2026-12','2026-11','2026-12'].map((registrationPeriod,i)=>({
    registrationPeriod,analysisClosed:i===1,id:'id'+i,formId:i===3?'F08':'F03',origin:'app',sequence:i+1
  }));
  Object.assign(entries[1],{resultAt:Date.parse('2027-01-16T02:05:00Z'),acknowledgedAt:Date.parse('2027-01-16T03:20:00Z')});
  let saved={version:0,parts:[]};
  window.policy={version:0,disabled:[],months:[]};
  const graFolders=window.followup.createGraFolderControls({admin:()=>true,current:()=>true,request:async(action,input)=>{
   if(action==='folderSet'){
    const p=window.policy;
    if(input.version!==p.version)throw Error('stale');
    if(input.path==='app/A/F03/2026-12')p.months=input.enabled?[input.path]:[];
    else p.disabled=input.enabled?[]:[input.path];
    p.version++;
   }
   return structuredClone(window.policy);
  }});
  await graFolders.load();
  const draft=id=>({campos:{immediateAction:'Passagem revisada'},analise:'Analyse '+id,opcoes:['a','b','c'],compromisso:'Como melhorar?',revision:'rev'});
  window.followup.mountOccurrenceFollowup(host,{graFolders,repository:{listFollowups:async()=>({entries}),
    readOccurrenceFollowup:async({id,includeOriginal})=>({entry:{...entries.find(e=>e.id===id),description:'Descrição original '+id},
     original:includeOriginal?{description:'Descrição original '+id,anonymous:id!=='id2',authorLabel:id==='id2'?'Teste <B> & equipe':'Oculto'}:undefined})},
    groupsMarkup:()=>'<button data-occurrence-group="A">A</button>',graRequest:async(action,input)=>{
      if(action==='originalAuthors'){
       window.authorLoads=(window.authorLoads||0)+1;
       return {authors:input.ids.map(id=>({id,label:id==='id2'?'Teste <B> & equipe':'Anônimo'}))};
      }
      if(action==='draftRead')return structuredClone(saved);
      if(action==='reviewFields')return {parts:saved.parts.map(({revision})=>({revision,registro:{attendance:'ATD-456'}}))};
      if(['draftSave','publishMonth'].includes(action)&&JSON.stringify(input).includes('ATD-456'))throw Error('RAW_DATA');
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
       for(const ids of window.published)for(const id of ids)Object.assign(entries.find(e=>e.id===id),{analysisStarted:true,resultAt:0,acknowledgedAt:0,gra:{ids,id:ids[0],protocols:ids.map(k=>'GRA 00'+(Number(k.slice(2))+1))}});
       return {ok:true,count:input.parts.length};
      }
      if(action==='open')return {...draft(input.id),period:'2026-12',protocols:entries.find(e=>e.id===input.id).gra.protocols,responses:[]};
      window.comparisons=(window.comparisons||0)+1;
      return {period:'2026-12',groups:[['id0','id2'],['id4']].map(ids=>({title:'Situação',reason:'Teste',items:ids.map(id=>({id,protocol:id}))}))};
    },uid:'tester',
    isCurrent:()=>true,canInteract:()=>true,canShowHospital:()=>true,isAdministrator:()=>true})('app');
 });
 const toggle=path=>page.locator('[data-gra-switch="'+path+'"]');
 await toggle('app/A').click();
 assert.equal(await toggle('app/A').getAttribute('aria-checked'),'false');
 await toggle('app/A').click();
 await page.locator('[data-occurrence-group="A"]').click();
 assert.equal(await page.getByRole('switch').count(),7);
 assert.equal(await toggle('app/A/F03').getAttribute('aria-checked'),'true');
 await page.locator('[data-followup-form="F03"]').click();
 await page.locator('[data-gra-month="2027-01"]').waitFor();
 assert.deepEqual(await page.locator('[data-gra-month] span').evaluateAll(els=>els.map(e=>e.firstChild.textContent)),['Janeiro de 2027 · 1 registro','Dezembro de 2026 · 3 registros']);
 assert.equal(await page.locator('[data-gra-month="2027-01"]').getAttribute('data-deadline-color'),'blue');
 assert.match(await page.locator('[data-gra-month="2026-12"]').textContent(),/31\/01\/2027/);
 const month=toggle('app/A/F03/2026-12');
 assert.equal(await month.getAttribute('aria-checked'),'false');
 await month.click();
 assert.equal(await month.getAttribute('aria-checked'),'true');
 assert.equal(await toggle('app/A/F03/2027-01').getAttribute('aria-checked'),'false');
 assert.equal(await page.locator('[data-followup-entries]').count(),0);
 assert.ok(await month.evaluate(el=>{
  const a=el.getBoundingClientRect(),b=el.previousElementSibling.getBoundingClientRect();
  return a.x>b.x+b.width/2&&a.right<=b.right+1&&a.y>=b.y-1&&a.bottom<=b.bottom+1;
 }));
 await page.locator('[data-gra-month="2026-12"]').click();
 const prep=page.locator('[data-gra-prepare]');
 await prep.waitFor();
 assert.equal(await page.locator('[data-followup-record]').count(),3);
 assert.equal(await page.locator('[data-followup-record]:disabled').count(),3);
 await prep.click();
 await page.locator('.gra-prep button').filter({hasText:'GRA 003'}).click();
 await page.getByText('Descrição original id2').waitFor();
 assert.equal(await page.locator('[data-occurrence-author]').textContent(),'Autor do registro: Teste <B> & equipe');
 assert.equal(await page.locator('[data-occurrence-author] b').count(),0);
 await page.locator('[data-followup-back]').click();
 const originals=page.locator('.gra-prep button').filter({hasText:'GRA 003'});
 assert.equal(await originals.locator('[data-gra-author]').textContent(),'Autor do registro: Teste <B> & equipe');
 assert.ok(await originals.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1));
 await page.locator('.gra-prep button').filter({hasText:'GRA 001'}).click();
 assert.equal(await page.locator('[data-occurrence-author]').textContent(),'Autor do registro: Anônimo');
 assert.doesNotMatch(await page.locator('[data-followup-body]').textContent(),/Oculto/);
 await page.locator('[data-followup-back]').click();
 assert.equal(await page.evaluate(()=>window.authorLoads),1);
 for(let i=0;i<3;i++)await click('Atualizar registros');
 assert.equal(await page.getByRole('button',{name:'Identificar relatos semelhantes'}).count(),1);
 await click('Identificar relatos semelhantes');
 assert.equal(await page.locator('[data-similar]').count(),2);
 await click('Gerar Fase I de todas as ocorrências');
 await page.getByText('Revisão da Fase I',{exact:true}).waitFor();
 assert.equal(await page.locator('.gra-prep textarea').count(),12);
 assert.equal(await page.locator('[data-occurrence-author],[data-gra-author]').count(),0);
 assert.equal(await page.locator('[data-gra-field=attendance] p').first().textContent(),'ATD-456');
 assert.equal(await page.evaluate(()=>window.comparisons),1);
 assert.equal(await page.evaluate(()=>window.published),undefined);
 await page.locator('.gra-prep textarea').first().fill('Revisão salva');
 await page.locator('[data-gra-field=immediateAction] textarea').first().fill('Alerta comunicado');
 await page.getByText(/Rascunho salvo · Acesso/).waitFor();
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-followup-back]').click();
 await prep.click();
 await click('Atualizar registros');
 await page.getByText('GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS',{exact:true}).waitFor();
 await click('Retomar revisão da Fase I');
 await page.getByRole('heading',{name:'GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS',exact:true}).waitFor();
 assert.equal(await page.locator('.gra-prep textarea').first().inputValue(),'Revisão salva');
 assert.equal(await page.locator('[data-gra-field=immediateAction] textarea').first().inputValue(),'Alerta comunicado');
 assert.equal(await page.evaluate(()=>window.comparisons),1);
 await click('Liberar a Fase I do mês para a equipe');
 await page.getByText(/Não foi possível confirmar a liberação/).waitFor();
 assert.equal(await page.evaluate(()=>window.published),undefined);
 await click('Liberar a Fase I do mês para a equipe');
 await page.getByText('Fase I liberada · 2 análises publicadas.').waitFor();
 await page.locator('[data-followup-record="id0"]:enabled').waitFor();
 assert.deepEqual(await page.evaluate(()=>window.published),[['id0','id2'],['id4']]);
 assert.equal(await page.locator('[data-followup-record]:enabled').count(),2);
 const joint=page.locator('[data-followup-record="id0"]');
 assert.equal(await joint.textContent(),'GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · Fase I disponível');
 assert.equal(await joint.getAttribute('data-ane-pending'),'GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · Fase I');
 assert.equal(await page.locator('[data-followup-record="id4"]').textContent(),'GRA 005 · Fase I disponível');
 assert.ok(await joint.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1));
 for(const text of await page.locator('[data-followup-record]').allTextContents()){
  assert.doesNotMatch(text,/1969|Resultado ·|Sua ciência ·/i);
 }
 await joint.click();
 await page.getByText('GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · 12/2026',{exact:true}).waitFor();
 await page.getByText('Analyse id0').waitFor();
 assert.equal(await page.locator('[data-occurrence-author],[data-gra-author]').count(),0);
 assert.equal(await page.locator('input[type=radio]').count(),3);
 assert.ok(await page.getByRole('button',{name:'FASE II – PLANO DE AÇÃO E RESULTADOS'}).isDisabled());
 await page.locator('[data-followup-back]').click();
 await prep.click();
 await page.getByText('Ocorrências originais',{exact:true}).waitFor();
 assert.equal(await page.locator('.gra-prep button').filter({hasText:'Análise já iniciada'}).count(),3);
 await page.locator('[data-followup-back]').click();
 await joint.waitFor();
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-gra-month="2026-12"]').waitFor();
 assert.match(await page.locator('[data-gra-month="2026-12"]').textContent(),/3 registros · 2 análises/);
 await page.locator('[data-gra-month="2027-01"]').click();
 await page.locator('[data-followup-record="id1"]').waitFor();
 const finished=await page.locator('[data-followup-record="id1"]').textContent();
 assert.match(finished,/Resultado · 15\/01\/2027 às 23:05/);
 assert.match(finished,/Sua ciência · 16\/01\/2027 às 00:20/);
 assert.equal(await page.locator('[data-followup-record]').count(),1);
 await page.evaluate(async()=>{
  const host=document.querySelector('#root');
  host.replaceChildren();
  const policy={version:7,disabled:['app/A/F01','hospital'],months:['app/A/F03/2026-12']};
  const graFolders=window.followup.createGraFolderControls({admin:()=>false,current:()=>true,request:async()=>policy});
  await graFolders.load();
  const gra={id:'entry2',ids:['entry2','entry0'],protocols:['GRA 003','GRA 001'],period:'2026-12',releasedAt:1,closedAt:1};
  const rows=['2026-12','2027-01','2026-12'].map((registrationPeriod,i)=>({
   id:'entry'+i,origin:'app',formId:'F03',sequence:i+1,registrationPeriod,analysisStarted:true,
   ...(i===1?{}:{gra,analysisClosed:true})
  }));
  const launch=window.followup.mountOccurrenceFollowup(host,{graFolders,uid:'member',isCurrent:()=>true,isAdministrator:()=>false,
   canShowHospital:()=>false,canInteract:()=>true,graRequest:async(action,input)=>{
    if(action!=='open'||input.id!==gra.id)throw Error('unexpected');
    return {...gra,analise:'Análise conjunta encerrada',opcoes:['a','b','c'],compromisso:'Medidas',votes:{total:1,counts:[1,0,0],winner:0},
     deadline:'2027-04-01',result:{acao1:'Compromissos',analise:'Síntese',acao2:'Plano',esperado:'Meta',observado:'Resultado'}};
   },groupsMarkup:()=>'<button data-occurrence-group="A">A</button>',
   repository:{graAccess:async()=>false,listFollowups:async({after})=>after?{entries:rows.slice(2)}:{entries:rows.slice(0,2),next:'last'}}
  });
  window.openFromAne=()=>{
   Object.assign(gra,{releasedAt:0,closedAt:0,responded:false});
   host.querySelector('dialog').close();
   launch('app',{cycle:gra.id,phase:'I'});
  };
  launch('app');
 });
 await page.locator('[data-occurrence-group="A"]').click();
 assert.equal(await page.locator('[data-followup-form="F01"]').isVisible(),false);
 assert.equal(await page.getByRole('switch').count(),0);
 await page.locator('[data-followup-form="F03"]').click();
 await page.locator('[data-gra-month="2026-12"]').waitFor();
 assert.equal(await page.locator('[data-gra-month="2027-01"]').isVisible(),false);
 assert.equal(await page.getByRole('switch').count(),0);
 const folder=page.locator('[data-gra-month="2026-12"]');
 assert.match(await folder.textContent(),/2 registros · 1 análise/);
 await folder.click();
 const only=page.locator('[data-followup-record]');
 await only.waitFor();
 assert.equal(await only.count(),1);
 assert.equal(await prep.isVisible(),false);
 assert.equal(await only.textContent(),'GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · Fase II disponível');
 assert.equal(await only.getAttribute('data-ane-pending'),'GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · Fase II');
 await only.click();
 await page.getByText('Relato 1 · GRA 003  |  Relato 2 · GRA 001',{exact:true}).waitFor();
 await click('FASE II – PLANO DE AÇÃO E RESULTADOS');
 await page.getByText('GRA 001 / GRA 003 · OCORRÊNCIAS AGRUPADAS · 12/2026',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Estou ciente do resultado apresentado'}).count(),1);
 await page.evaluate(()=>window.openFromAne());
 await page.getByRole('button',{name:'Enviar escolha e compromisso'}).waitFor();
 assert.equal(await page.locator('input[type=radio]:checked').count(),0);
 await page.locator('[data-followup-back]').click();
 await page.locator('[data-followup-record="entry2"]').waitFor();
});
