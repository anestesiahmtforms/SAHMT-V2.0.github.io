import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSatisfaction,satisfactionActions} from '../../worker-fi-control/satisfaction.js';
import {createFiControlWorker} from '../../worker-fi-control/worker.js';
import {createModuleHost} from '../../src/module-runtime.js';
import {contributionActivitySource,scoreActivityCard} from '../../src/scoring-activity-links.js';
import {governancePanels} from '../../src/governance-navigation.js';
import {scoringSections} from '../../src/scoring-sections.js';

const manifest=JSON.parse(readFileSync(new URL('../../src/modules/satisfacao-cliente/module.json',import.meta.url)));
const period='2026-1';
const key='00000000-0000-4000-8000-000000000001';
const user=uid=>({uid,profile:{uid,access:true,active:true,displayName:'Nome '+uid,email:uid+'@example.test',
  role:uid==='adm'?'administrador_app':'member'}});
const setup=()=>{
 const entries=new Map([
   ['functionalSatisfaction/'+period,{period,revision:'a',enabled:true,actions:[],comments:[],version:1}],
   ['functionalSatisfactionReports/'+period,{period,revision:'a',body:'[{"type":"title","text":"Pesquisa"}]'}],
   ['functionalPerformanceRuntime/current',{centralScoringFrom:11}],
   ['functionalContributionTotals/team',{uid:'team',cents:125}],
   ...manifest.scoreRules.map(id=>['functionalScoringRules/'+id,{version:1,revisions:[],updatedAt:id==='fi-action-minimum'?7:15,
     points:id==='fi-action-minimum'?2:id.endsWith('minimum')?0:1,module:'Indicadores – SAHMT'}])
 ]);
 let open=true,writes=0;
 const fk={
   get:async(c,k)=>structuredClone(entries.get(c+'/'+k)??null),
   getMany:async keys=>Promise.all(keys.map(k=>fk.get(...k))),
   async transaction(cb){
     const staged=new Map();
     const result=await cb({...fk,set:(c,k,v)=>staged.set(c+'/'+k,v),create:(c,k,v)=>{
       assert.ok(!entries.has(c+'/'+k));staged.set(c+'/'+k,v);
     }});
     for(const [k,v] of staged){entries.set(k,structuredClone(v));writes++;}
     return result;
   }
 };
 const people={get:async(c,id)=>id==='missing'?null:user(id).profile,
    list:async()=>['adm','team','manager'].map(id=>({id,...user(id).profile}))};
 const guard={async assertOpen(){if(!open)throw Error('FOLDER_DISABLED');}};
 let now=Date.parse('2026-12-20T13:28:00Z');
 const service=createSatisfaction({fk,people,guard,clock:()=>now});
 const call=(who,op,data={})=>service(user(who),'satisfaction.'+op,{period,...data});
 return {entries,call,writes:()=>writes,close:()=>{open=false;},service,advance:date=>{now=Date.parse(date);}};
};

