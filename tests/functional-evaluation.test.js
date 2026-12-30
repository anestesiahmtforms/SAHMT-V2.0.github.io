import {createHash,createHmac} from 'node:crypto';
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
const roster = [...reviewers.map(person=>({...person,group:'team'})),{uid:'ana',name:'Ana',group:'team'},{uid:'bia',name:'Bia',group:'team'},
  {uid:'caio',name:'Caio',group:'substitute'},{uid:'duda',name:'Duda',group:'resident'}];

function fixture({affiliations={},inactive=[],extraPeople=[],individualRetired=false,disabled=[],voluntary=[]}={}) {
  const people=[...roster,...extraPeople];
  const reviewerEmails={francisco:'wx2064@gmail.com',marcio:'marcio.henrique82@gmail.com',
    adriano:'adrianonevesdealmeida1966@gmail.com',leonardo:'bovino3.lf@gmail.com'};
  const accountEmail=uid=>reviewerEmails[uid]??extraPeople.find(person=>person.uid===uid)?.email??uid+'@example.invalid';
  const categoryId=email=>createHash('sha256').update(JSON.stringify(email)).digest('hex');
  const profiles=people.map(person=>({...person,id:person.uid,email:accountEmail(person.uid),
    active:!inactive.includes(person.uid),access:true}));
  const categories=()=>profiles.map(person=>({id:categoryId(person.email),uid:person.uid,email:person.email,
    group:affiliations[person.uid]??person.group}));
  const readFaDocument=(_token,path)=>{
    const [collection,id]=path.split('/');
    return (collection==='users'?profiles:categories()).find(row=>row.id===id)??null;
  };
  const docs = new Map();
  let version = 0, campaign = 0, retry = false, year = 2026;
  const readBatches = [];
  let secretReads = 0;
  const context = vm.createContext({

    authorizeFaUser_: uid => ({uid,email:accountEmail(uid),administrator:uid === 'francisco',
      affiliation:affiliations[uid] ?? people.find(person => person.uid === uid)?.group}),
    sha256Hex_: text => createHash('sha256').update(text).digest('hex'),
    normalizeEmail_: value=>String(value||'').toLowerCase(),
    fkIsSharedMailbox_: ()=>false,
    fkInstitutionalGroup_: (assignment,uid,email)=>assignment?.uid===uid&&assignment.email===email?assignment.group:null,
    readFaDocument_: readFaDocument,
    readFaDocuments_: (token,paths)=>paths.map(path=>readFaDocument(token,path)),
    fkReadFaRoster_: ()=>[profiles,categories()],
    assertFunctionalFolderEnabled_() {},
    fkScoredPolicy_:()=>({}),fkParticipation_:uid=>({disabled:disabled.includes(uid),evaluationInactive:voluntary.includes(uid)}),
    fkSetting_: () => 'fake',
    getFkSnapshotAccessToken_: () => 'fake-token',
    functionalDosimetryBatchGet_: names => {
      readBatches.push(names.map(name=>name.split('/').at(-2)));
      return Object.fromEntries(names.map(name => [name,docs.get(name) || null]));
    },
    createOnlyWrite_: (name,fields) => ({update:{name,fields},currentDocument:{exists:false}}),
    toFirestoreFields_: fields => fields,
    PropertiesService:{getScriptProperties:() => ({getProperty:() => {secretReads++;return 'fake-key';}})},
    Utilities:{
      formatDate:()=>String(year),
      getUuid:() => String(++campaign).padStart(32,'0'),
      computeHmacSha256Signature:(data,key) => Array.from(createHmac('sha256',key).update(data).digest())
    },
    UrlFetchApp:{fetch(url,options) {
      assert.match(url,/\/documents:commit$/);
      const writes = JSON.parse(options.payload).writes;
      const conflict = retry || writes.some(({update,currentDocument}) => currentDocument.exists === false
        ? docs.has(update.name) : docs.get(update.name)?.updateTime !== currentDocument.updateTime);
      retry = false;
      if (!conflict) for (const {update} of writes) docs.set(update.name,{record:update.fields,updateTime:new Date(1796680000000+(++version)).toISOString()});
      return {getResponseCode:() => conflict ? 409 : 200};
    }}
  });
  vm.runInContext(script,context);
  const act = (uid,operation,input={}) => JSON.parse(JSON.stringify(context.functionalEvaluation_(uid,{operation,...input})));
  const chosen = ['leonardo','adriano','marcio'];
  docs.set('projects/fake/databases/(default)/documents/functionalEvaluationConfig/managers',
    {record:{schemaVersion:1,managerUids:chosen,coordinatorUid:'francisco',individualManagerEvaluationsRetired:individualRetired},updateTime:'configuration'});
  return {
    act,docs,chosen,readBatches,secretReads:()=>secretReads,
    setYear:value=>{year=value;},
    retryNextWrite:() => {retry = true;},
    publish:group => act('francisco','PUBLISH',{group,reviewers:chosen}),
    task:(uid,subjectUid,kind='manager') => act(uid,'TASKS').tasks.find(task => task.subjectUid === subjectUid && task.kind === kind),
    submit:(uid,{name,managerSlot,subjectGroup,...task},score) => act(uid,'SUBMIT',{...task,answers:Array.isArray(score)?score:Array(5).fill(score)}),
    percentage:uid => act(uid,'RESULT',{subjectUid:uid}).percentage
  };
}

