import {otherIndicators} from '../../src/other-indicators.js';
import {indicatorPeriodKey} from '../../src/quarterly-catalog.js';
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
   ['functionalSatisfaction/'+period,{period,revision:'a',enabled:true,actions:[],comments:[],version:1,phaseQuestion:{revision:'a',prompt:'Qual tema?',options:['A','B','C','D','E'],correct:1,explanation:'Foi o mais citado.'}}],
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


const items=Array.from({length:4},(_,i)=>({prompt:'Qual resultado consta do gráfico '+i+'?',
 options:['Opção A','Opção B','Opção C','Opção D'],correct:i,explanation:'O gráfico '+i+' mostra o resultado.'}));
test('Trimestres independentes com rascunho privado, quatro acertos, plano, liberação e pausa sem perda de pontos',async()=>{
 const {service,entries}=setup();
 const period='tri-2026-2-QM01';
 const controls='functionalIndicatorPlanning/';
 entries.set(controls+'control',{enabled:true,version:1});
 let context;
 const ai={model:{enabled:true,generate:async input=>{
   context=input.context;return {data:{diagnosis:'Conferir a variação do trimestre.',personalPrompt:'Como você vai acompanhar as mudanças de técnica?',
     comparison:'Comparar os meses medidos.',criterion:'Maior taxa.',priority:'Revisar junho.',efficacy:'Ainda sem evidência.',result:'Junho com 40%.',
     problems:[{name:'Mudança de técnica',process:'Verificar o contexto.',check:'Em quais casos?',action:'Revisar os registros.'}],
     items:items.map(q=>({...q,explanation:'Junho teve 40%.'}))}};
 }},budget:{reserve:async()=>true,settle:async()=>{}}};
 const run=(who,op,payload)=>service(user(who),'satisfaction.'+op,payload,ai);
 const admin=(op,payload={})=>run('adm',op,{period,...payload});
 const team=(op,payload={})=>run('team',op,{period,...payload});
 const list=async()=>(await run('team','quarter.list',{year:2026})).available;
 const values=[0,30,40,null,25];
 await assert.rejects(team('quarter.inspect'),/FORBIDDEN/);
 await assert.rejects(team('quarter.draft',{version:0,values}),/FORBIDDEN/);
 await assert.rejects(admin('quarter.draft',{period:'tri-2026-4-QM01',version:0,values}),/INVALID/);
 await assert.rejects(admin('quarter.draft',{version:0,values:[null,null,null,null,25]}),/INVALID/);
 await assert.rejects(admin('quarter.draft',{version:0,values:[0,30,'Nome',null,25]}),/INVALID/);
 await assert.rejects(admin('quarter.toggle',{period:'tri-2026-4-QM01',version:0,enabled:true}),/INVALID/);
 await assert.rejects(team('open',{period:'tri-2026-4-QM01'}),/UNPUBLISHED/);
 const draft=await admin('quarter.draft',{version:0,values});
 assert.equal(draft.draft.enabled,false);
 assert.deepEqual(context.results.map(r=>r.value),values);
 assert.ok(draft.draft.preview.some(b=>b.layout==='causes'));
 assert.ok(draft.draft.preview.some(b=>b.type==='action-one'));
 assert.doesNotMatch(JSON.stringify(context),/Nome|@example|uid/);
 assert.deepEqual(await list(),[]);
 await assert.rejects(team('open'),/UNPUBLISHED/);
 await assert.rejects(team('quarter.toggle',{version:1,enabled:true}),/FORBIDDEN/);
 await admin('quarter.toggle',{version:1,enabled:true});
 assert.deepEqual(await list(),[period]);
 await assert.rejects(team('open',{period:'tri-2026-3-QM01'}),/UNPUBLISHED/);
 await assert.rejects(admin('quarter.draft',{version:2,values}),/CHANGED/);
 const view=await team('open');
 assert.ok(view.blocks.some(block=>block.text===draft.draft.diagnosis));
 assert.deepEqual(view.blocks.find(b=>b.type==='bars').rows.map(r=>r.value),[null,null,null,0,30,40]);
 assert.equal(view.phaseI.next.correct,undefined);
 assert.equal(view.phaseI.next.explanation,undefined);
 for(let n=0;n<4;n++){
   const {next}= (await team('open')).phaseI;
   const answer=items.find(x=>x.prompt===next.prompt);
   const choice=next.options.indexOf(answer.options[answer.correct]);
   const response=await team('answer',{questionId:next.id,choice});
   assert.equal(response.phaseI.feedback.at(-1).earned,1);
   await assert.rejects(team('answer',{questionId:next.id,choice:(choice+1)%4}),/ALREADY_ANSWERED/);
 }
 assert.equal((await team('open')).resultPoints,undefined);
 await team('comment',{key,stage:'result',text:'Vou revisar os registros a cada plantão.'});
 assert.equal((await team('open')).resultPoints,4);
 const row=await admin('open');
 const closed=await admin('closePhase',{version:row.version});
 assert.equal(closed.cycle.analysisSource,'local');
 assert.equal(closed.cycle.qualityClosure,true);
 assert.equal(closed.cycle.stats.percent,100);
 assert.equal(closed.cycle.deadline,'2027-03-20');
 await assert.rejects(admin('release',{version:closed.version}),/CHANGED/);
 await admin('finalize',{version:closed.version,extra:'Revisar os registros',deadline:'2027-01-31',outcome:'Registro conferido.'});
 assert.equal((await team('ack',{stage:'actions'})).actionsPoints,1);
 const score=()=>entries.get('functionalContributionTotals/team').cents;
 assert.equal(score(),625);
 await admin('quarter.toggle',{version:2,enabled:false});
 assert.deepEqual(await list(),[]);
 await assert.rejects(team('open'),/UNPUBLISHED/);
 assert.equal(score(),625);
 await admin('quarter.toggle',{version:3,enabled:true});
 assert.equal((await team('open')).actionsPoints,1);
 assert.equal(score(),625);
});

