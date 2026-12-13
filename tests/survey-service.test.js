import test from 'node:test';
import {assertFeFolderReadable} from '../worker-fe-surveys/survey-policy.js';import assert from 'node:assert/strict';
import {createSurveyService} from '../worker-training/survey-service.js';
import {vaccinationMemoryStore} from './helpers/vaccination-memory-store.js';
import {institutionalAssignmentKey} from '../src/institutional-group.js';
import {VERSION as climateVersion,COMMON,OPEN,questionsForSelection} from '../climate-domain/schema.js';
import {VERSION as stressVersion,QUESTIONS} from '../stress-domain/schema.js';
const identity={uid:'synthetic-one',email:'one@example.invalid',emailVerified:true,provider:'google.com'};
const response=(kind,id='a'.repeat(32))=>({survey_cycle:'2026',survey_version:kind==='climate'?climateVersion:stressVersion,submission_id:id,group:'substitute',...(kind==='climate'?{consent:true,answers:Object.fromEntries([...COMMON,...questionsForSelection('team')].map(q=>[q.id,4])),comments:Object.fromEntries(OPEN.map(q=>[q.id,'Synthetic comment']))}:{answers:Object.fromEntries(QUESTIONS.map(q=>[q.id,2])),stress_rating:0})});
async function fixture(category='EFETIVO'){const profiles=vaccinationMemoryStore(),responses=vaccinationMemoryStore();profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true});profiles.seed('userCategories',await institutionalAssignmentKey(identity.email),{schemaVersion:1,identityStatus:'LINKED',uid:identity.uid,email:identity.email,memberCategories:[category]});responses.seed('fePerformanceRuntime','current',{schemaVersion:1,projectId:'outros-48120',enabled:true,effectiveFrom:'2026-10-01T00:00:00Z'});for(const kind of ['climate','stress'])responses.seed(kind+'Cycles','2026',{status:'open'});return {profiles,responses,service:createSurveyService({profileStore:profiles,responseStore:responses,performanceEnabled:true,uuid:()=> 'b'.repeat(32)})};}
const input=(kind,id)=>({survey:kind,cycle:'2026',response:response(kind,id)});
test('FK displays only published charts, without comments, small cohorts or individual answers',async()=>{
 const {service,responses}=await fixture(),query={survey:'climate',cycle:'2026'};
 assert.deepEqual(await service.execute('FK_AGGREGATE',query,identity),{status:'OPEN',groups:[]});
 responses.seed('climateCycles','2026',{status:'closed'});
 assert.deepEqual(await service.execute('FK_AGGREGATE',query,identity),{status:'PENDING',groups:[]});
 responses.seed('climateReports','2026',{survey_cycle:'2026',survey_version:climateVersion,grouping_version:2,
  groups:{team:{suppressed:false,respondents:8,general:{numerator:21,denominator:40},comments:['PRIVATE']},
   resident:{suppressed:true,respondents:2,general:{numerator:5,denominator:8}}},answers:['PRIVATE']});
 const result=await service.execute('FK_AGGREGATE',query,identity);
 assert.deepEqual(result,{status:'READY',groups:[
  {label:'Equipe',charts:[{label:'Respostas favoráveis',slices:[{label:'Favoráveis',value:21},{label:'Demais respostas válidas',value:19}]}]},
  {label:'Residentes',charts:[]}
 ]});
 const resident=await fixture('RESIDENTE_1');
 await assert.rejects(resident.service.execute('FK_AGGREGATE',query,identity),{code:'SURVEY_FORBIDDEN'});
});
test('one account gets one response per survey/cycle; participation data contains no answer identifier or group',async()=>{
 const {service,responses}=await fixture();
 for(const kind of ['climate','stress']){
  assert.deepEqual(await service.execute('BOOTSTRAP',{survey:kind,cycle:'2026'},identity),{group:'team',alreadyResponded:false});
  assert.deepEqual(await service.execute('SUBMIT',input(kind),identity),{accepted:true,alreadyResponded:false});
  const again=input(kind,'c'.repeat(32));again.response.answers[kind==='climate'?'Q01':'S01']=5;
  assert.deepEqual(await service.execute('SUBMIT',again,identity),{accepted:true,alreadyResponded:true});
  assert.deepEqual(await service.execute('BOOTSTRAP',{survey:kind,cycle:'2026'},identity),{group:'team',alreadyResponded:true});
  const ledger=await responses.get('surveyParticipation',`${identity.uid}_${kind}_2026`);assert.deepEqual(ledger,{uid:identity.uid,survey:kind,cycle:'2026',completed:true});
  const rows=await responses.list(kind+'Responses');assert.equal(rows.length,1);assert.equal(rows[0].group,'team');assert.equal(rows[0].answers[kind==='climate'?'Q01':'S01'],kind==='climate'?4:2);
  for(const key of ['uid','email','name','ip','timestamp','participationId','score','band'])assert.equal(Object.hasOwn(rows[0],key),false);
  assert.equal((await responses.get(kind+'Responses','c'.repeat(32))),null);
 }
 const comments=await responses.list('climateComments');assert.equal(comments.length,1);assert.equal(Object.hasOwn(comments[0],'uid'),false);assert.equal(Object.hasOwn(comments[0],'group'),false);
});
test('incomplete or blank required answers consume neither participation nor performance points',async()=>{
 const {service,responses}=await fixture();
 const missingClimate=input('climate');delete missingClimate.response.answers.T01;
 const blankClimate=input('climate');blankClimate.response.answers.T01='  ';
 const missingStress=input('stress');delete missingStress.response.stress_rating;
 for(const payload of [missingClimate,blankClimate,missingStress]){
  await assert.rejects(service.execute('SUBMIT',payload,identity),{code:'SURVEY_INVALID_INPUT'});
 }
 assert.equal((await responses.list('surveyParticipation')).length,0);
 assert.equal((await responses.list('fePerformanceAwards')).length,0);
});
test('optional blank comments allow participation without storing an empty comment document',async()=>{
 const {service,responses}=await fixture();
 const payload=input('climate');payload.response.comments={O05:'  '};
 assert.deepEqual(await service.execute('SUBMIT',payload,identity),{accepted:true,alreadyResponded:false});
 assert.equal((await responses.list('surveyParticipation')).length,1);
 assert.equal((await responses.list('fePerformanceAwards')).length,1);
 assert.equal((await responses.list('climateComments')).length,0);
});
test('concurrent submissions with distinct random IDs commit a single ledger and a single answer',async()=>{
 const {service,responses}=await fixture();const results=await Promise.all(Array.from({length:20},(_,i)=>service.execute('SUBMIT',input('stress',(i+1).toString(16).padStart(32,'0')),identity)));
 assert.equal(results.filter(r=>!r.alreadyResponded).length,1);assert.equal((await responses.list('stressResponses')).length,1);assert.equal((await responses.list('surveyParticipation')).length,1);
});
test('FE awards one point for an accepted participation without copying survey answers',async()=>{
 const f=await fixture(),clock=Date.parse('2026-10-28T12:00:00Z');
 const service=createSurveyService({profileStore:f.profiles,responseStore:f.responses,performanceEnabled:true,now:()=>clock,uuid:()=> 'b'.repeat(32)});
 assert.deepEqual(await service.execute('SUBMIT',input('climate'),identity),{accepted:true,alreadyResponded:false});
 const events=await f.responses.list('fePerformanceAwards');
 assert.equal(events.length,1);assert.equal(events[0].uid,identity.uid);assert.equal(events[0].points,1);assert.equal(events[0].survey,'climate');
 assert.equal((await f.responses.get('fePerformanceSummaries',identity.uid)).total,1);assert.equal(Object.hasOwn(events[0],'answers'),false);assert.equal(Object.hasOwn(events[0],'comments'),false);assert.equal(Object.hasOwn(events[0],'responseId'),false);
});
test('the convocation catalog lists vaccination under the same administrative authorization as epidemiology',async()=>{
 const {profiles,responses}=await fixture();
 profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true,role:'administrador_app'});
 responses.seed('epidemiologicalCycles','2026',{status:'open'});
 let vaccinationState='active';
 const service=createSurveyService({profileStore:profiles,responseStore:responses,vaccinationCatalogEnabled:true,
  now:()=>Date.parse('2027-01-01T01:00:00Z'),checkSurvey:async folder=>{
   if(folder.endsWith('/vacinacao')&&vaccinationState!=='active')throw Object.assign(Error(),{code:vaccinationState});
  }});
 const catalog=()=>service.execute('OBLIGATION_CATALOG',{includeVaccination:true},identity);
 const legacy=await service.execute('OBLIGATION_CATALOG',{},identity);
 assert.ok(legacy.items.some(item=>item.id==='epidemiological'));
 assert.ok(!legacy.items.some(item=>item.id==='vaccination'));
 assert.equal((await catalog()).items.find(item=>item.id==='vaccination')?.cycle,'2026');
 vaccinationState='SURVEY_FOLDER_DISABLED';
 assert.deepEqual(await catalog(),legacy);
 vaccinationState='SURVEY_FOLDER_POLICY_UNAVAILABLE';
 assert.deepEqual(await catalog(),{...legacy,unavailableSources:['VACCINATION']});
});
test('FE source events keep the original time and do not duplicate a participation',async()=>{
 const f=await fixture(),clock=Date.parse('2026-10-28T12:00:00Z');
 const service=createSurveyService({profileStore:f.profiles,responseStore:f.responses,performanceEnabled:true,now:()=>clock,uuid:()=> 'b'.repeat(32)});
 await service.execute('SUBMIT',input('climate'),identity);
 const events=await f.responses.list('fePerformanceAwards');assert.equal(events.length,1);assert.equal(events[0].createdAt,clock);
 const retry=input('climate','c'.repeat(32));await service.execute('SUBMIT',retry,identity);
 assert.equal((await f.responses.list('fePerformanceAwards')).length,1);
});
test('FE performance returns only the signed-in participant’s local awards',async()=>{
 const {service,responses}=await fixture();
 responses.seed('fePerformanceAwards','other_stress_2026',{uid:'other',category:'PERFORMANCE',points:1,survey:'stress'});
 await service.execute('SUBMIT',input('climate'),identity);
 const result=await service.execute('GET_PERFORMANCE',{},identity);
 assert.equal(result.status,'READY');
 assert.equal(result.summary.total,1);
 assert.deepEqual(result.awards.map(a=>a.uid),[identity.uid]);
 await assert.rejects(service.execute('GET_PERFORMANCE',{uid:'other'},identity),{code:'SURVEY_INVALID_INPUT'});
});
test('invalid identity, schema, closed cycle or revoked profile cannot consume a participation slot',async()=>{
 for(const patch of [{emailVerified:false},{provider:'password'},{uid:'../bad'},{email:'other@example.invalid'}]){const f=await fixture();await assert.rejects(f.service.execute('SUBMIT',input('stress'),{...identity,...patch}));assert.equal((await f.responses.list('surveyParticipation')).length,0);}
 for(const field of ['uid','email','ip','responseId']){const f=await fixture(),payload=input('stress');payload.response[field]='forbidden';await assert.rejects(f.service.execute('SUBMIT',payload,identity),e=>e.code==='SURVEY_INVALID_INPUT');assert.equal((await f.responses.list('surveyParticipation')).length,0);}
 const f=await fixture();f.responses.seed('stressCycles','2026',{status:'closed'});await assert.rejects(f.service.execute('SUBMIT',input('stress'),identity),e=>e.code==='SURVEY_CYCLE_CLOSED');assert.equal((await f.responses.list('surveyParticipation')).length,0);
 f.responses.seed('stressCycles','2026',{status:'open'});f.profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:false});await assert.rejects(f.service.execute('SUBMIT',input('stress'),identity),e=>e.code==='SURVEY_FORBIDDEN');assert.equal((await f.responses.list('stressResponses')).length,0);
});