test('Efetivos recebem autoavaliação separada e a média publicada vem das três notas',() => {
  const f = fixture();
  assert.throws(() => f.act('ana','PUBLISH',{group:'team',reviewers:f.chosen}),/FK_AUTH_DENIED/);
  assert.throws(() => f.act('francisco','PUBLISH',{group:'team',reviewers:['marcio','duda','adriano']}),/FK_EVALUATION_INPUT/);
  assert.throws(() => f.act('francisco','PUBLISH',{group:'team',reviewers:[...f.chosen].reverse()}),/FK_EVALUATION_INPUT/);
  const settings=f.act('francisco','ADMIN');
  assert.deepEqual(settings.reviewers.map(person => person.uid),f.chosen);
  assert.ok(settings.previewMembers.some(person => person.name==='Ana'));
  assert.deepEqual(settings.tasks,[]);
  assert.equal(f.act('leonardo','TASKS').managerSlot,1);
  assert.equal(f.act('adriano','TASKS').managerSlot,2);
  assert.equal(f.act('marcio','TASKS').managerSlot,3);
  assert.equal(f.act('ana','TASKS').selfEligible,true);
  assert.equal(f.act('duda','TASKS').selfEligible,false);
  f.publish('team');
  assert.throws(() => f.publish('team'),/FK_EVALUATION_CONFLICT/);
  assert.deepEqual(f.act('marcio','TASKS').tasks.filter(task=>['ana','bia'].includes(task.subjectUid)).map(task => [task.subjectUid,task.managerSlot]),[['ana',3],['bia',3]]);
  assert.deepEqual(f.act('ana','TASKS').tasks.map(({kind,subjectUid}) => [kind,subjectUid]),[['self','ana']]);
  assert.throws(() => f.act('ana','SELF_REPORT'),/FK_AUTH_DENIED/);
  assert.throws(() => f.act('duda','MEDIANS',{group:'team'}),/FK_AUTH_DENIED/);
  assert.deepEqual(f.act('marcio','AVERAGES',{group:'team'}).members.filter(person=>['Ana','Bia'].includes(person.name)),[{name:'Ana',percentage:null},{name:'Bia',percentage:null}]);
  assert.deepEqual(f.act('duda','TASKS').tasks,[]);
  const ballot = f.task('marcio','ana');
  assert.throws(() => f.submit('duda',ballot,4),/FK_AUTH_DENIED/);
  assert.throws(() => f.submit('francisco',ballot,4),/FK_AUTH_DENIED/);
  assert.throws(() => f.submit('marcio',ballot,5),/FK_EVALUATION_INPUT/);
  f.retryNextWrite();
  f.submit('marcio',ballot,4);
  f.submit('marcio',ballot,1);
  f.submit('leonardo',f.task('leonardo','ana'),2);
  assert.equal(f.percentage('ana'),null);
  f.submit('adriano',f.task('adriano','ana'),2);
  const averagePercentage = 40 / 15 * 5 * 5;
  assert.equal(f.percentage('ana'),averagePercentage);
  f.submit('ana',f.task('ana','ana','self'),1);
  assert.equal(f.percentage('ana'),averagePercentage);
  assert.throws(() => f.act('marcio','RESULT',{subjectUid:'ana'}),/FK_AUTH_DENIED/);
  assert.deepEqual(f.act('leonardo','AVERAGES',{group:'team'}).members.filter(person=>['Ana','Bia'].includes(person.name)),[{name:'Ana',percentage:averagePercentage},{name:'Bia',percentage:null}]);
  assert.deepEqual(f.act('adriano','SELF_REPORT').members.filter(person=>['Ana','Bia'].includes(person.name)),[{name:'Ana',answers:[1,1,1,1,1]},{name:'Bia',answers:null}]);
  assert.deepEqual(f.act('francisco','SELF_REPORT').members,f.act('adriano','SELF_REPORT').members);
  const receipts = [...f.docs].filter(([path]) => path.includes('/functionalEvaluationReceipts/'));
  assert.equal(receipts.length,4);
  assert.equal(receipts.filter(([, {record}]) => record.answers).length,1);
  for (const [path,{record}] of receipts) {
    assert.match(path,/\/[a-f0-9]{64}$/);
    assert.equal(record.completed,true);
    assert.deepEqual(Object.keys(record).sort(),record.answers ? ['answers','completed'] : ['completed']);
  }
  assert.equal([...f.docs.values()].some(({record}) => Object.hasOwn(record,'sum')||Object.hasOwn(record,'totals')),false);
});

