import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuiz} from '../../worker-fi-control/quiz.js';
import {sourceAnswerHash} from '../../worker-fi-control/quiz-documents.js';
import {encodeFields} from '../../worker-training/firestore.js';
import {createFiControlWorker} from '../../worker-fi-control/worker.js';
import {contributionActivitySource, scoreActivityCard, scoreEntryTopic} from '../../src/scoring-activity-links.js';
import {institutionalAssignmentKey} from '../../src/institutional-group.js';
import {readFileSync} from 'node:fs';

const start = Date.parse('2026-12-15T13:00:00Z');
const windowInput = {date: '2026-12-15', start: '10:00', end: '11:00'};
const question = {question: 'Qual é o resultado de 2 + 2?', options: ['Dois','Três','Quatro','Cinco'], correct: 2};
const actor = (uid, admin = false) => ({uid, email: uid+'@example.org', profile: {active:true, access:true, permissions:{admin}}});
const manager = actor('manager'), admin = actor('admin', true), user = actor('user');
function fixture() {
  let now = start, serial = Promise.resolve();
  const policy = {schemaVersion:1,revision:5,disabled:[]};
  const docs = new Map([
    ['runtimePolicy/folders',policy],
    ['functionalPerformanceRuntime/current',{centralScoringFrom:start-30000}],
    ['functionalScoringRules/fi-quiz-bonus',{module:'Quiz de Conhecimentos',points:1,version:1,revisions:[],updatedAt:start-2000}]
  ]);
  const calls = [];
  const read = async (collection, id) => {
    calls.push(collection+'/'+id);
    return structuredClone(docs.get(collection+'/'+id) ?? null);
  };
  const store = {get:read,getMany:keys=>Promise.all(keys.map(k=>read(...k)))};
  store.transaction = fn => {
    const work = serial.then(async () => {
      const updates = new Map();
      const set = (c,k,v) => updates.set(c+'/'+k, structuredClone(v));
      const result = await fn({...store, set, create(c,k,v){assert(!docs.has(c+'/'+k));set(c,k,v);}});
      updates.forEach((value,key) => docs.set(key,value));
      return result;
    });
    serial = work.catch(()=>{});
    return work;
  };
  const fb = {get:async (collection,id)=>collection==='managementAreas'&&id==='area-coordenacao-clinica'?{active:true}:null,getMany: async keys => {
    const index={version:1,complete:true,entries:{},cards:{}},access={version:1,disabled:[]};
    if (!keys.length) return [];
    if (keys[0][0]==='htmlTrainingSettings') return [index,access,policy];
    if (keys[0][0]==='documentAccessEmails') return [null,access,index];
    if (keys.length === 2) return [{active:true},policy];
    const who = [manager,admin,user].find(actor=>actor.uid===keys[1][1]);
    return [{active:true,managerUids:[manager.uid]}, {...who.profile,uid:who.uid,email:who.email},policy];
  }};
  const people = {get: async (collection,id) => {
    for (const p of [user,manager]) if (await institutionalAssignmentKey(p.email) === id)
      return {schemaVersion:1,identityStatus:'LINKED',uid:p.uid,email:p.email,memberCategories:['RESIDENTE']};
  }};
  const quiz = createQuiz({fk:store,fb,people,clock:()=>now,draw:n=>n===2?1:0});
  const call = (action,input={},who=user,time=now)=>quiz(who,'quiz.'+action,input,time);
  const edit = (action,input={},who=admin)=>call(action,{...input,revision:docs.get('functionalQuiz/bank')?.revision??0},who);
  const add = async (...questions) => edit('import',{questions:questions.length?questions:[question]});
  async function begin(who=user) {
    const offer = await call('offer',{},who);
    assert.equal(offer.state,'available');
    return call('start',{slot:offer.slot},who);
  }
  return {docs,policy,calls,call,edit,add,begin,fb,fk:store,clock:t=>now=t};
}

