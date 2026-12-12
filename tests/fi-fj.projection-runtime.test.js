import test from 'node:test';
import assert from 'node:assert/strict';
import {projectionHeaders, verifyProjectionRequest, applyEventProjection, drainEventProjections, scoreFjFromActor} from '../worker-operational-domain/projection-runtime.js';
import {createOperationalDomainWorker} from '../worker-operational-domain/worker.js';
import {createModuleStore} from '../worker-operational-domain/module-store.js';
const secret = 'synthetic'.repeat(8), now = 1800000000000;
const event = {eventId: 'event', version: 2, date: '2026-11-06', active: true, scheduleSigla: 'AA', memberSigla: 'BB', actorUid: 'member'};
const body = JSON.stringify(event);

test('FJ updates the marker and score immediately once, only for the persisted actor',async()=>{
 const store=memoryStore(),rows=store.documents;
 queueScore(store,'event-2',{...event,eventType:'ATRASO',delayMultiple:3,updatedByUid:'member'});
 rows.get('eventProjectionOutbox/event-2').actorUid='member';
 const actor={eventId:'event',version:2,review:false,uid:'member'};
 await assert.rejects(scoreFjFromActor(store,{...actor,uid:'another'}),{code:'DOMAIN_FJ_SCORE_DENIED'});
 assert.equal(rows.has('fjPerformanceLedger/event'),false);
 assert.equal(rows.has('eventProjections/event'),false);
 await scoreFjFromActor(store,actor);
 assert.equal(rows.get('eventProjectionOutbox/event-2').status,'DONE');
 assert.deepEqual(rows.get('scheduleDays/'+event.date).highlights.events,['EVENTO:AA:BB:ATRASO:3:event']);
 assert.equal((await scoreFjFromActor(store,actor)).code,'DOMAIN_FJ_SCORE_ALREADY_PROCESSED');
 assert.equal(rows.get('fjPerformanceSummaries/subject').total,-3);
 assert.equal(rows.get('scheduleDays/'+event.date).version,2);
 queueScore(store,'event-3',{...event,version:3,active:false,eventType:'ATRASO',delayMultiple:3,updatedByUid:'member'});
 rows.get('eventProjectionOutbox/event-3').actorUid='member';
 await scoreFjFromActor(store,{...actor,version:3});
 assert.equal(rows.get('fjPerformanceSummaries/subject').total,0);
 assert.deepEqual(rows.get('scheduleDays/'+event.date).highlights.events,[]);
});

test('FJ review completes without projecting and failed scoring keeps the marker for recovery',async()=>{
 const store=memoryStore(),rows=store.documents;
 queueScore(store,'event-2-absence-score',{...event,eventType:'Ausência'},'ABSENCE_SCORE_REVIEW');
 rows.get('eventProjectionOutbox/event-2-absence-score').actorUid='member';
 rows.set('absenceScoreReviews/event',{eventVersion:2,date:event.date,memberSigla:'BB',points:-3});
 await scoreFjFromActor(store,{eventId:'event',version:2,review:true,uid:'member'});
 assert.equal(rows.get('eventProjectionOutbox/event-2-absence-score').status,'DONE');
 assert.equal(rows.has('eventProjections/event'),false);
 queueScore(store,'event-3',{...event,version:3,eventType:'ATRASO',delayMultiple:2,updatedByUid:'member'});
 rows.get('eventProjectionOutbox/event-3').actorUid='member';
 store.lookupFailure=Error('not available');
 await assert.rejects(scoreFjFromActor(store,{eventId:'event',version:3,review:false,uid:'member'}));
 assert.equal(rows.get('eventProjectionOutbox/event-3').status,'SCORE_PENDING');
 assert.equal(rows.get('eventProjections/event').version,3);
 delete store.lookupFailure;
 await drainEventProjections({station:'FJ',store,scoreFj:true});
 assert.equal(rows.get('eventProjectionOutbox/event-3').status,'DONE');
 assert.equal(rows.get('fjPerformanceSummaries/subject').total,-2);
});