test('modo Efetivos limita a avaliação à própria autoavaliação, inclusive para administradores e gestores',()=>{
  const f=fixture();
  f.publish('team');
  f.publish('substitute');
  for(const uid of ['francisco','marcio']){
    const operation={operation:'TASKS',participantOnly:true};
    assert.equal(validFunctionalEvaluationRequest(operation),true);
    const effective=f.act(uid,'TASKS',{participantOnly:true});
    assert.equal(effective.canPublish,false);
    assert.equal(effective.canReadGroup,false);
    assert.equal(effective.canReviewLeadership,false);
    assert.equal(effective.managerSlot,0);
    assert.deepEqual(effective.tasks.map(({kind,subjectUid})=>[kind,subjectUid]),[['self',uid]]);
  }
  assert.equal(f.act('francisco','TASKS').canPublish,true);
  assert.equal(f.act('marcio','TASKS').managerSlot,3);
  assert.equal(validFunctionalEvaluationRequest({operation:'TASKS',participantOnly:false}),false);
});

test('ao virar o ano, novas rodadas e avaliações dos gestores preservam o histórico separado',()=>{
  const f=fixture();
  f.publish('team');
  const oldSelf=f.task('ana','ana','self');
  const oldManager=f.task('marcio','ana');
  const oldLeadership=f.act('marcio','LEADERSHIP').tasks[0];
  f.submit('marcio',oldLeadership,3);
  for(const manager of f.chosen) f.submit(manager,f.task(manager,'ana'),4);
  assert.equal(f.percentage('ana'),100);
  f.setYear(2027);
  assert.equal(f.act('ana','TASKS').year,2027);
  assert.deepEqual(f.act('ana','TASKS').tasks,[]);
  assert.equal(f.percentage('ana'),null);
  f.publish('team');
  assert.notEqual(f.task('ana','ana','self').campaign,oldSelf.campaign);
  assert.notEqual(f.act('marcio','LEADERSHIP').tasks[0].campaign,oldLeadership.campaign);
  assert.equal(f.act('ana','TASKS',{campaign:oldSelf.campaign}).campaignYear,2026);
  assert.throws(()=>f.submit('marcio',oldManager,4),/FK_EVALUATION_CONFLICT/);
  assert.equal(f.submit('ana',oldSelf,3).code,'FK_EVALUATION_SAVED');
  assert.deepEqual(f.act('francisco','SELF_REPORT',{year:2026}).members.find(member=>member.name==='Ana').answers,[3,3,3,3,3]);
  assert.deepEqual(f.act('ana','SELF_REPORT',{year:2026,own:true}).members,[{name:'Ana',answers:[3,3,3,3,3]}]);
  assert.throws(()=>f.act('caio','SELF_REPORT',{year:2026,own:true}),/FK_AUTH_DENIED/);
  assert.equal(f.act('francisco','AVERAGES',{group:'team',year:2026}).members.find(member=>member.name==='Ana').percentage,100);
  assert.equal(f.act('francisco','AVERAGES',{group:'team',year:2027}).members.find(member=>member.name==='Ana').percentage,null);
  assert.throws(()=>f.act('francisco','AVERAGES',{group:'team',year:2028}),/FK_EVALUATION_INPUT/);
});

