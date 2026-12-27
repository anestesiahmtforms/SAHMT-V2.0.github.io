import test from 'node:test';
import assert from 'node:assert/strict';
import {persistOperationalMutation} from '../src/offline-mutation.js';

function submit(sendRemote, options = {}) {
  return persistOperationalMutation({
    id: 'request-1', online: true, sendRemote,
    saveLocal: () => assert.fail('persistência local'),
    clearLocal: () => assert.fail('remoção local'),
    ...options
  });
}

for (const outcome of ['success', 'permission-denied']) {
  test('resposta tardia não provoca reenvio ou falsa confirmação: ' + outcome, async () => {
    let finish, sends = 0;
    const pending = submit(() => new Promise((resolve, reject) => {
      sends++;
      finish = () => outcome === 'success' ? resolve({id: 'request-1'})
        : reject(Object.assign(Error('denied'), {code: outcome}));
    }), {timeoutMs: 20});
    await assert.rejects(pending, {code: 'write-unconfirmed', requestId: 'request-1'});
    finish();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sends, 1);
  });
}

test('gravação confirmada devolve o resultado do servidor', async () => {
  const saved = {id: 'request-1', pendingFirestore: false};
  assert.deepEqual(await submit(async () => saved), saved);
});
test('resposta pendente não é tratada como sucesso', async () => {
  await assert.rejects(submit(async () => ({pendingFirestore: true})),
    {code: 'write-unconfirmed', requestId: 'request-1'});
});
test('recusa de permissão é preservada e comunicada uma vez', async () => {
  const error = Object.assign(Error('denied'), {code: 'permission-denied'});
  const failures = [];
  await assert.rejects(submit(async () => {throw error;}, {
    onFailure: failure => failures.push(failure)
  }), error);
  assert.deepEqual(failures, [error]);
});
