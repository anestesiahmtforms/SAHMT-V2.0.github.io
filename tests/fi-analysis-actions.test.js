import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinalActionAcknowledgements} from '../worker-fi-control/final-action-acknowledgements.js';
import {institutionalAssignmentKey} from '../src/institutional-group.js';
import {createAnalysisActions} from '../worker-fi-control/analysis-actions.js';

const admin={uid:'admin',email:'admin@example.test'};
const manager={uid:'manager',email:'manager@example.test'};
const stranger={uid:'stranger',email:'stranger@example.test'};
const gra={source:'occurrencePublishedActions',reference:'gra-report',index:0};
const quarter={source:'qmentumImprovementActions',reference:'indicator-action',index:0};

function fixture(){
 const profiles=new Map([admin,manager,stranger,{uid:'executor',email:'executor@example.test'}].map(user=>
  [user.uid,{...user,id:user.uid,displayName:user.uid,active:true,access:true}]));
 const directory={get:async(_collection,id)=>profiles.get(id),getMany:async keys=>keys.map(([,id])=>profiles.get(id)),
  list:async()=>[...profiles.values()]};
 const source=new Map([
  ['occurrencePublishedActions/gra-report',{formId:'F03',sequence:3,actions:['Revisar o registro','Confirmar a revisão'],publishedAt:10}],
  ['qmentumImprovementActions/indicator-action',{unitId:'unit',indicatorId:'QM01',year:2026,quarter:4,description:'Revisar o indicador',publishedAt:10}],
  ['occurrenceGraGrants/manager',{enabled:true}],['qmentumAccess/manager',{uid:'manager',active:true,role:'manager',units:['unit']}]
 ]);
 const getSource=async(collection,id)=>collection==='users'?profiles.get(id):source.get(`${collection}/${id}`);
 const fc={get:getSource,getMany:keys=>Promise.all(keys.map(key=>getSource(...key))),
  page:async collection=>[...source].filter(([path])=>path.startsWith(collection+'/')).map(([path,data])=>({path,data}))};
 const ledger=new Map([['functionalPerformanceRuntime/current',{centralScoringFrom:2}],
  ...[['fi-action-minimum',2],['fi-occurrence-ack',1],['fi-indicator-ack',1]].map(([id,points])=>
   ['functionalScoringRules/'+id,{points,version:1,updatedAt:1,revisions:[]}]),['functionalContributionTotals/executor',{uid:'executor',cents:175}]]);
 const get=async(collection,id)=>ledger.get(`${collection}/${id}`);
 const getMany=keys=>Promise.all(keys.map(key=>get(...key)));
 let failCommit=false;
 const fk={get:async(...args)=>structuredClone(await get(...args)),getMany,async transaction(callback){
  const writes=[];
  const store=(collection,id,row)=>writes.push([`${collection}/${id}`,structuredClone(row)]);
  const result=await callback({get:fk.get,getMany,set:store,create:store});
  if(failCommit)throw Error('COMMIT_INTERRUPTED');
  for(const [key,row] of writes)ledger.set(key,row);
  return result;
 }};
 const service=createAnalysisActions({fc,fk,people:directory,now:()=>50});
 return {ledger,source,service,fk,fc,fail:enabled=>{failCommit=enabled;}};
}

const update=(service,actor,action,command,value,version)=>service(actor,actor===admin,'actions.update',{...action,command,value,version});
const list=(service,actor,source)=>service(actor,actor===admin,'actions.list',{source});

test('both sources appear automatically and only an authorized administrator can designate the manager',async()=>{
 const {service,ledger}=fixture();
 assert.deepEqual((await list(service,admin,gra.source)).items.map(item=>item.description),['Revisar o registro','Confirmar a revisão']);
 assert.equal((await list(service,admin,quarter.source)).items[0].label,'QM01 · 4º trimestre de 2026');
 assert.deepEqual((await list(service,manager,gra.source)).items,[]);
 await assert.rejects(update(service,stranger,gra,'ASSIGN','executor',0),{code:'FI_FORBIDDEN'});
 await assert.rejects(update(service,manager,gra,'MANAGER','manager',0),{code:'FI_FORBIDDEN'});
 await assert.rejects(update(service,admin,quarter,'MANAGER','stranger',0),{code:'FI_ACTION_MANAGER_NOT_ELIGIBLE'});
 await update(service,admin,gra,'MANAGER','manager',0);
 await update(service,admin,quarter,'MANAGER','manager',0);
 assert.deepEqual((await list(service,manager,gra.source)).items.map(item=>item.index),[0]);
 assert.equal((await list(service,manager,quarter.source)).items[0].managerName,'manager');
 assert.equal([...ledger.keys()].filter(key=>key.startsWith('functionalContributionScores/')).length,0);
});

