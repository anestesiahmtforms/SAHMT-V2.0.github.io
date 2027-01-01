import test from 'node:test';
import assert from 'node:assert/strict';
import {graRequest} from '../worker-fi-control/gra.js';
import {graFocus} from '../worker-fi-control/gra-prompts.js';
import {graMonthPath,graFormPath,graPathOpen,graHasMonths} from '../src/gra-folders.js';
import {graLayout,protectedField} from '../src/gra-event-layout.js';
import {OCCURRENCE_FORMS,occurrenceOrderedInputFields} from '../src/occurrence-schema.js';
test('cada tema usa seu foco na triagem e nas duas fases',async()=>{
 assert.equal(new Set(Object.values(graFocus)).size,OCCURRENCE_FORMS.length);
 for(const {id} of OCCURRENCE_FORMS){
  const {store,run,publish,calls}=fixture();
  assert.ok(graFocus[id]);
  const form=OCCURRENCE_FORMS.find(f=>f.id===id);
  const layout=graLayout(id);
  assert.deepEqual(layout.filter(f=>f.id!=='author').map(f=>[f.id,f.label]),occurrenceOrderedInputFields(form).map(f=>[f.id,f.label]));
  assert.deepEqual(layout.filter(f=>f.factor).map(f=>f.id),form.actionFollowup?.factors.map(f=>f.id)||[]);
  for(const key of ['r','s','other']){
   const row=store.get('occurrenceFollowups',key);
   store.set('occurrenceFollowups',key,{...row,formId:key==='other'?(id==='F03'?'F10':'F03'):id});
  }
  await run('prepare');await publish();await run('close');
  assert.deepEqual(calls[1].context.estrutura.map(f=>f.id),layout.filter(f=>!protectedField(f)&&!f.fixedValue).map(f=>f.id));
  assert.equal((await run('open')).formId,id);
  assert.deepEqual(calls.map(c=>[c.kind,c.formId]),['graRank','graStart','graClose'].map(k=>[k,id]));
 }
});
import {contributionActivitySource} from '../src/scoring-activity-links.js';
function fixture(active=true,clock=()=>Date.parse('2027-01-01T12:00Z')){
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
 if(active)store.set('runtimePolicy','graFolders',{version:1,disabled:[],months:OCCURRENCE_FORMS.map(f=>graMonthPath(f.id,'2026-12'))});
 const calls=[];
 const response={graRank:{grupos:[{tema:'Passagem de turno',motivo:'Dois relatos',indices:[0,1]}]},
  graStart:{analise:'Análise',opcoes:['Conferir','Registrar','Revisar'],compromisso:'Como vai conferir?'},
  graClose:{analise:'Revisão',acao1:'Compromissos',acao2:'Plano',esperado:'Conferências'}};
 const ai={model:{enabled:true,generate:v=>{calls.push(v);return {data:response[v.kind]};}},budget:{reserve:()=>1,settle:async()=>{}}};
 const run=(action,params={},uid='admin',participantOnly=false)=>graRequest({action:'gra.'+action,input:{id:'r',...params},
  actor:{uid,participantOnly,email:uid+'@test.net',profile:{role:uid==='admin'?'administrador_app':''}},fc:store,fk:store,graReports:store,
  guard:{assertOpen(){},recheck(){}},ai,now:clock});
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
 assert.deepEqual(periods.map(p=>p.period),['2026-12','2026-12']);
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
  await model.generate({kind,period:'2026-12',context:{relatos:[],estrutura:[{id:'immediateAction',reformular:true},{id:'incidentType',reformular:false}]}});
  assert.equal(sent.store,false);
  assert.equal(sent.text.format.name,kind);
  assert.ok(sent.instructions.includes('evidências'));
  if(kind==='graStart'){
   assert.equal(sent.text.format.schema.properties.opcoes.maxItems,3);
   assert.deepEqual(sent.text.format.schema.properties.campos.required,['immediateAction']);
   assert.match(sent.instructions,/resumo crítico integrado/);
  }
 }
});

