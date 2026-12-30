import test from 'node:test';
import assert from 'node:assert/strict';

import {peopleIndicators,quarterlyIndicators,periodKey} from '../src/quarterly-catalog.js';
import {quarterlyRequest} from '../worker-fi-control/quarterly-indicators.js';
import {compareSeries} from '../worker-fi-control/quality-report.js';
import {assessmentView} from '../worker-fi-control/indicator-question.js';
import {createOpenAIProvider} from '../worker-fi-control/ai-provider.js';
const plans='functionalIndicatorPlanning';
const file={ext:'csv',content:'YWJj'};
const raw={valid:true,collection:'Em 2026',target:'Sem meta definida',evidence:'Leitura da base completa.',
 charts:[{title:'Cobertura',unit:'%',base:'Equipe ativa',rows:[{label:'Realizado',value:80,count:40},{label:'Pendente',value:20}]},
 {title:'Ações',unit:'ações',base:'Plano',rows:[{label:'Realizadas',value:4},{label:'Pendentes',value:1}]}]};
const review={themes:['Cobertura'],efficacy:'Faltam evidências.',result:'80%',comparison:'Sem outra coleta.',criterion:'Impacto',priority:'Conferir o processo.',diagnosis:'Faltam registros.',personalPrompt:'Como participar?',
 problems:[{name:'Pendências',process:'Registro incompleto?',check:'O que falta?',action:'Verificar a base.'}],
 items:Array.from({length:4},(_,i)=>({topic:0,prompt:'Qual o valor '+i+'?',options:['1','2','3','4'],correct:i,explanation:'No gráfico, 80%.'}))};