test('FJ ignores retired timers and recovers spreadsheet changes on an authorized session only',async()=>{
 const store=memoryStore(),rows=store.documents;
 queueScore(store,'event-2',{...event,eventType:'ATRASO',delayMultiple:3,updatedByUid:'member'});
 const calls=trackReads(store),tasks=[],ctx={waitUntil:p=>tasks.push(p)};
 let active=false;
 const worker=createOperationalDomainWorker({verify:async()=>({uid:'member',email:'member@example.test'}),
  createStore:()=>store,createService:()=>({accessToken:async()=>'synthetic',customToken:()=>'synthetic'}),
  fetchImpl:async url=>Response.json({name:url.replace('https://firestore.googleapis.com/v1/',''),fields:{
   uid:{stringValue:'member'},email:{stringValue:'member@example.test'},active:{booleanValue:active},
   access:{booleanValue:true},permissions:{mapValue:{fields:{scheduleRead:{booleanValue:true}}}}}})});
 const env={MODULE_STATION:'FJ',MODULE_PROJECT_ID:'sahmt-escala-fj',MODULE_CUTOVER_ACTIVE:'true',
  MODULE_SERVICE_ACCOUNT_JSON:'{}',FJ_PERFORMANCE_ENABLED:'true',ALLOWED_ORIGINS:'https://example.test'};
 for(const cron of ['* * * * *','0 * * * *'])await worker.scheduled({cron},env,ctx);
 const call=(body='{"recoverFj":true}')=>worker.fetch(new Request('https://worker.test/v1/session',{method:'POST',
  headers:{Origin:'https://example.test',Authorization:'Bearer sample','Content-Type':'application/json'},body}),env,ctx);
 assert.equal((await call()).status,403);
 assert.equal(tasks.length,0);
 assert.deepEqual(calls,[]);
 active=true;
 assert.equal((await call('{}')).status,200);
 assert.equal((await call('{"recoverFj":true,"extra":1}')).status,400);
 assert.equal(tasks.length,0);
 assert.deepEqual(calls,[]);
 assert.equal((await call()).status,200);
 await Promise.all(tasks);
 assert.equal(rows.get('eventProjectionOutbox/event-2').status,'DONE');
 assert.equal(rows.get('fjPerformanceSummaries/subject').total,-3);
 assert.equal(rows.get('eventProjections/event').version,2);
});

function trackReads(store){const calls=[],get=store.get.bind(store),list=store.listPending.bind(store);store.get=async(c,id)=>{calls.push(c+'/'+id);return get(c,id);};store.listPending=async()=>{calls.push('queue');return list();};return calls;}
test('disabled FI/FJ projection folders stop before queue or source reads and preserve pending entries',async()=>{
 for(const station of ['FI','FJ'])for(const disabled of [['operacao'],['operacao/eventos'],['operacao/escala']]){
  const store=memoryStore();store.documents.set('runtimePolicy/folders',{schemaVersion:1,revision:1,disabled});
  store.documents.set('eventProjectionOutbox/event-2',{status:'PENDING'});const calls=trackReads(store);
  const result=await drainEventProjections({station,store,secret,fetchImpl:()=>assert.fail('disabled queue must not deliver')});
  assert.equal(result.paused,true);assert.deepEqual(calls,['runtimePolicy/folders']);
  assert.deepEqual(store.documents.get('eventProjectionOutbox/event-2'),{status:'PENDING'});
 }
});
test('disabled target rejects a direct projection before receipt and schedule reads',async()=>{
 const store=memoryStore();store.documents.set('runtimePolicy/folders',{schemaVersion:1,revision:2,disabled:['operacao/escala']});const calls=trackReads(store);
 await assert.rejects(applyEventProjection(event,store),{code:'DOMAIN_FOLDER_DISABLED'});
 assert.deepEqual(calls,['runtimePolicy/folders']);assert.equal(store.documents.has('eventProjections/event'),false);
});
test('malformed operational policy fails closed before queue reads; unrelated siblings remain usable',async()=>{
 for(const policy of [{},{schemaVersion:1,revision:0,disabled:[]},{schemaVersion:1,revision:1,disabled:['operacao//bad']}]){
  const store=memoryStore();store.documents.set('runtimePolicy/folders',policy);const calls=trackReads(store);
  await assert.rejects(drainEventProjections({station:'FJ',store}),{code:'DOMAIN_FOLDER_POLICY_INVALID'});assert.deepEqual(calls,['runtimePolicy/folders']);
 }
 const store=memoryStore();store.documents.set('runtimePolicy/folders',{schemaVersion:1,revision:1,disabled:['operacao/pessoas','operacao/eventos-privados']});
 assert.equal((await applyEventProjection(event,store)).status,'APPLIED');
});
test('scheduled worker observes policy before queues and target pause leaves source outbox untouched',async()=>{
 const store=memoryStore();store.documents.set('runtimePolicy/folders',{schemaVersion:1,revision:1,disabled:['operacao']});const calls=trackReads(store),tasks=[];
 const worker=createOperationalDomainWorker({createService:()=>({accessToken:async()=>'synthetic'}),createStore:()=>store});
 await worker.scheduled({}, {MODULE_STATION:'FI',MODULE_PROJECT_ID:'sahmt-operacional-fi',MODULE_CUTOVER_ACTIVE:'true',MODULE_SERVICE_ACCOUNT_JSON:'{}',EVENT_PROJECTION_SHARED_SECRET:secret},{waitUntil:promise=>tasks.push(promise)});
 await Promise.all(tasks);assert.deepEqual(calls,['runtimePolicy/folders']);
 store.documents.delete('runtimePolicy/folders');store.documents.set('events/event',{...event,updatedByUid:'member'});store.documents.set('eventProjectionOutbox/event-2',{status:'PENDING'});
 const result=await drainEventProjections({station:'FI',store,secret,fetchImpl:async()=>Response.json({code:'DOMAIN_FOLDER_DISABLED'},{status:403})});
 assert.equal(result.paused,true);assert.deepEqual(store.documents.get('eventProjectionOutbox/event-2'),{status:'PENDING'});
});
test('policy changes between queue discovery and processing stop before event reads',async()=>{
 const store=memoryStore();store.listPending=async()=>{store.documents.set('runtimePolicy/folders',{schemaVersion:1,revision:1,disabled:['operacao/eventos']});return [{id:'event-2',data:{eventId:'event',version:2}}];};const calls=trackReads(store);
 const result=await drainEventProjections({station:'FI',store,secret});assert.equal(result.paused,true);
 assert.deepEqual(calls,['runtimePolicy/folders','queue','runtimePolicy/folders']);
});
test('FJ consumes its own event outbox without a cross-project request or shared secret', async () => {
  const store = memoryStore();
  store.documents.set('events/event', {...event, updatedByUid:'member'});
  store.documents.set('eventProjectionOutbox/event-2', {status:'PENDING'});
  store.listPending = async () => [{id:'event-2', collection:'eventProjectionOutbox', data:{eventId:'event', version:2, status:'PENDING'}}];
  const result = await drainEventProjections({station:'FJ', store, fetchImpl:async () => {throw Error('UNEXPECTED_REMOTE_PROJECTION');}});
  assert.equal(result.completed, 1);
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'DONE');
  assert.deepEqual(store.documents.get('scheduleDays/' + event.date).highlights.events, ['EVENTO:AA:BB:event']);
  assert.deepEqual(store.documents.get('scheduleDays/' + event.date).highlights.releaseTimes, {AA:now});
});

