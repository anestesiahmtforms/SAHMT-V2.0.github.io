import {createServer} from 'vite';
import {validateYearEndChoices} from '../../src/year-end-schedule.js';
import {emptyYearEndTotals,changeYearEndTotals} from '../../src/year-end-schedule-totals.js';

export async function createYearEndStartupPreview({holdAuthentication=false,statusFailures=0,requireSecondaryConnect=false,homeModulesEnabled=false,activeGovernance=false,functionalEvaluation=false}={}){
 const base='/SAHMT-V2.0.github.io/',records=new Map(),held=[],requests=[];
 let hold=true,failSave=true,authHeld=holdAuthentication;const authWaiters=[];
 const stubs={
  'app-updates-targeted-firebase.js':'export async function recordAppInstallation(){}',
  'vacations-2027-client.js':`export async function callVacationsApi({uid,isCurrent,action}){
   if(!isCurrent())throw Error('VACATIONS_SESSION_CHANGED');
   if(action==='ACCESS')return {eligibleForConsultations:['team','shift-only','admin','mode-owner'].includes(uid)};
   if(action==='LOAD'&&uid==='mode-owner')return {isAdmin:true,ownSigla:'FR',siglas:['FR'],months:[],rules:{}};
   throw Error('UNEXPECTED_VACATION_ACTION');
  }`,
  'functional-access.js':`export async function getFunctionalAccess(){return {allowed:false};}export async function isEffectiveTeamMember(user){return ['team','shift-only','mode-owner'].includes(user.uid);}export async function readOwnInstitutionalGroup(user){return await isEffectiveTeamMember(user)?'team':null;}`,
  'firebase-app.js':'export const firebaseConfigured=true,app=null,appCheckReady=Promise.resolve(null);',
  'year-end-status-client.js':`export async function readYearEndBannerStatus({uid,isCurrent}){const r=await fetch('${base}__year-end-fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid,action:'banner'})});const data=await r.json();if(!r.ok)throw Object.assign(Error(data.code),{code:data.code});if(!isCurrent())throw Error('YEAR_END_SESSION_CHANGED');return {participation:{canParticipate:data.eligible},completed:data.completed};}`,
  'auth.js':`const uid=new URL(location.href).searchParams.get('account')||'team';
   window.fixtureFeReady=${!requireSecondaryConnect};
   const user={uid,email:uid==='mode-owner'?'wx2064@gmail.com':uid+'@example.invalid',emailVerified:true,displayName:'Pessoa de conferência',providerData:[{providerId:'google.com'}]};
   export function watchSession(fn){fn({status:'checking'});void fetch('${base}__auth-fixture').then(()=>fn({status:'signed-in',user,offline:false,profile:{uid,email:user.email,displayName:user.displayName,active:true,access:true,role:['admin','mode-owner'].includes(uid)?'administrador_app':uid==='resident'?'residente':uid==='substitute'?'substituto':'anestesiologista',permissions:{scheduleRead:true}}}));return()=>{};}
   export async function retryAuthenticatedProfile(){}export async function signInGoogle(){window.fixtureFeReady=true;}export async function signOutGlobal(){return true;}`,
  'data-lite.js':`export async function readAppFeatures(){return {occurrences:${homeModulesEnabled}};}export async function readSchedule(){return null;}export async function listActiveContacts(){return [];}export async function listVacationsForDate(){return [];}`,
  'data.js':`export async function syncQueuedOperations(){return {};}export async function listUnsentChecklistTransfers(){return [];}export async function flushOperationalSheetDelivery(){}export async function listModuleRecords(){return [];}export async function getAppFeatures(){return {occurrences:${homeModulesEnabled}};}`,
  'google-project-auth-runtime.js':'export async function maintainGoogleProjectSessions(){return {status:"ready"};}',
  'year-end-schedule-firebase.js':`export async function openYearEndScheduleRepository({uid,isCurrent,participantOnly}){
   if(!window.fixtureFeReady)throw Object.assign(Error('YEAR_END_AUTH_REQUIRED'),{code:'YEAR_END_AUTH_REQUIRED'});
   let access;
   const api=async(action,input)=>{if(!isCurrent())throw Error('YEAR_END_SESSION_CHANGED');const r=await fetch('${base}__year-end-fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid,action,input})});const result=await r.json();if(!r.ok)throw Object.assign(Error(result.code),{code:result.code});if(!isCurrent())throw Error('YEAR_END_SESSION_CHANGED');return result;};
   return {uid,open:async()=>{const p=await api('open');access={...p,isAdmin:!participantOnly&&p.isAdmin};return access;},readOwn:()=>api('read'),subscribe(callback,onError){let active=true;Promise.all([api('read'),api('totals'),access.isAdmin?api('rows'):Promise.resolve([])]).then(([own,totals,rows])=>{if(active)callback({own,totals,rows,fromCache:false});},e=>{if(active)onError(e);});return()=>{active=false;};},save:input=>api('save',input)};
  }`
 };
 if(functionalEvaluation)stubs['functional-client.js']=`export async function requestFunctionalEvaluation(){return {year:2026,firstYear:2026,selfEligible:true,tasks:[{kind:'self',campaign:'demo',name:'Pessoa de conferência',subjectUid:'team',group:'team'}]};}`;
 if(activeGovernance)stubs['operational-folder-runtime.js']=`export const operationalFolderPolicyEnabled=false,operationalFolderPolicy=()=>null,operationalFolderRouteAllowed=()=>true,operationalRouteActivityAllowed=()=>true,operationalContentAllowed=()=>true,operationalFolderState=()=>'active';export function watchOperationalFolderPolicy(){return()=>{}}export function setOperationalFolderSession(){}export function operationalFolderNotice(){return ''}export function assertOperationalContentAllowed(){return true}export function subscribeOperationalFolderPolicy(){return()=>{}}`;
 const plugin={name:'year-end-startup-preview',enforce:'pre',load(id){const match=id.replaceAll('\\','/').match(/\/src\/([^/?]+\.js)$/);if(match&&stubs[match[1]])return stubs[match[1]];},configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const path=req.url?.split('?')[0];
  if(path===base+'tests/year-end-startup.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module" src="'+base+'src/main.js"></script></html>');return;}
  if(path===base+'__auth-fixture'){if(authHeld)await new Promise(resolve=>authWaiters.push(resolve));res.setHeader('Content-Type','application/json');res.end('{}');return;}
  if(path!==base+'__year-end-fixture')return next();
  res.setHeader('Content-Type','application/json');
  try{
   let body='';for await(const chunk of req){body+=chunk;if(body.length>2000)throw Error('TOO_LARGE');}const {uid,action,input}=JSON.parse(body);requests.push({uid,action});
   const shiftOnly=['shift-only','mode-owner'].includes(uid);
   const participation={sigla:shiftOnly?'FR':uid==='admin'?'ZZ':'AB',requireGroup:!shiftOnly,canParticipate:true,isAdmin:['admin','mode-owner'].includes(uid)};
   if(!['team','shift-only','admin','mode-owner'].includes(uid))throw Object.assign(Error('YEAR_END_INELIGIBLE'),{code:'YEAR_END_INELIGIBLE'});
   let value;
   if(action==='banner'){if(statusFailures>0){statusFailures--;throw Error('unavailable');}if(hold)await new Promise(resolve=>held.push(resolve));value={eligible:true,completed:Boolean(records.get(uid))};}
   else if(action==='open')value=participation;
   else if(action==='read'){if(hold)await new Promise(resolve=>held.push(resolve));value=records.get(uid)||null;}
   else if(action==='totals')value=[...records.values()].reduce((totals,row)=>changeYearEndTotals(totals,null,row),emptyYearEndTotals());
   else if(action==='rows'){if(!participation.isAdmin)throw Error('permission-denied');value=[...records.values()];}
   else if(action==='save'){
    const choices=validateYearEndChoices(input,participation);
    if(failSave){failSave=false;throw Object.assign(Error('unavailable'),{code:'unavailable'});}
    const prior=records.get(uid);
    if(prior&&(prior.plantao!==choices.plantao||prior.grupo!==choices.grupo))throw Object.assign(Error('YEAR_END_CHOICES_LOCKED'),{code:'YEAR_END_CHOICES_LOCKED'});
    value=prior||{uid,...choices,sigla:participation.sigla,position:records.size+1,createdAt:Date.now()};
    if(!prior)records.set(uid,value);
   }else throw Error('UNKNOWN_ACTION');
   res.end(JSON.stringify(value));
  }catch(error){res.statusCode=400;res.end(JSON.stringify({code:error.code||error.message}));}
 });}};
 const server=await createServer({configFile:false,base,cacheDir:'.local-preview/vite-year-end-startup',optimizeDeps:{noDiscovery:true,entries:[]},
  define:{__SAHMT_DEPLOYMENT__:JSON.stringify({target:'FA',externalManagementEnabled:false}),'import.meta.env.VITE_GOOGLE_PROJECT_AUTH_ENABLED':JSON.stringify('false'),'import.meta.env.VITE_CLIMATE_SURVEY_ENABLED':JSON.stringify('true'),...(functionalEvaluation?{'import.meta.env.VITE_FK_EVALUATION_ENABLED':JSON.stringify('true')}:{}),...(homeModulesEnabled?{'import.meta.env.VITE_FG_CHECKLIST_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_FH_LABELS_ENABLED':JSON.stringify('true')}:{})},plugins:[plugin],server:{host:'127.0.0.1',port:0,strictPort:false}});
 const release=()=>{hold=false;for(const resolve of held.splice(0))resolve();};
 const releaseAuthentication=()=>{authHeld=false;for(const resolve of authWaiters.splice(0))resolve();};
 try{await server.listen();}catch(error){release();await server.close();throw error;}
 return {server,records,requests,release,releaseAuthentication,url:`http://127.0.0.1:${server.httpServer.address().port}${base}tests/year-end-startup.html`,async close(){releaseAuthentication();release();await server.close();}};
}
