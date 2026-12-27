import test from 'node:test';
import assert from 'node:assert/strict';
import {isOfflineRuntimeForced, setOfflineRuntimeMode, shouldQueueOfflineOperationalWrite} from '../src/offline-runtime-mode.js';

test('offline runtime pode ser ativado pelo estado de sessão e depois reaberto após validação online', () => {
  setOfflineRuntimeMode(true);
  assert.equal(isOfflineRuntimeForced(), true);
  setOfflineRuntimeMode(false);
  assert.equal(isOfflineRuntimeForced(), false);
});

test('nenhum estado de conexão permite enfileirar gravações', t => {
  t.after(() => setOfflineRuntimeMode(false));
  for (const forced of [false, true]) {
    setOfflineRuntimeMode(forced);
    for (const online of [false, true]) for (const sessionOffline of [false, true]) {
      assert.equal(shouldQueueOfflineOperationalWrite({online, sessionOffline}), false);
    }
  }
});