import {graMonthStatus,graPresentationEntries} from '../src/gra-month.js';
test('o banner mantém uma linha por análise, todos os originais e as ocorrências independentes',()=>{
 const rows=['g','f','e','d','c','b','a'].map(id=>({id,title:'Mesmo tema'}));
 for(const ids of [['a','d','g'],['c','f']]){
  for(const row of rows.filter(e=>ids.includes(e.id)))row.gra={id:ids[0],ids};
 }
 const original=structuredClone(rows);
 assert.deepEqual(graPresentationEntries(rows).map(e=>e.id),['a','c','e','b']);
 assert.deepEqual(graPresentationEntries(rows.slice(0,4)).map(e=>e.id),['g','f','e']);
 assert.deepEqual(rows,original);
});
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

test('Fase I mantém opções divergentes, grava a revisão e exclui dados protegidos em todas as etapas',async()=>{
 const {store,run,calls,response}=fixture();
 for(const id of ['r','s']){
  store.set('occurrenceFollowups',id,{...store.get('occurrenceFollowups',id),formId:'F06',title:'Falha de leitura',
   details:{immediateAction:'A equipe repetiu a leitura.',serialNumber:'segredo',attendance:'segredo',sex:'segredo',failureDate:'segredo',
    eventClassification:id==='r'?'Evento sem Dano':'Circunstância de Risco',causedDamage:'Não'}});
  store.set('occurrenceFollowups/'+id+'/preparationContext','current',{fields:{teamFactors:'Nenhuma',chartDisclosure:'Sim'}});
 }
 response.graStart.campos={immediateAction:'A leitura foi repetida.',attendance:'segredo',causedDamage:'Sim',equipmentName:'Inventado'};
 await run('prepare');
 const ref={period:'2026-12'},part=await run('generate',{ids:['r','s'],persist:true});
 assert.equal(part.campos.causedDamage,'Não');
 assert.equal(part.campos.teamFactors,'Nenhuma');
 assert.equal(part.campos.immediateAction,'A leitura foi repetida.');
 assert.match(part.campos.eventClassification,/Relato 1 · Evento sem Dano\nRelato 2 · Circunstância de Risco/);
 assert.equal(part.campos.equipmentName,undefined);
 const saved=await run('draftRead',ref);
 Object.assign(saved.parts[0].campos,{immediateAction:'Leitura repetida pela equipe.',attendance:'segredo',causedDamage:'Sim'});
 await run('draftSave',{...ref,...saved});
 const ready=await run('draftRead',ref);
 await run('publishMonth',{...ref,...ready});
 const cycle=await run('open',{},'a');
 assert.equal(cycle.campos.immediateAction,'Leitura repetida pela equipe.');
 assert.equal(cycle.campos.causedDamage,'Não');
 await run('close');
 assert.equal(calls.at(-1).context.campos.immediateAction,cycle.campos.immediateAction);
 assert.doesNotMatch(JSON.stringify([calls,ready,cycle]),/segredo|Inventado|teste@test/);
});
test('Fase I anterior conserva o resumo, sem liberar texto não revisado',async()=>{
 const {store,run,publish}=fixture();
 for(const id of ['r','s'])store.set('occurrenceFollowups',id,{...store.get('occurrenceFollowups',id),
  classification:{immediateAction:'Texto reservado',sourceSector:'Bloco'},details:{eventClassification:'Evento sem Dano'}});
 await publish();
 const original=store.get('functionalGraCycles','r');
 delete original.campos;
 delete original.formId;
 store.set('functionalGraCycles','r',original);
 const result=await run('open',{},'a');
 assert.equal(result.analise,original.analise);
 assert.equal(result.campos.eventClassification,'Evento sem Dano');
 assert.equal(result.campos.immediateAction,undefined);
 assert.deepEqual(store.get('functionalGraCycles','r'),original);
});

