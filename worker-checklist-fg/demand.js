import {timingSafeEqual} from 'node:crypto';
import {serviceIdentity,boundedJson} from '../worker-operational-domain/identity.js';
import {decodeFields} from '../worker-training/firestore.js';
import {localDateKey} from '../src/schedule-date.js';
import {checklistDemandPeriod,validateDemandCalendar} from '../src/checklist-calendar.js';

// Comunicação recebe somente a decisão de hoje. Nenhum acesso ao banco FG é delegado.
export async function demandToday(request,env,{createService=serviceIdentity,fetchImpl=fetch,now=()=>new Date()}={}){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  const key=env.CHECKLIST_NOTICE_KEY,auth=request.headers.get('Authorization')||'';
  if(request.method!=='GET'||!/^Bearer [\w-]{43}$/.test(auth)||!/^[-\w]{43}$/.test(key||'')||
     !timingSafeEqual(Buffer.from(auth.slice(7)),Buffer.from(key)))return reply({code:'DENIED'},403);
  try{
    if(env.MODULE_CUTOVER_ACTIVE!=='true'||env.MODULE_PROJECT_ID!=='sahmt-checklist-fg')throw Error();
    const day=localDateKey(now());
    if(checklistDemandPeriod(day))return reply({day,notify:false});
    const service=createService(JSON.parse(env.MODULE_SERVICE_ACCOUNT_JSON),'FG',{fetchImpl});
    const token=await service.accessToken();
    async function read(path){
      const name='projects/sahmt-checklist-fg/databases/(default)/documents/'+path;
      const res=await fetchImpl('https://firestore.googleapis.com/v1/'+name,{
        headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(7000)
      });
      const value=await boundedJson(res,262144);
      if(res.status===404&&value.error?.status==='NOT_FOUND')return null;
      if(!res.ok||value.name!==name||!value.fields)throw Error();
      return decodeFields(value.fields);
    }
    const policy=await read('runtimePolicy/folders');
    if(policy){
      if(policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||!Array.isArray(policy.disabled))throw Error();
      if(policy.disabled.some(id=>['operacao','operacao/checklist','operacao/checklist/desempenho'].includes(id)))
        return reply({day,notify:false});
    }
    const data=await read('fgScoringPublic/checklist-demand');
    return reply({day,notify:!data||!checklistDemandPeriod(day,validateDemandCalendar(data).periods)});
  }catch{return reply({code:'FG_DEMAND_UNAVAILABLE'},503);}
}
