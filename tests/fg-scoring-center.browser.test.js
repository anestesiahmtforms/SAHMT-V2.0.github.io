import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('Checklist editor simulates a draft, saves a revision and displays confirmed future publication',async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.route('https://fixture.test/**',async route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if(!name)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><section></section>'});
      if(!['fg-scoring-center.js','fg-scoring-incident.js','checklist-calendar.js','schedule-date.js','communication-notice-text.js'].includes(name))return route.abort();
      await route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/'+name,import.meta.url),'utf8')});
    });
    await page.goto('https://fixture.test/');
    await page.evaluate(async()=>{
      const {mountChecklistRules}=await import('/fg-scoring-center.js');
      const data={day:'2026-12-09',versions:[],draft:null,revision:3};
      window.calls=[];
      await mountChecklistRules(document.querySelector('section'),'operator',new Map(),()=>true,async(uid,action,config)=>{
        window.calls.push({uid,action,config});
        if(action==='rules-preview')return {data:{examples:[{label:'<b>Substituição</b>',points:7}]}};
        if(action==='rules-draft'){data.revision++;data.draft={...config,revision:data.revision};}
        if(action==='rules-publish'){
          data.versions=[{...config,version:3,publishedBy:'operador',publishedAt:'2026-12-09'}];
          data.draft=null;data.nextBefore=config.effectiveDay;data.revision++;
        }
        if(action==='rules-read'&&config.before){
          const first=config.before==='2026-12-10';
          const effectiveDay=first?'2026-12-08':'2026-12-01';
          return {data:{...data,nextBefore:first?effectiveDay:null,versions:[{...data.versions[0],version:first?2:1,effectiveDay}]}};
        }
        return {data};
      });
    });
    await page.getByLabel('Data do Checklist').fill('2026-12-08');
    await page.getByRole('button',{name:'Registrar ausência ou atraso'}).click();
    assert.deepEqual(await page.evaluate(()=>window.calls.at(-1)),{uid:'operator',action:'incident-read',config:{day:'2026-12-08'}});
    await page.getByLabel('Crédito do substituto efetivo').fill('7');
    await page.getByRole('button',{name:'Simular regras'}).click();
    assert.match(await page.locator('[data-examples]').innerText(),/<b>Substituição<\/b> · 7/);
    await page.getByLabel('Início da vigência em São Paulo').fill('2026-12-10');
    await page.getByLabel('Justificativa').fill('Nova vigência');
    await page.getByRole('button',{name:'Salvar rascunho'}).click();
    await page.getByRole('heading',{name:'Editar rascunho salvo'}).waitFor();
    await page.getByRole('button',{name:'Publicar versão'}).click();
    await page.getByText('Publicação confirmada pelo serviço de Checklist.').waitFor();
    await page.locator('summary').click();
    assert.match(await page.locator('details').innerText(),/Versão 3 · 10\/12\/2026 · Agendada/);
    assert.match(await page.locator('details').innerText(),/Versão 2 · 08\/12\/2026 · Vigente/);
    await page.getByLabel('Justificativa').fill('Edição em curso');
    await page.getByRole('button',{name:'Carregar versões anteriores'}).click();
    await page.getByRole('heading',{name:'Versão 1 · 01/12/2026 · Encerrada'}).waitFor();
    assert.equal(await page.getByLabel('Justificativa').inputValue(),'Edição em curso');
    const calls=await page.evaluate(()=>window.calls);
    assert.equal(calls.find(c=>c.action==='rules-draft').config.revision,3);
    const publish=calls.find(c=>c.action==='rules-publish');
    assert.equal(publish.config.revision,4);
    assert.equal(publish.config.ownCutoff,'11:00:00');
  }finally{await browser.close();}
});

test('FG performance loads only the current person until the directory is explicitly requested',async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:740}});
  await page.route('https://fixture.test/**',async route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   if(!name)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><section></section>'});
   if(!['fg-performance-ui.js','date-format.js','schedule-date.js'].includes(name))return route.abort();
   return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/'+name,import.meta.url),'utf8')});
  });
  await page.goto('https://fixture.test/');
  await page.evaluate(async()=>{
   const {mountFgPerformanceModule}=await import('/fg-performance-ui.js');
   const team=[{uid:'a',displayName:'Pessoa A'},{uid:'b',displayName:'Pessoa B'}];
   window.calls=[];
   window.stopPerformance=mountFgPerformanceModule(document.querySelector('section'),{uid:'a',load:async(uid,options)=>{
    window.calls.push([uid,options.personalOnly,options.recover,Boolean(options.directory)]);
    return {summary:{...team.find(p=>p.uid===uid),total:3},personalOnly:options.personalOnly,
     team:options.personalOnly?team.slice(0,1):team,ledger:[],recoveryPending:window.calls.length===1,effectiveFrom:'2026-11-11T10:00:00Z'};
   }});
  });
  await page.getByText(/Exibindo o saldo confirmado/).waitFor();
  assert.equal(await page.locator('[data-fg-subject]').count(),0);
  await page.getByRole('button',{name:'Consultar outro profissional'}).click();
  await page.locator('[data-fg-subject]').selectOption('b');
  await page.getByRole('button',{name:'Atualizar'}).click();
  assert.deepEqual(await page.evaluate(()=>window.calls),[
   ['a',true,true,false],['a',false,false,false],['b',false,false,true],['b',false,true,false]
  ]);
  await page.evaluate(()=>window.stopPerformance());
  assert.equal(await page.locator('section').innerText(),'');
 }finally{await browser.close();}
});
