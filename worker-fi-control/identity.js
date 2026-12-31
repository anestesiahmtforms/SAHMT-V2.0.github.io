import {createPrivateKey,sign,createPublicKey,verify as verifySignature,createHash} from 'node:crypto';
import {verifyFaSession,boundedJson} from '../worker-operational-domain/identity.js';
import {decodeFields} from '../worker-training/firestore.js';
import {fiError} from './store.js';
const FI='sahmt-operacional-fi',FA='sahmt-17a16';
const email=v=>String(v||'').trim().toLowerCase();
// Only completed Datastore service grants. Never cache a user, request or pending I/O.
const grants={ranking:null,control:null};
export function createFiServiceToken({credentials,fetchImpl=fetch,now=Date.now,scope='https://www.googleapis.com/auth/datastore',ranking=false,control=false}){
 if(credentials?.project_id!==FI||credentials.client_email!==`fi-control-worker@${FI}.iam.gserviceaccount.com`)throw fiError('FI_SERVICE_CONFIG_REQUIRED');
 if(typeof credentials.private_key!=='string'||!credentials.private_key)throw fiError('FI_SERVICE_CONFIG_REQUIRED');
 const bucket=ranking?'ranking':control?'control':null;
 const fingerprint=bucket&&scope==='https://www.googleapis.com/auth/datastore'&&createHash('sha256').update(credentials.private_key).digest('hex');
 let cached,pending;return async()=>{
  if(cached?.until>now()+60000)return cached.value;
  const grant=fingerprint&&grants[bucket];
  if(grant&&grant.fingerprint===fingerprint&&grant.until>now()+60000)return grant.token;
  if(!pending)pending=(async()=>{
   let key;try{key=createPrivateKey(credentials.private_key);}catch{throw fiError('FI_SERVICE_CONFIG_REQUIRED');}
   const issued=Math.floor(now()/1000),b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
   const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:credentials.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat:issued,exp:issued+3600});
   const response=await fetchImpl('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),key).toString('base64url')}),redirect:'manual',signal:AbortSignal.timeout(15000)});
   const value=await boundedJson(response,16384);if(!response.ok||typeof value.access_token!=='string'||!Number.isFinite(value.expires_in)||value.expires_in<120||value.expires_in>3600)throw fiError('FI_SERVICE_AUTH_FAILED');
   if(fingerprint&&value.access_token)grants[bucket]={fingerprint,token:value.access_token,until:(issued+Math.min(600,value.expires_in))*1000};
   cached={value:value.access_token,until:now()+value.expires_in*1000};return cached.value;
  })().finally(()=>pending=null);return pending;
 };
}

