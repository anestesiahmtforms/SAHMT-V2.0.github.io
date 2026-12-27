const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

test('a rotina de sincronização cancela o temporizador antigo sem agendar reenvios', () => {
  const source = readFileSync(join(__dirname, '../src/main.js'), 'utf8');
  const start = source.indexOf('function scheduleOutboxRetry(');
  const end = source.indexOf('async function revalidateOnlineSession()', start);
  assert.ok(start >= 0 && end > start);
  const cleared = [];
  const ctx = vm.createContext({
    outboxRetryTimer: 42,
    clearTimeout: id => cleared.push(id),
    setTimeout: () => assert.fail('reenvio agendado')
  });
  vm.runInContext(source.slice(start, end), ctx);
  ctx.scheduleOutboxRetry();
  assert.deepEqual(cleared, [42]);
  assert.equal(ctx.outboxRetryTimer, null);
});
