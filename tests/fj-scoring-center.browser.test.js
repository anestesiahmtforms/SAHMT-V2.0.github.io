import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('schedule editor preserves migrated values and simulates both sides of a publication',async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.route('https://fixture.test/**',async route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if(!name)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><section><button>Revisar ausências da Escala</button></section>'});
      if(!['fj-scoring-center.js','communication-notice-text.js','schedule-date.js','date-format.js','fj-scoring-policy.js'].includes(name))return route.abort();
      await route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/'+name,import.meta.url),'utf8')});
    });
    await page.goto('https://fixture.test/');
    await page.evaluate(async()=>{
      const {mountScheduleRules}=await import('/fj-scoring-center.js');
      const data={day:'2026-12-09',revision:0,draft:null,versions:[]};
      window.events=[];
      await mountScheduleRules(document.querySelector('section'),'uid',new Map([['delay-debit',{points:3}]]),()=>true,async()=>data,
        async(uid,action,revision,config)=>{
          window.events.push({action,revision,config});
          data.revision++;
          if(action==='draft')data.draft=config;
          else{data.draft=null;data.versions=[{...config,version:1,publishedAt:'2026-12-09',publishedBy:'Operador'}];}
          return data;
        });
    });
    const amount=page.getByLabel('Valor do débito por múltiplo de atraso');
    assert.equal(await amount.inputValue(),'3');
    await amount.fill('2');
    await page.getByRole('button',{name:'Salvar rascunho'}).click();
    await page.getByRole('heading',{name:'Editar rascunho salvo'}).waitFor();
    await page.getByLabel('Início da vigência em São Paulo').fill('2026-12-10');
    await page.getByLabel('Justificativa').fill('Justificativa <b>publicada</b>');
    await page.getByLabel('Múltiplo de atraso',{exact:true}).fill('3');
    await page.getByRole('button',{name:'Simular pontuação'}).click();
    assert.match(await page.locator('output').innerText(),/atraso: -9/);
    await page.getByLabel('Data da ocorrência').fill('2026-12-10');
    await page.getByRole('button',{name:'Simular pontuação'}).click();
    assert.match(await page.locator('output').innerText(),/Rascunho · atraso: -6/);
    await page.getByRole('button',{name:'Publicar versão'}).click();
    await page.getByText('Publicação confirmada pela Escala.').waitFor();
    await page.locator('summary').click();
    assert.match(await page.locator('details').innerText(),/Agendada/);
    assert.match(await page.locator('details').innerText(),/<b>publicada<\/b>/);
    assert.equal(await page.getByRole('button',{name:'Revisar ausências da Escala'}).count(),1);
    const events=await page.evaluate(()=>window.events);
    assert.equal(events.at(-1).revision,1);
  }finally{await browser.close();}
});
