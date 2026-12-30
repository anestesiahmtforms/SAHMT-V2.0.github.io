import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {riskReview,checkMap,riskCsv,overview,initial,residual,planDraft} from '../src/risk-map.js';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';
import {assessmentFor} from '../worker-fi-control/indicator-question.js';
import {plans} from '../worker-fi-control/indicator-planning.js';

const period='ano-2026-mapa-de-risco',example={schema:1,year:2026,rows:[
 {sector:0,n:1,risk:'Registro de teste',task:'Etapa',p:2,i:5,total:9,rp:1,ri:3,rtotal:3,implemented:'Sim',effective:'Sim',ref:[2,5,9,'Sim','Sim',1,3,3]},
 {sector:4,n:1,risk:'Outro registro',p:5,i:5,rp:5,ri:5,implemented:'Sim',effective:'Não',action:'Rever o controle',expected:'Verificação registrada',owner:'Função interna',evidence:'Evidência interna',stage:'Proposta'}
]};
test('Mapa anual · totais informados, lacunas, data e campos protegidos',()=>{
 assert.equal(checkMap(example,2026),'');
 assert.ok(checkMap(example,2027));
 assert.equal(overview(example).differences.length,1);
 assert.equal(overview(example).missing.length,1);
 assert.equal(initial(example.rows[0]),9);
 assert.equal(residual(example.rows[1]),25);
 assert.ok(checkMap({...example,rows:[...example.rows,example.rows[0]]},2026));
 for(const delta of [{p:6},{checked:true},{checked:true,date:'2026-03-10'},{date:'2025-12-30'},{date:'2026-02-29'},{stage:'Concluída'},{owner:{}}]){
  assert.ok(checkMap({...example,rows:[{...example.rows[0],...delta}]},2026),JSON.stringify(delta));
 }
 assert.equal(checkMap({...example,rows:[{...example.rows[0],note:'Total conferido',checked:true,date:'2026-03-10'}]},2026),'');
 assert.match(riskCsv({...example,rows:[{...example.rows[0],control:'=1+2'}]}),/"'=1\+2"/);
 assert.equal(riskReview(example).items.length,4);
 const questions=riskReview(example).items;
 questions[0].prompt='Qual é o total do mapa?';
 assert.equal(checkMap({...example,questions},2026),'');
 assert.equal(riskReview({...example,questions}).items[0].prompt,questions[0].prompt);
 assert.ok(checkMap({...example,questions:questions.slice(1)},2026));
 questions[1].options[0]=questions[1].options[1];
 assert.ok(checkMap({...example,questions},2026));
 assert.doesNotMatch(JSON.stringify(planDraft(example)),/Evidência interna|Função interna/);
});
function setup(){
 const docs=new Map([[plans+'/control',{enabled:true,version:1}]]);
 const fk={get:async(c,k)=>structuredClone(docs.get(c+'/'+k)),getMany:async keys=>Promise.all(keys.map(k=>fk.get(...k))),
  transaction:fn=>fn(fk),set:(c,k,v)=>docs.set(c+'/'+k,structuredClone(v)),create:(c,k,v)=>{assert.equal(docs.has(c+'/'+k),false);fk.set(c,k,v);}};
 const user=uid=>({uid,access:true,active:true,displayName:'Perfil de teste',role:uid==='admin'?'administrador_app':'equipe'});
 const people={list:async()=>[],get:async(_,uid)=>user(uid)};
 let clock=Date.UTC(2026,11,31,20),closed=false;
 const controller=createSatisfaction({fk,people,clock:()=>clock,guard:{assertOpen(){if(closed)throw Object.assign(Error('FOLDER_DISABLED'),{code:'FOLDER_DISABLED'});}}});
 const call=(action,input,uid='admin',participantOnly=false)=>controller({uid,profile:user(uid),participantOnly},'satisfaction.'+action,{period,...input});
 return {docs,call,close:()=>{closed=true;},finish:()=>{clock=Date.UTC(2027,0,2,15);}};
}
test('Mapa anual · autorização, concorrência, publicação, interação, plano e encerramento',async()=>{
 const {docs,call,finish,close}=setup();
 const save={version:0,data:example};
 await assert.rejects(call('quarter.riskMap',save,'member'),/FORBIDDEN/);
 await assert.rejects(call('quarter.riskMap',save,'admin',true),/FORBIDDEN/);
 await assert.rejects(call('quarter.riskMap',{...save,period:'sem-2026-1-mapa-de-risco'}),/FORBIDDEN/);
 await assert.rejects(call('quarter.riskMap',{...save,period:'ano-2027-mapa-de-risco'}),/INVALID/);
 await call('quarter.assign',{version:0,uid:'manager'});
 await call('quarter.riskMap',save,'manager');
 await assert.rejects(call('quarter.riskMap',save),/CHANGED/);
 await assert.rejects(call('quarter.inspect',{},'member'),/FORBIDDEN/);
 assert.deepEqual((await call('quarter.inspect',{},'manager')).riskMap.data,example);
 const draft=(version,riskVersion)=>call('quarter.draft',{version,file:{riskVersion}},'manager');
 await assert.rejects(draft(0,0),/CHANGED/);
 const prepared=await draft(0,1);
 const inspect=await call('quarter.inspect',{});
 assert.deepEqual(inspect.draft,prepared.draft);
 assert.ok(inspect.draft.preview.some(v=>v.layout==='identity'));
 assert.doesNotMatch(JSON.stringify(inspect.draft.preview),/Função interna|Evidência interna/);
 await assert.rejects(call('quarter.toggle',{version:1,enabled:true}),/INVALID/);
 await call('quarter.riskMap',{...save,version:1});
 finish();
 await assert.rejects(call('quarter.toggle',{version:1,enabled:true}),/CHANGED/);
 await draft(1,2);
 await call('quarter.toggle',{version:2,enabled:true});
 await assert.rejects(call('quarter.riskMap',{...save,version:2}),/CHANGED/);
 const row=docs.get('functionalSatisfaction/'+period);
 assert.doesNotMatch(docs.get('functionalSatisfactionReports/'+period).body,/Função interna|Evidência interna|Rever o controle/);
 assert.equal(row.phaseQuestion.items.length,4);
 for(const item of assessmentFor(row,'member'))await call('answer',{questionId:item.id,choice:(item.correct+1)%4},'member');
 const sent=await call('comment',{key:randomUUID(),text:'Vou conferir o controle com a equipe.',stage:'result'},'member');
 assert.equal(sent.cycle.extra,undefined);
 const end=await call('closePhase',{version:sent.version},'manager');
 assert.equal(end.cycle.closed,true);
 assert.match(end.cycle.extra,/Rever o controle/);
 assert.match(end.cycle.expected,/Verificação registrada/);
 const action={deadline:'2027-03-31',extra:'Conferir a execução',expected:'Registro completo',outcome:'Resultado informado pela gestão'};
 const saved=await call('saveImprovements',{version:end.version,...action},'manager');
 assert.equal(saved.released,false);
 const final=await call('finalize',{version:saved.version,...action},'manager');
 assert.equal(final.released,true);
 assert.equal(final.cycle.outcome,action.outcome);
 close();
 await assert.rejects(call('quarter.inspect',{},'manager'),/FORBIDDEN/);
 await assert.rejects(call('quarter.riskMap',save),/FOLDER_DISABLED/);
});