test('banco privado por arquivo, questões únicas e programação exclusiva do administrador', async()=>{
  const h = fixture();
  await assert.rejects(h.call('bank'),/FORBIDDEN/);
  await assert.rejects(h.edit('schedule',windowInput),/QUIZ_EMPTY/);
  await assert.rejects(h.edit('import',{questions:[{...question,correct:4}]}),/INVALID/);
  await assert.rejects(h.edit('import',{questions:[{...question,options:['A',' a ','C']}]}),/INVALID/);
  const imported=await h.edit('import',{questions:[question]},manager);
  assert.equal(imported.canSchedule,false);
  assert.equal(imported.items[0].active,true);
  await assert.rejects(h.edit('schedule',windowInput,manager),/FORBIDDEN/);
  await assert.rejects(h.edit('import',{questions:[question]},manager),/DUPLICATE/);
  await assert.rejects(h.call('add',question,admin),/FORBIDDEN/);
  h.calls.length=0;
  assert.deepEqual(await h.call('offer'),{state:'empty'});
  assert.deepEqual(h.calls,['functionalQuiz/window']);
  await assert.rejects(h.edit('schedule',{...windowInput,end:'08:00'}),/WINDOW_INVALID/);
  await assert.rejects(h.edit('schedule',{...windowInput,date:'2027-02-30'}),/WINDOW_INVALID/);
  await assert.rejects(h.edit('schedule',{...windowInput,points:14}),/INVALID/);
});

function externalFile() {
  return {metadados:{titulo:'Banco de demonstração',total_questoes:1,tempo_segundos:30},
    questoes:[{id:'EX-1',tipo:'multipla_escolha_combinada',exige_imagem:false,tempo_segundos:30,
      enunciado:'Leia e escolha.\n1. Um\n2. Dois',opcoes:['Uma','Duas','Três','Quatro','Cinco'].map((texto,i)=>({texto,id:'ABCDE'[i]})),
      resposta_correta:'B',comentario:'Comentário original',fonte:'Teste 1999',referencias_originais:'Obra de teste',
      ativo:true,permission:true,released:true}]};
}
test('banco externo privado não aceita liberação pelo JSON, repetição ou alteração por gestor',async()=>{
  const h=fixture(),external=externalFile();
  await assert.rejects(h.edit('import',{external},manager),/FORBIDDEN/);
  const bad=structuredClone(external);
  bad.questoes[0].resposta_correta='F';
  await assert.rejects(h.edit('import',{external:bad}),/INVALID/);
  const state=await h.edit('import',{external});
  assert.equal(state.activeCount,0);
  const b=state.external[0],id=b.entries[0].id;
  assert.deepEqual(JSON.parse(h.docs.get('functionalQuiz/external-'+b.id).raw),external);
  await assert.rejects(h.edit('schedule',windowInput),/EMPTY/);
  await assert.rejects(h.edit('import',{external}),/DUPLICATE/);
  await assert.rejects(h.add({...question,question:'Leia e escolha. 1. Um 2. Dois'}),/DUPLICATE/);
  await assert.rejects(h.edit('toggle',{id,active:true}),/INVALID/);
  await assert.rejects(h.edit('toggle',{external:b.id,id,active:true,release:false}),/INVALID/);
  await assert.rejects(h.edit('toggle',{external:b.id,id,active:true,release:true},manager),/FORBIDDEN/);
  await assert.rejects(h.edit('bank',{external:b.id},manager),/FORBIDDEN/);
  const view=await h.edit('bank',{external:b.id});
  assert.equal(view.questions[0].references,'Obra de teste');
  assert.equal(view.questions[0].correct,1);
  assert.equal((await h.call('bank',{},manager)).external[0].entries,undefined);
});
for(const timeout of [true,false]) test('externa liberada, gabarito protegido, expiração e crédito único '+timeout, async()=>{
  const h=fixture();
  const b=(await h.edit('import',{external:externalFile()})).external[0];
  const toggle={external:b.id,id:b.entries[0].id,active:true,release:true};
  await h.edit('toggle',toggle);
  assert.equal((await h.edit('sync')).activeCount,1);
  await h.edit('schedule',windowInput);
  await assert.rejects(h.edit('toggle',toggle),/WINDOW_EXISTS/);
  h.calls.length=0;
  const q=await h.begin();
  assert.equal(h.calls.filter(k=>k.startsWith('functionalQuiz/external-')).length,1);
  assert.equal(q.remainingMs,30000);
  assert.equal(q.feedback,undefined);
  const data={attempt:q.attempt};
  await assert.rejects(h.call('feedback',data,manager),/INVALID/);
  assert.equal((await h.call('feedback',data)).state,'waiting');
  assert.equal((await h.begin()).attempt,q.attempt);
  h.calls.length=0;
  if(timeout)h.clock(start+3600001);
  const result=timeout ? await h.call('feedback',data) : await h.call('answer',{...data,choice:q.options.indexOf('Duas')});
  assert.equal(result.state,timeout?'expired':'correct');
  assert.equal(q.options[result.feedback.choice],'Duas');
  assert.equal(result.feedback.answer,'Duas');
  assert.equal(result.feedback.originalLetter,'B');
  assert.equal(result.feedback.references,'Obra de teste');
  assert.deepEqual(await h.call('feedback',data),result);
  assert.deepEqual(h.calls.filter(k=>k.startsWith('functionalQuiz/')),timeout?[]:['functionalQuiz/window']);
  assert.equal(h.docs.get('functionalContributionTotals/user')?.cents??0,timeout?0:100);
  h.clock(start+3600010);
  await h.edit('schedule',{...windowInput,start:'11:00',end:'12:00'});
  assert.equal((await h.begin()).state,'empty');
});

