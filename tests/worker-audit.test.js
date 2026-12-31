import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createFiActorVerifier} from '../worker-fi-control/identity.js';
import {createFunctionalAuthWorker} from '../worker-functional-auth/worker.js';
import {summary,cycle} from '../worker-fl/core.js';
import {workerStation} from '../src/fl-read-control.js';

test('FI reaproveita somente a chave pública válida e verifica cada assinatura',async()=>{
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const key=publicKey.export({format:'jwk'});
 let reads=0,clock=Date.now(),verified=0;
 const verifier=createFiActorVerifier({now:()=>clock,verifySession:async()=>{verified++;return {emailVerified:true}},
 fetchImpl:async()=>{reads++;return Response.json({keys:['demo','other'].map(kid=>({...key,kid}))},{headers:{'Cache-Control':'public, max-age=60',Age:'30'}})}});
 const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 function token(kid){
  const t=encode({alg:'RS256',kid})+'.'+encode({iss:'https://firebaseappcheck.googleapis.com/1072832154794',aud:['projects/1072832154794'],sub:'1:1072832154794:web:38e8e627d4189ebb0a14d3',exp:clock/1000+180,iat:clock/1000});
  return t+'.'+sign('RSA-SHA256',Buffer.from(t),privateKey).toString('base64url');
 }
 const run=t=>verifier(new Request('https://example.test',{headers:{'X-Firebase-AppCheck':t}}),{FI_REQUIRE_APP_CHECK:'true'},{participant:true,shouldReadProfile:()=>false});
 const t=token('demo');
 await run(t);await run(t);assert.equal(reads,1);
 await assert.rejects(run(t.slice(0,-10)+'invalid'),/FI_APP_CHECK_REQUIRED/);assert.equal(verified,2);
 await run(token('other'));assert.equal(reads,2);
 clock+=31000;await run(t);assert.equal(reads,3);
 clock+=180000;await assert.rejects(run(t),/FI_APP_CHECK_REQUIRED/);assert.equal(reads,3);
});
test('FK rejeita entrada nula antes de acionar o Apps Script',async()=>{
 const worker=createFunctionalAuthWorker({fetchImpl:()=>assert.fail()});
 const origin='https://example.test';
 const res=await worker.fetch(new Request(origin+'/v1/functional/ranking-refresh',{method:'POST',headers:{origin},body:'null'}),{FK_AUTH_ORIGIN:origin,FK_HMAC_SECRET:'x'.repeat(32),APPS_SCRIPT_URL:origin});
 assert.equal(res.status,400);assert.equal((await res.json()).code,'REQUEST_INVALID');
});
test('FL exclui a pressão do ciclo anterior e identifica nomes históricos sem registrar a URL',()=>{
 const [start]=cycle(Date.parse('2026-12-31T18:00:00Z'));
 const result=summary(start+60000,[{time:start-300000,value:{FF:[5000,600,0,0,1]}}],{});
 assert.deepEqual(result.levels,{});
 for(const [worker,station] of [['auth-broker','FA'],['operational-channel','FA'],['html-training','FB'],['indicators','FD'],['functional-auth-fk','FK'],['ff-comunicacao','FF'],['fl-monitoramento',undefined]])
  assert.equal(workerStation('https://sahmt-'+worker+'.example.workers.dev/v1'),station);
});