test('FE folder pause preserves participation and points for retry without reading the ledger',async()=>{
 const {profiles,responses}=await fixture();
 const clock=Date.parse('2026-10-28T12:00:00Z');
 responses.seed('runtimePolicy','folders',{schemaVersion:1,revision:1,disabled:['consultas/pesquisas/estresse']});
 const reads=[];
 const responseStore={...responses,transaction:fn=>responses.transaction(tx=>fn({
  ...tx,get:(collection,id)=>{reads.push(collection);return tx.get(collection,id);}
 }))};
 const service=createSurveyService({profileStore:profiles,responseStore,performanceEnabled:true,now:()=>clock,
  checkSurvey:(folder,tx)=>assertFeFolderReadable(folder,()=>assert.fail('Unexpected standalone read'),tx)});
 await assert.rejects(service.execute('SUBMIT',input('stress'),identity),{code:'SURVEY_FOLDER_DISABLED'});
 assert.equal(reads.includes('fePerformanceAwards'),false);
 assert.equal((await responses.list('surveyParticipation')).length,0);
 assert.equal((await responses.list('stressResponses')).length,0);
 responses.seed('runtimePolicy','folders',{schemaVersion:1,revision:2,disabled:[]});
 assert.deepEqual(await service.execute('SUBMIT',input('stress'),identity),{accepted:true,alreadyResponded:false});
 assert.equal((await responses.list('fePerformanceAwards')).length,1);
 responses.seed('runtimePolicy','folders',{schemaVersion:1,revision:3,disabled:['consultas']});
 await assert.rejects(service.execute('SUBMIT',input('stress'),identity),{code:'SURVEY_FOLDER_DISABLED'});
 assert.equal((await responses.list('surveyParticipation')).length,1);
 assert.equal((await responses.list('fePerformanceAwards')).length,1);
 responses.seed('runtimePolicy','folders',{schemaVersion:1,revision:4,disabled:[]});
 assert.deepEqual(await service.execute('SUBMIT',input('stress'),identity),{accepted:true,alreadyResponded:true});
 assert.equal((await responses.list('fePerformanceAwards')).length,1);
});