test('o menu lê configuração e rodadas juntas e prepara os recibos com uma única leitura da chave',() => {
  const f=fixture();
  f.publish('team');
  f.publish('substitute');
  f.readBatches.length=0;
  assert.equal(f.act('marcio','TASKS').tasks.length,8);
  assert.deepEqual(Array.from(f.readBatches[0]),['functionalEvaluationConfig','functionalEvaluationCampaigns','functionalEvaluationCampaigns']);
  assert.equal(f.readBatches.length,2);
  assert.equal(f.secretReads(),1);
});

test('convocação lista só a rodada dos efetivos e confirma a própria entrega sem expor respostas',()=>{
 const f=fixture();
 assert.deepEqual(f.act('francisco','CONVOCATION_CATALOG').items,[]);
 f.publish('team');f.publish('substitute');
 const [activity]=f.act('francisco','CONVOCATION_CATALOG').items;
 const campaign=activity.cycle;
 const recipients=['ana','caio','duda'].map(uid=>({uid,email:uid+'@example.invalid'}));
 assert.equal(activity.id,'functional-self-evaluation');
 assert.deepEqual(f.act('francisco','CONVOCATION_ELIGIBILITY',{campaign,recipients}).eligibleUids,['ana']);
 assert.throws(()=>f.act('ana','CONVOCATION_ELIGIBILITY',{campaign,recipients}),/FK_AUTH_DENIED/);
 assert.throws(()=>f.act('caio','CONVOCATION_STATUS',{campaign}),/FK_AUTH_DENIED/);
 assert.equal(f.act('ana','CONVOCATION_STATUS',{campaign}).completed,false);
 f.submit('ana',f.task('ana','ana','self'),2);
 const result=f.act('ana','CONVOCATION_STATUS',{campaign});
 assert.equal(result.completed,true);
 assert(Number.isSafeInteger(result.completedAt));
 assert.deepEqual(Object.keys(result).sort(),['code','completed','completedAt']);
 assert.equal(f.act('bia','CONVOCATION_STATUS',{campaign}).completed,false);
});

test('substitutos recebem avaliações e veem a própria média sem poder enviar respostas',() => {
  const f = fixture();
  f.publish('substitute');
  const managerTask=f.task(f.chosen[0],'caio');
  const access=f.act('caio','TASKS');
  assert.equal(access.selfEligible,false);
  assert.deepEqual(access.tasks,[]);
  assert.throws(() => f.submit('caio',{...managerTask,kind:'self'},2),/FK_AUTH_DENIED/);
  assert.throws(() => f.submit('caio',managerTask,2),/FK_AUTH_DENIED/);
  assert.throws(() => f.act('francisco','SELF_REPORT',{group:'substitute'}),/FK_EVALUATION_INPUT/);
  assert.throws(() => f.act('caio','SELF_REPORT',{group:'substitute'}),/FK_AUTH_DENIED/);
  for (const uid of f.chosen) f.submit(uid,f.task(uid,'caio'),4);
  assert.equal(f.percentage('caio'),100);
  assert.equal(f.percentage('duda'),null);
  f.publish('substitute');
  assert.equal(f.percentage('caio'),100);
  assert.match(renderFunctionalEvaluationScore(100),/100%/);
});

test('uma antiga função de gestor não autoriza avaliar após mudança para Substitutos',() => {
  const affiliations={};
  const f=fixture({affiliations});
  f.publish('substitute');
  affiliations.marcio='substitute';
  assert.throws(()=>f.publish('team'),/FK_EVALUATION_MANAGERS_NOT_CONFIGURED/);
  const task=f.task('leonardo','caio');
  const access=f.act('marcio','TASKS');
  assert.equal(access.managerSlot,0);
  assert.equal(access.canReviewLeadership,false);
  assert.equal(access.canReadGroup,false);
  assert.deepEqual(access.tasks,[]);
  assert.throws(()=>f.act('marcio','LEADERSHIP'),/FK_AUTH_DENIED/);
  assert.throws(()=>f.submit('marcio',task,4),/FK_AUTH_DENIED/);
});