test('horário de Brasília, janela exclusiva, fim, últimos segundos e interrupção manual',async()=>{
  const h=fixture();await h.add();h.clock(start-1);await h.edit('schedule',windowInput);
  assert.equal((await h.call('offer')).state,'empty');
  h.clock(start);assert.equal((await h.call('offer')).state,'available');
  await assert.rejects(h.edit('schedule',windowInput),/WINDOW_EXISTS/);
  const q=await h.begin();await h.edit('stop');
  assert.equal((await h.call('answer',{attempt:q.attempt,choice:q.options.indexOf('Quatro')})).state,'empty');
  assert.equal(h.docs.has('functionalContributionTotals/user'),false);
  h.clock(start+3600000-9999);await h.edit('schedule',{...windowInput,end:'11:01'});
  h.clock(start+3660000-9999);
  const nearEnd=await h.call('offer',{},manager);assert.equal(nearEnd.state,'available');assert.equal(nearEnd.availableMs,9999);
  assert.equal((await h.call('start',{slot:nearEnd.slot},manager)).state,'done');
  h.clock(start+3660000);assert.equal((await h.call('offer',{},manager)).state,'empty');
});

test('sorteio sem reposição, ordem embaralhada, sem gabarito, retomada e isolamento de usuários',async()=>{
  const h=fixture();await h.add();await h.add({...question,question:'Quanto é 8 dividido por 2?'});
  await h.edit('schedule',windowInput);
  const q=await h.begin();
  assert.notEqual(q.question,question.question);
  assert.deepEqual([...q.options].sort(),[...question.options].sort());
  assert.notDeepEqual(q.options,question.options);
  assert.deepEqual(Object.keys(q).sort(),['state','attempt','question','points','options','remainingMs'].sort());
  assert.equal(q.remainingMs,30000);
  h.clock(start+6500);
  const resume=await h.call('offer');
  assert.equal(resume.state,'available');assert.equal(resume.availableMs,23500);
  const resumed=await h.call('start',{slot:resume.slot});
  assert.equal(resumed.question,q.question);assert.equal(resumed.remainingMs,23500);
  await assert.rejects(h.call('answer',{attempt:q.attempt,choice:0},manager),/INVALID/);
  await assert.rejects(h.call('answer',{attempt:q.attempt,choice:0,points:1}),/INVALID/);
  const bad = await h.call('answer',{attempt:q.attempt,choice:q.options.indexOf('Três')});
  assert.equal(bad.state,'incorrect');
  assert.deepEqual(await h.call('answer',{attempt:q.attempt,choice:q.options.indexOf('Quatro')}),bad);
  assert.equal((await h.call('offer')).state,'done');
  h.clock(start+3700000);await h.edit('schedule',{...windowInput,start:'11:00',end:'12:00'});
  assert.equal((await h.begin()).question,question.question);
  h.clock(start+7300000);await h.edit('schedule',{...windowInput,start:'12:00',end:'13:00'});
  const exhausted=await h.call('offer');assert.equal(exhausted.state,'available');
  assert.equal((await h.call('start',{slot:exhausted.slot})).state,'empty');
});

