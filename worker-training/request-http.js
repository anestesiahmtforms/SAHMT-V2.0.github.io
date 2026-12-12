import {verifyTrainingIdentity} from './google-auth.js';
import {Buffer} from 'node:buffer';
import {isPreviewAccountEmail} from '../src/system-account-exclusions.js';

export const origins=['https://anestesiahmtforms.github.io'];
const fail=(code,status)=>Object.assign(new Error(code),{code,status});
const previewActions=new Set(['LIST','OPEN','CONTENT','BOOTSTRAP','STATUS','GET_MANUAL','GET_OWN',
 'LIST_OWN','LIST_ADMIN','LIST_SUBJECT','DETAIL','REPORT','GET_PERFORMANCE']);
async function bodyJson(request,max,prefix){
 const length=Number(request.headers.get('Content-Length'));if(length>max)throw fail(prefix+'_INPUT_TOO_LARGE',413);
 const reader=request.body?.getReader();if(!reader)throw fail(prefix+'_INPUT_INVALID',400);
 let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw fail(prefix+'_INPUT_TOO_LARGE',413);chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail(prefix+'_INPUT_INVALID',400);}
}
const legacyTrainingCodes=new Set(['FOLDER_INDEX_REQUIRED','FOLDER_INDEX_TOO_LARGE','INSTITUTIONAL_REVIEW_REQUIRED','INVALID_INPUT','PAYLOAD_TOO_LARGE','UNSAFE_CONTENT','ALREADY_REVIEWED','ATTEMPT_LIMIT','AUDIT_IMMUTABLE','AUDIT_INVALID','AUDIT_UNAVAILABLE','BANK_QUESTIONS_REMOVED','CONTENT_UNAVAILABLE','FORBIDDEN','IDEMPOTENCY_CONFLICT','INVALID_ANSWERS','INVALID_MANAGER','NO_SUGGESTION','NOT_FOUND','NOT_PUBLISHED','READ_ORDER','RUN_CONFLICT','SCORE_UNAVAILABLE','SELF_REVIEW','STAGE_CONFLICT','UNAUTHENTICATED','VERSION_CHANGED','VERSION_CONFLICT']);

export async function handleRequest(request,env,route,verifyIdentity=verifyTrainingIdentity,retireOccupational=false){
  const prefix=route?.prefix||'TRAINING';
  const origin=request.headers.get('Origin');
  const allowed=origins.includes(origin);
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',...(allowed?{'Access-Control-Allow-Origin':origin}: {})};
  const reply=(data,status)=>new Response(JSON.stringify(data),{status,headers});
  if(!allowed)return reply({code:prefix+'_ORIGIN_DENIED'},403);
  if(!route)return reply({code:'TRAINING_ROUTE_UNKNOWN'},404);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Requested-With','Access-Control-Max-Age':'600'}});
  if(request.method!=='POST')return reply({code:prefix+'_METHOD_DENIED'},405);
  if(route.flag&&env[route.flag]!=='true')return reply({code:prefix+'_UNAVAILABLE'},503);
  try{
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))throw fail(prefix+'_INPUT_INVALID',400);
   const body=await bodyJson(request,route.max,prefix);
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||!Object.hasOwn(body,'action')||typeof body.action!=='string'||!body.input||Array.isArray(body.input)||typeof body.input!=='object'||!Object.hasOwn(body,'input'))throw fail(prefix+'_INPUT_INVALID',400);
   if(retireOccupational&&prefix==='DOCUMENT'&&body.input.context==='VACCINATION')return reply({code:'DOCUMENT_MOVED_TO_FE'},410);
   if(prefix==='REGDRIVE'&&body.action==='CONNECT'&&request.headers.get('X-Requested-With')!=='SAHMT')throw fail('REGDRIVE_FORBIDDEN',403);
   const identity=await verifyIdentity(request.headers.get('Authorization'),{apiKey:route.sourceProject?env.FA_WEB_API_KEY:env.FB_WEB_API_KEY,...(route.sourceProject?{projectId:route.sourceProject}:{})});
   if(isPreviewAccountEmail(identity.email)&&!previewActions.has(body.action))throw fail(prefix+'_FORBIDDEN',403);
   if(prefix==='DOCUMENT'&&body.action==='UPLOAD'&&env.DOCUMENT_UPLOADS_ENABLED!=='true')throw fail('DOCUMENT_DRIVE_NOT_CONNECTED',503);
   const result=await route.build(env).execute(body.action,body.input,identity);
   return reply(result,200);
  }catch(error){
   const safe=typeof error?.code==='string'&&(/^(?:TRAINING|VAC|DOCUMENT|SURVEY|DOSIMETRY|MANUAL|REGISTRATION|REGDRIVE|EPIDEMIOLOGICAL|YEAR_END)_[A-Z0-9_]{1,90}$/.test(error.code)||(prefix==='TRAINING'&&legacyTrainingCodes.has(error.code)))?error.code:prefix+'_UNAVAILABLE';
   return reply({code:safe,...(safe==='TRAINING_READING_REQUIRED'?{message:'Atualize o aplicativo e reabra o documento para validar a leitura completa.'}:{})},[400,401,403,404,409,413,422,429,503].includes(error?.status)?error.status:503);
  }
}