for(const code of ['narcoticos','strategic-faturamento'])test('Média mensal, participação e pontuação de '+code,async()=>{
 const {entries,service}=setup(),period='tri-2026-2-'+code;
 entries.set('functionalIndicatorPlanning/control',{enabled:true,version:1});
 const requests=[];
 const ai={model:{enabled:true,generate:async input=>{
  requests.push(input);
  return {data:input.kind==='phaseClosure'?{compromissos:'Conferir',leitura:'Conferir',acompanhamento:'Conferir'}:
   {diagnosis:'Análise de teste.',items,personalPrompt:'Como você vai participar?'}};
 }},budget:{reserve:async()=>true,settle:async()=>{}}};
 const act=(who,op,data)=>service(user(who),'satisfaction.'+op,{period,...data},ai);
 const adm=(op,data)=>act('adm',op,data),member=(op,data)=>act('team',op,data);
 for(const values of [[null,30,40,10,20],[101,50,50,80,50],[null,null,null,null,null]])
  await assert.rejects(adm('quarter.draft',{values,version:0}),/INVALID/);
 assert.equal(requests.length,0);
 const {draft}=await adm('quarter.draft',{version:0,values:[0,50,100,90,30]});
 assert.deepEqual(draft.values,[0,50,100,50,30]);
 assert.equal(requests[0].context.method,'monthlyMean');
 assert.equal(requests[0].context.results[3].label,'Média mensal');
 await adm('quarter.toggle',{version:1,enabled:true});
 const {blocks}=await member('open');
 const graphs=blocks.filter(b=>b.type==='bars');
 assert.deepEqual(graphs[0].rows.map(v=>v.value),[null,null,null,0,50,100]);
 assert.equal(graphs[0].zeroPlaceholder,true);
 assert.equal(graphs[1].text,'Média mensal por trimestre');
 assert.equal(graphs[1].rows[1].display,'50%');
 assert.deepEqual(graphs[2].rows.map(v=>v.value),[0,50,100]);
 assert.ok(blocks.some(b=>b.type==='action-one'));
 assert.ok(blocks.some(b=>b.layout==='identity'&&b.rows[3][1].includes('Média mensal')));
 for(let i=0;i<4;i++){
  const {next}=(await member('open')).phaseI;
  const x=items.find(q=>q.prompt===next.prompt),answer={questionId:next.id,choice:next.options.indexOf(x.options[x.correct])};
  assert.equal((await member('answer',answer)).phaseI.feedback.at(-1).earned,1);
  await member('answer',answer);
  await assert.rejects(member('answer',{...answer,choice:(answer.choice+1)%4}),/ALREADY_ANSWERED/);
 }
 assert.equal((await member('open')).resultPoints,undefined);
 await member('comment',{key,stage:'result',text:'Vou acompanhar os percentuais mês a mês.'});
 const closed=await adm('closePhase',{version:(await adm('open')).version});
 assert.deepEqual(requests.at(-1).context.meses.map(m=>m.value),[0,50,100,50,30]);
 assert.equal(closed.cycle.deadline,'2027-03-20');
 const grade=await adm('groupGrade',{version:closed.version,ruleVersion:1,points:.5});
 await adm('score',{kind:'comment',ruleVersion:1,points:.25,id:grade.comments[0].id});
 await adm('finalize',{version:(await adm('open')).version,extra:'Conferir registros',deadline:'2027-03-20',outcome:'Conferido'});
 await member('ack',{stage:'actions'});await member('ack',{stage:'actions'});
 assert.equal(entries.get('functionalContributionTotals/team').cents,125+400+50+25+100);
});
async function startFour(){
 const fixture=setup();
 delete fixture.entries.get('functionalSatisfaction/'+period).phaseQuestion;
 const {call}=fixture;
 await assert.rejects(call('team','question',{version:1,items}),/FORBIDDEN/);
 for(const invalid of [items.slice(1),items.map(()=>items[0]),items.map(q=>({...q,correct:4})),
   items.map(q=>({...q,options:['A','B','C','a ']}))]){
   await assert.rejects(call('adm','question',{version:1,items:invalid}),/INVALID/);
 }
 await call('adm','question',{version:1,items});
 return fixture;
}
test('Fase I protege as respostas, retoma a sequência e só conclui depois das quatro confirmações',async()=>{
 const {entries,call,writes}=await startFour();
 const first=(await call('team','open')).phaseI;
 assert.equal(first.total,4);
 assert.deepEqual(first.feedback,[]);
 assert.deepEqual(Object.keys(first.next).sort(),['id','options','prompt']);
 assert.deepEqual((await call('team','open')).phaseI,first);
 const other=(await call('other','open')).phaseI;
 await assert.rejects(call('team','answer',{questionId:other.next.id,choice:0}),/CHANGED/);
 await assert.rejects(call('team','answer',{questionId:first.next.id,choice:4}),/INVALID/);
 const seen=new Set();
 for(let i=0;i<4;i++){
   const {phaseI}=await call('team','open'),q=phaseI.next;
   assert.equal(q.options.length,4);
   assert.ok(!seen.has(q.prompt));seen.add(q.prompt);
   assert.equal(q.correct,undefined);assert.equal(q.explanation,undefined);
   const source=items.find(a=>a.prompt===q.prompt);
   const correct=q.options.indexOf(source.options[source.correct]);
   const attempt={questionId:q.id,choice:i===1?(correct+1)%4:correct};
   const answer=await call('team','answer',attempt);
   const saved=answer.phaseI.feedback[i];
   assert.equal(saved.correct,correct);
   assert.equal(saved.earned,i===1?0:1);
   assert.equal(saved.explanation,source.explanation);
   const count=writes();
   assert.deepEqual(await call('team','answer',attempt),answer);
   await assert.rejects(call('team','answer',{...attempt,choice:(attempt.choice+1)%4}),/ALREADY_ANSWERED/);
   assert.equal(writes(),count);
   const receipt=[...entries].find(([k])=>k.startsWith('functionalSatisfactionReceipts/'))[1];
   if(i<3){
     assert.equal(receipt.result,undefined);
     assert.equal(answer.resultPoints,undefined);
     await assert.rejects(call('team','comment',{stage:'result',key,text:'Sugestão'}),/ANSWER_REQUIRED/);
   }else{
     assert.equal(answer.phaseI.next,null);
     assert.equal(receipt.result.points,3);
     assert.ok(receipt.result.at);
   }
 }
 const scores=[...entries].filter(([k])=>k.startsWith('functionalContributionScores/'));
 assert.equal(scores.length,3);
 assert.ok(scores.every(([,v])=>v.cents===100&&v.uid==='team'));
 assert.equal(entries.get('functionalContributionTotals/team').cents,425);
 await call('team','comment',{stage:'result',key,text:'Sugestão'});
 assert.equal((await call('other','open')).phaseI.feedback.length,0);
});
test('A ordem varia por pessoa, quatro acertos valem 4 pontos e quatro erros também encerram a pendência',async()=>{
 const {entries,call}=await startFour();
 const prompts=new Set(),options=new Set();
 for(let n=0;n<6;n++){
  const who='member'+n;
  let result=await call(who,'open');
  const order=[];
  for(let i=0;i<4;i++){
   const q=result.phaseI.next,source=items.find(a=>a.prompt===q.prompt);
   order.push(q.prompt);
   if(q.prompt===items[0].prompt)options.add(q.options.join());
   const right=q.options.indexOf(source.options[source.correct]);
   result=await call(who,'answer',{questionId:q.id,choice:n?(right+1)%4:right});
  }
  prompts.add(order.join());
  assert.equal(result.resultPoints,n?0:4);
  assert.equal(entries.get('functionalContributionTotals/'+who)?.cents??0,n?0:400);
  assert.equal(result.phaseI.next,null);
 }
 assert.ok(prompts.size>1&&options.size>1);
});