test('exatos 30 segundos, uma única transação de crédito, versão preservada e cartão FK', async()=>{
  const h=fixture();await h.add();await h.edit('schedule',windowInput);
  const q=await h.begin(),data={attempt:q.attempt,choice:q.options.indexOf('Quatro')};
  h.clock(start+30000);
  h.docs.get('functionalScoringRules/fi-quiz-bonus').points=22;
  h.docs.set('functionalContributionTotals/user',{uid:'user',cents:225});
  const results=await Promise.all([h.call('answer',data),h.call('answer',data)]);
  assert.deepEqual(results,Array(2).fill({state:'correct',points:1,feedback:{answer:'Quatro',choice:data.choice}}));
  assert.equal(h.docs.get('functionalContributionTotals/user').cents,325);
  const entries=[...h.docs].filter(([key])=>key.startsWith('functionalContributionScores/'));
  assert.equal(entries.length,1);
  const score=entries[0][1];
  assert.equal(score.ruleId,'fi-quiz-bonus');assert.equal(score.ruleVersion,1);
  assert.equal(scoreActivityCard(contributionActivitySource(score.source,score.title)),'Quiz de Conhecimentos');
  assert.equal(scoreActivityCard(scoreEntryTopic('CONTRIBUTION',{label:score.title})),'Quiz de Conhecimentos');
});

test('atraso de 1 ms não pontua, mesmo com acerto',async()=>{
  const h=fixture();await h.add();await h.edit('schedule',windowInput);const q=await h.begin();
  h.clock(start+30001);
  assert.deepEqual(await h.call('answer',{attempt:q.attempt,choice:q.options.indexOf('Quatro')}),
    {state:'expired',points:0,feedback:{answer:'Quatro',choice:q.options.indexOf('Quatro')}});
  assert.equal(h.docs.has('functionalContributionTotals/user'),false);
});

test('pasta indisponível ou Central sem regra impedem ativação, sem valores substitutos',async()=>{
  const h=fixture();await h.add();h.policy.disabled=['funcional'];
  await assert.rejects(h.edit('schedule',windowInput));
  h.policy.disabled=[];h.docs.delete('functionalScoringRules/fi-quiz-bonus');
  await assert.rejects(h.edit('schedule',windowInput),/SCORING_UNAVAILABLE/);
});

