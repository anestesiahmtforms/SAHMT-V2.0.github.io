import test from 'node:test';
import assert from 'node:assert/strict';
import * as outbox from '../src/outbox.js';

for (const type of ['events', 'labels', 'checklist', 'occurrences']) {
  test(type + ' não permite criar, confirmar ou reenviar uma operação offline', async () => {
    const uid = 'fixture', requestId = 'record';
    const enqueue = type === 'occurrences' ? outbox.enqueueOccurrenceSubmission : outbox.enqueueOperation;
    const disabled = {code: 'offline-storage-disabled'};
    await assert.rejects(enqueue({uid, type, requestId, payload: {}}), disabled);
    for (const action of [outbox.confirmQueuedOperation, outbox.claimQueuedOperationForSend,
      outbox.updateQueuedOperation, outbox.retryFailedOperation]) {
      await assert.rejects(action(uid, requestId), disabled);
    }
    assert.equal(await outbox.pendingOperationCount(uid), 0);
    assert.deepEqual(await outbox.listQueuedOperations(uid), []);
    assert.deepEqual(await outbox.listAwaitingConfirmationOperations(uid), []);
  });
}