test('os três gestores e o coordenador avaliam efetivos e substitutos ativos, exceto a si mesmos',() => {
  const f = fixture();
  assert.throws(()=>f.act('ana','LEADERSHIP'),/FK_AUTH_DENIED/);
  assert.equal(f.act('ana','TASKS').canReviewLeadership,false);
  assert.equal(f.act('francisco','TASKS').managerSlot,0);
  const tasks = f.act('francisco','LEADERSHIP').tasks;
  assert.throws(()=>f.submit('ana',tasks[0],4),/FK_AUTH_DENIED/);
  const effectiveUids = ['francisco',...f.chosen,'ana','bia'];
  for (const uid of ['francisco',...f.chosen]) {
    const options = f.act(uid,'LEADERSHIP').tasks;
    assert.deepEqual(options.filter(task=>task.subjectGroup==='team').map(task=>task.subjectUid).sort(),effectiveUids.filter(person=>person!==uid).sort());
    const substitute=options.at(-1);
    assert.equal(substitute.subjectUid,'caio');
    assert.equal(substitute.subjectGroup,'substitute');
    assert.throws(()=>f.act('caio','LEADERSHIP'),/FK_AUTH_DENIED/);
    assert.throws(()=>f.submit('caio',substitute,4),/FK_AUTH_DENIED/);
    assert.equal(f.submit(uid,substitute,3).code,'FK_EVALUATION_SAVED');
    assert.ok(f.act(uid,'LEADERSHIP').tasks.every(task=>task.subjectUid!=='caio'));
    const effective=options.find(task=>task.subjectUid==='ana');
    for(const subjectUid of [uid,'duda','sem-cadastro'])assert.throws(()=>f.submit(uid,{...effective,subjectUid},3),/FK_AUTH_DENIED/);
    assert.equal(f.submit(uid,effective,4).code,'FK_EVALUATION_SAVED');
    assert.equal(f.submit(uid,effective,1).code,'FK_EVALUATION_SAVED');
    assert.equal(f.act(uid,'LEADERSHIP').tasks.length,effectiveUids.length-2);
    assert.equal(f.act(uid,'LEADERSHIP').tasks.some(task=>task.subjectUid==='ana'),false);
    if(uid!=='francisco')f.submit(uid,options.find(task=>task.subjectUid==='francisco'),2);
  }
  assert.equal(f.percentage('francisco'),null);
  assert.equal(f.docs.size,12);
});

test('exige vínculo elegível e acesso ativo ao listar e no momento de enviar',() => {
  const affiliations={};
  const f=fixture({affiliations,inactive:['bia']});
  for(const reviewer of ['francisco',...f.chosen]){
    const options=f.act(reviewer,'LEADERSHIP').tasks;
    assert.ok(options.every(task=>task.subjectUid!=='bia'));
    assert.throws(()=>f.submit(reviewer,{...options[0],subjectUid:'bia'},4),/FK_AUTH_DENIED/);
  }
  const task=f.act('francisco','LEADERSHIP').tasks.find(person=>person.subjectUid==='ana');
  affiliations.ana='resident';
  assert.throws(()=>f.submit('francisco',task,4),/FK_AUTH_DENIED/);
  assert.ok(f.act('francisco','LEADERSHIP').tasks.every(person=>person.subjectUid!=='ana'));
});

test('a conta de substituto segue a elegibilidade do seu grupo em novas avaliações', () => {
  const f=fixture({extraPeople:[{uid:'participant',name:'Participante',email:'sahmtbh@gmail.com',group:'substitute'}]});
  f.publish('substitute');
  const campaign=[...f.docs.entries()].find(([path])=>path.endsWith('/functionalEvaluationCampaigns/substitute'))[1].record;
  assert.ok(campaign.members.some(member=>member.uid==='participant'));
  assert.throws(()=>f.act('participant','AVERAGES',{group:'team'}),/FK_AUTH_DENIED/);
});

