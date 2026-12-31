import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudFF,sample,ratio,sumReads,closeFF,officialFF,dailyFF} from '../worker-fl/ff-daily.js';
import {hour,cycle,merge,valid} from '../worker-fl/core.js';
test('FF mantém clientes antigos, separa abortos e falhas e exclui limites de outro dia',()=>{
 const v={FF:[0,0,0,0,0]},d={FF:[0,0,0,0,0,7,2,1]};
 assert(valid(v)&&valid(d));assert(!valid({FA:d.FF}));
 const value=merge(merge({},v),d);
 assert.deepEqual(sample([{value,time:10},{value,time:11}],10,11),{total:10,interrupted:3,aborted:2,network:1,percent:30});
 assert.equal(ratio(0,0),null);assert.equal(ratio(3839,996).percent,25.9);
});
test('FL soma apenas intervalos oficiais completos do ciclo e distingue zero e ausência',()=>{
 const [start,end]=cycle(Date.parse('2026-12-31T14:00Z'));
 const point=(t,n)=>({interval:{startTime:new Date(t).toISOString(),endTime:new Date(t+hour).toISOString()},value:{int64Value:String(n)}});
 const count=(...points)=>sumReads({timeSeries:[{points}]},start,end);
 assert.equal(count(point(start,4),point(end-hour,6)),10);
 assert.equal(count(point(start,0)),0);
 assert.equal(count(point(end,9)),null);
 assert.equal(count(point(start,2),point(start,2)),null);
 assert.equal(count(),null);
});
test('FL separa dados oficiais da amostra e rejeita ciclos em aberto',async()=>{
 const kv=new Map(),env={AUDIT:{get:()=>kv,put:(k,v)=>kv.set(k,JSON.parse(v))}};
 const now=Date.parse('2027-01-03T09:07:00Z');
 const report=await closeFF(now,env,{read:async()=>[]});
 assert.equal(report.date,'2027-01-02');
 assert.equal(officialFF(now,{date:'2027-01-03',reads:4}),null);
 kv.set('ff-official:'+report.date,officialFF(now,{date:report.date,reads:100,total:10,interrupted:2}));
 const row=await dailyFF(env,now);
 assert.equal(row.reads,100);assert.equal(row.app,null);assert.equal(row.cloud.percent,20);
});

test('FL validates aggregate counts and rejects partial Cloudflare results',async t=>{
 const period={start:0,end:24*hour};
 const rows=['ok','clientDisconnected'].map((status,i)=>({dimensions:{status},sum:{requests:[2843,996][i]}}));
 const body={data:{viewer:{accounts:[{workersInvocationsAdaptive:rows}]}}};
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json(body));
 assert.equal(await cloudFF(period,null),null);
 assert.equal(mock.mock.callCount(),0);
 assert.deepEqual(await cloudFF(period,'test'),{total:3839,interrupted:996,percent:25.9});
 body.errors=[{message:'partial'}];
 assert.equal(await cloudFF(period,'test'),null);
});
