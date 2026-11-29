import {readFile} from 'node:fs/promises';import {before,after,beforeEach,test} from 'node:test';import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,limit,orderBy,query,serverTimestamp,setDoc,where} from 'firebase/firestore';
const [host,port]=String(process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:18493').split(':');let env;
const uid='fc-member',other='other-member';
const google=(user=uid,project='indicadores---sahmt')=>env.authenticatedContext(user,{firebase:{sign_in_provider:'google.com'},aud:project,iss:'https://securetoken.google.com/'+project,sub:user}).firestore();
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-sahmt-fc-performance',firestore:{host,port:Number(port),rules:await readFile(new URL('../firestore.fc.rules',import.meta.url),'utf8')}});});
after(async()=>env?.cleanup());
beforeEach(async()=>{await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await Promise.all([
 ...[uid,other,'admin'].map(id=>setDoc(doc(db,'users',id),{uid:id,active:true,access:true,permissions:{admin:id==='admin'}})),
 setDoc(doc(db,'fcPerformanceRuntime','state'),{enabled:true}),setDoc(doc(db,'fcPerformanceReference','team'),{maxPerformance:2}),
 ...[uid,other].flatMap(id=>[setDoc(doc(db,'fcPerformanceSummaries',id),{uid:id,performanceTotal:2}),
  ...['fcPerformanceAwards','fcPerformanceLedger'].map(name=>setDoc(doc(db,name,id),{uid:id,category:'PERFORMANCE',points:2}))]),
 setDoc(doc(db,'fcPerformanceSourceReceipts','private'),{uid,sourceId:'sensitive'}),
 setDoc(doc(db,'fcPerformanceLedger','governance'),{uid,category:'GOVERNANCE',points:1})]);});});
test('approved FC member reads own summary and bounded personal performance queries',async()=>{
 const db=google();await assertSucceeds(getDoc(doc(db,'fcPerformanceRuntime','state')));await assertSucceeds(getDoc(doc(db,'fcPerformanceReference','team')));
 await assertSucceeds(getDoc(doc(db,'fcPerformanceSummaries',uid)));
 for(const name of ['fcPerformanceAwards','fcPerformanceLedger']){const rows=await assertSucceeds(getDocs(query(collection(db,name),where('uid','==',uid),where('category','==','PERFORMANCE'),limit(200))));assert.equal(rows.size,1);}
});
test('FC member cannot read another UID, unbounded history, governance or source receipts',async()=>{
 const db=google();for(const name of ['fcPerformanceSummaries','fcPerformanceAwards','fcPerformanceLedger'])await assertFails(getDoc(doc(db,name,other)));
 await assertFails(getDocs(query(collection(db,'fcPerformanceLedger'),where('uid','==',uid),where('category','==','PERFORMANCE'))));
 await assertFails(getDocs(query(collection(db,'fcPerformanceLedger'),limit(200))));await assertFails(getDoc(doc(db,'fcPerformanceLedger','governance')));await assertFails(getDoc(doc(db,'fcPerformanceSourceReceipts','private')));
});
test('anonymous, same UID in FA/FB and revoked FC profile cannot read points',async()=>{
 for(const db of [env.unauthenticatedContext().firestore(),google(uid,'sahmt-17a16'),google(uid,'sahmt-gestao-5ae66')])await assertFails(getDoc(doc(db,'fcPerformanceSummaries',uid)));
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'users',uid),{uid,active:true,access:false}));await assertFails(getDoc(doc(google(),'fcPerformanceSummaries',uid)));
});
test('even an administrator cannot write balances, awards, receipts or runtime from the browser',async()=>{
 for(const user of [uid,'admin'])for(const name of ['fcPerformanceRuntime','fcPerformanceReference','fcPerformanceSummaries','fcPerformanceAwards','fcPerformanceLedger','fcPerformanceSourceReceipts'])await assertFails(setDoc(doc(google(user),name,user),{uid:user,category:'PERFORMANCE',points:999}));
});

test('FC folder blocks direct reads for members while administrators can inspect runtime',async()=>{
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'runtimePolicy','folders'),{schemaVersion:1,revision:1,disabled:['desempenho/fc']}));
 await assertFails(getDoc(doc(google(),'fcPerformanceRuntime','state')));
 await assertSucceeds(getDoc(doc(google('admin'),'fcPerformanceRuntime','state')));
 await assertFails(getDocs(query(collection(google(),'fcPerformanceAwards'),where('uid','==',uid),where('category','==','PERFORMANCE'),limit(200))));
 await assertSucceeds(getDoc(doc(google(),'users',uid)));
});

