import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from './evaluation-fb-harness.js';
const profile = uid => ({uid, active: true, access: true});
function pending(h, {same = false, day = '2026-10-03'} = {}) {
  const responsibleUid = 'fixture-a', signerUid = same ? responsibleUid : 'fixture-b';
  h.seed('users', responsibleUid, profile(responsibleUid)); h.seed('users', signerUid, profile(signerUid));
  const snapshot = {date: day, responsibleUid, entries: []}, revision = h.ctx.checklistStoredSnapshotRevision_(snapshot);
  const signature = {id: day + '_' + revision, date: day, responsibleUid, signerUid, revision, snapshot, declaration: true};
  const requestId = day + '_' + signerUid;
  h.ctx.checklistSourceTransaction_(tx => {
    const queued = h.ctx.evaluationQueueChecklistDelivery_(signature, requestId, tx);
    queued.writes.push(h.ctx.evaluationWrite_('checklistSignatures', signature.id, signature, null, ['signedAt']));
    queued.writes.push(h.ctx.evaluationWrite_('checklistSignatureRequests', requestId,
      {id: requestId, signerUid, status: 'VALIDATED', finalSignatureId: signature.id, evaluationStatus: 'PENDING_FB'}, null, ['validatedAt']));
    return {writes: queued.writes, result: true};
  });
  return {id: h.values('checklistScoreOutbox').at(-1).id, requestId, signature};
}
test('consolidation routes scoring to FA despite an obsolete secondary property', () => {
  const h = harness({project:'FA'}); assert.equal(h.ctx.evaluationProject_(),'sahmt-17a16');
  h.properties.set('SAHMT_V2_EVALUATION_PROJECT_ID','sahmt-17a16');
  assert.equal(h.ctx.evaluationProject_(),'sahmt-17a16');
  h.properties.set('SAHMT_V2_EVALUATION_PROJECT_ID','sahmt-gestao-5ae66');assert.equal(h.ctx.evaluationProject_(),'sahmt-17a16');
  h.properties.set('SAHMT_V2_EVALUATION_PROJECT_ID','arbitrary'); assert.throws(()=>h.ctx.evaluationProject_(),/PROJECT_INVALID/);
});

