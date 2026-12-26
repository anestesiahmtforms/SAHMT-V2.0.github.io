import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createCommunicationWorker} from '../worker-communication/worker.js';
import {encodeFields,decodeFields} from '../worker-communication/store.js';
import {localDateKey} from '../src/schedule-date.js';

test('fila entrega a todos os aparelhos mantendo cada execução dentro do orçamento gratuito',async()=>{
 const configuration=JSON.parse(readFileSync(new URL('../worker-communication/wrangler.jsonc',import.meta.url),'utf8'));
 const batchSize=configuration.queues.consumers[0].max_batch_size;
 const now=Date.now(),documents=new Map(),accepted=[];
 const root='projects/sahmt-comunicacao-ff/databases/comunicacao/documents/';
 const put=(key,value)=>documents.set(root+key,structuredClone(value));
 const notice={id:'release-test',status:'published',title:'LIBERAÇÃO',message:'Você está Liberado!',category:'INFORMAÇÃO INSTITUCIONAL',audienceType:'USER',audienceValue:'fa-rl',publishAt:now-1000,expiresAt:now+86400000,version:1};
 put('communicationMessages/release-test',notice);
 put('communicationSettings/main',{pushEnabled:true});
 put('communicationDispatches/release-test',{id:'release-test',automatic:true,createdAt:now,status:'processing',version:1,pendingCount:3,processed:0,accepted:0,failed:0,skipped:0,unknown:0});
 documents.set(root+'users/fa-rl',{uid:'fa-rl',email:'rl@example.test',active:true,access:true});
 const messages=[];
 for(let i=0;i<3;i++){put('communicationDevices/device-'+i,{uid:'ff-rl',sourceUid:'fa-rl',email:'rl@example.test',googleUid:'google-rl',active:true,updatedAt:now,token:'test-token-'+i});messages.push({body:{kind:'device',dispatchId:'release-test',deviceId:'device-'+i}});}
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 const env={COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true',FF_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'sahmt-comunicacao-ff',client_email:'communication-worker@sahmt-comunicacao-ff.iam.gserviceaccount.com',private_key:privateKey}),COMMUNICATION_PUSH_QUEUE:{send:async()=>{},sendBatch:async()=>{}}};
 const previousFetch=globalThis.fetch;let calls=0,temporaryFailure=false;
 globalThis.fetch=async(input,options={})=>{
  calls++;const url=new URL(input),body=options.body&&typeof options.body==='string'?JSON.parse(options.body):null;
  if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'synthetic-service-token'});
  if(url.hostname==='cloudbilling.googleapis.com')return Response.json({billingEnabled:false});
  if(url.hostname==='identitytoolkit.googleapis.com')return Response.json({users:[{localId:body.localId[0],email:'rl@example.test',emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:'google-rl'}]}]});
  if(url.hostname==='fcm.googleapis.com'){
   if(temporaryFailure){temporaryFailure=false;return Response.json({error:{}},{status:503,headers:{'Retry-After':'45'}});}
   accepted.push(body.message.token);return Response.json({name:'synthetic-fcm-result'});
  }
  assert.equal(url.hostname,'firestore.googleapis.com');
  const path=decodeURIComponent(url.pathname).slice('/v1/'.length);
  if(!path.includes('/documents'))return Response.json({name:'projects/sahmt-comunicacao-ff/databases/comunicacao',freeTier:true});
  if(path.endsWith(':beginTransaction'))return Response.json({transaction:'synthetic-transaction'});
  if(path.endsWith(':rollback'))return Response.json({});
  if(path.endsWith(':runAggregationQuery'))return Response.json([{result:{aggregateFields:{published:{integerValue:'0'}}}}]);
  if(path.endsWith(':commit')){for(const write of body.writes||[])documents.set(write.update.name,decodeFields(write.update.fields));return Response.json({writeResults:[]});}
  if(path.endsWith(':runQuery')){
   const q=body.structuredQuery,clauses=q.where?.compositeFilter?.filters||(q.where?[q.where]:[]),cursor=q.startAt?.values?.[0]?.referenceValue||'',collection=root+q.from[0].collectionId+'/';
   return Response.json([...documents].filter(([key,value])=>key.startsWith(collection)&&key>cursor&&clauses.every(({fieldFilter:f})=>value[f.field.fieldPath]===decodeFields({v:f.value}).v)).sort(([a],[b])=>a.localeCompare(b)).slice(0,q.limit).map(([name,value])=>({document:{name,fields:encodeFields(value)}})));
  }
  const value=documents.get(path);return value?Response.json({name:path,fields:encodeFields(value)}):Response.json({error:{status:'NOT_FOUND'}},{status:404});
 };
 try{
  const worker=createCommunicationWorker();
  await worker.queue({messages:[{body:{kind:'fanout',dispatchId:'central-notice'},ack:()=>{},retry:()=>assert.fail('aviso da Central deve sair da fila sem envio')}]},env);
  assert.deepEqual(accepted,[]);
  for(let offset=0;offset<messages.length;offset+=batchSize){
   calls=0;const acked=[],retried=[];
   const batch=messages.slice(offset,offset+batchSize).map((message,index)=>({...message,ack:()=>acked.push(index),retry:()=>retried.push(index)}));
   await worker.queue({messages:batch},env);
   assert.deepEqual(retried,[],'cada aparelho deve concluir sem retry por estouro do orçamento');assert.equal(acked.length,batch.length);assert.ok(calls<=44);
  }
  assert.deepEqual(accepted,['test-token-0','test-token-1','test-token-2']);
  const dispatch=documents.get(root+'communicationDispatches/release-test');assert.equal(dispatch.status,'completed');assert.equal(dispatch.accepted,3);assert.equal(dispatch.pendingCount,0);
  // Exercise the complete producer/consumer pipeline across multiple pages, not only prequeued devices.
  for(let i=3;i<7;i++)put('communicationDevices/device-'+i,{uid:'ff-rl',sourceUid:'fa-rl',email:'rl@example.test',googleUid:'google-rl',active:true,updatedAt:now,token:'test-token-'+i});
  put('communicationMessages/release-fanout',{...notice,id:'release-fanout'});
  put('communicationDispatches/release-fanout',{id:'release-fanout',automatic:true,createdAt:now,status:'queueing',version:1,pendingCount:1,processed:0,accepted:0,failed:0,skipped:0,unknown:0});
  const waiting=[{kind:'fanout',dispatchId:'release-fanout',cursor:''}],retryDelays=[];
  env.COMMUNICATION_PUSH_QUEUE.sendBatch=async batch=>waiting.push(...batch.map(item=>item.body));
  while(waiting.length){
   calls=0;let acked=false;
   await worker.queue({messages:[{body:waiting.shift(),ack:()=>acked=true,retry:options=>retryDelays.push(options)}]},env);
   assert.equal(acked,true,'o envio não deve aguardar o término de todas as páginas');assert.ok(calls<=44,'cada produtor e consumidor respeita o orçamento externo');
  }
  assert.deepEqual(retryDelays,[]);
  const complete=documents.get(root+'communicationDispatches/release-fanout');assert.equal(complete.status,'completed');assert.equal(complete.accepted,7);assert.equal(complete.processed,7);assert.equal(complete.pendingCount,0);
  assert.deepEqual(accepted.slice(3),Array.from({length:7},(_,i)=>'test-token-'+i));

  const day=localDateKey(),operator='marcio.henrique82@gmail.com';
  put('users/fa-operator',{uid:'fa-operator',ffUid:'ff-operator',email:operator,active:true,access:true});
  documents.set('projects/sahmt-17a16/databases/(default)/documents/users/fa-operator',{uid:'fa-operator',email:operator,active:true,access:true});
  documents.set('projects/sahmt-escala-fj/databases/(default)/documents/scheduleDays/'+day,{highlights:{siglas:['RL'],releaseTimes:{RL:now-1000}}});
  Object.assign(documents.get(root+'users/fa-rl'),{sigla:'RL'});
  for(let i=1;i<7;i++)documents.get(root+'communicationDevices/device-'+i).active=false;
  env.FF_HISTORY_SPREADSHEET_ID='synthetic-history';
  env.COMMUNICATION_PUSH_QUEUE.send=async message=>waiting.push(message);
  const releaseWorker=createCommunicationWorker({verify:async()=>({uid:'ff-operator',faUid:'fa-operator',email:operator,emailVerified:true})});
  calls=0;
  const response=await releaseWorker.fetch(new Request('https://unit.invalid/v1/communication',{
   method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
   body:JSON.stringify({action:'SCHEDULE_RELEASE_NOTICE',input:{day,sigla:'RL'}})
  }),env);
  const result=await response.json();
  assert.equal(response.status,200,JSON.stringify(result));
  assert.ok(calls<=44,'o gestor operacional publica dentro do orçamento com histórico ativo');
  assert.equal(result.pushQueued,true);
  assert.deepEqual(waiting.map(job=>job.kind),['device','history']);
  const deviceJob=waiting.shift(),retry=[];
  temporaryFailure=true;
  await releaseWorker.queue({messages:[{body:deviceJob,attempts:1,ack:()=>assert.fail('FCM não aceitou'),retry:options=>retry.push(options)}]},env);
  assert.deepEqual(retry,[{delaySeconds:45}]);
  assert.equal(documents.get(root+'communicationDispatches/'+result.message.id).processed,0);
  let delivered=false;
  await releaseWorker.queue({messages:[{body:deviceJob,attempts:2,ack:()=>delivered=true,retry:()=>assert.fail('FCM aceitou')} ]},env);
  assert.equal(delivered,true);
  assert.equal(documents.get(root+'communicationDispatches/'+result.message.id).accepted,1);
 }finally{globalThis.fetch=previousFetch;}
});

