import {functionalDeploymentConfig} from './helpers/functional-deployment-config.js';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync}from'node:fs';import {createFunctionalAuthWorker}from'../worker-functional-auth/worker.js';
const source=readFileSync(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8');
function fixture(){const data=new Map(),commits=[];let env;const base='projects/fixture-fk/databases/(default)/documents/';const response=(status,value)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(value)});
 env={UrlFetchApp:{fetch(url,o){if(url.endsWith(':batchGet'))return response(200,JSON.parse(o.payload).documents.map(name=>data.has(name)?{found:{name,fields:env.toFirestoreFields_(data.get(name)),updateTime:'v'+(data.get(name).version||0)}}:{missing:name}));if(url.endsWith(':commit')){const batch=JSON.parse(o.payload);commits.push(batch);for(const w of batch.writes)data.set(w.update.name,env.decodeFirestoreFields_(w.update.fields));return response(200,{});}const name=url.replace('https://firestore.googleapis.com/v1/','');return data.has(name)?response(200,{fields:env.toFirestoreFields_(data.get(name))}):response(404,{});}},Utilities:{getUuid:()=>crypto.randomUUID()}};vm.runInNewContext(source,env);env.fkConfig_=functionalDeploymentConfig;env.getFkSnapshotAccessToken_=()=> 'token';env.sha256Hex_=()=> 'key';env.authorizeFaUser_=()=>({uid:'admin',administrator:true,group:'ADMINISTRADOR'});env.readFaDocument_=(_t,p)=>p.startsWith('users/')?{uid:p.slice(6),email:p.slice(6)+'@example.test',active:true,access:true}:{schemaVersion:1,identityStatus:'LINKED',uid:'one',email:'one@example.test',memberCategories:['EFETIVO']};env.functionalDosimetryRoster_=()=>[{uid:'one',email:'one@example.test',name:'Pessoa Um'},{uid:'two',email:'two@example.test',name:'Pessoa Dois'}];for(const [uid,name]of [['one','Pessoa Um'],['two','Pessoa Dois']])data.set(base+'occupationalDosimetryBindings/'+uid,{schemaVersion:1,uid,email:uid+'@example.test',names:[name]});data.set(base+'runtimePolicy/folders',{schemaVersion:1,revision:1,disabled:[]});data.set(base+'occupationalDosimetry/one_2026',{uid:'one',email:'one@example.test',year:2026,values:['ANR',...Array(11).fill(null)],version:1,issuedOn:'2026-04-13',sourceFingerprint:'a'.repeat(64)});return{env,data,commits,base};}