function checkQuestions(prompt){
 const objectives=['Reconhecer no gráfico','Interpretar o resultado','Identificar o que a análise recomenda investigar','Escolher como acompanhar a melhoria proposta'];
 let last=-1;
 for(const objective of objectives){
  const i=prompt.indexOf(objective);
  assert.ok(i>last,objective);
  last=i;
 }
 assert.match(prompt,/valor exato do gráfico/);
 assert.match(prompt,/sugestão para a equipe/);
}
test('Satisfação e períodos usam os quatro objetivos antes do embaralhamento',async()=>{
 for(const kind of ['customer','quarter','period']){
  let instructions;
  const provider=createOpenAIProvider({apiKey:'example',fetchImpl:async(_,options)=>{
   instructions=JSON.parse(options.body).instructions;
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(review)}]}]});
  }});
  await provider.generate({kind,period:'2026-1',context:{}});
  checkQuestions(instructions);
 }
});
const instructions=new Set();
const uploads=[...peopleIndicators,...quarterlyIndicators.filter(i=>['others','strategy','rops'].includes(i.family))];
for(const item of uploads)test(item.id+' · arquivo, rascunho, ativação e questões',async()=>{
 const docs=new Map([[plans+'/control',{enabled:true,version:1}]]);
 const fk={get:async(c,k)=>docs.get(c+'/'+k),getMany:async keys=>keys.map(k=>docs.get(k.join('/'))||null),transaction:fn=>fn(fk),set:(c,k,v)=>docs.set(c+'/'+k,v),create:(c,k,v)=>fk.set(c,k,v)};
 const period=periodKey(item,2026,1);
 const ai={model:createOpenAIProvider({apiKey:'example',fetchImpl:async(_,opts)=>{
  const body=JSON.parse(opts.body);
  const extract=body.input instanceof Array;
  if(!extract){checkQuestions(body.instructions);instructions.add(body.instructions);}
  if(item.family==='rops'){
   const {getRopIndicator}=await import('../src/rop-indicator-catalog.js');
   const {definition}=getRopIndicator(item.id);
   for(const text of [item.title,definition.numerator,definition.denominator,definition.note])assert.ok(body.instructions.includes(text));
  }
  assert.equal(body.text.format.name,extract?'quality_file':'quality_review');
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(extract?raw:review)}]}]});
 }}),budget:{reserve:()=>true,settle:()=>{}}};
 const call=(op,input,admin=true,year=2027)=>quarterlyRequest({actor:{uid:'admin'},admin,action:'satisfaction.quarter.'+op,input:{period,...input},ai,plans,fk,clock:()=>Date.UTC(year,0,2),guard:{assertOpen:async()=>{}}});
 await assert.rejects(call('draft',{version:0,file},false),/FORBIDDEN/);
 await assert.rejects(call('draft',{version:0,values:[1,2,3]}),/INVALID/);
 let firstFile=file;
 if(item.family==='rops'&&item.id==='relatorios-trimestrais'){
  await assert.rejects(call('draft',{version:0,file}),/INVALID/);
  const {fields}=await import('../src/rop-safety-template.js');
  const data=Object.fromEntries(Object.keys(fields).map(k=>[k,'']));
  Object.assign(data,{name0:'Cobertura',a0:'80%',goal0:'90%'});
  await call('safety',{version:0,data});
  firstFile={safetyVersion:1};
 }
 const {draft}=await call('draft',{version:0,file:firstFile});
 if(firstFile.safetyVersion){
  const before=JSON.stringify([...docs]);
  const {simulation}=await call('draft',{version:1,file:{...firstFile,previewOnly:true}});
  assert.equal(simulation.items.length,4);
  assert.equal(JSON.stringify([...docs]),before);
 }
 assert.equal(draft.published,false);
 assert.equal(draft.blocks.find(b=>b.series).rows[0].display,firstFile.safetyVersion?'80 %':'n=40 · 80 %');
 assert.ok(draft.preview.some(b=>b.layout==='causes'));
 assert.equal(draft.preview.filter(b=>b.type==='bars').length,firstFile.safetyVersion?1:2);
 assert.equal(docs.has('functionalSatisfaction/'+period),false);
 await assert.rejects(call('toggle',{version:1,enabled:true},true,item.family==='people'?2025:2026),/INVALID/);
 await call('toggle',{version:1,enabled:true});
 const row=docs.get('functionalSatisfaction/'+period);
 const view=assessmentView(row,'user',null);
 assert.equal(view.total,4);
 assert.equal(view.next.correct,undefined);
 assert.equal(row.masterCycle.personalPrompt,review.personalPrompt);
 await assert.rejects(call('draft',{version:2,file:firstFile}),/CHANGED/);
 if(item.family==='rops'){
  const second=periodKey(item,2026,2);
  const invoke=(op,input,admin=false)=>quarterlyRequest({actor:{uid:admin?'admin':'manager'},admin,
   action:'satisfaction.quarter.'+op,input,ai,plans,fk,clock:()=>Date.UTC(2027,0,2),guard:{assertOpen:async()=>{}},
   member:async uid=>({uid,name:'Gestor'})});
  await invoke('assign',{period:second,uid:'manager',version:0},true);
  const permissions=await invoke('list',{id:item.id,year:2026});
  assert.deepEqual(permissions.allowed,[2]);
  assert.deepEqual(permissions.available,[period]);
  await assert.rejects(invoke('inspect',{period}),/FORBIDDEN/);
  let secondFile=file;
  if(item.id==='relatorios-trimestrais'){
   const {fields}=await import('../src/rop-safety-template.js');
   const data=Object.fromEntries(Object.keys(fields).map(k=>[k,'']));
   Object.assign(data,{name0:'Cobertura',a0:'80%',goal0:'90%'});
   await invoke('safety',{period:second,version:0,data});
   secondFile={safetyVersion:1};
   await assert.rejects(invoke('draft',{period:second,version:0,file:{safetyVersion:2}}),/CHANGED/);
  }
  const next=await invoke('draft',{period:second,version:0,file:secondFile});
  assert.ok(next.draft.preview.some(b=>b.text==='1º trimestre de 2026'));
  assert.ok(next.draft.preview.some(b=>b.text==='2º trimestre de 2026'));
  await invoke('toggle',{period:second,version:1,enabled:true});
  assert.equal(docs.get('functionalSatisfaction/'+second).manager.uid,'manager');
  assert.deepEqual((await invoke('list',{id:item.id,year:2026})).available,[period,second]);
 }

});
test('Instruções específicas dos quatro grupos e comparação de bases equivalentes',()=>{
 assert.equal(instructions.size,43);
 const bar={series:'Cobertura',unit:'%',text:'Cobertura',base:'Equipe',scale:100,rows:[{label:'Sim',value:72,display:'72 %'}]};
 const old={...bar,series:'Cobertura — 2025',rows:[{label:'Sim',value:65,display:'65 %'}]};
 assert.match(compareSeries([bar],[old],'2026','2025')[0].rows[1].display,/\+7 p\.p\./);
 assert.deepEqual(compareSeries([bar],[{...old,base:'Pacientes'}],'2026','2025'),[]);
});

