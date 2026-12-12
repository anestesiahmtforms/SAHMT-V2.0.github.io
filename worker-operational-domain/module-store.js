import {DOMAIN_PROJECTS, boundedJson, fail} from './identity.js';
import {encodeFields, decodeFields} from '../worker-training/firestore.js';

export function createModuleStore({station, getAccessToken, fetchImpl = fetch, scheduledRequestLimit=Infinity} = {}) {
  const projectId = DOMAIN_PROJECTS[station];
  if (!projectId || typeof getAccessToken !== 'function') throw fail('DOMAIN_STORE_CONFIG_INVALID');
  const prefix = `projects/${projectId}/databases/(default)/documents`, root = 'https://firestore.googleapis.com/v1/' + prefix;
  const readable = station === 'FI' ? ['events', 'eventProjectionOutbox', 'operationalSheetArchives'] : ['scheduleDays', 'eventProjections', 'events', 'eventProjectionOutbox', 'operationalSheetArchives'];
  const fjPerformanceCollections = ['fjPerformanceLedger', 'fjPerformanceSummaries'];
  const boundedSchedule = station === 'FJ' && Number.isFinite(scheduledRequestLimit);
  let requests = 0;
  if (station === 'FJ') readable.push('absenceScoreReviews', 'contacts', 'fjScoringConfig', 'fjPerformanceChanges', ...fjPerformanceCollections);
  const name = (collection, id) => {
    if (!(readable.includes(collection)||collection==='runtimePolicy'&&id==='folders') || (!/^[A-Za-z0-9_.@+:%-]{1,180}$/.test(id || '') || ['.','..'].includes(id))) throw fail('DOMAIN_STORE_PATH_DENIED', 400);
    return prefix + '/' + collection + '/' + id;
  };
  async function request(path, body) {
    // Reserve the next request for rollback if any transaction hits the cap.
    if (boundedSchedule && requests >= scheduledRequestLimit && path !== ':rollback') throw fail('DOMAIN_STORE_REQUEST_BUDGET', 429);
    requests++;
    const response = await fetchImpl(root + path, {method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20000),
      headers: {Authorization: 'Bearer ' + await getAccessToken(), 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const data = await boundedJson(response, 2 * 1024 * 1024);
    if (!response.ok) throw fail([409, 412].includes(response.status) || data.error?.status === 'ABORTED' ? 'DOMAIN_STORE_ABORTED' : 'DOMAIN_STORE_UNAVAILABLE',
      [409, 412].includes(response.status) || data.error?.status === 'ABORTED' ? 409 : 503);
    return data;
  }
  async function getMany(keys, transaction) {
    if (!Array.isArray(keys) || keys.length > 10) throw fail('DOMAIN_STORE_PATH_DENIED', 400);
    if (!keys.length) return [];
    const names = keys.map(([collection,id]) => name(collection,id));
    const expected = new Set(names);
    const result = await request(':batchGet', {documents: [...expected], ...(transaction ? {transaction} : {})});
    if (!Array.isArray(result) || result.length !== expected.size) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
    const rows = new Map();
    for (const row of result) {
      const document = row.found, path = document?.name || row.missing;
      if (!expected.has(path) || rows.has(path)) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
      rows.set(path, document ? {id:path.split('/').at(-1), data:decodeFields(document.fields || {}),updateTime:document.updateTime} : null);
    }
    return names.map(path => rows.get(path));
  }
  async function get(collection, id, transaction) {
    return (await getMany([[collection,id]],transaction))[0];
  }
  async function listPending({scoreFj=false}={}) {
    const statuses = station === 'FJ' && scoreFj ? ['PENDING','SCORE_PENDING'] : 'PENDING';
    const queued = await listPendingCollection('eventProjectionOutbox', statuses, boundedSchedule?2:10);
    return station === 'FI' ? queued : [...queued, ...await listPendingCollection('eventProjections', 'WAITING_SCHEDULE', boundedSchedule?1:10)];
  }
  async function listPendingCollection(collection, status, maxRows) {
    const result = await request(':runQuery', {structuredQuery: {from: [{collectionId: collection}],
      where: {fieldFilter: {field: {fieldPath: 'status'}, op:Array.isArray(status)?'IN':'EQUAL', value:encodeFields({status}).status}},
      orderBy: [{field: {fieldPath: 'updatedAt'}, direction: 'ASCENDING'}], limit: maxRows}});
    if (!Array.isArray(result)) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
    return result.filter(item => item.document).map(item => {
      const document = item.document, id = document.name.split('/').at(-1);
      if (document.name !== name(collection, id)) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
      return {id, collection, data: decodeFields(document.fields || {}), updateTime: document.updateTime};
    });
  }
  async function transaction(callback) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const opened = await request(':beginTransaction', {options: {readWrite: {}}});
      if (typeof opened.transaction !== 'string' || !opened.transaction) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
      const transactionId = opened.transaction, writes = []; let committed = false;
      let scoreChanged = false;
      const transform = field => [{fieldPath: field, setToServerValue: 'REQUEST_TIME'}];
      try {
        const result = await callback({get: (collection, id) => get(collection, id, transactionId),
          getMany: keys => getMany(keys,transactionId),
          async findFjUsers(email) {
            if (station !== 'FJ') throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            const result = await request(':runQuery', {transaction: transactionId, structuredQuery: {
              from: [{collectionId:'users'}], where: {fieldFilter: {field:{fieldPath:'email'}, op:'EQUAL', value:{stringValue:email}}},
              select:{fields:['uid','active','access'].map(fieldPath=>({fieldPath}))},limit:2
            }});
            if (!Array.isArray(result) || result.some(row => row.error)) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
            return result.filter(row => row.document).map(({document}) => {
              const id = document.name.split('/').at(-1);
              if (document.name !== prefix + '/users/' + id) throw fail('DOMAIN_STORE_RESPONSE_INVALID');
              return {id, data:decodeFields(document.fields || {})};
            });
          },
          setFjPerformance(collection, id, value) {
            if (station !== 'FJ' || !fjPerformanceCollections.includes(collection)) throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update:{name:name(collection,id),fields:encodeFields(value)},
              updateTransforms:collection==='fjPerformanceLedger'&&value.ruleVersion
                ?[...transform('updatedAt'),...transform('scoredAt')]:transform('updatedAt')});
            scoreChanged = true;
          },
          appendFjScoreChange(id,value){
            if(station!=='FJ')throw fail('DOMAIN_STORE_PATH_DENIED',403);
            writes.push({update:{name:name('fjPerformanceChanges',id),fields:encodeFields(value)},
              currentDocument:{exists:false},updateTransforms:transform('createdAt')});
          },
          setProjection(id, value) {
            if (station !== 'FJ') throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update: {name: name('eventProjections', id), fields: encodeFields(value)}, updateTransforms: transform('updatedAt')});
          },
          patchSchedule(id, value) {
            if (station !== 'FJ') throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update: {name: name('scheduleDays', id), fields: encodeFields({highlights: {events: value.events}, version: value.version, updatedByUid: value.actorUid})},
              updateMask: {fieldPaths: ['highlights.events', 'version', 'updatedByUid']}, updateTransforms: transform('updatedAt'), currentDocument: {exists: true}});
          },
          completeOutbox(id, version) {
            if (!['FI', 'FJ'].includes(station) || !Number.isSafeInteger(version) || version < 1) throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update: {name: name('eventProjectionOutbox', id), fields: encodeFields({status: 'DONE', processedVersion: version})},
              updateMask: {fieldPaths: ['status', 'processedVersion']}, updateTransforms: transform('processedAt'), currentDocument: {exists: true}});
          },
          stageFjScore(id, version) {
            if (station !== 'FJ' || !Number.isSafeInteger(version) || version < 1) throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update:{name:name('eventProjectionOutbox',id),fields:encodeFields({status:'SCORE_PENDING',processedVersion:version})},
              updateMask:{fieldPaths:['status','processedVersion']},updateTransforms:transform('updatedAt'),currentDocument:{exists:true}});
          },
          deferFjScore(id, version) {
            if (station !== 'FJ' || !Number.isSafeInteger(version) || version < 1) throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({update:{name:name('eventProjectionOutbox',id),fields:encodeFields({status:'SCORE_PENDING',processedVersion:version})},
              updateMask:{fieldPaths:['status','processedVersion']},updateTransforms:[...transform('updatedAt'),...transform('lastAttemptAt')],
              currentDocument:{exists:true}});
          },
          flagFjScore(id, version, code) {
            if (station !== 'FJ' || !Number.isSafeInteger(version) || version < 1 || !/^DOMAIN_FJ_[A-Z_]+$/.test(code))
              throw fail('DOMAIN_STORE_PATH_DENIED',403);
            writes.push({update:{name:name('eventProjectionOutbox',id),fields:encodeFields({status:'SCORE_NEEDS_REVIEW',processedVersion:version,scoreError:code})},
              updateMask:{fieldPaths:['status','processedVersion','scoreError']},updateTransforms:transform('processedAt'),
              currentDocument:{exists:true}});
          },
          deferOutbox(id) {
            if (!['FI', 'FJ'].includes(station)) throw fail('DOMAIN_STORE_PATH_DENIED', 403);
            writes.push({transform: {document: name('eventProjectionOutbox', id),
              fieldTransforms: [...transform('updatedAt'), ...transform('lastAttemptAt')]}, currentDocument: {exists: true}});
          }});
        if (scoreChanged) writes.push({update:{name:prefix+'/rankingSignals/current',fields:{}},updateTransforms:transform('updatedAt')});
        if (writes.length) {await request(':commit', {transaction: transactionId, writes}); committed = true;}
        return result;
      } catch (error) {
        if (error.code !== 'DOMAIN_STORE_ABORTED' || attempt === 2) throw error;
      } finally {if (!committed) await request(':rollback', {transaction: transactionId}).catch(() => {});}
    }
    throw fail('DOMAIN_STORE_ABORTED', 409);
  }
  return Object.freeze({get, listPending, transaction});
}
