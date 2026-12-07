import {readFile} from 'node:fs/promises';
import {before,after,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {collection,deleteDoc,doc,documentId,getDoc,getDocFromServer,getDocs,getDocsFromServer,limit,query,
 runTransaction,serverTimestamp,setDoc,where,writeBatch} from 'firebase/firestore';
import {createRopIndicatorRepository} from '../src/rop-indicator-data.js';

const [host,portText]=(process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:18493').split(':');
const id='profilaxia-tev',period='2026-02',path=`ropIndicatorRecords/${id}/periods/${period}`;
const counts=(N=9,D=10)=>({mode:'COUNTS',numerator:N,denominator:D,percentage:null,notes:'Sintético'});
const rate=percentage=>({mode:'RATE',numerator:null,denominator:null,percentage,notes:'Percentual'});
const oldData=(version=1,extra={})=>({evaluated:10,compliant:9,notes:'Legado',version,updatedBy:'admin',updatedAt:serverTimestamp(),...extra});
const newData=(input=counts(),version=1,extra={})=>({schemaVersion:2,input,evaluated:input.denominator,compliant:input.numerator,
 notes:input.notes,version,updatedBy:'admin',updatedAt:serverTimestamp(),...extra});
const args=(extra={})=>({indicatorId:id,year:2026,month:2,input:counts(),baseVersion:0,...extra});
let env;
const google=(uid='admin',claims={})=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'},aud:'indicadores---sahmt',
 iss:'https://securetoken.google.com/indicadores---sahmt',sub:uid,...claims}).firestore();
const repository=(database,uid='admin',administrator=true)=>createRopIndicatorRepository({db:{app:{options:{projectId:'indicadores---sahmt'}}},
 uid,administrator,auth:{currentUser:{uid}},isCurrent:()=>true,doc:(_,...parts)=>doc(database,...parts),
 collection:(_,...parts)=>collection(database,...parts),documentId,getDocFromServer,getDocsFromServer,limit,query,
 runTransaction:(_,callback)=>runTransaction(database,callback),serverTimestamp,where});
async function paired(db,data=newData(),refPath=path){
 const batch=writeBatch(db);batch.set(doc(db,refPath),data);batch.set(doc(db,`${refPath}/history/${data.version}`),data);return batch.commit();
}
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-sahmt-rop-indicators',firestore:{host,port:Number(portText),
 rules:await readFile(new URL('../firestore.fc.rules',import.meta.url),'utf8')}});});
after(async()=>env?.cleanup());
beforeEach(async()=>{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();await Promise.all([
   setDoc(doc(db,'users/admin'),{uid:'admin',active:true,access:true,role:'administrador_app'}),
   setDoc(doc(db,'users/second-admin'),{uid:'second-admin',active:true,access:true,permissions:{admin:true}}),
   setDoc(doc(db,'users/member'),{uid:'member',active:true,access:true,permissions:{}}),
   setDoc(doc(db,'users/inactive'),{uid:'inactive',active:false,access:true,role:'administrador_app'})
  ]);
 });
});

test('consulta anual vazia ou com legado é compartilhada entre administradores e não altera dados',async()=>{
 const db=google(),repo=repository(db);assert.deepEqual(await repo.year(2026),[]);
 await assertSucceeds(setDoc(doc(db,path),oldData()));
 await assertSucceeds(setDoc(doc(db,`ropIndicatorRecords/${id}/periods/2025-12`),oldData()));
 const raw=(await getDoc(doc(db,path))).data();
 const other=repository(google('second-admin'),'second-admin',false);
 assert.deepEqual(await other.open(),{canWrite:false});
 const rows=await other.year(2026);assert.equal(rows.length,1);assert.equal(rows[0].result.ratio,.9);assert.equal(rows[0].legacy,true);
 assert.deepEqual((await getDoc(doc(db,path))).data(),raw);
});

test('primeira edição nova conserva snapshot legado exato e inicia histórico sem reescrever outros meses',async()=>{
 const db=google();await setDoc(doc(db,path),oldData());await setDoc(doc(db,path),oldData(2,{compliant:8}));
 const previous=(await getDoc(doc(db,path))).data();
 const saved=await repository(db).save(args({baseVersion:2,input:counts(10,10)}));
 assert.equal(saved.version,3);assert.equal(saved.result.ratio,1);assert.equal(saved.schemaVersion,2);
 assert.deepEqual((await getDoc(doc(db,`${path}/history/2`))).data(),previous);
 assert.deepEqual((await getDoc(doc(db,`${path}/history/3`))).data(),(await getDoc(doc(db,path))).data());
 await assertFails(setDoc(doc(db,path),oldData(4)));
 await assertFails(setDoc(doc(db,`${path}/history/2`),oldData(2)));
});