test('FE opens climate and stress for all three verified groups while preserving private cohort and scoring rules',async()=>{
 for(const [category,group] of [['EFETIVO','team'],['RESIDENTE','resident'],['RESIDENTE_2','resident'],['SUBSTITUTO','team']]){
  const {service,responses}=await fixture(category);
  for(const survey of ['climate','stress']){
   const query={survey,cycle:'2026'};
   assert.deepEqual(await service.execute('BOOTSTRAP',query,identity),{group,alreadyResponded:false});
   assert.deepEqual(await service.execute('OBLIGATION_STATUS',query,identity),{completed:false});
   const payload=input(survey);
   if(survey==='climate')payload.response.answers=Object.fromEntries([...COMMON,...questionsForSelection(group)].map(q=>[q.id,4]));
   assert.deepEqual(await service.execute('SUBMIT',payload,identity),{accepted:true,alreadyResponded:false});
   assert.equal((await service.execute('OBLIGATION_STATUS',query,identity)).completed,true);
  }
  assert.equal((await responses.list('surveyParticipation')).length,2);
  assert.equal((await responses.list('fePerformanceAwards')).length,category==='EFETIVO'?2:0);
 }
});

test('climate and stress convocations include residents and substitutes under their verified profiles',async()=>{
 for(const category of ['RESIDENTE','SUBSTITUTO']){
  const {service,profiles}=await fixture(category);
  const admin={uid:'admin',email:'admin@example.invalid',emailVerified:true,provider:'google.com'};
  profiles.seed('users',admin.uid,{...admin,role:'administrador_app',active:true,access:true});
  for(const survey of ['climate','stress']){
   const input={survey,cycle:'2026',recipients:[{uid:'ff-recipient',email:identity.email}]};
   assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',input,admin),{eligibleUids:['ff-recipient'],excluded:[]});
  }
 }
});

