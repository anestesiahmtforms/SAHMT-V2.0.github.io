import {timingSafeEqual} from 'node:crypto';
import {boundedJson,serviceIdentity} from '../worker-operational-domain/identity.js';
import {decodeFields} from '../worker-training/firestore.js';
import {localDateKey} from '../src/schedule-date.js';
import {resolveChecklistRotationCore} from '../src/checklist-rotation-core.js';

export async function responsibleToday(request,env,{createService=serviceIdentity,fetchImpl=fetch,now=()=>new Date()}={}){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const key=env.FG_ROTATION_KEY,auth=request.headers.get('Authorization')||'';
 if(request.method!=='GET'||!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)||!/^[-A-Za-z0-9_]{43}$/.test(key||'')||
    !timingSafeEqual(Buffer.from(auth.slice(7)),Buffer.from(key)))return reply({code:'DENIED'},403);
 let stage="CONFIG",day;
 try{
  if(env.MODULE_STATION!=='FJ'||env.MODULE_CUTOVER_ACTIVE!=='true'||env.MODULE_PROJECT_ID!=='sahmt-escala-fj')throw Error();
  day=localDateKey(now());
  stage='TOKEN';
  const token=await createService(JSON.parse(env.MODULE_SERVICE_ACCOUNT_JSON),'FJ',{fetchImpl}).accessToken();
  async function read(path,query){
   stage=query?'VACATIONS':'SCHEDULE';
   const r=await fetchImpl('https://firestore.googleapis.com/v1/projects/sahmt-escala-fj/databases/(default)/documents'+path,{
    method:query?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(query?{body:JSON.stringify({structuredQuery:query})}:{})});
   if(!r.ok){stage+='_'+r.status;throw Error();}
   stage+='_BODY';
   return await boundedJson(r,524288);
  }
  const mask=['date','positions','vacationLabel','highlights'].map(k=>'mask.fieldPaths='+k).join('&');
  const doc=await read('/scheduleDays/'+day+'?'+mask);
  stage='SCHEDULE_DOCUMENT';
  if(!doc.fields||!doc.name.endsWith('/scheduleDays/'+day))throw Error();
  const rows=await read(':runQuery',{
   from:[{collectionId:'vacations'}],limit:101,orderBy:[{field:{fieldPath:'start'},direction:'ASCENDING'}],
   select:{fields:['active','start','end','siglas','label'].map(fieldPath=>({fieldPath}))},
   where:{compositeFilter:{op:'AND',filters:[
    ['active','EQUAL',{booleanValue:true}],['start','LESS_THAN_OR_EQUAL',{stringValue:day}],['end','GREATER_THAN_OR_EQUAL',{stringValue:day}]
   ].map(([fieldPath,op,value])=>({fieldFilter:{field:{fieldPath},op,value}}))}}
  });
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>r.error||(!r.document&&!r.readTime)))throw Error();
  const vacations=rows.filter(r=>r.document).map(r=>decodeFields(r.document.fields));
  stage='SELECTION';
  const result=resolveChecklistRotationCore({day,schedule:decodeFields(doc.fields),vacations,truncated:vacations.length>100});
  if(!result.complete||!result.sigla)throw Error();
  return reply({day,sigla:result.sigla});
 }catch(e){return reply({code:'FJ_ROTATION_'+stage,reason:['DOMAIN_BODY_LIMIT','DOMAIN_RESPONSE_INVALID'].includes(e.code)?e.code:e instanceof TypeError?'TYPE':'UNAVAILABLE',day},503);}
}
