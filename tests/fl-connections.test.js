import test from 'node:test';
import assert from 'node:assert/strict';
import {connections,details,station,network,stations} from '../worker-fl/connections.js';
function setup(){
 const data=new Map();
 return {AUDIT:{put:async(k,v)=>data.set(k,v),get:async(k,type)=>Array.isArray(k)?new Map(k.map(i=>[i,JSON.parse(data.get(i)||'null')])):type?JSON.parse(data.get(k)||'null'):data.get(k)}};
}
const now=Date.parse('2026-12-31T15:00Z');
test('14 hosts, independent failures and one retry only for missing analytics',async t=>{
 const env={...setup(),FA_ANALYTICS:'one',FC_ANALYTICS:'two'};
 const spy=t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(options.headers.Authorization==='Bearer two')throw Error();
  return Response.json({data:{viewer:{accounts:[{workersInvocationsAdaptive:[{dimensions:{status:'ok'},sum:{requests:9}},{dimensions:{status:'clientDisconnected'},sum:{requests:1}}]}]}}});
 });
 const {rows,date}=await connections(env,now);
 assert.equal(Object.keys(stations).length,11);
 assert.equal(rows.FA.cloud.total,20);assert.equal(rows.FA.cloud.percent,10);
 assert.equal(rows.FC.state,'error');assert.equal(rows.FB.state,'pending');
 await connections(env,now);assert.equal(spy.mock.callCount(),4);
 assert.equal((await network(env,now)).total,14);
 assert.equal((await details(env,date)).fl.failed.length,14);
});
test('device needs enrollment and may only send boolean results',async()=>{
 const env=setup(),key=crypto.randomUUID(),url='https://test.invalid/codex/sample';
 const page=await station(new Request('https://test.invalid/codex'),env,'/codex');
 assert.match(await page.text(),/mode:'no-cors'.*redirect:'follow'/);
 const post=body=>station(new Request(url,{method:'POST',headers:{Origin:'https://test.invalid','X-Station':key,'Content-Length':String(body.length)},body}),env,'/codex/sample');
 assert.equal((await post('[]')).status,403);
 await env.AUDIT.put('codex-device',Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex'));
 assert.equal((await post('[1]')).status,400);
 assert.equal((await post(JSON.stringify(Array(14).fill(true)))).status,200);
 assert.equal((await post(JSON.stringify(Array(14).fill(false)))).status,204);
});