test('Ação 1 considera somente as quatro respostas de cada concluinte e exclui as notas da gestão',async()=>{
 const {completedAccuracy,participationStats,startClosure}=await import('../worker-fi-control/indicator-engagement.js');
 const {assessmentFor}=await import('../worker-fi-control/indicator-question.js');
 const row={period:'2026-1',revision:'r',phaseQuestion:{revision:'r',items:review.items},
  comments:['a','b'].map(uid=>({uid,text:'Vou verificar as orientações amanhã.',stage:'result',points:10})),
  masterCycle:{completed:2,started:3,stats:Array.from({length:4},()=>({hits:3,total:3}))}};
 const records=['a','b'].map((uid,j)=>({uid,period:row.period,result:{at:1},answers:assessmentFor(row,uid).map((q,i)=>({questionId:q.id,choice:i<3-j?q.correct:(q.correct+1)%4}))}));
 await completedAccuracy({getMany:async keys=>{assert.equal(keys.length,2);return records;}},row,'receipts',(_,uid)=>uid);
 startClosure(row,Date.now(),'admin');
 const s=participationStats(row);
 assert.equal(s.hits,5);assert.equal(s.total,8);assert.equal(s.percent,62.5);
 assert.match(row.masterCycle.actionOne,/62,5%/);
 assert.match(row.masterCycle.actionOne,/2,5 acertos em 4/);
 assert.match(row.masterCycle.actionOne,/explicar e confirmar o entendimento/);
 assert.doesNotMatch(row.masterCycle.synthesis,/62,5%/);
});

for(const item of quarterlyIndicators.filter(i=>i.family==='qmentum'))test(item.id+' · análise de medições sem arquivo',async()=>{
 const period=periodKey(item,2026,1);
 const docs=new Map([[plans+'/control',{enabled:true,version:1}]]);
 const fk={getMany:async keys=>keys.map(k=>docs.get(k.join('/'))||null),transaction:fn=>fn(fk),set:(c,k,v)=>docs.set(c+'/'+k,v),create:(c,k,v)=>fk.set(c,k,v)};
 const ai={model:createOpenAIProvider({apiKey:'test',fetchImpl:async(_,opts)=>{
  const body=JSON.parse(opts.body);
  assert.equal(body.text.format.name,'quality_review');
  assert.equal(typeof body.input,'string');
  assert.ok(body.instructions.includes(item.title));
  assert.ok(!body.instructions.includes('undefined'));
  checkQuestions(body.instructions);
  assert.match(body.instructions,/Não tire a média/);
  assert.deepEqual(JSON.parse(body.input).snapshot.results.map(r=>r.value),[80,null,0,40,null]);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(review)}]}]});
 }}),budget:{reserve:()=>true,settle:()=>{}}};
 const run=(op,input)=>quarterlyRequest({actor:{uid:'admin'},admin:true,action:'satisfaction.quarter.'+op,input:{period,...input},ai,plans,fk,clock:()=>Date.UTC(2027,0,2),guard:{assertOpen:async()=>{}}});
 await assert.rejects(run('draft',{version:0,file}),/INVALID/);
 const {draft}=await run('draft',{version:0,values:[80,null,0,40,null]});
 assert.equal(draft.items.length,4);
 assert.deepEqual(draft.preview.find(b=>b.type==='bars').rows.map(r=>r.value),[80,null,0]);
 assert.ok(draft.preview.some(b=>b.type==='action-one'));
 assert.ok(draft.preview.some(b=>b.layout==='causes'));
 await run('toggle',{version:1,enabled:true});
 assert.ok(docs.get('functionalSatisfaction/'+period).quality);
});

