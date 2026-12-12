import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../worker-indicators/worker.js';
import {retireFd as run} from '../scripts/deploy-sahmt-performance-cleanup.mjs';

function environment() {
  const secret = {type:'secret_text', name:'FD_SCHEDULE_HMAC_SECRET'};
  const processor = {code:'"/v1/indicators";"/v1/fd-scheduled-refresh";"SAHMT_PERFORMANCE_UNSUPPORTED_ACTION"',
    bindings:[secret,{type:'plain_text',name:'INDICATORS_ENABLED',text:'true'},{type:'plain_text',name:'KEEP',text:'private-fixture'}], crons:[]};
  const scheduler = {code:'FD_INDICATOR_EXECUTOR.fetch("https://fd.internal/v1/fd-scheduled-refresh");"SAHMT_PERFORMANCE_ENABLED"',
    bindings:[secret,{type:'service',name:'FD_INDICATOR_EXECUTOR',service:'sahmt-indicators'},
      {type:'plain_text',name:'FD_FIXED_REFRESH_ENABLED',text:'true'}], crons:[{cron:'0 5 * * *'}]};
  const writes = [], snapshots = [];
  function api(state, key) {
    return async (path, options={})=>{
      if(options.method==='PUT'){
        writes.push(key+path);
        if(path==='/schedules') state.crons=options.body;
        else {
          const metadata=JSON.parse(await options.body.get('metadata').text());
          if(state.module)state.module=metadata.main_module;
          if(state.annotations)state.annotations['workers/triggered_by']='upload';
          state.code=await options.body.get(metadata.main_module).text();
          state.bindings=[...state.bindings.filter(b=>metadata.keep_bindings.includes(b.type)), ...metadata.bindings];
          state.version=(state.version||1)+1;
        }
        return {};
      }
      if(path==='/settings')return structuredClone({bindings:state.bindings,...(state.annotations?{annotations:state.annotations}:{}),compatibility_date:'2026-11-02',compatibility_flags:['nodejs_compat']});
      if(path==='/deployments')return {deployments:[{versions:[{version_id:key+(state.version||1),percentage:state.traffic??100}]}]};
      if(path==='/schedules')return {schedules:structuredClone(state.crons)};
      assert.equal(path,'');
      const form=new FormData();
      if(state.module){
        // Preserve LF exactly as returned by the Cloudflare multipart endpoint.
        return {contentType:'multipart/form-data; boundary=fdexample',
          content:'--fdexample\r\nContent-Disposition: form-data; name="'+state.module+'"\r\n\r\n'+state.code+'\r\n--fdexample--\r\n'};
      }
      form.set('index.js',new Blob([state.code],{type:'application/javascript+module'}),'index.js');
      if(state.extra)form.set('other.js','unexpected');
      const raw=new Response(form);
      return {contentType:raw.headers.get('content-type'),content:await raw.text()};
    };
  }
  const digest=code=>createHash('sha256').update(code).digest('hex');
  const io={legacy:{processor:digest(processor.code),scheduler:digest(scheduler.code)},cf:{request:api(processor,'processor'),schedulerRequest:api(scheduler,'scheduler')},
    save:async state=>{assert.equal(writes.length,0);snapshots.push(structuredClone(state));},
    checkFlags:async()=>[false,false], fetchImpl:(url,options)=>worker.fetch(new Request(url,options))};
  return {io,processor,scheduler,writes,snapshots};
}

test('FD preflight identifies the legacy schedule without writing or printing values',async()=>{
  const {io,writes,snapshots}=environment();
  const result=await run(io);
  assert.match(result.plan,/^[a-f0-9]{64}$/);
  assert.deepEqual(result.crons,['0 5 * * *']);
  assert.doesNotMatch(JSON.stringify(result),/private-fixture/);
  assert.deepEqual([writes,snapshots],[[],[]]);
});

for(const [name,change] of [
  ['other cron',e=>e.scheduler.crons.push({cron:'0 3,15 * * *'})],
  ['processor schedule',e=>e.processor.crons.push({cron:'0 5 * * *'})],
  ['other executor',e=>e.scheduler.bindings[1].service='other'],
  ['extra module',e=>e.processor.extra=true],
  ['additional handler with the same routes',e=>e.processor.code+=';newIntegration()'],
  ['altered scheduler',e=>e.scheduler.code+=';sendReminder()'],
  ['extra route',e=>e.processor.code+=';"/v1/other"'],
  ['split deployment',e=>e.scheduler.traffic=75],
  ['runtime enabled',e=>e.io.checkFlags=async()=>[false,true]],
  ['secret instead of flag',e=>e.processor.bindings[1].type='secret_text']
]) test('FD stops before mutation on '+name,async()=>{
  const e=environment();
  change(e);
  await assert.rejects(run(e.io),/FD_/);
  assert.deepEqual(e.writes,[]);
});

