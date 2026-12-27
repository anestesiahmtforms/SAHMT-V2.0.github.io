import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {createFbPerformanceWorker} from '../worker-fb-performance/worker.js';
import {encodeFields} from '../worker-training/firestore.js';
import {projectFbPerformance} from '../fb-performance/domain.js';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const fb=read('apps-script-fb/FbPerformance.gs'),fk=read('apps-script-functional/Gateway.gs');
const key='a'.repeat(64),url='https://script.google.com/macros/s/test/exec';
const utilities={Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},getUuid:randomUUID,
 computeHmacSha256Signature:(message,key)=>createHmac('sha256',key).update(message).digest(),
 computeDigest:(alg,msg)=>createHash(alg).update(msg).digest(),base64EncodeWebSafe:b=>b.toString('base64url')};
function fixture(){
 const cache=new Map(),properties=new Map([['FB_DEMAND_FB',key],['FB_DEMAND_FK',key]]);
 const c={Utilities:utilities,Session:{getEffectiveUser:()=>({getEmail:()=>'anestesiahmtforms2@gmail.com'})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k),setProperty:(k,v)=>properties.set(k,v)})},
  ContentService:{MimeType:{JSON:1},createTextOutput:value=>({setMimeType:()=>value})},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},FbPerformanceDomain:{projectFbPerformance}};
 vm.runInNewContext(fb,c);
 const call=body=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(body)}})).code;
 const sign=(at=Date.now(),nonce=randomUUID())=>({at,nonce,caller:'FB',signature:createHmac('sha256',key).update(['FB_PERFORMANCE_V1','FB',at,nonce].join('|')).digest('base64url')});
 return {c,call,sign,cache};
}
test('FB rejects invalid, expired, extra and repeated requests before any calculation',()=>{
 const {c,call,sign}=fixture();let calls=0;c.fbPerformanceCalculate_=()=>calls++;
 const valid=sign();
 for(const body of [{},{...valid,uid:'someone'},sign(Date.now()-61000),{...valid,caller:'FK'}])assert.equal(call(body),'DENIED');
 assert.equal(calls,0);assert.equal(call(valid),'FB_CONFIRMED');assert.equal(call(valid),'DENIED');assert.equal(calls,1);
 c.fbPerformanceCalculate_=()=>{throw Error('synthetic')};
 assert.equal(call(sign()),'FB_PENDING');
});
test('FB leaves a confirmed identical result untouched and recovers a pending revision',()=>{
 const {c,call,sign}=fixture();let ref=null,writes=0,eligible=true;
 c.fbPerformanceHttp_=(path,body)=>{
  if(path==='/fbPerformanceReference/team')return ref;
  if(path==='/fbPerformanceRuntime/current')return {fields:encodeFields({enabled:true,mode:'FB_ONLY',projectId:'sahmt-gestao-5ae66',effectiveFrom:'2026-01-01'})};
  if(path===':runQuery')return body.structuredQuery.from[0].collectionId==='users'?[{document:{name:'users/member',fields:encodeFields({uid:'member',active:eligible,access:true})}}]:[];
  if(path===':commit'){writes++;for(const row of body.writes)if(row.update.name.endsWith('/team'))ref=row.update;}
  return null;
 };
 assert.equal(call(sign()),'FB_CONFIRMED');const count=writes;assert.ok(count>0);
 assert.equal(call(sign()),'FB_CONFIRMED');assert.equal(writes,count);
 ref.fields.status.stringValue='PENDING';assert.equal(call(sign()),'FB_CONFIRMED');assert.ok(writes>count);
 const prior=writes;eligible=false;assert.equal(call(sign()),'FB_CONFIRMED');assert.ok(writes>prior);
});
test('FK signed demand reaches FB and stops on failure',()=>{
 const {c,call}=fixture();let n=0;c.fbPerformanceCalculate_=()=>n++;
 const ctx={Utilities:utilities,PropertiesService:{getScriptProperties:()=>({getProperty:k=>k.endsWith('_URL')?url:key})},
 UrlFetchApp:{fetchAll:opts=>opts.map((opt,i)=>{if(i)return {getResponseCode:()=>200,getContentText:()=>'{"code":"FC_CONFIRMED"}'};assert.equal(opt.url,url);const code=call(JSON.parse(opt.payload));return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({code})}})}};
 vm.runInNewContext(fk,ctx);ctx.fkFbPaused_=()=>false;assert.ok(ctx.fkRefreshSources_()>0);assert.equal(n,1);
 c.fbPerformanceCalculate_=()=>{throw Error('synthetic')};
 assert.throws(()=>ctx.fkRefreshSources_(),/FK_PERFORMANCE_FB_PENDING/);
});
test('only authorized explicit FB access refreshes before getting the reference',async()=>{
 let n=0,allowed=false;
 const worker=createFbPerformanceWorker({verifyIdentity:async()=>({uid:'admin',email:'admin@example.test'}),refresh:async()=>n++,
 getStore:()=>({get:async col=>({users:{role:'administrador_app',uid:'admin',email:'admin@example.test',access:allowed,active:true},
 fbPerformanceRuntime:{enabled:true,projectId:'sahmt-gestao-5ae66',mode:'FB_ONLY',schemaVersion:1,effectiveFrom:'2026-01-01'},
 fbPerformanceReference:{revision:n+1,status:'CONFIRMED'},fbPerformanceSummaries:{revision:n+1,total:0}}[col]),list:async()=>[]})});
 const call=action=>worker.fetch(new Request('https://example.test/v1/fb-performance',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action,input:{subjectUid:'admin'}})}),{FB_PERFORMANCE_ENABLED:'true'});
 assert.equal((await call('REFRESH_PERFORMANCE')).status,403);allowed=true;
 assert.equal((await call('GET_PERFORMANCE')).status,200);assert.equal(n,0);
 assert.equal((await (await call('REFRESH_PERFORMANCE')).json()).reference.performanceRevision,2);assert.equal(n,1);
});
test('FB never installs a clock or a client polling interval',()=>{
 assert.doesNotMatch(fb,/timeBased\(|everyMinutes\(/);
 const client=read('src/fb-performance-client.js');assert.doesNotMatch(client,/setInterval\(|setTimeout\(/);assert.match(client,/REFRESH_PERFORMANCE/);
});
