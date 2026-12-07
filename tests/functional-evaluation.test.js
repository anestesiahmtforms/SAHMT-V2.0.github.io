import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {validFunctionalEvaluationRequest} from '../src/functional-evaluation-request.js';
import {renderFunctionalEvaluationScore} from '../src/functional-evaluation-ui.js';

const script = readFileSync(new URL('../apps-script-functional/FunctionalEvaluation.gs',import.meta.url),'utf8');
const reviewers = [
  {uid:'francisco', name:'Administrador de Teste', manager:'francisco'},
  {uid:'marcio',name:'Avaliador de Teste A',manager:'marcio'},
  {uid:'leonardo',name:'Avaliador de Teste B',manager:'leonardo'},
  {uid:'adriano',name:'Avaliador de Teste C',manager:'adriano'}
];
const roster = [...reviewers,{uid:'ana',name:'Ana',group:'team'},{uid:'bia',name:'Bia',group:'team'},
  {uid:'caio',name:'Caio',group:'substitute'},{uid:'duda',name:'Duda',group:'resident'}];

function fixture() {
  const docs = new Map();
  let version = 0, campaign = 0, retry = false;
  const context = vm.createContext({

    authorizeFaUser_: uid => ({uid,administrator:uid === 'francisco',affiliation:roster.find(person => person.uid === uid)?.group}),
    assertFunctionalFolderEnabled_() {},
    fkSetting_: () => 'fake',
    getFkSnapshotAccessToken_: () => 'fake-token',
    functionalDosimetryBatchGet_: names => Object.fromEntries(names.map(name => [name,docs.get(name) || null])),
    createOnlyWrite_: (name,fields) => ({update:{name,fields},currentDocument:{exists:false}}),
    toFirestoreFields_: fields => fields,
    PropertiesService:{getScriptProperties:() => ({getProperty:() => 'fake-key'})},
    Utilities:{
      getUuid:() => String(++campaign).padStart(32,'0'),
      computeHmacSha256Signature:(data,key) => Array.from(createHmac('sha256',key).update(data).digest())
    },
    UrlFetchApp:{fetch(url,options) {
      assert.match(url,/\/documents:commit$/);
      const writes = JSON.parse(options.payload).writes;
      const conflict = retry || writes.some(({update,currentDocument}) => currentDocument.exists === false
        ? docs.has(update.name) : docs.get(update.name)?.updateTime !== currentDocument.updateTime);
      retry = false;
      if (!conflict) for (const {update} of writes) docs.set(update.name,{record:update.fields,updateTime:String(++version)});
      return {getResponseCode:() => conflict ? 409 : 200};
    }}
  });
  vm.runInContext(script,context);
  context.functionalEvaluationRoster_ = () => roster;
  const act = (uid,operation,input={}) => JSON.parse(JSON.stringify(context.functionalEvaluation_(uid,{operation,...input})));
  const chosen = ['marcio','leonardo','adriano'];
  return {
    act,docs,chosen,
    retryNextWrite:() => {retry = true;},
    publish:group => act('francisco','PUBLISH',{group,reviewers:chosen}),
    task:(uid,subjectUid,kind='manager') => act(uid,'TASKS').tasks.find(task => task.subjectUid === subjectUid && task.kind === kind),
    submit:(uid,{name,...task},score) => act(uid,'SUBMIT',{...task,answers:Array(5).fill(score)}),
    average:uid => act(uid,'RESULT',{subjectUid:uid}).average
  };
}

test('Efetivos recebem autoavaliação separada e a média publicada vem dos três gestores',() => {
  const f = fixture();
  assert.throws(() => f.act('ana','PUBLISH',{group:'team',reviewers:f.chosen}),/FK_AUTH_DENIED/);
  assert.throws(() => f.act('francisco','PUBLISH',{group:'team',reviewers:['marcio','duda','adriano']}),/FK_EVALUATION_INPUT/);
  f.publish('team');
  assert.throws(() => f.publish('team'),/FK_EVALUATION_CONFLICT/);
  assert.deepEqual(f.act('marcio','TASKS').tasks.map(task => task.subjectUid),['ana','bia']);
  assert.deepEqual(f.act('ana','TASKS').tasks.map(({kind,subjectUid}) => [kind,subjectUid]),[['self','ana']]);
  assert.deepEqual(f.act('duda','TASKS').tasks,[]);
  const ballot = f.task('marcio','ana');
  assert.throws(() => f.submit('duda',ballot,4),/FK_AUTH_DENIED/);
  assert.throws(() => f.submit('francisco',ballot,4),/FK_AUTH_DENIED/);
  assert.throws(() => f.submit('marcio',ballot,5),/FK_EVALUATION_INPUT/);
  f.retryNextWrite();
  f.submit('marcio',ballot,4);
  f.submit('marcio',ballot,1);
  f.submit('leonardo',f.task('leonardo','ana'),3);
  assert.equal(f.average('ana'),null);
  f.submit('adriano',f.task('adriano','ana'),2);
  assert.equal(f.average('ana'),3);
  f.submit('ana',f.task('ana','ana','self'),1);
  assert.equal(f.average('ana'),3);
  assert.throws(() => f.act('marcio','RESULT',{subjectUid:'ana'}),/FK_AUTH_DENIED/);
  const receipts = [...f.docs].filter(([path]) => path.includes('/functionalEvaluationReceipts/'));
  assert.equal(receipts.length,4);
  assert.equal(receipts.filter(([, {record}]) => record.answers).length,1);
  for (const [path,{record}] of receipts) {
    assert.match(path,/\/[a-f0-9]{64}$/);
    assert.equal(record.completed,true);
    assert.deepEqual(Object.keys(record).sort(),record.answers ? ['answers','completed'] : ['completed']);
  }
  assert.equal([...f.docs.values()].some(({record}) => Object.hasOwn(record,'sum')),false);
});

test('Substitutos recebem a média dos três gestores e residentes ficam fora da rodada',() => {
  const f = fixture();
  f.publish('substitute');
  assert.deepEqual(f.act('caio','TASKS').tasks,[]);
  for (const uid of f.chosen) f.submit(uid,f.task(uid,'caio'),4);
  assert.equal(f.average('caio'),4);
  assert.equal(f.average('duda'),null);
  f.publish('substitute');
  assert.equal(f.average('caio'),4);
  assert.match(renderFunctionalEvaluationScore(4),/4,00 de 4/);
});

test('o contrato recusa notas inválidas e campos extras',() => {
  const input={operation:'SUBMIT',group:'team',subjectUid:'ana',kind:'self',campaign:'a'.repeat(32),answers:[1,2,3,4,1]};
  assert.equal(validFunctionalEvaluationRequest(input),true);
  assert.equal(validFunctionalEvaluationRequest({...input,email:'unexpected'}),false);
  assert.equal(validFunctionalEvaluationRequest({...input,answers:[1,2,'3',4,1]}),false);
});
