import test from 'node:test';
import assert from 'node:assert/strict';
import {createRopIndicatorRepository,normalizeRopRecord,ropResult} from '../src/rop-indicator-data.js';
import {ropIndicatorIds} from '../src/rop-indicator-catalog.js';

const id='profilaxia-tev',period='2026-02',path=`ropIndicatorRecords/${id}/periods/${period}`;
const counts=(numerator=9,denominator=10)=>({mode:'COUNTS',numerator,denominator,percentage:null,notes:'Amostra'});
const rate=percentage=>({mode:'RATE',numerator:null,denominator:null,percentage,notes:'Percentual informado'});
const legacy=(extra={})=>({evaluated:10,compliant:9,notes:'Registro anterior',version:3,updatedBy:'original-admin',updatedAt:{seconds:123},...extra});

function fakeStore(){
 const values=new Map(),reads=[],writes=[];
 const snap=path=>({id:path.split('/').at(-1),exists:()=>values.has(path),data:()=>structuredClone(values.get(path))});
 const sdk={doc:(_,...segments)=>segments.join('/'),collection:(_,...segments)=>segments.join('/'),documentId:()=>'__name__',
  where:(field,op,value)=>({field,op,value}),limit:value=>({limit:value}),query:(path,...constraints)=>({path,constraints}),
  getDocFromServer:async path=>{reads.push(path);return snap(path);},
  getDocsFromServer:async request=>{
   reads.push(request);
   const paths=[...values.keys()].filter(path=>path.startsWith(`${request.path}/`)&&path.split('/').length===request.path.split('/').length+1)
    .filter(path=>request.constraints.every(c=>!c.field||(c.op==='>='?path.split('/').at(-1)>=c.value:path.split('/').at(-1)<=c.value)))
    .sort().slice(0,request.constraints.find(c=>c.limit)?.limit??Infinity);
   return {docs:paths.map(snap)};
  },serverTimestamp:()=>({seconds:999}),
  runTransaction:async(_,callback)=>{
   const pending=[];const result=await callback({get:async path=>snap(path),set:(path,data)=>pending.push([path,structuredClone(data)])});
   for(const [path,data]of pending){values.set(path,data);writes.push(path);}return result;
  }};
 values.set('users/admin',{uid:'admin',active:true,access:true,role:'administrador_app'});
 values.set('users/member',{uid:'member',active:true,access:true,permissions:{}});
 const connect=(options={})=>{
  const auth={currentUser:{uid:options.uid??'admin'}};
  return {auth,repo:createRopIndicatorRepository({db:{},auth,uid:auth.currentUser.uid,administrator:true,...sdk,...options})};
 };
 return {values,reads,writes,sdk,connect};
}

test('leitura do legado preserva contagens, competência e versão sem alterar o registro',()=>{
 const raw=legacy(),row=normalizeRopRecord(id,period,raw);
 assert.deepEqual(raw,legacy());assert.equal(row.indicatorId,id);assert.equal(row.year,2026);assert.equal(row.month,2);
 assert.equal(row.version,3);assert.equal(row.legacy,true);
 assert.deepEqual(row.input,{mode:'COUNTS',numerator:9,denominator:10,percentage:null,notes:'Registro anterior'});
 assert.deepEqual(row.result,{ratio:.9,status:'PROVISIONAL',N:9,D:10});
 assert.equal(normalizeRopRecord(id,period,null),null);
});

test('porcentagem informada nunca fabrica contagens e ausência de base não vira zero',()=>{
 assert.deepEqual(ropResult({indicatorId:id,input:rate(87.5)}),{ratio:.875,status:'INFORMED',N:null,D:null});
 assert.deepEqual(ropResult({indicatorId:id,input:counts(0,0)}),{ratio:null,status:'NO_BASE',N:0,D:0});
 assert.deepEqual(ropResult({indicatorId:id,input:counts(0,10)}),{ratio:0,status:'PROVISIONAL',N:0,D:10});
 for(const input of [counts(11,10),counts(.5,1),counts(1,0),counts(null,10),rate(101),rate('90'),rate(Infinity)])
  assert.equal(ropResult({indicatorId:id,input}).status,'INCONSISTENT');
});

test('ano vazio e consultas anuais usam todos os22IDs e intervalos de competência limitados',async()=>{
 const store=fakeStore(),repo=store.connect().repo;
 assert.deepEqual(await repo.year(2026),[]);
 store.values.set(path,legacy());
 store.values.set(`ropIndicatorRecords/${id}/periods/2025-12`,legacy());
 store.values.set(`ropIndicatorRecords/${ropIndicatorIds[0]}/periods/2026-11`,legacy({compliant:10}));
 const rows=await repo.year(2026);
 assert.equal(rows.length,2);assert.deepEqual(rows.map(row=>row.month),[2,11]);
 assert.equal(rows[0].result.ratio,.9);assert.equal(store.writes.length,0);
 const annualQueries=store.reads.filter(read=>read?.constraints?.some(c=>c.limit===12));
 assert.equal(annualQueries.length,44);
 assert.ok(annualQueries.every(read=>read.constraints.some(c=>c.op==='>='&&c.value==='2026-01')&&read.constraints.some(c=>c.op==='<='&&c.value==='2026-12')));
});

