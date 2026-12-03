import test from 'node:test';
import assert from 'node:assert/strict';
let api = {};
try { api = await import('../communication/obligations.js'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const training = {id:'safe-airway',version:3,maxScore:10};
const activity = {kind:'TRAINING',id:training.id,version:3,minimumScore:8,maxScore:10,title:'Via aérea'};
const attempt = {trainingVersion:3,acknowledgedAt:100,completedAt:200,score:8,maxScore:10};
test('obligation growth reaches full container after five complete server days',()=>{
 assert.equal(typeof api.obligationStage,'function');
 const start=1_000_000,day=86_400_000;
 for (const [elapsed,stage] of [[-1,0],[0,0],[day-1,0],[day,1],[day*4,4],[day*5-1,4],[day*5,5],[day*8,5]]) assert.equal(api.obligationStage(start,start+elapsed),stage);
 assert.throws(()=>api.obligationStage(start,NaN));
});
test('training completion requires authenticated subject, completed exact version and sufficient score',()=>{
 assert.equal(typeof api.trainingCompletion,'function');
 const state={uid:'person-1',trainingId:training.id,attempts:[attempt]};
 assert.deepEqual(api.trainingCompletion(training,state,activity,'person-1'),{completed:true,completedAt:200,score:8});
 for(const altered of [{...attempt,score:7},{...attempt,trainingVersion:2},{...attempt,completedAt:null},{...attempt,acknowledgedAt:null},{...attempt,score:11},{...attempt,maxScore:20}]) assert.equal(api.trainingCompletion(training,{...state,attempts:[altered]},activity,'person-1').completed,false);
 assert.equal(api.trainingCompletion(training,{...state,uid:'other'},activity,'person-1').completed,false);
 assert.equal(api.trainingCompletion({...training,version:4},state,activity,'person-1').completed,false);
});
test('a custom deadline controls the final stage and extending it releases an overdue screen',()=>{
 const start=1_000_000,hour=3_600_000,end=start+10*hour;
 assert.equal(api.obligationStage(start,start+8*hour,end),4);
 assert.equal(api.obligationStage(start,end-1,end),4);
 assert.equal(api.obligationStage(start,end,end),5);
 assert.equal(api.obligationStage(start,end,end+10*hour),2);
});
test('prior valid completion counts and later insufficient attempts do not revoke it',()=>{
 assert.equal(typeof api.trainingCompletion,'function');
 const result=api.trainingCompletion(training,{uid:'person-1',trainingId:training.id,attempts:[attempt,{...attempt,score:6,completedAt:300}]},activity,'person-1');
 assert.equal(result.completedAt,200);
});
test('activity validation rejects impossible thresholds and arbitrary source identifiers',()=>{
 assert.equal(typeof api.validateObligation,'function');
 assert.deepEqual(api.validateObligation(activity),activity);
 for(const value of [{...activity,minimumScore:0},{...activity,minimumScore:11},{...activity,version:0},{...activity,id:'https://attacker.test'},{...activity,completed:true},{...activity,kind:'URL'}]) assert.throws(()=>api.validateObligation(value),{code:'COMM_INVALID_ACTIVITY'});
 const survey={kind:'SURVEY',id:'climate',cycle:'2026',title:'Clima'};
 assert.deepEqual(api.validateObligation(survey),survey);
 assert.throws(()=>api.validateObligation({...survey,minimumScore:1}),{code:'COMM_INVALID_ACTIVITY'});
});

test('the five December 2026 surveys forgive earlier lateness and include 18h exactly',()=>{
 const {appliesFrom,bannerExpandsAt,dueAt}=api.DECEMBER_SURVEY_REOPENING;
 assert.equal(new Date(bannerExpandsAt).toISOString(),'2026-12-04T09:00:00.000Z');
 assert.equal(new Date(dueAt).toISOString(),'2026-12-07T21:00:00.000Z');
 const previouslyLate=Date.parse('2026-12-01T15:00:00Z');
 const oldDueAt=previouslyLate-3600000, pending={status:'PENDING'};
 for(const id of Object.keys(api.SURVEY_ACTIVITIES)){
  const message={activity:{kind:'SURVEY',cycle:'2026',id},status:'published',publishAt:oldDueAt-3600000,dueAt:oldDueAt,
   activityDeadlineHistory:[{from:oldDueAt-3600000,dueAt:oldDueAt}]};
  const delivered=(at,late=false)=>({status:'COMPLETED',completedAt:at,sourceCompletedAt:at,late});
  assert.equal(api.obligationScoreStatus(message,delivered(previouslyLate,true),appliesFrom-1),'LATE');
  assert.equal(api.obligationScoreStatus(message,delivered(previouslyLate,true),appliesFrom),'COMPLETED');
  assert.equal(api.obligationScoreStatus(message,pending,dueAt),null);
  assert.equal(api.obligationScoreStatus(message,delivered(dueAt),dueAt),'COMPLETED');
  assert.equal(api.obligationScoreStatus(message,pending,dueAt+1),'OVERDUE');
  assert.equal(api.obligationScoreStatus(message,delivered(dueAt+1),dueAt+1),'LATE');
  const score={kind:'SURVEY',activityId:id,edition:'2026',completedAt:previouslyLate,status:'LATE'};
  assert.deepEqual(api.reconcileDecemberSurveyScore(score,appliesFrom),{...score,deadlineAt:dueAt,status:'COMPLETED'});
  assert.equal(api.reconcileDecemberSurveyScore({...score,edition:'2027'},appliesFrom).status,'LATE');
 }
});
