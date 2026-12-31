import {assertConvocationFolderReadable,readFunctionalConvocationPolicy} from '../server/convocation-folder-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivitySource} from '../worker-communication/activity-source.js';
import {createHtmlTrainingService} from '../worker-training/service.js';
import {createSurveyService} from '../worker-training/survey-service.js';
import {vaccinationMemoryStore} from './helpers/vaccination-memory-store.js';
import {institutionalAssignmentKey} from '../src/institutional-group.js';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

const actor={uid:'ff-user',email:'user@example.invalid',googleUid:'google-one'};
const identity={uid:'source-user',email:actor.email,emailVerified:true,provider:'google.com'};
const activity={kind:'TRAINING',id:'training-one',title:'Training',version:1,maxScore:5,minimumScore:4};
function token(project='sahmt-gestao-5ae66',googleUid=actor.googleUid){
 const now=Math.floor(Date.now()/1000);
 return 'Bearer '+['header',Buffer.from(JSON.stringify({aud:project,iss:`https://securetoken.google.com/${project}`,sub:identity.uid,email:actor.email,email_verified:true,iat:now,auth_time:now,exp:now+3600,firebase:{sign_in_provider:'google.com',identities:{'google.com':[googleUid]}}})).toString('base64url'),'signature'].join('.');
}
function remote({googleUid=actor.googleUid,result={completed:true,completedAt:20,score:4},authorization=token()}={}){
 const calls=[];
 const source=createActivitySource({actor,headers:{'X-SAHMT-FB-Authorization':authorization,'X-SAHMT-FA-Authorization':token('sahmt-17a16')},fetchImpl:async(url,options)=>{
  calls.push({url,options});
  return Response.json(url.includes('accounts:lookup')?{users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:googleUid}]}]}:result);
 }});
 return {source,calls};
}
test('source binds Google identity before forwarding only to fixed service, with no caller completion fields',async()=>{
 const h=remote();assert.deepEqual(await h.source.completion({activity}),{completed:true,completedAt:20,score:4});
 assert.equal(h.calls.length,2);assert.match(h.calls[1].url,/^https:\/\/sahmt-html-training\.anestesiahmtforms2\.workers\.dev\/v1\/training$/);
 assert.deepEqual(JSON.parse(h.calls[1].options.body),{action:'OBLIGATION_STATUS',input:{trainingId:activity.id,version:1,minimumScore:4}});
 await assert.rejects(h.source.completion({activity:{...activity,score:5,completed:true}}),{code:'COMM_INVALID_ACTIVITY'});
 await assert.rejects(h.source.completion({activity:{...activity,id:'https://evil.invalid'}}),{code:'COMM_INVALID_ACTIVITY'});
});
test('foreign provider identity and wrong Firebase project are rejected before source request',async()=>{
 for(const h of [remote({googleUid:'foreign'}),remote({authorization:token('sahmt-17a16')}),remote({authorization:token('sahmt-gestao-5ae66','foreign')})]){
  await assert.rejects(h.source.completion({activity}),{code:'COMM_SOURCE_IDENTITY_MISMATCH'});assert.ok(h.calls.length<=1);
 }
});
test('survey source uses FA token, filters answer payloads, and never accepts a supplied URL',async()=>{
 const h=remote({result:{completed:true,answers:{private:true}}});
 assert.deepEqual(await h.source.completion({activity:{kind:'SURVEY',id:'climate',title:'Climate',cycle:'2026'}}),{completed:true});
 assert.match(h.calls.at(-1).url,/sahmt-fe-surveys\.anestesiahmtforms5/);
 await assert.rejects(h.source.catalog({kind:'https://evil.invalid'}),{code:'COMM_INVALID_ACTIVITY'});
});
test('professional activity uses its FC endpoint and is selectable when FE is unavailable',async()=>{
 const calls=[];
 const professional={kind:'SURVEY',id:'professional',title:'Cadastro Profissional - SAHMT',cycle:'2026'};
 const source=createActivitySource({actor,headers:{'X-SAHMT-FA-Authorization':token('sahmt-17a16'),'X-SAHMT-FC-Authorization':token('indicadores---sahmt')},fetchImpl:async(url,options)=>{
  calls.push(url);
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
  if(url.includes('sahmt-fe-surveys'))return Response.json({}, {status:503});
  if(url.includes('sahmt-functional-auth-fk'))return Response.json({code:'FK_EVALUATION_CONVOCATION_CATALOG',items:[]});
  assert.equal(url,'https://sahmt-fc-integration.anestesiahmtforms3.workers.dev/v1/professional-registration');
  const {action,input}=JSON.parse(options.body);
  if(action==='OBLIGATION_CATALOG')return Response.json({items:[professional]});
  assert.deepEqual(input,{survey:'professional',cycle:'2026'});
  return Response.json({completed:true});
 }});
 assert.deepEqual(await source.catalog({kind:'SURVEY'}),{items:[professional],unavailableSources:['SURVEY','VACCINATION']});
 assert.deepEqual(await source.catalog({kind:'SURVEY',activityId:'professional'}),{items:[professional]});
 assert.deepEqual(await source.completion({activity:professional}),{completed:true});
 assert.equal(calls.filter(url=>url.includes('accounts:lookup')).length,2);
});
test('autoavaliação usa a rodada vigente e encaminha só o token FA e metadados ao Funcional',async()=>{
 const survey={kind:'SURVEY',id:'functional-self-evaluation',title:'Autoavaliação do Desempenho Funcional',cycle:'a'.repeat(32)};
 const recipient={uid:'person',email:'person@example.invalid'};
 const endpoint='https://sahmt-functional-auth-fk.sahmt-v2.workers.dev/v1/functional/evaluation';
 const authorization=token('sahmt-17a16');
 const operations=[];
 const source=createActivitySource({actor,headers:{'X-SAHMT-FA-Authorization':authorization},fetchImpl:async(url,options)=>{
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
  assert.equal(url,endpoint);
  const {faIdToken,input}=JSON.parse(options.body);
  assert.equal(faIdToken,authorization.slice(7));
  assert.equal(options.headers.Authorization,undefined);
  operations.push(input);
  const code='FK_EVALUATION_'+input.operation;
  if(input.operation==='CONVOCATION_CATALOG')return Response.json({code,items:[survey]});
  if(input.operation==='CONVOCATION_ELIGIBILITY')return Response.json({code,eligibleUids:[recipient.uid],excluded:[]});
  return Response.json({code,completed:true,completedAt:42});
 }});
 assert.deepEqual(await source.catalog({kind:'SURVEY',activityId:survey.id}),{items:[survey]});
 assert.deepEqual(await source.eligibility({activity:survey,recipients:[recipient]}),{eligibleUids:[recipient.uid],excluded:[]});
 assert.deepEqual(await source.completion({activity:survey}),{completed:true,completedAt:42});
 assert.deepEqual(operations,[{operation:'CONVOCATION_CATALOG'},{operation:'CONVOCATION_ELIGIBILITY',campaign:survey.cycle,recipients:[recipient]},
  {operation:'CONVOCATION_STATUS',campaign:survey.cycle}]);
});
test('the FC cutover verifies and forwards a native FC token for professional completion',async()=>{
 const calls=[];
 const professional={kind:'SURVEY',id:'professional',title:'Cadastro Profissional - SAHMT',cycle:'2026'};
 const authorization=token('indicadores---sahmt');
 const source=createActivitySource({actor,headers:{'X-SAHMT-FC-Authorization':authorization},
  fetchImpl:async (url,options)=>{
   calls.push({url,options});
   if(url.includes('accounts:lookup'))return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,
    providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
   return Response.json({completed:true});
  }});
 assert.deepEqual(await source.completion({activity:professional}),{completed:true});
 assert.equal(calls.at(-1).url,'https://sahmt-fc-integration.anestesiahmtforms3.workers.dev/v1/professional-registration');
 assert.equal(calls.at(-1).options.headers.Authorization,authorization);
});
test('training catalog forwards canonical folder metadata without adding arbitrary links',async()=>{
 const {minimumScore,...item}=activity;
 const h=remote({result:{items:[{...item,folderPath:['ROPs','Comunicação'],url:'https://example.invalid'}]}});
 assert.deepEqual(await h.source.catalog({kind:'TRAINING'}),{items:[{...item,folderPath:['ROPs','Comunicação']}]});
 const legacy=remote({result:{items:[item]}});
 assert.deepEqual(await legacy.source.catalog({kind:'TRAINING'}),{items:[item]});
});
test('eligibility uses bounded batches, preserves excluded IDs, and refuses incomplete source replies',async()=>{
 const calls=[],recipients=Array.from({length:17},(_,n)=>({uid:`ff-${n}`,email:`person${n}@example.invalid`,institutionalGroup:'team'}));
 const source=createActivitySource({actor,headers:{'X-SAHMT-FB-Authorization':token()},fetchImpl:async(url,options)=>{
  calls.push({url,options});
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
  const {input}=JSON.parse(options.body);assert.ok(input.recipients.length<=8);
  assert.ok(input.recipients.every(r=>Object.keys(r).sort().join(',')==='email,uid'));
  return Response.json({eligibleUids:input.recipients.map(r=>r.uid),excluded:[]});
 }});
 assert.deepEqual(await source.eligibility({activity,recipients}),{eligibleUids:recipients.map(r=>r.uid),excluded:[]});assert.equal(calls.length,4);
 const broken=remote({result:{eligibleUids:[],excluded:[]}});
 await assert.rejects(broken.source.eligibility({activity,recipients:recipients.slice(0,1)}),{code:'COMM_SOURCE_UNAVAILABLE'});
});
test('source rejects redirected, oversized and inconsistent completion evidence',async()=>{
 for(const result of [{completed:true,completedAt:1,score:6},{completed:true,completedAt:1,score:3},{completed:true,score:5}])await assert.rejects(remote({result}).source.completion({activity}),{code:'COMM_SOURCE_UNAVAILABLE'});
 const source=createActivitySource({actor,headers:{'X-SAHMT-FB-Authorization':token()},fetchImpl:async(url,options)=>{
  assert.equal(options.redirect,'manual');
  return new Response('x'.repeat(512*1024+1));
 }});
 await assert.rejects(source.completion({activity}),{code:'COMM_SOURCE_UNAVAILABLE'});
});
function trainingFixture(){
 const store=vaccinationMemoryStore();
 store.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true});
 store.seed('users','admin',{uid:'admin',email:'admin@example.invalid',active:true,access:true,role:'administrador_app'});
 store.seed('documentAccessEmails',identity.email,{id:identity.email,email:identity.email,active:true,groups:['GENERAL']});
 store.seed('htmlTrainingSettings','folders',{version:1,disabled:[]});
 store.seed('htmlTrainings',activity.id,{id:activity.id,title:activity.title,status:'PUBLISHED',version:1,maxScore:5,audienceGroup:'GENERAL',folderPath:['ROPs']});
 return {store,service:createHtmlTrainingService({store}),admin:{...identity,uid:'admin',email:'admin@example.invalid'}};
}
test('training restricted status is read-only, own-only and requires exact-version acknowledged completed sufficient attempt',async()=>{
 const h=trainingFixture();const input={trainingId:activity.id,version:1,minimumScore:4};
 const state={uid:identity.uid,trainingId:activity.id,attempts:[{trainingVersion:1,acknowledgedAt:10,completedAt:20,maxScore:5,score:4,answers:{secret:'answer'},suggestion:'private'}]};
 h.store.seed('htmlTrainingStates',`${activity.id}_${identity.uid}`,state);
 assert.deepEqual(await h.service.execute('OBLIGATION_STATUS',input,identity),{completed:true,completedAt:20,score:4});
 assert.deepEqual(await h.store.get('htmlTrainingStates',`${activity.id}_${identity.uid}`),state);
 assert.deepEqual(await h.store.list('htmlTrainingScores'),[]);
 await assert.rejects(h.service.execute('OBLIGATION_STATUS',{...input,subjectUid:'admin'},identity),{code:'INVALID_INPUT'});
 for(const patch of [{score:3},{trainingVersion:2},{acknowledgedAt:null},{completedAt:null}]){
  h.store.seed('htmlTrainingStates',`${activity.id}_${identity.uid}`,{...state,attempts:[{...state.attempts[0],...patch}]});
  assert.equal((await h.service.execute('OBLIGATION_STATUS',input,identity)).completed,false);
 }
 assert.deepEqual(await h.service.execute('OBLIGATION_STATUS',{...input,version:2},identity),{completed:false,unavailable:true,reason:'VERSION_CHANGED'});
 h.store.seed('htmlTrainingStates',`${activity.id}_${identity.uid}`,{...state,attempts:[{...state.attempts[0],score:2},{...state.attempts[0],score:3}]});
 assert.deepEqual(await h.service.execute('OBLIGATION_STATUS',input,identity),{completed:false,unavailable:true,reason:'ATTEMPT_LIMIT'});
});
test('training eligibility resolves source UID by email and uses document access, not institutional group',async()=>{
 const h=trainingFixture(),input={trainingId:activity.id,version:1,minimumScore:4,recipients:[{uid:actor.uid,email:actor.email}]};
 assert.deepEqual(await h.service.execute('OBLIGATION_ELIGIBILITY',input,h.admin),{eligibleUids:[actor.uid],excluded:[]});
 await assert.rejects(h.service.execute('OBLIGATION_CATALOG',{},identity),{code:'FORBIDDEN'});
 assert.deepEqual(await h.service.execute('OBLIGATION_CATALOG',{},h.admin),{items:[{kind:'TRAINING',id:activity.id,title:activity.title,version:1,maxScore:5,folderPath:['ROPs']}]});
 h.store.seed('documentAccessEmails',identity.email,{id:identity.email,email:identity.email,active:true,groups:['RESTRICTED']});
 assert.deepEqual(await h.service.execute('OBLIGATION_ELIGIBILITY',input,h.admin),{eligibleUids:[],excluded:[{uid:actor.uid,reason:'FORBIDDEN'}]});
 h.store.seed('htmlTrainingSettings','folders',{version:1,disabled:[JSON.stringify(['ROPs'])]});
 assert.deepEqual(await h.service.execute('OBLIGATION_CATALOG',{},h.admin),{items:[]});
});
test('published training follows the current operational parent folder',async()=>{
 const h=trainingFixture(),input={trainingId:activity.id,version:1,minimumScore:4,recipients:[{uid:actor.uid,email:actor.email}]};
 h.store.seed('runtimePolicy','folders',{schemaVersion:1,revision:1,disabled:['gestao']});
 assert.deepEqual(await h.service.execute('OBLIGATION_CATALOG',{},h.admin),{items:[]});
 assert.deepEqual(await h.service.execute('OBLIGATION_ELIGIBILITY',input,h.admin),{eligibleUids:[],excluded:[{uid:actor.uid,reason:'FOLDER_DISABLED'}]});
 h.store.seed('runtimePolicy','folders',{schemaVersion:1,revision:2,disabled:[]});
 assert.equal((await h.service.execute('OBLIGATION_CATALOG',{},h.admin)).items[0].id,activity.id);
 assert.deepEqual(await h.service.execute('OBLIGATION_ELIGIBILITY',input,h.admin),{eligibleUids:[actor.uid],excluded:[]});
});
test('the Funcional source reads exactly its folder policy by read-only request',async()=>{
 const seen=[];
 const policy=await readFunctionalConvocationPolicy(async()=> 'service-credential',async(url,options)=>{
  seen.push([url,options.method,options.headers.Authorization]);
  return Response.json({fields:{schemaVersion:{integerValue:'1'},revision:{integerValue:'11'},disabled:{arrayValue:{values:[]}}}});
 });
 assert.deepEqual(seen,[['https://firestore.googleapis.com/v1/projects/sahmt-funcional-fk/databases/(default)/documents/runtimePolicy/folders','GET','Bearer service-credential']]);
 assert.deepEqual(policy,{schemaVersion:1,revision:11,disabled:[]});
});
test('a survey opened only in Funcional is available for dispatch and response while the cycle is open',async()=>{
 const profiles=vaccinationMemoryStore(),responses=vaccinationMemoryStore();
 const admin={...identity,uid:'admin',email:'admin@example.invalid'};
 profiles.seed('users',admin.uid,{uid:admin.uid,email:admin.email,active:true,access:true,role:'administrador_app'});
 profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true});
 profiles.seed('userCategories',await institutionalAssignmentKey(identity.email),{schemaVersion:1,identityStatus:'LINKED',uid:identity.uid,email:identity.email,memberCategories:['EFETIVO']});
 responses.seed('climateCycles','2026',{status:'open'});
 const official={schemaVersion:1,revision:9,disabled:['consultas/pesquisas','consultas/epidemiologico']};
 let functional={schemaVersion:1,revision:2,disabled:['funcional/pesquisas-institucionais/estresse-fadiga','funcional/cadastro-epidemiologico']};
 const service=createSurveyService({profileStore:profiles,responseStore:responses,
  checkSurvey:folder=>assertConvocationFolderReadable(official,folder,async()=>functional)});
 const survey={survey:'climate',cycle:'2026'},recipients=[{uid:actor.uid,email:actor.email}];
 assert.deepEqual((await service.execute('OBLIGATION_CATALOG',{},admin)).items.map(item=>item.id),['climate']);
 assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',{...survey,recipients},admin),{eligibleUids:[actor.uid],excluded:[]});
 assert.deepEqual(await service.execute('BOOTSTRAP',survey,identity),{group:'team',alreadyResponded:false});
 functional={...functional,disabled:['funcional/pesquisas-institucionais']};
 assert.deepEqual(await service.execute('OBLIGATION_CATALOG',{},admin),{items:[]});
 await assert.rejects(service.execute('BOOTSTRAP',survey,identity),{code:'FOLDER_DISABLED'});
});
test('survey restricted completion recognizes existing participation when closed without reading answers or awarding points',async()=>{
 const profiles=vaccinationMemoryStore(),responses=vaccinationMemoryStore();
 profiles.seed('users',identity.uid,{uid:identity.uid,email:identity.email,active:true,access:true});
 profiles.seed('userCategories',await institutionalAssignmentKey(identity.email),{schemaVersion:1,identityStatus:'LINKED',uid:identity.uid,email:identity.email,memberCategories:['EFETIVO']});
 responses.seed('climateCycles','2026',{status:'closed'});
 responses.seed('surveyParticipation',`${identity.uid}_climate_2026`,{uid:identity.uid,survey:'climate',cycle:'2026',completed:true});
 const service=createSurveyService({profileStore:profiles,responseStore:responses,checkSurvey:async()=>{throw Object.assign(Error(),{code:'SURVEY_FOLDER_DISABLED',status:403});}});
 assert.deepEqual(await service.execute('OBLIGATION_STATUS',{survey:'climate',cycle:'2026'},identity),{completed:true});
 await assert.rejects(service.execute('OBLIGATION_STATUS',{survey:'climate',cycle:'2026',uid:'foreign'},identity),{code:'SURVEY_INVALID_INPUT'});
 assert.deepEqual(await responses.list('fePerformanceAwards'),[]);
});
test('survey eligibility uses source membership, distinguishes closed cycles, and recognizes prior completion',async()=>{
 const profiles=vaccinationMemoryStore(),responses=vaccinationMemoryStore();
 const admin={...identity,uid:'admin',email:'admin@example.invalid'};
 for(const [person,category] of [[admin,'EFETIVO'],[identity,'RESIDENTE_1']]){
  profiles.seed('users',person.uid,{uid:person.uid,email:person.email,active:true,access:true,...(person===admin?{role:'administrador_app'}:{})});
  profiles.seed('userCategories',await institutionalAssignmentKey(person.email),{schemaVersion:1,identityStatus:'LINKED',uid:person.uid,email:person.email,memberCategories:[category]});
 }
 responses.seed('climateCycles','2026',{status:'open'});
 const service=createSurveyService({profileStore:profiles,responseStore:responses});
 const input={survey:'climate',cycle:'2026',recipients:[{uid:actor.uid,email:actor.email}]};
 assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',input,admin),{eligibleUids:[actor.uid],excluded:[]});
 const unlinked={...input,recipients:[{uid:'other',email:'unlinked@example.invalid'}]};
 assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',unlinked,admin),{eligibleUids:[],excluded:[{uid:'other',reason:'SOURCE_MEMBER_UNAVAILABLE'}]});
 await assert.rejects(service.execute('OBLIGATION_CATALOG',{},identity),{code:'SURVEY_FORBIDDEN'});
 assert.deepEqual(await service.execute('OBLIGATION_CATALOG',{},admin),{items:[{kind:'SURVEY',id:'climate',title:'Pesquisa de Clima Organizacional',cycle:'2026'}]});
 profiles.seed('userCategories',await institutionalAssignmentKey(identity.email),{schemaVersion:1,identityStatus:'LINKED',uid:identity.uid,email:identity.email,memberCategories:['EFETIVO']});
 responses.seed('climateCycles','2026',{status:'closed'});
 assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',input,admin),{eligibleUids:[],excluded:[{uid:actor.uid,reason:'SURVEY_CYCLE_CLOSED'}]});
 responses.seed('surveyParticipation',`${identity.uid}_climate_2026`,{uid:identity.uid,survey:'climate',cycle:'2026',completed:true});
 assert.deepEqual(await service.execute('OBLIGATION_ELIGIBILITY',input,admin),{eligibleUids:[actor.uid],excluded:[]});
});
test('restricted source adapter binds and forwards source credentials inside workerd',{timeout:60000},async()=>{
 const authorization=token();
 const bundle=await build({stdin:{contents:`import {createActivitySource} from './worker-communication/activity-source.js';
 export default {async fetch(request){return Response.json(await createActivitySource({actor:${JSON.stringify(actor)},headers:{'X-SAHMT-FB-Authorization':request.headers.get('Authorization')}}).completion({activity:${JSON.stringify(activity)}}));}};`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['node:*']});
 const calls=[];
 const mf=new Miniflare(convertV4MiniflareOptions({name:'activity-source',modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-10-13',compatibilityFlags:['nodejs_compat'],outboundService:async request=>{
  calls.push(request.url);
  if(new URL(request.url).hostname==='identitytoolkit.googleapis.com')return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
  assert.equal(request.url,'https://sahmt-html-training.anestesiahmtforms2.workers.dev/v1/training');
  assert.equal(request.headers.get('Authorization'),authorization);
  assert.deepEqual(await request.json(),{action:'OBLIGATION_STATUS',input:{trainingId:activity.id,version:1,minimumScore:4}});
  return Response.json({completed:true,completedAt:20,score:4});
 }}));
 try{const response=await mf.dispatchFetch('https://synthetic.invalid/',{headers:{Authorization:authorization}});assert.equal(response.status,200);assert.deepEqual(await response.json(),{completed:true,completedAt:20,score:4});assert.equal(calls.length,2);}
 finally{await mf.dispose();}
});