test('management and operational producers remain in FA while occurrence producers route to FC',()=>{
 const h=harness();
 for(const collection of ['managementAreas','activities','activityInteractions','activityScoreReviews','indicators',
 'indicatorMeasurements','actionPlans','actionPlanItems','documents','scopedDocuments','equipment','equipmentEvents',
 'maintenanceRecords','scoringRules','scores','learningActivities','learningActivityReceipts','trainings','trainingProgress',
 'trainingReceipts','trainingCompletions','evaluationFormConfigs']) assert.equal(h.ctx.evaluationCollectionProject_(collection),'sahmt-17a16');
 for(const collection of ['users','documentAccessEmails','checklists','checklistSignatures','events','labels','scheduleDays'])
 assert.equal(h.ctx.evaluationCollectionProject_(collection),'sahmt-17a16');
 for(const collection of ['occurrenceReports','occurrenceAudit','occurrenceScoreClaims','occurrenceCatalogs','occurrenceRuntime'])
 assert.equal(h.ctx.evaluationCollectionProject_(collection),'indicadores---sahmt');
 assert.equal(h.ctx.evaluationCursorProperty_('CURSOR'),'CURSOR_FA_CONSOLIDATED_V1');
 h.properties.delete('SAHMT_V2_EVALUATION_PROJECT_ID');assert.equal(h.ctx.evaluationCursorProperty_('CURSOR'),'CURSOR_FA_CONSOLIDATED_V1');
});
test('historical checklist outbox and paired scoring are repeatable in FA', () => {
  const h=harness(), e=pending(h);
  assert.equal(h.values('evaluationLedger').length,0);
  h.ctx.evaluationDeliverChecklistEvent_(e.id); h.ctx.evaluationDeliverChecklistEvent_(e.id);
  assert.deepEqual(h.values('evaluationLedger').map(x=>x.points).sort(),[-1,1]);
  assert.equal(h.values('evaluationSourceReceipts').length,1);
  assert.equal(h.data('checklistScoreOutbox',e.id).status,'DELIVERED');
  assert.equal(h.data('checklistSignatureRequests',e.requestId).pointsAwarded,1);
  for(const [path] of h.store) {
    if (/\/evaluation[A-Z]/.test(path)) assert.match(path,/projects\/sahmt-17a16\//);
    if (/\/(users|checklistSignatures|checklistScoreOutbox)\//.test(path)) assert.match(path,/projects\/sahmt-17a16\//);
  }
});
test('scheduled person receives no credit and no debit', () => {
  const h=harness(),e=pending(h,{same:true}); h.ctx.evaluationDeliverChecklistEvent_(e.id);
  assert.deepEqual(h.values('evaluationLedger').map(x=>x.points),[0]);
  assert.equal(h.data('checklistSignatureRequests',e.requestId).pointsAwarded,0);
});
test('scoring outage leaves an accepted conference and pending delivery intact', () => {
  const h=harness(),e=pending(h),original=h.ctx.firestoreRequest_;
  h.ctx.firestoreRequest_=(url,o)=>{if(url.endsWith(':beginTransaction'))throw Object.assign(new Error('offline'),{status:503});return original(url,o);};
  assert.throws(()=>h.ctx.evaluationDeliverChecklistEvent_(e.id));
  assert.equal(h.data('checklistScoreOutbox',e.id).status,'PENDING'); assert.ok(h.data('checklistSignatures',e.signature.id));
  h.ctx.firestoreRequest_=original; h.ctx.evaluationDeliverChecklistEvent_(e.id); assert.equal(h.values('evaluationLedger').length,2);
});
test('lost FA acknowledgement retries FB receipt without duplicate points', () => {
  const h=harness(),e=pending(h),original=h.ctx.firestoreRequest_;let fail=true;
  h.ctx.firestoreRequest_=(url,o)=>{
    const b=JSON.parse(o?.payload||'{}');
    if(fail && url.endsWith(':commit') && b.writes?.some(w=>w.update.name.includes('/checklistScoreOutbox/'))) {fail=false;throw new Error('lost acknowledgement');}
    return original(url,o);
  };
  assert.throws(()=>h.ctx.evaluationDeliverChecklistEvent_(e.id));assert.equal(h.values('evaluationLedger').length,2);
  h.ctx.evaluationDeliverChecklistEvent_(e.id);assert.equal(h.values('evaluationLedger').length,2);assert.equal(h.data('checklistScoreOutbox',e.id).status,'DELIVERED');
});
test('tampered event or unapproved source cannot produce points', () => {
  for (const mutate of [
    (h,e)=>{const x=h.data('checklistScoreOutbox',e.id);x.payload.signerUid='attacker';h.seed('checklistScoreOutbox',e.id,x);},
    (h,e)=>h.seed('checklistSignatureRequests',e.requestId,{id:e.requestId,status:'PENDING_VALIDATION',signerUid:e.signature.signerUid,finalSignatureId:e.signature.id}),
    h=>h.seed('users','fixture-b',{uid:'fixture-b',active:false,access:false})
  ]) {const h=harness(),e=pending(h);mutate(h,e);assert.throws(()=>h.ctx.evaluationDeliverChecklistEvent_(e.id));assert.equal(h.values('evaluationLedger').length,0);}
});
test('field order returned by Firestore does not invalidate canonical payload',()=>{
  const h=harness(),e=pending(h),x=h.data('checklistScoreOutbox',e.id);x.payload=Object.fromEntries(Object.entries(x.payload).reverse());h.seed('checklistScoreOutbox',e.id,x);
  h.ctx.evaluationDeliverChecklistEvent_(e.id);assert.equal(h.values('evaluationLedger').length,2);
});
test('mixed-project commit is rejected before writing',()=>{
  const h=harness();assert.throws(()=>h.ctx.evaluationRunTransaction_(()=>({writes:[{update:{name:'projects/sahmt-gestao-5ae66/databases/(default)/documents/scores/x',fields:{}}}],result:true})),/CROSS_PROJECT_WRITE/);
  assert.equal(h.data('users','x'),null);
});
test('drain uses bounded FA pending query and skips delivered events',()=>{
  const h=harness(),e=pending(h);assert.equal(h.ctx.evaluationDrainChecklistDeliveries_().delivered,1);
  assert.equal(h.ctx.evaluationDrainChecklistDeliveries_().delivered,0);
  const q=h.requests.filter(r=>r.body.structuredQuery?.from[0]?.collectionId==='checklistScoreOutbox');assert.ok(q.every(r=>r.body.structuredQuery.limit===20 && r.url.includes('/sahmt-17a16/')));
});

test('FA nunca reenvia nem conta itens excluídos do Checklist como entregues',()=>{
 for(const [flag,reason] of [['sahmtFgRetired_','FG_SOURCE_MOVED'],['faPerformanceOnly_','FA_ONLY_EXCLUDED'],['fbOnlyCentralEnabled_','FB_ONLY_EXCLUDED']]){
  const h=harness(),e=pending(h),before=h.requests.length;
  h.ctx[flag]=()=>true;
  const drain=h.ctx.evaluationDrainChecklistDeliveries_();
  assert.equal(drain.status,reason);
  assert.equal(drain.delivered,0);
  assert.equal(h.ctx.evaluationDeliverChecklistEvent_(e.id).status,reason);
  assert.equal(h.ctx.evaluationQueueChecklistDelivery_().writes.length,0);
  assert.equal(h.requests.length,before);
  assert.equal(h.data('checklistScoreOutbox',e.id).status,'PENDING');
  assert.equal(h.values('evaluationSourceReceipts').length,0);
  assert.equal(h.values('evaluationLedger').length,0);
 }
});

test('a retirada da origem FG bloqueia inclusive a transferência direta antiga do Checklist',()=>{
 const h=harness(),e=pending(h);
 h.ctx.sahmtFgRetired_=()=>true;
 const before=h.requests.length;
 assert.throws(()=>h.ctx.evaluationApplyChecklistTransfer_('2026-10-03','fixture-a','fixture-b',e.id),/FG_SOURCE_MOVED/);
 assert.equal(h.requests.length,before);
 assert.throws(()=>h.ctx.evaluationApplyChecklistTransfer_('2026-10-03','fixture-a','fixture-b',e.id,{correction:true}),/FG_SOURCE_MOVED/);
 assert.equal(h.values('evaluationLedger').length,0);
});

test('a mudança de modo durante a leitura da fila não produz uma entrega fictícia',()=>{
 const h=harness(),e=pending(h),query=h.ctx.evaluationQuery_;
 h.ctx.evaluationQuery_=(...args)=>{const rows=query(...args);h.ctx.sahmtFgRetired_=()=>true;return rows;};
 const result=h.ctx.evaluationDrainChecklistDeliveries_();
 assert.equal(result.delivered,0);
 assert.equal(result.status,'FG_SOURCE_MOVED');
 assert.equal(h.data('checklistScoreOutbox',e.id).status,'PENDING');
 assert.equal(h.values('evaluationSourceReceipts').length,0);
});

test('a retirada do Checklist preserva o estorno pareado de uma transferência histórica',()=>{
 const h=harness(),e=pending(h);
 h.ctx.evaluationDeliverChecklistEvent_(e.id);
 const credit=h.values('evaluationAwards').find(a=>a.leg==='CREDIT');
 h.ctx.sahmtFgRetired_=()=>true;
 h.seed('users','admin',{...profile('admin'),role:'administrador_app',permissions:{managementManage:true}});
 h.seed('evaluationRequests','reversal',{id:'reversal',type:'CORRECT_SCORE',status:'PENDING',actorUid:'admin',
   payload:{awardId:credit.id,category:'PERFORMANCE',expectedAwardVersion:credit.awardVersion,correctedPoints:0,reason:'Estorno histórico autorizado'}});
 h.ctx.evaluationProcessScoreCorrection_({id:'reversal'});
 assert.deepEqual(h.values('evaluationAwards').map(a=>a.points),[0,0]);
 assert.equal(h.values('evaluationLedger').length,4);
 assert.equal(h.values('evaluationSourceReceipts').length,1);
});
