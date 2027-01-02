import {birthdayContact,birthdayAdminSummary,birthdayWhatsApp,closeManualCard,manualCardWhatsApp,publishManualCard,saveBirthdaySettings,todayCardFeed} from './birthdays.js';
import {Buffer} from 'node:buffer';
import {GOOGLE_PROJECT_CONFIG} from '../src/google-project-auth-config.js';
import {assertConvocationFolderReadable,readFunctionalConvocationPolicy} from '../server/convocation-folder-policy.js';
import {createFirestoreStore} from '../worker-training/firestore.js';
import {createServiceTokenProvider, REGISTRATION_PROJECT, verifyTrainingIdentity} from '../worker-training/google-auth.js';
import {createProfessionalRegistrationService, professionalObligationActions, registrationActor, registrationAdmin} from '../worker-training/professional-registration-service.js';
import {createRegistrationDrive} from '../worker-training/registration-drive.js';
import {verifyRegistrationInvitation} from '../worker-training/registration-invitation.js';

const origin = 'https://anestesiahmtforms.github.io';
const folder = 'consultas/cadastro-profissional';
const drivePath = '/v1/registration-drive';
const professionalPath = '/v1/professional-registration';
const actions = {
 [drivePath]:new Set(['LIST_OWN','LIST_SUBJECT','UPLOAD']),
 [professionalPath]:new Set(['BOOTSTRAP','SAVE','LIST','DETAIL','ADMIN_SAVE','BIRTHDAYS_TODAY','BIRTHDAY_WHATSAPP','CARD_WHATSAPP',
  'BIRTHDAY_ADMIN_SUMMARY','BIRTHDAY_SETTINGS_SAVE','BIRTHDAY_CONTACT','BIRTHDAY_CONTACT_SAVE','MANUAL_CARD_PUBLISH','MANUAL_CARD_CLOSE',...professionalObligationActions])
};
const birthdayActions=new Set(['BIRTHDAYS_TODAY','BIRTHDAY_WHATSAPP','CARD_WHATSAPP','BIRTHDAY_ADMIN_SUMMARY',
 'BIRTHDAY_SETTINGS_SAVE','BIRTHDAY_CONTACT','BIRTHDAY_CONTACT_SAVE','MANUAL_CARD_PUBLISH','MANUAL_CARD_CLOSE']);
const birthdayAdminActions=new Set(['BIRTHDAY_ADMIN_SUMMARY','BIRTHDAY_SETTINGS_SAVE','BIRTHDAY_CONTACT','BIRTHDAY_CONTACT_SAVE','MANUAL_CARD_PUBLISH','MANUAL_CARD_CLOSE']);
const fail = (code, status) => Object.assign(Error(code), {code,status});
const object = value => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isFcRegistrationPath = path => Object.hasOwn(actions, path);
async function checkFolder(store, profile, checkAvailability) {
 if (registrationAdmin(profile)) return;
 const policy = await store.get('runtimePolicy','folders');
 if(policy===null)throw fail('REGISTRATION_FOLDER_POLICY_UNAVAILABLE',503);
 await checkAvailability(policy);
}

async function readInput(request, max) {
 if (Number(request.headers.get('Content-Length')) > max) throw fail('REGISTRATION_INPUT_TOO_LARGE',413);
 const reader = request.body?.getReader();
 if (!reader) throw fail('REGISTRATION_INVALID_INPUT',400);
 const chunks = [];
 let size = 0;
 try {
  for (;;) {
   const {done,value} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > max) throw fail('REGISTRATION_INPUT_TOO_LARGE',413);
   chunks.push(value);
  }
 } finally { await reader.cancel().catch(() => {}); }
 try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
 catch { throw fail('REGISTRATION_INVALID_INPUT',400); }
}

export function createFcStore(env,fetchImpl){
 let credentials;
 try { credentials = JSON.parse(env.FC_REGISTRATION_SERVICE_ACCOUNT_JSON); }
 catch { throw fail('REGISTRATION_UNAVAILABLE',503); }
 if (credentials?.client_email !== 'registration-worker@' + REGISTRATION_PROJECT + '.iam.gserviceaccount.com')
  throw fail('REGISTRATION_UNAVAILABLE',503);
 const getAccessToken = createServiceTokenProvider({credentials,projectId:REGISTRATION_PROJECT,fetchImpl});
 const store = createFirestoreStore({projectId:REGISTRATION_PROJECT,getAccessToken,fetchImpl});
 return {store,getAccessToken};
}

function buildRuntime(env,fetchImpl){
 const {store,getAccessToken}=createFcStore(env,fetchImpl);
 let driveConfig;
 try { driveConfig = JSON.parse(env.FC_REGISTRATION_DRIVE_CLIENT_JSON); } catch {}
 const checkAvailability = policy=>assertConvocationFolderReadable(policy,folder,()=>readFunctionalConvocationPolicy(getAccessToken,fetchImpl));
 const professional = createProfessionalRegistrationService({store,checkAvailability,verifyInvitation:(invitation,scope)=>verifyRegistrationInvitation(invitation,scope,fetchImpl)});
 const drive = createRegistrationDrive({store,fetchImpl,interactive:false,checkAccess:profile=>checkFolder(store,profile,checkAvailability),
  refreshToken:env.FC_REGISTRATION_DRIVE_REFRESH_TOKEN,
  clientConfig:driveConfig ? {...driveConfig,ownerEmail:'anestesiahmtforms@gmail.com',origin} : null});
 return {store,professional,drive,checkAvailability};
}

