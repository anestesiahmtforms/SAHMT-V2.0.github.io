import test from 'node:test';
import assert from 'node:assert/strict';
import {graRequest} from '../worker-fi-control/gra.js';
import {graMonthPath} from '../src/gra-folders.js';
import {participationKey} from '../src/activity-eligibility.js';
import {participationContent} from '../src/gra-participation.js';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

const cycle={id:'a',ids:['a','b'],formId:'F03',period:'2026-11',releasedAt:5,
 responses:['e','e','r','disabled','unknown'].map(uid=>({uid,at:2,choice:1,text:'Compromisso'})),acks:[{uid:'s',at:10}]};
const folders={months:[graMonthPath('F03','2026-11')],disabled:[]};
const index=rows=>({
 fk:{get:async()=>folders,getMany:async keys=>keys.map(([collection,id])=>collection==='functionalGraLinks'?{id:rows[+id].id}:rows.find(c=>c.id===id))},
 source:{page:async()=>rows.map((c,i)=>({path:'occurrenceFollowups/'+i,data:{origin:'app',formId:c.formId,createdAt:Date.parse(c.period+'-12T12:00:00Z')}}))}
});
const request=(extra={})=>graRequest({
 actor:{uid:'admin',email:'a@example.org',profile:{role:'administrador_app'},scoredPolicy:{[participationKey('disabled')]:{disabled:true}}},
 action:'gra.participation',input:{},guard:{assertOpen(){},recheck(){}},
 fc:{getMany:async()=>[{uid:'admin',email:'a@example.org',active:true,access:true}]},
 ...index([cycle,cycle,{...cycle,id:'x',releasedAt:0},{...cycle,id:'z',period:'2026-12'}]),
 directory:{getMany:async keys=>keys.map(([,uid])=>({active:true,access:true,email:uid+'@example.org',name:'Pessoa <'+uid+'>'}))},
 activity:{documents:async()=>[Object.fromEntries([['team',['e','disabled']],['resident',['r']],['substitute',['s']]].map(([institutionalGroup,ids])=>[institutionalGroup+'Rows',JSON.stringify(ids.map(uid=>({uid,institutionalGroup})))]))]},
 ...extra});
test('GRA · uma participação por ciclo, fase, pessoa e pasta ativa',async()=>{
 const stats=await request();
 assert.deepEqual({...stats,groups:stats.groups.map(({people,...group})=>group)},{first:2,second:1,groups:[{id:'team',size:1,first:2,second:0},{id:'resident',size:1,first:2,second:0},{id:'substitute',size:1,first:0,second:1}]});
 assert.match(participationContent(stats),/100%/);

 assert.deepEqual(stats.groups.map(g=>g.people),[[{name:'Pessoa <e>',first:2,second:0}],[{name:'Pessoa <r>',first:2,second:0}],[{name:'Pessoa <s>',first:0,second:1}]]);
 assert.match(participationContent(stats),/Pessoa &lt;e&gt;/);
 assert.doesNotMatch(JSON.stringify(stats),/disabled|Compromisso|uid/);
 const empty=await request({fk:{get:async()=>({months:[]})}});
 assert.match(participationContent(empty),/Aguardando/);
 await assert.rejects(request({actor:{uid:'admin',email:'a@example.org',participantOnly:true,profile:{role:'administrador_app'}}}),/FI_FORBIDDEN/);
});
test('GRA · contas de teste não entram em nenhuma fase nem na base',async()=>{
 const stats=await request({directory:{getMany:async()=>['real@example.org',' WX2901@GMAIL.COM ','sahmtbh@gmail.com'].map(email=>({email,active:true,access:true,name:email.split('@')[0]}))}});
 assert.deepEqual(stats.groups.map(g=>[g.size,g.first,g.second,g.people.length]),[[1,2,0,1],[0,0,0,0],[0,0,0,0]]);
 assert.doesNotMatch(participationContent(stats),/WX2901|sahmtbh|NaN|Infinity/);
});
test('GRA · pendências pessoais sem expor respostas ou identificação da equipe',async()=>{
 const info=await request({action:'gra.pending',actor:{uid:'e',email:'a@example.org',participantOnly:true},
  fc:{getMany:async()=>[{uid:'e',email:'a@example.org',active:true,access:true}]},
  ...index([cycle,{...cycle,id:'done',releasedAt:0},{...cycle,id:'open',releasedAt:0,responses:[]},
    {...cycle,id:'inactive',period:'2026-12'}])});
 assert.deepEqual(info.items.map(r=>r.id),['a','open']);
 assert.ok(info.items.every(row=>!('responses' in row)&&!('acks' in row)&&!('ids' in row)));
});
for(const engine of [chromium,webkit])test('GRA · participação no banner '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1280,height:800}});
  page.setDefaultTimeout(5000);
  const bundle=await build({entryPoints:['src/occurrence-followup-ui.js'],format:'iife',globalName:'Gra',bundle:true,write:false,external:['./fi-admin-data.js'],loader:{'.css':'empty'},logLevel:'silent'});
  await page.setContent('<main class="app-shell"><div id="host"></div></main>');
  await page.addStyleTag({content:readFileSync('src/styles.css','utf8')});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(stats=>{
   window.calls=0;
   Gra.mountOccurrenceFollowup(document.querySelector('#host'),{repository:{listFollowups:async()=>({entries:[]})},uid:'demo',isCurrent:()=>true,
    canInteract:()=>true,isAdministrator:()=>true,groupsMarkup:()=>'',canShowHospital:()=>false,
    graRequest:async action=>{if(action!=='participation')throw Error();calls++;return stats;}
   })('app');
  },await request());
  const open=page.locator('[data-team-stats]');
  await open.click();
  await page.locator('.gra-pie').first().waitFor();
  assert.equal(await page.locator('.gra-pie').count(),6);
  assert.equal(await page.locator('.gra-roster article').count(),3);
  assert.equal(await page.locator('.gra-names li').count(),6);
  assert.ok(await page.locator('[data-followup-body]').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await page.locator('[data-refresh-team]').click();
  assert.equal(await page.evaluate(()=>calls),2);
  await page.locator('[data-followup-back]').click();
  assert.ok(await open.isVisible());
 }finally{await browser.close();}
});