test('rascunhos antigos recuperam os campos para revisão sem gerar nem publicar ao abrir',async()=>{
 const {store,run,calls}=fixture(),ref={period:'2026-12'};
 for(const id of ['r','s'])store.set('occurrenceFollowups',id,{...store.get('occurrenceFollowups',id),
  classification:{immediateAction:'Conferência feita',patientOrAttendance:'reservado'}});
 await run('generate',{ids:['r','s'],persist:true});
 const old=store.get('functionalGraDrafts','F10_2026-12');
 delete old.parts[0].campos;
 delete old.parts[0].formId;
 store.set('functionalGraDrafts','F10_2026-12',old);
 const saved=await run('draftRead',ref);
 assert.equal(calls.length,1);
 assert.equal(store.list('functionalGraCycles').length,0);
 assert.equal(saved.parts[0].campos.immediateAction,'Conferência feita');
 assert.doesNotMatch(JSON.stringify(saved),/reservado/);
 saved.parts[0].campos.immediateAction='A equipe fez a conferência.';
 const version=await run('draftSave',{...ref,...saved});
 await run('publishMonth',{...ref,...saved,...version});
 assert.equal((await run('open',{},'a')).campos.immediateAction,'A equipe fez a conferência.');
});

test('pastas de análise começam com todos os meses fechados e só o administrador altera o acesso',async()=>{
 const {run,store,publish}=fixture(false);
 const path=graMonthPath('F10','2026-12');
 const request={version:0,path,enabled:true};
 const query={ids:['r','s','t','other'],includePeriods:true};
 assert.deepEqual((await run('folders')).months,[]);
 await publish();
 assert.deepEqual((await run('status',query,'a')).visible,[]);
 assert.equal((await run('status',query)).items.length,1);
 assert.equal((await run('status',query,'admin',true)).items.length,0);
 await assert.rejects(run('open',{},'a'),{code:'GRA_FOLDER_CLOSED'});
 await assert.rejects(run('vote',{choice:1,text:'Ação'},'a'),{code:'GRA_FOLDER_CLOSED'});
 assert.equal(store.list('functionalContributionScores').length,0);
 store.set('occurrenceGraGrants','b',{enabled:true});
 for(const user of ['a','b','admin'])await assert.rejects(run('folderSet',request,user,user==='admin'),{code:'FI_FORBIDDEN'});
 for(const bad of ['app/D/2027-01','app/A/F03/2026-12','app/D/2026-13','app/X','hospital/D/2026-12']){
  await assert.rejects(run('folderSet',{...request,path:bad}),{code:'FI_INPUT_INVALID'});
 }
 const opened=await run('folderSet',request);
 assert.ok(graPathOpen(opened,path));
 await assert.rejects(run('folderSet',request),{code:'FI_ACTION_CHANGED'});
 assert.deepEqual((await run('status',query,'a')).visible.sort(),['r','s']);
 assert.equal((await run('open',{},'admin',true)).manager,false);
 await run('vote',{choice:0,text:'Conferir antes do turno.'},'a');
 const scores=store.list('functionalContributionScores');
 assert.equal(scores.length,1);
 const paused=await run('folderSet',{path:'app/D',enabled:false,version:1});
 assert.equal(graHasMonths(paused),false);
 assert.ok(paused.months.includes(path));
 await assert.rejects(run('open',{},'b'),{code:'GRA_FOLDER_CLOSED'});
 assert.equal((await run('status',{ids:query.ids})).items.length,0);
 await run('folderSet',{path:'app/D',enabled:true,version:2});
 assert.equal((await run('open',{},'a')).responded,true);
 await run('close');
 await run('finalize',{version:1,acao2:'Revisar',esperado:'Mais registros',observado:'Feito'});
 await run('folderSet',{path,enabled:false,version:3});
 await assert.rejects(run('ack',{},'a'),{code:'GRA_FOLDER_CLOSED'});
 assert.deepEqual(store.list('functionalContributionScores'),scores);
 await run('folderSet',{path,enabled:true,version:4});
 await run('ack',{},'a');
 assert.equal(store.list('functionalContributionScores').length,2);
});
test('todos os temas respeitam seus níveis e o controle do NSP é independente',async()=>{
 const {run,store}=fixture(false);
 for(const f of OCCURRENCE_FORMS){
  const path=graMonthPath(f.id,'2026-11');
  const policy={disabled:[],months:[path]};
  assert.equal(graPathOpen(policy,path),true);
  for(const parent of ['app','app/'+f.group,graFormPath('app',f.id)]){
   assert.equal(graPathOpen({...policy,disabled:[parent]},path),false);
  }
  assert.equal(graPathOpen(policy,graMonthPath(f.id,'2025-11')),false);
 }
 store.set('occurrenceFollowups','gr-1',{origin:'hospital',formId:'F03'});
 const query={ids:['gr-1'],origin:'hospital',includePeriods:true};
 assert.deepEqual((await run('status',query,'a')).visible,['gr-1']);
 await run('folderSet',{path:'hospital/A/F03',enabled:false,version:0});
 assert.deepEqual((await run('status',query,'a')).visible,[]);
 assert.deepEqual((await run('status',query)).visible,['gr-1']);
 assert.ok(graPathOpen(await run('folders'),'app/A/F03'));
});