test('FJ confirms a delay once and commits its outbox receipt with the ledger', async () => {
  const store = memoryStore();
  queueScore(store, 'event-2', {...event, updatedByUid:'member', eventType:'ATRASO', delayMultiple:3});
  const run=()=>drainEventProjections({station:'FJ',store,scoreFj:true});
  assert.deepEqual(await run(), {station:'FJ',completed:1,failed:0});
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, -3);
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'DONE');
  assert.deepEqual(await run(), {station:'FJ',completed:0,failed:0});
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, -3);
});

test('FJ score-only review leaves the schedule untouched and a stale review cannot charge an edited event', async () => {
  const store = memoryStore();
  queueScore(store, 'event-2-absence-score', {...event, eventType:'Ausência'}, 'ABSENCE_SCORE_REVIEW');
  store.documents.set('absenceScoreReviews/event', {eventVersion:2,date:event.date,memberSigla:'BB',points:-9});
  const run=()=>drainEventProjections({station:'FJ',store,scoreFj:true});
  assert.equal((await run()).completed, 1);
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, -9);
  assert.equal(store.documents.has('eventProjections/event'), false);
  assert.equal(store.documents.get('scheduleDays/' + event.date).version, 1);
  queueScore(store, 'event-3', {...event,version:3,eventType:'Ausência',updatedByUid:'member'});
  assert.equal((await run()).completed, 1);
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, 0);
  store.documents.set('eventProjectionOutbox/event-2-absence-score',{eventId:'event',version:2,status:'PENDING',kind:'ABSENCE_SCORE_REVIEW'});
  assert.equal((await run()).completed, 1);
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, 0);
});