test('the combined FE catalog exposes vaccination and uses Biossegurança to verify completion',async()=>{
 const item={kind:'SURVEY',id:'vaccination',title:'Meu Histórico Vacinal',cycle:'2026'},calls=[];
 const authorization=token('sahmt-17a16');
 const source=createActivitySource({actor,headers:{'X-SAHMT-FA-Authorization':authorization},fetchImpl:async(url,options)=>{
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:identity.uid,email:actor.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:actor.googleUid}]}]});
  assert.equal(options.headers.Authorization,authorization);
  const request=JSON.parse(options.body);
  calls.push(request);
  if(request.action==='OBLIGATION_CATALOG'){
   assert.equal(new URL(url).pathname,'/v1/institutional-surveys');
   return Response.json({items:[item,{kind:'SURVEY',id:'epidemiological',title:'Cadastro Epidemiológico SAHMT',cycle:'2026'}]});
  }
  assert.equal(new URL(url).pathname,'/v1/biosafety');
  return Response.json({completed:true,completedAt:123});
 }});
 assert.deepEqual(await source.catalog({kind:'SURVEY',activityId:'vaccination'}),{items:[item]});
 assert.deepEqual(await source.completion({activity:item}),{completed:true,completedAt:123});
 assert.deepEqual(calls,[
  {action:'OBLIGATION_CATALOG',input:{includeVaccination:true}},
  {action:'OBLIGATION_STATUS',input:{kind:'vaccination',payload:{survey:'vaccination',cycle:'2026'}}}
 ]);
});
