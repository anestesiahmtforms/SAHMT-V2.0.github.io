import {before, beforeEach, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {collection, doc, getDocs, setDoc, getDoc, updateDoc, writeBatch, serverTimestamp} from 'firebase/firestore';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import {fiEmulatorPort,assertFiEmulator} from './helpers/fi-emulator-address.js';

const projects = {FI: 'sahmt-operacional-fi', FJ: 'sahmt-escala-fj'};
const environments = {};
const member = {uid: 'member', email: 'member@example.test', displayName: 'Member', sigla: 'AA', active: true, access: true,
  role: 'anestesiologista', permissions: {eventsRead: true, eventsWrite: true, scheduleRead: true, scheduleWrite: true}};
const catalog = {payers: ['Pagador'], creditors: ['Credor']};
function db(station, uid = 'member', claims = {}) {
  return environments[station].authenticatedContext(uid, {email: uid + '@example.test', email_verified: true,
    sourceProjectId: 'sahmt-17a16', moduleStation: station, aud: projects[station], faEmailVerified: true,
    moduleLeaseExpiresAt: Math.floor(Date.now() / 1000) + 300,
    firebase: {sign_in_provider: 'custom'}, ...claims}).firestore();
}
async function seed(station, path, data) {
  await environments[station].withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), path), data));
}
before(async () => {
  assertFiEmulator();
  for (const station of ['FI', 'FJ']) environments[station] = await initializeTestEnvironment({projectId: projects[station],
    firestore: {host: '127.0.0.1', port: fiEmulatorPort, rules: await readFile(new URL('../firestore.' + station.toLowerCase() + '.rules', import.meta.url), 'utf8')}});
});
beforeEach(async () => {
  for (const station of ['FI', 'FJ']) {
    await environments[station].clearFirestore();
    await seed(station, 'users/member', {...member, ...(station === 'FJ' ? {role:'gestor'} : {})});
    await seed(station, 'users/admin', {...member, uid: 'admin', email: 'admin@example.test', displayName: 'Admin', permissions: {admin: true}});
  }
  await seed('FI', 'eventCatalogs/operational', catalog);
  await seed('FJ', 'eventCatalogs/operational', catalog);
  await seed('FJ', 'scheduleDays/2026-11-06', {id: '2026-11-06', date: '2026-11-06', positions: [{position: 1, sigla: 'AA'}],
    highlights: {siglas: [], events: [], releaseTimes: {}}, version: 1});
});
after(async () => { for (const environment of Object.values(environments)) await environment.cleanup(); });

function eventRecord(station = 'FI', uid = station === 'FJ' ? 'admin' : 'member', name = uid === 'admin' ? 'Admin' : 'Member') {
  return {id: 'event', clientMutationId: 'event', date: '2026-11-06', memberSigla: 'AA', scheduleSigla: 'AA', memberStatus: 'Member',
    eventType: 'ATRASO', description: '', delayMultiple: 1, substitute: '', shift: '', payer: 'Pagador', creditor: 'Credor', amountToPay: station === 'FJ' ? 200 : 100,
    status: 'OPEN', active: true, createdByUid: uid, updatedByUid: uid, createdByName: name, updatedByName: name,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), version: 1};
}

