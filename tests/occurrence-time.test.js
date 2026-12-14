import test from 'node:test';
import assert from 'node:assert/strict';
import {occurrenceTime,occurrenceStamp} from '../src/occurrence-time.js';

test('Horário de Brasília na mudança de dia',()=>{
  const ms=Date.parse('2026-12-14T02:05:00Z');
  for(const value of [ms,new Date(ms),{toMillis:()=>ms},{seconds:ms/1000}])
    assert.match(occurrenceTime(value),/13\/12\/2026 às 23:05/);
});
test('Indicadores de estado e datas ausentes não viram horários',()=>{
  for(const value of [true,false,null,undefined,NaN,'2026-12-14'])
    assert.equal(occurrenceStamp('Registro',value),'');
});
