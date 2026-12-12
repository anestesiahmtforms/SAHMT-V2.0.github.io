import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFirestoreStore,decodeFields} from '../worker-indicators/store.js';
import {createIndicatorWorker} from '../worker-indicators/worker.js';
import {operationalFolders,operationalRouteFolder} from '../src/operational-folders.js';
const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');

test('a entrada da FA, a Governança e o cache não solicitam o antigo saldo FD',()=>{
 for(const path of ['src/main.js','src/management-hub.js','public/service-worker.js','scripts/build-independent-apps.mjs','.github/workflows/pages.yml']){
  const code=source(path);
  assert.equal(/sahmt-performance-(?:api|client|actions|ui)|performIndicators|VITE_FD_PERFORMANCE_ENABLED|GET_SAHMT_PERFORMANCE/.test(code),false,path);
 }
 assert.equal(operationalRouteFolder('fd-performance'),null);
 assert.equal(Object.hasOwn(operationalFolders,'desempenho/fd'),false);
 assert.ok(operationalFolders['registros/qmentum']);
});

test('configuração da FD não instala nova execução periódica ou serviço de pontuação',()=>{
 for(const path of ['worker-indicators/wrangler.fd.jsonc','worker-fd-scheduler/wrangler.jsonc']){
  const config=JSON.parse(source(path));
  assert.deepEqual(config.triggers.crons,[]);
  assert.equal(config.vars?.FD_FIXED_REFRESH_ENABLED,undefined);
  assert.equal(config.vars?.INDICATORS_ENABLED,undefined);
  assert.equal(config.services?.length||0,0);
 }
});

test('o Worker local dispensa as ações antigas, inclusive lançamento e correção, sem tocar nas credenciais',async()=>{
 const worker=createIndicatorWorker(),env=new Proxy({},{get(){assert.fail('acesso à integração antiga')}});
 for(const action of ['BOOTSTRAP','REFRESH','SAVE_REVIEW','SAVE_ACTION','GET_PERFORMANCE','GET_SAHMT_PERFORMANCE','LIST_SAHMT_HISTORY','LIST_SAHMT_PEOPLE','ADD_SAHMT_MANUAL','CORRECT_SAHMT_MANUAL','LIST_SAHMT_MANUAL']){
  const response=await worker.fetch(new Request('https://fd.invalid/v1/indicators',{method:'POST',body:JSON.stringify({action,input:{}})}),env);
  assert.equal(response.status,410,action);
  assert.equal((await response.json()).code,'SAHMT_PERFORMANCE_MOVED_TO_FK');
 }
 const response=await worker.fetch(new Request('https://fd.invalid/v1/fd-scheduled-refresh',{method:'POST'}),env);
 assert.equal(response.status,410);
});

test('a leitura de metadados FD não oferece transações, gravações ou consultas a outros projetos',async()=>{
 const calls=[],getAccessToken=async()=>'synthetic';
 const store=createFirestoreStore({getAccessToken,fetchImpl:async(url,options)=>{
  calls.push([url,options.method]);assert.equal(options.body,undefined);
  return calls.length===1?Response.json({fields:{enabled:{booleanValue:true}}}):new Response(null,{status:404});
 }});
 assert.deepEqual(Object.keys(store),['get']);
 assert.throws(()=>createFirestoreStore({projectId:'other',getAccessToken}));
 assert.deepEqual(await store.get('sahmtPerformanceRuntime','current'),{enabled:true});
 assert.equal(await store.get('sahmtPerformanceReference','current'),null);
 await assert.rejects(store.get('users','current'));
 await assert.rejects(store.get('sahmtPerformanceRuntime','../other'));
 assert.equal(calls.length,2);
 for(const [url,method] of calls){assert.equal(method,'GET');assert.ok(url.startsWith('https://firestore.googleapis.com/v1/projects/rotinas-8a617/databases/(default)/documents/'));}
 assert.deepEqual(decodeFields({a:{mapValue:{fields:{x:{integerValue:'2'}}}}}),{a:{x:2}});
});

test('os publicadores antigos de pesquisa não habilitam a FD nem reconstituem o cálculo retirado',()=>{
 for(const task of ['prepare-fd-fe-executors','deploy-fd-fe-services','activate-fd-fe-performance']){
  const code=source('scripts/'+task+'.mjs');
  assert.match(code,/demand\(station==='FE'&&target,'RELEASE_STATION_INVALID'\)/);
  assert.doesNotMatch(code,/sahmtIndicatorCompiler|sahmtIndicatorSourceReader/);
 }
 for(const task of ['deploy-sahmt-performance-cleanup','verify-fd-fe-live']){
  const code=source('scripts/'+task+'.mjs');
  assert.match(code,/410/);assert.match(code,/SAHMT_PERFORMANCE_MOVED_TO_FK/);
 }
});