test('FJ retains the projected schedule while a scoring lookup is retried independently', async () => {
  const store = memoryStore();
  queueScore(store, 'event-2', {...event, updatedByUid:'member', eventType:'ATRASO', delayMultiple:3});
  store.lookupFailure = Error('DOMAIN_STORE_UNAVAILABLE');
  const run=()=>drainEventProjections({station:'FJ',store,scoreFj:true});
  assert.equal((await run()).failed, 1);
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'SCORE_PENDING');
  const schedule = store.documents.get('scheduleDays/' + event.date);
  assert.deepEqual(schedule.highlights.events, ['EVENTO:AA:BB:ATRASO:3:event']);
  store.lookupFailure = null;
  assert.equal((await run()).completed, 1);
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'DONE');
  assert.equal(store.documents.get('fjPerformanceSummaries/subject').total, -3);
  assert.equal(store.documents.get('scheduleDays/' + event.date), schedule);
});

test('FJ waits to score an absence when the scoring flag is disabled', async () => {
  const store = memoryStore();
  queueScore(store, 'event-2-absence-score', {...event,eventType:'Ausência'}, 'ABSENCE_SCORE_REVIEW');
  assert.deepEqual(await drainEventProjections({station:'FJ',store}), {station:'FJ',completed:0,failed:0});
  assert.equal(store.documents.get('eventProjectionOutbox/event-2-absence-score').status, 'PENDING');
  assert.equal(store.documents.has('eventProjections/event'), false);
});

test('FJ caps the scheduled backlog and reserves a rollback request when the budget is reached', async () => {
  const calls=[];
  const store=createModuleStore({station:'FJ',getAccessToken:async()=>'synthetic',scheduledRequestLimit:3,
    async fetchImpl(url,options) {
      const path=url.split('/documents').at(-1),body=JSON.parse(options.body);
      calls.push({path,body});
      return Response.json(path===':beginTransaction'?{transaction:'test'}:[]);
    }});
  await store.listPending({scoreFj:true});
  assert.deepEqual(calls.map(call=>call.body.structuredQuery.limit),[2,1]);
  assert.equal(calls[0].body.structuredQuery.where.fieldFilter.op,'IN');
  await assert.rejects(store.transaction(tx=>tx.get('events','example')),{code:'DOMAIN_STORE_REQUEST_BUDGET'});
  assert.deepEqual(calls.map(call=>call.path),[':runQuery',':runQuery',':beginTransaction',':rollback']);
  await assert.rejects(store.get('runtimePolicy','folders'),{code:'DOMAIN_STORE_REQUEST_BUDGET'});
  assert.equal(calls.length,4);
});

function queueScore(store,id,source,kind){
  store.documents.set('events/event', source);
  store.documents.set('contacts/BB',{active:true,sigla:'BB',email:'member@example.test'});
  store.documents.set('eventProjectionOutbox/'+id,{status:'PENDING',eventId:'event',version:source.version,...(kind?{kind}:{})});
  store.listPending=async()=>[...store.documents].flatMap(([key,data])=>
    key.startsWith('eventProjectionOutbox/')&&['PENDING','SCORE_PENDING'].includes(data.status)?
      [{id:key.split('/')[1],collection:'eventProjectionOutbox',data}]:[]);
}
function memoryStore() {
  const documents = new Map([['scheduleDays/' + event.date, {id: event.date, version: 1, highlights: {events: [], siglas: ['AA'], releaseTimes: {AA: now}}}]]);
  return {documents, get: async (collection, id) => documents.has(collection + '/' + id) ? {data: documents.get(collection + '/' + id)} : null,
    listPending: async () => [{id: 'event-2', data: {eventId: 'event', version: 2, status: 'PENDING'}}],
    async transaction(callback) {
      return callback({get: this.get, setProjection: (id, value) => documents.set('eventProjections/' + id, value),
        patchSchedule: (id, value) => {const old = documents.get('scheduleDays/' + id); documents.set('scheduleDays/' + id,
          {...old, version: value.version, highlights: {...old.highlights, events: value.events}});},
        completeOutbox: (id, version) => documents.set('eventProjectionOutbox/' + id, {...documents.get('eventProjectionOutbox/' + id),status: 'DONE', processedVersion: version}),
        stageFjScore: (id,version) => documents.set('eventProjectionOutbox/' + id,
          {...documents.get('eventProjectionOutbox/' + id),status:'SCORE_PENDING',processedVersion:version}),
        deferFjScore: (id,version) => documents.set('eventProjectionOutbox/' + id,
          {...documents.get('eventProjectionOutbox/' + id),status:'SCORE_PENDING',processedVersion:version,lastAttemptAt:now}),
        flagFjScore: (id,version,code) => documents.set('eventProjectionOutbox/' + id,
          {...documents.get('eventProjectionOutbox/' + id),status:'SCORE_NEEDS_REVIEW',processedVersion:version,scoreError:code}),
        findFjUsers: async email => {
          if(this.lookupFailure)throw this.lookupFailure;
          return email==='member@example.test'?[{id:'subject',data:{uid:'subject',email,active:true,access:true}}]:[];
        },
        setFjPerformance: (collection,id,data) => documents.set(collection+'/'+id,data),
        deferOutbox: id => documents.set('eventProjectionOutbox/' + id, {...documents.get('eventProjectionOutbox/' + id), lastAttemptAt: now})});
    }};
}