test('concluding an assigned action grants the chosen amount once and saves the receipt with the score',async()=>{
 const {service,ledger,fail}=fixture();
 await update(service,admin,gra,'MANAGER','manager',0);
 await assert.rejects(update(service,manager,gra,'COMPLETE',2,1),{code:'FI_ACTION_MEMBER_NOT_ELIGIBLE'});
 await assert.rejects(update(service,manager,gra,'COMPLETE',0.99,1),{code:'FI_INPUT_INVALID'});
 await update(service,manager,gra,'ASSIGN',{uid:'executor',dueDate:'2027-03-01'},1);
 fail(true);
 await assert.rejects(update(service,manager,gra,'COMPLETE',3,2),/COMMIT_INTERRUPTED/);
 assert.equal(ledger.get('functionalContributionTotals/executor').cents,175);
 assert.equal(ledger.has('functionalFinalActionIndex/current'),false);
 fail(false);
 const completed=await update(service,manager,gra,'COMPLETE',3,2);
 assert.deepEqual(await update(service,manager,gra,'COMPLETE',3,2),completed);
 assert.equal(completed.completedBy,'manager');
 assert.deepEqual(ledger.get('functionalFinalActionIndex/current').groups,[{source:gra.source,reference:gra.reference,done:{[completed.id]:50}}]);
 assert.equal(ledger.get('functionalContributionScores/'+completed.id).cents,300);
 assert.equal(ledger.get('functionalContributionTotals/executor').cents,475);
 await assert.rejects(update(service,manager,gra,'COMPLETE',4,3),{code:'FI_ACTION_CHANGED'});
});

test('source closure, grant revocation and self-review block delegated scoring',async()=>{
 const {service,source}=fixture();
 await update(service,admin,quarter,'MANAGER','manager',0);
 await update(service,manager,quarter,'ASSIGN','manager',1);
 await assert.rejects(update(service,manager,quarter,'COMPLETE',2,2),{code:'FI_ACTION_SELF_REVIEW'});
 source.set('runtimePolicy/folders',{schemaVersion:1,disabled:['registros']});
 assert.deepEqual((await list(service,admin,quarter.source)).items,[]);
 await assert.rejects(update(service,admin,quarter,'COMPLETE',2,2),{code:'FI_FORBIDDEN'});
 source.delete('runtimePolicy/folders');
 source.delete('qmentumAccess/manager');
 await assert.rejects(update(service,manager,quarter,'ASSIGN','executor',2),{code:'FI_FORBIDDEN'});
});

test('GRA assignments record the selected deadline and reject stale date updates',async()=>{
 const {service,source}=fixture();
 await assert.rejects(update(service,admin,gra,'ASSIGN','executor',0),{code:'FI_INPUT_INVALID'});
 source.get('occurrencePublishedActions/gra-report').dueDate='2027-03-02';
 const legacy=await update(service,admin,gra,'ASSIGN','executor',0);
 assert.equal(legacy.dueDate,'2027-03-02');
 const assign=dueDate=>update(service,admin,gra,'ASSIGN',{uid:'executor',dueDate},1);
 await assert.rejects(assign('2027-02-29'),{code:'FI_INPUT_INVALID'});
 const updated=await assign('2027-03-05');
 assert.deepEqual(await assign('2027-03-05'),updated);
 await assert.rejects(assign('2027-03-06'),{code:'FI_ACTION_CHANGED'});
 assert.equal((await list(service,admin,gra.source)).items[0].dueDate,'2027-03-05');
});

test('GRA and Indicator approvals require two points and retries do not duplicate the credit',async()=>{
 const {service,source,ledger}=fixture();
 source.get('occurrencePublishedActions/gra-report').dueDate='2027-03-04';
 await update(service,admin,gra,'ASSIGN','executor',0);
 await assert.rejects(update(service,admin,gra,'COMPLETE',1,1),{code:'FI_INPUT_INVALID'});
 await assert.rejects(update(service,admin,gra,'COMPLETE',1.99,1),{code:'FI_INPUT_INVALID'});
 const receipt=await update(service,admin,gra,'COMPLETE',2,1);
 assert.equal(receipt.points,2);
 assert.deepEqual(await update(service,admin,gra,'COMPLETE',2,1),receipt);
 assert.equal(ledger.get('functionalContributionTotals/executor').cents,375);
 await update(service,admin,quarter,'ASSIGN','executor',0);
 await assert.rejects(update(service,admin,quarter,'COMPLETE',1,1),{code:'FI_INPUT_INVALID'});
});

