import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

for(const mobile of [false,true])test('Preparo de não conformidade '+(mobile?'celular':'computador'),async t=>{
 const browser=await chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{channel:'msedge'});
 t.after(()=>browser.close());
 const page=await browser.newPage({hasTouch:mobile,isMobile:mobile,viewport:mobile?{width:375,height:680}:{width:1200,height:820}});
 page.setDefaultTimeout(5000);
 await page.route('**/mock.html',r=>r.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><div class="app-shell"><div id="root"></div></div>'}));
 await page.route('**/src/**',r=>{
  const name=new URL(r.request().url()).pathname.split('/').pop();
  if(!['gra-cycle-ui.js','gra-event-ui.js','gra-event-layout.js','occurrence-schema.js','date-format.js','schedule-date.js','styles.css'].includes(name))return r.abort();
  return r.fulfill({contentType:name.endsWith('css')?'text/css':'application/javascript',body:readFileSync('src/'+name)});
 });
 await page.goto('http://localhost/mock.html');
 const {build}=await import('esbuild');
 await page.addStyleTag({content:readFileSync('src/folder-switches.css','utf8')});
 const bundle=await build({stdin:{contents:"export * from './src/occurrence-followup-ui.js';export * from './src/gra-folder-controls.js';",resolveDir:process.cwd()},write:false,bundle:true,format:'esm',plugins:[{name:'local',setup(b){b.onResolve({filter:/.*/},a=>a.kind==='dynamic-import'?{external:true}:undefined);}}],logLevel:'error'});
 await page.route('**/followup.js',r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
 await page.evaluate(async()=>{
  window.followup=await import('/followup.js');
  const host=document.querySelector('#root');
  const entries=['2026-11','2027-01','2026-11','2026-11','2026-11'].map((registrationPeriod,i)=>({
    registrationPeriod,analysisClosed:i===1,id:'id'+i,formId:i===3?'F08':'F10',origin:'app',sequence:i+1
  }));
  const graFolders=window.followup.createGraFolderControls({admin:()=>true,current:()=>true,
    request:async()=>({version:0,disabled:[],months:[]})});
  await graFolders.load();
  const open=graFolders.open;
  graFolders.open=path=>{
    if(window.failFolder){window.failFolder=false;throw Error('test');}
    return open(path);
  };
  window.followup.mountOccurrenceFollowup(host,{graFolders,repository:{listFollowups:async()=>({entries})},
    groupsMarkup:()=>'<button data-occurrence-group="D">D</button>',graRequest:async action=>{
      if(action!=='draftRead')throw Error(action);
      return {parts:[],version:0};
    },uid:'tester',
    isCurrent:()=>true,canInteract:()=>!window.blocked,canShowHospital:()=>true,isAdministrator:()=>true})('app');
 });
 const toggle=path=>page.locator('[data-gra-switch="'+path+'"]');
 await page.locator('[data-occurrence-group="D"]').click();
 await page.locator('[data-gra-month="2027-01"]').waitFor();
 assert.deepEqual(await page.locator('[data-gra-month] span').evaluateAll(els=>els.map(e=>e.firstChild.textContent)),['Janeiro de 2027 · 1 registro','Novembro de 2026 · 3 registros']);
 assert.equal(await page.locator('[data-gra-month="2027-01"]').getAttribute('data-deadline-color'),'blue');
 assert.match(await page.locator('[data-gra-month="2026-11"]').textContent(),/31\/12\/2026/);
 assert.equal(await toggle('app/D/2026-11').getAttribute('aria-checked'),'false');
 await page.locator('[data-gra-month="2026-11"]').click();
 const prep=page.locator('[data-gra-prepare]');
 await prep.waitFor();
 assert.equal(await page.locator('[data-followup-record]').count(),3);
 assert.equal(await page.locator('[data-followup-record]:disabled').count(),3);
 const press=()=>mobile?prep.tap():prep.click();
 await page.evaluate(()=>window.failFolder=true);
 await press();
 await page.getByText('Não foi possível verificar a pasta do mês.').waitFor();
 await page.getByRole('button',{name:'Tentar novamente'}).click();
 await page.locator('.gra-prep h4').first().waitFor();
 const back=()=>page.locator('[data-followup-back]').click();
 await back();
 await back();
 await page.locator('[data-gra-month="2027-01"]').click();
 await press();
 await page.getByText('Todas as ocorrências já têm análise iniciada.').waitFor();
 await back();
 await back();
 await page.locator('[data-gra-month="2026-11"]').click();
 await press();
 await page.locator('.gra-prep h4').filter({hasText:/Não Conformidade de Processo · Novembro de 2026/i}).waitFor();
 await page.locator('[data-followup-back]').click();
 await prep.waitFor();
 await page.evaluate(()=>window.blocked=true);
 await press();
 await page.getByText(/Preparo indisponível/).waitFor();
});