test('FE usa o resumo já lido do participante sem perder o maior total dos demais',async()=>{
 const {service,responses}=await fixture();
 await service.execute('SUBMIT',input('climate'),identity);
 responses.seed('feVaccinationUpdatedPerformanceSummaries',identity.uid,{uid:identity.uid,total:4});
 responses.seed('feVaccinationUpdatedPerformanceSummaries','other',{uid:'other',total:3});
 responses.seed('fePerformanceSummaries','other',{uid:'other',total:3});
 const read=responses.getMany;
 responses.getMany=(name,ids)=>{assert.deepEqual(ids,['other']);return read(name,ids);};
 const result=await service.execute('GET_PERFORMANCE',{},identity);
 assert.equal(result.summary.total,5);
 assert.equal(result.reference.maxTotal,6);
 assert.deepEqual(result.awards.map(a=>a.uid),[identity.uid]);
});

test('FE checks access before reading totals and again before returning the result',async()=>{
 const {profiles,responses}=await fixture();
 let reads=0,checks=0,disabled=true;
 const service=createSurveyService({profileStore:profiles,performanceEnabled:true,
  responseStore:{...responses,readOnly:fn=>{reads++;return responses.readOnly(fn);}},
  checkPerformance:async()=>{if(disabled||++checks===2)throw Error('FOLDER_DISABLED');}});
 await assert.rejects(service.execute('GET_PERFORMANCE',{},identity),/FOLDER_DISABLED/);
 assert.equal(reads,0);
 disabled=false;
 await assert.rejects(service.execute('GET_PERFORMANCE',{},identity),/FOLDER_DISABLED/);
 assert.equal(reads,1);
 assert.equal(checks,2);
 responses.seed('fePerformanceRuntime','current',{enabled:false});
 assert.equal((await service.execute('GET_PERFORMANCE',{},identity)).status,'PREPARING');
 assert.equal(reads,1);
});
