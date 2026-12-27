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
  if(!['gra-cycle-ui.js','date-format.js','schedule-date.js','styles.css'].includes(name))return r.abort();
  return r.fulfill({contentType:name.endsWith('css')?'text/css':'application/javascript',body:readFileSync('src/'+name)});
 });
 await page.goto('http://localhost/mock.html');
 await page.evaluate(async()=>{
  const {openGra}=await import('/src/gra-cycle-ui.js');
  document.querySelector('#root').innerHTML='<dialog class="occurrence-dialog occurrence-followup"><div class="occurrence-dialog__form"><header class="occurrence-dialog__header"><h3></h3></header><div class="occurrence-dialog__body"></div><footer class="occurrence-dialog__footer"><button>Voltar</button></footer></div></dialog>';
  const dialog=document.querySelector('dialog'),body=dialog.querySelector('.occurrence-dialog__body');
  dialog.showModal();
  const item={id:'a',protocol:'GRA 001',data:{tema:'Processo',relato:'Comunicação incompleta',dados:[]}};
  const c={period:'2026-12',analise:'Relatos de comunicação incompleta',opcoes:['Revisar','Conferir','Comunicar'],compromisso:'Como vai conferir?',protocols:[item.protocol],responses:[]};
  openGra({entry:{id:'a',title:'Processo'},body,back(){},changed(){},canInteract:()=>true,
   render(title,html,back){dialog.querySelector('h3').textContent=title;body.innerHTML=html;dialog.querySelector('footer button').onclick=back;return ()=>true;},
   request:async(action,input)=>{
    if(action==='prepare')return {period:c.period,groups:[{title:'Comunicação',reason:'Problema de processo',items:[item]}]};
    if(action==='vote'){window.vote=input;c.responded=true;}
    return c;
   }});
 });
 const click=s=>page.getByRole('button',{name:s,exact:true}).click();
 for(const label of ['Preparar ocorrência','GRA 001 · Registro aberto','Gerar análise da Fase I','Publicar Fase I','FASE I – CIÊNCIA E INTERAÇÃO'])await click(label);
 assert.equal(await page.locator('input[type=radio]').count(),3);
 assert.ok(await page.locator('.gra-cycle').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.locator('input[type=radio]').nth(1).check();
 await page.locator('textarea').fill('Vou conferir antes da troca de turno.');
 await click('Enviar escolha e compromisso');
 assert.equal(await page.evaluate(()=>window.vote.choice),1);
 assert.equal(await page.getByRole('button',{name:'FASE I – CIÊNCIA E INTERAÇÃO'}).getAttribute('data-progress-color'),'green');
});