export async function lookupVerifiedFaGoogleAccount(address,{getAccessToken,fetchImpl=fetch}){
 const response=await fetchImpl('https://identitytoolkit.googleapis.com/v1/projects/'+FA+'/accounts:lookup',{
  method:'POST',headers:{Authorization:'Bearer '+await getAccessToken(),'Content-Type':'application/json'},
  body:JSON.stringify({email:[address]}),redirect:'manual',signal:AbortSignal.timeout(10000)
 });
 if(!response.ok){
  if(response.status===404)return null;
  throw fiError('FI_ADMIN_ACCOUNT_LOOKUP_UNAVAILABLE',503);
 }
 const {users}=await boundedJson(response,65536);
 const account=users?.length===1?users[0]:null;
 if(!account||email(account.email)!==address||account.emailVerified!==true||account.disabled===true||
    !Array.isArray(account.providerUserInfo)||!account.providerUserInfo.some(p=>p.providerId==='google.com'))return null;
 return account.localId;
}
// Only Google's public verification keys are shared. Every token is still checked.
const appCheckKeys=new Map();
async function verificationKey(kid,fetchImpl,now){
 const cached=appCheckKeys.get(kid);
 if(cached&&cached.until>now())return cached.key;
 const response=await fetchImpl('https://firebaseappcheck.googleapis.com/v1/jwks',{redirect:'manual',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error();
 const {keys}=await boundedJson(response,65536);
 const jwk=keys?.find(k=>k.kid===kid);
 if(!jwk)throw Error();
 const key=createPublicKey({key:jwk,format:'jwk'});
 const policy=response.headers.get('cache-control')||'';
 const maxAge=Number(/(?:^|,)\s*max-age=(\d+)/i.exec(policy)?.[1]||0);
 const ttl=Math.min(600,maxAge-Math.max(0,Number(response.headers.get('age')||0)));
 if(ttl>0&&!/no-store|no-cache|private/i.test(policy)){
  if(appCheckKeys.size>=8)appCheckKeys.clear();
  appCheckKeys.set(kid,{key,until:now()+ttl*1000});
 }
 return key;
}
async function verifyAppCheck(token,{fetchImpl,now=Date.now}){
 try{
  if(typeof token!=='string'||token.length>16000)throw Error();const parts=token.split('.');if(parts.length!==3)throw Error();
  const header=JSON.parse(Buffer.from(parts[0],'base64url')),claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  if(header.alg!=='RS256'||typeof header.kid!=='string'||claims.iss!=='https://firebaseappcheck.googleapis.com/1072832154794'||!Array.isArray(claims.aud)||!claims.aud.includes('projects/1072832154794')||claims.sub!=='1:1072832154794:web:38e8e627d4189ebb0a14d3'||!Number.isFinite(claims.exp)||claims.exp<=now()/1000||!Number.isFinite(claims.iat)||claims.iat>now()/1000+30)throw Error();
  const key=await verificationKey(header.kid,fetchImpl,now);
  if(!verifySignature('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url')))throw Error();
 }catch{throw fiError('FI_APP_CHECK_REQUIRED',403);}
}
export function createFiActorVerifier({store,verifySession=verifyFaSession,fetchImpl=fetch,now=Date.now}){
 return async(request,env,{participant=false,googleActor=false,googleProviderId=false,shouldReadProfile,onVerified}={})=>{
  if(env.FI_REQUIRE_APP_CHECK==='true')await verifyAppCheck(request.headers.get('X-Firebase-AppCheck'),{fetchImpl,now});
  const identity=await verifySession(request.headers.get('Authorization'),{apiKey:env.FA_PUBLIC_API_KEY,fetchImpl,now,googleActor,...(googleProviderId?{googleProviderId}:{} )});
  if(identity.emailVerified!==true)throw fiError('FI_FORBIDDEN',403);
  onVerified?.();
  // The sole early exit is an empty Quiz offer, after token and App Check validation.
  if (participant && shouldReadProfile && !await shouldReadProfile()) return null;
  const path=`projects/${FA}/databases/(default)/documents/users/${identity.uid}`;
  const response=await fetchImpl('https://firestore.googleapis.com/v1/'+path,{headers:{Authorization:request.headers.get('Authorization'),...(request.headers.get('X-Firebase-AppCheck')?{'X-Firebase-AppCheck':request.headers.get('X-Firebase-AppCheck')}:{})},redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw fiError([401,403,404].includes(response.status)?'FI_FORBIDDEN':'FI_SOURCE_UNAVAILABLE',[401,403,404].includes(response.status)?403:503);
  const document=await boundedJson(response,65536),gate=decodeFields(document.fields||{});
  if(document.name!==path||gate.uid!==identity.uid||email(gate.email)!==identity.email||gate.active!==true||gate.access!==true)throw fiError('FI_FORBIDDEN',403);
  if(participant)return {...(googleProviderId?{googleUid:identity.googleUid}:{}),uid:identity.uid,email:identity.email,profile:gate};
  const link=await store.get('fiAdminIdentityLinks',identity.uid);
  if(link?.active!==true||link.faUid!==identity.uid||typeof link.fiUid!=='string'||email(link.email)!==identity.email)throw fiError('FI_FORBIDDEN',403);
  const assignmentId=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity.email)))).toString('hex');
  const [localProfile,managed,assignment]=await store.getMany([['users',link.fiUid],['fiAdminUsers',identity.uid],['memberCategoryAssignments',assignmentId]]);
  if(localProfile?.uid!==link.fiUid||email(localProfile.email)!==identity.email||managed&&(managed.uid!==identity.uid||email(managed.email)!==identity.email))throw fiError('FI_FORBIDDEN',403);
  const profile=managed?{...localProfile,...managed,uid:link.fiUid,faUid:identity.uid}:localProfile;
  if(profile.active!==true||profile.access!==true)throw fiError('FI_FORBIDDEN',403);
  const categories=assignment?.schemaVersion===1&&assignment.identityStatus==='LINKED'&&assignment.uid===identity.uid&&email(assignment.email)===identity.email&&Array.isArray(assignment.memberCategories)?assignment.memberCategories:[];
  return {uid:identity.uid,fiUid:link.fiUid,email:identity.email,profile,identityLink:link,memberCategories:categories};
 };
}
