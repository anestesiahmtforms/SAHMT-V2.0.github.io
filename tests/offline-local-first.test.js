import test from 'node:test';
import assert from 'node:assert/strict';
import {readThroughSafeCache} from '../src/offline-cache.js';

for (const kind of ['contacts', 'stations']) {
  test(kind + ' exige uma resposta do servidor em cada consulta', async () => {
    let reads = 0;
    const query = () => readThroughSafeCache({
      uid: 'fixture', kind, id: 'active', localFirst: true,
      readCache: () => assert.fail('leitura local'),
      writeCache: () => assert.fail('persistência local'),
      fetchOnline: async () => ++reads
    });
    assert.equal(await query(), 1);
    assert.equal(await query(), 2);
  });
}
