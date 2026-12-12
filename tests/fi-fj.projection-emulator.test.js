import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createModuleStore} from '../worker-operational-domain/module-store.js';
import {applyEventProjection,drainEventProjections,scoreFjFromActor} from '../worker-operational-domain/projection-runtime.js';
import {encodeFields} from '../worker-training/firestore.js';
import {fiEmulatorPort,assertFiEmulator} from './helpers/fi-emulator-address.js';

const root = `http://127.0.0.1:${fiEmulatorPort}/v1/projects/sahmt-escala-fj/databases/(default)/documents`;
const headers = {Authorization: 'Bearer owner', 'Content-Type': 'application/json'};
const paths = ['scheduleDays/2026-11-07', 'scheduleDays/2026-11-08', 'eventProjections/emulator-projection'];
let commits = 0, injectConflict = false;
before(assertFiEmulator);
const fetchLocal = async (url, options) => {
  const prefix = 'https://firestore.googleapis.com/v1/projects/sahmt-escala-fj/databases/(default)/documents';
  assert.ok(url.startsWith(prefix));
  if (url.endsWith(':commit')) {
    commits++;
    if (injectConflict) {injectConflict = false; return Response.json({error: {status: 'ABORTED'}}, {status: 409});}
  }
  return fetch(root + url.slice(prefix.length), {...options, headers});
};
const store = createModuleStore({station: 'FJ', getAccessToken: async () => 'synthetic-never-sent-to-google', fetchImpl: fetchLocal});
const seed = async (path, fields) => {
  const response = await fetch(root + '/' + path, {method: 'PATCH', headers, body: JSON.stringify({fields})}); assert.equal(response.status, 200);
};
after(async () => {for (const path of paths) await fetch(root + '/' + path, {method: 'DELETE', headers});});

test('real Firestore transactions preserve typed fields and release marks across a moved event and retry', async () => {
  const fields = encodeFields({version: 4, positions: [{position: 1, sigla: 'AA'}], highlights: {siglas: ['AA'], releaseTimes: {AA: 1800000000000}, events: []}});
  fields.createdAt = {timestampValue: '2020-01-01T00:00:00Z'};
  for (const day of ['2026-11-07', '2026-11-08']) await seed('scheduleDays/' + day, {...fields, id: {stringValue: day}, date: {stringValue: day}});
  const event = {eventId: 'emulator-projection', version: 1, date: '2026-11-07', active: true, scheduleSigla: 'AA', memberSigla: 'BB', actorUid: 'member'};
  injectConflict = true;
  assert.equal((await applyEventProjection(event, store)).status, 'APPLIED'); assert.equal(commits, 2);
  const moved = {...event, version: 2, date: '2026-11-08'};
  assert.equal((await applyEventProjection(moved, store)).status, 'APPLIED');
  const count = commits; assert.equal((await applyEventProjection(moved, store)).status, 'ALREADY_APPLIED'); assert.equal(commits, count);
  const old = await store.get('scheduleDays', event.date), current = await store.get('scheduleDays', moved.date);
  assert.deepEqual(old.data.highlights.events, []); assert.deepEqual(current.data.highlights.events, ['EVENTO:AA:BB:emulator-projection']);
  assert.deepEqual(current.data.highlights.siglas, ['AA']); assert.deepEqual(current.data.highlights.releaseTimes, {AA: 1800000000000});
  const raw = await (await fetch(root + '/scheduleDays/' + moved.date, {headers})).json();
  assert.deepEqual(raw.fields.createdAt, fields.createdAt); assert.equal(typeof raw.fields.updatedAt.timestampValue, 'string');
  assert.deepEqual(raw.fields.positions, fields.positions);
});

test('waiting future schedules rotate behind older pending deliveries', async () => {
  const base = {version: 1, date: '2026-11-09', active: true, scheduleSigla: 'AA', memberSigla: 'BB', actorUid: 'member', status: 'WAITING_SCHEDULE'};
  for (const [id, year] of [['waiting-first', 2000], ['waiting-second', 2001]]) {
    paths.push('eventProjections/' + id);
    await seed('eventProjections/' + id, {...encodeFields({...base, eventId: id}), updatedAt: {timestampValue: year + '-01-01T00:00:00Z'}});
  }
  const first = await store.listPending(); assert.equal(first[0].id, 'waiting-first');
  assert.equal((await applyEventProjection(first[0].data, store)).status, 'WAITING_SCHEDULE');
  const second = await store.listPending(); assert.equal(second[0].id, 'waiting-second');
});

