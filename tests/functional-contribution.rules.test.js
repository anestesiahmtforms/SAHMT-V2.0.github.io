import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assertFails,assertSucceeds,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,query,serverTimestamp,where,writeBatch} from 'firebase/firestore';

test('only the scoring administrator can write a grade with its exact total delta',async()=>{
 const env=await initializeTestEnvironment({
  projectId:'demo-sahmt-fk-contributions',
  firestore:{rules:await readFile(new URL('../firestore.fk.rules',import.meta.url),'utf8')}
 });
 const token={firebase:{sign_in_provider:'google.com'},email_verified:true};
 const owner=env.authenticatedContext('owner',{...token,email:'wx2064@gmail.com'}).firestore();
 const member=env.authenticatedContext('member',{...token,email:'member@example.test'}).firestore();
 const stranger=env.authenticatedContext('stranger',{...token,email:'stranger@example.test'}).firestore();
 const first='a'.repeat(64), second='b'.repeat(64);
 const scoreRef=(db,id)=>doc(db,'functionalContributionScores',id);
 const totalRef=db=>doc(db,'functionalContributionTotals','member');
 function write(db,id,cents,version,total,updatedBy='owner',source='indicators'){
  const commit=writeBatch(db),at=serverTimestamp();
  commit.set(scoreRef(db,id),{id,uid:'member',source,title:'Contribuição de teste',cents,version,updatedBy,updatedAt:at});
  if(total!==null)commit.set(totalRef(db),{uid:'member',cents:total,lastScore:id,updatedAt:at});
  return commit.commit();
 }
 try{
  await assertFails(write(member,first,125,1,125,'member'));
  await assertFails(write(owner,first,100,1,100,'owner','documents'));
  await assertFails(write(owner,first,100,1,100,'owner','occurrences'));
  await assertFails(write(owner,first,125,1,null));
  await assertFails(write(owner,first,125,1,130));
  await assertSucceeds(write(owner,first,125,1,125));
  await assertSucceeds(write(owner,second,300,1,425));
  await assertFails(write(owner,first,100,2,450));
  await assertSucceeds(write(owner,first,100,2,400));
  assert.equal((await assertSucceeds(getDoc(totalRef(member)))).data().cents,400);
  assert.equal((await assertSucceeds(getDocs(query(collection(member,'functionalContributionScores'),where('uid','==','member'))))).size,2);
  await assertFails(getDoc(totalRef(stranger)));
  await assertFails(getDoc(scoreRef(stranger,first)));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore(),batch=writeBatch(db);
   batch.set(totalRef(db),{uid:'member',cents:-300});
   await batch.commit();
  });
  const third='c'.repeat(64);
  await assertFails(write(owner,third,-100,1,-400));
  await assertFails(write(owner,third,200,1,0));
  await assertSucceeds(write(owner,third,200,1,-100));
  await assertSucceeds(write(owner,third,500,2,200));
 }finally{await env.cleanup();}
});

test('a consolidated scoring rule requires a matching immutable revision',async()=>{
 const env=await initializeTestEnvironment({
  projectId:'demo-sahmt-fk-contributions',
  firestore:{rules:await readFile(new URL('../firestore.fk.rules',import.meta.url),'utf8')}
 });
 const token={firebase:{sign_in_provider:'google.com'},email_verified:true};
 const owner=env.authenticatedContext('owner',{...token,email:'wx2064@gmail.com'}).firestore();
 const member=env.authenticatedContext('member',{...token,email:'member@example.test'}).firestore();
 function save(db,{id='event-report',version=1,points=3,revisions=[],updatedBy='owner'}={}){
  const batch=writeBatch(db),updatedAt=serverTimestamp();
  batch.set(doc(db,'functionalScoringRules',id),{module:'Ocorrências',activity:'Registro',points,version,updatedAt,updatedBy,
   ...(revisions===null?{}:{revisions})});
  return batch.commit();
 }
 try{
  await assertSucceeds(save(owner,{revisions:null}));
  await assertFails(save(member,{updatedBy:'member'}));
  await assertSucceeds(save(owner,{version:2}));
  const rule=await getDoc(doc(owner,'functionalScoringRules','event-report'));
  const {points,version,updatedAt}=rule.data();
  await assertFails(save(owner,{version:3,points:0}));
  await assertSucceeds(save(owner,{version:3,points:0,revisions:[{points,version,updatedAt}]}));
  await assertFails(save(owner,{version:4,points:5,revisions:null}));
  await assertSucceeds(save(owner,{id:'absence-debit',revisions:null}));
  const id='SURVEY-example';
  await env.withSecurityRulesDisabled(async ctx=>{
   await save(ctx.firestore(),{id,revisions:null});
  });
  const prior=(await getDoc(doc(owner,'functionalScoringRules',id))).data();
  const history=[{points:3,version:1,updatedAt:prior.updatedAt,baseline:true}];
  await assertFails(save(owner,{id,version:2,revisions:null}));
  await assertFails(save(owner,{id,version:2,revisions:[]}));
  await assertSucceeds(save(owner,{id,version:2,points:5,revisions:history}));
  await assertFails(save(owner,{id,version:3,revisions:history}));
  await assertSucceeds(save(owner,{id:'TRAINING'}));
  await assertSucceeds(save(owner,{id:'TRAINING-exemplo~2'}));
  await assertFails(save(owner,{id:'custom-livre',revisions:null}));
  await env.withSecurityRulesDisabled(ctx=>save(ctx.firestore(),{id:'custom-existente',revisions:null}));
  await assertSucceeds(getDoc(doc(owner,'functionalScoringRules','custom-existente')));
  await assertFails(save(owner,{id:'custom-existente',version:2,revisions:null}));
 }finally{await env.cleanup();}
});
