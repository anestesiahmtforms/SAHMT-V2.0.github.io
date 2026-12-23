import test from 'node:test';
import assert from 'node:assert/strict';
import {createStrategicIndicatorRepository,strategicResult,strategicSeries} from '../src/strategic-indicator-data.js';

const id='strategic-reunioes-administrativas',occupancy='strategic-ocupacao-das-agendas';
const counts=(numerator,denominator,notes='')=>({mode:'COUNTS',numerator,denominator,percentage:null,notes});
const rate=percentage=>({mode:'RATE',numerator:null,denominator:null,percentage,notes:''});
const result=input=>strategicResult({indicatorId:id,input});

function fakeStore(){
 const values=new Map(),reads=[],writes=[];
 const snapshot=path=>({id:path.split('/').at(-1),exists:()=>values.has(path),data:()=>structuredClone(values.get(path))});
 let queue=Promise.resolve();
 const sdk={
  doc:(_, ...path)=>path.join('/'),collection:(_,name)=>name,
  where:(field,op,value)=>({field,op,value}),limit:value=>({limit:value}),
  query:(path,...constraints)=>({path,constraints}),
  getDocFromServer:async path=>{reads.push(path);return snapshot(path);},
  getDocsFromServer:async request=>{
   reads.push(request);
   const entries=[...values.keys()].filter(path=>path.startsWith(`${request.path}/`)&&path.split('/').length===2)
    .filter(path=>request.constraints.every(c=>!c.field||(c.op==='in'?c.value.includes(values.get(path)[c.field]):values.get(path)[c.field]===c.value)))
    .slice(0,request.constraints.find(c=>c.limit)?.limit??Infinity);
   return {docs:entries.map(snapshot)};
  },
  serverTimestamp:()=>({seconds:1234567890,nanoseconds:0}),
  runTransaction:(_,callback)=>{
   const job=queue.then(async()=>{
    const pending=[];
    const value=await callback({get:async path=>snapshot(path),set:(path,data)=>pending.push([path,structuredClone(data)])});
    for(const [path,data] of pending){values.set(path,data);writes.push(path);}
    return value;
   });
   queue=job.catch(()=>{});return job;
  }
 };
 const connect=(uid='admin',administrator=true,isCurrent=()=>true)=>{
  const auth={currentUser:{uid}};
  const repo=createStrategicIndicatorRepository({db:{},auth,uid,administrator,isCurrent,...sdk});
  return {repo,auth};
 };
 values.set('users/admin',{uid:'admin',active:true,access:true,role:'administrador_app'});
 values.set('users/member',{uid:'member',active:true,access:true,permissions:{}});
 values.set('users/reader-admin',{uid:'reader-admin',active:true,access:true,permissions:{admin:true}});
 return {values,reads,writes,sdk,connect};
}

test('contagens conservam valores, distinguindo zero real, falta de base e percentual informado',()=>{
 assert.deepEqual(result(counts(18,20)),{ratio:.9,status:'PROVISIONAL',N:18,D:20});
 assert.deepEqual(result(counts(0,20)),{ratio:0,status:'PROVISIONAL',N:0,D:20});
 assert.deepEqual(result(counts(0,0)),{ratio:null,status:'NO_BASE',N:0,D:0});
 assert.deepEqual(result(rate(87.5)),{ratio:.875,status:'INFORMED',N:null,D:null});
 assert.deepEqual(result(rate(0)),{ratio:0,status:'INFORMED',N:null,D:null});
});

test('somente ocupação aceita minutos fracionários e resultados acima de 100%',()=>{
 assert.deepEqual(strategicResult({indicatorId:occupancy,input:counts(120.5,100)}),{ratio:1.205,status:'PROVISIONAL',N:120.5,D:100});
 assert.equal(strategicResult({indicatorId:occupancy,input:rate(120)}).ratio,1.2);
 assert.equal(strategicResult({indicatorId:occupancy,input:counts(1000000,1)}).ratio,1000000);
 assert.equal(strategicResult({indicatorId:occupancy,input:counts(1000000,.5)}).status,'INCONSISTENT');
 for(const input of [counts(120,100),counts(.5,1),rate(100.1)])assert.equal(result(input).status,'INCONSISTENT');
 assert.equal(strategicResult({indicatorId:occupancy,input:counts(1,Number.MIN_VALUE)}).status,'INCONSISTENT');
 assert.equal(strategicResult({indicatorId:occupancy,input:counts(1,0)}).status,'INCONSISTENT');
});