test('final action acknowledgement is accessible to the three institutional groups after complete execution',async()=>{
 const {service,ledger,fk,fc}=fixture(),subject={uid:'participant',email:'participant@example.test'};
 const assignment={schemaVersion:1,identityStatus:'LINKED',uid:subject.uid,email:subject.email,memberCategories:['RESIDENTE']};
 const key=await institutionalAssignmentKey(subject.email);
 const people={get:async (collection,id)=>collection==='userCategories'&&id===key?assignment:null};
 const review=createFinalActionAcknowledgements({fk,fc,people,now:()=>51});
 const input={source:gra.source,reference:gra.reference};
 await assert.rejects(review(stranger,'actions.finalList',{}),{code:'FI_FORBIDDEN'});
 assert.deepEqual(await review(subject,'actions.finalList',{}),{items:[]});
 for(const item of [gra,{...gra,index:1},quarter]){
  await update(service,admin,item,'ASSIGN',item===quarter?'executor':{uid:'executor',dueDate:'2027-03-01'},0);
  await update(service,admin,item,'COMPLETE',2,1);
  if(item===gra)assert.deepEqual(await review(subject,'actions.finalList',{}),{items:[]});
  if(item===gra)await assert.rejects(review(subject,'actions.acknowledge',input),{code:'FI_ACTION_PENDING'});
 }
 assert.equal((await review(subject,'actions.finalList',{})).items.length,2);
 assert.deepEqual(await review(subject,'actions.acknowledge',input),{acknowledged:true,points:1});
 assert.deepEqual(await review(subject,'actions.acknowledge',input),{acknowledged:true,points:1});
 assert.equal(ledger.get('functionalContributionTotals/participant').cents,100);
 assert.equal((await review(subject,'actions.finalList',{})).items.filter(item=>item.acknowledged).length,1);
 for(const group of ['EFETIVO','SUBSTITUTO']){
  assignment.memberCategories=[group];
  assert.equal((await review(subject,'actions.finalList',{})).items.length,2);
 }
 await review(subject,'actions.acknowledge',{source:quarter.source,reference:quarter.reference});
 assert.equal(ledger.get('functionalContributionTotals/participant').cents,200);
});

test('FI exige regra após ativação e separa o crédito das ciências da aprovação',async()=>{
 const {service,ledger,fk,fc}=fixture(),subject={uid:'participant',email:'participant@example.test'};
 const assignment={schemaVersion:1,identityStatus:'LINKED',uid:subject.uid,email:subject.email,memberCategories:['EFETIVO']};
 const people={get:async()=>assignment};
 const review=createFinalActionAcknowledgements({fk,fc,people,now:()=>51});
 ledger.delete('functionalScoringRules/fi-action-minimum');
 ledger.set('functionalPerformanceRuntime/current',{centralScoringFrom:20});
 await update(service,admin,quarter,'ASSIGN','executor',0);
 await assert.rejects(update(service,admin,quarter,'COMPLETE',2,1),{code:'FI_SCORING_UNAVAILABLE'});
 assert.equal(ledger.get('functionalContributionTotals/executor').cents,175);
 for(const [id,points] of [['fi-action-minimum',1],['fi-occurrence-ack',4],['fi-indicator-ack',3]]){
  ledger.set('functionalScoringRules/'+id,{points,version:1,updatedAt:10,revisions:[]});
 }
 assert.equal((await list(service,admin,quarter.source)).items[0].minimumPoints,1);
 const done=await update(service,admin,quarter,'COMPLETE',1.5,1);
 assert.equal(done.ruleId,'fi-action-minimum');
 assert.equal(done.ruleVersion,1);
 assert.equal((await review(subject,'actions.finalList',{})).items[0].points,3);
 const input={source:quarter.source,reference:quarter.reference};
 assert.equal((await review(subject,'actions.acknowledge',input)).points,3);
 ledger.delete('functionalScoringRules/fi-indicator-ack');
 assert.equal((await review(subject,'actions.acknowledge',input)).points,3);
 assert.equal((await review(subject,'actions.finalList',{})).items[0].points,3);
 assert.equal(ledger.get('functionalContributionTotals/participant').cents,300);
});

test('actions.access reports GRA independently from other grants and checks the email',async()=>{
 const {source,service}=fixture();
 const access=actor=>service(actor,false,'actions.access',{});
 assert.deepEqual(await access(manager),{authorized:true,gra:true});
 source.delete('occurrenceGraGrants/manager');
 assert.deepEqual(await access(manager),{authorized:true,gra:false});
 assert.deepEqual(await access({...manager,email:stranger.email}),{authorized:false,gra:false});
});
