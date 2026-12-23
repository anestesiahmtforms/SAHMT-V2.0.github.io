import {readFile} from 'node:fs/promises';
import {before,after,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,deleteDoc,doc,getDoc,getDocFromServer,getDocs,getDocsFromServer,limit,query,runTransaction,
 serverTimestamp,setDoc,where,writeBatch} from 'firebase/firestore';
import {STRATEGIC_INDICATORS} from '../src/strategic-indicator-catalog.js';
import {createStrategicIndicatorRepository} from '../src/strategic-indicator-data.js';

const [host,portText]=(process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:18493').split(':');
const indicatorId='strategic-reunioes-administrativas',occupancyId='strategic-ocupacao-das-agendas';
const countInput=(numerator=9,denominator=10)=>({mode:'COUNTS',numerator,denominator,percentage:null,notes:'Amostra sintética'});
let env;
const google=(uid,claims={})=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'},
 aud:'indicadores---sahmt',iss:'https://securetoken.google.com/indicadores---sahmt',sub:uid,...claims}).firestore();
const repo=(db,uid='admin',administrator=true)=>createStrategicIndicatorRepository({db:{app:{options:{projectId:'indicadores---sahmt'}}},uid,administrator,
 auth:{currentUser:{uid}},isCurrent:()=>true,collection:(_,name)=>collection(db,name),doc:(_,...path)=>doc(db,...path),
 getDocFromServer,getDocsFromServer,limit,query,runTransaction:(_,callback)=>runTransaction(db,callback),serverTimestamp,where});
const recordPath=(id=indicatorId,month=1)=>`strategicIndicatorRecords/2026-${String(month).padStart(2,'0')}_${id}`;
const saveArgs=(extra={})=>({indicatorId,year:2026,month:1,input:countInput(),baseVersion:0,...extra});
const payload=(extra={})=>({schemaVersion:1,indicatorId,year:2026,month:1,version:1,input:countInput(),
 createdBy:'admin',createdAt:serverTimestamp(),updatedBy:'admin',updatedAt:serverTimestamp(),...extra});
async function pairedWrite(db,data=payload(),path=recordPath()){
 const batch=writeBatch(db);batch.set(doc(db,path),data);batch.set(doc(db,`${path}/history/${data.version}`),data);return batch.commit();
}

before(async()=>{env=await initializeTestEnvironment({projectId:'demo-sahmt-strategic-indicators',firestore:{host,port:Number(portText),
 rules:await readFile(new URL('../firestore.fc.rules',import.meta.url),'utf8')}});});
after(async()=>env?.cleanup());
beforeEach(async()=>{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  await Promise.all([
   setDoc(doc(db,'users/admin'),{uid:'admin',active:true,access:true,role:'administrador_app'}),
   setDoc(doc(db,'users/member'),{uid:'member',active:true,access:true,permissions:{}}),
   setDoc(doc(db,'users/permission-admin'),{uid:'permission-admin',active:true,access:true,permissions:{admin:true}}),
   setDoc(doc(db,'users/inactive'),{uid:'inactive',active:false,access:true,role:'administrador_app'})
  ]);
 });
});

test('os 13 indicadores admitem percentuais, mantendo a restrição de contagens e de perfil',async()=>{
 const db=google('admin'),admin=repo(db);
 for(const {id,pendingDefinition} of STRATEGIC_INDICATORS){
  const input={mode:'RATE',percentage:42.35,numerator:null,denominator:null,notes:''};
  const saved=await admin.save(saveArgs({indicatorId:id,input}));
  assert.equal(saved.input.percentage,42.35);
  if(pendingDefinition)await assertFails(pairedWrite(db,payload({indicatorId:id,month:2}),recordPath(id,2)));
 }
});

test('administrador registra e outro administrador consulta o mesmo resultado, com histórico e timestamp do servidor',async()=>{
 const db=google('admin'),admin=repo(db);
 assert.deepEqual(await admin.open(),{canWrite:true});
 const saved=await admin.save(saveArgs());
 assert.equal(saved.result.ratio,.9);assert.equal(saved.result.status,'PROVISIONAL');
 assert.equal(saved.version,1);assert.equal(saved.updatedBy,'admin');assert.ok(saved.updatedAt.toMillis()>0);
 const reader=repo(google('permission-admin'),'permission-admin',false);
 assert.deepEqual(await reader.open(),{canWrite:false});
 const rows=await reader.year(2026);assert.equal(rows.length,1);assert.equal(rows[0].result.ratio,.9);
 const history=(await getDoc(doc(db,`${recordPath()}/history/1`))).data();
 const current=(await getDoc(doc(db,recordPath()))).data();assert.deepEqual(history,current);
 assert.equal(Object.hasOwn(current,'result'),false);
});

test('papéis, atividade, provedor e audiência FC são aplicados no servidor',async()=>{
 await assertSucceeds(repo(google('permission-admin'),'permission-admin',true).save(saveArgs()));
 await assert.rejects(repo(google('member'),'member',true).save(saveArgs({month:2})),/STRATEGIC_ACCESS_DENIED/);
 await assertFails(pairedWrite(google('member'),payload({createdBy:'member',updatedBy:'member',month:2}),recordPath(indicatorId,2)));
 for(const db of [google('member'),google('inactive'),google('missing'),google('admin',{aud:'other-project'}),
  google('admin',{firebase:{sign_in_provider:'custom'}}),env.unauthenticatedContext().firestore()]){
  await assertFails(getDoc(doc(db,recordPath())));
 }
});

