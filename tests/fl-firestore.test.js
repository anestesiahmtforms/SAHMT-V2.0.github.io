import test from 'node:test';
import assert from 'node:assert/strict';
import {ids,cycle,hour} from '../worker-fl/core.js';
import {validSnapshot,saveSnapshot,enrich,isCollector} from '../worker-fl/firestore.js';
import {metric} from '../worker-fl/google.js';
test('FL preserva a última leitura diante de falhas e distingue ausência de zero',async()=>{
 const [start,end]=cycle(Date.parse('2026-03-08T15:00Z'));
 assert.equal(end-start,23*hour);
 let saved;
 const kv={get:()=>saved,put:(k,v,opts)=>{saved=JSON.parse(v);assert.equal(opts.expirationTtl,40*86400)}};
 const row={reads:0,writes:null,deletes:null,peak:0,peakAt:start,recent:0};
 const batch={start,end,rows:Object.fromEntries(ids.map(id=>[id,row]))};
 assert.ok(!validSnapshot({...batch,end:end+hour},end));
 await saveSnapshot(kv,batch,end,'test');
 batch.rows.FA=null;
 await saveSnapshot(kv,batch,end,'test');
 assert.equal(saved.rows.FA.reads,0);
 const g=enrich({},[saved,null,saved],false).google;
 assert.deepEqual(g.rows[0].points,[null,0]);
 assert.ok(g.rows[0].failed);
 assert.equal(g.rows[0].mean,0);
 assert.equal(await isCollector(new Request('https://example.com'),{}),false);
});
test('FL recusa resposta parcial do Google',async()=>{
 await assert.rejects(metric('FA','read',0,hour,'test',hour,async()=>Response.json({nextPageToken:'more'})),/PARTIAL/);
});