test('campos ausentes, não numéricos ou incompatíveis nunca viram resultado zero',()=>{
 for(const input of [counts(null,20),counts('',20),counts(-1,20),counts(1,NaN),rate(null),rate('0'),rate(Infinity),
  {...counts(1,2),percentage:50},{...rate(50),denominator:2},{...counts(1,2),mode:'OTHER'}]){
  assert.deepEqual(result(input),{ratio:null,status:'INCONSISTENT',N:null,D:null});
 }
});

test('série anual mantém meses vazios e não inventa zero nem agrega competências diferentes',()=>{
 const rows=[{indicatorId:id,year:2026,month:2,version:1,input:counts(1,4)},
  {indicatorId:id,year:2025,month:3,version:1,input:counts(4,4)},
  {indicatorId:occupancy,year:2026,month:3,version:1,input:counts(12,10)}];
 const series=strategicSeries(rows,id,2026);
 assert.equal(series.length,12);
 assert.deepEqual(series[0].result,{ratio:null,status:'PENDING',N:null,D:null});
 assert.equal(series[1].result.ratio,.25);
 assert.equal(series[2].result.ratio,null);
});

test('acesso é confirmado no servidor e preserva o perfil administrativo existente',async()=>{
 const store=fakeStore();
 assert.deepEqual(await store.connect().repo.open(),{canWrite:true});
 assert.deepEqual(await store.connect('reader-admin',false).repo.open(),{canWrite:false});
 await assert.rejects(store.connect('member',false).repo.open(),/STRATEGIC_ACCESS_DENIED/);
 await assert.rejects(store.connect('member',true).repo.save({indicatorId:id,year:2026,month:1,input:counts(1,2),baseVersion:0}),/STRATEGIC_ACCESS_DENIED/);
 store.values.set('users/inactive',{uid:'inactive',active:false,access:true,role:'administrador_app'});
 await assert.rejects(store.connect('inactive').repo.open(),/STRATEGIC_ACCESS_DENIED/);
 assert.ok(store.reads.some(read=>typeof read==='object'&&read.constraints.some(c=>c.limit===1)));
 assert.equal(store.writes.length,0);
});

test('salvamento cria registro compartilhado e histórico versionado com autor e data',async()=>{
 const store=fakeStore(),first=store.connect().repo;
 const row=await first.save({indicatorId:id,year:2026,month:2,input:counts(18,20,'  Amostra mensal  '),baseVersion:0});
 assert.equal(row.version,1);assert.equal(row.result.ratio,.9);assert.equal(row.input.notes,'Amostra mensal');
 const path=`strategicIndicatorRecords/2026-02_${id}`;
 assert.deepEqual(store.values.get(path),store.values.get(`${path}/history/1`));
 assert.equal(store.values.get(path).updatedBy,'admin');assert.ok(store.values.get(path).updatedAt);
 assert.equal(Object.hasOwn(store.values.get(path),'result'),false);
 store.values.set('strategicIndicatorRecords/2026-02_strategic-controle-de-narcoticos',{...row,indicatorId:'strategic-controle-de-narcoticos'});
 const shared=await store.connect('reader-admin',false).repo.year(2026);
 assert.equal(shared.length,1);assert.equal(shared[0].result.ratio,.9);
 const updated=await first.save({indicatorId:id,year:2026,month:2,input:counts(19,20),baseVersion:1});
 assert.equal(updated.version,2);assert.equal(updated.result.ratio,.95);
 assert.equal(store.values.get(`${path}/history/1`).input.numerator,18);
 assert.equal(store.values.get(`${path}/history/2`).input.numerator,19);
 assert.equal(store.values.get(path).createdBy,'admin');
});

test('edição desatualizada falha sem sobrescrever o registro nem acrescentar histórico',async()=>{
 const store=fakeStore(),repo=store.connect().repo;
 const args={indicatorId:id,year:2026,month:1,input:counts(1,10),baseVersion:0};
 await repo.save(args);
 await assert.rejects(repo.save({...args,input:counts(2,10)}),/STRATEGIC_VERSION_CONFLICT/);
 assert.equal((await repo.year(2026))[0].input.numerator,1);
 assert.equal(store.writes.length,2);
});

