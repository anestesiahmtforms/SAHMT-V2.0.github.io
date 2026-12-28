import test from 'node:test';
import assert from 'node:assert/strict';
import {graRequest} from '../worker-fi-control/gra.js';
import {graFocus} from '../worker-fi-control/gra-prompts.js';
import {OCCURRENCE_FORMS} from '../src/occurrence-schema.js';
test('cada tema usa seu foco na triagem e nas duas fases',async()=>{
 assert.equal(new Set(Object.values(graFocus)).size,OCCURRENCE_FORMS.length);
 for(const {id} of OCCURRENCE_FORMS){
  const {store,run,publish,calls}=fixture();
  assert.ok(graFocus[id]);
  for(const key of ['r','s','other']){
   const row=store.get('occurrenceFollowups',key);
   store.set('occurrenceFollowups',key,{...row,formId:key==='other'?(id==='F03'?'F10':'F03'):id});
  }
  await run('prepare');await publish();await run('close');
  assert.deepEqual(calls.map(c=>[c.kind,c.formId]),['graRank','graStart','graClose'].map(k=>[k,id]));
 }
});
import {contributionActivitySource} from '../src/scoring-activity-links.js';
function fixture(){
 const db=new Map();
 const store={delete:()=>assert.fail('FI não pode excluir documentos na FK'),get:(c,id)=>structuredClone(db.get(c+'/'+id)),getMany:keys=>keys.map(k=>store.get(...k)),
  set:(c,id,v)=>db.set(c+'/'+id,structuredClone(v)),create:(c,id,v)=>{assert.equal(store.get(c,id),undefined);store.set(c,id,v);},
  transaction:fn=>fn(store),list:c=>[...db].filter(([k])=>k.startsWith(c+'/')).map(([,v])=>v)};
 for(const uid of ['admin','a','b','c'])store.set('users',uid,{uid,email:uid+'@test.net',access:true,active:true,displayName:'Membro '+uid});
 for(const [i,id] of ['r','s','t','legacy','other'].entries()){
  store.set('occurrenceFollowups',id,{id,origin:'app',formId:id==='other'?'F03':'F10',sequence:i+1,occurredOn:'2026-05-02',
   createdAt:Date.parse(id==='t'?'2027-01-01T04:00Z':'2027-01-01T02:00Z'),description:'Atraso na passagem de turno teste@test.net'});
  store.set('occurrenceAnalysisCards',id,{analysisStarted:id==='legacy'});
 }
 const calls=[];
 const response={graRank:{grupos:[{tema:'Passagem de turno',motivo:'Dois relatos',indices:[0,1]}]},
  graStart:{analise:'Análise',opcoes:['Conferir','Registrar','Revisar'],compromisso:'Como vai conferir?'},
  graClose:{analise:'Revisão',acao1:'Compromissos',acao2:'Plano',esperado:'Conferências'}};
 const ai={model:{enabled:true,generate:v=>{calls.push(v);return {data:response[v.kind]};}},budget:{reserve:()=>1,settle:async()=>{}}};
 const run=(action,params={},uid='admin')=>graRequest({action:'gra.'+action,input:{id:'r',...params},
  actor:{uid,email:uid+'@test.net',profile:{role:uid==='admin'?'administrador_app':''}},fc:store,fk:store,
  guard:{assertOpen(){},recheck(){}},ai,now:()=>Date.parse('2027-01-01T12:00Z')});
 const publish=async()=>{const ids=['r','s'];await run('publish',{ids,...await run('generate',{ids})});};
 return {store,run,publish,calls,response};
}
test('triagem por mês de registro em Brasília, sem duplicar ou incluir ciclos em andamento',async()=>{
 const {run,publish,calls,response}=fixture();
 const batch=await run('prepare');
 assert.equal(batch.period,'2026-12');
 assert.deepEqual(batch.groups[0].items.map(i=>i.id),['r','s']);
 assert.ok(!JSON.stringify(calls).includes('teste@test.net'));
 response.graRank.grupos[0].indices=[0,0];
 await assert.rejects(run('prepare'));
 await assert.rejects(run('generate',{ids:['r','t']}));
 await assert.rejects(run('generate',{ids:['r','other']}));
 const {periods}=await run('status',{ids:['r','t','legacy'],includePeriods:true},'b');
 assert.deepEqual(periods.map(p=>p.period),['2026-12','2027-01','2026-12']);
 await assert.rejects(run('prepare',{},'a'));
 await publish();
 await assert.rejects(publish());
 assert.equal((await run('status',{ids:['r','s']},'b')).items.length,1);
});
test('voto único, desempate pela primeira empatada, análise integral, notas, ciência e extrato',async()=>{
 const {run,store,publish,calls}=fixture();await publish();
 await assert.rejects(run('vote',{choice:1,text:''},'c'));
 await run('vote',{choice:2,text:'Vou revisar a passagem.'},'a');
 await assert.rejects(run('vote',{choice:0,text:'Repetição'},'a'));
 await run('vote',{choice:1,text:'Vou conferir o registro.'},'b');
 await assert.rejects(run('close',{},'a'));
 await run('close');
 const c=await run('open');
 assert.equal(c.deadline,'2027-04-01');
 assert.equal(c.votes.winner,1);
 assert.equal(calls.at(-1).context.respostas.length,2);
 assert.ok(!JSON.stringify(calls).includes('Membro'));
 await assert.rejects(run('vote',{choice:0,text:'Atraso'},'c'));
 await run('grade',{target:'a',cents:50});await run('grade',{target:'group',cents:75});
 assert.equal(store.get('functionalContributionTotals','b').cents,175);
 assert.equal((await run('open',{},'a')).result,undefined);
 await assert.rejects(run('ack',{},'a'));
 await run('finalize',{version:1,acao2:'Revisar',esperado:'Mais registros',observado:'Feito'});
 await run('ack',{},'a');await assert.rejects(run('ack',{},'a'));
 assert.equal(store.get('functionalContributionTotals','a').cents,250);
 assert.equal((await run('open',{},'b')).responses,undefined);
 for(const score of store.list('functionalContributionScores'))assert.equal(contributionActivitySource('CONTRIBUTION',score.title),'OCCURRENCE_ANALYSIS');
});
test('falha da IA preserva encerramento e permite retomar sem inventar votos',async()=>{
 const {run,publish,response}=fixture();await publish();
 const original=response.graClose;response.graClose=null;
 await assert.rejects(run('close'));
 assert.ok((await run('open')).closedAt);
 response.graClose=original;await run('close');
 assert.equal((await run('open')).votes.winner,-1);
});