test('Home e ANE ignoram meses pausados sem consultar os cartões enquanto todos estiverem fechados',async()=>{
 const {createOccurrenceRepository}=await import('../src/occurrence-data.js');
 const {readOccurrenceChain}=await import('../src/occurrence-analysis-state.js');
 const {run,publish}=fixture(false);
 await publish();
 let reads=0;
 const auth={currentUser:{uid:'a'}};
 const repository=createOccurrenceRepository({db:{app:{options:{projectId:'indicadores---sahmt'}}},auth,
  firestore:{doc:()=>({}),getDocFromServer:async()=>({exists:()=>true,data:()=>({uid:'a',access:true,active:true})}),
   collection:()=>({}),orderBy:()=>null,limit:()=>null,query:()=>null,
   getDocsFromServer:async()=>{reads++;return {docs:['r','s','t'].map(id=>({data:()=>({id,origin:'app',formId:'F10'})}))};}},
  graRequest:(action,input)=>run(action,input,'a')});
 let count;
 const refresh=()=>readOccurrenceChain(repository,'a','app',n=>{count=n;});
 assert.equal(await refresh(),'empty');assert.equal(count,0);assert.equal(reads,0);
 const path=graMonthPath('F10','2026-12');
 await run('folderSet',{path,enabled:true,version:0});
 assert.equal(await refresh(),'pre-analysis');assert.equal(count,1);assert.equal(reads,1);
 await run('folderSet',{path,enabled:false,version:1});
 assert.equal(await refresh(),'empty');assert.equal(count,0);assert.equal(reads,1);
});

