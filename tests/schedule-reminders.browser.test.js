import {build} from 'esbuild';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const code=readFileSync('src/schedule-reminders.js','utf8').replaceAll('export ','');
test('escala diária: cartão, públicos e troca de data',async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
 const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
 for(const width of [360,1280]){
  const p=await browser.newPage({viewport:{width,height:740}});
  p.setDefaultTimeout(4500);
  await p.route('https://test.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><main class="app-shell app-shell--schedule"><div id="schedule-content"><div class="schedule-siglas-grid"><div class="sigla-item"><button class="sigla-token sigla-button sigla-token--event" style="background:#ffdf80!important" data-schedule-position-index="0">AB/CD</button></div></div></div><dialog id="schedule-contact-dialog" class="schedule-contact-dialog"><div id="schedule-contact-details"><div class="schedule-event-actions"><button>Relatório mensal</button></div></div></dialog></main>'}));
  await p.goto('https://test.invalid/');
  for(const file of ['styles','operations-theme','schedule-reminders'])await p.addStyleTag({path:'src/'+file+'.css'});
  await p.addScriptTag({content:code});
  await p.evaluate(()=>{
   const date='2027-01-01',actions=document.querySelector('.schedule-event-actions');
   window.calls=[];
   const ctrl=reminderController({uid:'u',email:'u@example.test',current:()=>true,request:async(_,r)=>{
    calls.push(r.action);
    return {own:'AB',date:r.date,notes:r.action==='save'&&r.scope!=='management'?[{...r,sigla:'AB'}]:[]};
   }});
   window.draw=d=>ctrl.update(document.querySelector('#schedule-content'),d,[{siglas:['AB','CD']}],[{email:'u@example.test',sigla:'AB'}]);
   draw(date);draw(date);
   ctrl.attach(actions,{date,groupSiglas:['AB','CD']});
   document.querySelector('dialog').showModal();
  });
  await p.getByText('Lembretes',{exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>calls),['read']);
  assert.equal(await p.locator('input[name=schedule-reminder-audience]:checked').inputValue(),'personal');
  const eventStyle=()=>p.locator('.sigla-token').evaluate(e=>{
   const s=getComputedStyle(e);
   return [s.background,s.color,s.border,s.boxShadow,e.offsetWidth,e.offsetHeight];
  });
  const before=await eventStyle();
  assert.match(before[0],/255, 223, 128/);
  await p.getByLabel('Com pendências',{exact:true}).check();
  await p.locator('textarea').fill('Meu lembrete');
  await p.getByText('Salvar lembrete').click();
  await p.locator('.has-reminder').waitFor();
  assert.equal(await p.locator('article[data-pending=true]').count(),1);
  assert.deepEqual(await eventStyle(),before);
  const halo=()=>p.locator('.sigla-token').evaluate(e=>getComputedStyle(e,'::after').boxShadow);
  assert.match(await halo(),/20, 116, 206/);
  assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await p.getByText('Remover',{exact:true}).evaluate(b=>{window.confirm=()=>true;b.click()});
  await p.locator('.has-reminder').waitFor({state:'detached'});
  assert.equal(await halo(),'none');
  await p.getByLabel('Gestão',{exact:true}).check();
  await p.locator('textarea').fill('Só gestão');
  await p.getByText('Salvar lembrete').click();
  assert.equal(await p.locator('.has-reminder').count(),0);
  await p.getByLabel('Público',{exact:true}).check();
  await p.locator('textarea').fill('Mensagem');
  await p.getByText('Salvar lembrete').click();
  await p.locator('.has-reminder').waitFor();
  await p.evaluate(()=>draw('2027-01-02'));
  assert.equal(await p.locator('.has-reminder').count(),0);
  await p.addScriptTag({content:bundle.outputFiles[0].text});
  await p.evaluate(()=>{
   document.querySelector('dialog').close();
   window.today='2027-01-01';window.alertReads=[];
   window.stopList=Luna.mountLuna({uid:'u',mode:'team',route:'home',active:()=>true,available:()=>true,
    personal:()=>({items:[]}),openInbox:()=>{},reminderDate:()=>window.today,
    readReminders:async date=>{window.alertReads.push(date);return {date,notes:date!=='2027-01-01'?[{date,pending:false,scope:'public',sigla:'AB',text:'Hoje'}]:[
     {date:'2026-05-01',pending:true,id:'test',sigla:'AB',scope:'personal',text:'Tarefa'},
     {date:'2027-01-04',pending:false,sigla:'CD',scope:'public',text:'Em três dias'},
     {date,pending:false,sigla:'AB',scope:'personal',text:'Hoje'}
    ]};},
    openReminders:(signal,alerts)=>showRecentReminders({uid:'u',date:'2027-01-01',alerts,signal,request:async(_,r)=>alerts?
     {date:r.date,notes:[{id:'test',sigla:'AB',scope:'personal',text:'Tarefa',pending:r.action!=='status'}]}:({
    from:'2026-10-01',to:r.includeFuture?'2028-01-01':r.date,next:r.cursor?null:'2028-01-01',
    notes:(r.cursor?['Janeiro de 2028']:['Primeiro','Segundo','Dezembro']).map((text,at)=>({date:r.cursor||(at===2?'2026-12-31':r.date),scope:'personal',sigla:'AB',text,at}))
   })})});
  });
  const alert=p.locator('[data-luna] #reminder-alert');
  await alert.waitFor();
  assert.match(await alert.textContent(),/04.01.2027/);
  assert.equal(await alert.locator('span').count(),3);
  assert.match(await alert.textContent(),/Vencidos.*Hoje/);
  await alert.click();
  await p.locator('#ane-reminders article[data-pending=true] button').click();
  await p.locator('#ane-reminders article[data-pending=false] button').waitFor();
  await p.locator('#ane-reminders > button:visible').click();
  await p.locator('#ane-reminders').waitFor({state:'detached'});
  await p.locator('[data-luna] #mascot').click();
  assert.equal(await p.locator('#communications + #my-reminders').count(),1);
  await p.getByRole('button',{name:'Meus Lembretes'}).click();
  await p.locator('#ane-reminders article').first().waitFor();
  assert.deepEqual(await p.locator('#ane-reminders article span').allTextContents(),['Janeiro de 2028','Segundo','Primeiro','Dezembro']);
  assert.deepEqual(await p.locator('#ane-reminders h3').allTextContents(),['01/01/2028','01/01/2027','31/12/2026']);
  assert.match(await p.locator('#ane-reminders > p[role=status]').textContent(),/01.10.2026 a 01.01.2028/);
  await p.locator('#ane-reminders > button:visible').click();
  await p.locator('#ane-reminders').waitFor({state:'detached'});
  await p.waitForSelector('body > [data-luna]');
  assert.deepEqual(await p.evaluate(()=>window.alertReads),['2027-01-01']);
  await p.evaluate(()=>{window.today='2027-01-02';document.dispatchEvent(new Event('visibilitychange'));});
  await alert.waitFor();
  assert.deepEqual(await p.evaluate(()=>window.alertReads),['2027-01-01','2027-01-02']);
  assert.doesNotMatch(await alert.textContent(),/Vencidos/);
  await p.evaluate(()=>stopList());
  assert.equal(await p.locator('#ane-reminders').count(),0);
  await p.close();
 }
 }finally{await browser.close();}
});