test('atalho e rota direta protegidos, sem nova entrada na Home ou na FB',()=>{
 const category=governancePanels.results.items.find(item=>item.panel==='qualityIndicators');
 assert.equal(category.label,'Qualidade Assistencial');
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
 await assert.rejects(team('comment',{stage:'result',text:'antes',key}),/ANSWER_REQUIRED/);
 await assert.rejects(team('ack',{stage:'result',points:70}),/INPUT_INVALID/);
 await assert.rejects(team('ack',{stage:'result'}),/ANSWER_REQUIRED/);
 const question=(await team('open')).question;
 const responseInput={questionId:question.id,choice:1};
 assert.equal((await team('answer',responseInput)).resultPoints,1);
 assert.equal(writes(),3);
 await team('answer',responseInput);assert.equal(writes(),3);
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
 await call('manager','answer',{questionId:(await call('manager','open')).question.id,choice:0});
 const data=await call('manager','comment',{key,stage:'result',text:'Ideia'});
 await assert.rejects(call('manager','score',{kind:'comment',id:data.comments[0].id,points:40,ruleVersion:1}),/SELF_REVIEW/);
 await call('adm','manager',{uid:null,version:data.version});
 await assert.rejects(call('manager','people'),/FORBIDDEN/);
 entries.delete('functionalScoringRules/satisfaction-result-ack');
 const n=writes();
 await assert.rejects(call('team','answer',{questionId:data.question.id,choice:1}),/SCORING_UNAVAILABLE/);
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

test('Fase I tem cinco alternativas e um único envio, com correção privada e sugestão avaliada até após erro',async()=>{
 const {call,writes,entries}=setup();
 const open=await call('team','open'),q=open.question;
 assert.equal(q.options.length,5);
 for(const key of ['choice','correct','earned','explanation'])assert.equal(Object.hasOwn(q,key),false);
 const attempt={questionId:q.id,choice:0};
 for(const choice of [-1,5,1.5,'1',null,[2]])await assert.rejects(call('team','answer',{...attempt,choice}),/INVALID/);
 await assert.rejects(call('team','answer',{...attempt,questionId:'old'}),/CHANGED/);
 await assert.rejects(call('team','answer',{...attempt,correct:0}),/INVALID/);
 const wrong=await call('team','answer',attempt);
 assert.equal(wrong.resultPoints,0);
 assert.equal(wrong.question.choice,0);assert.equal(wrong.question.correct,1);
 assert.equal(wrong.question.earned,0);
 assert.equal(wrong.question.explanation,'Foi o mais citado.');
 assert.equal(entries.get('functionalContributionTotals/team').cents,125);
 const n=writes();
 assert.deepEqual((await call('team','answer',attempt)).question,wrong.question);
 await assert.rejects(call('team','answer',{...attempt,choice:1}),/ALREADY_ANSWERED/);
 assert.equal(writes(),n);
 assert.equal((await call('team','open')).question.correct,1);
 assert.equal((await call('adm','open')).question.correct,undefined);
 assert.equal((await call('adm','open')).question.choice,undefined);
 const feedback=await call('team','comment',{stage:'result',key,text:'Proponho revisar as orientações.'});
 assert.equal(entries.get('functionalContributionTotals/team').cents,125);
 const proposal=feedback.comments[0];
 assert.equal(proposal.points,undefined);
 const score={kind:'comment',id:proposal.id,points:2.75,ruleVersion:1};
 await assert.rejects(call('other','score',score),/FORBIDDEN/);
 await call('adm','manager',{uid:'manager',version:feedback.version});
 assert.equal((await call('manager','open')).comments[0].canScore,true);
 await call('manager','score',score);
 await call('manager','score',score);
 assert.equal(entries.get('functionalContributionTotals/team').cents,400);
 assert.equal((await call('other','open')).comments[0].points,undefined);
 assert.equal((await call('team','open')).comments[0].points,2.75);
});
test('a nota zero conclui a avaliação da sugestão sem lançar crédito na FK',async()=>{
 const {call,entries}=setup();
 const {question}=await call('team','open');
 await call('team','answer',{questionId:question.id,choice:1});
 const {comments}=await call('team','comment',{stage:'result',key,text:'Outra sugestão.'});
 const score={kind:'comment',id:comments[0].id,points:0,ruleVersion:1};
 const before=structuredClone(entries.get('functionalContributionTotals/team'));
 const credits=()=>Array.from(entries.keys()).filter(k=>k.startsWith('functionalContributionScores/'));
 const ids=credits();
 await assert.rejects(call('adm','score',{...score,points:-1}),/INVALID/);
 const graded=await call('adm','score',score);
 assert.equal(graded.comments[0].points,0);
 assert.equal(graded.comments[0].canScore,false);
 assert.equal((await call('team','open')).comments[0].points,0);
 assert.deepEqual(entries.get('functionalContributionTotals/team'),before);
 assert.deepEqual(credits(),ids);
 await assert.rejects(call('adm','score',{...score,points:1}),/CHANGED/);
});
test('uma nova edição aguarda a gestão publicar cinco alternativas distintas com explicação',async()=>{
 const {call,entries}=setup();
 const row=entries.get('functionalSatisfaction/'+period);
 delete row.phaseQuestion;
 const q={version:1,prompt:'Qual tema ficou em primeiro lugar?',options:['A','B','C','D','E'],correct:1,explanation:'O gráfico aponta B.'};
 assert.equal((await call('team','open')).question,null);
 await assert.rejects(call('team','question',q),/FORBIDDEN/);
 for(const change of [{correct:5},{options:['A','B','C','D']},{options:['a',' A ','C','D','E']},{explanation:'  '}]){
  await assert.rejects(call('adm','question',{...q,...change}),/INVALID/);
 }
 await call('adm','manager',{uid:'manager',version:1});
 const result=await call('manager','question',{...q,version:2});
 assert.equal(result.question.options.length,5);
 assert.equal(result.question.correct,undefined);
 await assert.rejects(call('adm','question',{...q,version:3}),/CHANGED/);
 const answer={questionId:result.question.id,choice:1};
 await call('team','answer',answer);
 await assert.rejects(call('team','answer',{...answer,choice:4}),/ALREADY_ANSWERED/);
 assert.equal(entries.get('functionalContributionTotals/team').cents,225);
});

test('Fase II preconiza uma ação única pela análise, sem receber interações',async()=>{
 const {recommendImprovement}=await import('../../src/modules/satisfacao-cliente/improvement.js');
 const blocks=[{type:'table',rows:[['Indicador','Percentual desfavorável'],['Comunicação','12%'],['Carga de trabalho','41%']]}];
 const result=recommendImprovement(blocks,'pessoas-2026-climate');
 assert.match(result.text,/distribuição da carga de trabalho/);
 assert.match(result.basis,/Prioridade identificada/);
 assert.deepEqual(recommendImprovement(structuredClone(blocks),'pessoas-2026-climate'),result);
 assert.match(recommendImprovement([{type:'p',text:'A maior prevalência foi de sedentarismo.'}],'pessoas-2026-epidemiological').text,/atividade física/);
 assert.match(recommendImprovement([{type:'table',rows:[['Indicador','Meta','Resultado'],['Orientações','95%','80%'],['Espera','90%','85%']]}],'2026-1').text,/comunicação e as orientações/);
 assert.match(recommendImprovement([],'pessoas-2026-stress').basis,/não oferece uma prioridade comparável/);
});

test('O ciclo participativo exige a equipe, a aprovação, a evidência e a liberação manual',async()=>{
 const {entries,call}=await startFour();
 const doc=entries.get('functionalSatisfaction/'+period);
 const first=(await call('team','open')).phaseI.next;
 doc.assessmentGeneration=1;
 doc.masterCycle={completed:0,seen:0,suggestions:0};
 const admin=(op,input={})=>call('adm',op,input);
 await assert.rejects(call('team','answer',{questionId:first.id,choice:0}),/CHANGED/);
 await assert.rejects(admin('add',{text:'sem aprovação',uid:'adm',key}),/CHANGED/);
 const synthesis='A equipe discutiu o principal problema.';
 await assert.rejects(admin('consolidate',{synthesis,version:doc.version}),/CHANGED/);
 for(let n=0;n<4;n++){
  const {next}= (await call('team','open')).phaseI;
  await call('team','answer',{questionId:next.id,choice:0});
 }
 await call('team','comment',{key,text:'Uma sugestão.',stage:'result'});
 const ready=await admin('open');
 assert.equal(ready.cycle.completed,1);
 await assert.rejects(call('team','consolidate',{synthesis,version:ready.version}),/FORBIDDEN/);
 const closed=await admin('consolidate',{synthesis,version:ready.version});
 await assert.rejects(call('team','comment',{key:key.replace('001','002'),text:'Outra',stage:'result'}),/CHANGED/);
 const plan={what:'Ação',why:'Motivo',how:'Teste',cost:'Horas',where:'Local',metric:'Percentual',proof:'Documento',criterion:'Atingir a meta',before:33,goal:40,direction:'up',deadline:'2027-01-31'};
 const approved=await admin('approve',{plan,version:closed.version});
 assert.equal(approved.actions.length,1);
 assert.equal((await call('team','open')).cycle.plan,undefined);
 await assert.rejects(admin('release',{version:approved.version}),/CHANGED/);
 const effect={assessment:'Feito',after:45,done:'Realizado',evidence:'Registro',releaseDate:'2026-12-20'};
 await assert.rejects(admin('evaluate',{effect:{...effect,evidence:''},version:approved.version}),/INVALID/);
 const completed=await admin('evaluate',{effect,version:approved.version});
 await assert.rejects(call('team','ack',{stage:'actions'}),/FORBIDDEN/);
 await admin('release',{version:completed.version});
 const read=await call('team','ack',{stage:'actions'});
 assert.equal(read.actionsPoints,1);
 assert.equal(read.cycle.effect.after,45);
 await call('team','ack',{stage:'actions'});
 assert.equal(entries.get('functionalSatisfaction/'+period).masterCycle.seen,1);
});

test('Compromisso, acertos agregados por questão, nota geral e extra, encerramento, sigilo e ciência única',async()=>{
 const {entries,call,service}=setup();
 const doc=entries.get('functionalSatisfaction/'+period);
 delete doc.phaseQuestion;
 const personalPrompt='O que você fará a partir de hoje para facilitar as pausas?';
 await call('adm','question',{version:1,items,personalPrompt});
 const answer=async(who,hits,n=4)=>{
  let v=await call(who,'open');
  for(let i=0;i<n;i++){
   const q=v.phaseI.next,src=items.find(x=>x.prompt===q.prompt);
   const right=q.options.indexOf(src.options[src.correct]);
   v=await call(who,'answer',{questionId:q.id,choice:i<hits?right:(right+1)%4});
  }
  assert.equal(v.resultPoints,undefined);
  return v;
 };
 const commit=(who,text)=>call(who,'comment',{key,stage:'result',text});
 await answer('team',4);
 await assert.rejects(commit('team','Ok'),/COMMITMENT/);
 const done=await commit('team','Vou revisar pausas com Fulano em 9999-7777 todos os dias.');
 assert.equal(done.resultPoints,4);
 assert.equal(done.cycle.participated,true);
 assert.equal(done.cycle.stats,undefined);
 assert.equal(done.cycle.prompts,undefined);
 await answer('other',0);
 await commit('other','Vou combinar as pausas hoje. meu@email.test');
 const partial=await answer('partial',1,1);
 await assert.rejects(commit('partial','Vou iniciar a revisão agora.'),/REQUIRED/);
 let v=await call('adm','open');
 assert.equal(v.cycle.stats.completed,2);
 assert.equal(v.cycle.stats.started,3);
 assert.equal(v.cycle.stats.total,9);
 assert.equal(v.cycle.stats.hits,5);
 assert.ok(v.cycle.stats.questions.every(q=>q.hits>0&&q.total>=2));
 const award=()=>call('adm','groupGrade',{version:v.version,ruleVersion:1,points:.5});
 await assert.rejects(award(),/CHANGED/);
 await assert.rejects(call('team','closePhase',{version:v.version}),/FORBIDDEN/);
 await assert.rejects(call('adm','consolidate',{version:v.version,synthesis:'manual'}),/CHANGED/);
 let sent;
 const ai={model:{enabled:true,generate:async payload=>{
  sent=payload;
  return {data:{compromissos:'Pausas na rotina.',leitura:'Acertos distribuídos.',acompanhamento:'Conferir registros.'}};
 }},budget:{reserve:async()=>true,settle:async()=>{}}};
 v=await service(user('adm'),'satisfaction.closePhase',{period,version:v.version},ai);
 assert.equal(v.cycle.analysisSource,'central');
 assert.match(v.cycle.actionOne,/2 pessoas/);
 assert.equal(sent.kind,'phaseClosure');
 assert.doesNotMatch(JSON.stringify(sent),/Fulano|9999|email|@|Nome |Vou |uid|questionId/);
 assert.equal(sent.context.participacao.topics[0].count,2);
 const pending=await call('other','open');
 assert.equal(pending.cycle.synthesis,undefined);
 assert.equal(pending.cycle.actionOne,undefined);
 await assert.rejects(call('partial','answer',{choice:0,questionId:partial.phaseI.next.id}),/CHANGED/);
 await assert.rejects(commit('other','Outro comentário sobre a questão.'),/CHANGED/);
 await assert.rejects(call('team','groupGrade',{version:v.version,ruleVersion:1,points:10}),/FORBIDDEN/);
 await assert.rejects(call('adm','groupGrade',{version:v.version,ruleVersion:2,points:.5}),/CHANGED/);
 v=await award();
 assert.equal(v.cycle.grade.count,2);
 await assert.rejects(award(),/CHANGED/);
 const score=id=>entries.get('functionalContributionTotals/'+id).cents;
 assert.equal(score('team'),575);
 assert.equal(score('other'),50);
 assert.equal(score('partial'),100);
 v=await call('adm','score',{kind:'comment',ruleVersion:1,points:.25,id:v.comments[1].id});
 assert.equal(score('other'),75);
 const plan={extra:'Rever pausas',outcome:'',deadline:'2027-04-15'};
 v=await call('adm','saveImprovements',{version:v.version,...plan});
 assert.equal(v.cycle.deadline,plan.deadline);
 await assert.rejects(call('adm','finalize',{version:v.version,...plan}),/OUTCOME/);
 await assert.rejects(call('team','ack',{stage:'actions'}),/FORBIDDEN/);
 v=await call('adm','finalize',{version:v.version,...plan,outcome:'Pausas registradas.'});
 await assert.rejects(call('adm','saveImprovements',{version:v.version,...plan}),/CHANGED/);
 assert.equal((await call('team','open')).cycle.outcome,'Pausas registradas.');
 for(let i=0;i<2;i++)await call('team','ack',{stage:'actions'});
 assert.equal(score('team'),675);
});

for(const target of [...otherIndicators.map(([id])=>indicatorPeriodKey(2026,1,id)),
 'pessoas-2026-epidemiological','pessoas-2026-climate','pessoas-2026-stress'])test('Fase I · quatro créditos de 1 ponto · '+target,async()=>{
 const {entries,service,advance}=await startFour();
 advance('2027-01-05T12:00:00Z');
 entries.set('functionalIndicatorPlanning/control',{enabled:true,version:1});
 for(const name of ['functionalSatisfaction/','functionalSatisfactionReports/']){
  entries.set(name+target,{...entries.get(name+period),period:target});
 }
 const send=(op,data={})=>service(user('team'),'satisfaction.'+op,{period:target,...data});
 let result=await send('open');
 assert.equal(result.pointsPerCorrect,1);
 for(let i=0;i<4;i++){
  const q=result.phaseI.next,source=items.find(a=>a.prompt===q.prompt);
  result=await send('answer',{questionId:q.id,choice:q.options.indexOf(source.options[source.correct])});
  assert.equal(result.phaseI.feedback[i].earned,1);
  assert.equal(entries.get('functionalContributionTotals/team').cents,125+100*(i+1));
 }
 assert.equal(result.resultPoints,4);
});