test('Fase I consulta somente os protocolos autorizados e separa registro, análise e dados de autoria',async()=>{
 const {run,store,calls}=fixture(false);
 const period='2026-12',path=graMonthPath('F02',period);
 for(const id of ['r','s']){
  store.set('occurrenceFollowups',id,{...store.get('occurrenceFollowups',id),formId:'F02'});
  store.set('occurrenceReports',id,{formId:'F02',authorLabel:'José do Carmo',occurredOn:'2026-11-28',
   description:'Eu, JOSE DO CARMO, registrei a reação. Contato teste@local.test. Dr. Carmo confirmou.',
   details:{attendance:'ATD-'+id,prescriptionNumber:'RX-531',diagnosisOrTreatment:'Informação clínica',uid:'privado'}});
 }
 await run('generate',{ids:['r','s'],persist:true});
 const saved=await run('draftRead',{period});
 const req={period,version:saved.version};
 await assert.rejects(run('reviewFields',req,'a'),{code:'FI_FORBIDDEN'});
 await assert.rejects(run('reviewFields',{period,version:0}),{code:'FI_ACTION_CHANGED'});
 const [preview]=(await run('reviewFields',req)).parts;
 assert.equal(preview.revision,saved.parts[0].revision);
 assert.equal(preview.registro.prescriptionNumber,'RX-531');
 await run('publishMonth',{period,...saved});
 await assert.rejects(run('open',{},'a'),{code:'GRA_FOLDER_CLOSED'});
 await run('folderSet',{path,enabled:true,version:0});
 const opened=await run('open',{ids:['other']},'a');
 assert.deepEqual(opened.registro,preview.registro);
 assert.equal(opened.registro.attendance,'Relato 1 · ATD-r\nRelato 2 · ATD-s');
 assert.equal(opened.registro.eventDate,'28/11/2026');
 assert.equal(opened.registro.diagnosisOrTreatment,'Informação clínica');
 assert.match(opened.registro.description,/registrei a reação/);
 assert.doesNotMatch(JSON.stringify([preview,opened]),/authorLabel|jos[eé]|carmo|@local|privado/i);
 assert.doesNotMatch(JSON.stringify(await run('status',{ids:['r','s']},'a')),/ATD-|RX-531/);
 await run('close');
 assert.doesNotMatch(JSON.stringify([calls,saved,store.list('functionalGraCycles')]),/RX-531|ATD-|Informação clínica|Carmo/);
 await run('folderSet',{path,enabled:false,version:1});
 await assert.rejects(run('open',{},'a'),{code:'GRA_FOLDER_CLOSED'});
});
test('os dez formulários projetam somente campos do esquema, incluindo os fatores do registro',async()=>{
 const {registrationViews}=await import('../worker-fi-control/gra-registration.js');
 for(const {id} of OCCURRENCE_FORMS){
  const fields=graLayout(id).filter(f=>f.id!=='author'&&!f.fixedValue);
  const details={actionFollowup:{}};
  for(const f of fields)(f.factor?details.actionFollowup:details)[f.id]='valor';
  const source={formId:id,occurredOn:'2026-12-05',description:'Detalhe',occurrence:'Evento',details,authorLabel:'Anônimo'};
  const [result]=await registrationViews({getMany:()=>[source]},id,[{ids:['r']}]);
  assert.deepEqual(Object.keys(result.registro),fields.map(f=>f.id));
  assert.equal(result.incomplete,false);
 }
});

test('autoria dos originais é restrita ao administrador em preparo e respeita anonimato e mês de registro',async()=>{
 const {run,store,calls}=fixture(false);
 const query={ids:['r','s','legacy','absent'],formId:'F10',period:'2026-12'};
 const row={formId:'F10',createdAt:Date.parse('2027-01-01T02:59Z'),anonymous:false,authorLabel:'  Pessoa de teste  ',description:'privado'};
 store.set('occurrenceReports','r',row);
 store.set('occurrenceReports','s',{...row,anonymous:true,authorLabel:'Confidencial'});
 store.set('occurrenceReports','legacy',{...row,anonymous:undefined});
 await assert.rejects(run('originalAuthors',query),{code:'FI_FORBIDDEN'});
 store.set('users','admin',{...store.get('users','admin'),permissions:{admin:true}});
 for(const [uid,team] of [['a',false],['admin',true]])await assert.rejects(run('originalAuthors',query,uid,team),{code:'FI_FORBIDDEN'});
 for(const bad of [{formId:'F03'},{period:'2027-01'},{ids:[]},{ids:['r','r']},{ids:['../r']}]){
  await assert.rejects(run('originalAuthors',{...query,...bad}),{code:'FI_INPUT_INVALID'});
 }
 assert.deepEqual((await run('originalAuthors',query)).authors,[
  {id:'r',label:'Pessoa de teste'},{id:'s',label:'Anônimo'},{id:'legacy',label:'Não disponível'},{id:'absent',label:'Não disponível'}
 ]);
 assert.equal(calls.length,0);
 const details=await run('status',{ids:['r','s'],includePeriods:true});
 assert.doesNotMatch(JSON.stringify(details),/Confidencial|Pessoa de teste|authorLabel/);
});