test('contratos de IA para triagem, preparação e fechamento sem armazenamento',async()=>{
 const {createOpenAIProvider}=await import('../worker-fi-control/ai-provider.js');
 for(const kind of ['graRank','graStart','graClose']){
  let sent;
  const model=createOpenAIProvider({apiKey:'fake',fetchImpl:async(url,options)=>{
   sent=JSON.parse(options.body);
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'}]}]});
  }});
  await model.generate({kind,period:'2026-12',context:{relatos:[]}});
  assert.equal(sent.store,false);
  assert.equal(sent.text.format.name,kind);
  assert.ok(sent.instructions.includes('evidências'));
  if(kind==='graStart')assert.equal(sent.text.format.schema.properties.opcoes.maxItems,3);
 }
});

import {graMonthStatus} from '../src/gra-month.js';
test('prazo da pasta mensal, corte no dia 15 e conclusão independente de ciência',()=>{
 const rows=[{analysisClosed:true,acknowledged:false},{analysisClosed:false}];
 for(const [today,color] of [['2026-11-30','neutral'],['2026-12-01','green'],['2026-12-15','green'],['2026-12-16','yellow'],['2026-12-31','yellow'],['2027-01-01','red']]){
  const state=graMonthStatus('2026-11',rows,today);
  assert.equal(state.deadline,'2026-12-31');assert.equal(state.color,color);
 }
 assert.equal(graMonthStatus('2026-12',rows).deadline,'2027-01-31');
 assert.equal(graMonthStatus('2028-01',rows).deadline,'2028-02-29');
 assert.equal(graMonthStatus('2027-01',rows).deadline,'2027-02-28');
 assert.equal(graMonthStatus('2026-11',rows.slice(0,1),'2027-01-01').color,'blue');
});