test('signed internal requests reject changed bodies, signatures and expired timestamps', async () => {
  const headers = projectionHeaders(body, secret, {now: () => now});
  const request = extra => new Request('https://worker.test/internal/v1/event-projection', {method: 'POST', headers, body, ...extra});
  assert.deepEqual(await verifyProjectionRequest(request(), secret, {now: () => now}), event);
  await assert.rejects(verifyProjectionRequest(request({body: JSON.stringify({...event, memberSigla: 'ZZ'})}), secret, {now: () => now}), /DOMAIN_PROJECTION_SIGNATURE_INVALID/);
  await assert.rejects(verifyProjectionRequest(request(), secret, {now: () => now + 60001}), /DOMAIN_PROJECTION_SIGNATURE_INVALID/);
  await assert.rejects(verifyProjectionRequest(request(), 'another'.repeat(9), {now: () => now}), /DOMAIN_PROJECTION_SIGNATURE_INVALID/);
});

test('duplicate target deliveries use a receipt and preserve release state', async () => {
  const store = memoryStore();
  assert.equal((await applyEventProjection(event, store)).status, 'APPLIED');
  assert.equal((await applyEventProjection(event, store)).status, 'ALREADY_APPLIED');
  const schedule = store.documents.get('scheduleDays/' + event.date);
  assert.equal(schedule.version, 2); assert.deepEqual(schedule.highlights.events, ['EVENTO:AA:BB:event']);
  assert.deepEqual(schedule.highlights.siglas, ['AA']); assert.deepEqual(schedule.highlights.releaseTimes, {AA: now});
});

test('a failed FI delivery stays pending and a successful retry marks only the outbox done', async () => {
  const store = memoryStore();
  store.documents.set('events/event', {...event, updatedByUid: 'member'});
  store.documents.set('eventProjectionOutbox/event-2', {status: 'PENDING'});
  let failDelivery = true;
  const fetchImpl = async (url, options) => {
    assert.equal(url, 'https://sahmt-fj-escala.sahmt-fj-563bc56a.workers.dev/internal/v1/event-projection');
    assert.equal(options.redirect, 'manual'); assert.equal(JSON.parse(options.body).eventId, 'event');
    return failDelivery ? Response.json({code: 'synthetic'}, {status: 503}) : Response.json({eventId: 'event', version: 2, status: 'APPLIED'});
  };
  assert.deepEqual(await drainEventProjections({station: 'FI', store, secret, fetchImpl}), {station: 'FI', completed: 0, failed: 1});
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'PENDING');
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').lastAttemptAt, now);
  failDelivery = false;
  assert.deepEqual(await drainEventProjections({station: 'FI', store, secret, fetchImpl}), {station: 'FI', completed: 1, failed: 0});
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status, 'DONE');
  assert.equal(store.documents.get('events/event').version, 2);
});

test('native sheet deletion projects removal from its immutable archive even when the tombstone omits event fields', async () => {
  const store=memoryStore();
  store.documents.set('events/event',{id:'event',active:false,sheetDeleted:true,sheetArchiveId:'archive',version:3});
  store.documents.set('operationalSheetArchives/archive',{sourceKey:'events/event',snapshotJson:JSON.stringify({
    name:'projects/sahmt-operacional-fi/databases/(default)/documents/events/event',
    fields:{date:{stringValue:event.date},scheduleSigla:{stringValue:'AA'},memberSigla:{stringValue:'BB'}}})});
  store.documents.set('eventProjectionOutbox/event-2',{status:'PENDING'});
  let delivered;
  const result=await drainEventProjections({station:'FI',store,secret,fetchImpl:async(_url,options)=>{
    delivered=JSON.parse(options.body);return Response.json({eventId:'event',version:3,status:'APPLIED'});
  }});
  assert.equal(result.completed,1);assert.equal(delivered.active,false);assert.equal(delivered.version,3);assert.equal(delivered.date,event.date);
  assert.equal(store.documents.get('eventProjectionOutbox/event-2').status,'DONE');
});
