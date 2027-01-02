import test from 'node:test';
import assert from 'node:assert/strict';
import {monthSummary,previousMonth} from '../src/operational-month.js';
import {chart} from '../src/operational-month-ui.js';
import {operationalReport,closeOperationalMonth} from '../worker-fi-control/operational-month.js';
import {reviewSubscriptions} from '../src/ane-management-reviews.js';
import {chromium} from 'playwright';
import {build} from 'esbuild';
const ids=['AA','BB','CC','DD','EE'];
const date='2026-12-01',month='2026-12';
const data={contacts:ids.map(sigla=>({sigla,active:true,email:sigla+'@example.org'})),
 categories:ids.map((uid,i)=>({uid,email:uid+'@example.org',schemaVersion:1,identityStatus:'LINKED',memberCategories:[['EFETIVO','EFETIVO','EFETIVO','RESIDENTE_2','SUBSTITUTO'][i]]})),
 schedules:[{date,positions:['AA','BB','DD','EE','AA'].map(sigla=>({sigla}))}],
 events:ids.flatMap(memberSigla=>['ATRASO','ATRASO','Férias'].map(eventType=>({date,active:true,memberSigla,status:'OPEN',eventType,substitute:'confidencial'}))),
 vacations:[{active:true,start:date,end:date,siglas:ids}]};
const report=monthSummary(month,data);
test('deduplica pessoas-dia, exclui residentes, substitutos e não escalados da taxa de atraso',()=>{
 assert.equal(previousMonth(Date.parse('2027-01-01T03:17Z')),month);
 assert.equal(previousMonth(Date.parse('2027-01-01T02:59Z')),'2026-11');
 assert.deepEqual(report.days[0],{day:1,team:3,scheduled:2,late:2,covered:2,away:3});
 assert.equal(report.days[1].late,null);assert.equal(report.days[1].away,0);
 assert.doesNotMatch(JSON.stringify(report),/example|confidencial|AA/);
 assert.match(chart(report),/Atrasos · 100%/);
 assert.throws(()=>monthSummary(month,{...data,schedules:[]}));
});
test('sem autorização de FB não consulta o agregado e fora do dia 1 não lê fontes',async()=>{
 let calls=0;
 const res=await operationalReport(new Request('https://example.org/?month='+month,{headers:{Authorization:'Bearer test'}}),{FI_CONTROL_ENABLED:'true'},async()=>{calls++;return new Response(null,{status:403});});
 assert.equal(res.status,403);assert.equal(calls,1);
 for(const date of ['02T03:17','01T04:17','01T03:16','01T03:18','01T02:17'])
  await closeOperationalMonth({scheduledTime:Date.parse('2027-01-'+date+'Z')},{},()=>calls++);
 const {scheduledReminderMonth}=await import('../src/ane-management-reviews.js');
 assert.equal(scheduledReminderMonth(new Date('2027-01-01T03:16Z')),'');
 assert.equal(scheduledReminderMonth(new Date('2027-01-01T03:17Z')),month);
 assert.equal(calls,1);
});
test('ANE avisa o gestor operacional pelo calendário sem consultar o relatório',async()=>{
 let cb,notice;
 const stop=reviewSubscriptions({uid:'manager',year:'2027',allowed:()=>true,current:()=>true,
  roster:fn=>{cb=fn;return ()=>{};},annual:()=>()=>{},reportMonth:month,notify:d=>notice=d});
 cb([{id:'area-gestao-operacional',active:true,managerUids:['manager']}]);
 for(let i=0;i<100&&!notice;i++)await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(notice.operational,'12/2026');stop();
});
test('gráfico e prévia do print no celular e computador com gravação simulada',async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const bundle=await build({entryPoints:['src/operational-month-ui.js'],bundle:true,write:false,format:'iife',globalName:'Monthly',external:['./firebase-auth.js']});
  for(const width of [390,1100]){
   const page=await browser.newPage({viewport:{width,height:800}});page.setDefaultTimeout(5000);
   await page.clock.setFixedTime(new Date('2027-01-02T12:00:00Z'));
   await page.setContent('<main class="mp-month"></main>');await page.addStyleTag({path:'src/management-cards.css'});
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(async report=>{
    const store={refresh(){},read:async()=>({}),save:async(path,old,d)=>{window.saved=[path,d.image.slice(0,4)];return d;}};
    Monthly.mountOperationalMonth(document.querySelector('main'),{read:async()=>report,store,current:()=>true,signal:new AbortController().signal});
    const canvas=document.createElement('canvas');const data=new DataTransfer();
    data.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'print.png',{type:'image/png'}));
    document.querySelector('[data-paste]').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true}));
   },report);
   await page.locator('img').waitFor();await page.click('[data-save]');
   assert.deepEqual(await page.evaluate(()=>window.saved),['managementAreas/area-gestao-operacional/operationalMonths/2026-12','/9j/']);
   assert.equal(await page.locator('.op-bars').count(),3);
   await page.close();
  }
 }finally{await browser.close();}
});