test('repetição da fila aguarda 30 segundos sem consumir todas as tentativas imediatamente',async()=>{
 const attempts=[],worker=createCommunicationWorker({buildService:()=>({consumePush:async()=>{throw Object.assign(Error('synthetic contention'),{code:'COMM_QUEUE_RETRY'});}})});
 await worker.queue({messages:[{body:{},ack:()=>assert.fail('não deve confirmar falha'),retry:options=>attempts.push(options)}]},{COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true'});
 assert.deepEqual(attempts,[{delaySeconds:30}]);
});

test('FF keeps the timed obligations but does not poll history between requests',async()=>{
 const env={COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true',FF_HISTORY_SPREADSHEET_ID:'stub'};
 const config=JSON.parse(readFileSync(new URL('../worker-communication/wrangler.jsonc',import.meta.url),'utf8'));
 assert.deepEqual(config.triggers.crons,['*/15 11 * * *','*/15 3 1 * *']);
 const calls=[];let builds=0;
 const worker=createCommunicationWorker({notifyChecklist:async day=>day<'2026-12-24'||day>'2027-01-03',buildService:()=>{builds++;return {
  sendChecklistConference:async day=>calls.push(day),
  captureMonthlyPendingPenalties:async w=>calls.push(w),
  recoverHistory:async()=>assert.fail('idle history')
 };}});
 const run=iso=>worker.scheduled({scheduledTime:Date.parse(iso)},env);
 for(const iso of ['2026-12-14T15:00Z','2026-12-12T11:00Z','2026-12-25T11:00Z','2026-12-01T03:00Z','2027-01-01T04:00Z'])await run(iso);
 for(let i=0;i<11;i++)await run(new Date(Date.UTC(2026,11,24+i,11,15)).toISOString());
 assert.equal(builds,0);
 await run('2026-12-14T11:15Z');await run('2026-12-23T11:00Z');await run('2027-01-01T03:45Z');await run('2027-01-04T11:45Z');
 assert.deepEqual(calls,['2026-12-14','2026-12-23',{month:'2027-01',cutoff:Date.parse('2027-01-01T03:00Z')},'2027-01-04']);
});

test('FF queues history maintenance only after an authorized first page and never sends a notification for it',async()=>{
 const jobs=[],work=[];let recovered=0,ack=0;
 const env={COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true',FF_HISTORY_SPREADSHEET_ID:'stub',COMMUNICATION_PUSH_QUEUE:{send:async j=>jobs.push(j)}};
 const worker=createCommunicationWorker({verify:async()=>({}),buildService:()=>({
  execute:async (action,input)=>{if(input.deny)throw Object.assign(Error(),{status:403,code:'COMM_FORBIDDEN'});return {items:[]};},
  recoverHistory:async()=>{recovered++;},consumePush:()=>assert.fail('push')
 })});
 const visit=(action,input)=>worker.fetch(new Request('https://worker.test/v1/communication',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action,input})}),env,{waitUntil:p=>work.push(p)});
 assert.equal((await visit('SENT_MESSAGES',{deny:true})).status,403);
 await visit('INBOX',{});await visit('SENT_MESSAGES',{cursor:'later'});assert.equal(jobs.length,0);
 assert.equal((await visit('SENT_MESSAGES',{cursor:''})).status,200);await Promise.all(work);
 assert.deepEqual(jobs,[{kind:'history-recovery'}]);
 await worker.queue({messages:[{body:jobs[0],ack:()=>ack++,retry:()=>assert.fail('unexpected retry')}]},env);
 assert.equal(recovered,1);assert.equal(ack,1);
});

test('consulta da participação em Comunicação e Treinamento não segue redirecionamentos no Workers',()=>{
 for(const file of ['worker-communication/worker.js','worker-training/training-http.js']){
  const code=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const request=code.split('/internal/obligation-policy')[1].split('const {members}')[0];
  assert.match(request,/redirect:'manual'/);
  assert.match(request,/if\(!response\.ok\)throw/);
 }
});
