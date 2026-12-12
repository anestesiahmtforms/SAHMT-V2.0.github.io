import {build} from 'esbuild';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {fdManualCloudflare} from './lib/fd-manual-cloudflare.js';
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {openPrivateJson,sealPrivateJson} from './lib/windows-protected-json.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
const requireState=(ok,reason)=>{if(!ok)throw Error('FD_'+reason);};
const legacyCron='0 5 * * *';
const executor='FD_INDICATOR_EXECUTOR';
const retiredVars=new Set(['FD_FIXED_REFRESH_ENABLED','SAHMT_PERFORMANCE_ENABLED','INDICATORS_ENABLED',
  'FD_WEB_API_KEY','FE_PERFORMANCE_READ_URL','FA_WEB_API_KEY','OPERATIONAL_EVENTS_SOURCE_PROJECT','FD_STATION_FORWARD_ENABLED']);
const paths=['/v1/indicators','/v1/fd-scheduled-refresh'];
const compile=async entry=>(await build({entryPoints:[entry],bundle:true,format:'esm',platform:'node',
  target:'es2022',external:['node:*'],write:false})).outputFiles[0].text;

async function inspect(api) {
  const [raw,settings,schedule,deployments]=await Promise.all([
    api('',{raw:true}),api('/settings'),api('/schedules'),api('/deployments')]);
  const versions=deployments?.deployments?.[0]?.versions;
  requireState(versions?.length===1&&versions[0].percentage===100&&versions[0].version_id,'TRAFFIC');
  requireState(raw?.content&&Array.isArray(settings?.bindings)&&Array.isArray(schedule?.schedules),'STATE');
  const parts=await new Response(raw.content,{headers:{'Content-Type':raw.contentType}}).formData();
  const names=[...parts.keys()],module=names[0];
  requireState(names.length===1&&['index.js','worker.js'].includes(module),'MODULE');
  const file=parts.get(module);
  requireState(typeof file==='string'||file?.type==='application/javascript+module','MODULE');
  const code=typeof file==='string'?file:await file.text();
  requireState(code&&!code.includes('\uFFFD'),'SOURCE');
  const bindings=settings.bindings.toSorted((a,b)=>a.name.localeCompare(b.name));
  // Cloudflare regenerates the upload method on each deployment.
  if(settings.annotations)delete settings.annotations['workers/triggered_by'];
  return {version:versions[0].version_id,module,code,settings:{...settings,bindings},crons:schedule.schedules.map(s=>s.cron)};
}

// Rebuilt from 1fef6db427ba9bbec96412b469fd75f72c4387dd using compile() above.
// Review any different bundle before changing this list. Never trust a digest from the remote alone.
const legacyBundles=Object.freeze({
  // The deployed worker.js used worker-indicators as cwd, keepNames and sourcemap:'linked'.
  processor:['e56531750649187babe1c872e2180d114703933cae183cd1d723478d2e34dd41',
    '68b27b99c2278570437e1194e1de32d7858bef4d985bdc3c6d16f39027148c98'],
  scheduler:'cd877888dcf365fbddde4a401727526e52af36d01f2c4825106a34badbc4aab1'
});

function target(before,code,scheduler,legacy) {
  const {settings,crons}=before;
  requireState(!crons.length||(scheduler&&same(crons,[legacyCron])),'UNEXPECTED_CRON');
  requireState(before.code===code||[legacy].flat().includes(hash(before.code)),'UNKNOWN_WORKER');
  const bindings=settings.bindings.filter(b=>{
    if(b.name===executor){
      requireState(scheduler&&b.type==='service'&&b.service==='sahmt-indicators'&&!b.entrypoint&&
        (!b.environment||b.environment==='production'),'EXECUTOR');
      return false;
    }
    requireState(['plain_text','secret_text','json'].includes(b.type),'BINDING');
    if(!retiredVars.has(b.name))return true;
    requireState(b.type==='plain_text','PROTECTED_BINDING');
    return false;
  });
  return {...before,code,settings:{...settings,bindings},crons:[]};
}

function upload({module,code,settings}) {
  const meta={main_module:module,keep_bindings:['secret_text'],bindings:settings.bindings.filter(b=>b.type!=='secret_text')};
  for(const key of ['compatibility_date','compatibility_flags','usage_model','logpush','placement','tags',
    'tail_consumers','observability','limits'])if(settings[key]!=null)meta[key]=settings[key];
  const body=new FormData();
  body.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  body.set(module,new Blob([code],{type:'application/javascript+module'}),module);
  return body;
}