test('FI retry metadata updates never complete or remove a failed outbox request', async () => {
  const fiRoot = root.replace('sahmt-escala-fj', 'sahmt-operacional-fi');
  const path = '/eventProjectionOutbox/emulator-retry-1';
  const created = await fetch(fiRoot + path, {method: 'PATCH', headers, body: JSON.stringify({fields: encodeFields({eventId: 'emulator-retry', version: 1, status: 'PENDING'})})});
  assert.equal(created.status, 200);
  const fiStore = createModuleStore({station: 'FI', getAccessToken: async () => 'synthetic', fetchImpl: async (url, options) => {
    const googlePrefix = 'https://firestore.googleapis.com/v1/projects/sahmt-operacional-fi/databases/(default)/documents';
    assert.ok(url.startsWith(googlePrefix)); return fetch(fiRoot + url.slice(googlePrefix.length), {...options, headers});
  }});
  try {
    await fiStore.transaction(async transaction => {await transaction.get('eventProjectionOutbox', 'emulator-retry-1'); transaction.deferOutbox('emulator-retry-1');});
    const current = await fiStore.get('eventProjectionOutbox', 'emulator-retry-1');
    assert.equal(current.data.status, 'PENDING'); assert.equal(current.data.version, 1);
    assert.equal(typeof current.data.lastAttemptAt, 'number'); assert.equal(typeof current.data.updatedAt, 'number');
    await assert.rejects(fiStore.get('scheduleDays', '2026-11-06'), /DOMAIN_STORE_PATH_DENIED/);
  } finally {await fetch(fiRoot + path, {method: 'DELETE', headers});}
});

test('FJ Firestore atomically confirms a reviewed absence and detects a duplicate without changing the schedule',async()=>{
  const eventId='emulator-absence-score',version=1,queueId=eventId+'-1-absence-score',uid='emulator-score-user',date='2026-11-07';
  const fixtures=Object.entries({
    ['events/'+eventId]:{eventType:'Ausência',active:true,status:'OPEN',version,date,memberSigla:'ZZ'},
    ['absenceScoreReviews/'+eventId]:{eventVersion:version,date,memberSigla:'ZZ',points:-12},
    ['eventProjectionOutbox/'+queueId]:{eventId,version,kind:'ABSENCE_SCORE_REVIEW',actorUid:'admin',status:'PENDING',updatedAt:9},
    ['contacts/ZZ']:{sigla:'ZZ',email:'emulator-fj-absence@example.test',active:true},
    ['users/'+uid]:{uid,email:'emulator-fj-absence@example.test',active:true,access:true}
  });
  paths.push(...fixtures.map(([path])=>path),'fjPerformanceLedger/'+eventId,'fjPerformanceSummaries/'+uid);
  for(const [path,fields] of fixtures)await seed(path,encodeFields(fields));
  const scheduleBefore=await store.get('scheduleDays',date);
  const run=()=>drainEventProjections({station:'FJ',store,scoreFj:true});
  await run();
  assert.equal((await store.get('eventProjectionOutbox',queueId)).data.status,'DONE');
  assert.equal((await store.get('fjPerformanceLedger',eventId)).data.points,-12);
  assert.equal((await store.get('fjPerformanceSummaries',uid)).data.total,-12);
  await run();
  assert.equal((await store.get('fjPerformanceSummaries',uid)).data.total,-12);
  assert.deepEqual(await store.get('scheduleDays',date),scheduleBefore);
});

test('FJ direct score and event marker commit together and survive a conflict, replay and cancellation',async()=>{
  const id='demand',date='2026-11-10',uid='operator',target='fj-demand-user';
  const writes={
    ['scheduleDays/'+date]:{version:1,date,highlights:{events:[],releaseTimes:{AA:1800000000000}}},
    ['users/'+target]:{uid:target,email:'demand@example.test',active:true,access:true},
    'contacts/DD':{active:true,email:'demand@example.test',sigla:'DD'},
    ['events/'+id]:{version:1,active:true,date,eventType:'ATRASO',delayMultiple:2,scheduleSigla:'AA',memberSigla:'DD',updatedByUid:uid},
    ['eventProjectionOutbox/'+id+'-1']:{actorUid:uid,version:1,eventId:id,status:'PENDING'}
  };
  paths.push(...Object.keys(writes),'eventProjections/'+id,'fjPerformanceSummaries/'+target,'fjPerformanceLedger/'+id,
    'eventProjectionOutbox/'+id+'-2','rankingSignals/current');
  for(const [path,value] of Object.entries(writes))await seed(path,encodeFields(value));
  const submit=version=>scoreFjFromActor(store,{eventId:id,version,review:false,uid});
  injectConflict=true;
  const start=commits;
  await submit(1);
  await submit(1);
  assert.equal(commits-start,2);
  assert.equal((await store.get('fjPerformanceSummaries',target)).data.total,-2);
  assert.equal((await store.get('eventProjectionOutbox',id+'-1')).data.status,'DONE');
  assert.deepEqual((await store.get('scheduleDays',date)).data.highlights.events,['EVENTO:AA:DD:ATRASO:2:demand']);
  await seed('events/'+id,encodeFields({...writes['events/'+id],version:2,active:false}));
  await seed('eventProjectionOutbox/'+id+'-2',encodeFields({actorUid:uid,version:2,eventId:id,status:'PENDING'}));
  await submit(2);
  assert.equal((await store.get('fjPerformanceSummaries',target)).data.total,0);
  assert.deepEqual((await store.get('scheduleDays',date)).data.highlights,{events:[],releaseTimes:{AA:1800000000000}});
});