test('fechamento de registros bloqueia a equipe e preserva a exceção administrativa existente',async()=>{
 await repo(google('admin')).save(saveArgs());
 await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'runtimePolicy/folders'),{schemaVersion:1,revision:1,disabled:['registros']}));
 await assertFails(getDoc(doc(google('member'),recordPath())));
 await assertSucceeds(getDoc(doc(google('admin'),recordPath())));
});

test('coleção aceita somente os 14 indicadores definidos e dados numéricos coerentes',async()=>{
 const db=google('admin');
 for(const id of ['strategic-encaixe-no-ambulatorio','strategic-retorno-no-ambulatorio','strategic-faturamento','unknown'])
  await assertFails(pairedWrite(db,payload({indicatorId:id}),recordPath(id)));
 for(const input of [countInput(11,10),countInput(.5,1),countInput(-1,10),countInput(null,10),
  {...countInput(),percentage:90},{mode:'RATE',numerator:null,denominator:null,percentage:100.1,notes:''},
  {...countInput(),extra:'campo inesperado'}])await assertFails(pairedWrite(db,payload({input})));
 await assertFails(pairedWrite(db,payload({year:1999})));
 await assertFails(pairedWrite(db,payload({month:13})));
 await assertFails(pairedWrite(db,payload({result:{ratio:1,status:'VALID'}})));
 await assertFails(pairedWrite(db,payload(),recordPath(indicatorId,2)));
 await assertFails(pairedWrite(db,payload({indicatorId:occupancyId,input:countInput(1,Number.MIN_VALUE)}),recordPath(occupancyId)));
 await assertFails(pairedWrite(db,payload({indicatorId:occupancyId,input:countInput(1000000,.5)}),recordPath(occupancyId)));
 await assertFails(pairedWrite(db,payload({indicatorId:occupancyId,input:countInput(1,0)}),recordPath(occupancyId)));
});

test('ocupação guarda minutos fracionários e mais de 100%; denominador zero fica sem resultado',async()=>{
 const repository=repo(google('admin'));
 const row=await repository.save(saveArgs({indicatorId:occupancyId,input:countInput(120.5,100)}));
 assert.equal(row.result.ratio,1.205);
 const informed=await repository.save(saveArgs({indicatorId:occupancyId,baseVersion:1,
  input:{mode:'RATE',numerator:null,denominator:null,percentage:120,notes:''}}));
 assert.equal(informed.result.ratio,1.2);assert.equal(informed.result.status,'INFORMED');
 const empty=await repository.save(saveArgs({input:countInput(0,0)}));
 assert.equal(empty.result.ratio,null);assert.equal(empty.result.status,'NO_BASE');
});

test('registro e histórico precisam ser gravados juntos; auditoria não pode ser forjada ou apagada',async()=>{
 const db=google('admin'),path=recordPath();
 await assertFails(setDoc(doc(db,path),payload()));
 await assertFails(setDoc(doc(db,`${path}/history/1`),payload()));
 await assertFails(pairedWrite(db,payload({createdBy:'someone-else'})));
 await assertFails(pairedWrite(db,payload({updatedAt:new Date(0)})));
 await repo(db).save(saveArgs());
 const stored=(await getDoc(doc(db,path))).data();
 await assertFails(setDoc(doc(db,path),{...stored,version:2,input:countInput(8,10),updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(db,`${path}/history/1`),{...stored,input:countInput(8,10)}));
 await assertFails(setDoc(doc(db,`${path}/history/2`),{...stored,version:2,updatedAt:serverTimestamp()}));
 await assertFails(deleteDoc(doc(db,path)));
 await assertFails(deleteDoc(doc(db,`${path}/history/1`)));
});

test('duas edições simultâneas preservam a primeira e rejeitam a versão obsoleta',async()=>{
 const db=google('admin'),first=repo(db),second=repo(google('permission-admin'),'permission-admin',true);
 const settled=await Promise.allSettled([first.save(saveArgs()),second.save(saveArgs({input:countInput(8,10)}))]);
 assert.equal(settled.filter(item=>item.status==='fulfilled').length,1);
 assert.match(settled.find(item=>item.status==='rejected').reason.message,/STRATEGIC_VERSION_CONFLICT/);
 const winner=settled.find(item=>item.status==='fulfilled').value;
 const next=await first.save(saveArgs({baseVersion:1,input:countInput(7,10)}));
 assert.equal(next.version,2);assert.equal(next.createdBy,winner.createdBy);
 await assert.rejects(second.save(saveArgs({baseVersion:1,input:countInput(6,10)})),/STRATEGIC_VERSION_CONFLICT/);
 const history=await getDocs(query(collection(db,`${recordPath()}/history`),limit(100)));
 assert.deepEqual(history.docs.map(item=>item.data().version).sort(),[1,2]);
 assert.equal((await first.year(2026))[0].input.numerator,7);
});

test('leituras de listas têm limite e não liberam outras coleções ou escrita de perfil',async()=>{
 const db=google('permission-admin');
 await assertSucceeds(getDocs(query(collection(db,'strategicIndicatorRecords'),where('year','==',2026),limit(204))));
 await assertFails(getDocs(collection(db,'strategicIndicatorRecords')));
 await assertFails(getDocs(query(collection(db,'strategicIndicatorRecords'),limit(205))));
 await assertFails(getDocs(query(collection(google('member'),'strategicIndicatorRecords'),limit(1))));
 await assertFails(setDoc(doc(db,'users/member'),{uid:'member',active:true,access:true,role:'administrador_app'}));
 await assertFails(setDoc(doc(db,'indicators/strategic'),{value:1}));
});