test('Média Individual apresenta as notas administrativas na ordem exigida apenas ao coordenador',() => {
  const f=fixture();
  const submit=(from,to,answers,revised=false)=>{
    const task=f.act(from,'LEADERSHIP').tasks.find(person=>person.subjectUid===to);
    f.submit(from,{...task,...(revised?{questionnaireVersion:2}:{})},answers);
  };
  const report=(name,year=2026)=>f.act('francisco','AVERAGES',{group:'team',year}).leadershipMembers.find(member=>member.name===name);
  assert.equal(report('Ana').total,null);
  submit('marcio','ana',4);
  assert.deepEqual(report('Ana').percentages,[100,null,null]);
  assert.equal(report('Ana').total,null);
  submit('francisco','ana',1);
  submit('adriano','ana',[2,2,0,0,0],true);
  submit('leonardo','ana',3);
  assert.deepEqual(report('Ana'),{name:'Ana',subjectGroup:'team',percentages:[100,50,75],ownSlot:-1,total:75});
  submit('marcio','adriano',4);
  submit('leonardo','adriano',2);
  assert.deepEqual(report('Avaliador de Teste C'),{name:'Avaliador de Teste C',subjectGroup:'team',percentages:[100,null,50],ownSlot:1,total:75});
  for(const uid of f.chosen)assert.equal(f.act(uid,'AVERAGES',{group:'team'}).leadershipMembers,undefined);
  assert.throws(()=>f.act('ana','AVERAGES',{group:'team'}),/FK_AUTH_DENIED/);
  submit('marcio','caio',3);
  submit('adriano','caio',2);
  submit('leonardo','caio',4);
  const completeReport=f.act('francisco','AVERAGES',{group:'team'}).leadershipMembers;
  assert.deepEqual(completeReport.at(-1),{name:'Caio',subjectGroup:'substitute',percentages:[75,50,100],ownSlot:-1,total:75});
  assert.equal(f.act('francisco','AVERAGES',{group:'substitute'}).leadershipMembers,undefined);
  assert.equal(f.act('marcio','AVERAGES',{group:'substitute'}).leadershipMembers,undefined);
  f.setYear(2027);
  assert.equal(report('Ana',2026).total,75);
  assert.equal(report('Ana',2027).total,null);
});

test('duas avaliações antigas registradas como totais são aproveitadas na média',() => {
  const f = fixture();
  f.publish('team');
  for (const uid of f.chosen.slice(0,2)) f.submit(uid,f.task(uid,'ana'),2);
  const [path,tally] = [...f.docs].find(([path])=>path.includes('/functionalEvaluationTallies/'));
  f.docs.set(path,{...tally,record:{totals:[10,10]}});
  f.submit(f.chosen[2],f.task(f.chosen[2],'ana'),4);
  assert.equal(f.percentage('ana'),40/15*5*5);
});

test('notas recuperadas são contabilizadas no fluxo dos gestores e no desempenho funcional',()=>{
  const f=fixture({individualRetired:true});
  assert.throws(()=>f.publish('substitute'),/FK_EVALUATION_INPUT/);
  f.publish('team');
  const admin=f.act('francisco','ADMIN');
  assert.equal(admin.autoEvaluationOnly,true);
  assert.deepEqual(admin.groups.map(group=>group.group),['team']);
  assert.ok(f.act('marcio','TASKS').tasks.every(task=>task.kind==='self'));
  const campaign=f.docs.get('projects/fake/databases/(default)/documents/functionalEvaluationCampaigns/team').record.id;
  assert.throws(()=>f.submit('marcio',{group:'team',campaign,subjectUid:'ana',kind:'manager'},4),/FK_AUTH_DENIED/);

  const task=uid=>f.act(uid,'LEADERSHIP').tasks.find(person=>person.subjectUid==='ana');
  const digest=createHmac('sha256','fake-key').update(JSON.stringify(['functional-evaluation-v1',task('marcio').campaign,'ana','leadership','marcio'])).digest('hex');
  const path='projects/fake/databases/(default)/documents/functionalEvaluationReceipts/'+digest;
  f.docs.set(path,{record:{completed:true,scoreSource:'individual-2026',scoreUnits:192}});
  assert.equal(task('marcio'),undefined);
  assert.equal(f.percentage('ana'),null);
  f.submit('adriano',task('adriano'),4);
  f.submit('leonardo',task('leonardo'),2);
  const result=f.act('francisco','AVERAGES',{group:'team'}).leadershipMembers.find(person=>person.name==='Ana');
  assert.deepEqual(result.percentages,[80,100,50]);
  assert.equal(f.percentage('ana'),result.total);
  assert.deepEqual(f.act('marcio','AVERAGES',{group:'team'}).members.find(person=>person.name==='Ana'),{name:'Ana',percentage:result.total});
  f.setYear(2027);
  assert.equal(f.percentage('ana'),null);
});

