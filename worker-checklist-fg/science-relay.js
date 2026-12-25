import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {boundedJson,verifyFaSession} from '../worker-operational-domain/identity.js';
import {isValidDateKey} from '../src/schedule-date.js';

const scoringActions=new Set(['recover-scoring','rules-demand-read','rules-demand-save','rules-demand-remove','rules-read','rules-draft','rules-publish','rules-preview','incident-read','incident-record','incident-correct']);
const scoringAdminEmail='wx2064@gmail.com';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function sign(payload,secret){
  return createHmac('sha256',secret).update('SAHMT_SHEET_V1\n'+payload).digest('hex');
}

export async function callFgScienceWebhook({url,secret,action,day,uid,email,name,data,fetchImpl=fetch}){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,250}\/exec$/.test(url||'')||
      !/^[A-Za-z0-9_-]{43}$/.test(secret||''))throw Error('FG_SCIENCE_CONFIG');
  const nonce=randomBytes(16).toString('hex');
  const administrative=scoringActions.has(action);
  const actorData=administrative?{email,name,data}:{};
  const payload=Buffer.from(JSON.stringify({v:1,aud:'fg-science',action,day,uid,...actorData,nonce,issuedAt:Date.now()})).toString('base64url');
  const signal=AbortSignal.timeout(25000);
  const fetchUpstream=async (target,options,stage)=>{
    try{return await fetchImpl(target,options);}
    catch(error){throw Error(signal.aborted?'FG_SCIENCE_TIMEOUT':stage,{cause:error});}
  };
  let response=await fetchUpstream(url+'?action=fg-science-v1',{method:'POST',redirect:'manual',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({payload,mac:sign(payload,secret)})},'FG_SCIENCE_WEBHOOK_FETCH');
  if(response.status===302||response.status===303){
    const location=new URL(response.headers.get('Location'));
    await response.body?.cancel().catch(()=>{});
    if(location.origin!=='https://script.googleusercontent.com'||location.pathname!=='/macros/echo')throw Error('FG_SCIENCE_REDIRECT');
    response=await fetchUpstream(location.href,{redirect:'manual',signal},'FG_SCIENCE_REPLY_FETCH');
  }
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Object.assign(Error('FG_SCIENCE_UPSTREAM_HTTP'),{upstreamStatus:response.status});}
  const reply=await boundedJson(response,administrative?131072:4096);
  if(typeof reply.payload!=='string'||reply.payload.length>(administrative?130000:2048)||!/^[A-Za-z0-9_-]+$/.test(reply.payload)||!/^[a-f0-9]{64}$/.test(reply.mac||'')||
      !timingSafeEqual(Buffer.from(sign(reply.payload,secret)),Buffer.from(reply.mac)))throw Error('FG_SCIENCE_REPLY');
  const result=JSON.parse(Buffer.from(reply.payload,'base64url').toString('utf8'));
  if(result.v!==1||result.nonce!==nonce||!/^[A-Z_]{4,40}$/.test(result.code||''))throw Error('FG_SCIENCE_REPLY');
  if(!administrative)return result.code;
  if(result.action!==action&&!['FG_WEBHOOK_DENIED','FG_WEBHOOK_RETRY'].includes(result.code))throw Error('FG_SCIENCE_REPLY');
  return {code:result.code,data:result.data??null};
}