test('FC record siblings retain independent controls and the parent blocks both',async()=>{
 const policy=disabled=>env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  await setDoc(doc(db,'runtimePolicy','folders'),{schemaVersion:1,revision:2,disabled});
  await setDoc(doc(db,'users',uid),{uid,active:true,access:true,permissions:{occurrencesCatalogRead:true}});
  await setDoc(doc(db,'occurrenceCatalogs','current'),{active:true});
  await setDoc(doc(db,'qmentumAccess',uid),{uid,active:true,role:'manager'});
 });
 const db=google(),occurrence=doc(db,'occurrenceCatalogs','current'),qmentum=doc(db,'qmentumAccess',uid);
 await policy(['registros/ocorrencias']);
 await assertFails(getDoc(occurrence));
 await assertSucceeds(getDoc(qmentum));
 await policy(['registros/qmentum']);
 await assertSucceeds(getDoc(occurrence));
 await assertFails(getDoc(qmentum));
 await policy(['registros']);
 await assertFails(getDoc(occurrence));
 await assertFails(getDoc(qmentum));
 await assertFails(getDoc(doc(db,'fcPerformanceRuntime','state')));
});

test('client satisfaction stores private, independent receipts for the current report revisions',async()=>{
 const path=['clientSatisfactionReports','sahmt-2026-01'];
 const report={result:{total:100},analysis:'Análise',proposal:'Proposta inicial',action:'',version:1,proposalVersion:1,actionVersion:1,updatedBy:'admin',updatedAt:new Date()};
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),...path),report));
 const db=google(),admin=google('admin'),ref=doc(db,...path,'feedback',uid);
 await assertSucceeds(getDoc(doc(db,...path)));
 await assertFails(getDoc(doc(google(uid,'sahmt-17a16'),...path)));
 await assertFails(setDoc(ref,{actionVersion:1,actionAt:serverTimestamp()},{merge:true}));
 await assertSucceeds(setDoc(ref,{proposalVersion:1,proposalAt:serverTimestamp()},{merge:true}));
 await assertFails(setDoc(ref,{proposalVersion:1,proposalAt:serverTimestamp()},{merge:true}));
 await assertSucceeds(setDoc(ref,{suggestion:'Sugestão de teste',suggestionVersion:1,suggestedAt:serverTimestamp()},{merge:true}));
 await assertFails(getDoc(doc(google(other),...path,'feedback',uid)));
 const suggestions=db=>query(collection(db,...path,'feedback'),orderBy('suggestedAt','desc'),limit(15));
 await assertFails(getDocs(suggestions(db)));
 assert.equal((await assertSucceeds(getDocs(suggestions(admin)))).size,1);
 const revision={version:2,action:'Ação confirmada',actionVersion:2,updatedAt:serverTimestamp()};
 await assertFails(setDoc(doc(db,...path),revision,{merge:true}));
 await assertFails(setDoc(doc(admin,...path),{...revision,result:{total:999}},{merge:true}));
 await assertSucceeds(setDoc(doc(admin,...path),revision,{merge:true}));
 await assertSucceeds(setDoc(ref,{actionVersion:2,actionAt:serverTimestamp()},{merge:true}));
 assert.equal((await getDoc(ref)).data().proposalVersion,1);
 await assertFails(setDoc(ref,{proposalVersion:2,proposalAt:serverTimestamp()},{merge:true}));
});

test('ROP registers are scoped to a catalog item, a month and an active FC administrator',async()=>{
 const ref=(db,rop='profilaxia-tev',period='2026-11')=>doc(db,'ropIndicatorRecords',rop,'periods',period);
 const admin=google('admin'),member=google();
 const record=(version,fields={})=>({evaluated:10,compliant:9,notes:'Teste',version,updatedBy:'admin',updatedAt:serverTimestamp(),...fields});
 await assertSucceeds(getDoc(ref(admin)));
 await assertFails(getDoc(ref(member)));
 await assertFails(setDoc(ref(member),record(1,{updatedBy:uid})));
 await assertFails(setDoc(ref(admin,'invalid'),record(1)));
 await assertFails(setDoc(ref(admin,'profilaxia-tev','2026-13'),record(1)));
 await assertFails(setDoc(ref(admin),record(1,{compliant:11})));
 await assertSucceeds(setDoc(ref(admin),record(1)));
 await assertFails(setDoc(ref(admin),record(1)));
 await assertSucceeds(setDoc(ref(admin),record(2,{compliant:10})));
 assert.equal((await getDoc(ref(admin))).data().compliant,10);
 await assertSucceeds(setDoc(ref(admin,'profilaxia-tev','2026-12'),record(1,{evaluated:0,compliant:0})));
});