async function verifyPublic(fetchImpl){
  const guards=[];
  for(const path of paths){
    const r=await fetchImpl('https://sahmt-indicators.anestesiahmtforms4.workers.dev'+path,{
      method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},
      body:JSON.stringify({action:'GET_SAHMT_PERFORMANCE',input:{}}),redirect:'error',signal:AbortSignal.timeout(25000)});
    requireState(r.status===410&&(await r.json()).code==='SAHMT_PERFORMANCE_MOVED_TO_FK','GUARD');
    guards.push({path,status:r.status});
  }
  return guards;
}

async function checkFlags(){
  const token=await firebaseCliAccountToken('anestesiahmtforms4@gmail.com');
  return Promise.all(['fdPerformanceRuntime','sahmtPerformanceRuntime'].map(async collection=>{
    const r=await fetch('https://firestore.googleapis.com/v1/projects/rotinas-8a617/databases/(default)/documents/'+collection+'/current?mask.fieldPaths=enabled',{
      headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
    requireState(r.ok,'FIRESTORE_READ');
    return (await r.json()).fields?.enabled?.booleanValue;
  }));
}

export async function save(state) {
  const dir=join(process.env.LOCALAPPDATA,'SAHMT');
  await mkdir(dir,{recursive:true});
  const file=join(dir,'cleanup-fd-'+Date.now()+'-'+randomUUID()+'.dpapi.json');
  await writeFile(file,JSON.stringify(await sealPrivateJson(state)),{flag:'wx'});
  requireState(same(await openPrivateJson(JSON.parse(await readFile(file,'utf8'))),state),'BACKUP');
  return file;
}

// Bind the mutation to the inspected versions, configuration and local bundles.
// Restore the cron last, only after both previous workers have been verified.
export async function retireFd({cf,checkFlags,save,fetchImpl,legacy=legacyBundles},approvedPlan){
  const api={processor:cf.request,scheduler:cf.schedulerRequest};
  const read=async()=>({processor:await inspect(api.processor),scheduler:await inspect(api.scheduler)});
  const before=await read();
  const goal={processor:target(before.processor,await compile('worker-indicators/worker.js'),false,legacy.processor),
    scheduler:target(before.scheduler,await compile('worker-fd-scheduler/worker.js'),true,legacy.scheduler)};
  const disabled=async()=>requireState(same(await checkFlags(),[false,false]),'RUNTIME_ENABLED');
  await disabled();
  const plan=hash(JSON.stringify({before,goal},(_,v)=>v&&v.constructor===Object?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
  const versions=state=>({processor:state.processor.version,scheduler:state.scheduler.version});
  const report={plan,versions:versions(before),crons:before.scheduler.crons,businessWrites:0};
  if(same(goal,before))return {...report,code:'FD_ALREADY_RETIRED',guards:await verifyPublic(fetchImpl)};
  if(approvedPlan===undefined)return {...report,code:'FD_RETIREMENT_READY'};
  requireState(approvedPlan===plan,'PLAN_CHANGED');
  const backup=await save(before);
  await disabled();
  const current={...before},undo=[];
  const verify=async()=>requireState(same(await read(),current),'DRIFT');
  async function write(key,next,cronOnly){
    await verify();
    const request=api[key];
    await request(cronOnly?'/schedules':'',{method:'PUT',body:cronOnly?next.crons.map(cron=>({cron})):upload(next)});
    const actual=await inspect(request);
    requireState(same(actual,{...next,version:cronOnly?next.version:actual.version}),'READBACK');
    current[key]=actual;
  }
  async function step(key,next,cronOnly=false){
    const prior=current[key];
    if(same(prior,next))return;
    await write(key,next,cronOnly);
    undo.push(()=>write(key,{...prior,version:current[key].version},cronOnly));
  }
  try{
    await step('scheduler',{...before.scheduler,crons:[]},true);
    await step('scheduler',goal.scheduler);
    await step('processor',goal.processor);
    const guards=await verifyPublic(fetchImpl);
    await verify();
    return {...report,code:'FD_RETIREMENT_DEPLOYED',versions:versions(current),crons:[],guards,backup};
  }catch(error){
    const reason=/^FD_[A-Z_0-9]+$/.test(error.message)?error.message:'FD_DEPLOYMENT';
    if(!undo.length&&reason==='FD_DRIFT')throw error;
    try{
      await verify();
      for(const restore of undo.reverse())await restore();
      await verify();
    }catch{throw Error(reason+'_REVIEW_REQUIRED');}
    throw Error(reason+'_RESTORED');
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const args=process.argv.slice(2);
    requireState(!args.length||(args.length===2&&args[0]==='--apply'&&/^[a-f0-9]{64}$/.test(args[1])),'PLAN_REQUIRED');
    const result=await retireFd({cf:await fdManualCloudflare(),save,checkFlags,fetchImpl:fetch},args[1]);
    console.log(JSON.stringify(result));
  }catch(error){
    console.error(/^FD_[A-Z_0-9]+$/.test(error.message)?error.message:'FD_INSPECTION_FAILED');
    process.exitCode=1;
  }
}
