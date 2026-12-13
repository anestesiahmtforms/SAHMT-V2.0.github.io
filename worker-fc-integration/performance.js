import {createHmac,randomUUID} from 'node:crypto';
import {verifyTrainingIdentity,REGISTRATION_PROJECT} from '../worker-training/google-auth.js';
import {GOOGLE_PROJECT_CONFIG} from '../src/google-project-auth-config.js';
import {isPreviewAccountEmail} from '../src/system-account-exclusions.js';

const origin='https://anestesiahmtforms.github.io';
const folders={performance:'desempenho/fc',qmentum:'registros/qmentum',occurrences:'registros/ocorrencias',team:'registros/analises-indicadores'};

export async function relayFcPerformance(request,env,{fetchImpl=fetch,admitRequest,verify=verifyTrainingIdentity,store}={}){
 const allowed=request.headers.get('Origin')===origin;
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',...(allowed?{'Access-Control-Allow-Origin':origin}:{})};
 const send=(code,status)=>Response.json({code},{status,headers});
 if(!allowed)return send('FC_ORIGIN_DENIED',403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-FC-Access'}});
 if(request.method!=='POST')return send('FC_METHOD_DENIED',405);
 const access=request.headers.get('X-FC-Access');
 if(!Object.hasOwn(folders,access))return send('FC_INPUT_INVALID',400);
 // The edge may expose a zero-length stream even when the browser sends no body.
 if(request.body){
  const reader=request.body.getReader();
  try{
   while(true){
    const part=await reader.read();
    if(part.done)break;
    if(part.value?.length)return send('FC_INPUT_INVALID',400);
   }
  }catch{return send('FC_INPUT_INVALID',400);}
  finally{await reader.cancel().catch(()=>{});}
 }
 let slot,started=false,finished=false;
 try{
  const identity=await verify(request.headers.get('Authorization'),{apiKey:GOOGLE_PROJECT_CONFIG.FC.config.apiKey,projectId:REGISTRATION_PROJECT,fetchImpl});
  if(isPreviewAccountEmail(identity.email))return send('FC_FORBIDDEN',403);
  const db=store(),p=await db.get('users',identity.uid);
  if(!p||p.uid!==identity.uid||p.access!==true||p.active!==true||p.email?.trim().toLowerCase()!==identity.email)return send('FC_FORBIDDEN',403);
  const admin=p.role==='administrador_app'||p.permissions?.admin===true;
  if(access==='performance'&&!admin)return send('FC_FORBIDDEN',403);
  const policy=await db.get('runtimePolicy','folders'),folder=folders[access];
  if(policy&&(policy.schemaVersion!==1||!Number.isSafeInteger(policy.revision)||policy.revision<1||!Array.isArray(policy.disabled)||
    policy.disabled.some(id=>typeof id!=='string'||!id||folder===id||folder.startsWith(id+'/'))))return send('FC_FOLDER_DISABLED',403);
  if(access==='qmentum'){
   const grant=await db.get('qmentumAccess',identity.uid);
   if(grant?.active!==true||grant.uid!==identity.uid||!['collector','reviewer','manager'].includes(grant.role))return send('FC_FORBIDDEN',403);
  }
  const key=env.OPERATIONAL_SHEETS_HMAC_SECRET;
  if(!/^[A-Za-z0-9_-]{43}$/.test(key||''))return send('FC_CONFIG_INVALID',503);
  slot=await admitRequest();
  if(slot?.allowed!==true||typeof slot.release!=='function')return send('FC_BUSY',429);
  const at=Date.now(),nonce=randomUUID();
  const signature=createHmac('sha256',key).update(['FC_PERFORMANCE_V1','FC',at,nonce].join('|')).digest('base64url');
  started=true;
  const signal=AbortSignal.timeout(55000);
  let res=await fetchImpl(env.FC_MODULE_SCRIPT_URL+'?action=fc-performance-v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({at,caller:'FC',nonce,signature}),redirect:'manual',signal});
  if([302,303].includes(res.status)){
   const url=new URL(res.headers.get('Location'));if(url.origin!=='https://script.googleusercontent.com')throw Error();
   res=await fetchImpl(url.href,{redirect:'error',signal});
  }
  if(!res.ok)throw Error();
  const result=await res.json();finished=true;
  return result.code==='FC_CONFIRMED'?send('FC_CONFIRMED',200):send('FC_PENDING',503);
 }catch(error){return error?.status===401?send('FC_SESSION_INVALID',401):send('FC_PENDING',503);}
 finally{if(slot?.allowed&&(!started||finished))await slot.release().catch(()=>{});}
}
