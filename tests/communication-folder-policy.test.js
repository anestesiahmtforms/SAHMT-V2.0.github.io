import test from 'node:test';import assert from 'node:assert/strict';import {createStore,encodeFields} from '../worker-communication/store.js';import {createFolderPolicyStore} from '../worker-folder-policy/worker.js';
const policy=disabled=>({schemaVersion:1,revision:1,disabled});
function fixture(value,source=null){const calls=[];const store=createStore({source,getToken:async()=> 'synthetic',fetchImpl:async url=>{calls.push(String(url));if(String(url).endsWith('/runtimePolicy/folders'))return value===null?new Response('',{status:404}):Response.json({fields:encodeFields(value)});throw Error('CONTENT_READ');}});return {store,calls};}
for(const action of ['get','page','transaction','getMany'])test('FF stays accessible independently of the communication folder for '+action,async()=>{
 const f=fixture(policy(['comunicacao']));
 await assert.rejects(()=>action==='get'?f.store.get('communicationMessages','one'):action==='page'?f.store.page('communicationMessages'):action==='getMany'?f.store.getMany('communicationMessages',['one']):f.store.transaction(()=>{}),/CONTENT_READ/);
 assert.equal(f.calls.length,1);
 assert.match(f.calls[0],/databases\/comunicacao\/documents/);
 assert.doesNotMatch(f.calls[0],/runtimePolicy/);
});
test('malformed schedule policy denies access and unrelated folders permit the read',async()=>{
 await assert.rejects(fixture({},'FJ').store.get('scheduleDays','day'),{code:'COMM_FOLDER_POLICY_UNAVAILABLE'});
 for(const value of [null,policy(['comunicacao'])]){
  const f=fixture(value,'FJ');
  await assert.rejects(f.store.get('scheduleDays','day'),/CONTENT_READ/);
  assert.equal(f.calls.length,2);
 }
});
for(const source of ['FA','FJ'])test(source+' schedule source checks every embedded dependency',async()=>{for(const folder of ['operacao/escala','operacao/eventos','operacao/escala/ferias']){const f=fixture(policy([folder]),source);await assert.rejects(f.store.get('scheduleDays','day'),{code:'COMM_FOLDER_DISABLED'});assert.equal(f.calls.length,1);}});
test('publisher writes FF policy in the named communication database',async()=>{let observed;const store=createFolderPolicyStore({getAccessToken:async()=> 'synthetic',fetchImpl:async url=>{observed=String(url);return new Response('',{status:404});}});await store.read('FF');assert.match(observed,/projects\/sahmt-comunicacao-ff\/databases\/comunicacao\/documents\/runtimePolicy\/folders/);});
