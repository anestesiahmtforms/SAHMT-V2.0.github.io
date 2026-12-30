import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {quarterlyRequest} from '../worker-fi-control/quarterly-indicators.js';
import {fields,safetyId} from '../src/rop-safety-template.js';
const period=q=>'tri-2026-'+q+'-'+safetyId;
const data=Object.fromEntries(Object.keys(fields).map(k=>[k,'']));
test('ROPs · versões, gestor delegado e isolamento dos registros',async()=>{
 const docs=new Map();
 const fk={getMany:async keys=>keys.map(k=>docs.get(k[1])),transaction:async fn=>fn({...fk,set:(c,k,v)=>docs.set(k,v)})};
 const call=(input,admin=true,op='safety')=>quarterlyRequest({action:'satisfaction.quarter.'+op,input,admin,actor:{uid:'test'},clock:()=>10,plans:'plans',guard:{assertOpen(){}},fk,people:{list:async()=>[]}});
 const first={period:period(1),version:0,data};
 await assert.rejects(call(first,false),/FORBIDDEN/);
 await assert.rejects(call({...first,period:'tri-2026-1-conciliacao-internados'}),/FORBIDDEN/);
 await assert.rejects(call({...first,data:{}}),/INVALID/);
 for(let q=1;q<=4;q++)await call({...first,period:period(q),data:{...data,note0:String(q)}});
 await assert.rejects(call(first),/CHANGED/);
 docs.set('owner-'+period(2),{manager:{uid:'test'}});
 await call({...first,period:period(2),version:1,data:{...data,note0:'editado'}},false);
 for(let q=1;q<=4;q++){
  const {safety}=await call({period:period(q)},true,'inspect');
  assert.equal(safety.data.note0,q===2?'editado':String(q));
  assert.equal(safety.version,q===2?2:1);
 }
 assert.equal(docs.size,5);
});
for(const engine of [chromium,webkit])test('ROPs · registro trimestral '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:850}});
 page.setDefaultTimeout(4000);
 const bundle=await build({entryPoints:['src/quarterly-ui.js'],bundle:true,define:{'import.meta.env':'{}'},external:['./rop-indicator-repository.js','./strategic-indicator-repository.js','./firebase.js','./firebase-lite.js'],format:'iife',globalName:'Q',write:false,outdir:'out',logLevel:'silent'});
 await page.addStyleTag({content:readFileSync('src/styles.css','utf8')});
 for(const f of bundle.outputFiles)if(f.path.endsWith('.js'))await page.addScriptTag({content:f.text});else await page.addStyleTag({content:f.text});
 await page.evaluate(id=>{
  window.saved={};
  window.openQ=q=>Q.openQuarterly(document.body,{uid:'tester',year:2026,family:'rops',id,admin:true,quarter:q,direct:true,qualityEntry:true,managePublication:true,current:()=>true,
   request:async(action,v)=>{
    if(action.endsWith('.inspect'))return {safety:saved[v.period],assignment:{editable:true,people:[]}};
    if(!action.endsWith('.safety'))throw Error();
    return saved[v.period]={data:v.data,version:1,updatedAt:Date.now()};
   }});
 },safetyId);
 for(const q of [1,2,3,4,1]){
  await page.evaluate(q=>openQ(q),q);
  assert.equal(await page.locator('.rop-safety[open]').count(),1);
  assert.equal(await page.locator('input[type=file]').count(),0);
  assert.equal(await page.getByText(/Enviar arquivo/).count(),0);
  const a=page.locator('.rop-safety [name=a0]');
  assert.equal(await a.locator('..').textContent(),['Jan','Abr','Jul','Out'][q-1]+' 2026');
  assert.equal(await page.locator('.rop-safety [name=goal1]').inputValue(),'90%');
  if(await page.evaluate(()=>Object.keys(saved).length===4)){assert.equal(await a.inputValue(),'1');
   assert.equal(await page.getByText('Testar Fase I sem salvar ou publicar',{exact:true}).count(),1);break;}
  assert.equal(await a.inputValue(),'');
  await a.fill(String(q));
  assert.ok(await page.locator('.sat-scroll').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await page.getByText('Salvar relatório',{exact:true}).click();
  await page.getByText(/Relatório salvo/).waitFor();
  await page.locator('[data-return]').click();
 }
 }finally{await browser.close();}
});

import {safetySources} from '../worker-fi-control/rop-safety-sources.js';
test('Prazo de dezembro acompanha janeiro sem duplicar incidentes',async()=>{
 const fc={page:async()=>['2026-11-29','2026-12-10'].map(occurredOn=>({data:{origin:'app',createdAt:Date.UTC(2026,11,20),occurredOn}})),getMany:async()=>[]};
 const read=(year,q)=>safetySources({fc,fk:fc,item:{year,q},guard:{assertOpen(){}},clock:()=>Date.UTC(2027,1,5)});
 const dec=await read(2026,4),jan=await read(2027,1);
 assert.equal(dec.values.b0.value,'1');
 assert.equal(dec.values.c0.value,'1');
 assert.equal(dec.registrations.c0.value,'2');
 assert.deepEqual(jan.carry,{period:'12/2026',deadline:'31/01/2027',events:1,registrations:2});
 assert.equal(jan.values.a0,undefined);
});

import {safetyNotes} from '../worker-fi-control/rop-safety-notes.js';
test('Agrupamentos, propostas, planos e resultados não expõem os relatos',async()=>{
 const row={ids:['1','2'],formId:'F10',period:'2026-12',analise:'Comunicação sigilosa',releasedAt:0};
 const list=[row,{...row,ids:['3']}];
 const gra={page:async()=>list.map(data=>({data})),getMany:async()=>[]};
 const read=()=>safetyNotes({item:{year:2026,q:4},gra,fb:{page:async()=>[]},guard:{assertOpen(){}},admin:true,dates:[{key:'2026-12'}],attempt:async(_,job)=>job()});
 const a=await read();
 assert.match(a.note0,/3 registros em 2 análises/);
 assert.match(a.note1,/sem aprovação/);
 assert.equal(a.note2,'');
 row.result={acao2:'comunicação sigilosa',observado:'medicamentos sigilosos'};
 assert.equal((await read()).note2,'');
 row.releasedAt=123;
 const b=await read();
 assert.match(b.note2,/medicamentos/);
 assert.doesNotMatch(JSON.stringify(b),/sigilos|sem aprovação/);
});

import {safetyEvidence} from '../worker-fi-control/safety-evidence.js';
test('Gráficos de menções não somam rascunhos nem preenchem meses vazios',()=>{
 const data=Object.fromEntries(Object.keys(fields).map(k=>[k,'']));
 Object.assign(data,{name0:'Incidentes',b0:'4',c0:'5',note0:'Incidentes assistenciais · 9 registros em 9 análises por mês de registro. Temas mencionados nas análises: comunicação entre equipes (7), equipamentos e monitorização (4).\nNão conformidades · 5 registros em 3 análises por mês de registro. Temas mencionados nas análises: tempo de atendimento (2).\nNão conformidades · 2026-12 · 7 rascunhos para revisar (9 registros).'});
 const measured=()=>safetyEvidence({q:4,year:2026},data).blocks.filter(b=>b.rows).map(b=>b.rows.map(r=>r.value));
 assert.deepEqual(measured(),[[4,5],[7,4],[2]]);
 data.a0='0';
 assert.deepEqual(measured()[0],[0,4,5]);
 data.b0='-1';
 assert.throws(measured,/SURVEY_DOCUMENT_INVALID/);
});
