
globalThis.__SAHMT_DEPLOYMENT__={target:location.pathname.includes('/gestao/')?'FB':'FA',externalManagementEnabled:true};
const {deployment}=await import('/src/deployment-context.js');
const {mountPeopleDirectory}=await import('/src/people-directory.js');
const {mergeMemberCategoryAssignments,memberCategoryCounts,MEMBER_CATEGORIES}=await import('/src/member-categories.js');
const {openUserAppUpdates}=await import('/src/app-updates-targeted-admin.js');
const escapeHtml=value=>String(value??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
const userRoles=[['temporario','Temporário'],['anestesiologista','Anestesiologista']];
const userPermissions=[['admin','Administrar'],['usersManage','Gerenciar usuários']];
const firstLoginCohortAdminUiEnabled=false,PROTECTED_FIRST_LOGIN_COHORTS=[];
const firstLoginCohortForDisplay=()=>'';
const {rememberModuleNavigation,rememberManagementReturn}=await import('/src/module-navigation.js');
const repairAppFiles=()=>false,staleModuleFailure=()=>false;
const fixtureManagementSession=async()=>({ensureManagementSession:async()=>true});
const app=document.querySelector('#app');
const fiAdminControlEnabled=true;
let session={status:'signed-in',offline:false,user:{uid:'fixture-admin'},profile:{uid:'fixture-admin',active:true,access:true,role:sessionStorage.getItem('control-fixture-role')||'administrador_app',permissions:{}}};
let evaluationModuleGeneration=0,googleAccessPanel=null,scheduleGridObserver=null,labelReportLoad=0,labelReportLoadingMore=false,labelReportState='idle';
let cleanupLabelMedia=null,cleanupDocumentTraining=null,cleanupUserInspection=null,cleanupCurrentModule=null,startupBannerActive=false,onlineValidationRequired=false,notice='';
const operationalDrafts={flush(){}},liveReports=new Map(),reportStates=new Map(),reportPayloads=new Map(),deniedOperationalModules=new Set(),appFeatures={};
const updateInformationBanner=()=>{},stopChecklistQrScanner=()=>{},isOfflineRuntimeForced=()=>false,bindLogin=()=>{},bindProfileRetryControl=()=>{};
const can=permission=>session.profile.role==='administrador_app'||session.profile.permissions[permission]===true;
const canUseYearEndSchedule=()=>false,canUseGovernanceHub=()=>false,canOpenRestrictedModule=()=>true,hasOccurrencePermission=()=>false,featureEnabledForRoute=()=>true,canBrowseInactiveGovernanceFolder=()=>false;
const operationalRouteFolder=()=>null,operationalContentAllowed=()=>true,operationalFolderNotice=()=>'',operationalFolderRouteAllowed=()=>true,operationalRouteActivityAllowed=()=>true;
const yearEndStartup={setSession(){}};
const loginView=()=>'<main>Login</main>',shellView=()=>'<main class="main-content"><div id="module-content"></div></main>';
const preloadOperationalDataWhenIdle=()=>{},updateOutboxStatus=()=>{},bindModuleForm=()=>{},renderOnlineGate=()=>{app.textContent='Online gate';};
const loadHome=()=>{app.textContent='Home';};
async function loadModule(route){
 const host=app.querySelector('#module-content');
 if(route==='management'){host.innerHTML='<button type="button" data-app-update-panel>PESSOAS</button>';return;}
 if(route!=='people')return;
 const [users,assignments]=await Promise.all([api('users'),api('categories')]);
 const profiles=mergeMemberCategoryAssignments(users,assignments);
 const isCurrent=()=>currentRoute()==='people'&&can('admin');
 if(!isCurrent())return;
 const controls=document.createElement('section'),directory=document.createElement('section');
 host.replaceChildren(controls,directory);
 const administration=await preparePeopleAdministration({content:host,controls,profiles,assignments,isCurrent});
 if(!isCurrent())return;
 mountPeopleDirectory(directory,{contacts:[],profiles,isCurrent,roleLabel:()=>'',renderAccountActions:administration.renderProfile});
 administration.bind();
}
const fixtureAdminData=async()=>({fiAdminEnabled:()=>true,saveUserProfile:input=>api('saveProfile',{profile:input})});
const fixtureAppUpdates=async()=>({openUserAppUpdates:options=>openUserAppUpdates({...options,readRelease:async()=>200,services:{
 readUserAppUpdates:(_,uid)=>api('read',{uid}),requestUserAppUpdate:(_,uid,minimumRelease)=>api('request',{uids:[uid],minimumRelease}),
 cancelUserAppUpdate:(_,uid)=>api('cancel',{uid})
}})});

async function api(action,input={}){
  const response=await fetch('/__control-updates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target:deployment.target,action,...input})});
  if(!response.ok)throw Error('unavailable');return response.json();
}
window.controlFixture={target:deployment.target,cutover:deployment.externalManagementEnabled};