test('Worker exige identidade Google e usa o horário de entrada do servidor', async()=>{
  let options,received;
  const worker=createFiControlWorker({
    verifyActor:async (req,env,opts)=>{options=opts;return user;},
    buildServices:()=>({dispatch:async (actor,action,input,at)=>{received=at;return {state:'empty'};}})
  });
  const before=Date.now();
  const response=await worker.fetch(new Request('https://example.org/v1/control',{method:'POST',
    headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
    body:JSON.stringify({action:'quiz.offer',input:{}})}),{FI_CONTROL_ENABLED:'true'});
  assert.equal(response.status,200);
  assert.deepEqual(options,{participant:true,googleActor:true});
  assert(received>=before&&received<=Date.now());
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(readFileSync('firestore.fk.rules','utf8'),/let required = ruleId in \['fi-quiz-bonus'/);
});

function withLibrary(h, kind, {flip=false}={}) {
  const get=h.fb.getMany;
  const index={complete:true, version:2, entries:{a:['Documentos administrativos'], b:['Protocolos']},
    cards:{a:{status:'PUBLISHED',audienceGroup:'RESTRICTED'},b:{status:'PUBLISHED',audienceGroup:'GENERAL'}}};
  const folder={version:1,disabled:[]};
  const quiz=(id,stem)=>({id,stem,correctOptionId:'y',options:[{id:'x',text:'Não'},{id:'y',text:'Sim'}]});
  const source={a:[quiz('one','Questão administrativa')],b:[quiz('two','Questão geral'),quiz('three','Questão além da avaliação')]};
  h.fb.getMany=async keys=>{
    if (keys[0]?.[0]==='htmlTrainingSettings') return [index,folder,h.policy];
    if (keys.length&&keys.every(([c])=>['htmlTrainings','htmlTrainingVersions'].includes(c))) return keys.map(([c,k])=>{
      const id=k.split('_v')[0];
      return c==='htmlTrainings'?{...index.cards[id],folderPath:index.entries[id],category:index.entries[id][0],version:1}:
        {trainingId:id,version:1,bank:source[id],selectedQuestionIds:[source[id][0].id]};
    });
    return get(keys);
  };
  let now=start;
  const fk={...h.fk};
  const people={get:async (_,key)=>{
    const who=key===await institutionalAssignmentKey(user.email)?user:manager;
    return {email:who.email,uid:who.uid,schemaVersion:1,identityStatus:'LINKED',memberCategories:[kind]};
  }};
  const run=createQuiz({fk,fb:h.fb,people,clock:()=>now,draw:n=>flip?n-1:0});
  const call=(action,data={},who=user)=>run(who,'quiz.'+action,data);
  const sync=()=>h.edit('sync');
  return {call,source,index,time:t=>now=t,sync};
}

for (const [source,flip,expected] of [
  ['documents',true,'Questão além da avaliação'],
  ['external',false,externalFile().questoes[0].enunciado],
  ['both',false,'Questão geral'],
  ['both',true,externalFile().questoes[0].enunciado]
]) test('origem definida pela administração na rodada '+source+' · '+expected,async()=>{
  const h=fixture(), {sync,call}=withLibrary(h,'RESIDENTE',{flip});
  await sync();
  const b=(await h.edit('import',{external:externalFile()})).external[0];
  await h.edit('toggle',{external:b.id,id:b.entries[0].id,active:true,release:true});
  await assert.rejects(h.edit('schedule',{...windowInput,source},manager),/FORBIDDEN/);
  const state=await h.edit('schedule',{...windowInput,source});
  assert.equal(state.slot.source,source);
  assert.equal((await h.call('bank',{},admin)).slot.source,source);
  assert.equal(h.docs.get('functionalQuiz/window').source,source);
  await assert.rejects(h.edit('schedule',{...windowInput,source:'both'}),/WINDOW_EXISTS/);
  const {slot}=await call('offer');
  await assert.rejects(call('start',{slot,source:'both'}),/INVALID/);
  h.calls.length=0;
  const a=await call('start',{slot});
  assert.equal(a.question,expected);
  assert.equal(h.calls.filter(k=>k.startsWith('functionalQuiz/external-')).length,expected.startsWith('Leia')?1:0);
  assert.equal((await call('start',{slot})).attempt,a.attempt);
  if(source==='external'){
    await h.edit('stop');
    await h.edit('schedule',{...windowInput,source});
    assert.equal((await call('start',{slot:(await call('offer')).slot})).state,'empty');
  }
});

test('bancos vazios ou desativados, origem inválida e compatibilidade de janelas existentes',async()=>{
  const h=fixture(), {sync,call}=withLibrary(h,'EFETIVO');
  await h.add();
  await assert.rejects(h.edit('schedule',{...windowInput,source:'documents'}),/EMPTY/);
  await sync();
  await h.edit('import',{external:externalFile()});
  await assert.rejects(h.edit('schedule',{...windowInput,source:'external'}),/EMPTY/);
  for(const source of [null,'','manual','other',true,['both']])
    await assert.rejects(h.edit('schedule',{...windowInput,source}),/INVALID/);
  assert.equal(h.docs.has('functionalQuiz/window'),false);
  await h.edit('schedule',{...windowInput,source:'documents'});
  assert.equal((await call('start',{slot:(await call('offer')).slot})).question,'Questão administrativa');
  await h.edit('stop');
  assert.equal((await h.edit('schedule',windowInput)).slot.source,'both');
  delete h.docs.get('functionalQuiz/window').source;
  assert.equal((await h.call('bank',{},admin)).slot.source,'both');
  assert.equal((await call('start',{slot:(await call('offer')).slot})).question,question.question);
});

test('revisão completa da cópia somente pela administração, com contagens sem duplicação',async()=>{
  const h=fixture(), {source,sync}=withLibrary(h,'RESIDENTE');
  source.a[0].comment='Comentário original';
  await sync();
  const review=await h.call('bank',{review:true},admin);
  assert.equal(review.documents.length,3);
  assert.equal(review.totalGeneral,2);
  assert.equal(review.totalRestricted,1);
  const original=review.documents.find(q=>q.restricted);
  assert.equal(original.question,source.a[0].stem);
  assert.deepEqual(original.options,['Não','Sim']);
  assert.equal(original.correct,1);
  assert.equal(original.comment,source.a[0].comment);
  assert.equal((await h.call('bank',{review:true},manager)).documents,undefined);
  await assert.rejects(h.call('bank',{review:true},user),/FORBIDDEN/);
});

test('correção do Quiz conserva o histórico, impede duplicação e expira se a fonte mudar',async()=>{
  const h=fixture(), {source,index,sync}=withLibrary(h,'EFETIVO');
  await sync();
  const first=()=>h.docs.get('functionalQuiz/bank').items[0];
  const original=structuredClone(first());
  const correction={...original,quizCorrectionHash:sourceAnswerHash(original),question:'Pergunta revisada',
    options:['Certa','Errada'],correct:0,comment:'Justificativa revisada.'};
  Object.assign(first(),correction);
  index.version++;
  await sync();
  assert.deepEqual(first(),correction);
  await assert.rejects(h.edit('import',{questions:[{...question,question:correction.question}]}),/DUPLICATE/);
  source.a[0].options[1].text='Nova alternativa';
  index.version++;
  await sync();
  assert.deepEqual(first(),{...original,options:['Não','Nova alternativa']});
});

test('comentário do Quiz persiste na mesma versão e só aparece ao responder',async()=>{
  const h=fixture(), {source,index,sync,call}=withLibrary(h,'EFETIVO');
  await sync();
  const rows=h.docs.get('functionalQuiz/bank').items;
  rows.forEach(q=>{q.comment='Explicação local';});
  source.b[0].comment='Comentário da fonte';
  source.b[1].correctOptionId='x';
  index.version++;
  await sync();
  const saved=h.docs.get('functionalQuiz/bank').items;
  assert.deepEqual(saved.map(q=>q.comment),['Explicação local','Comentário da fonte',undefined]);
  await h.edit('schedule',windowInput);
  const {slot}=await call('offer');
  const challenge=await call('start',{slot});
  assert(!('feedback' in challenge));
  assert.doesNotThrow(()=>encodeFields(h.docs.get('functionalQuizProgress/user')));
  const answer=await call('answer',{attempt:challenge.attempt,choice:challenge.options.indexOf('Sim')});
  assert.equal(answer.feedback.comment,'Explicação local');
  assert.equal(answer.points,1);
});

test('acervo copiado para o banco privado, unido às questões próprias e sem expor o gabarito',async()=>{
  const h=fixture(); const {call,sync}=withLibrary(h,'EFETIVO');
  await sync();
  await h.add();
  await assert.rejects(h.edit('import',{questions:[{...question,question:'  QUESTÃO    ADMINISTRATIVA  '}]}),/DUPLICATE/);
  const bank=await h.call('bank',{},admin);
  assert.deepEqual(bank.library,{documents:2,general:2,restricted:1});
  assert.equal(bank.items.length,1);
  assert(!JSON.stringify(bank).includes('Questão administrativa'));
  const copied=h.docs.get('functionalQuiz/bank').items;
  assert.equal(copied.filter(item=>item.origin==='documents').length,3);
  assert.equal(copied.filter(item=>item.origin==='documents'&&item.restricted).length,1);
  assert(copied.every(item=>item.active));
  await h.edit('schedule',windowInput);
  const {slot}=await call('offer');
  const a=await call('start',{slot});
  assert.equal(a.question,'Questão administrativa');
  assert(!('correct' in a));
  const b=await call('start',{slot},manager);
  assert.equal(b.question,'Questão geral');
  assert.notEqual(b.question,a.question);
  assert.deepEqual(await call('answer',{attempt:a.attempt,choice:a.options.indexOf('Sim')}),
    {state:'correct',points:1,feedback:{answer:'Sim',choice:a.options.indexOf('Sim'),sourceVersion:1}});
});

for (const group of ['RESIDENTE_1','SUBSTITUTO']) test(group+' recebe o acervo geral, sem perguntas administrativas',async()=>{
  const h=fixture(); const {call,sync}=withLibrary(h,group);
  await sync();
  await h.edit('schedule',windowInput);
  const {slot}=await call('offer');
  const q=await call('start',{slot});
  assert.equal(q.question,'Questão geral');
  assert(!('correct' in q));
  assert.equal(h.docs.get('functionalQuiz/bank').items.some(row=>row.restricted&&!row.sourceTraining),false);
});

import {createQuizBanner} from '../../src/quiz-banner.js';
test('zero leituras na alternância de janelas, nova verificação só na entrada e na abertura programada',async()=>{
  let calls=0,now=0;
  const banner=createQuizBanner(async()=>{
    calls++;
    return calls===1?{state:'empty',checkAfterMs:900000}:{state:'empty'};
  },{now:()=>now});
  const root={isConnected:true,ownerDocument:{createElement(){return {setAttribute(){},close(){},remove(){}};}},append(){}};
  const open=()=>banner.show(root,'one',()=>true,true);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  open();open();await settle();
  assert.equal(calls,1);
  for(let i=0;i<100;i++){now+=5000;open();}
  assert.equal(calls,1);
  now=900000;assert.equal(calls,1);
  open();await settle();assert.equal(calls,2);
  now+=7199999;open();assert.equal(calls,2);
  now+=1;await settle();assert.equal(calls,2);
  open();await settle();assert.equal(calls,3);
  banner.reset();open();await settle();assert.equal(calls,4);
});

test('convite de baixo custo consulta apenas período e progresso, e permanece durante todo o agendamento',async()=>{
  const h=fixture();await h.add();await h.edit('schedule',windowInput);
  let fbReads=0;const original=h.fb.getMany;
  h.fb.getMany=async keys=>{fbReads+=keys.length;return original(keys);};
  h.calls.length=0;
  const invite=await h.call('offer');
  assert.deepEqual(h.calls,['functionalQuiz/window','functionalQuizProgress/user']);
  assert.equal(fbReads,0);assert.equal(invite.availableMs,3600000);
  assert.equal(Object.hasOwn(invite,'points'),false);
  h.clock(start+3600000-1000);
  const late=await h.call('offer');
  assert.equal(late.state,'available');assert.equal(late.availableMs,1000);
});

test('sem rodada, o controle de identidade não precisa ler perfil, permissões nem o banco',async()=>{
  const {createFiActorVerifier}=await import('../../worker-fi-control/identity.js');
  let reads=0,verified=0;
  const verify=createFiActorVerifier({store:{},verifySession:async()=>{verified++;return {uid:'m',emailVerified:true};},
    fetchImpl:async()=>{throw Error('PROFILE_SHOULD_NOT_BE_READ');}});
  const actor=await verify(new Request('https://example.org'),{},{participant:true,googleActor:true,
    shouldReadProfile:async()=>{reads++;return false;}});
  assert.equal(actor,null);
  assert.equal(verified,1);
  assert.equal(reads,1);
});

test('a cópia do acervo é usada sem reler as questões na FB ao responder',async()=>{
  const h=fixture(); const {call,sync}=withLibrary(h,'EFETIVO');
  await sync();
  await h.edit('schedule',windowInput);
  const offer=await call('offer'),q=await call('start',{slot:offer.slot});
  let sourceReads=0;
  const originalMany=h.fb.getMany,originalGet=h.fb.get;
  h.fb.getMany=async keys=>{sourceReads+=keys.filter(([collection])=>['htmlTrainingVersions','htmlTrainings','htmlTrainingSettings','documentAccessEmails'].includes(collection)).length;return originalMany(keys);};
  h.fb.get=async (...args)=>{if(['htmlTrainingVersions','htmlTrainings','htmlTrainingSettings','documentAccessEmails'].includes(args[0]))sourceReads++;return originalGet(...args);};
  h.calls.length=0;
  const data={attempt:q.attempt,choice:q.options.indexOf('Sim')};
  await call('answer',data);
  assert.equal(sourceReads,0);
  assert.equal(h.calls.some(k=>/bank|library|functionalScoringRules|functionalPerformanceRuntime/.test(k)),false);
  h.calls.length=0;
  await call('answer',data);
  assert.deepEqual(h.calls,['functionalQuiz/window','functionalQuizProgress/user']);
  h.calls.length=0;
  await call('offer');
  assert.deepEqual(h.calls,['functionalQuiz/window','functionalQuizProgress/user']);
});