test('a média usa as somas dos cinco itens em cada ficha e o máximo é vinte pontos',() => {
  const f = fixture();
  f.publish('team');
  const answers = [[4,4,4,4,4],[4,4,3,3,2],[1,2,3,2,1]];
  for (const [index,uid] of f.chosen.entries()) f.submit(uid,f.task(uid,'ana'),answers[index]);
  assert.equal(f.percentage('ana'),75);
});

test('o contrato recusa notas inválidas e campos extras',() => {
  const input={operation:'SUBMIT',group:'team',subjectUid:'ana',kind:'self',campaign:'a'.repeat(32),answers:[1,2,3,4,1]};
  assert.equal(validFunctionalEvaluationRequest(input),true);
  assert.equal(validFunctionalEvaluationRequest({...input,email:'unexpected'}),false);
  assert.equal(validFunctionalEvaluationRequest({...input,answers:[1,2,'3',4,1]}),false);
  assert.equal(validFunctionalEvaluationRequest({operation:'SELF_REPORT'}),true);
  assert.equal(validFunctionalEvaluationRequest({operation:'SELF_REPORT',group:'substitute'}),true);
  assert.equal(validFunctionalEvaluationRequest({operation:'SELF_REPORT',invalid:'team'}),false);
  assert.equal(validFunctionalEvaluationRequest({operation:'AVERAGES',group:'team'}),true);
  assert.equal(validFunctionalEvaluationRequest({operation:'AVERAGES',group:'resident'}),false);
  assert.equal(validFunctionalEvaluationRequest({operation:'LEADERSHIP'}),true);
  assert.equal(validFunctionalEvaluationRequest({...input,group:'leadership',kind:'leadership'}),true);
  assert.equal(validFunctionalEvaluationRequest({...input,group:'leadership',kind:'manager'}),false);
});

test('itens sem observação preservam o peso de cada gestor e o máximo de vinte pontos',()=>{
  const f=fixture();
  f.publish('team');
  const submit=(uid,kind,answers)=>{
    const {name,managerSlot,...task}=f.task(uid,'ana',kind);
    const input={operation:'SUBMIT',...task,questionnaireVersion:2,answers};
    assert.equal(validFunctionalEvaluationRequest(input),answers.some(Boolean)&&(kind!=='self'||answers.every(Boolean)));
    return f.act(uid,'SUBMIT',input);
  };
  assert.throws(()=>submit('ana','self',[4,4,4,4,0]),/FK_EVALUATION_INPUT/);
  assert.throws(()=>submit('marcio','manager',[0,0,0,0,0]),/FK_EVALUATION_INPUT/);
  submit('marcio','manager',[4,0,4,0,4]);
  f.submit('leonardo',f.task('leonardo','ana'),2);
  assert.equal(f.percentage('ana'),null);
  submit('adriano','manager',[3,4,0,0,0]);
  assert.equal(f.percentage('ana'),(4+2+3.5)/3*25);
  submit('ana','self',[3,3,3,3,3]);
  assert.equal(f.act('francisco','SELF_REPORT').members.find(person=>person.name==='Ana').questionnaireVersion,2);
});

test('A participação desativada sai da pendência de autoavaliação e do total da campanha',()=>{
 const disabled=[],f=fixture({individualRetired:true,disabled});
 f.publish('team');
 const before=f.act('francisco','ADMIN').groups[0].total;
 disabled.push('ana');
 assert.equal(f.act('francisco','ADMIN').groups[0].total,before-1);
 assert.equal(f.act('francisco','SELF_REPORT',{group:'team'}).members.some(p=>p.name==='Ana'),false);
 assert.equal(f.act('ana','TASKS').tasks.some(p=>p.kind==='self'),false);
});

test('participante voluntário fica fora da avaliação da liderança',()=>{
 const f=fixture({individualRetired:true,voluntary:['ana']});
 const tasks=f.act('francisco','LEADERSHIP').tasks;
 assert.ok(tasks.some(t=>t.subjectUid==='bia'));
 assert.ok(tasks.every(t=>t.subjectUid!=='ana'));
});
