import test from 'node:test';
import assert from 'node:assert/strict';
import * as score from '../src/occurrence-score-window.js';

test('a janela de pontuação usa três meses corridos no horário de Brasília',()=>{
 const end=value=>new Date(score.occurrenceWindowEnd(Date.parse(value))).toISOString();
 assert.equal(end('2026-08-31T15:14:00.000Z'),'2026-11-30T15:14:00.000Z');
 assert.equal(end('2027-11-30T18:22:00.000Z'),'2028-02-29T18:22:00.000Z');
 assert.equal(end('2026-09-01T01:20:00.000Z'),'2026-12-01T01:20:00.000Z');
});

test('atrasos compartilham o tema mesmo em categorias diferentes',()=>{
 assert.equal(score.occurrenceScoreTheme('F03','ATRASOS'),'ATRASOS');
 assert.equal(score.occurrenceScoreTheme('F10','ATRASOS'),'ATRASOS');
 assert.equal(score.occurrenceScoreTheme('F10','DOCUMENTACAO'),'DOCUMENTACAO');
 assert.equal(score.occurrenceScoreTheme('F10',''),'F10');
 assert.throws(()=>score.occurrenceScoreTheme('F10','F03'),/THEME_INVALID/);
});
