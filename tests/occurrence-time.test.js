import test from 'node:test';
import assert from 'node:assert/strict';
import {graDeadlineLabel} from '../src/occurrence-document-workflow-ui.js';
import {occurrenceTime,occurrenceStamp} from '../src/occurrence-time.js';

test('Prazo da análise só aparece com horário válido',()=>{
  for(const value of [0,null,undefined,false,-1,NaN])assert.equal(graDeadlineLabel(value),'');
  assert.equal(graDeadlineLabel(Date.parse('2026-12-14T02:05:00Z')),'13/12/2026, 23:05');
});
test('Horário de Brasília na mudança de dia',()=>{
  const ms=Date.parse('2026-12-14T02:05:00Z');
  for(const value of [ms,new Date(ms),{toMillis:()=>ms},{seconds:ms/1000}])
    assert.match(occurrenceTime(value),/13\/12\/2026 às 23:05/);
});
test('Indicadores de estado e datas ausentes não viram horários',()=>{
  for(const value of [true,false,null,undefined,NaN,0,-1,new Date(0),{seconds:0},{toMillis:()=>0},'2026-12-14'])
    assert.equal(occurrenceStamp('Registro',value),'');
});