test('Escala scoring versions require the scoring administrator and immutable future dates',async()=>{
  await seed('FJ','users/scorer',{...member,uid:'scorer',email:'wx2064@gmail.com',permissions:{admin:true}});
  const account=db('FJ','scorer');
  const path='fjScoringConfig/schedule-events';
  const today=new Date(Date.now()-3*60*60000).toISOString().slice(0,10);
  const day=shiftDateKey(today,2);
  const row={effectiveDay:day,delayDebit:2,absenceDebit:12,justification:'Alteração aprovada',version:1,publishedAt:Date.now(),publishedBy:'scorer'};
  const config=(revision,versions,draft=null)=>({revision,versions,draft,updatedBy:'scorer',updatedAt:serverTimestamp()});
  await assertFails(setDoc(doc(db('FJ','admin'),path),config(1,[row])));
  await assertFails(setDoc(doc(account,path),config(1,[{...row,effectiveDay:today}])));
  await assertFails(setDoc(doc(account,path),config(1,[{...row,effectiveDay:'2099-02-31'}])));
  await assertSucceeds(setDoc(doc(account,path),config(1,[row])));
  await assertFails(getDoc(doc(db('FJ'),path)));
  await assertFails(setDoc(doc(account,path),config(2,[{...row,delayDebit:8}])));
  await assertSucceeds(setDoc(doc(account,path),config(2,[row],{effectiveDay:'',delayDebit:1,absenceDebit:12,justification:''})));
  await assertFails(setDoc(doc(account,'fjPerformanceChanges/change'),{points:-2}));
});
test('only destination custom sessions derived from FA may access each module', async () => {
  for (const station of ['FI', 'FJ']) {
    await assertSucceeds(getDoc(doc(db(station), 'users/member')));
    await assertFails(getDoc(doc(db(station, 'member', {sourceProjectId: 'other-project'}), 'users/member')));
    await assertFails(getDoc(doc(db(station, 'member', {moduleStation: station === 'FI' ? 'FJ' : 'FI'}), 'users/member')));
    await assertFails(getDoc(doc(db(station, 'member', {firebase: {sign_in_provider: 'google.com'}}), 'users/member')));
    await assertFails(updateDoc(doc(db(station), 'users/member'), {permissions: {admin: true}}));
  }
});
test('only the scoring administrator may atomically register an absence review and enqueue its distinct event version',async()=>{
  const reviewer='score-admin';
  await seed('FJ','users/'+reviewer,{...member,uid:reviewer,email:'wx2064@gmail.com',permissions:{admin:true}});
  await seed('FJ','events/absence',{active:true,status:'OPEN',date:'2026-11-29',memberSigla:'AA',eventType:'Ausência',version:2});
  await seed('FJ','eventProjectionOutbox/absence-2',{status:'DONE',version:2});
  function save(database,{uid=reviewer,review=true,task=true,points=-12,version=2}={}){
    const batch=writeBatch(database);
    if(review)batch.set(doc(database,'absenceScoreReviews/absence'),{eventVersion:version,memberSigla:'AA',date:'2026-11-29',
      reason:'Ausência sem justificativa aprovada',points,reviewerUid:uid,reviewedAt:serverTimestamp()});
    if(task)batch.set(doc(database,'eventProjectionOutbox/absence-'+version+'-absence-score'),{
      eventId:'absence',version,actorUid:uid,kind:'ABSENCE_SCORE_REVIEW',status:'PENDING',updatedAt:serverTimestamp()
    });
    return batch.commit();
  }
  const database=db('FJ',reviewer);
  await assertFails(save(db('FJ','admin'),{uid:'admin'}));
  await assertFails(save(db('FJ',reviewer,{faEmailVerified:false})));
  await assertFails(save(database,{task:false}));
  await assertFails(save(database,{review:false}));
  await assertFails(save(database,{points:2}));
  await assertFails(save(database,{version:1}));
  await assertSucceeds(save(database));
  assert.equal((await getDoc(doc(database,'absenceScoreReviews/absence'))).data().points,-12);
  await assertFails(save(database));
});
for (const station of ['FI', 'FJ']) {
test(station + ' creates events with an atomic projection request and refuses forged projection versions', async () => {
  const uid = station === 'FJ' ? 'admin' : 'member';
  const database = db(station, uid), batch = writeBatch(database);
  batch.set(doc(database, 'events/event'), eventRecord(station));
  batch.set(doc(database, 'eventProjectionOutbox/event-1'), {eventId: 'event', version: 1, actorUid: uid, status: 'PENDING', updatedAt: serverTimestamp()});
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(database, 'events/event')));
  await assertFails(setDoc(doc(database, 'events/missing'), {...eventRecord(station), id: 'missing', clientMutationId: 'missing'}));
  await assertFails(setDoc(doc(database, 'eventProjectionOutbox/event-2'), {eventId: 'event', version: 2, actorUid: 'member', status: 'PENDING', updatedAt: serverTimestamp()}));
  await assertFails(getDoc(doc(database, 'labels/other-module')));
});
}
for (const [station, editor] of [['FI', 'admin'], ['FJ', 'admin'], ['FJ', 'operator']]) {
test(station + ' event corrections by ' + editor + ' require a matching immutable history entry', async () => {
  const uid = station === 'FJ' ? 'admin' : 'member';
  const database = db(station, uid);
  const creation = writeBatch(database);
  creation.set(doc(database, 'events/event'), eventRecord(station));
  creation.set(doc(database, 'eventProjectionOutbox/event-1'), {eventId: 'event', version: 1, actorUid: uid, status: 'PENDING', updatedAt: serverTimestamp()});
  await assertSucceeds(creation.commit());
  if (editor === 'operator') {
    await seed('FJ', 'users/operator', {...member, uid: editor, email: 'marcio.henrique82@gmail.com', sigla: 'ZZ', role: 'gestor',
      permissions: {}});
  }
  const editorDb = db(station, editor);
  const editorName = editor === 'admin' ? 'Admin' : 'Member';
  const amountToPay = station === 'FJ' ? 73.5 : 200;
  await assertSucceeds(getDocs(collection(editorDb, 'events')));
  await assertFails(updateDoc(doc(editorDb, 'events/event'), {delayMultiple: 2, amountToPay, version: 2,
    updatedByUid: editor, updatedByName: editorName, updatedAt: serverTimestamp()}));
  const current = (await getDoc(doc(database, 'events/event'))).data();
  const fields = ['date','memberSigla','scheduleSigla','memberStatus','eventType','description','delayMultiple','substitute','shift','payer','creditor','amountToPay','status'];
  const previous = Object.fromEntries(fields.map(field => [field, current[field] ?? null]));
  const next = {...previous, delayMultiple: 2, amountToPay};
  const batch = writeBatch(editorDb);
  batch.update(doc(editorDb, 'events/event'), {delayMultiple: 2, amountToPay, version: 2, updatedByUid: editor, updatedByName: editorName, updatedAt: serverTimestamp()});
  batch.set(doc(editorDb, 'events/event/history/2'), {id: '2', eventId: 'event', version: 2, requestId: 'correction',
    actorUid: editor, actorName: editorName, changedFields: ['delayMultiple','amountToPay'], before: previous, after: next, createdAt: serverTimestamp()});
  batch.set(doc(editorDb, 'eventProjectionOutbox/event-2'), {eventId: 'event', version: 2, actorUid: editor, status: 'PENDING', updatedAt: serverTimestamp()});
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(doc(editorDb, 'events/event/history/2'), {actorName: 'Changed'}));
});
}
test('FJ common users cannot launch events even with a legacy eventsWrite grant', async () => {
  await seed('FJ', 'users/member', member);
  const database = db('FJ'), batch = writeBatch(database);
  batch.set(doc(database, 'events/event'), eventRecord());
  batch.set(doc(database, 'eventProjectionOutbox/event-1'), {eventId:'event', version:1, actorUid:'member', status:'PENDING', updatedAt:serverTimestamp()});
  await assertFails(batch.commit());
  await seed('FJ', 'users/member', {...member, role: 'gestor', permissions: {...member.permissions, eventsManage: true}});
  const delegated = writeBatch(database);
  delegated.set(doc(database, 'events/event'), eventRecord('FJ', 'member'));
  delegated.set(doc(database, 'eventProjectionOutbox/event-1'), {eventId:'event', version:1, actorUid:'member', status:'PENDING', updatedAt:serverTimestamp()});
  await assertFails(delegated.commit());
  await seed('FJ', 'users/member', {...member, email: 'marcio.henrique82@gmail.com', role: 'gestor'});
  const launch = (database, delayMultiple, amountToPay = null) => {
    const batch = writeBatch(database);
    batch.set(doc(database, 'events/event'), {...eventRecord('FJ', 'member'), delayMultiple, amountToPay});
    batch.set(doc(database, 'eventProjectionOutbox/event-1'), {eventId:'event', version:1, actorUid:'member', status:'PENDING', updatedAt:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(launch(db('FJ', 'member', {faEmailVerified: false}), 1));
  await assertFails(launch(database, 0));
  await assertFails(launch(database, 1, -5));
  await assertSucceeds(launch(database, 1));
});

test('FJ preserves release highlights and blocks direct event-marker injection', async () => {
  const today=localDateKey();
  for(const day of [-1,0,1].map(offset=>shiftDateKey(today,offset))){
    await seed('FJ','scheduleDays/'+day,{id:day,date:day,positions:[{position:1,sigla:'AA'}],highlights:{siglas:[],events:[],releaseTimes:{}},version:1});
  }
  const reference = doc(db('FJ', 'admin'), 'scheduleDays/'+today);
  const release = uid => ({'highlights.siglas': ['AA'], 'highlights.releaseTimes': {AA: 1800000000000},
    updatedByUid: uid, updatedAt: serverTimestamp(), version: 2});
  await assertFails(updateDoc(doc(db('FJ'), reference.path), release('member')));
  for(const offset of [-1,1])await assertFails(updateDoc(doc(db('FJ','admin'),'scheduleDays/'+shiftDateKey(today,offset)),release('admin')));
  await assertSucceeds(updateDoc(reference, release('admin')));
  await assertFails(updateDoc(reference, {'highlights.events': ['EVENTO:AA:AA:forged'],
    updatedByUid: 'admin', updatedAt: serverTimestamp(), version: 3}));
  await assertFails(setDoc(doc(db('FJ'), 'events/forged'), eventRecord()));
  const value = (await assertSucceeds(getDoc(reference))).data();
  assert.deepEqual(value.highlights.siglas, ['AA']);
});

test('destination refresh tokens cannot extend an expired module lease', async () => {
  for (const station of ['FI', 'FJ']) {
    await assertFails(getDoc(doc(db(station, 'member', {moduleLeaseExpiresAt: Math.floor(Date.now() / 1000) - 10}), 'users/member')));
    await assertFails(getDoc(doc(db(station, 'member', {moduleLeaseExpiresAt: null}), 'users/member')));
    await assertFails(getDoc(doc(db(station, 'member', {moduleLeaseExpiresAt: String(Math.floor(Date.now() / 1000) + 300)}), 'users/member')));
    await assertSucceeds(getDoc(doc(db(station), 'users/member')));
  }
});

test('checklist and operational consumers can read the local FJ member directory without Escala write access', async () => {
  await seed('FJ', 'eventMembers/AA', {sigla: 'AA', active: true, name: 'Member'});
  for (const permission of ['checklistSign', 'eventsRead']) {
    await seed('FJ', 'users/member', {...member, permissions: {[permission]: true}});
    await assertSucceeds(getDoc(doc(db('FJ'), 'eventMembers/AA')));
    await assertSucceeds(getDoc(doc(db('FJ'), 'scheduleDays/2026-11-06')));
    await assertFails(updateDoc(doc(db('FJ'), 'scheduleDays/2026-11-06'), {positions: []}));
  }
});