test('a preparação de incidentes usa a consulta real da FC com igualdade por formulário',async()=>{
 const {createFiStore,FI_PROJECTS}=await import('../worker-fi-control/store.js');
 const {contributionCollections}=await import('../worker-fi-control/contributions.js');
 const {encodeFields}=await import('../worker-training/firestore.js');
 const {store,run,response,calls}=fixture();
 const records=['i1','i2','i3'].map((id,i)=>{
  const row={id,origin:'app',formId:'F03',sequence:i+1,createdAt:Date.parse('2026-11-10T15:00Z'),description:'Relato fictício'};
  store.set('occurrenceFollowups',id,row);
  store.set('occurrenceAnalysisCards',id,{analysisStarted:false});
  return {document:{name:'projects/'+FI_PROJECTS.FC+'/databases/(default)/documents/occurrenceFollowups/'+id,fields:encodeFields(row)}};
 });
 let sent;
 store.list=createFiStore({projectId:FI_PROJECTS.FC,allowedCollections:contributionCollections.FC,readOnly:true,
  getAccessToken:async()=>'test',fetchImpl:async(url,options)=>{
   sent=JSON.parse(options.body).structuredQuery;
   return Response.json(records);
  }}).list;
 response.graRank.grupos[0].indices=[0,1,2];
 const batch=await run('prepare',{id:'i3'});
 assert.deepEqual(sent.where.fieldFilter,{field:{fieldPath:'formId'},op:'EQUAL',value:{stringValue:'F03'}});
 assert.equal(batch.period,'2026-11');
 assert.equal(calls[0].context.relatos.length,3);
 assert.equal(batch.groups[0].items.length,3);
});

test('liberação em bloco preserva protocolo conjunto, separa o individual e impede lançamentos parciais',async()=>{
 const {store,run}=fixture();
 store.set('occurrenceFollowups','u',{...store.get('occurrenceFollowups','r'),id:'u',sequence:9});
 store.set('occurrenceAnalysisCards','u',{analysisStarted:false});
 const parts=[];
 for(const ids of [['s','r'],['u']])parts.push({ids,...await run('generate',{id:ids[0],ids})});
 const batch={parts,period:'2026-12'};
 await assert.rejects(run('publishMonth',batch,'a'));
 await assert.rejects(run('publishMonth',{...batch,parts:parts.slice(0,1)}));
 await assert.rejects(run('publishMonth',{...batch,parts:[parts[0],parts[0]]}));
 await assert.rejects(run('publishMonth',{...batch,parts:[parts[0],{...parts[1],revision:'stale'}]}));
 assert.equal(store.list('functionalGraCycles').length,0);
 assert.equal(store.list('functionalGraLinks').length,0);
 assert.equal((await run('publishMonth',batch)).count,2);
 const status=await run('status',{ids:['r','s','u']},'b');
 assert.equal(status.items.length,2);
 assert.equal(store.get('functionalGraLinks','r').id,'s');
 assert.equal(store.get('functionalGraLinks','u').id,'u');
 assert.ok(!store.get('functionalGraLinks','legacy'));
 await assert.rejects(run('publishMonth',batch));
 assert.equal(store.list('functionalContributionScores').length,0);
});

test('rascunho só da gestão, versões concorrentes, edição parcial, publicação e retirada do rascunho',async()=>{
 const {run,store,response,calls}=fixture();
 const ref={period:'2026-12'};
 assert.equal((await run('draftRead',ref)).version,0);
 await run('generate',{ids:['r'],persist:true});
 const one=await run('draftRead',ref);
 assert.equal(one.parts.length,1);
 response.graRank.grupos[0].indices=[0];
 assert.deepEqual((await run('prepare',{id:'s'})).groups[0].items.map(i=>i.id),['s']);
 await assert.rejects(run('draftRead',ref,'a'));
 await assert.rejects(run('generate',{ids:['r'],persist:true}));
 assert.deepEqual(calls.map(c=>c.kind),['graStart']);
 await run('generate',{id:'s',ids:['s'],persist:true});
 const saved=await run('draftRead',ref);
 assert.equal(saved.parts.length,2);
 assert.equal(saved.version,2);
 assert.equal(store.list('functionalGraLinks').length,0);
 saved.parts[0].analise='';
 const blank={...saved,...ref};
 await assert.rejects(run('draftSave',blank,'a'));
 const {version}=await run('draftSave',blank);
 await assert.rejects(run('draftSave',blank),{code:'FI_ACTION_CHANGED'});
 assert.equal((await run('draftRead',ref)).parts[0].analise,'');
 await assert.rejects(run('publishMonth',{...blank,version}));
 saved.parts[0].analise='Texto revisado';
 const final=await run('draftSave',{...blank,version});
 await assert.rejects(run('publishMonth',{...blank,version}));
 await run('publishMonth',{...blank,...final});
 assert.equal((await run('open')).analise,'Texto revisado');
 const after=await run('draftRead',ref);
 assert.equal(after.parts.length,0);
 assert.equal(after.version,final.version+1);
 assert.equal(store.list('functionalGraCycles').length,2);
 assert.equal(store.list('functionalGraLinks').length,2);
 await assert.rejects(run('draftSave',{...blank,...final}));
 assert.equal(store.list('functionalContributionScores').length,0);
});
