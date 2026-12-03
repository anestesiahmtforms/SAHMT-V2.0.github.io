
globalThis.__SAHMT_DEPLOYMENT__={target:location.pathname.includes('/gestao/')?'FB':'FA',externalManagementEnabled:true};
const {deployment}=await import('/src/deployment-context.js');
const {mountPeopleDirectory}=await import('/src/people-directory.js');
const {mergeMemberCategoryAssignments,MEMBER_CATEGORIES}=await import('/src/member-categories.js');
const {formatDisplayDateTime}=await import('/src/date-format.js');
const {deviceVersionLabel}=await import('/src/app-version.js');
const {GENERAL_READ_PERMISSIONS}=await import('/src/general-access.js');
const escapeHtml=value=>String(value??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
const userRoles=[['temporario','Temporário'],['anestesiologista','Anestesiologista']];
const userPermissions=[['admin','Administrar'],['usersManage','Gerenciar usuários'],['scheduleRead','Consultar escala'],['trainingsRead','Consultar desempenho']];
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
 const administration=await preparePeopleAdministration({content:host,profiles,isCurrent,readPushStatus:async uid=>(await api('push',{uid})).active});
 if(!isCurrent())return;
 mountPeopleDirectory(directory,{contacts:[],profiles,isCurrent,roleLabel:()=>'',renderAccountActions:administration.renderProfile});
 cleanupCurrentModule=administration.bind();
}
const connectionListeners=new Map();
const fixtureAdminData=async()=>({
 readUserAppUpdates:(_,uid)=>api('read',{uid}),
 watchAppInstallations:(_,uid,paint)=>{connectionListeners.set(uid,paint);return()=>connectionListeners.delete(uid);},
 saveUserPermissions:(uid,changes)=>api('saveProfile',{profile:{uid,changes}})
});

async function api(action,input={}){
  const response=await fetch('/__control-updates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target:deployment.target,action,...input})});
  if(!response.ok)throw Error('unavailable');return response.json();
}
window.controlFixture={
 target:deployment.target,cutover:deployment.externalManagementEnabled,
 peopleConnections:()=>[...connectionListeners.keys()],
 publishConnections:(uid,devices)=>connectionListeners.get(uid)?.(devices)
};