test('RATE guarda percentual com aliases nulos e N0/D0 permanece sem base',async()=>{
 const db=google(),repo=repository(db),saved=await repo.save(args({input:rate(95.5)}));
 assert.equal(saved.result.ratio,.955);assert.equal(saved.result.status,'INFORMED');
 const raw=(await getDoc(doc(db,path))).data();assert.equal(raw.evaluated,null);assert.equal(raw.compliant,null);
 assert.equal(Object.hasOwn(raw,'result'),false);
 const zero=await repo.save(args({baseVersion:1,input:counts(0,0)}));
 assert.equal(zero.result.ratio,null);assert.equal(zero.result.status,'NO_BASE');
});

test('registros novos requerem histórico correspondente e o histórico não é editável ou apagável',async()=>{
 const db=google();
 await assertFails(setDoc(doc(db,path),newData()));
 await assertFails(setDoc(doc(db,`${path}/history/1`),newData()));
 await assertFails(paired(db,newData(counts(),1,{updatedBy:'someone-else'})));
 await assertFails(paired(db,newData(counts(),1,{updatedAt:new Date(0)})));
 await repository(db).save(args());
 await assertFails(setDoc(doc(db,path),newData(counts(10,10),2)));
 await assertFails(setDoc(doc(db,`${path}/history/1`),newData(counts(10,10))));
 await assertFails(deleteDoc(doc(db,path)));await assertFails(deleteDoc(doc(db,`${path}/history/1`)));
});

test('upgrade não pode omitir ou falsificar a cópia anterior do legado',async()=>{
 const db=google();await setDoc(doc(db,path),oldData());
 await assertFails(paired(db,newData(counts(10,10),2)));
 const batch=writeBatch(db),next=newData(counts(10,10),2);
 batch.set(doc(db,path),next);batch.set(doc(db,`${path}/history/2`),next);
 batch.set(doc(db,`${path}/history/1`),oldData(1,{compliant:1}));
 await assertFails(batch.commit());
 assert.equal((await getDoc(doc(db,path))).data().compliant,9);
});

test('somente admin FC ativo consulta ou grava; leituras anuais são limitadas por ROP',async()=>{
 const db=google();await repository(db).save(args());
 for(const blocked of [google('member'),google('inactive'),google('missing'),google('admin',{aud:'wrong'}),
  google('admin',{firebase:{sign_in_provider:'custom'}}),env.unauthenticatedContext().firestore()]){
  await assertFails(getDoc(doc(blocked,path)));
  await assertFails(getDocs(query(collection(blocked,`ropIndicatorRecords/${id}/periods`),limit(12))));
 }
 await assertFails(getDocs(collection(db,`ropIndicatorRecords/${id}/periods`)));
 await assertFails(getDocs(query(collection(db,`ropIndicatorRecords/${id}/periods`),limit(13))));
 await assertFails(paired(db,newData(),'ropIndicatorRecords/unknown/periods/2026-02'));
 await assertFails(paired(db,newData(),`ropIndicatorRecords/${id}/periods/2026-13`));
});

test('servidor rejeita contagens inválidas, percentuais fora de0–100 e aliases falsos',async()=>{
 const db=google();
 for(const input of [counts(11,10),counts(.5,1),counts(1,0),counts(-1,10),counts(null,10),rate(101),rate(-1),
  {...rate(90),numerator:9}, {...counts(),percentage:90}])await assertFails(paired(db,newData(input)));
 await assertFails(paired(db,newData(rate(90),1,{evaluated:10,compliant:9})));
 await assertFails(paired(db,newData(counts(),1,{compliant:10})));
 await assertFails(paired(db,newData(counts(),1,{result:{ratio:1,status:'VALID'}})));
});

test('duas transações concorrentes preservam uma gravação e sinalizam a versão desatualizada',async()=>{
 const db=google(),first=repository(db),second=repository(google('second-admin'),'second-admin');
 const results=await Promise.allSettled([first.save(args()),second.save(args({input:counts(8,10)}))]);
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.match(results.find(result=>result.status==='rejected').reason.message,/ROP_VERSION_CONFLICT/);
 await first.save(args({baseVersion:1,input:counts(10,10)}));
 await assert.rejects(second.save(args({baseVersion:1})),/ROP_VERSION_CONFLICT/);
 const history=await getDocs(query(collection(db,`${path}/history`),limit(100)));
 assert.equal(history.docs.length,2);assert.equal((await getDoc(doc(db,path))).data().compliant,10);
});