test('gestão fecha o mês uma vez, preserva a votação e regulariza sem novo crédito',async()=>{
 let now=Date.parse('2027-01-01T12:00Z');
 const {run,publish,store,calls}=fixture(true,()=>now);await publish();
 const args={period:'2026-12',formId:'F10',ids:['r']};
 await assert.rejects(run('freezeMonth',args,'a'));
 await assert.rejects(run('reviewMonth',args,'a'));
 await assert.rejects(run('freezeMonth',{...args,period:'2026-11'}));
 await run('setMonthDeadline',{...args,deadline:'2027-01-02'});
 await run('vote',{choice:0,text:'Registrarei'},'a');
 now=Date.parse('2027-01-03T03:00Z');
 await assert.rejects(run('vote',{choice:1,text:'Tarde'},'b'));
 await run('freezeMonth',args);
 await run('regularize',{phase:1,choice:2,text:'Sem ponto'},'b');
 await assert.rejects(run('regularize',{phase:1,choice:2,text:'De novo'},'b'));
 await run('close');
 assert.deepEqual(calls.at(-1).context.respostas,['Registrarei']);
 assert.ok((await run('freezeMonth',args)).items[0].prepared);
 assert.equal((await run('reviewMonth',args)).items[0].responses.length,1);
 await run('grade',{target:'group',cents:50});
 assert.equal(store.get('functionalContributionTotals','a').cents,150);
 const plan={version:1,acao2:'Conferir',esperado:'Registro',observado:'Revisado'};
 await assert.rejects(run('finalize',{...plan,deadline:'2027-02-30'}));
 await run('finalize',{...plan,deadline:'2027-02-01'});
 now=Date.parse('2027-02-02T03:00Z');
 await assert.rejects(run('ack',{},'b'));
 await run('regularize',{phase:2},'b');
 assert.equal(store.get('functionalContributionTotals','b'),undefined);
 assert.equal((await run('open',{},'b')).ackRegularized,true);
});
import {scheduleGra,settleGra} from '../worker-fi-control/gra-due.js';
test('descontos da GRA a cada 30 dias, uma vez por fase, sem duplicar reexecuções',async()=>{
 let clock=Date.parse('2027-01-01T11:59Z');
 const {store,run,publish}=fixture(true,()=>clock);await publish();clock+=60000;
 await run('vote',{choice:1,text:'Confirmar'},'a');
 await run('close');
 const c=store.get('functionalGraCycles','r');
 const day=86400000;
 const people=['a','b','c'];
 const runtime=Object.fromEntries(['team','resident','substitute'].map((g,i)=>[g+'Rows',JSON.stringify([{uid:people[i],institutionalGroup:g}])]));
 const rt={graStore:store,activity:{documents:async()=>[runtime]},projections:{FA:store}};
 function tick(at){runtime.updatedAt=at;return settleGra(rt,at);}
 const total=uid=>store.get('functionalContributionTotals',uid)?.cents;
 await tick(c.closedAt+30*day-1);assert.equal(total('b'),undefined);
 await tick(c.closedAt+30*day);await tick(c.closedAt+30*day);
 assert.equal(total('b'),-100);assert.equal(total('a'),100);
 c.regularizations=[{uid:'b',at:c.closedAt+31*day,phase:1}];
 store.set('functionalGraCycles','r',c);
 await tick(c.closedAt+60*day);
 assert.equal(total('b'),-100);assert.equal(total('c'),-200);
 c.releasedAt=c.closedAt;c.deadline='2027-01-03';c.acks=[{uid:'a',at:c.closedAt+1000}];
 store.set('functionalGraCycles','r',c);
 await scheduleGra(store,[c],2);
 await tick(c.closedAt+61*day);
 assert.equal(total('a'),100);assert.equal(total('b'),-200);
});
