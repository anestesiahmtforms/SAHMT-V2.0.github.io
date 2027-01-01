import test from 'node:test';
import assert from 'node:assert/strict';
import {frozenRanking} from '../worker-fi-control/frozen-ranking.js';

test('consulta fixa respeita extratos privados e muda somente com a publicação',async()=>{
 const actor={uid:'self'};
 let cutoff=100;
 const db={documents:async paths=>{
  assert.deepEqual(paths,['functionalPerformanceRuntime/fixed-team']);
  return [{group:'team',cutoff,monitor:'{}',packed:JSON.stringify(['self','other'].map(uid=>({
   uid,since:0,total:cutoff,activities:[uid],sections:[uid],score:{percentage:75}
  })))}];
 }};
 const read=(uid,admin=false)=>frozenRanking(actor,'team',admin,db,uid);
 const first=await read();
 assert.equal(first.fixed.length,2);
 assert.equal(first.fixed[1].activities,undefined);
 assert.deepEqual((await read('self')).sections,['self']);
 await assert.rejects(read('other'));
 assert.deepEqual((await read('other',true)).sections,['other']);
 assert.deepEqual(await read(),first);
 cutoff=200;
 assert.equal((await read()).fixed[0].total,200);
});
