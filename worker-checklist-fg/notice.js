import {demandToday} from './demand.js';
import {checklistConferenceWindow,shouldNotifyChecklist} from './checklist-conference-schedule.js';
import {boundedJson} from '../worker-operational-domain/identity.js';

export function createChecklistJob({calendar=demandToday,fetchImpl=fetch}={}){
 // Best effort only. FF enforces the permanent daily message ID even across cold starts.
 let delivered;
 return async function scheduled(event,env){
  if(env.MODULE_STATION!=='FG'||env.MODULE_CUTOVER_ACTIVE!=='true'||env.MODULE_PROJECT_ID!=='sahmt-checklist-fg')return;
  const day=checklistConferenceWindow(event.scheduledTime);
  if(!day||day===delivered)return;
  if(!await shouldNotifyChecklist(day,env,(url,init)=>calendar(new Request(url,init),env)))return;
  async function call(url,key,body){
   if(!/^[A-Za-z0-9_-]{43}$/.test(key||''))throw Error('FG_NOTICE_CONFIGURATION');
   const r=await fetchImpl(url,{method:body?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(body?25000:20000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!r.ok)throw Error(body?'FG_DELIVERY_FAILED':'FG_ROTATION_FAILED');
   return boundedJson(r,512);
  }
  const response=await call('https://sahmt-fj-escala.sahmt-fj-563bc56a.workers.dev/internal/v1/checklist-responsible',env.FG_ROTATION_KEY);
  if(response.day!==day||typeof response.sigla!=='string'||!/^(?:[A-Z]{2}|L2)$/.test(response.sigla))throw Error('FG_INVALID_ROTATION');
  const receipt=await call('https://sahmt-ff-comunicacao.anestesiahmtforms6.workers.dev/internal/v1/checklist-send',env.CHECKLIST_NOTICE_KEY,{day,sigla:response.sigla});
  if(receipt.ok!==true)throw Error('FG_DELIVERY_FAILED');
  delivered=day;
 };
}
