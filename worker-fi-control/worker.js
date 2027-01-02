import {operationalReport,closeOperationalMonth} from './operational-month.js';
import {trainingAlerts} from './training-alerts.js';
import {publishRanking,frozenRanking} from './frozen-ranking.js';
import {settleGra} from './gra-due.js';
import {publicationSync} from './fd-publication.js';
import {createActivitySource} from '../communication/activity-source.js';
import {isPhaseOne} from '../communication/phase-one.js';
import {ledger,historyResponse} from './receipt-ledger.js';
import {monthlyPendingWindow} from '../worker-fi-control/monthly-pending-penalties.js';
import {safetyCollections} from './rop-safety-sources.js';
import {checklistPending} from './ane-checklist.js';
import {graActions,graRequest} from './gra.js';
import {readPolicy,changeParticipation} from './participation.js';
import {functionalOnly,participationBlocked,canSeeActivityScore} from '../src/activity-eligibility.js';
import {planningActions} from './indicator-planning.js';
import {manageBank} from './ane-bank.js';
import {advise} from './luna.js';
import {createAiBudget,createGraBudget} from './fi-ai-budget.js';
import {homeHighlight} from './weekly-highlight.js';
import {createSatisfaction,satisfactionActions,satisfactionCollections} from './satisfaction.js';
import {createQuiz,quizActions} from './quiz.js';
import {advisorControl} from './ane-usage.js';
import {activityStore,readActivity} from './activity-reading.js';
import {createFiFolderReader} from './folders.js';
import {createFolderPolicyStore} from '../worker-folder-policy/worker.js';
import {inspectFolderPublication,publishFolderAvailability} from '../worker-folder-policy/publication.js';
import {createServiceTokenProvider} from '../worker-fa-performance/service-token.js';
import {boundedJson} from '../worker-operational-domain/identity.js';
import {createFiStore,FI_PROJECTS,fiError} from './store.js';
import {createFiActorVerifier,createFiServiceToken,lookupVerifiedFaGoogleAccount} from './identity.js';
import {createFiAdminService} from './admin.js';
import {createFiSearch} from './search.js';
import {createOpenAIProvider} from './ai-provider.js';
import {createFiSourceProvider,SOURCE_COLLECTIONS} from './sources.js';
import {createFiReadBudget,createFiRequestQuota} from './read-budget.js';
import {parseScheduleQuestion} from './personal-schedule.js';
import {catalogIndexId,getFiCatalogueOnDemand} from './catalog-index.js';
import {canReviewGraContributions,contributionCollections,createFiContributionReader,createGraContributionReviewer} from './contributions.js';
import {createFinalActionAcknowledgements} from './final-action-acknowledgements.js';
import {analysisActionSources,createAnalysisActions} from './analysis-actions.js';
import {createManagementTaskApproval,managementTaskActions,managementTaskCollections} from './management-task-approval.js';
const origin='https://anestesiahmtforms.github.io';
const isAdmin=actor=>actor.profile?.role==='administrador_app'||actor.profile?.permissions?.admin===true;
// Separate mailbox for a private test. Never include it in the shared birthday feed.
export async function privateTeamCard(store,viewer,now,mode){
 if(mode!=='team'||!viewer?.uid||!isAdmin(viewer))return {card:null,birthday:null};
 async function load(key,kind,templateId){
  const item=await store.get('fiControlConfig',key);
  if(item?.uid!==viewer.uid||item.mode!=='team'||item.kind!==kind||
     !Number.isSafeInteger(item.expiresAt)||item.expiresAt<=now||!Number.isSafeInteger(item.sentAt)||item.sentAt>now)return null;
  const {cardId:id,title,message,name}=item;
  return {id,title,message,names:[name],templateId};
 }
 const [card,birthday]=await Promise.all([load('privateTeamPraise','PRIDE','pride-colors'),load('privateTeamBirthday','BIRTHDAY','birthday-blue')]);
 return {card,birthday};
}
const publicControlActions=new Set(['advisor.trainings','advisor.checklist','advisor.tip','search','service.status']);
// This optional request scope can only remove authority from a verified account.
// Explicit opt-in keeps newly added and delegated operations out of team mode.
const teamActions=new Set(['advisor.trainings','advisor.checklist','advisor.tip','gra.pending','gra.folders','gra.status','gra.open','gra.vote','gra.ack','gra.regularize','indicator.weekly','cards.private','participation.read','service.status','actions.finalList','actions.acknowledge',
 'activity.read','obligation.list','obligation.check','quiz.offer','quiz.start','quiz.answer','quiz.feedback',
 'satisfaction.open','satisfaction.quarter.list','satisfaction.phaseStatus',
 'satisfaction.answer','satisfaction.ack','satisfaction.comment']);