test('atalho e rota direta protegidos, sem nova entrada na Home ou na FB',()=>{
 const category=governancePanels.results.items.find(item=>item.panel==='qualityIndicators');
 assert.equal(category.label,'INDICADORES DA QUALIDADE');
 assert.equal(governancePanels[category.panel].parent,'results');
 const link=governancePanels[category.panel].items.find(item=>item.route==='modulo/'+manifest.id);
 assert.equal(link.access,'satisfactionResults');
 assert.deepEqual([...satisfactionActions].sort(),[...manifest.actions,'satisfaction.phaseCatalog','satisfaction.phaseEligibility','satisfaction.phaseStatus'].sort());
 assert.equal(manifest.actions.some(action=>action.startsWith('satisfaction.phase')),false);
 assert.ok(manifest.scoreRules.every(id=>scoringSections.some(s=>s.items.some(([k])=>k===id))));
 const {profile,uid}=user('team');
 const session={user:{uid,email:profile.email,emailVerified:true,providerData:[{providerId:'google.com'}]},profile,status:'signed-in'};
 const host=(target,folderState=()=> 'active')=>createModuleHost([{...manifest,enabled:true}],{target,folderState});
 assert.ok(host('FA').resolve(link.route,session));
 assert.equal(host('FA').cards(session,x=>x),'');
 assert.equal(host('FB').resolve(link.route,session),undefined);
 assert.equal(host('FA',()=> 'inactive').resolve(link.route,session),undefined);
 assert.equal(host('FA').resolve(link.route,{...session,offline:true}),undefined);
});
test('dois recibos distintos, pontuação manual por interação e ação no mesmo saldo da FK',async()=>{
 const {call,entries,writes}=setup();
 const team=(op,data)=>call('team',op,data),manager=(op,data)=>call('manager',op,data);
 assert.equal((await team('open')).blocks.length,1);
 assert.equal(writes(),0);
 await assert.rejects(team('ack',{stage:'actions'}),/FORBIDDEN/);
 await assert.rejects(team('comment',{stage:'actions',text:'antes',key}),/FORBIDDEN/);
 await assert.rejects(team('comment',{stage:'result',text:'antes',key}),/ACK_REQUIRED/);
 await assert.rejects(team('ack',{stage:'result',points:70}),/INPUT_INVALID/);
 assert.equal((await team('ack',{stage:'result'})).resultPoints,1);
 assert.equal(writes(),3);
 await team('ack',{stage:'result'});assert.equal(writes(),3);
 await assert.rejects(team('manager',{uid:'team',version:1}),/FORBIDDEN/);
 await assert.rejects(team('people'),/FORBIDDEN/);
 await call('adm','manager',{uid:'manager',version:1});
 await assert.rejects(manager('manager',{uid:'team',version:2}),/FORBIDDEN/);
 assert.equal((await manager('people')).people.length,3);
 const feedback={key,stage:'result',text:'Reforçar a orientação de alta.'};
 const response=await team('comment',feedback);
 assert.equal((await team('comment',feedback)).comments.length,1);
 const id=response.comments[0].id;
 const score={kind:'comment',id,points:1.25,ruleVersion:1};
 await assert.rejects(team('score',score),/FORBIDDEN/);
 await assert.rejects(manager('score',{...score,points:1.222}),/INPUT_INVALID/);
 await assert.rejects(manager('score',{...score,ruleVersion:2}),/CHANGED/);
 await manager('score',score);
 const n=writes();
 await manager('score',score);assert.equal(writes(),n);
 await assert.rejects(manager('score',{...score,points:9}),/CHANGED/);
 await assert.rejects(manager('release',{version:4}),/CHANGED/);
 const add={uid:'team',text:'Revisar orientações.',key};
 const pending=await manager('add',add);
 assert.equal((await team('open')).actions.length,0);
 await assert.rejects(manager('release',{version:pending.version}),/CHANGED/);
 const execution={kind:'action',id:pending.actions[0].id,points:3,ruleVersion:1};
 await assert.rejects(manager('score',execution),/CHANGED/);
 await manager('finish',{id:execution.id,outcome:'Orientações revisadas.'});
 await assert.rejects(manager('score',{...execution,points:1}),/MINIMUM/);
 const complete=await manager('score',execution);
 await assert.rejects(team('release',{version:complete.version}),/FORBIDDEN/);
 await assert.rejects(manager('release',{version:complete.version}),/SATISFACTION_DATE/);
 const plan=await manager('schedule',{version:complete.version,releaseDate:'2026-12-20',summary:'Resultado consolidado.'});
 await manager('release',{version:plan.version});
 await assert.rejects(manager('add',{...add,key:crypto.randomUUID()}),/CHANGED/);
 assert.equal((await team('open')).actions[0].outcome,'Orientações revisadas.');
 assert.equal((await team('ack',{stage:'actions'})).actionsPoints,1);
 await team('ack',{stage:'actions'});
 await assert.rejects(team('comment',{...feedback,stage:'actions',key:crypto.randomUUID()}),/FORBIDDEN/);
 const more=await team('comment',{...feedback,text:'Segunda contribuição.',key:crypto.randomUUID()});
 await call('adm','score',{...score,id:more.comments[1].id,points:0.25});
 const scores=[...entries.entries()].filter(([k])=>k.startsWith('functionalContributionScores/')).map(([,v])=>v);
 assert.equal(scores.length,5);
 for(const row of scores){
   assert.equal(row.ruleVersion,1);assert.equal(row.uid,'team');
   for(const src of ['CONTRIBUTION',row.source])assert.equal(scoreActivityCard(contributionActivitySource(src,row.title)),'Indicadores');
 }
 assert.equal(entries.get('functionalContributionTotals/team').cents,775);
});
test('período, cadastro ativo, revogação de gestor, autoavaliação e política da pasta',async()=>{
 const {call,service,entries,writes,close}=setup();
 await assert.rejects(call('team','open',{period:'2026-2'}),/UNPUBLISHED/);
 await assert.rejects(call('team','open',{period:'2026-3'}),/INVALID/);
 await assert.rejects(service({...user('team'),uid:'spoof'},'satisfaction.open',{period}),/FORBIDDEN/);
 await assert.rejects(call('adm','manager',{uid:'missing',version:1}),/NOT_ELIGIBLE/);
 await call('adm','manager',{uid:'manager',version:1});
 await call('manager','ack',{stage:'result'});
 const data=await call('manager','comment',{key,stage:'result',text:'Ideia'});
 await assert.rejects(call('manager','score',{kind:'comment',id:data.comments[0].id,points:40,ruleVersion:1}),/SELF_REVIEW/);
 await call('adm','manager',{uid:null,version:data.version});
 await assert.rejects(call('manager','people'),/FORBIDDEN/);
 entries.delete('functionalScoringRules/satisfaction-result-ack');
 const n=writes();
 await assert.rejects(call('team','ack',{stage:'result'}),/SCORING_UNAVAILABLE/);
 assert.equal(writes(),n);
 close();
 await assert.rejects(call('adm','open'),/FOLDER_DISABLED/);
});
test('a previsão é pública, o resultado exige a data local, ações concluídas e liberação manual',async()=>{
 const {call,advance,entries}=setup();
 const plan={version:1,releaseDate:'2026-12-21',summary:'Conclusão reservada'};
 await assert.rejects(call('team','schedule',plan),/FORBIDDEN/);
 for(const releaseDate of ['2026-12-19','2027-02-29','21/12/2026',null]){
   await assert.rejects(call('adm','schedule',{...plan,releaseDate}),/SATISFACTION_DATE/);
 }
 const saved=await call('adm','schedule',plan);
 assert.equal(saved.summary,plan.summary);
 await assert.rejects(call('adm','schedule',plan),/CHANGED/);
 const a=await call('adm','add',{uid:'team',key,text:'Rever processo'});
 const done=await call('adm','finish',{id:a.actions[0].id,outcome:'Processo revisto'});
 const release={version:done.version};
 advance('2026-12-21T02:59:59Z');
 await assert.rejects(call('adm','release',release),/SATISFACTION_DATE/);
 advance('2026-12-21T03:00:00Z');
 const hidden=await call('team','open');
 assert.equal(hidden.releaseDate,plan.releaseDate);
 assert.equal(hidden.summary,'');
 assert.equal(hidden.released,false);
 assert.deepEqual(hidden.actions,[]);
 await assert.rejects(call('team','ack',{stage:'actions'}),/FORBIDDEN/);
 await call('adm','release',release);
 const published=await call('team','open');
 assert.equal(published.releasedDate,plan.releaseDate);
 assert.equal(published.summary,plan.summary);
 assert.equal(published.actions[0].outcome,'Processo revisto');
 await assert.rejects(call('adm','schedule',{...plan,version:published.version}),/CHANGED/);
 const legacy=entries.get('functionalSatisfaction/'+period);
 delete legacy.releaseDate;
 delete legacy.summary;
 const before=await call('team','ack',{stage:'actions'});
 const after=await call('team','open');
 assert.equal(after.releasedDate,'2026-12-21');
 assert.equal(after.actionsPoints,1);
 assert.deepEqual(after.actions,before.actions);
});
test('a FI exige o perfil Google verificado mesmo para leitura do relatório',async()=>{
 const {service}=setup();
 const worker=createFiControlWorker({verifyActor:async(req,env,opts)=>{
   assert.equal(opts.googleActor,true);assert.equal(opts.participant,true);return user('team');
 },buildServices:async()=>({dispatch:service})});
 const r=await worker.fetch(new Request('https://example.test/v1/control',{method:'POST',
  headers:{'Content-Type':'application/json',Origin:'https://anestesiahmtforms.github.io'},
  body:JSON.stringify({action:'satisfaction.open',input:{period}})}),{FI_CONTROL_ENABLED:'true'});
 assert.equal(r.status,200);
 assert.equal((await r.json()).manage,false);
});