test('usuário, formulário ou perfil sem autorização não grava',async()=>{
 const store=fakeStore(),session=store.connect();
 await session.repo.open();session.auth.currentUser={uid:'member'};
 await assert.rejects(session.repo.year(2026),/STRATEGIC_SESSION_CHANGED/);
 let current=true;
 const other=store.connect('admin',true,()=>current);
 await other.repo.open();current=false;
 await assert.rejects(other.repo.save({indicatorId:id,year:2026,month:1,input:counts(1,2),baseVersion:0}),/STRATEGIC_SESSION_CHANGED/);
 await assert.rejects(store.connect('admin',false).repo.save({indicatorId:id,year:2026,month:1,input:counts(1,2),baseVersion:0}),/STRATEGIC_WRITE_FORBIDDEN/);
 assert.equal(store.writes.length,0);
});

test('três indicadores adiados, competências e bases inválidas são rejeitados antes de escrever',async()=>{
 const store=fakeStore(),repo=store.connect().repo;
 const args={indicatorId:id,year:2026,month:1,input:counts(1,2),baseVersion:0};
 for(const indicatorId of ['strategic-encaixe-no-ambulatorio','strategic-retorno-no-ambulatorio','strategic-faturamento','unknown']){
  await assert.rejects(repo.save({...args,indicatorId}),/STRATEGIC_INDICATOR_UNAVAILABLE/);
 }
 for(const extra of [{year:1999},{year:2100},{year:'2026'},{month:0},{month:13},{month:1.5},{baseVersion:-1},{baseVersion:null},{input:counts(2,1)}]){
  await assert.rejects(repo.save({...args,...extra}),/STRATEGIC_(PERIOD|VERSION|INPUT)_INVALID/);
 }
 assert.equal(store.writes.length,0);
});

test('projeto real divergente é rejeitado antes de qualquer leitura ou escrita',async()=>{
 const store=fakeStore();
 for(const key of ['db','auth']){
  const args={db:{},auth:{currentUser:{uid:'admin'}},uid:'admin',administrator:true,...store.sdk};
  args[key].app={options:{projectId:'sahmt-17a16'}};
  const repo=createStrategicIndicatorRepository(args);
  await assert.rejects(repo.open(),/STRATEGIC_PROJECT_MISMATCH/);
 }
 assert.equal(store.reads.length,0);assert.equal(store.writes.length,0);
});

test('leitura pós-commit ausente ou incoerente não confirma sucesso, mantendo o registro gravado',async()=>{
 for(const reply of [null,{indicatorId:'another',year:2026,month:1,version:1},{indicatorId:id,year:2026,month:1,version:0}]){
  const store=fakeStore();
  const getDocFromServer=async path=>path.startsWith('strategicIndicatorRecords/')
   ? {exists:()=>reply!==null,data:()=>reply}:store.sdk.getDocFromServer(path);
  const repo=createStrategicIndicatorRepository({db:{},auth:{currentUser:{uid:'admin'}},uid:'admin',administrator:true,
   ...store.sdk,getDocFromServer});
  await assert.rejects(repo.save({indicatorId:id,year:2026,month:1,input:counts(1,10),baseVersion:0}),/STRATEGIC_SAVE_UNCONFIRMED/);
  assert.equal(store.writes.length,2);
  assert.equal(store.values.get(`strategicIndicatorRecords/2026-01_${id}`).version,1);
 }
});

test('falha de rede na confirmação distingue gravação concluída de confirmação pendente',async()=>{
 const store=fakeStore(),networkError=Object.assign(new Error('offline'),{code:'unavailable'});
 const getDocFromServer=async path=>{
  if(path.startsWith('strategicIndicatorRecords/'))throw networkError;
  return store.sdk.getDocFromServer(path);
 };
 const repo=createStrategicIndicatorRepository({db:{},auth:{currentUser:{uid:'admin'}},uid:'admin',administrator:true,
  ...store.sdk,getDocFromServer});
 await assert.rejects(repo.save({indicatorId:id,year:2026,month:1,input:counts(1,10),baseVersion:0}),
  error=>error.message==='STRATEGIC_SAVE_UNCONFIRMED'&&error.cause===networkError);
 assert.equal(store.writes.length,2);
});
