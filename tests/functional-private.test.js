import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {participationKey} from '../src/activity-eligibility.js';
import {communicationMemory} from './helpers/communication-history-memory.js';

// Substitute synthetic identities in the real client and both service implementations.
const volunteers=['first','second','third'],members=[...volunteers,'public'];
const keys=volunteers.map(participationKey);
const policy=Object.fromEntries(keys.map(k=>[k,{disabled:false,privateScore:true,optional:true,since:100,version:2}]));
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
 export * from './src/activity-eligibility.js';
 export {rankGroup,renderActivityRanking,renderRankingActivityDetails} from './src/functional-activity-ranking.js';
 export {gradeGroup} from './worker-fi-control/indicator-engagement.js';
 export {readActivity} from './worker-fi-control/activity-reading.js';
 export {createCommunicationService} from './worker-communication/service.js';
`},bundle:true,write:false,platform:'node',format:'cjs',define:{'import.meta.env':'{}'},plugins:[{name:'synthetic',setup(build){
 build.onLoad({filter:/activity-eligibility\.js$/},({path})=>({contents:readFileSync(path,'utf8')
  .replace(/voluntaryProfiles=new Set\(.*\)/,'voluntaryProfiles=new Set('+JSON.stringify(keys)+')')}));
}}]});
const implementation={exports:{}};
new Function('module','require',bundle.outputFiles[0].text)(implementation,createRequire(import.meta.url));
const api=implementation.exports;
test('FK · a nota de grupo credita apenas a participação nova, sem alterar a contagem pública',async()=>{
 const writes=[];
 const tx={getMany:async keys=>keys.map(()=>null),create:(name,id,value)=>writes.push(value),set(){}};
 const row={period:'period',masterCycle:{closedAt:500,completed:1},comments:
   members.map((uid,i)=>({uid,stage:'result',at:[101,99,100,102][i]}))};
 await api.gradeGroup({tx,row,points:2,ruleVersion:3,uid:'manager',now:600,
  policy:{minimumPoints:1,ruleVersion:3,ruleId:'group'},hash:(...parts)=>parts.join('-'),title:'Teste',scoredPolicy:policy});
 assert.deepEqual(writes.map(row=>row.uid),['public','first']);
 assert.ok(writes.every(row=>row.cents===200&&row.ruleVersion===3));
 assert.equal(row.masterCycle.groupGrade.count,1);
});
const store=communicationMemory(),group='team';
const rows=members.map((uid,i)=>({uid,institutionalGroup:group,total:10-i,updatedAt:200,obligationCredits:[]}));
test('Administrador abre os extratos dos três voluntários fora da classificação',async()=>{
 const email='wx2064@gmail.com',uid='admin';
 const actor={uid,email,profile:{role:'administrador_app',active:true,access:true},scoredPolicy:policy};
 const db={
  documents:async paths=>paths.map(path=>{
   const id=path.split('/')[1];
   if(path==='functionalPerformanceRuntime/current')return {updatedAt:200,teamRows:JSON.stringify(rows),
    teamView:JSON.stringify({at:Date.now(),rankingMonitor:{cutoff:200,checkedAt:Date.now()},rules:[],totals:[]})};
   if(path.startsWith('functionalPerformance/'))return rows.find(row=>row.uid===id);
   if(path.startsWith('functionalActivityDetails/'))return {updatedAt:200,sections:[{source:'FC',entries:[
    {label:'Ganho mensal por registros de ocorrências',points:10,occurrenceCount:1,occurrenceMonth:'2026-12',when:150}
   ]}]};
  })
 };
 const local=communicationMemory();
 for(const id of [uid,...members])local.data.set('users/'+id,{uid:id,email:id===uid?email:id+'@example.test',displayName:id,
  institutionalGroup:group,active:true,access:true});
 const service=api.createCommunicationService({store:local,activitySource:{},history:{},readParticipation:async()=>policy});
 const view=await service.execute('ACTIVITY_RANKING',{group},{uid:'ff-admin',faUid:uid,email,emailVerified:true});
 const native=await api.readActivity(actor,{group},{},db);
 assert.equal(native.canInspectAllActivityScores,true);
 const ranked=api.rankGroup(native,view,group);
 const markup=api.renderActivityRanking(ranked,'EFETIVO',uid,true);
 const [publicList,privateList]=markup.split('<section data-private-statements>');
 assert.match(publicList,/1º lugar, public, 7/);
 assert.match(privateList,/Extratos privados/);
 for(const subjectUid of volunteers){
  assert.ok(!publicList.includes('data-fk-activity-person="'+subjectUid+'"'));
  assert.ok(privateList.includes('data-fk-activity-person="'+subjectUid+'"'));
  const result=await api.readActivity(actor,{group,subjectUid},{},db);
  assert.equal(result.uid,subjectUid);
  const html=api.renderRankingActivityDetails(ranked.find(r=>r.uid===subjectUid),result.sections);
  assert.match(html,/em atividades opcionais/);
  assert.match(html,/sem débito mensal/);
  assert.doesNotMatch(html,/com o débito inicial/);
  await assert.rejects(api.readActivity({...actor,profile:{active:true,access:true}}, {group,subjectUid},{},db),error=>error.status===403);
 }
});
for(const uid of members)store.data.set('users/'+uid,{uid,email:uid+'@example.test',displayName:uid,institutionalGroup:group,active:true,access:true});
const ff=api.createCommunicationService({store,activitySource:{},history:{},readParticipation:async()=>policy});
for(const uid of members)test('FK e comunicação · posição privada sem interferir na equipe · '+uid,async()=>{
 const email=uid+'@example.test',actor={uid,email,profile:{active:true,access:true},scoredPolicy:policy};
 const people={get:async()=>({uid,email,identityStatus:'LINKED',schemaVersion:1,memberCategories:['EFETIVO']})};
 const runtime={updatedAt:200,teamRows:JSON.stringify(rows),teamView:JSON.stringify({
  at:Date.now(),rankingMonitor:{cutoff:200,checkedAt:Date.now()},rules:[],totals:members.map(uid=>({uid,cents:100}))})};
 const db={documents:async()=>[runtime],checklistSince:async()=>[1,-2,2].map((delta,i)=>({
  uid:'first',delta,day:'2026-12-31',createdAt:201+i,reason:i===2?'CHECKLIST_INCIDENT_REVERSAL':'CHECKLIST'}))};
 const native=await api.readActivity(actor,{group},people,db);
 const principal={uid:'ff-'+uid,faUid:uid,email,emailVerified:true};
 const view=await ff.execute('ACTIVITY_RANKING',{group},principal);
 const expected=uid==='public'?['public']:[uid,'public'];
 for(const list of [native.rows,native.totals,view.people])assert.deepEqual(list.map(r=>r.uid).sort(),expected.slice().sort());
 if(uid!=='public'){
  assert.equal(api.exemptFromObligations(uid,policy),true);
  assert.equal(api.participationBlocked(uid,policy),false);
  assert.equal(api.unscoredParticipant(uid,policy),false);
  assert.equal(api.participation(uid,policy).evaluationInactive,true);
  assert.deepEqual((await ff.execute('PENDING_ACTIVITIES',{},principal)).items,[]);
  view.people.find(row=>row.uid===uid).items.push({status:'MONTHLY_PENDING',deadlineAt:210,pendingCount:5});
 }
 const ranked=api.rankGroup(native,view,group);
 const markup=api.renderActivityRanking(ranked,'EFETIVO',uid);
 assert.equal(markup.includes('Posição privada'),uid!=='public');
 assert.match(markup,/1º lugar, public, 8/);
 if(uid==='first')assert.equal(ranked.find(row=>row.uid===uid).total,12);
 for(const subjectUid of volunteers.filter(id=>id!==uid)){
  assert.doesNotMatch(markup,new RegExp(subjectUid));
  await assert.rejects(api.readActivity({...actor,profile:{...actor.profile,role:'administrador_app'}},
   {group,subjectUid},people,db),error=>error.status===403);
 }
});