const row=(code,name)=>({code,name,values:[null,'0,2',...Array(10).fill(null)],monitorType:'28'});const input={operation:'PREVIEW_IMPORT',year:2026,issuedOn:'2026-11-15',sourceFingerprint:'b'.repeat(64),fileName:'relatorio.pdf',rows:[row('001','Pessoa Um'),row('002','Pessoa Dois')]};
test('preview resolves existing verified bindings and leaves unknown names unassigned',()=>{const{env,commits}=fixture();const p=env.functionalDosimetryImport_('login',{...input,rows:[...input.rows,row('003','Outra Pessoa')]});assert.equal(p.rows[0].uid,'one');assert.equal(p.rows[0].expectedVersion,1);assert.equal(p.rows[2].uid,null);assert.equal(commits.length,0);});
test('a full PDF import updates separate UID records atomically, preserves unreported months and is idempotent',()=>{const{env,data,commits,base}=fixture();const p=env.functionalDosimetryImport_('login',input),save={...input,operation:'IMPORT',rows:p.rows};const result=env.functionalDosimetryImport_('login',save);assert.equal(result.updated,2);assert.equal(commits.length,1);assert.equal(data.get(base+'occupationalDosimetry/one_2026').values[0],'ANR');assert.equal(data.get(base+'occupationalDosimetry/one_2026').values[1],'0,2');assert.equal(data.get(base+'occupationalDosimetry/two_2026').values[0],null);assert.ok(commits[0].writes.every(w=>w.update.name.startsWith(base)));assert.ok(commits[0].writes.some(w=>w.update.name.includes('/occupationalDosimetryAudit/')));assert.ok(commits[0].writes[0].currentDocument.updateTime);assert.equal(env.functionalDosimetryImport_('login',save).unchanged,2);assert.equal(commits.length,1);assert.throws(()=>env.functionalDosimetryImport_('login',{...save,sourceFingerprint:'c'.repeat(64)}),/FK_DOSIMETRY_CONFLICT/);assert.equal(commits.length,1);});
for(const affiliation of ['team','resident','substitute']){
 test(affiliation+' may read only their own dosimetry and cannot import',()=>{
  const {env,commits,base,data}=fixture();
  const actor={uid:'one',email:'one@example.test',affiliation,administrator:false};
  env.authorizeFaUser_=(_,withAssignment)=>{if(withAssignment)assert.equal(withAssignment,true);return actor;};
  const get=subjectUid=>env.functionalDosimetry_('login',{operation:'GET',subjectUid,year:2026});
  assert.equal(get('one').record.values[0],'ANR');
  assert.throws(()=>get('two'),/FK_AUTH_DENIED/);
  assert.throws(()=>env.functionalDosimetryImport_('login',input),/FK_AUTH_DENIED/);
  data.get(base+'runtimePolicy/folders').disabled=['funcional/biosseguranca'];
  assert.throws(()=>get('one'),/FK_FOLDER_DISABLED/);
  assert.equal(commits.length,0);
 });
}
test('dosimetry rejects unlinked, shared and changed identities',()=>{
 const {env}=fixture();
 const actor={uid:'one',email:'one@example.test',affiliation:'resident',administrator:false};
 const get=()=>env.functionalDosimetry_('login',{operation:'GET',subjectUid:'one',year:2026});
 env.authorizeFaUser_=()=>({...actor,affiliation:null});
 assert.throws(get,/FK_AUTH_DENIED/);
 env.authorizeFaUser_=()=>actor;
 env.fkIsSharedMailbox_=()=>true;
 assert.throws(get,/FK_AUTH_DENIED/);
 env.fkIsSharedMailbox_=()=>false;
 let calls=0;
 env.authorizeFaUser_=()=>++calls===1?actor:{...actor,affiliation:'substitute'};
 assert.throws(get,/FK_AUTH_DENIED/);
});
test('invalid values, dates, duplicate persons, injected fields and unconfirmed bindings never write',()=>{const{env,commits}=fixture();for(const patch of [{issuedOn:'2026-02-30'},{year:2024},{extra:true},{rows:[{...input.rows[0],values:['-1',...Array(11).fill(null)]}]}])assert.throws(()=>env.functionalDosimetryImport_('login',{...input,...patch}),/FK_DOSIMETRY_INPUT_INVALID/);const p=env.functionalDosimetryImport_('login',input);assert.throws(()=>env.functionalDosimetryImport_('login',{...input,operation:'IMPORT',rows:[{...p.rows[0],uid:'two'}]}),/FK_DOSIMETRY_BINDING_REQUIRED/);assert.equal(commits.length,0);});
test('administrator revocation before commit prevents the whole batch',()=>{const{env,commits}=fixture();const p=env.functionalDosimetryImport_('login',input);let count=0;env.authorizeFaUser_=()=>({uid:'admin',administrator:++count===1,group:'ADMINISTRADOR'});assert.throws(()=>env.functionalDosimetryImport_('login',{...input,operation:'IMPORT',rows:p.rows}),/FK_AUTH_DENIED/);assert.equal(commits.length,0);});
test('FK worker signs the batch request and preserves stale-version errors',async()=>{let calls=0;const origin='https://anestesiahmtforms.github.io';const worker=createFunctionalAuthWorker({fetchImpl:async(_u,o)=>{calls++;const p=JSON.parse(JSON.parse(o.body).payload);assert.equal(p.action,'FUNCTIONAL_DOSIMETRY_IMPORT');return Response.json({code:'FK_DOSIMETRY_CONFLICT'});}});const env={FK_AUTH_ORIGIN:origin,APPS_SCRIPT_URL:'https://fixture.test/script',FK_HMAC_SECRET:'s'.repeat(32)};const call=body=>worker.fetch(new Request('https://fixture.test/v1/functional/dosimetry',{method:'POST',headers:{Origin:origin},body:JSON.stringify(body)}),env);assert.equal((await call({faIdToken:'x'.repeat(120),input})).status,409);assert.equal(calls,1);assert.equal((await call({faIdToken:'x'.repeat(120),input,admin:true})).status,400);});

test('a missing value inside the reported months stays missing instead of preserving an obsolete value',()=>{const{env,data,base}=fixture();const report={...input,rows:[input.rows[0],{...input.rows[1],values:['ANR',...Array(11).fill(null)]}]};const p=env.functionalDosimetryImport_('login',report);env.functionalDosimetryImport_('login',{...report,operation:'IMPORT',rows:p.rows});assert.equal(data.get(base+'occupationalDosimetry/one_2026').values[0],null);});
