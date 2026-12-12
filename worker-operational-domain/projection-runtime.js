import {createHmac, timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {boundedJson, fail} from './identity.js';
import {normalizeProjectionEvent, planEventProjection} from './projection-plan.js';
import {applyFjScore} from './fj-performance.js';
import {decodeFields} from '../worker-training/firestore.js';
import {assertProjectionFoldersReadable,projectionPolicyError} from './folder-policy.js';

const ENDPOINT = 'https://sahmt-fj-escala.sahmt-fj-563bc56a.workers.dev/internal/v1/event-projection';
const absenceReviewKind = 'ABSENCE_SCORE_REVIEW';
const scoresPerTick = 2;
const scoreNeedsReview = new Set([
  'DOMAIN_FJ_DELAY_INVALID','DOMAIN_FJ_EVENT_INVALID','DOMAIN_FJ_CONTACT_REQUIRED','DOMAIN_FJ_USER_REQUIRED','DOMAIN_FJ_SUMMARY_INVALID'
]);
function requireSecret(secret) {if (!/^[A-Za-z0-9_-]{43,128}$/.test(secret || '')) throw fail('DOMAIN_PROJECTION_CONFIG_REQUIRED');}
export function projectionHeaders(body, secret, {now = Date.now} = {}) {
  requireSecret(secret); const timestamp = String(now());
  return {'Content-Type': 'application/json', 'X-Sahmt-Projection-Timestamp': timestamp,
    'X-Sahmt-Projection-Signature': createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex')};
}

export async function verifyProjectionRequest(request, secret, {now = Date.now} = {}) {
  requireSecret(secret);
  const timestamp = request.headers.get('X-Sahmt-Projection-Timestamp'), signature = request.headers.get('X-Sahmt-Projection-Signature');
  if (request.method !== 'POST' || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '') ||
      !/^\d{13}$/.test(timestamp || '') || Math.abs(now() - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature || ''))
    throw fail('DOMAIN_PROJECTION_SIGNATURE_INVALID', 401);
  if (!request.body) throw fail('DOMAIN_PROJECTION_INVALID', 400);
  const reader = request.body.getReader(), chunks = []; let size = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength; if (size > 8192 || chunks.length >= 128) throw fail('DOMAIN_BODY_LIMIT', 413);
      chunks.push(part.value);
    }
  } finally {await reader.cancel().catch(() => {});}
  const bytes = Buffer.concat(chunks), expected = createHmac('sha256', secret).update(timestamp + '.').update(bytes).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw fail('DOMAIN_PROJECTION_SIGNATURE_INVALID', 401);
  let event; try {event = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));} catch {throw fail('DOMAIN_PROJECTION_INVALID', 400);}
  return normalizeProjectionEvent(event);
}

export async function applyEventProjection(event, store, scoreItem=null) {
  const validated = normalizeProjectionEvent(event);
  return store.transaction(async transaction => {
    await assertProjectionFoldersReadable(transaction);
    const keys = [['eventProjections',validated.eventId],...(scoreItem?[['eventProjectionOutbox',scoreItem.id]]:[])];
    const [current,readOutbox] = transaction.getMany ? await transaction.getMany(keys) : await Promise.all(keys.map(key=>transaction.get(...key)));
    const previous = current?.data || null;
    const outbox = readOutbox?.data;
    if (scoreItem && (!outbox || outbox.eventId!==validated.eventId || outbox.version!==scoreItem.data.version || outbox.kind))
      throw fail('DOMAIN_PROJECTION_SOURCE_UNAVAILABLE');
    const plan=await projectInTransaction(transaction,validated,previous);
    if(outbox?.status==='PENDING')transaction.stageFjScore(scoreItem.id,plan.receipt.version);
    return {eventId: validated.eventId, version: plan.receipt.version, status: plan.status};
  });
}

async function projectInTransaction(transaction,validated,previous) {
  const dates = [...new Set([previous?.date, validated.date].filter(Boolean))], schedules = {};
  if (previous) normalizeProjectionEvent(previous);
  const scheduleKeys = dates.map(date=>['scheduleDays',date]);
  const documents = transaction.getMany ? await transaction.getMany(scheduleKeys) : await Promise.all(scheduleKeys.map(key=>transaction.get(...key)));
  documents.forEach((document,index)=>{if(document)schedules[dates[index]]=document.data;});
  const plan = planEventProjection({event: validated, previous, schedules});
  if (plan.status !== 'ALREADY_APPLIED') {
    for (const update of plan.scheduleUpdates) transaction.patchSchedule(update.date, update);
    transaction.setProjection(validated.eventId, plan.receipt);
  }
  return plan;
}