for(const engine of [chromium,webkit])test('Mapa anual · importar, editar, salvar e reabrir · '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const {call}=setup();
  const page=await browser.newPage({viewport:{width:1280,height:880}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
  await page.exposeFunction('api',(action,input)=>call(action.slice('satisfaction.'.length),input));
  const bundle=await build({entryPoints:['src/quarterly-ui.js'],bundle:true,define:{'import.meta.env':'{}'},external:['./rop-indicator-repository.js','./strategic-indicator-repository.js','./firebase.js','./firebase-lite.js'],format:'iife',globalName:'Q',write:false,outdir:'out',logLevel:'silent'});
  for(const file of ['styles','governance-palette','governance-theme','management-hub'])await page.addStyleTag({content:readFileSync('src/'+file+'.css','utf8')});
  for(const f of bundle.outputFiles)if(f.path.endsWith('.js'))await page.addScriptTag({content:f.text});else await page.addStyleTag({content:f.text});
  const loc=s=>page.locator(s);
  const start=()=>page.evaluate(()=>{Q.openQuarterly(document.body,{uid:'admin',admin:true,year:2026,family:'others',id:'mapa-de-risco',qualityEntry:true,direct:true,current:()=>true,request:window.api});});
  await start();
  const source=process.env.TEST_RISK_JSON?readFileSync(process.env.TEST_RISK_JSON):Buffer.from(JSON.stringify(example));
  await loc('[data-load]').setInputFiles({name:'mapa.json',mimeType:'application/json',buffer:source});
  await loc('[data-rm=summary]').click();
  await loc('[data-rm=questions]').click();
  await loc('[name=q0]').fill('Qual é a quantidade de registros no mapa anual?');
  await loc('.rm-modal button[type=submit]').click();
  await loc('[data-rm=second]').click();
  for(const viewport of [{width:1280,height:880},{width:360,height:640},{width:844,height:390}]){
   await page.setViewportSize(viewport);
   await loc('[data-rm=edit]').first().click();
   const modal=loc('.rm-modal');
   assert.equal(await modal.evaluate(el=>el.clientWidth>=el.scrollWidth-1&&el.clientHeight>=el.scrollHeight-1),true);
   assert.equal(await loc('dialog.ip .sat-scroll').evaluate(el=>el.clientWidth>=el.scrollWidth-1),true);
   if(process.env.RISK_SHOTS)await page.screenshot({path:process.env.RISK_SHOTS+'/app-'+engine.name()+viewport.width+'.png'});
   await loc('[data-rm=cancel]').click();
  }
  await page.setViewportSize({width:1240,height:860});
  await loc('[data-rm=edit]').first().click();
  await loc('[name=owner]').fill('Coordenador de teste');
  await loc('.rm-modal button[type=submit]').click();
  await loc('[data-rm=save]').click();
  await loc('[data-action=generate-map]:enabled').click();
  await loc('.sat-paper').waitFor();
  await loc('[data-return]').click();
  await start();
  await loc('[data-rm=summary]').click();
  assert.match(await loc('.rm-question').first().innerText(),/quantidade de registros/);
  await loc('[data-rm=second]').click();
  if(process.env.RISK_SHOTS)await page.screenshot({path:process.env.RISK_SHOTS+'/overview-'+engine.name()+'.png'});
  await loc('[data-rm=edit]').first().click();
  assert.equal(await loc('[name=owner]').inputValue(),'Coordenador de teste');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
