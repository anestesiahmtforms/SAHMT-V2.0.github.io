import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createFiControlWorker} from '../worker-fi-control/worker.js';
const admin={uid:'personal',googleUid:'synthetic',email:'wx2064@gmail.com',profile:{active:true,access:true,role:'administrador_app'}};
const env={FI_CONTROL_ENABLED:'true'};
function auth(project){
 const now=Math.floor(Date.now()/1000);
 const claims={sub:'personal',email:admin.email,email_verified:true,aud:project,iss:'https://securetoken.google.com/'+project,
  iat:now,auth_time:now,exp:now+600,firebase:{sign_in_provider:'google.com',identities:{'google.com':[admin.googleUid]}}};
 return 'Bearer head.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.end';
}
test('FI catalogue limits origin access to the scoring administrator and has no FF dependency',async()=>{
 const calls=[];
 let actor={...admin,profile:{}};
 const worker=createFiControlWorker({verifyActor:async(r,e,options)=>{
  assert.ok(options.googleActor&&options.googleProviderId&&options.participant);
  return actor;
 },buildServices:()=>assert.fail(),fetchImpl:async(url,init)=>{
  calls.push(new URL(url).hostname);
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:admin.uid,email:admin.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:admin.googleUid}]}]});
  assert.equal(JSON.parse(init.body).action,'OBLIGATION_CATALOG');
  return Response.json({items:[{kind:'TRAINING',id:'one',title:'Course',version:2,maxScore:5}]});
 }});
 const run=(input,accountMode)=>worker.fetch(new Request('https://local/v1/control',{method:'POST',
  headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json',Authorization:auth('sahmt-17a16'),'X-SAHMT-FB-Authorization':auth('sahmt-gestao-5ae66')},
  body:JSON.stringify({action:'scoring.catalog',input,accountMode})}),env);
 const input={kind:'TRAINING'};
 assert.equal((await run(input)).status,403);
 actor=admin;
 assert.equal((await run(input,'team')).status,403);
 assert.equal((await run({...input,uid:'other'})).status,400);
 assert.equal(calls.length,0);
 const result=await run(input);
 assert.equal(result.status,200);
 assert.equal((await result.json()).items[0].id,'one');
 assert.deepEqual(calls,['identitytoolkit.googleapis.com','sahmt-html-training.anestesiahmtforms2.workers.dev']);
});
test('FK administrative rules share a single read until expiration, identity change or write conflict',async()=>{
 const source=readFileSync(new URL('../src/functional-score-rules.js',import.meta.url),'utf8').replace(/^import .*$/gm,'').replaceAll('export ','');
 let count=0,time=0;
 const auth={currentUser:{}},db={};
 const context=vm.createContext({Date:{now:()=>time},collection:()=>({}),doc:()=>({}),getFunctionalFirestore:()=>db,getFunctionalAuth:()=>auth,
  getDocsFromServer:async()=>{count++;return {docs:[{id:'one',data:()=>({points:1})}]};},
  runTransaction:async()=>{throw Error('RULE_CHANGED');}});
 vm.runInContext(source,context);
 const read=()=>context.readScoreRules('admin');
 const [a,b]=await Promise.all([read(),read()]);
 a.clear();assert.equal(b.size,1);
 await read();assert.equal(count,1);
 time=60000;await read();assert.equal(count,2);
 auth.currentUser={};await read();assert.equal(count,3);
 await assert.rejects(context.saveScoreRule('one',{},'admin',1),/RULE_CHANGED/);
 await read();assert.equal(count,4);
});
