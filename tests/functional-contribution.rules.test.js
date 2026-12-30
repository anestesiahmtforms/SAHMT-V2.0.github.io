import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assertFails,assertSucceeds,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,query,serverTimestamp,setDoc,where,writeBatch} from 'firebase/firestore';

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
  const previewUid='dpQQwbRSRwUY9pQCTDgjQhGRO5g2';
  const preview=env.authenticatedContext(previewUid,{...token,email:'wx2064@gmail.com'}).firestore();
  await assertFails(save(preview,{id:'fi-action-minimum',points:2,updatedBy:previewUid}));
  await assertSucceeds(save(owner,{revisions:null}));
  await assertFails(save(member,{updatedBy:'member'}));
  await assertSucceeds(save(owner,{version:2}));
  const rule=await getDoc(doc(owner,'functionalScoringRules','event-report'));
  const {points,version,updatedAt}=rule.data();
  await assertFails(save(owner,{version:3,points:0}));
  await assertSucceeds(save(owner,{version:3,points:0,revisions:[{points,version,updatedAt}]}));
  await assertFails(save(owner,{version:4,points:5,revisions:null}));
  await assertSucceeds(save(owner,{id:'absence-debit',revisions:null}));
  for (const [table,id] of [['functionalSatisfactionReports','2026-1'],['functionalSatisfaction','2026-1'],['functionalSatisfactionReceipts','user'],['functionalQuiz','bank'],['functionalQuiz','window'],['functionalQuizProgress','member']]) {
    await assertFails(getDoc(doc(member,table,id)));
    await assertFails(setDoc(doc(member,table,id),{active:true}));
    await assertFails(getDoc(doc(owner,table,id)));
    await assertFails(setDoc(doc(owner,table,id),{active:true}));
  }
  await assertFails(save(owner,{id:'satisfaction-interaction-minimum',points:0,revisions:null}));
  await assertSucceeds(save(owner,{id:'satisfaction-interaction-minimum',points:0}));
  for(const key of ['satisfaction-result-ack','satisfaction-actions-ack','fi-quiz-bonus','fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack']){
    await assertFails(save(member,{id:key,updatedBy:'member'}));
    await assertFails(save(owner,{id:key,points:0}));
    await assertFails(save(owner,{id:key,revisions:null}));
    await assertSucceeds(save(owner,{id:key,points:2}));
    await assertFails(save(owner,{id:key,version:2,points:4}));
    await assertFails(getDoc(doc(member,'functionalScoringRules',key)));
  }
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
  for(const id of ['document-read','document-exam','event-pre','event-final','indicator-input','indicator-analysis','indicator-pre','indicator-final',
    'participation-climate','participation-stress','participation-epidemiological','professional-proof','vaccination-history','vaccination-proof','obligation-self','obligation-late','obligation-monthly']){
    await assertFails(save(owner,{id,revisions:null}));
    await assertFails(save(member,{id,updatedBy:'member'}));
    await assertSucceeds(save(owner,{id,points:0}));
    const first=(await getDoc(doc(owner,'functionalScoringRules',id))).data();
    await assertFails(save(owner,{id,version:2,points:5}));
    await assertSucceeds(save(owner,{id,version:2,points:5,revisions:[{points:0,version:1,updatedAt:first.updatedAt}]}));
    await assertFails(save(owner,{id,version:3,revisions:null}));
  }
  await assertFails(getDoc(doc(member,'functionalScoringRules','obligation-late')));
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'functionalProfiles','member'),{uid:'member'}));
  for(const id of ['obligation-self','obligation-late','obligation-monthly']){
   await assertSucceeds(getDoc(doc(member,'functionalScoringRules',id)));
  }
  await assertFails(getDoc(doc(member,'functionalScoringRules','document-read')));
  await assertFails(getDocs(collection(member,'functionalScoringRules')));
  await assertSucceeds(save(owner,{id:'TRAINING'}));
  await assertSucceeds(save(owner,{id:'TRAINING-exemplo~2'}));
  await assertFails(save(owner,{id:'custom-livre',revisions:null}));
  await env.withSecurityRulesDisabled(ctx=>save(ctx.firestore(),{id:'custom-existente',revisions:null}));
  await assertSucceeds(getDoc(doc(owner,'functionalScoringRules','custom-existente')));
  await assertFails(save(owner,{id:'custom-existente',version:2,revisions:null}));
 }finally{await env.cleanup();}
});