test('FD removes only obsolete bindings, checks both routes and does nothing on replay',async()=>{
  const {io,writes,snapshots,processor,scheduler}=environment();
  const {plan}=await run(io);
  const result=await run(io,plan);
  assert.equal(snapshots.length,1);
  assert.deepEqual(snapshots[0].scheduler.crons,['0 5 * * *']);
  assert.deepEqual(scheduler.crons,[]);
  assert.deepEqual(scheduler.bindings.map(b=>b.name),['FD_SCHEDULE_HMAC_SECRET']);
  assert.deepEqual(processor.bindings.map(b=>b.name),['FD_SCHEDULE_HMAC_SECRET','KEEP']);
  assert.equal(processor.bindings[1].text,'private-fixture');
  assert.deepEqual(result.guards.map(g=>g.status),[410,410]);
  assert.equal(writes.length,3);
  assert.equal((await run(io,plan)).code,'FD_ALREADY_RETIRED');
  assert.equal(writes.length,3);
});

test('FD rejects a stale preflight and a change during backup',async()=>{
  const {io,writes,processor}=environment();
  const {plan}=await run(io);
  processor.version=2;
  await assert.rejects(run(io,plan),/FD_PLAN/);
  const newer=await run(io);
  io.save=async()=>{processor.version=3;};
  await assert.rejects(run(io,newer.plan),/FD_DRIFT/);
  assert.deepEqual(writes,[]);
});

test('FD restores both scripts and the cron after a failed public check',async()=>{
  const {io,processor,scheduler}=environment();
  const before=structuredClone([processor,scheduler]);
  io.fetchImpl=async()=>Response.json({code:'unauthorized'},{status:401});
  await assert.rejects(run(io,(await run(io)).plan),/FD_GUARD.*RESTORED/);
  for(const [i,item] of [processor,scheduler].entries()){
    const {version,...state}=item;
    const byName=({bindings,...other})=>({...other,bindings:bindings.toSorted((a,b)=>a.name.localeCompare(b.name))});
    assert.deepEqual(byName(state),byName(before[i]));
  }
});

test('FD never overwrites a concurrent release on rollback',async()=>{
  const {io,processor,scheduler}=environment();
  io.fetchImpl=async()=>{processor.code='new release';return new Response(null,{status:503});};
  await assert.rejects(run(io,(await run(io)).plan),/REVIEW/);
  assert.equal(processor.code,'new release');
  assert.deepEqual(scheduler.crons,[]);
});

test('FD restores the agenda on a rejected scheduler update',async()=>{
  const {io,scheduler,writes}=environment();
  const send=io.cf.schedulerRequest;
  io.cf.schedulerRequest=async(path,opts)=>{
    if(!path&&opts?.method==='PUT')throw Error('write refused');
    return send(path,opts);
  };
  await assert.rejects(run(io,(await run(io)).plan),/RESTORED/);
  assert.deepEqual(writes,['scheduler/schedules','scheduler/schedules']);
  assert.deepEqual(scheduler.crons,[{cron:'0 5 * * *'}]);
});

test('FD backup failure causes no writes',async()=>{
  const {io,writes}=environment();
  io.save=async()=>{throw Error('backup failed');};
  await assert.rejects(run(io,(await run(io)).plan),/backup failed/);
  assert.deepEqual(writes,[]);
});

test('FD cannot detach a second service or accept a newly enabled runtime',async()=>{
  const {io,scheduler,writes}=environment();
  scheduler.bindings.push({name:'IN_USE',type:'service',service:'other'});
  await assert.rejects(run(io),/FD_BINDING/);
  scheduler.bindings.pop();
  const {plan}=await run(io);
  let enabled=false;
  io.checkFlags=async()=>[enabled,false];
  io.save=async()=>{enabled=true;};
  await assert.rejects(run(io,plan),/FD_RUNTIME_ENABLED/);
  assert.deepEqual(writes,[]);
});

test('FD refuses unrelated sources in the production allowlist',async()=>{
  const {io,writes}=environment();
  delete io.legacy;
  await assert.rejects(run(io),/FD_UNKNOWN_WORKER/);
  assert.deepEqual(writes,[]);
});
test('FD handles Cloudflare text modules and keeps their names through deployment and restoration',async()=>{
  for(const fail of [false,true]){
    const {io,processor,scheduler}=environment();
    processor.module='worker.js';
    scheduler.module='index.js';
    processor.annotations={'workers/triggered_by':'version_upload'};
    processor.bindings.push({name:'FD_WEB_API_KEY',type:'plain_text',text:'old'},
      {name:'FE_PERFORMANCE_READ_URL',type:'plain_text',text:'old'});
    const {plan}=await run(io);
    if(fail){
      io.fetchImpl=async()=>new Response(null,{status:503});
      await assert.rejects(run(io,plan),/GUARD_RESTORED/);
    }else{
      assert.equal((await run(io,plan)).code,'FD_RETIREMENT_DEPLOYED');
    }
    assert.equal(processor.module,'worker.js');
    assert.equal(scheduler.module,'index.js');
    assert.equal(processor.bindings.some(b=>b.name==='FE_PERFORMANCE_READ_URL'),fail);
    assert.equal(processor.bindings.some(b=>b.name==='FD_WEB_API_KEY'),fail);
  }
});

test('FD rejects an unexpected module name even with recognized contents',async()=>{
  const {io,processor,writes}=environment();
  processor.module='other.js';
  await assert.rejects(run(io),/FD_MODULE/);
  assert.deepEqual(writes,[]);
});