async function settleFjScore(store, item, projectedVersion) {
  return store.transaction(async tx => {
    await assertProjectionFoldersReadable(tx);
    const {eventId,version,kind} = item.data;
    const keys = [['eventProjectionOutbox',item.id],['events',eventId],['fjPerformanceLedger',eventId]];
    const [outbox,source,ledger] = tx.getMany ? await tx.getMany(keys) : await Promise.all(keys.map(key=>tx.get(...key)));
    if (!['PENDING','SCORE_PENDING'].includes(outbox?.data.status)) return;
    if (!Number.isSafeInteger(version) || version < 1 || outbox.data.eventId !== eventId ||
        outbox.data.version !== version || outbox.data.kind !== kind) throw fail('DOMAIN_PROJECTION_SOURCE_UNAVAILABLE');
    const current = source?.data;
    if (!Number.isSafeInteger(current?.version) || current.version < version ||
        projectedVersion && current.version < projectedVersion) throw fail('DOMAIN_PROJECTION_SOURCE_UNAVAILABLE');
    if (kind === absenceReviewKind) {
      if (item.id !== eventId+'-'+version+'-absence-score') throw fail('DOMAIN_PROJECTION_INVALID');
      // An edit generates a normal outbox entry for its own version. A review
      // attached to an older version cannot be used to settle that newer edit.
      if (current.version === version) await applyFjScore(tx,eventId,current,ledger?.data);
    } else {
      await applyFjScore(tx,eventId,current,ledger?.data);
    }
    tx.completeOutbox(item.id,current.version);
  });
}

// Only persisted data can change the schedule. An ordinary app submission
// can now settle the outbox, marker and ledger in one Firestore commit.
function projectionFromSource(eventId,current,before={},station='FJ') {
  const delay = current.eventType === 'ATRASO' && Number.isInteger(current.delayMultiple) &&
    current.delayMultiple >= 1 && current.delayMultiple <= 6 ? {delayMultiple: current.delayMultiple} : {};
  return normalizeProjectionEvent({eventId,version:current.version,date:current.date||before.date,
    active:current.active,scheduleSigla:current.scheduleSigla||'',memberSigla:current.memberSigla||'',
    actorUid:current.updatedByUid||current.createdByUid||(current.sheetDeleted===true?'native:'+station.toLowerCase()+'-sheet':''),...delay});
}

export async function scoreFjFromActor(store,{eventId,version,review,uid}){
  const itemId=eventId+'-'+version+(review?'-absence-score':'');
  let retryProjection=false;
  const process=projectionOnly=>store.transaction(async tx=>{
    retryProjection=false;
    await assertProjectionFoldersReadable(tx);
    const keys=[['eventProjectionOutbox',itemId],['events',eventId]];
    if(!projectionOnly)keys.push(['fjPerformanceLedger',eventId]);
    const [outbox,source,ledger]=tx.getMany?await tx.getMany(keys):await Promise.all(keys.map(key=>tx.get(...key)));
    const queued=outbox?.data,current=source?.data;
    if(!queued||queued.actorUid!==uid||queued.eventId!==eventId||queued.version!==version||
      (queued.kind??null)!==(review?absenceReviewKind:null))throw fail('DOMAIN_FJ_SCORE_DENIED',403);
    if(current?.version!==version||!['PENDING','SCORE_PENDING'].includes(queued.status))
      return {code:'DOMAIN_FJ_SCORE_ALREADY_PROCESSED'};
    const project=!review&&queued.status==='PENDING';
    if(projectionOnly&&!project)return;
    if(project){
      const previous=(await tx.get('eventProjections',eventId))?.data||null;
      const plan=await projectInTransaction(tx,projectionFromSource(eventId,current),previous);
      if(projectionOnly){tx.stageFjScore(itemId,plan.receipt.version);return;}
    }
    try{await applyFjScore(tx,eventId,current,ledger?.data);}
    catch(error){retryProjection=project;throw error;}
    tx.completeOutbox(itemId,version);
    return {code:'DOMAIN_FJ_SCORE_CONFIRMED'};
  });
  try{return await process(false);}
  catch(error){
    // The failed transaction was rolled back. Recheck policy, actor and
    // version before committing just the marker and a durable score retry.
    if(retryProjection)await process(true);
    throw error;
  }
}

async function deferFjScore(store,item,projectedVersion,error) {
  await store.transaction(async tx=>{
    await assertProjectionFoldersReadable(tx);
    const active = (await tx.get('eventProjectionOutbox',item.id))?.data;
    if (!['PENDING','SCORE_PENDING'].includes(active?.status) || active.eventId !== item.data.eventId || active.version !== item.data.version) return;
    const version = projectedVersion || active.processedVersion || active.version;
    if (scoreNeedsReview.has(error.code)) tx.flagFjScore(item.id,version,error.code);
    else tx.deferFjScore(item.id,version);
  });
}