test('primeiro save novo preserva snapshot legado exato e avança versão com histórico atômico',async()=>{
 const store=fakeStore(),raw=legacy();store.values.set(path,raw);
 const row=await store.connect().repo.save({indicatorId:id,year:2026,month:2,input:counts(10,10),baseVersion:3});
 assert.equal(row.version,4);assert.equal(row.legacy,false);assert.equal(row.result.ratio,1);
 assert.deepEqual(store.values.get(`${path}/history/3`),raw);
 assert.deepEqual(store.values.get(`${path}/history/4`),store.values.get(path));
 assert.equal(store.values.get(path).evaluated,10);assert.equal(store.values.get(path).compliant,10);
 assert.equal(store.values.get(path).updatedBy,'admin');
 assert.equal(store.writes.length,3);
});

test('novo registro RATE e suas revisões mantêm aliases nulos e histórico imutável',async()=>{
 const store=fakeStore(),repo=store.connect().repo;
 const args={indicatorId:id,year:2026,month:2,input:rate(90),baseVersion:0};
 const row=await repo.save(args);assert.equal(row.result.ratio,.9);assert.equal(row.version,1);
 assert.equal(store.values.get(path).evaluated,null);assert.equal(store.values.get(path).compliant,null);
 assert.equal(Object.hasOwn(store.values.get(path),'result'),false);
 await repo.save({...args,input:rate(95),baseVersion:1});
 assert.equal(store.values.get(`${path}/history/1`).input.percentage,90);
 assert.equal(store.values.get(`${path}/history/2`).input.percentage,95);
 await assert.rejects(repo.save({...args,baseVersion:1}),/ROP_VERSION_CONFLICT/);
 assert.equal(store.values.get(path).version,2);
});

test('acesso continua administrativo e verificações de sessão/projeto precedem operações',async()=>{
 const store=fakeStore();
 assert.deepEqual(await store.connect({administrator:false}).repo.open(),{canWrite:false});
 await assert.rejects(store.connect({uid:'member'}).repo.open(),/ROP_ACCESS_DENIED/);
 const args={indicatorId:id,year:2026,month:2,input:counts(),baseVersion:0};
 await assert.rejects(store.connect({administrator:false}).repo.save(args),/ROP_WRITE_FORBIDDEN/);
 const session=store.connect();await session.repo.open();session.auth.currentUser={uid:'other'};
 await assert.rejects(session.repo.year(2026),/ROP_SESSION_CHANGED/);
 await assert.rejects(store.connect({db:{app:{options:{projectId:'wrong'}}}}).repo.open(),/ROP_PROJECT_MISMATCH/);
 for(const extra of [{indicatorId:'unknown'},{year:2100},{month:0},{baseVersion:null},{input:counts(20,10)}])
  await assert.rejects(store.connect().repo.save({...args,...extra}),/ROP_(INDICATOR_UNAVAILABLE|PERIOD_INVALID|VERSION_INVALID|INPUT_INVALID)/);
 assert.equal(store.writes.length,0);
});

test('leitura pós-commit ausente ou falha é informada como confirmação pendente',async()=>{
 for(const failure of ['missing','offline']){
  const store=fakeStore();
  const getDocFromServer=async ref=>{
   if(ref===path){if(failure==='offline')throw Error('offline');return {exists:()=>false,data:()=>undefined};}
   return store.sdk.getDocFromServer(ref);
  };
  const repo=store.connect({getDocFromServer}).repo;
  await assert.rejects(repo.save({indicatorId:id,year:2026,month:2,input:counts(),baseVersion:0}),/ROP_SAVE_UNCONFIRMED/);
  assert.equal(store.values.get(path).version,1);
 }
});

test('adaptador legado load/save conserva a interface anterior e usa a mesma transação',async()=>{
 const store=fakeStore();store.values.set(path,legacy());
 const repo=store.connect({ropId:id}).repo;
 assert.deepEqual(await repo.load(period),legacy());
 const row=await repo.save(period,{evaluated:20,compliant:19,notes:'Atualizado'},3);
 assert.equal(row.version,4);assert.equal(row.evaluated,20);assert.equal(row.compliant,19);
 assert.equal(store.values.get(`${path}/history/3`).compliant,9);
});
