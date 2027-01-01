import test from 'node:test';
import assert from 'node:assert/strict';
import {planRanges} from '../scripts/lib/fl-ranges.js';
import {ids,hour,minute} from '../worker-fl/core.js';

const now=Date.parse('2027-01-01T13:11:00Z');
test('FL recupera sete ciclos, ignora coletas repetidas e respeita o horário de verão',()=>{
 const ranges=planRanges(now,[]);
 assert.equal(ranges.length,8);
 assert.equal(ranges[0].end,Date.parse('2027-01-01T13:00Z'));
 const history=ranges.map((r,i)=>({...r,closed:i>0,errors:[]}));
 assert.deepEqual(planRanges(now,history.reverse()),[]);
 assert.equal(planRanges(now+hour,history).length,1);
 for(const [date,hours] of [['2026-03-09',23],['2026-11-02',25]]){
  const r=planRanges(Date.parse(date+'T13:00Z'),[])[1];
  assert.equal(r.end-r.start,hours*hour);
 }
});
test('FL retenta somente falhas e não converte falta de amostra em zero',()=>{
 const day=planRanges(now,[])[1];
 for(const id of ids)day.rows[id]={end:day.end,reads:0,writes:null,deletes:null,peak:null,peakAt:null,recent:null};
 Object.assign(day,{closed:true,errors:['FC'],empty:['FD']});
 const retry=planRanges(now,[day])[1];
 assert.deepEqual(ids.filter(id=>!retry.rows[id]),['FC']);
 assert.equal(retry.rows.FD.reads,null);
 assert.equal(retry.rows.FA.reads,0);
 assert.ok(planRanges(day.end+minute,[]).every(r=>r.end<day.end));
});
