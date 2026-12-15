import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';

const fixture=process.env.SAHMT_SAT_REPORT;
const report=fixture?JSON.parse(readFileSync(fixture,'utf8')):{period:'2026-1',revision:'a',body:JSON.stringify([
  {type:'title',text:'Pesquisa de satisfação'},{type:'h2',text:'Resultado global'},{type:'p',text:'Exemplo de análise.'}])};
const css=readFileSync('src/satisfaction.css','utf8');
const {period}=report;
for(const [engine,width,height] of [[chromium,1280,800],[webkit,375,667],[chromium,320,565]]){
 test('Resultado, interação e liberação por gestor em '+engine.name()+' '+width,async t=>{
  const browser=await engine.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height}});
  page.setDefaultTimeout(18000);
  const profile=uid=>({uid,active:true,access:true,displayName:uid==='admin'?'Gestor teste':'Participante teste',permissions:{admin:uid==='admin'}});
  const data=new Map([
   ['functionalSatisfaction/'+period,{period,enabled:true,version:1,revision:report.revision,actions:[],comments:[]}],
   ['functionalSatisfactionReports/'+period,report],['functionalPerformanceRuntime/current',{centralScoringFrom:5}],
   ...['satisfaction-result-ack','satisfaction-actions-ack','fi-action-minimum','satisfaction-interaction-minimum'].map(id=>['functionalScoringRules/'+id,
    {updatedAt:2,points:id==='fi-action-minimum'?2:id.endsWith('minimum')?0:1,version:1,revisions:[],module:'Indicadores – SAHMT'}])
  ]);
  const store={get:async(c,k)=>structuredClone(data.get(c+'/'+k)),getMany:keys=>Promise.all(keys.map(k=>store.get(...k))),
   transaction:fn=>fn(store),set:(c,k,v)=>data.set(c+'/'+k,structuredClone(v)),create:(c,k,v)=>store.set(c,k,v)};
  const service=createSatisfaction({fk:store,guard:{assertOpen:()=>true},people:{get:(_,id)=>profile(id),list:()=>[{...profile('team'),id:'team'}]}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  let actor='team',calls=0;
  await page.exposeFunction('localRequest',async(action,input)=>{
    calls++;
    try{return await service({profile:profile(actor),uid:actor},action,input);}
    catch(e){return {error:e.code};}
  });
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+readFileSync('src/styles.css','utf8')+'\n'+css+'</style><div id="panel"></div><script type="module">import {mount} from "/index.js";mount(document.getElementById("panel"),{signal:new AbortController().signal,isCurrent:()=>true,request:async(a,i)=>{const r=await localRequest(a,i);if(r.error)throw Object.assign(Error(),{code:r.error});return r;}})</script></html>'});
   if(['/index.js','/report.js'].includes(path))return route.fulfill({contentType:'text/javascript',body:readFileSync('src/modules/satisfacao-cliente'+path)});
   return route.abort();
  });
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click();
  const visible=selector=>page.locator(selector).first().waitFor();
  const open=async()=>{
   await page.goto('https://local.test/');
   await visible('.sat-pick');
   await page.getByLabel('Ano',{exact:true}).fill('2026');
   await page.getByLabel('Semestre',{exact:true}).selectOption('1');
   await visible('.sat-paper');
  };
  await page.goto('https://local.test/');
  await visible('.sat-pick');
  assert.equal(calls,0);
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-select.png'});
  await page.getByLabel('Ano',{exact:true}).fill('2026');
  await page.getByLabel('Semestre',{exact:true}).selectOption('2');
  await page.getByText(/Não há resultado publicado/).waitFor();
  await page.getByLabel('Semestre',{exact:true}).selectOption('1');
  await visible('.sat-paper');
  assert.equal(calls,2);
  assert.equal(await page.getByRole('button',{name:'Ações de melhoria',exact:true}).isDisabled(),true);
  if(fixture){
    assert.equal(await page.locator('.sat-paper table').count(),5);
    assert.equal(await page.locator('.sat-paper section').count(),7);
    assert.equal(await page.locator('.sat-paper img').count(),4);
    await page.locator('.sat-paper img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
    assert.ok(await page.locator('.sat-paper').getByText(/01\/06\/2026 a 31\/07\/2026/).count());
    assert.ok(await page.locator('.sat-paper').getByText('561',{exact:true}).count());
    await page.screenshot({path:'.local-preview/sat-'+width+'-report.png'});
    if(width===1280){
      const html=await page.locator('.sat-paper').evaluate(el=>el.outerHTML);
      writeFileSync('.local-preview/sat-2026-1.html','<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SAHMT · Pesquisa de satisfação · 1º semestre de 2026</title><style>'+css+'</style></head><body class="sat-standalone">'+html+'<footer class="sat-box"><h3>Participação da equipe</h3><p>Abra o SAHMT e selecione o primeiro semestre de 2026 para registrar ciência, participar da discussão e consultar as ações liberadas.</p><a href="https://anestesiahmtforms.github.io/SAHMT-V2.0.github.io/#/modulo/satisfacao-cliente">Abrir indicador no SAHMT</a></footer></body></html>');
    }
  }
  assert.ok(await page.locator('.sat-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await click(/Registrar ciência do resultado/);
  await visible('.sat-confirm');
  await page.locator('textarea').fill('Sugestão de teste <b>sem marcação</b>');
  await click('Enviar interação');
  await visible('.sat-row');
  assert.equal(await page.locator('.sat-row b').count(),0);
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-end.png'});
  actor='admin';
  await open();
  await click('Pontuar Participante teste');
  if(fixture)await page.screenshot({path:'.local-preview/sat-'+width+'-score.png'});
  await page.locator('.sat-score input').fill('0.75');
  await click('Confirmar pontuação');
  await visible('.sat-badge');
  await click('Gerenciar ações e responsáveis');
  await click('Indicar gestor ou incluir ação');
  await page.getByLabel('Responsável',{exact:true}).selectOption('team');
  await page.locator('textarea').fill('Incluir orientação');
  await click('Incluir ação');
  await visible('.sat-row textarea');
  const release=page.getByRole('button',{name:/Liberar ações/});
  assert.ok(await release.isDisabled());
  await page.locator('.sat-row textarea').fill('Concluída com a equipe');
  await click('Finalizar ação');
  await click('Pontuar Participante teste');
  await page.locator('.sat-score input').fill('2');
  await click('Confirmar pontuação');
  await visible('.sat-badge');
  await release.click();
  await visible('.sat-dialog[data-view=actions]');
  actor='team';
  await open();
  assert.ok(await page.getByRole('button',{name:'Ações de melhoria',exact:true}).isEnabled());
  await click('Ações de melhoria');
  await click(/Registrar ciência das ações/);
  await visible('.sat-confirm');
  assert.equal(data.get('functionalContributionTotals/team').cents,475);
  await click('Voltar ao resultado');
  await click('Mudar período');
  await visible('.sat-pick');
  assert.equal(await page.locator('.sat-footer button').count(),1);
  assert.deepEqual(errors,[]);
 });
}
