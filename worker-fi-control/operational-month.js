import {previousMonth,daysInMonth,monthSummary} from '../src/operational-month.js';
import {decodeFields,encodeFields} from '../worker-training/firestore.js';
import {FI_PROJECTS} from './store.js';
import {createFiServiceToken} from './identity.js';
const database=a=>'https://firestore.googleapis.com/v1/projects/'+FI_PROJECTS[a]+'/databases/(default)/documents';
const report=month=>database('FI')+'/operationalMonths/'+month;
const validMonth=m=>/^20\d\d-(0[1-9]|1[012])$/.test(m)&&m>='2026-12';
const options=token=>({headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
const credential=(env,fetchImpl)=>createFiServiceToken({credentials:JSON.parse(env.FI_SERVICE_ACCOUNT_JSON),control:true,fetchImpl})();
export async function collectMonth(month,access,fetchImpl=fetch){
 const from=month+'-01',to=month+'-'+daysInMonth(month);
 const range=[['date','GREATER_THAN_OR_EQUAL',from],['date','LESS_THAN_OR_EQUAL',to]];
 async function read(alias,collectionId,fields,filters=[],limit=200){
  const query={from:[{collectionId}],select:{fields:fields.split(' ').map(fieldPath=>({fieldPath}))},limit:limit+1};
  if(filters.length)query.where={compositeFilter:{op:'AND',filters:filters.map(([fieldPath,op,stringValue])=>({fieldFilter:{field:{fieldPath},op,value:{stringValue}}}))}};
  const res=await fetchImpl(database(alias)+':runQuery',{...options(await access(alias)),method:'POST',body:JSON.stringify({structuredQuery:query})});
  if(!res.ok)throw Error('SOURCE_'+collectionId+'_'+res.status);
  const data=await res.json();
  if(!Array.isArray(data)||!data.length||data.some(r=>r.error||!r.document&&!r.readTime))throw Error('SOURCE_INVALID');
  const rows=data.filter(r=>r.document).map(r=>decodeFields(r.document.fields));
  if(rows.length>limit)throw Error('SOURCE_LIMIT');
  return rows;
 }
 const [categories,contacts,schedules,events,vacations]=await Promise.all([
  read('FA','userCategories','uid schemaVersion memberCategories identityStatus email',[['memberCategories','ARRAY_CONTAINS','EFETIVO']]),
  read('FJ','contacts','sigla email active entryDate'),
  read('FJ','scheduleDays','date positions',range,31),
  read('FJ','events','date memberSigla eventType substitute status active',range,600),
  read('FJ','vacations','start end siglas active',[['end','GREATER_THAN_OR_EQUAL',from]],400)
 ]);
 return monthSummary(month,{categories,contacts,schedules,events,vacations});
}
async function buildMonth(month,token,fetchImpl){
 const result=await collectMonth(month,()=>token,fetchImpl);
 const res=await fetchImpl(report(month)+'?currentDocument.exists=false',{...options(token),method:'PATCH',
  body:JSON.stringify({fields:encodeFields({summary:JSON.stringify(result),generatedAt:Date.now()})})});
 if(!res.ok&&res.status!==409)throw Error('REPORT_WRITE_'+res.status);
 return result;
}
export async function closeOperationalMonth(event,env,fetchImpl=fetch){
 const time=new Date(event.scheduledTime);
 if(time.getUTCDate()!==1||time.getUTCHours()!==3||time.getUTCMinutes()!==17)return;
 const month=previousMonth(time);
 const token=await credential(env,fetchImpl);
 const check=await fetchImpl(report(month)+'?mask.fieldPaths=generatedAt',options(token));
 if(check.ok)return;
 if(check.status!==404)throw Error('REPORT_READ_'+check.status);
 await buildMonth(month,token,fetchImpl);
}
export async function operationalReport(request,env,fetchImpl=fetch){
 const reply=(data,status)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://anestesiahmtforms.github.io'}});
 try{
  const month=new URL(request.url).searchParams.get('month');
  const auth=request.headers.get('Authorization')||'';
  if(env.FI_CONTROL_ENABLED!=='true'||!validMonth(month)||month>previousMonth()||!/^Bearer [^\s]+$/.test(auth))return reply({},403);
  // The caller's FB token must pass Firestore rules even for a missing attachment.
  const name='projects/'+FI_PROJECTS.FB+'/databases/(default)/documents/managementAreas/area-gestao-operacional/operationalMonths/'+month;
  const check=await fetchImpl(database('FB')+':batchGet',{...options(auth.slice(7)),method:'POST',
   body:JSON.stringify({documents:[name],mask:{fieldPaths:['version']}})});
  if(!check.ok)return reply({},403);
  const rows=await check.json();
  if(rows.length!==1||rows[0].error||(rows[0].found?.name||rows[0].missing)!==name)return reply({},403);
  const token=await credential(env,fetchImpl);
  const res=await fetchImpl(report(month),options(token));
  if(res.status===404)return reply({pending:true},200);
  if(!res.ok)throw Error();
  const record=decodeFields((await res.json()).fields);
  return reply(JSON.parse(record.summary),200);
 }catch{return reply({},503);}
}