export async function drainEventProjections({station, store, secret, fetchImpl = fetch, scoreFj = false, queueFjScore = scoreFj} = {}) {
  try{await assertProjectionFoldersReadable(store);}
  catch(error){if(error.code==='DOMAIN_FOLDER_DISABLED')return {station,completed:0,failed:0,paused:true};throw error;}
  if (station === 'FI') requireSecret(secret);
  const items = await store.listPending({scoreFj}); let completed = 0, failed = 0;
  const existingScores = [], newScores = [];
  for (const item of items) {
    try {
      if (station === 'FJ' && item.collection === 'eventProjectionOutbox' &&
          (item.data.kind === absenceReviewKind || item.data.status === 'SCORE_PENDING')) {
        if (scoreFj) existingScores.push({item,version:item.data.processedVersion});
        continue;
      }
      await assertProjectionFoldersReadable(store);
      if (station === 'FJ' && item.collection !== 'eventProjectionOutbox') await applyEventProjection(item.data, store);
      else if (station === 'FI' || station === 'FJ') {
        const source = await store.get('events', item.data.eventId);
        if (!source || !Number.isSafeInteger(item.data.version) || source.data.version < item.data.version) throw fail('DOMAIN_PROJECTION_SOURCE_UNAVAILABLE');
        let before = {};
        if (source.data.sheetDeleted === true && source.data.active === false) {
          const archived = await store.get('operationalSheetArchives', source.data.sheetArchiveId);
          if (archived?.data.sourceKey !== 'events/' + item.data.eventId || typeof archived.data.snapshotJson !== 'string' ||
              archived.data.snapshotJson.length > 512000) throw fail('DOMAIN_PROJECTION_ARCHIVE_INVALID');
          let snapshot;try {snapshot = JSON.parse(archived.data.snapshotJson);}catch {throw fail('DOMAIN_PROJECTION_ARCHIVE_INVALID');}
          const archiveRoots = station === 'FJ' ? ['sahmt-escala-fj', 'sahmt-operacional-fi'] : ['sahmt-operacional-fi'];
          if (!archiveRoots.some(project => snapshot.name === 'projects/' + project + '/databases/(default)/documents/events/' + item.data.eventId)) throw fail('DOMAIN_PROJECTION_ARCHIVE_INVALID');
          before = decodeFields(snapshot.fields || {});
        }
        const event = projectionFromSource(item.data.eventId,source.data,before,station);
        let reply;
        if (station === 'FJ') reply = await applyEventProjection(event, store, queueFjScore?item:null);
        else {
        await assertProjectionFoldersReadable(store);
        const body = JSON.stringify(event);
        const response = await fetchImpl(ENDPOINT, {method: 'POST', body, headers: projectionHeaders(body, secret),
          redirect: 'manual', signal: AbortSignal.timeout(20000)});
        reply = await boundedJson(response, 8192);
        if(!response.ok&&projectionPolicyError(reply))throw fail(reply.code,response.status);
        if (!response.ok || reply.eventId !== event.eventId || !Number.isSafeInteger(reply.version) || reply.version < event.version ||
            !['APPLIED', 'ALREADY_APPLIED', 'WAITING_SCHEDULE'].includes(reply.status)) throw fail('DOMAIN_PROJECTION_DELIVERY_UNAVAILABLE');
        }
        if (station === 'FJ' && queueFjScore) {
          if(scoreFj)newScores.push({item,version:reply.version});
          continue;
        }
        await store.transaction(async transaction => {
          await assertProjectionFoldersReadable(transaction);
          const current = await transaction.get('eventProjectionOutbox', item.id);
          if (current?.data.status === 'PENDING') transaction.completeOutbox(item.id, reply.version);
        });
      } else throw fail('DOMAIN_PROJECTION_CONFIG_REQUIRED');
      completed++;
    } catch (error) {
      if (error.code==='DOMAIN_STORE_REQUEST_BUDGET') return {station,completed,failed,deferred:true};
      // A control change is a pause, never a failed delivery or queue mutation.
      if(projectionPolicyError(error)){
        if(error.code==='DOMAIN_FOLDER_DISABLED')return {station,completed,failed,paused:true};
        throw error;
      }
      failed++;
      if (station === 'FI' || item.collection === 'eventProjectionOutbox') await store.transaction(async transaction => {
        await assertProjectionFoldersReadable(transaction);
        const current = await transaction.get('eventProjectionOutbox', item.id);
        if (current?.data.status === 'PENDING') transaction.deferOutbox(item.id);
      }).catch(() => {});
      console.warn(JSON.stringify({station, code: /^DOMAIN_[A-Z_]+$/.test(error.code || '') ? error.code : 'DOMAIN_PROJECTION_UNAVAILABLE'}));
    }
  }
  // Finish the schedule work first so unavailable contact and performance
  // data never keep another schedule item from being projected in this batch.
  for (const {item,version} of [...existingScores,...newScores].slice(0,scoresPerTick)) {
    try {
      await settleFjScore(store,item,version);
      completed++;
    } catch (error) {
      if (error.code==='DOMAIN_STORE_REQUEST_BUDGET') return {station,completed,failed,deferred:true};
      if (projectionPolicyError(error)) {
        if (error.code==='DOMAIN_FOLDER_DISABLED') return {station,completed,failed,paused:true};
        throw error;
      }
      failed++;
      await deferFjScore(store,item,version,error).catch(()=>{});
      console.warn(JSON.stringify({station,code:/^DOMAIN_[A-Z_]+$/.test(error.code||'')?error.code:'DOMAIN_FJ_SCORE_UNAVAILABLE'}));
    }
  }
  return {station, completed, failed};
}
