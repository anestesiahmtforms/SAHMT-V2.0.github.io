import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createModuleHost} from '../../src/module-runtime.js';
import {governancePanelFolders,governancePanels} from '../../src/governance-navigation.js';
import {operationalFolders} from '../../src/operational-folders.js';
import {contributionActivitySource} from '../../src/scoring-activity-links.js';
import {createSatisfaction} from '../../worker-fi-control/satisfaction.js';
const manifest=JSON.parse(readFileSync(new URL('../../src/modules/indicadores-pessoas/module.json',import.meta.url)));
const keys=['epidemiological','climate','stress'];
const periods=keys.map(k=>'pessoas-2026-'+k);
const folder='indicadores/gestao-pessoas';
const user=uid=>({uid,profile:{uid,access:true,active:true,displayName:'Teste '+uid,permissions:{admin:uid==='admin'}}});
test('Gestão de Pessoas tem rota e controles próprios, sem nova entrada em FB',()=>{
 const route='modulo/'+manifest.id;
 const category=governancePanels.results.items.find(item=>item.panel==='administrativeIndicators');
 assert.equal(category.label,'INDICADORES ADMINISTRATIVOS');
 assert.equal(governancePanels[category.panel].parent,'results');
 assert.equal(governancePanelFolders[category.panel],folder);
 assert.equal(governancePanels[category.panel].items.find(item=>item.route===route).label,manifest.title);
 assert.equal(governancePanelFolders[route],folder);
 for(const k of keys)assert.ok(operationalFolders[folder+'/'+k]);
 const session={status:'signed-in',user:{uid:'team',emailVerified:true,email:'team@example.test',providerData:[{providerId:'google.com'}]},profile:{...user('team').profile,email:'team@example.test'}};
 for(const [target,state,permitted] of [['FA','active',true],['FA','inactive',false],['FB','active',false]]){
  const host=createModuleHost([manifest],{target,folderState:()=>state});
  assert.equal(!!host.resolve(route,session),permitted);
  assert.equal(host.cards(session,String),'');
 }
});
test('o serviço envia as contagens restritas apenas na abertura administrativa dos indicadores de pessoas',async()=>{
 const period=periods[0];
 const db=new Map([['functionalPerformanceRuntime/current',{centralScoringFrom:5}],
  ...manifest.scoreRules.map(id=>['functionalScoringRules/'+id,{updatedAt:2,version:1,revisions:[],points:id.endsWith('minimum')?2:1,module:'Indicadores – SAHMT'}])]);
 for(const id of [period,'2026-1']){
   db.set('functionalSatisfaction/'+id,{period:id,enabled:true,manager:{uid:'manager'},revision:'v',version:2,actions:[],comments:[]});
   db.set('functionalSatisfactionReports/'+id,{period:id,revision:'v',body:'[{"text":"Equipe"}]',adminBody:'[{"text":"Detalhado"}]'});
 }
 let paused=false;
 const fk={get:async(...parts)=>db.get(parts.join('/')),getMany:async keys=>keys.map(parts=>db.get(parts.join('/')))};
 const service=createSatisfaction({fk,people:{},guard:{async assertOpen(){
   if(paused)throw Object.assign(Error('FOLDER_DISABLED'),{code:'FOLDER_DISABLED'});
 }}});
 const open=(uid,id=period)=>service(user(uid),'satisfaction.open',{period:id});
 const participant={...user('manager'),participantOnly:true};
 for(const id of [period,'2026-1']){
   const result=await service(participant,'satisfaction.open',{period:id});
   assert.equal(result.admin,false);
   assert.equal(result.manage,false);
   assert.equal(result.manager,undefined);
   assert.equal(result.blocks[0].text,'Equipe');
   await assert.rejects(service(participant,'satisfaction.people',{period:id}),e=>e.status===403);
   assert.equal((await open('manager',id)).manage,true);
 }
 for(const uid of ['team','manager']){
   const result=await open(uid);
   assert.equal(result.blocks[0].text,'Equipe');
   assert.doesNotMatch(JSON.stringify(result),/Detalhado|adminBody/);
 }
 assert.equal((await open('admin')).blocks[0].text,'Detalhado');
 assert.equal((await open('admin','2026-1')).blocks[0].text,'Equipe');
 await assert.rejects(service(user('team'),'satisfaction.open',{period,admin:true}),/INVALID/);
 paused=true;
 await assert.rejects(open('manager'),/FOLDER_DISABLED/);
 const review=await open('admin');
 assert.equal(review.reviewOnly,true);
 assert.equal(review.blocks[0].text,'Detalhado');
 delete db.get('functionalSatisfactionReports/'+period).adminBody;
 assert.equal((await open('admin')).blocks[0].text,'Equipe');
});
test('cada indicador usa duas ciências independentes, preserva o saldo e respeita a suspensão',async()=>{
 const db=new Map([['functionalPerformanceRuntime/current',{centralScoringFrom:5}],
  ['functionalContributionTotals/team',{uid:'team',cents:700}],
  ...manifest.scoreRules.map(id=>['functionalScoringRules/'+id,{updatedAt:2,version:1,revisions:[],points:id.endsWith('minimum')?2:1,module:'Indicadores – SAHMT'}])]);
 for(const period of periods){
  db.set('functionalSatisfaction/'+period,{period,enabled:true,revision:'a',version:1,actions:[],comments:[],phaseQuestion:{revision:'a',prompt:'Qual tema?',options:['A','B','C','D','E'],correct:1,explanation:'Foi o mais citado.'}});
  db.set('functionalSatisfactionReports/'+period,{period,revision:'a',body:'[{"type":"title","text":"Teste"}]'});
 }
 const fk={get:async(c,k)=>structuredClone(db.get(c+'/'+k)),getMany:keys=>Promise.all(keys.map(k=>fk.get(...k))),
  transaction:fn=>fn(fk),set:(c,k,v)=>db.set(c+'/'+k,structuredClone(v)),create:(c,k,v)=>{assert.ok(!db.has(c+'/'+k));fk.set(c,k,v);}};
 let disabled=folder+'/stress';
 const service=createSatisfaction({fk,people:{get:(_,uid)=>user(uid).profile},clock:()=>Date.parse('2026-12-20T14:30:00Z'),
  guard:{async assertOpen(id){if(id===disabled)throw Object.assign(Error('FOLDER_DISABLED'),{code:'FOLDER_DISABLED'});}}});
 const run=(uid,period,op='open',input={})=>service(user(uid),'satisfaction.'+op,{period,...input});
 await assert.rejects(run('team',periods[2]),/FOLDER_DISABLED/);
 assert.equal((await run('admin',periods[2])).reviewOnly,true);
 await assert.rejects(run('admin',periods[2],'ack',{stage:'result'}),/FOLDER_DISABLED/);
 await assert.rejects(run('team','pessoas-2026-invalid'),/INPUT_INVALID/);
 disabled='';
 for(const period of periods){
  assert.equal((await run('team',period)).resultPoints,undefined);
  await assert.rejects(run('team',period,'ack',{stage:'actions'}),/FORBIDDEN/);
  await assert.rejects(run('team',period,'ack',{stage:'result'}),/ANSWER_REQUIRED/);
  const questionId=(await run('team',period)).question.id;
  for(let n=0;n<2;n++)assert.equal((await run('team',period,'answer',{questionId,choice:1})).resultPoints,1);
  const response=await run('team',period,'comment',{key:crypto.randomUUID(),stage:'result',text:'Escuta da equipe'});
  assert.equal(response.comments.length,1);
  const plan=await run('admin',period,'add',{key:crypto.randomUUID(),uid:'team',text:'Ouvir a equipe'});
  await run('admin',period,'finish',{id:plan.actions[0].id,outcome:'Devolutiva realizada'});
  const planned=await run('admin',period,'schedule',{releaseDate:'2026-12-20',summary:'',version:(await run('admin',period)).version});
  await assert.rejects(run('admin',period,'release',{version:planned.version}),/OUTCOME_REQUIRED/);
  const saved=await run('admin',period,'schedule',{releaseDate:'2026-12-20',summary:'Teste',version:planned.version});
  assert.equal((await run('team',period)).summary,'');
  await run('admin',period,'release',{version:saved.version});
  assert.equal((await run('team',period)).summary,'Teste');
  for(let n=0;n<2;n++)assert.equal((await run('team',period,'ack',{stage:'actions'})).actionsPoints,1);
 }
 assert.equal(db.get('functionalContributionTotals/team').cents,1300);
 const scores=[...db].filter(([id])=>id.startsWith('functionalContributionScores/'));
 assert.equal(scores.length,6);
 for(const [,s] of scores)assert.equal(contributionActivitySource('CONTRIBUTION',s.title),'INDICATORS');
});