export function createFcRegistrationHandler({fetchImpl = fetch, verify = verifyTrainingIdentity, build = buildRuntime} = {}) {
 const runtimes = new WeakMap();
 return async (request, env, path) => {
  const allowed = request.headers.get('Origin') === origin;
  const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin',
   ...(allowed ? {'Access-Control-Allow-Origin':origin} : {})};
  const send = (data,status = 200) => Response.json(data,{status,headers});
  if (!allowed) return send({code:'REGISTRATION_ORIGIN_DENIED'},403);
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:{...headers,
   'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'}});
  if (request.method !== 'POST') return send({code:'REGISTRATION_METHOD_DENIED'},405);
  try {
   if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) throw fail('REGISTRATION_INVALID_INPUT',400);
   const isDrive = path === drivePath;
   const body = await readInput(request,isDrive ? 8 * 1024 * 1024 : 64 * 1024);
   if (!object(body) || Object.keys(body).length !== 2 || !Object.hasOwn(body,'action') || !object(body.input) ||
       !actions[path].has(body.action)) throw fail('REGISTRATION_INVALID_INPUT',400);
   const isBirthday=birthdayActions.has(body.action);
   if (isBirthday ? env.FC_BIRTHDAYS_ENABLED !== 'true' : env.FC_PROFESSIONAL_REGISTRATION_ENABLED !== 'true')
    return send({code:'REGISTRATION_UNAVAILABLE'},503);
   // Only retry failures that occur before the first Firestore request.
   // Never replay a denied session, a document read or a card operation.
   const beforeRead=async(operation,temporaryCode)=>{
    try{return await operation();}
    catch(error){
     if(body.action!=='BIRTHDAYS_TODAY'||error.code!==temporaryCode||request.signal?.aborted)throw error;
     return operation();
    }
   };
   const identity = await beforeRead(()=>verify(request.headers.get('Authorization'),{
    apiKey:GOOGLE_PROJECT_CONFIG.FC.config.apiKey,projectId:REGISTRATION_PROJECT,fetchImpl
   }),'TRAINING_SESSION_UNAVAILABLE');
   if (!runtimes.has(env)) runtimes.set(env,build(env,fetchImpl));
   const {store,professional,drive,checkAvailability=policy=>assertConvocationFolderReadable(policy,folder)} = runtimes.get(env);
   if (isBirthday){
    const actor=await beforeRead(()=>registrationActor(store,identity),'TRAINING_SERVICE_AUTH_UNAVAILABLE');
    if(birthdayAdminActions.has(body.action)&&!registrationAdmin(actor))throw fail('REGISTRATION_FORBIDDEN',403);
    if(body.action==='BIRTHDAYS_TODAY'){
     if(Object.keys(body.input).length!==0)throw fail('REGISTRATION_INVALID_INPUT',400);
     return send(await todayCardFeed(store));
    }
    if(body.action==='BIRTHDAY_WHATSAPP'){
     if(Object.keys(body.input).length!==1||typeof body.input.token!=='string')throw fail('REGISTRATION_INVALID_INPUT',400);
     return send(await birthdayWhatsApp(store,body.input.token));
    }
    if(body.action==='CARD_WHATSAPP')return send(await manualCardWhatsApp(store,body.input));
    if(body.action==='BIRTHDAY_ADMIN_SUMMARY'){
     if(Object.keys(body.input).length!==0)throw fail('REGISTRATION_INVALID_INPUT',400);
     return send(await birthdayAdminSummary(store));
    }
    if(body.action==='BIRTHDAY_CONTACT'||body.action==='BIRTHDAY_CONTACT_SAVE')
     return send(await birthdayContact(store,body.input,identity,body.action==='BIRTHDAY_CONTACT_SAVE'));
    if(body.action==='BIRTHDAY_SETTINGS_SAVE')return send(await saveBirthdaySettings(store,body.input,identity));
    if(body.action==='MANUAL_CARD_PUBLISH')return send(await publishManualCard(store,body.input,identity));
    if(body.action==='MANUAL_CARD_CLOSE')return send(await closeManualCard(store,body.input,identity));
   }
   if (!isDrive && !professionalObligationActions.has(body.action))
    await checkFolder(store,await registrationActor(store,identity),checkAvailability);
   return send(await (isDrive ? drive : professional).execute(body.action,body.input,identity));
  } catch (error) {
   const code = /^REG(?:ISTRATION|DRIVE)_[A-Z_]+$/.test(error.code || '') ? error.code :
    error.code === 'FOLDER_DISABLED' ? 'REGISTRATION_FOLDER_DISABLED' :
    error.status === 401 ? 'REGISTRATION_UNAUTHENTICATED' : 'REGISTRATION_UNAVAILABLE';
   const status = [400,401,403,409,413,422,429,503].includes(error.status) ? error.status : 503;
   return send({code},status);
  }
 };
}
