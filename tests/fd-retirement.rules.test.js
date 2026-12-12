import {readFile} from 'node:fs/promises';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,setLogLevel} from 'firebase/firestore';

// Snapshot for regression testing only. This file is not a rules deployment target.
let env;
before(async()=>{
 const address=process.env.FIRESTORE_EMULATOR_HOST||'';
 assert.match(address,/^127\.0\.0\.1:\d+$/);
 setLogLevel('silent');
 env=await initializeTestEnvironment({projectId:'demo-sahmt-fd-audit',firestore:{
  host:'127.0.0.1',port:Number(address.split(':')[1]),
  rules:await readFile(new URL('./fixtures/fd-2026-12-12.rules',import.meta.url),'utf8')
 }});
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  for(const uid of ['member','admin','blocked'])await setDoc(doc(db,'users',uid),{uid,active:true,access:uid!=='blocked',permissions:{admin:uid==='admin'}});
  await setDoc(doc(db,'userCategories','test'),{uid:'member',email:'member@example.test'});
  await setDoc(doc(db,'userCategoryDefinitions','test'),{active:true});
  await setDoc(doc(db,'sahmtPerformanceRuntime','current'),{enabled:true});
 });
});
after(async()=>env?.cleanup());
const actor=uid=>env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:true}).firestore();

test('FD preserva a consulta das categorias com vínculo e bloqueia alterações pelo cliente',async()=>{
 for(const uid of ['admin','member']){
  const db=actor(uid);
  await assertSucceeds(getDoc(doc(db,'userCategories','test')));
  await assertSucceeds(getDoc(doc(db,'userCategoryDefinitions','test')));
  await assertFails(setDoc(doc(db,'userCategories','test'),{uid}));
 }
 await assertFails(getDoc(doc(actor('blocked'),'userCategoryDefinitions','test')));
});
test('FD impede leitura e lançamento direto de desempenho e indicadores no PWA',async()=>{
 for(const db of [actor('admin'),actor('member'),env.unauthenticatedContext().firestore()]){
  for(const collection of ['indicatorSnapshots','indicatorSnapshotHistory','indicatorJobs','sahmtPerformanceRuntime','sahmtPerformanceMembers',
   'sahmtPerformanceManual','sahmtDailyStages','fdPerformanceRuntime','fdPerformanceAwards','fdPerformanceLedger','functionalScoringRules']){
   const ref=doc(db,collection,'current');
   await assertFails(getDoc(ref));
   await assertFails(setDoc(ref,{enabled:true,points:8}));
  }
 }
});
