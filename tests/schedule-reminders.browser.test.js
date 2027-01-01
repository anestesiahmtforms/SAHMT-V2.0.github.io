import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const code=readFileSync('src/schedule-reminders.js','utf8').replace('export function reminderController','function reminderController');
test('escala diária: cartão, públicos e troca de data',async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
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
  assert.equal(await p.locator('input:checked').inputValue(),'personal');
  const eventStyle=()=>p.locator('.sigla-token').evaluate(e=>{
   const s=getComputedStyle(e);
   return [s.background,s.color,s.border,s.boxShadow,e.offsetWidth,e.offsetHeight];
  });
  const before=await eventStyle();
  assert.match(before[0],/255, 223, 128/);
  await p.locator('textarea').fill('Meu lembrete');
  await p.getByText('Salvar lembrete').click();
  await p.locator('.has-reminder').waitFor();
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
  await p.close();
 }
 }finally{await browser.close();}
});
