import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRankingMonitor} from '../src/functional-ranking-monitor.js';

test('ranking exposes module delay without treating a quiet module as overdue',()=>{
  const publishedAt=Date.parse('2026-12-11T17:00:00Z');
  const cutoff=publishedAt-15_000;
  const html=renderRankingMonitor({cutoff,publishedAt,checkedAt:publishedAt+7_400_000,stage:'waiting',
    samples:{FC:{count:2,oldestAt:publishedAt-120_000,newestAt:publishedAt-60_000,batch:cutoff}},
    pending:{FG:publishedAt+20_000}},[],publishedAt+7_400_000);
  assert.match(html,/Ocorrências e Indicadores[\s\S]*1 min 0 s a 2 min 0 s/);
  assert.match(renderRankingMonitor({checkedAt:publishedAt,pending:{FG:publishedAt+20_000},cutoff},[],publishedAt+7_200_000),/Verificação em dia[\s\S]*Atualização pendente/);
  assert.match(html,/Checklist Diário[\s\S]*Atraso detectado/);
  assert.match(html,/Escala<\/strong><span>Sem amostra/);
  assert.match(renderRankingMonitor({cutoff},[],publishedAt),/Verificação sem confirmação recente/);
});
