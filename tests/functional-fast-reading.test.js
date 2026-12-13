import test from 'node:test';
import assert from 'node:assert/strict';
import {readActivity,activityStore} from '../worker-fi-control/activity-reading.js';
const actor={uid:'tester',email:'test@example.org',profile:{active:true,access:true}};
const member={uid:actor.uid,institutionalGroup:'team',updatedAt:1,total:10};
function fixture(age=0){
 const requests=[];
 const runtime={updatedAt:1,teamRows:JSON.stringify([member]),teamView:JSON.stringify({at:Date.now()-age,
  rankingMonitor:{cutoff:1,checkedAt:Date.now()},totals:[],rules:[]})};
 const records={'functionalPerformanceRuntime/current':runtime,'functionalPerformance/tester':member,
  'functionalActivityDetails/tester':{updatedAt:1,sections:[]}};
 const db={documents:async paths=>{requests.push(...paths);return paths.map(path=>records[path]);}};
 const people={get:async name=>{requests.push(name);return {uid:actor.uid,email:actor.email,identityStatus:'LINKED',schemaVersion:1,memberCategories:['EFETIVO']};}};
 const read=input=>readActivity(actor,{group:'team',...input},people,db);
 return {read,requests,runtime,records};
}
test('team uses a single FK read plus FA affiliation, never reads individual data',async()=>{
 const {requests,read}=fixture();
 const result=await read();
 assert.deepEqual(requests,['userCategories','functionalPerformanceRuntime/current']);
 assert.deepEqual(result.rows,[member]);assert.equal(result.refreshNeeded,false);
 assert.equal(result.canInspectAllActivityScores,false);
});
test('stale list requests revalidation and mixed batches are never served',async()=>{
 const {read,runtime}=fixture(910000);
 assert.equal((await read()).refreshNeeded,true);
 runtime.updatedAt=2;
 assert.equal((await read()).code,'FK_ACTIVITY_RELOAD');
});
test('private statement keeps the three FK reads and rejects another person before reading',async()=>{
 const {requests,read,records}=fixture();
 await assert.rejects(read({subjectUid:'other'}),/DENIED/);
 assert.equal(requests.length,0);
 assert.deepEqual((await read({subjectUid:'tester'})).sections,[]);
 assert.equal(requests.length,4);
 records['functionalActivityDetails/tester'].updatedAt=3;
 await assert.rejects(read({subjectUid:'tester'}),/UNAVAILABLE/);
});
test('batchGet is read-only and restores document order, including missing entries',async()=>{
 const db=activityStore(async(url,{body})=>{
  assert.match(url,/:batchGet$/);
  const {documents}=JSON.parse(body);
  return Response.json([{missing:documents[1]},{found:{name:documents[0],fields:{total:{integerValue:'1'}}}}]);
 },async()=>'fixture');
 assert.deepEqual(await db.documents(['a/b','a/c']),[{total:1},null]);
});