export async function relayFgScience(request,env,{verify=verifyFaSession,relay=callFgScienceWebhook}={}){
  const headers={'Cache-Control':'no-store',Vary:'Origin','X-Content-Type-Options':'nosniff'};
  const json=(code,status,data)=>Response.json({code,...(data===undefined?{}:{data})},{status,headers});
  const origin=request.headers.get('Origin');
  if(!origin||!String(env.ALLOWED_ORIGINS||'').split(',').map(value=>value.trim()).includes(origin))return json('FG_SCIENCE_ORIGIN',403);
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return json('FG_SCIENCE_METHOD',405);
  if(env.MODULE_STATION!=='FG'||env.MODULE_PROJECT_ID!=='sahmt-checklist-fg'||env.MODULE_CUTOVER_ACTIVE!=='true')return json('FG_SCIENCE_INACTIVE',503);
  try{
    const body=await boundedJson(request,16384);
    if(!object(body))return json('FG_SCIENCE_INPUT',400);
    const administrative=scoringActions.has(body.action);
    const preparation=body.action==='prepare-conference';
    if(administrative?Object.keys(body).length!==2||!object(body.data):
      Object.keys(body).length!==(preparation?2:1)||!isValidDateKey(body.day))return json('FG_SCIENCE_INPUT',400);
    const actor=await verify(request.headers.get('Authorization'),{apiKey:env.FA_PUBLIC_API_KEY,googleActor:administrative});
    if(!actor.emailVerified)return json('FG_SCIENCE_DENIED',403);
    if(administrative){
      if(body.action==='recover-scoring'){
        if(Object.keys(body.data).length)return json('FG_SCIENCE_INPUT',400);
      }else if(!body.action.startsWith('rules-demand-')&&actor.email!==scoringAdminEmail)return json('FG_SCIENCE_DENIED',403);
      const result=await relay({url:env.FG_SCIENCE_WEBHOOK_URL,secret:env.FG_SCORING_SHARED_SECRET,action:body.action,data:body.data,uid:actor.uid,email:actor.email,name:actor.name});
      if(result.code==='FG_WEBHOOK_DENIED')return json('FG_SCIENCE_DENIED',403);
      if(result.code==='CONTROLE_PASTA_DESATIVADA')return json(result.code,403);
      if(result.code==='FG_NOT_ACTIVE')return json(result.code,503);
      if(result.code==='FG_WEBHOOK_RETRY')return json('FG_SCIENCE_RETRY',503);
      if(result.code==='FG_INCIDENT_ACCESS_DENIED')return json(result.code,403);
      if(result.code.endsWith('_UNAVAILABLE'))return json(result.code,503);
      if(result.code==='FG_RULE_CONFLICT'||result.code.startsWith('FG_INCIDENT_ALREADY_'))return json(result.code,409);
      if(result.data===null&&(result.code.startsWith('FG_RULE_')||result.code.startsWith('FG_INCIDENT_')))return json(result.code,422);
      return json(result.code,200,result.data);
    }
    const code=await relay({url:env.FG_SCIENCE_WEBHOOK_URL,secret:env.FG_SCORING_SHARED_SECRET,action:preparation?'prepare-conference':'settle',day:body.day,uid:actor.uid});
    if(preparation&&['FG_CONFERENCE_SCHEDULED','FG_CONFERENCE_WAIT','FG_CONFERENCE_ALTERNATE','OUTSIDE_RELEASE'].includes(code))return json(code,200);
    if(['VALIDATED','DUPLICATE','NEEDS_REVIEW','REJECTED','OUTSIDE_RELEASE'].includes(code))return json(code,200);
    if(code==='FG_WEBHOOK_DENIED')return json('FG_SCIENCE_DENIED',403);
    console.warn('FG_SCIENCE_UPSTREAM_RETRY');
    return json('FG_SCIENCE_RETRY',503);
  }catch(error){
    const status=[400,401,403,413].includes(error.status)?error.status:503;
    if(status===503){
      const knownReasons=['FG_SCIENCE_CONFIG','FG_SCIENCE_REDIRECT','FG_SCIENCE_UPSTREAM_HTTP','FG_SCIENCE_REPLY','DOMAIN_RESPONSE_INVALID','FG_SCIENCE_WEBHOOK_FETCH','FG_SCIENCE_REPLY_FETCH','FG_SCIENCE_TIMEOUT'];
      const reason=knownReasons.includes(error.message)?error.message:
        error.name==='TimeoutError'?'FG_SCIENCE_TIMEOUT':'FG_SCIENCE_REQUEST_FAILED';
      console.warn(reason,Number.isInteger(error.upstreamStatus)?error.upstreamStatus:undefined);
    }
    return json('FG_SCIENCE_UNAVAILABLE',status);
  }
}