test('Fase II · análise, compromissos e aproveitamento nos cinco grupos',async()=>{
 const {clinicalQuality,analyzeClosure,engagementView}=await import('../worker-fi-control/indicator-engagement.js');
 const groups=new Set();
 for(const item of [...peopleIndicators,...quarterlyIndicators]){
  const row={period:periodKey(item,2026,1),phaseQuestion:{items:review.items},
   masterCycle:{closedAt:Date.parse('2026-12-21T01:30:00Z'),personalPrompt:'Como contribuir?',started:3,completed:2,completedStats:[2,1,1,1].map(hits=>({hits,total:2}))},
   comments:['privado1','privado2'].map(uid=>({uid,stage:'result',points:9,text:'Vou verificar a escala com PessoaTeste.'}))};
  assert.ok(clinicalQuality(row),row.period);
  if(groups.has(item.family))continue;
  groups.add(item.family);
  const step={acao:'Revisar as rotinas.',prazoDias:15,resultadoEsperado:'Mais registros completos.'};
  let payload;
  const model=createOpenAIProvider({apiKey:'example',fetchImpl:async(_,options)=>{
   payload=JSON.parse(options.body);
   const text=JSON.stringify({compromissos:'Temas',leitura:'Resultados',acompanhamento:'Proposta',acoes:[step]});
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]});
  }});
  const ai={model,budget:{reserve:async()=>true,settle:async()=>{}}};
  const blocks=[{layout:'identity',rows:[['Indicador',item.title]]},{type:'p',text:'Prioridade observada'}];
  const result=await analyzeClosure(ai,'adm',row,blocks);
  assert.equal(result.synthesis,'Resultados\n\nProposta');
  assert.equal(result.extra,'1. Até 04/01/2027 · Revisar as rotinas.');
  assert.equal(result.expected,'1. Mais registros completos.');
  assert.equal(result.outcome,undefined);
  assert.ok(payload.text.format.schema.required.includes('acoes'));
  assert.match(payload.instructions,/prazoDias/);
  const draft={...row,masterCycle:{...row.masterCycle,...result}};
  assert.equal(engagementView(draft,true).suggestedPlan,true);
  assert.equal(engagementView(draft,false).extra,undefined);
  assert.equal(engagementView(draft,false).expected,undefined);
  assert.equal(engagementView(draft,false).suggestedPlan,undefined);
  assert.equal((await analyzeClosure(ai,'adm',draft,blocks)).extra,undefined);
  step.prazoDias=91;
  assert.equal(await analyzeClosure(ai,'adm',row,blocks),null);
  assert.equal(result.actionOne,'2 pessoas concluíram a Fase I. Média de 2,5 acertos em 4 (62,5%). Temas');
  assert.match(payload.instructions,/até 260 caracteres/);
  assert.equal(payload.instructions,engagementView(row,true).prompts[1]);
  assert.match(payload.instructions,/Ação II/);
  assert.doesNotMatch(payload.input,/PessoaTeste|privado|Vou verificar/);
  const c=JSON.parse(payload.input).snapshot;
  assert.equal(c.grupo,item.family);
  assert.equal(c.fechamentoEquipe.mediaAcertosEmQuatro,2.5);
  assert.equal(c.fechamentoEquipe.aproveitamentoPercentual,62.5);
  assert.equal(c.fechamentoEquipe.participacoesIncompletas,1);
  assert.deepEqual(c.participacao.questions.map(q=>q.percent),[100,50,50,50]);
  assert.equal(c.participacao.topics[0].count,2);
  assert.deepEqual(c.leituraCritica,['Prioridade observada']);
 }
 assert.deepEqual([...groups].sort(),['others','people','qmentum','rops','strategy']);
});

import {balancedTopics} from '../worker-fi-control/ai-provider.js';
test('Fase I · distribui quatro questões sem exigir temas fictícios',()=>{
 const check=(themes,ids)=>balancedTopics({themes,items:ids.map(topic=>({topic}))});
 const topics=['Comunicação','Equipamentos','Espera','Medicamentos'];
 for(const [n,ids] of [[1,[0,0,0,0]],[2,[0,1,0,1]],[3,[0,1,2,0]],[4,[0,1,2,3]]])assert.equal(check(topics.slice(0,n),ids),true);
 assert.equal(check(topics.slice(0,3),[0,0,0,2]),false);
 assert.equal(check(['Comunicação',' comunicacao '],[0,1,0,1]),false);
 assert.equal(check(topics,[1,2,3,0]),false);
 assert.equal(check(topics,[0,1,2,4]),false);
});
