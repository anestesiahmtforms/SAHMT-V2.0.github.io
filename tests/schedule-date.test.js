import test from 'node:test';
import assert from 'node:assert/strict';
import {localDateKey, scheduleDateWeekday, scheduleTodayWeekday, shiftDateKey} from '../src/schedule-date.js';

test('usa a data local de São Paulo mesmo quando o navegador está em UTC', () => {
  assert.equal(localDateKey(new Date('2026-09-24T02:30:00.000Z')), '2026-09-23');
});

test('navega dias incluindo virada de mês e ano sem erro de horário de verão', () => {
  assert.equal(shiftDateKey('2026-09-30', 1), '2026-10-01');
  assert.equal(shiftDateKey('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDateKey('2024-02-28', 1), '2024-02-29');
});

test('recusa datas impossíveis e deslocamentos fracionários', () => {
  assert.throws(() => shiftDateKey('2026-02-30', 1), TypeError);
  assert.throws(() => shiftDateKey('2026-09-24', 0.5), TypeError);
});

test('o dia da semana no botão Hoje segue a virada de data em Brasília', () => {
  assert.equal(scheduleTodayWeekday(new Date('2026-11-14T02:59:00Z')), 'sexta-feira');
  assert.equal(scheduleTodayWeekday(new Date('2026-11-14T03:00:00Z')), 'sábado');
});

test('identifica o dia escolhido em português, inclusive na virada do ano e em ano bissexto', () => {
  assert.equal(scheduleDateWeekday('2026-12-31'), 'quinta-feira');
  assert.equal(scheduleDateWeekday('2027-01-01'), 'sexta-feira');
  assert.equal(scheduleDateWeekday('2024-02-29'), 'quinta-feira');
  assert.deepEqual([6,7,8,9,10].map(day => scheduleDateWeekday('2027-02-' + String(day).padStart(2,'0'))),
    ['sábado','domingo','segunda-feira','terça-feira','quarta-feira']);
  assert.equal(scheduleDateWeekday(''), '');
  assert.equal(scheduleDateWeekday('2027-02-29'), '');
});