function participantActor(actor,action,pilot){
 if(pilot||!teamActions.has(action))throw fiError('FI_FORBIDDEN',403);
 if(!actor)return actor; // Empty quiz offer after authentication.
 return {...actor,participantOnly:true,profile:{...actor.profile,role:'',permissions:{}}};
}
const pilotActions=new Set(['search','service.status']);
const adminReadActions=new Set(['people.list','admin.users.list','admin.categories.list','admin.features.get','updates.users','updates.read']);
const contributionActions=new Set(['contributions.access','contributions.list','contributions.review']);
const analysisActions=new Set(['actions.access','actions.list','actions.people','actions.update']);
const finalActions=new Set(['actions.finalList','actions.acknowledge']);
export const pilotAccess=(actor,settings,action,now=Date.now())=>isAdmin(actor)&&pilotActions.has(action)&&
 settings?.schemaVersion===1&&settings.uid===actor.uid&&Number.isSafeInteger(settings.expiresAt)&&settings.expiresAt>now;
const searchReadPlan=Object.fromEntries(Object.entries({FA:4,FB:650,FJ:430,FH:210,FG:420,FF:105}).map(([alias,limit])=>[FI_PROJECTS[alias],limit]));
function boundedFetch(fetchImpl){
 let calls=0,reserved=0;
 const send=(url,options)=>{
  if(calls>=48-reserved)throw fiError('FI_EXTERNAL_REQUEST_LIMIT',429);
  calls++;
  return fetchImpl(url,options);
 };
 send.remaining=()=>48-reserved-calls;
 send.reserve=count=>{reserved=count;};
 return send;
}
function runtime(env,fetchImpl=fetch,ranking=false,wait){
 let credentials;try{credentials=JSON.parse(env.FI_SERVICE_ACCOUNT_JSON||'null');}catch{throw fiError('FI_CONFIG_REQUIRED');}
 const getAccessToken=createFiServiceToken({credentials,fetchImpl,ranking,control:!ranking});
 const store=createFiStore({projectId:FI_PROJECTS.FI,getAccessToken,fetchImpl});
 const sources=readBudget=>Object.fromEntries(Object.entries(SOURCE_COLLECTIONS).map(([alias,allowedCollections])=>[alias,createFiStore({projectId:FI_PROJECTS[alias],allowedCollections,getAccessToken,fetchImpl,readOnly:true,readBudget})]));
 const projections={FA:createFiStore({projectId:FI_PROJECTS.FA,getAccessToken,fetchImpl,allowedCollections:['users','appConfig','accessRequests']}),FJ:createFiStore({projectId:FI_PROJECTS.FJ,getAccessToken,fetchImpl,allowedCollections:['contacts','eventMembers']})};
 let authToken;
 const lookupAccount=address=>lookupVerifiedFaGoogleAccount(address,{
  getAccessToken:authToken??=createFiServiceToken({credentials,fetchImpl,scope:'https://www.googleapis.com/auth/identitytoolkit'}),fetchImpl
 });
 const contributionSources=Object.fromEntries(Object.entries(contributionCollections).map(([alias,allowedCollections])=>[alias,
  createFiStore({projectId:FI_PROJECTS[alias],allowedCollections,getAccessToken,fetchImpl,readOnly:true})]));
 const contributionScores=createFiStore({projectId:FI_PROJECTS.FK,allowedCollections:['functionalContributionScores','functionalContributionTotals'],getAccessToken,fetchImpl});
 const analysisSources=createFiStore({projectId:FI_PROJECTS.FC,allowedCollections:[...analysisActionSources,'users','occurrenceGraGrants','occurrenceDescriptionGrants','qmentumAccess','runtimePolicy'],getAccessToken,fetchImpl,readOnly:true});
 const participantGroups=createFiStore({projectId:FI_PROJECTS.FA,allowedCollections:['userCategories'],getAccessToken,fetchImpl,readOnly:true});
 const analysisScores=createFiStore({projectId:FI_PROJECTS.FK,allowedCollections:['functionalPerformanceRuntime','functionalScoringRules','functionalAnalysisActions','functionalFinalActionIndex','functionalContributionScores','functionalContributionTotals'],getAccessToken,fetchImpl});
 const quiz=createQuiz({
  fk:createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,allowedCollections:['functionalQuiz','functionalQuizProgress','functionalQuizDraws','runtimePolicy','functionalPerformanceRuntime','functionalScoringRules','functionalContributionScores','functionalContributionTotals']}),
  fb:createFiStore({projectId:FI_PROJECTS.FB,getAccessToken,fetchImpl,readOnly:true,allowedCollections:['managementAreas','users','runtimePolicy','htmlTrainingSettings','htmlTrainings','htmlTrainingVersions','documentAccessEmails']}),
  people:participantGroups
 });
 const managementTasks=createFiStore({projectId:FI_PROJECTS.FB,allowedCollections:managementTaskCollections,getAccessToken,fetchImpl,readOnly:true});
 const trainingPolicy=createFiStore({projectId:FI_PROJECTS.FB,getAccessToken,fetchImpl,allowedCollections:['htmlTrainingSettings'],readOnly:true});
 const policyStore=createFiStore({projectId:FI_PROJECTS.FA,getAccessToken,fetchImpl,allowedCollections:['runtimePolicy'],readOnly:true});
 const folders=(administrator=false)=>createFiFolderReader({administrator,readPolicy:()=>policyStore.get('runtimePolicy','folders'),readTrainingPolicy:()=>trainingPolicy.get('htmlTrainingSettings','folders')});
 const safetyReads={
  gra:createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,readOnly:true,allowedCollections:['functionalGraCycles','functionalGraDrafts','functionalSatisfaction']}),
  fb:createFiStore({projectId:FI_PROJECTS.FB,getAccessToken,fetchImpl,readOnly:true,allowedCollections:['actionPlans','actionPlanItems']})
 };
 const safetyFc=createFiStore({projectId:FI_PROJECTS.FC,getAccessToken,fetchImpl,readOnly:true,allowedCollections:safetyCollections});
 const fd=createFiStore({projectId:FI_PROJECTS.FD,getAccessToken,readOnly:true,
  allowedCollections:['publishedIndicatorReports'],fetchImpl:(url,init)=>fetchImpl(url,{...init,signal:AbortSignal.timeout(2500)})});
 const syncReport=publicationSync(env,fetchImpl,wait);
 const reportStore=()=>({...createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,allowedCollections:satisfactionCollections}),syncReport});
 const satisfaction=createSatisfaction({fd,safetyFc,safetyReads,
  fk:reportStore(),
  people:projections.FA,assignments:participantGroups,guard:folders(false)
 });
 const satisfactionFor=administrator=>administrator?satisfactionService(true):satisfaction;
 function satisfactionService(administrator){
  return createSatisfaction({fd,safetyFc,safetyReads,fk:reportStore(),
   people:projections.FA,assignments:participantGroups,guard:folders(administrator)});
 }
 const participationDb=createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,
   allowedCollections:['runtimePolicy','functionalPerformance','functionalPerformanceDetails','functionalActivityDetails','functionalPerformanceRuntime','functionalContributionTotals']});
 const weekly=(now,lessons)=>homeHighlight(createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,
  allowedCollections:[...satisfactionCollections,'functionalQuiz'],readOnly:true}),now,lessons);
 const graReports=createFiStore({projectId:FI_PROJECTS.FC,allowedCollections:['occurrenceReports'],getAccessToken,fetchImpl,readOnly:true});
 const graParticipationSource=createFiStore({projectId:FI_PROJECTS.FC,allowedCollections:['occurrenceFollowups'],getAccessToken,fetchImpl,readOnly:true});
 const checkSource=(projectId,allowedCollections)=>createFiStore({projectId,getAccessToken,fetchImpl,allowedCollections,readOnly:true});
 return {checkFg:checkSource(FI_PROJECTS.FG,['users','fgScoringPublic','checklistSignatureRequests','checklistSignatures']),
 trainingAlertsDb:createFiStore({projectId:FI_PROJECTS.FB,getAccessToken,fetchImpl,readOnly:true,allowedCollections:['users','runtimePolicy','documentAccessEmails','htmlTrainingSettings','htmlTrainings','htmlTrainingStates']}),
 checkFj:checkSource(FI_PROJECTS.FJ,['users','scheduleDays','vacations']),graParticipationSource,graReports,graStore:createFiStore({projectId:FI_PROJECTS.FK,getAccessToken,fetchImpl,allowedCollections:['runtimePolicy','functionalGraDrafts','functionalGraLinks','functionalGraCycles','functionalContributionScores','functionalContributionTotals']}),weekly,participationDb,store,quiz,satisfaction,satisfactionFor,sources,projections,folders,contributionSources,contributionScores,analysisSources,analysisScores,participantGroups,managementTasks,lookupAccount,receipts:()=>ledger(getAccessToken,fetchImpl),activity:activityStore(fetchImpl,getAccessToken)};
}
function folderPublisher(env,fetchImpl){
 const credentials=JSON.parse(env.FOLDER_POLICY_SERVICE_ACCOUNT_JSON||'null');
    return createFolderPolicyStore({getAccessToken:createServiceTokenProvider({credentials,fetchImpl:fetchImpl}),fetchImpl:fetchImpl});
}
export function createFiControlWorker({verifyActor,buildServices,buildFolderPublisher=folderPublisher,fetchImpl=fetch}={}){
 const createServices=buildServices||(async(env,rt,requestFetch,pilot,actor)=>{
  const settings=await rt.store.get('fiControlConfig','runtime');if(settings?.enabled!==true)throw fiError('FI_NOT_READY');
  const modelProvider=createOpenAIProvider({apiKey:env.FI_AI_ENABLED==='true'||pilot?env.OPENAI_API_KEY:undefined,fetchImpl:requestFetch});
  const guard=rt.folders(isAdmin(actor));
  const admin=createFiAdminService({store:rt.store,projections:rt.projections,lookupAccount:rt.lookupAccount});
  const quota=createFiRequestQuota({store:rt.store});
  const readBudget=createFiReadBudget({store:rt.store,projectLimits:{[FI_PROJECTS.FB]:14000}});
  async function boundedSearch(actor,input){
   const {query,continuation}=input;
   if(typeof query!=='string'||query.length>1000||!query.trim())throw fiError('FI_INPUT_INVALID',400);
   // Worst-case source costs including identity, membership and contact lookups.
   const costs={FJ:8,FH:4,FG:6,FF:2},order=Object.keys(costs);
   if(continuation&&!order.includes(continuation.from))throw fiError('FI_INPUT_INVALID',400);
   const issue=await quota.consume(actor.uid,query,continuation);
   const question=parseScheduleQuestion(input.query);
   if(question){
    // One FJ profile query, one contact query and one date-specific read.
    const lease=await readBudget.open({[FI_PROJECTS.FJ]:question.status==='lookup'?7:3});
    try{
     const schedule=await createFiSourceProvider({stores:guard.wrap(rt.sources(lease))}).personalSchedule(actor,question);
     return {results:[],coverage:[],schedule};
    }finally{await lease.finish().catch(()=>{});}
   }
   const remaining=continuation?order.slice(order.indexOf(continuation.from)):null;
   const plan=remaining?Object.fromEntries(remaining.map(key=>[FI_PROJECTS[key],searchReadPlan[FI_PROJECTS[key]]])):searchReadPlan;
   const lease=await readBudget.open(plan);
   // Preserve three calls for settling the read budget and two for permission checks.
   requestFetch.reserve(5);
   try{
    const stores=guard.wrap(rt.sources(lease));
    const indexStore={onDemand:true,async get(collection,id){
     await guard.checkHtmlLibrary();
     if(collection!=='fiSearchRecords'||id!==catalogIndexId)return rt.store.get(collection,id);
     return getFiCatalogueOnDemand({source:stores.FB,target:rt.store,verifyPolicy:()=>guard.recheck()});
    }};
    let deferred;
    const includeSource=key=>{
     if(remaining)return remaining.includes(key);
     if(key==='FB')return true;
     if(!deferred&&requestFetch.remaining()<costs[key])deferred=key;
     return !deferred;
    };
    const sourceProvider=createFiSourceProvider({stores,indexStore,includeSource});
    const result=await createFiSearch({sourceProvider,includeRank:true})(actor,input);
    if(deferred){
     result.continuation=await issue(deferred);
     result.coverage.push({source:'FI',status:'UNAVAILABLE',deferred:true});
    }
    return result;
   }finally{requestFetch.reserve(2);await lease.finish().catch(()=>{});requestFetch.reserve(0);}
  }
  return {async dispatch(actor,action,input,receivedAt,quizWindow,client={}){
   if(action==='advisor.control'||action==='advisor.bank'){
    if(!isAdmin(actor)||actor.participantOnly||pilot)throw fiError('FI_FORBIDDEN',403);
    if(action==='advisor.bank')return manageBank(rt.store,input);
    return advisorControl(rt.store,input);
   }
   if(action==='advisor.trainings'){
    if(!actor.uid||Object.keys(input).length||pilot)throw fiError('FI_INPUT_INVALID',400);
    const guard=rt.folders(false);
    await guard.assertOpen('assessor');
    await guard.assertOpen('gestao/area-gestao-de-documentos');
    return trainingAlerts(actor,rt.trainingAlertsDb);
   }
   if(action==='advisor.checklist'){
    if(!actor.uid||Object.keys(input).length||pilot)throw fiError('FI_INPUT_INVALID',400);
    const checkGuard=rt.folders(false);
    await checkGuard.assertOpen('assessor');
    return checklistPending({actor,fg:rt.checkFg,fj:rt.checkFj,guard:checkGuard,now:receivedAt});
   }
   if(action==='advisor.tip')return advise({actor,input,guard:rt.folders(false),model:modelProvider,store:rt.store,
    enabled:settings.advisorGeneration!==false,signal:client.signal,wait:client.wait,
    budget:createAiBudget({store:rt.store,now:Date.now,config:settings,advisor:true})});
   if(graActions.has(action))return graRequest({directory:rt.projections?.FA,source:rt.graParticipationSource,activity:rt.activity,graReports:rt.graReports,fc:rt.contributionSources.FC,fk:rt.graStore,guard,actor,action,input,ai:{model:modelProvider,budget:createGraBudget({store:rt.store,now:Date.now,config:settings,admin:isAdmin(actor)&&!actor.participantOnly})}});
   if(satisfactionActions.has(action)||planningActions.includes(action))return (rt.satisfactionFor?rt.satisfactionFor(isAdmin(actor)):rt.satisfaction)(actor,action,input,
     (action==='satisfaction.plan.review'||action==='satisfaction.collection'||action==='satisfaction.quarter.draft'||action==='satisfaction.closePhase'||action==='satisfaction.retryAnalysis')?{model:modelProvider,budget:createAiBudget({store:rt.store,now:Date.now,config:settings})}:undefined);
   if(quizActions.has(action))return rt.quiz(actor,action,input,receivedAt,quizWindow);
   if(action==='search'){
    await guard.start();
    const result=await boundedSearch(actor,input);
    await guard.recheck();
    return result;
   }
   if(action==='service.status')return {station:'FI',purpose:'ADMINISTRATIVE_CONTROL_AND_AI',aiEnabled:modelProvider.enabled,monthlyEnabled:false,pilot:!!pilot,...(isAdmin(actor)?{folderManagement:!pilot&&env.FI_FOLDER_MANAGEMENT_ENABLED==='true'}:{} )};
   if(contributionActions.has(action)){
    const fc=rt.contributionSources.FC,fk=rt.contributionScores;
    if(action==='contributions.access'){
     if(Object.keys(input).length)throw fiError('FI_INPUT_INVALID',400);
     return {gra:await canReviewGraContributions(actor,fc)};
    }
    if(action==='contributions.review')return createGraContributionReviewer({fc,fk})(actor,input);
    if(actor.email==='wx2064@gmail.com'&&!isAdmin(actor))throw fiError('FI_FORBIDDEN',403);
    const page=await createFiContributionReader({stores:rt.contributionSources,people:rt.projections.FA,fk})(actor,input);
    if(!page.items?.length||!rt.participationDb)return page;
    const policy=await readPolicy(rt.participationDb);
    return {...page,items:page.items.filter(item=>!functionalOnly(item.uid,policy)&&canSeeActivityScore(item.uid,actor.uid))};
   }
   if(finalActions.has(action))return createFinalActionAcknowledgements({fc:rt.analysisSources,fk:rt.analysisScores,people:rt.participantGroups})(actor,action,input);
   if(analysisActions.has(action)){
    const review=createAnalysisActions({fc:rt.analysisSources,fk:rt.analysisScores,people:rt.projections.FA});
    const result=await review(actor,isAdmin(actor),action,input);
    if(action==='actions.access'&&!result.authorized){
     const tasks=createManagementTaskApproval({fb:rt.managementTasks,fk:rt.analysisScores,people:rt.projections.FA});
     return {authorized:await tasks.authorized(actor),gra:false};
    }
    return result;
   }
   if(managementTaskActions.has(action)){
    const tasks=createManagementTaskApproval({fb:rt.managementTasks,fk:rt.analysisScores,people:rt.projections.FA});
    return tasks[action==='managementTask.list'?'list':'approve'](actor,input);
   }
   if(!adminReadActions.has(action)&&settings.adminWritesEnabled!==true)throw fiError('FI_ADMIN_CUTOVER_PENDING');
   if(action.startsWith('people.'))await guard.assertOpen('operacao/pessoas');
   const result=await admin.execute({actor,action,input});
   if(action.startsWith('people.'))await guard.recheck();
   return result;
  }};
 });
 return {async scheduled(event,env){
  if(event.cron==='17 * * * *'&&env.FI_CONTROL_ENABLED==='true'){
   return Promise.all([settleGra(runtime(env,boundedFetch(fetchImpl)),event.scheduledTime),closeOperationalMonth(event,env,fetchImpl)]);
  }
  const window=monthlyPendingWindow(event.scheduledTime);
  if(!window||env.FI_CONTROL_ENABLED!=='true')return;
  const rt=runtime(env,boundedFetch(fetchImpl));
  await rt.receipts().close(window,await readPolicy(rt.participationDb));
 },async fetch(request,env,ctx){
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',Vary:'Origin'},json=(data,status=200)=>Response.json(data,{status,headers});
  const url=new URL(request.url);
  if(url.pathname==='/internal/fixed-ranking'&&request.method==='POST'){
   if(env.FI_CONTROL_ENABLED!=='true'||!env.FK_PUBLICATION_KEY||request.headers.get('Authorization')!=='Bearer '+env.FK_PUBLICATION_KEY)
    return json({code:'FI_FORBIDDEN'},403);
   const minimum=Number(request.headers.get('X-FK-Cutoff'));
   if(!Number.isSafeInteger(minimum)||minimum<=0||minimum>Date.now()+60000)return json({code:'FI_INPUT_INVALID'},400);
   try{return json(await publishRanking(runtime(env,boundedFetch(fetchImpl)),{minimum}));}
   catch(error){return json({code:error.code||'FK_PUBLICATION_FAILED'},503);}
  }
  if(url.pathname==='/internal/message-receipt'&&request.method==='POST'){
   if(env.FI_CONTROL_ENABLED!=='true'||!env.FF_BANNER_POLICY_KEY||request.headers.get('Authorization')!=='Bearer '+env.FF_BANNER_POLICY_KEY)return json({code:'FI_FORBIDDEN'},403);
   try{
    await runtime(env,boundedFetch(fetchImpl)).receipts().receive(request.headers.get('X-Message-Id'));
    return json({ok:true});
   }catch{return json({code:'FI_UNAVAILABLE'},503);}
  }
  // Compatibility for already installed clients with an FF-authenticated identity.
  if(url.pathname==='/internal/obligation-list'&&request.method==='POST'){
   const uid=request.headers.get('X-Recipient-Uid');
   if(env.FI_CONTROL_ENABLED!=='true'||!env.FF_BANNER_POLICY_KEY||request.headers.get('Authorization')!=='Bearer '+env.FF_BANNER_POLICY_KEY||!uid||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))return json({code:'FI_FORBIDDEN'},403);
   try{
    const rt=runtime(env,boundedFetch(fetchImpl));
    const profile=await rt.projections.FA.get('users',uid);
    if(!profile?.active||profile.access!==true||profile.uid!==uid||!profile.email)return json({code:'FI_FORBIDDEN'},403);
    return json(await rt.receipts().pending({uid,email:profile.email,scoredPolicy:await readPolicy(rt.participationDb)}));
   }catch{return json({code:'FI_UNAVAILABLE'},503);}
  }
  if(url.pathname==='/internal/obligation-policy'&&request.method==='POST'){
   if(![env.FF_BANNER_POLICY_KEY,env.FB_PARTICIPATION_KEY].some(key=>key&&request.headers.get('Authorization')==='Bearer '+key))
    return json({code:'FI_FORBIDDEN'},403);
   try{
    const members=await readPolicy(runtime(env,fetchImpl).participationDb);
    return json({members});
   }catch{return json({code:'FI_UNAVAILABLE'},503);}
  }
  if(url.pathname==='/health'&&request.method==='GET')return json({station:'FI',projectId:FI_PROJECTS.FI,purpose:'ADMINISTRATIVE_CONTROL_AND_AI',controlEnabled:env.FI_CONTROL_ENABLED==='true',quizEnabled:env.FI_QUIZ_ENABLED==='true'||env.FI_CONTROL_ENABLED==='true',aiEnabled:env.FI_AI_ENABLED==='true'&&!!env.OPENAI_API_KEY,monthlyEnabled:false,pilotEnabled:env.FI_PILOT_ENABLED==='true'});
  if(request.headers.get('Origin')!==origin)return json({code:'FI_ORIGIN_DENIED'},403);
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Firebase-AppCheck, X-SAHMT-FB-Authorization, X-SAHMT-FC-Authorization'});
  if(url.pathname==='/v1/operational-month'){
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
   if(request.method!=='POST')return json({},405);
   return operationalReport(request,env,fetchImpl);
  }
  const pilotRoute=url.pathname==='/v1/pilot';
  if((!pilotRoute&&url.pathname!=='/v1/control')||url.search)return json({code:'FI_NOT_FOUND'},404);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Max-Age':'600'}});
  if(request.method!=='POST')return json({code:'FI_METHOD_DENIED'},405);
  try{
   if(!request.headers.get('Content-Type')?.startsWith('application/json'))throw fiError('FI_INPUT_INVALID',400);
   const upload=!pilotRoute&&request.headers.get('Content-Type')==='application/json; profile=quiz-import';
   const surveyFile=!pilotRoute&&request.headers.get('Content-Type')==='application/json; profile=survey-file';
   const bodyLimit=surveyFile?7000000:upload?610000:196608;
   if(Number(request.headers.get('Content-Length'))>bodyLimit)throw fiError('FI_BODY_LIMIT',413);
   if(pilotRoute&&(env.FI_PILOT_ENABLED!=='true'||env.FI_REQUIRE_APP_CHECK!=='true'))throw fiError('FI_NOT_READY');
   const requestFetch=boundedFetch(fetchImpl);
   const body=await boundedJson(request,bodyLimit),receivedAt=Date.now();
   if(surveyFile&&!(body?.action==='satisfaction.collection'&&body.input?.mode==='publish'||body?.action==='satisfaction.quarter.draft'&&body.input?.file||body?.action==='satisfaction.quarter.riskMap'))throw fiError('FI_INPUT_INVALID',400);
   if(upload&&(body?.action!=='quiz.import'||!body.input?.external))throw fiError('FI_INPUT_INVALID',400);
   if(!body||Array.isArray(body)||Object.keys(body).some(k=>!['action','input','accountMode'].includes(k))||
    (Object.hasOwn(body,'accountMode')&&body.accountMode!=='team')||typeof body.action!=='string'||!/^[a-z][A-Za-z0-9.]{0,80}$/.test(body.action)||!body.input||Array.isArray(body.input)||typeof body.input!=='object')throw fiError('FI_INPUT_INVALID',400);
   const quiz=!pilotRoute&&quizActions.has(body.action);
   if(!pilotRoute&&(quiz?env.FI_QUIZ_ENABLED!=='true'&&env.FI_CONTROL_ENABLED!=='true':env.FI_CONTROL_ENABLED!=='true'))throw fiError('FI_NOT_READY');
   const scoringCatalog=!pilotRoute&&body.action==='scoring.catalog';
   const obligation=!pilotRoute&&['obligation.list','obligation.check'].includes(body.action);
   const activity=!pilotRoute&&body.action==='activity.read';
   const rt=verifyActor&&buildServices?null:runtime(env,requestFetch,activity,ctx?.waitUntil?.bind(ctx));
   const satisfaction=!pilotRoute&&(graActions.has(body.action)||satisfactionActions.has(body.action)||planningActions.includes(body.action));
   const options=scoringCatalog||obligation||quiz||activity||satisfaction||body.action==='advisor.trainings'||body.action==='advisor.checklist'||body.action==='advisor.tip'||body.action==='indicator.weekly'||body.action==='cards.private'||body.action==='participation.read'?{participant:true,googleActor:true}:{participant:!pilotRoute&&finalActions.has(body.action)};
   let quizWindow;
   if(quiz && body.action==='quiz.offer' && rt) {
    if(Object.keys(body.input).length)throw fiError('QUIZ_INPUT_INVALID',400);
    options.shouldReadProfile=async()=>{
     quizWindow=await rt.quiz.window();
     return quizWindow && !quizWindow.stopped && quizWindow.until>Date.now();
    };
   }
   if(scoringCatalog||obligation&&body.action==='obligation.check')options.googleProviderId=true;
   if(activity&&rt)options.onVerified=rt.activity.prepare;
   const verified=await (verifyActor||createFiActorVerifier({store:rt.store,fetchImpl:requestFetch}))(request,env,options);
   const actor=body.accountMode==='team'?participantActor(verified,body.action,pilotRoute):verified;
   if(scoringCatalog){
    if(!actor||actor.participantOnly||!isAdmin(actor)||actor.email!=='wx2064@gmail.com'||!actor.googleUid)throw fiError('FI_FORBIDDEN',403);
    const {kind}=body.input;
    if(Object.keys(body.input).length!==1||!['TRAINING','SURVEY'].includes(kind))throw fiError('FI_INPUT_INVALID',400);
    const headers=new Headers(request.headers);
    headers.set('X-SAHMT-FA-Authorization',headers.get('Authorization'));
    headers.set('X-SAHMT-FA-AppCheck',headers.get('X-Firebase-AppCheck')||'');
    const catalog=createActivitySource({fetchImpl:requestFetch,headers,actor,
     phaseCatalog:()=>rt.satisfactionFor(true)(actor,'satisfaction.phaseCatalog',{})});
    return json(await catalog.catalog({kind}));
   }
   if(!pilotRoute&&body.action==='indicator.weekly'){
    const lessons=body.input.lessons===true;
    if(!actor?.uid||Object.keys(body.input).length!==(lessons?1:0))throw fiError('FI_FORBIDDEN',403);
    return json(await rt.weekly(receivedAt,lessons));
   }
   if(!pilotRoute&&body.action==='cards.private'){
    if(!actor?.participantOnly||!isAdmin(verified)||Object.keys(body.input).length)throw fiError('FI_FORBIDDEN',403);
    return json(await privateTeamCard(rt.store,verified,receivedAt,body.accountMode));
   }
   if(!pilotRoute&&body.action==='participation.change'){
    if(!actor||!isAdmin(actor))throw fiError('FI_FORBIDDEN',403);
    return json(await changeParticipation(rt.participationDb,rt.projections.FA,actor,body.input,Date.now,rt.store));
   }
   if(!pilotRoute&&body.action==='participation.read'){
    if(!actor)throw fiError('FI_FORBIDDEN',403);
    return json({members:await readPolicy(rt.participationDb)});
   }
   if(actor&&rt&&(obligation||activity||quiz||satisfaction||finalActions.has(body.action))){
    actor.scoredPolicy=await readPolicy(rt.participationDb);
    if(participationBlocked(actor.uid,actor.scoredPolicy)&&body.action==='actions.acknowledge')throw fiError('FI_FORBIDDEN',403);
   }
   if(obligation&&rt){
    const listing=body.action==='obligation.list',id=body.input.id;
    if(Object.keys(body.input).length!==(listing?0:1)||!listing&&(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id)))throw fiError('FI_INPUT_INVALID',400);
    const pending=await rt.receipts().pending(actor);
    if(listing)return json(pending);
    const item=pending.items.find(m=>m.id===id);
    // An omitted row is never proof of completion. Only FF can confirm a receipt.
    if(!item)return json({id,receiptRequired:true});
    let result;
    if(isPhaseOne(item.activity)){
     result=await rt.satisfactionFor(isAdmin(actor))(actor,'satisfaction.phaseStatus',{id:item.activity.id});
    }else{
     const headers=new Headers(request.headers);
     headers.set('X-SAHMT-FA-Authorization',headers.get('Authorization'));
     const source=createActivitySource({fetchImpl:requestFetch,headers,actor:{...actor,googleUid:verified.googleUid}});
     result=await source.completion(item);
    }
    if(typeof result?.completed!=='boolean')throw fiError('FI_SOURCE_UNAVAILABLE',503);
    return json(result.completed?{id,receiptRequired:true}:{id,completed:false,serverNow:Date.now(),unavailable:result.unavailable===true});
   }
   if(activity){
    if(body.input.fixed===true){
     const {fixed,...input}=body.input;
     return json(await readActivity(actor,input,rt.participantGroups,rt.activity,rt.projections.FA,frozenRanking));
    }
    if(body.input.history!==undefined){
     const directory=()=>readActivity(actor,{directory:true,group:body.input.group},rt.participantGroups,rt.activity,rt.projections.FA);
     return json(await historyResponse(actor,body.input,rt.receipts(),directory,rt.projections.FA));
    }
    try{return json(await readActivity(actor,body.input,rt.participantGroups,rt.activity,rt.projections.FA));}
    catch(error){
     if(error.status&&error.status!==503)throw error;
     const reason=/^[A-Z0-9_]{1,48}$/.test(error.code||'')?error.code:
       error instanceof TypeError?'TYPE':error instanceof ReferenceError?'REFERENCE':'INTERNAL';
     console.warn('FK_DIAG_'+reason);
     if(!body.input.subjectUid&&!body.input.directory)return json({code:'FK_ACTIVITY_RELOAD',group:body.input.group});
     throw error;
    }
   }
   if (!actor && options.shouldReadProfile) return json({state:'empty'});
   if(!quiz&&!satisfaction&&!publicControlActions.has(body.action)&&!contributionActions.has(body.action)&&!analysisActions.has(body.action)&&!finalActions.has(body.action)&&!managementTaskActions.has(body.action)&&!isAdmin(actor))throw fiError('FI_FORBIDDEN',403);
   if(body.action==='monthly.generate'||body.action==='monthly.list')throw fiError('FI_NOT_FOUND',404);
   let pilot;
   if(pilotRoute){
    pilot=await rt.store.get('fiControlConfig','pilot');
    if(!pilotAccess(actor,pilot,body.action))throw fiError('FI_FORBIDDEN',403);
   }
   if(['folders.inspect','folders.publish'].includes(body.action)){
    if(pilotRoute||!isAdmin(actor))throw fiError('FI_FORBIDDEN',403);
    if(env.FI_FOLDER_MANAGEMENT_ENABLED!=='true')throw fiError('FI_NOT_READY');
    const publisher=buildFolderPublisher(env,requestFetch);
    const store={...publisher,profile:async uid=>uid===actor.uid?{...actor.profile,uid}:null};
    if(body.action==='folders.inspect'){
     if(Object.keys(body.input).length)throw fiError('FI_INPUT_INVALID',400);
     return json(await inspectFolderPublication({store,actor:actor.uid}));
    }
    const result=await publishFolderAvailability({store,actor:actor.uid,data:body.input});
    return json(result,result.pending?202:200);
   }
   return json(await (await createServices(env,rt,requestFetch,pilot,actor)).dispatch(actor,body.action,body.input,receivedAt,quizWindow,{signal:request.signal,wait:ctx?.waitUntil?.bind(ctx)}));
  }catch(error){
   const code=/^[A-Z0-9_]{1,100}$/.test(error.code||error.message||'')?(error.code||error.message):'FI_UNAVAILABLE';
   const status=[400,401,403,404,409,413,429,503].includes(error.status)?error.status:code==='FORBIDDEN'?403:/INVALID|REQUIRED$/.test(code)?400:503;
   return json({code},status);
  }
 }};
}
export default createFiControlWorker();
