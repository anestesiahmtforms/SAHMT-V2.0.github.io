import test from 'node:test';
import {withinDeadline} from '../src/async-deadline.js';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../src/auth.js', import.meta.url), 'utf8');
const fn = source.slice(source.indexOf('async function showCachedSession('), source.indexOf('export function watchSession('));
test('resposta do perfil local após troca de usuário é descartada', async () => {
  const states = [];
  const ctx = vm.createContext({readCachedProfile: () => assert.fail('leitura local')});
  vm.runInContext(fn, ctx);
  await ctx.showCachedSession({uid: 'a'}, state => states.push(state), () => false);
  assert.equal(states.length, 0);
});
test('perfil local de outra identidade nunca abre a sessão', async () => {
  const states = [];
  const ctx = vm.createContext({withinDeadline,readCachedProfile: async () => ({uid: 'other', active: true, access: true}), profileForPresentation: value => value}); vm.runInContext(fn, ctx);
  await ctx.showCachedSession({uid: 'a'}, state => states.push(state));
  assert.equal(states[0].status, 'auth-limited');
  assert.equal(states[0].profile.access, false);
  assert.equal(Object.keys(states[0].profile.permissions).length, 0);
});
