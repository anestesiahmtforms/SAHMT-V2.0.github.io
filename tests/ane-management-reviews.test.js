import test from 'node:test';
import assert from 'node:assert/strict';
import {MANAGEMENT_AREA_SEED} from '../src/management-seed.js';
import {reviewSubscriptions} from '../src/ane-management-reviews.js';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const op='area-gestao-operacional',quality='area-gestao-da-qualidade';
async function update(t,apply){
 const before=t.notice;
 apply();
 for(let i=0;i<150&&t.notice===before;i++)await new Promise(resolve=>setTimeout(resolve,25));
 assert.notEqual(t.notice,before);
}
function setup(half=1,all=false){
 let roster,notice;
 const reads=new Map();
 const stop=reviewSubscriptions({uid:'example',year:'2027',current:()=>true,half,
  allowed:id=>all||id===op||id===quality,notify:n=>notice=n,empty:()=>{},
  roster:cb=>{roster=cb;return ()=>{};},annual:(id,cb)=>{reads.set(id,cb);return ()=>reads.delete(id);}});
 return {reads,stop,get notice(){return notice;},assign:(...ids)=>roster(ids.map(id=>({id,active:true,managerUids:['example']})))};
}
test('Qualidade acompanha apenas períodos iniciados e não conta erro como pendência',async()=>{
 for(const half of [1,2]){
  const t=setup(half);t.assign(quality);
  t.reads.get(op)({});await update(t,()=>t.reads.get(quality)(null));
  assert.equal(t.notice.pending.length,half);
  await update(t,()=>t.reads.get(op)({opinionS1:'confidencial'}));
  assert.equal(t.notice.pending.length,half-1);
  assert.deepEqual(t.notice.published,[]);
  assert(!JSON.stringify(t.notice).includes('confidencial'));
  t.stop();assert.equal(t.reads.size,0);
 }
});
test('Gestor recebe apenas seus pareceres, sem repetir após alteração do plano ou revogação',async()=>{
 const t=setup();t.assign(op);assert.deepEqual([...t.reads.keys()],[op]);
 const receive=t.reads.get(op);
 await update(t,()=>receive({opinionS1:'Texto A'}));
 assert.match(t.notice.published[0],/Operacional · 1º/);t.notice.acknowledge();
 await update(t,()=>receive({opinionS1:'Texto A',priority:'Nova meta'}));assert.deepEqual(t.notice.published,[]);
 await update(t,()=>receive({opinionS1:'Texto B'}));assert.equal(t.notice.published.length,1);
 t.assign();receive({opinionS1:'Texto C'});assert.equal(t.notice,null);
});
test('Os 12 grupos usam duas avaliações em uma única ficha por ano',async()=>{
 const t=setup(2,true);t.assign(quality);
 assert.equal(t.reads.size,12);
 await update(t,()=>{for(const group of MANAGEMENT_AREA_SEED)t.reads.get(group.id)({});});
 assert.equal(t.notice.pending.length,24);
 await update(t,()=>{for(const send of t.reads.values())send({opinionS1:'Avaliado'});});
 assert.equal(t.notice.pending.length,12);
 assert(t.notice.pending.every(label=>label.endsWith('2º semestre')));
 t.stop();
});
test('ANE apresenta avaliações na Home e preserva os lembretes',async()=>{
 const browser=await chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,write:false,format:'iife',globalName:'Luna'});
  for(const width of [390,1100]){
   const page=await browser.newPage({viewport:{width,height:720}});
   page.setDefaultTimeout(6000);
   await page.setContent('<main>Início</main>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   await page.evaluate(()=>{
    window.stopAne=Luna.mountLuna({uid:'demo',mode:'individual',route:'home',active:()=>true,available:()=>true,
     personal:()=>({items:[]}),readActivities:async()=>[],reminderDate:()=>'2027-01-02',
     openReminders(){},readReminders:async date=>({date,notes:[{date,pending:true}]}),
     watchReviews:async(signal,notify)=>{window.send=notify;notify({year:2027,pending:['Gestão Operacional · 1º semestre'],published:['Qualidade'],acknowledge(){window.seen=true;}});},
     openReviews(){window.opened=true;}});
   });
   const button=page.locator('#review-alert');await button.waitFor();
   assert.match(await button.innerText(),/1º semestre/);
   await page.locator('#reminder-alert').waitFor();
   await button.click();assert.equal(await page.evaluate(()=>window.seen&&window.opened),true);
   await page.evaluate(()=>window.stopAne());await page.close();
  }
 }finally{await browser.close();}
});