test('only the administrator can post an immutable themed adjustment with the exact aggregate change',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-sahmt-fk-contributions',
  firestore:{rules:await readFile(new URL('../firestore.fk.rules',import.meta.url),'utf8')}});
 const token={firebase:{sign_in_provider:'google.com'},email_verified:true};
 const owner=env.authenticatedContext('owner',{...token,email:'wx2064@gmail.com'}).firestore();
 const member=env.authenticatedContext('adjustment-member',{...token,email:'member@example.test'}).firestore();
 const manager=env.authenticatedContext('manager',{...token,email:'manager@example.test',admin:true}).firestore();
 const stamp=Date.now(),id='d'.repeat(64),theme='Checklist diário',reason='Correção de teste';
 const score='functionalContributionScores/'+id,total='functionalContributionTotals/adjustment-member';
 const adjustment=(db,actor,cents,sum,options={},entryId=id)=>{
  const batch=writeBatch(db),updatedAt=serverTimestamp();
  batch.set(doc(db,'functionalContributionScores',entryId),{id:entryId,uid:'adjustment-member',source:'administrative-adjustment',theme,reason,
   title:'Ajuste administrativo · '+theme+' · '+reason,updatedBy:actor,updatedAt,version:1,cents,...options});
  batch.set(doc(db,total),{uid:'adjustment-member',cents:sum,lastScore:entryId,updatedAt});
  return batch.commit();
 };
 try{
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,'functionalPerformanceRuntime','current'),{updatedAt:stamp});
   await setDoc(doc(db,'functionalPerformance','adjustment-member'),{uid:'adjustment-member',institutionalGroup:'resident',updatedAt:stamp});
  });
  await assertFails(adjustment(member,'adjustment-member',275,275));
  await assertFails(adjustment(manager,'manager',275,275));
  await assertFails(adjustment(owner,'owner',0,0));
  await assertFails(adjustment(owner,'owner',-275,-275,{theme:'Tema não cadastrado'}));
  await assertFails(adjustment(owner,'owner',-275,-200));
  await assertSucceeds(adjustment(owner,'owner',-275,-275));
  await assertFails(adjustment(owner,'owner',100,100,{version:2}));
  const saved=(await assertSucceeds(getDoc(doc(member,score)))).data();
  assert.equal(saved.cents,-275);
  assert.equal(saved.theme,theme);
  const balance=(await assertSucceeds(getDoc(doc(member,total)))).data();
  assert.equal(balance.cents,-275);
  await assertFails(getDoc(doc(manager,score)));
  await assertSucceeds(getDoc(doc(owner,score)));
  await assertSucceeds(getDocs(query(collection(owner,'functionalContributionScores'),where('uid','==','adjustment-member'))));
  await assertSucceeds(adjustment(owner,'owner',125,-150,{},'e'.repeat(64)));
  assert.equal((await getDoc(doc(member,total))).data().cents,-150);
  assert.equal((await getDoc(doc(member,score))).data().cents,-275);
 }finally{await env.cleanup();}
});

test('Central integra as 13 regras originais e o Quiz sem substituir as versões existentes',async()=>{
 const {scoringSections}=await import('../src/scoring-sections.js');
 const env=await initializeTestEnvironment({projectId:'demo-sahmt-fk-central',
  firestore:{rules:await readFile(new URL('../firestore.fk.rules',import.meta.url),'utf8')}});
 try{
  const db=env.authenticatedContext('owner',{firebase:{sign_in_provider:'google.com'},email_verified:true,email:'wx2064@gmail.com'}).firestore();
  const rules=collection(db,'functionalScoringRules');
  const original={module:'Treinamento',activity:'Ciência',points:1,version:2,revisions:[]};
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'functionalScoringRules','document-read'),original));
  const proposed=scoringSections.flatMap(({title,items})=>items.filter(([id])=>/^(participation-|professional-proof|vaccination-|obligation-|fi-)/.test(id))
   .map(([id,activity])=>({id,module:title,activity,points:id.endsWith('-minimum')?2:1})));
  assert.equal(proposed.length,14);
  assert.equal(proposed.find(row=>row.id==='fi-quiz-bonus').points,1);
  function write(invalid=false){
   const batch=writeBatch(db);
   for(const {id,...data} of proposed)batch.set(doc(rules,id),{...data,version:1,revisions:[],updatedAt:serverTimestamp(),updatedBy:'owner',
     ...(invalid&&id==='fi-task-minimum'?{points:0}:{})});
   return batch.commit();
  }
  await assertFails(write(true));
  assert.equal((await getDocs(rules)).size,1);
  await assertSucceeds(write());
  await assertFails(write());
  const after=new Map((await getDocs(rules)).docs.map(d=>[d.id,d.data()]));
  assert.equal(after.size,15);
  assert.deepEqual(after.get('document-read'),original);
  for(const {id,points} of proposed){
   assert.equal(after.get(id).points,points);
   assert.equal(after.get(id).version,1);
   assert.ok(after.get(id).updatedAt.toMillis()>0);
  }
 }finally{await env.cleanup();}
});
