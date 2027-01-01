import {functionalOnly,participationBlocked,voluntaryParticipant} from '../src/activity-eligibility.js';
import {isFunctionalSelfEvaluation} from '../communication/obligations.js';
import {contributionActivitySource,obligationScoreTopic,scoreActivityCard} from '../src/scoring-activity-links.js';
import {renderRankingMonitor} from '../src/functional-ranking-monitor.js';
import {attachYearPicker} from '../src/year-picker.js';
import {renderOperationalFolderDirectory} from '../src/operational-folder-directory.js';
import {formatCalendarDuration,formatDisplayDateTime} from '../src/date-format.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderScoreHistory,renderScoreTopic,showNextScorePage,toggleScoreTopic,rankGroup,buildActivityRanking,pointLabel,rankingGroups,renderActivityRanking,renderRankingActivityDetails,summarizeActivityScore,activityScoreLabel,toRankedActivity} from '../src/functional-activity-ranking.js';
import {renderFunctionalPerformanceDetails} from '../src/functional-performance-details.js';
import {renderFunctionalEvaluationScore} from '../src/functional-evaluation-ui.js';
import {activityFromRanking,normalizePercentage,renderFunctionalTotalPerformance} from '../src/functional-total-performance.js';
import {escapeNoticeHtml} from '../src/communication-notice-text.js';
import {createGoogleProjectAuth} from '../src/google-project-auth-core.js';
const person={uid:'same-uid',providerData:[{providerId:'google.com',uid:'same-google'}]};
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};};
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('the Functional professional entry loads complete records for the owner or an authorized admin with a selected member',async()=>{
 const person={uid:'member',email:'member@example.invalid'},calls=[];
 const record={uid:person.uid,email:person.email,answers:{fullName:'Pessoa Sintética',formation:['TEA'],motherName:'Mãe Sintética'}};
 const files=[{name:'cv.pdf',subject:'CV',status:'STORED'}];
 let selectedRecord=record,driveError=false,confirmedFiles=files;
 const source=readFileSync(new URL('../src/functional-results.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 const context=vm.createContext({fcProfessionalRegistrationEnabled:true,
  callRegistrationApi:async options=>{calls.push(options);
   if(['BOOTSTRAP','DETAIL'].includes(options.action))return {record:selectedRecord};
   if(driveError)throw Error('NOT_AVAILABLE');
   return {files:confirmedFiles};
  }});
 vm.runInContext(source,context);
 const load=(subjectUid,administrator=false)=>context.loadFunctionalResult({key:'professionalRegistration',uid:person.uid,subjectUid,administrator,
  faAuth:{currentUser:person},isCurrent:()=>true});
 const other=await load('other');
 assert.equal(other.ownOnly,true);
 assert.equal(calls.length,0);
 const own=await load(person.uid);
 assert.equal(own.record,record);
 assert.equal(own.files,files);
 assert.deepEqual(calls.map(({kind,action})=>[kind,action]),[['professional','BOOTSTRAP'],['drive','LIST_OWN']]);
 selectedRecord={...record,uid:'other'};
 const mismatch=await load(person.uid);
 assert.equal(mismatch.record,null);
 assert.equal(mismatch.files?.length??0,0);
 selectedRecord=record;driveError=true;
 const partial=await load(person.uid);
 assert.equal(partial.record,record);
 assert.equal(partial.files,null);
 driveError=false;
 calls.length=0;
 selectedRecord={...record,uid:'other',email:'other@example.invalid'};
 const selected=await load('other',true);
 assert.equal(selected.record,selectedRecord);
 assert.equal(selected.files,files);
 assert.deepEqual(calls.map(({kind,action,input})=>[kind,action,input.uid]),[
  ['professional','DETAIL','other'],['drive','LIST_SUBJECT','other']
 ]);
 const completion=subjectGroup=>context.loadFunctionalResponseStatus({key:'professionalRegistration',uid:person.uid,
  subjectUid:'other',subjectGroup,administrator:true,faAuth:{currentUser:person},isCurrent:()=>true});
 assert.equal(await completion(),'complete');
 confirmedFiles=[];
 assert.equal(await completion(),'incomplete');
 assert.equal(await completion('resident'),'complete');
 assert.equal(await completion('substitute'),'complete');
 driveError=true;
 assert.equal(await completion(),null);
 selectedRecord=null;
 assert.equal(await completion(),'unanswered');
 assert.equal(await completion('resident'),'unanswered');
});

test('FK connects from the FA credential while an unrelated restoration is stalled',async()=>{
 const gate=deferred(),calls=[];
 const controller=createGoogleProjectAuth({targets:['FA','FB','FK'],getPrimaryUser:()=>person,
  restoreTarget:async target=>{if(target==='FB')await gate.promise;return null;},
  connectTarget:async(target,credential)=>{calls.push([target,credential]);return person;},signOutTarget:async()=>{}});
 const credential={idToken:'ephemeral'},connecting=controller.connect(credential);
 try{await turn();assert.equal(controller.snapshot().targets.FK.status,'ready');assert.equal(calls[0][1],credential);}
 finally{gate.resolve();await connecting;}
});

test('a group excluded from FK completes other sessions without FK credential exchange',async()=>{
 const calls=[];
 const controller=createGoogleProjectAuth({targets:['FA','FB','FK'],getPrimaryUser:()=>person,
  canConnectTarget:async target=>target!=='FK',restoreTarget:async()=>null,
  connectTarget:async target=>{calls.push(target);return person;},signOutTarget:async()=>{}});
 await controller.connect({idToken:'ephemeral'});
 assert.deepEqual(calls,['FB']);assert.equal(controller.snapshot().targets.FK.status,'excluded');
 controller.observeTarget('FK',null);assert.equal(controller.snapshot().complete,true);
});

test('FK retries a temporary eligibility failure while the FA login credential is available',async()=>{
 const credential={idToken:'ephemeral'},calls=[];
 let reads=0;
 const controller=createGoogleProjectAuth({targets:['FA','FK'],getPrimaryUser:()=>person,
  canConnectTarget:async()=>{if(++reads===1)throw {code:'auth/network-request-failed'};return true;},
  restoreTarget:async()=>null,signOutTarget:async()=>{},sleep:async()=>{},
  connectTarget:async(target,proof)=>{calls.push([target,proof]);return person;}});
 await controller.connect(credential);
 assert.equal(reads,2);
 assert.deepEqual(calls,[['FK',credential]]);
 assert.equal(controller.snapshot().targets.FK.status,'ready');
});

test('FK folder policy waits for verified auth and reopens after a terminated listener',async()=>{
 const policy={disabled:[]},requests=[],events=new Map();
 let authChanged,state={uid:person.uid,targets:{FK:{status:'pending'}}};
 const controller={snapshot:()=>state,subscribe(callback){authChanged=callback;callback(state);return()=>{authChanged=null;};}};
 const code=readFileSync(new URL('../src/functional-folder-policy.js',import.meta.url),'utf8')
  .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'')
  .replaceAll("import('./functional-firebase.js')",'Promise.resolve(firebase)')
  .replaceAll("import('./google-project-auth-runtime.js')",'Promise.resolve(runtime)');
 const context=vm.createContext({
  firebase:{getFunctionalFirestore:()=>({})},runtime:{googleProjectAuth:controller,verifyGoogleProjectSession:async()=>true},
  doc:(_db,...path)=>path.join('/'),onSnapshot:(path,options,next,error)=>{
   const request={path,next,error,stopped:false};requests.push(request);return()=>{request.stopped=true;};
  },
  navigator:{onLine:true},addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:name=>events.delete(name),
  functionalFolderPolicyValid:value=>value===policy
 });
 vm.runInContext(code,context);
 context.watchFunctionalFolderPolicy(person.uid);
 await turn();
 assert.equal(requests.length,0);
 state={...state,targets:{FK:{status:'ready'}}};authChanged(state);
 await turn();
 assert.equal(requests[0].path,'runtimePolicy/folders');
 requests[0].next({metadata:{},exists:()=>true,data:()=>policy});
 assert.equal(vm.runInContext('functionalFolderPolicy()',context),policy);
 requests[0].error({code:'unavailable'});
 assert.equal(vm.runInContext('functionalFolderPolicy()',context),null);
 context.retryFunctionalFolderPolicy('other');
 assert.equal(requests.length,1);
 context.retryFunctionalFolderPolicy(person.uid);
 events.get('online')();
 await turn();
 assert.equal(requests.length,2);
 context.watchFunctionalFolderPolicy('');
 assert.equal(requests[1].stopped,true);
 assert.equal(authChanged,null);
});

function ui({folderAllowed=()=>true,folderState=id=>folderAllowed(id)?'active':'inactive',retryFunctionalFolderPolicy=()=>{},connected=true,fkState={status:'pending',code:'AUTH_GOOGLE_SESSION_REQUIRED'},refresh=async()=>{},initialReadFails=false,profileUid=person.uid,administrator=false,effectiveMember=true,activityGroup=effectiveMember?'team':null,rankingOnly=false,personalAccount=false,participantForms={},nativeRanking=async()=>({rows:[],rules:[],totals:[]}),readTeam=async()=>({snapshot:null,recognition:null}),contributionHistory=async(_uid,_after,onTotal)=>{onTotal?.(0);return {total:0,rows:[],next:null};},obligationItems=[],scoreDocs=new Map(),rankingPeople=[],responseTopics=[],readResponseStatus=async()=>null,now=Date.now,assessment,clock={setTimeout,clearTimeout}}={}){
 const source=readFileSync(new URL('../src/functional-ui.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'').replaceAll('import.meta.env','env')
  .replaceAll("import('./functional-contribution-scores.js')",'Promise.resolve(contributionModule)')
  .replaceAll("import('./fi-control-client.js')",'Promise.resolve(communicationModule)')
  .replaceAll("import('./functional-obligation-scores.js')",'Promise.resolve(obligationModule)')
  .replaceAll("import('./functional-score-rules.js')",'Promise.resolve(scoreRulesModule)')
  .replace("    detailDialog=root.querySelector('#fk-detail');","    detailDialog=root.querySelector('#fk-detail');\n    root.__testOpenDetailedActivities=()=>switchDetail(()=>openPerformanceView('activities'));");
  const live=new Map(),timers=new Map();
 const emit=(path,values,metadata={})=>{
  const docs=Object.entries(values).map(([id,data])=>({id,data:()=>data}));
  live.get(path)?.({metadata,docs,docChanges:()=>docs,exists:()=>docs.length>0,data:()=>docs[0]?.data()});
 };
 const scoreSource=readFileSync(new URL('../src/functional-score-rules.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 const firestore={collection:(_db,name)=>name,doc:(_db,...path)=>path.join('/'),onSnapshot:(path,_options,next)=>{
  live.set(path,next);
  if(path.startsWith('functionalPerformance/')){
   paths.push(path);
   Promise.resolve(scoreDocs.get(path)).then(value=>{
    if(live.get(path)===next)emit(path,value?{[value.uid]:structuredClone(value)}:{});
   });
  }
  if(!path.includes('/'))queueMicrotask(()=>{if(live.get(path)===next)emit(path,{});});
  return ()=>live.delete(path);
 }};
 const scoreContext=vm.createContext({...firestore,getFunctionalFirestore:()=>({})});
 vm.runInContext(scoreSource,scoreContext);
 const cards=new Map();
 const renderedHost=()=>{
  let markup='';
  return {get innerHTML(){return markup;},set innerHTML(value){
   markup=value;
   cards.clear();
   for(const match of value.matchAll(/<button\b[^>]*data-fk-source="([^"]+)"[^>]*>/g)){
    const responseStatus=/data-response-status="([^"]*)"/.exec(match[0])?.[1]||'';
    const badge={hidden:!responseStatus,textContent:'',classList:{toggle(){}}};
    cards.set(match[1],{dataset:{fkSource:match[1],responseStatus},focus(){},
     querySelector:selector=>selector==='.functional-response-status'?badge:null});
   }
  }};
 };
 const updates=[],paths=[],auth={currentUser:{uid:person.uid}},sources=renderedHost(),status={textContent:''};
 const obligationModule=vm.createContext({isFunctionalSelfEvaluation,renderScoreHistory,renderScoreTopic,esc:escapeNoticeHtml,formatDisplayDateTime,activityScoreLabel,summarizeActivityScore,toRankedActivity,
  loadOwnActivityRules:async()=>{},
  AbortController,fiControlRequest:async(_action,input)=>{updates.push('scorecard');return {uid:input.subjectUid||person.uid,items:obligationItems};}
 });
 vm.runInContext(readFileSync(new URL('../src/functional-obligation-scores.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,''),obligationModule);
 let recovery=0,retries=0,reads=0,authChanged;
 const intro={hidden:false},topics={hidden:true},tenure={hidden:true},duration={},topicsTitle={hidden:true,focus(){this.focused=true;}};
 const listeners=new Map(),recognition={hidden:true},teamStatus={},select={disabled:true,focus(){}},owner={setAttribute(name,value){this[name]=value;}};
 const picker={hidden:true,querySelector:s=>s==='[data-fk-subject]'?select:teamStatus};
 const activityName={setAttribute(name,value){this[name]=value;}},activityBody={scrollTop:120};
 const rankingButtons={children:[],append(child){this.children.push(child);}},rankingResults={},entriesMore={};
 const rankingChooser={},rankingBack={addEventListener(_key,fn){this.click=fn;},removeEventListener(){this.click=null;}};
 rankingResults.replaceChildren=()=>{rankingResults.innerHTML='';};
 const activityEntry={focus(){this.focused=true;}},button={setAttribute(){},focus(){}},detailBody={innerHTML:'',querySelector(key){return {'[data-performance-history]':entriesMore,'.functional-ranking-groups':rankingButtons,'[data-ranking-results]':rankingResults,'[data-activity-banner]':activityBody,'[data-ranking-chooser]':rankingChooser}[key];},replaceChildren(){this.innerHTML='';rankingButtons.children=[];}},detailTitle={focus(){},setAttribute(_name,value){this.folderState=value;},removeAttribute(){this.folderState='';}},detailIcon={replaceChildren(){}};
 const closeListeners=[];
 const detail={classList:{add(){},remove(){}},open:false,showModal(){this.open=true;},close(){if(!this.open)return;this.open=false;for(const entry of [...closeListeners]){if(entry.once)closeListeners.splice(closeListeners.indexOf(entry),1);entry.fn();}},
  addEventListener(key,fn,options){if(key==='close')closeListeners.push({fn,once:options?.once===true});},
  removeEventListener(){},querySelector:key=>({'[data-fk-detail-body]':detailBody,'#fk-detail-title':detailTitle,'[data-fk-detail-icon]':detailIcon,'.functional-detail-back':rankingBack,'[data-ranking-person-name]':activityName})[key]};
 const openSource=key=>listeners.get('click')({target:{closest:s=>s==='[data-fk-source]'?{dataset:{fkSource:key}}:null}});
 const retryButton={addEventListener:(_event,listener)=>{retryButton.click=listener;}};
 const hosts={'#fk-detail':detail,'[data-fk-sources]':sources,'[data-fk-refresh-status]':status,'[data-fk-owner]':owner,'[data-fk-recognition]':recognition,'[data-fk-picker]':picker,'[data-fk-retry]':retryButton,'[data-fk-intro]':intro,'[data-fk-topics]':topics,'#fk-topics-title':topicsTitle,'[data-fk-team]':button,
  '[data-fk-tenure]':tenure,'[data-fk-duration]':duration,'[data-fk-open-topics]':button,'[data-fk-activities]':activityEntry};
 const header={querySelector:s=>hosts[s],hidden:false};
 const shell={querySelector:selector=>selector==='[data-fk-header]'?header:hosts[selector],setAttribute(_name,value){this.labelledBy=value;}};
 const root=Object.assign(renderedHost(),{ownerDocument:{createElement:()=>({setAttribute(){},focus(){}})},isConnected:true,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key),querySelector:s=>hosts[s]??cards.get(/^\[data-fk-source="([^"]+)"\]$/.exec(s)?.[1]),closest:()=>shell});
 const openPicker=()=>listeners.get('click')({target:{closest:s=>s==='[data-fk-team]'?button:null}});
 const choose=value=>listeners.get('change')({target:{value,matches:s=>s==='[data-fk-subject]'}});
 const show=key=>listeners.get('click')({target:{closest:selector=>selector==='[data-fk-'+key+']'?button:null}});
 const context=vm.createContext({AbortController,obligationModule,attachYearPicker,renderOperationalFolderDirectory,formatCalendarDuration:date=>formatCalendarDuration(date,'2026-11-19'),formatDisplayDateTime,...clock,...firestore,setInterval:fn=>{timers.set(fn,fn);return fn;},clearInterval:id=>timers.delete(id),env:{VITE_FK_INSTITUTIONAL_SURVEYS_ENABLED:'true',VITE_FK_EVALUATION_ENABLED:assessment===undefined?'false':'true'},
  resultYears:()=>[],functionalResponseTopics:responseTopics,functionalSurveyTopics:['climate','stress','epidemiological'],
  loadFunctionalResponseStatus:readResponseStatus,watchRegistrationChanges:()=>()=>{},
  functionalOnly,participationBlocked,voluntaryParticipant,contributionActivitySource,obligationScoreTopic,scoreActivityCard,renderRankingMonitor,renderScoreHistory,renderScoreTopic,showNextScorePage,toggleScoreTopic,rankGroup,buildActivityRanking,pointLabel,rankingGroups,renderActivityRanking,renderRankingActivityDetails,renderFunctionalPerformanceDetails,activityFromRanking,normalizePercentage,renderFunctionalTotalPerformance,document:{createElement:()=>({setAttribute(){}})},
  Date:class extends Date{static now(){return now();}},
  communicationModule:{fiControlRequest:async()=>{updates.push('FI');return {people:structuredClone(rankingPeople)};}},
  scoreRulesModule:{...scoreContext,readScoreRules:async()=>{updates.push('rules');return new Map();},readRankingPerformance:async()=>{updates.push('ranking');return new Map();}},
  onAuthStateChanged:(_auth,callback)=>{authChanged=callback;return()=>{};},
  getFunctionalAuth:()=>auth,getFunctionalFirestore:()=>({}),waitForGoogleProjectSession:async()=>connected,
  googleProjectAuth:{snapshot:()=>({targets:{FK:fkState}})},
  renderFunctionalEvaluationScore,requestFunctionalEvaluation:async({input})=>({uid:input.subjectUid,percentage:assessment===undefined?null:assessment*25}),
  readFunctionalActivityRanking:nativeRanking,readFunctionalTeamOverview:readTeam,listFunctionalTeam:async()=>[
   {uid:'bia',name:'Bia',group:'substitute'},{uid:'zelia',name:'Zélia',group:'resident'},
   {uid:'ana',name:'Ana',group:'team'},{uid:'alvaro',name:'Álvaro',group:'resident'}
  ],
  refreshFunctionalOverview:refresh,refreshFunctionalRanking:async({checkOnly})=>{updates.push(checkOnly?'verificar':'consolidar');return 'FK_PERFORMANCE_SYNCED';},operationalContentAllowed:folderAllowed,operationalFolderState:folderState,retryFunctionalFolderPolicy,doc:(_db,...path)=>path.join('/'),
  contributionModule:{readContributionHistory:contributionHistory,readContributionTotals:async()=>{updates.push('contributions');return new Map();}},
  getDocFromServer:async path=>{paths.push(path);if(path.startsWith('functionalRecognition'))return {exists:()=>true,data:()=>({uid:person.uid,message:'Mensagem própria',teamJoinedOn:'2019-09-01'})};reads++;if(initialReadFails&&reads===1)throw Error('permission-denied');if(scoreDocs.has(path)){const data=await scoreDocs.get(path);return {exists:()=>true,data:()=>structuredClone(data)};}return {exists:()=>path.startsWith('functionalProfiles'),data:()=>({uid:profileUid,sources:{professionalRegistration:{state:'READY',data:{record:true}},biosafetyManual:{state:'READY'}}})};}});
 vm.runInContext(source,context);
 return {emit,live,tick:()=>timers.forEach(fn=>fn()),card:key=>cards.get(key),root,shell,header,button,sources,status,owner,recognition,intro,topics,tenure,duration,topicsTitle,activityEntry,show,select,openPicker,choose,detail,detailBody,detailTitle,openSource,openDetailedActivities:()=>root.__testOpenDetailedActivities(),updates,paths,rankingButtons,rankingResults,rankingChooser,rankingBack,activityName,activityBody,entriesMore,run:()=>context.mountFunctionalModule(root,{uid:person.uid,faAuth:auth,administrator,effectiveMember,activityGroup,rankingOnly,personalAccount,participantForms,displayName:'Pessoa autenticada',onSessionRequired:()=>recovery++,onRetry:()=>retries++}),recovery:()=>recovery,retries:()=>retries,retryButton,changeFkUser:uid=>authChanged({uid})};
}

test('a non-effective user cannot open individual performance from a saved FK profile',async()=>{
 const f=ui({effectiveMember:false});
 const cleanup=await f.run();
 try{
  assert.doesNotMatch(f.root.innerHTML,/data-fk-source="performance"/);
  assert.doesNotMatch(f.root.innerHTML,/data-fk-source="functionalAssessment"/);
  f.openSource('performance');await turn();
  assert.equal(f.detail.open,false);
  f.openSource('functionalAssessment');await turn();
  assert.equal(f.detail.open,false);
  assert.ok(!f.paths.some(path=>path.startsWith('functionalPerformance')));
 }finally{cleanup();}
});

test('functional topics show only Desempenho without the redundant assessment button',async()=>{
 for(const options of [{effectiveMember:true},{administrator:true,effectiveMember:false}]){
  const f=ui(options),cleanup=await f.run();
  try{
   f.show('open-topics');await turn();
   assert.match(f.root.innerHTML,/data-fk-source="performance"/);
   assert.doesNotMatch(f.root.innerHTML,/data-fk-source="functionalAssessment"/);
   f.openSource('performance');await turn();
   assert.equal(f.detail.open,true);
   assert.equal(f.detailTitle.textContent,'DESEMPENHO');
   f.detail.close();
  }finally{cleanup();}
 }
});

test('the functional assessment entry preserves folder and ranking-only restrictions',async()=>{
 for(const options of [
  {folderAllowed:id=>id!=='funcional/desempenho'},
  {effectiveMember:false,activityGroup:'substitute',rankingOnly:true},
  {effectiveMember:false,activityGroup:'resident',rankingOnly:true}
 ]){
  const f=ui(options),cleanup=await f.run();
  try{
   f.openSource('functionalAssessment');await turn();
   assert.doesNotMatch(f.detailBody.innerHTML,/ainda não está disponível para preenchimento/);
   if(options.rankingOnly){
    assert.doesNotMatch(f.root.innerHTML,/data-fk-source="functionalAssessment"/);
    assert.equal(f.detail.open,false);
   }else assert.match(f.detailBody.innerHTML,/operational-folder-directory/);
  }finally{cleanup();}
 }
});

test('a saved FK profile opens without Apps Script refresh or eager performance reads',async()=>{
 let refreshes=0;
 const f=ui({refresh:async()=>{refreshes++;}});
 const cleanup=await f.run();
 try{
  f.show('open-topics');await turn();
  assert.equal(refreshes,0);
  assert.deepEqual(f.paths,[`functionalProfiles/${person.uid}`,`functionalRecognition/${person.uid}`]);
  f.openSource('performance');await turn();
  assert.equal(f.paths.filter(path=>path===`functionalPerformance/${person.uid}`).length,0);
 }finally{cleanup();}
});

test('Desempenho Funcional displays the same average percentage in the assessment and performance panel',async()=>{
 const f=ui({assessment:3.25});
 const cleanup=await f.run();
 try{
  f.show('open-topics');
  f.openSource('functionalAssessment');await turn();
  assert.match(f.detailBody.innerHTML,/Desempenho Funcional <strong>81,25%<\/strong>/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Gestor operacional|Autoavaliação/);
  f.detail.close();
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/81,25%/);
 }finally{cleanup();}
});

test('the questionnaire entry remains inside Functional for eligible personal accounts',async()=>{
 for(const [group,personalAccount] of [['team',true],['substitute',true],['team',false]]){
  const canQuestionnaire=personalAccount&&group==='team';
  const f=ui({assessment:null,activityGroup:group,personalAccount,effectiveMember:group==='team',rankingOnly:group==='substitute'});
  const cleanup=await f.run();
  try{
   f.show('open-topics');
   f.openSource('functionalAssessment');
   assert.equal(f.detailBody.innerHTML.includes('href="#/functional-evaluation"'),canQuestionnaire);
   await turn();
   assert.equal(f.detailBody.innerHTML.includes('href="#/functional-evaluation"'),canQuestionnaire);
  }finally{cleanup();}
 }
});

test('the total view shows the confirmed activity percentage and waits for a real functional assessment without reading the statement',async()=>{
 const uid=person.uid,updatedAt=Date.now();let contributionReads=0;
 const scoreDocs=new Map([[`functionalPerformance/${uid}`,{uid,total:25,percentage:81,updatedAt}]]);
 let stamp=updatedAt,points=81;
 let reads=0;
 const f=ui({scoreDocs,rankingPeople:groupPeople(uid),nativeRanking:async input=>{
   assert.equal(input.fixed,true);reads++;
   return {code:'FK_FIXED',group:'team',confirmedAt:stamp,rankingMonitor:{cutoff:stamp,stage:'ok'},fixed:[{uid,score:{percentage:points,points,maximum:100,updatedAt:stamp}}]};
 },
  contributionHistory:async()=>{contributionReads++;throw Error('not expected');}}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.equal(f.detailTitle.textContent,'DESEMPENHO');
  assert.match(f.detailBody.innerHTML,/DESEMPENHO EM ATIVIDADES[\s\S]*81%/);
  assert.match(f.detailBody.innerHTML,/DESEMPENHO FUNCIONAL[\s\S]*Aguardando avaliação/);
  assert.match(f.detailBody.innerHTML,/data-fk-activity-score data-tone="high"/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Atividades pontuadas|PONTOS TOTAIS ADQUIRIDOS|Margens de avaliação|25 pontos/);
  assert.ok(!f.paths.some(path=>path.startsWith('functionalPerformanceDetails')));
  assert.equal(contributionReads,0);
  assert.deepEqual(f.updates,[]);
  f.emit(`functionalPerformance/${uid}`,{[uid]:{uid,total:30,percentage:90,updatedAt:updatedAt+1}},{fromCache:true});
  assert.match(f.detailBody.innerHTML,/81%/);
  stamp=updatedAt+2;points=40;
  f.openSource('performance');await turn();assert.equal(reads,1);
  f.emit(`functionalPerformance/${uid}`,{[uid]:{uid,total:10,percentage:40,updatedAt:stamp}});await turn();
  assert.match(f.detailBody.innerHTML,/81%/);
  assert.match(f.detailBody.innerHTML,/data-fk-activity-score data-tone="high"/);
  assert.equal(reads,1);
  f.openSource('functionalAssessment');await turn();
  assert.equal(f.detailTitle.textContent,'Desempenho Funcional');
  assert.match(f.detailBody.innerHTML,/ainda não está disponível para preenchimento/);
  assert.equal(f.live.size,0);
 }finally{cleanup();}
});

test('opening activities from DESEMPENHO keeps the dialog open on iOS',async()=>{
 const f=ui({rankingPeople:[{uid:'ana',name:'Ana',institutionalGroup:'team',items:[]}]});
 const cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.equal(f.detail.open,true);
  f.show('activities');await turn();
  assert.equal(f.detail.open,true);
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.match(f.detailBody.innerHTML,/Consultar atividades por grupo/);
  assert.deepEqual(f.rankingButtons.children.map(button=>button.textContent),['Efetivos','Residentes','Substitutos']);
 }finally{cleanup();}
});

test('the direct activities entry contains native entries, reconciled obligations and contributions without duplicate summary points',async()=>{
 const uid=person.uid,updatedAt=Date.now();let contributionReads=0;
 const credit={kind:'SURVEY',activityId:'climate',edition:'2026',points:1,earnedAt:updatedAt-1000};
 const scoreDocs=new Map([
  [`functionalPerformance/${uid}`,{uid,total:4,percentage:80,updatedAt,obligationCredits:[credit]}],
  [`functionalPerformanceDetails/${uid}`,{uid,updatedAt,sections:[
   {source:'FE',complete:true,entries:[{label:'Crédito já substituído',when:updatedAt,points:1,credit}]},
   {source:'FG',complete:true,entries:[{label:'Checklist diário concluído',when:updatedAt,points:3}]}
  ]}]
 ]);
 const obligationItems=[{kind:'SURVEY',activityId:'climate',edition:'2026',status:'COMPLETED',title:'Pesquisa obrigatória concluída',completedAt:updatedAt-1000,deadlineAt:updatedAt}];
 const f=ui({scoreDocs,obligationItems,rankingPeople:groupPeople(uid,'team',obligationItems),nativeRanking:async()=>{
  const ranking=confirmedRanking(uid,'team',false,updatedAt,4,5);
  ranking.rows[0].obligationCredits=[credit];ranking.totals=[{uid,cents:-50}];
  return ranking;
 },contributionHistory:async(_uid,_after,onTotal)=>{
  contributionReads++;onTotal?.(2.5);return {total:-0.5,rows:[{title:'Material revisado',points:2.5},{title:'Conferência corrigida',source:'checklist-adjustment',points:-3}],next:null};
 }}),cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.match(f.detailBody.innerHTML,/Atividades pontuadas[\s\S]*Checklist diário concluído/);
  assert.match(f.detailBody.innerHTML,/Pesquisas - SAHMT[\s\S]*Pesquisa obrigatória concluída/);
  assert.match(f.detailBody.innerHTML,/Contribuições da Equipe[\s\S]*Material revisado[\s\S]*2,5 pontos/);
  assert.match(f.detailBody.innerHTML,/<span>Treinamentos - SAHMT<\/span><strong>0 pontos<\/strong>/);
  assert.match(f.detailBody.innerHTML,/<span>Educação Continuada<\/span><strong>0 pontos<\/strong>/);
  assert.equal((f.detailBody.innerHTML.match(/<span>Indicadores<\/span>/g)??[]).length,1);
  assert.match(f.detailBody.innerHTML,/Ajuste Administrativo[\s\S]*-3 pontos[\s\S]*Conferência corrigida/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Crédito já substituído|PONTOS TOTAIS ADQUIRIDOS|Margens de avaliação|SEU DESEMPENHO FINAL/);
  assert.match(f.detailBody.innerHTML,/Consultar atividades por grupo/);
  assert.equal(contributionReads,1);
  f.detail.close();
  assert.equal(f.live.size,0);
  assert.equal(f.activityEntry.focused,true);
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/70%/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Material revisado|Checklist diário concluído/);
  assert.equal(contributionReads,1);
 }finally{cleanup();}
});

test('switching from total to activities discards a late summary response from the previous view',async()=>{
 const uid=person.uid,updatedAt=Date.now(),pending=deferred();
 const scoreDocs=new Map([[`functionalPerformance/${uid}`,pending.promise]]);
 const f=ui({scoreDocs,rankingPeople:groupPeople(uid),nativeRanking:async()=>{await pending.promise;return confirmedRanking(uid);}}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/Carregando/);
  scoreDocs.set(`functionalPerformance/${uid}`,{uid,total:8,percentage:60,updatedAt:updatedAt+1});
  scoreDocs.set(`functionalPerformanceDetails/${uid}`,{uid,updatedAt:updatedAt+1,sections:[{source:'FC',complete:true,entries:[{label:'Lançamento atual',points:8,when:updatedAt+1}]}]});
  f.openDetailedActivities();await turn();
  pending.resolve({uid,total:1,percentage:99,updatedAt});await turn();
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.match(f.detailBody.innerHTML,/Lançamento atual/);
  assert.doesNotMatch(f.detailBody.innerHTML,/99%|SEU DESEMPENHO FINAL/);
  assert.equal(f.live.size,1);
 }finally{pending.resolve({uid,total:1,percentage:99,updatedAt});cleanup();}
});

test('an administrator without team affiliation selects an effective member before opening the direct statement',async()=>{
 const uid='ana',updatedAt=Date.now();let rankingCalls=0;
 const scoreDocs=new Map([[`functionalPerformance/${uid}`,{uid,total:2,percentage:50,updatedAt}],[`functionalPerformanceDetails/${uid}`,{uid,updatedAt,sections:[{source:'FC',complete:true,entries:[{label:'Atividade da Ana',points:2,when:updatedAt}]}]}]]);
 const f=ui({administrator:true,effectiveMember:false,scoreDocs,nativeRanking:async()=>{rankingCalls++;throw Error('not authorized');},
  readTeam:async({subjectUid})=>({snapshot:{uid:subjectUid,sources:{}},recognition:null,performance:{uid:subjectUid,total:2,percentage:50,updatedAt}})
 }),cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  assert.match(f.detailBody.innerHTML,/Selecione um integrante/);
  assert.ok(!f.paths.some(path=>path.startsWith('functionalPerformance')));
  f.show('choose-subject');await turn();
  assert.equal(f.detail.open,false);
  await f.choose(uid);f.openDetailedActivities();await turn();
  assert.match(f.detailBody.innerHTML,/Atividade da Ana/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Consultar atividades por grupo/);
  assert.equal(rankingCalls,0);
  f.detail.close();await f.choose('bia');f.openDetailedActivities();await turn();
  assert.match(f.detailBody.innerHTML,/Selecione um integrante efetivo/);
  assert.ok(!f.paths.some(path=>path.includes('/bia')));
  assert.equal(rankingCalls,0);
 }finally{cleanup();}
});

test('the first FK profile reuses the snapshot from Apps Script',async()=>{
 const f=ui({initialReadFails:true,refresh:async()=>({uid:person.uid,sources:{}})});
 const cleanup=await f.run();
 try{
  await turn();
  assert.equal(f.paths.filter(path=>path===`functionalProfiles/${person.uid}`).length,1);
  assert.equal(f.status.textContent,'');
 }finally{cleanup();}
});

test('a paged performance history computes the card from all pages before displaying it',async()=>{
 const updatedAt=Date.now(),uid=person.uid,root=`functionalPerformanceDetails/${uid}`;
 const scoreDocs=new Map([
  [`functionalPerformance/${uid}`,{uid,total:3,percentage:75,updatedAt}],
  [root,{uid,updatedAt,sections:[{source:'FC',complete:true,entries:[]}],pageCount:3}],
  ...[0,1,2].map(index=>[`${root}/pages/${updatedAt}-${index}`,{uid,updatedAt,source:'FC',entries:[{label:'Lançamento '+index,points:1}]}])
 ]);
 const f=ui({scoreDocs}),cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  const pageReads=()=>f.paths.filter(path=>path.includes('/pages/'));
  assert.equal(pageReads().length,3);
  assert.match(f.detailBody.innerHTML,/Outros registros[\s\S]*3 pontos/);
  for(const index of [0,1,2])assert.match(f.detailBody.innerHTML,new RegExp('Lançamento '+index));
  assert.equal(f.paths.filter(path=>path===root).length,1);
 }finally{cleanup();}
});

test('the activity statement loads independently of pending contribution history without repeating summary points',async()=>{
 const updatedAt=Date.now(),uid=person.uid,detail=deferred(),history=deferred();
 const scoreDocs=new Map([
  [`functionalPerformance/${uid}`,{uid,total:3,percentage:75,updatedAt}],
  [`functionalPerformanceDetails/${uid}`,detail.promise]
 ]);
 const f=ui({scoreDocs,contributionHistory:async(_uid,_after,onTotal)=>{
  onTotal?.(2.25);
  return history.promise;
 }});
 const cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  assert.doesNotMatch(f.detailBody.innerHTML,/PONTOS TOTAIS ADQUIRIDOS|Margens de avaliação|SEU DESEMPENHO FINAL/);
  assert.match(f.detailBody.innerHTML,/Carregando atividades pontuadas/);
  history.reject(Error('unavailable'));
  detail.resolve({uid,updatedAt,sections:[{source:'FC',complete:true,entries:[{label:'Lançamento consolidado',points:3}]}]});
  await turn();
  assert.doesNotMatch(f.detailBody.innerHTML,/PONTOS TOTAIS ADQUIRIDOS|Margens de avaliação|SEU DESEMPENHO FINAL/);
  assert.match(f.detailBody.innerHTML,/Lançamento consolidado/);
  assert.match(f.detailBody.innerHTML,/Histórico das contribuições indisponível/);
 }finally{
  cleanup();
  detail.resolve({uid,updatedAt,sections:[]});
  history.resolve({total:2.25,rows:[],next:null});
 }
});

test('Desempenho em Atividades opens a chooser before reading any classification',async()=>{
 const f=ui({rankingPeople:[{uid:'ana',name:'Ana',institutionalGroup:'team',items:[]}],
  nativeRanking:async()=>({rows:[],rules:[],totals:[]})});
 const cleanup=await f.run();
 try{
  f.show('activities');await turn();
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.match(f.detailBody.innerHTML,/Consultar atividades por grupo/);
  assert.deepEqual(f.rankingButtons.children.map(button=>button.textContent),['Efetivos','Residentes','Substitutos']);
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.equal(f.rankingResults.innerHTML,undefined);
  assert.doesNotMatch(f.updates.join(','),/FF/);
  f.rankingButtons.children[0].onclick();await turn();
  assert.equal(f.rankingChooser.hidden,true);
  assert.equal(f.detailTitle.textContent,'Classificação · Efetivos');
  assert.match(f.rankingResults.innerHTML,/Ana[\s\S]*Aguardando consolidação/);
  assert.doesNotMatch(f.rankingResults.innerHTML,/functional-ranking-points/);
 }finally{cleanup();}
});

function enableVisibleRanking(f){
 const events={addEventListener(){},removeEventListener(){}};
 Object.assign(f.root.ownerDocument,events,{defaultView:{...events,navigator:{onLine:true}}});
}
test('activity ranking gives effective members all groups and automatically updates confirmed scores',async()=>{
 const timers=new Map();
 const clock={setTimeout(fn,ms){timers.set(ms,fn);return ms;},clearTimeout(ms){timers.delete(ms);}};
 let total=7,now=Date.now();
 const requested=[];
 const people=[{uid:'ana',name:'Ana',institutionalGroup:'resident',items:[]}];
 const f=ui({clock,rankingPeople:people,now:()=>now,nativeRanking:async({group,subjectUid})=>{
  if(subjectUid)return {sections:[{source:'FC',entries:[{label:'Atividade pontuada',points:3}]}]};
  requested.push(group);
  return {rows:[{uid:'ana',institutionalGroup:'resident',total,obligationCredits:[]}],rules:[],totals:[]};
 }});
 const cleanup=await f.run();
 try{
  enableVisibleRanking(f);
  f.show('ranking');await turn();
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  assert.deepEqual(f.rankingButtons.children.map(button=>button.textContent),['Efetivos','Residentes','Substitutos']);
  assert.match(f.detailBody.innerHTML,/Consultar atividades por grupo/);
  f.rankingButtons.children[1].onclick();await turn();
  assert.equal(f.detailTitle.textContent,'Classificação · Residentes');
  assert.match(f.rankingResults.innerHTML,/1º.*Ana.*functional-ranking-points">7 pontos/);
  total=8;f.tick();await turn();
  assert.deepEqual(requested,['resident']);
  assert.doesNotMatch(f.rankingResults.innerHTML,/Recarregar lista|data-ranking-refresh/);
  assert.equal(timers.has(15000),false);
  timers.get(600000)();await turn();
  assert.match(f.rankingResults.innerHTML,/1º.*Ana.*functional-ranking-points">8 pontos/);
  assert.deepEqual(requested,['resident','resident']);
  assert.match(f.detailBody.innerHTML,/data-activity-banner aria-live="polite" hidden/);
  // Another member's name and total remain visible, but the detailed statement is private.
  assert.doesNotMatch(f.rankingResults.innerHTML,/data-fk-activity-person="ana"/);
  await f.rankingResults.onclick({target:{closest:key=>key==='[data-fk-activity-person]'?{dataset:{fkActivityPerson:'ana'},focus(){}}:null}});
  assert.equal(f.detailTitle.textContent,'Classificação · Residentes');
  assert.notEqual(f.detailTitle.textContent,'Atividades pontuadas');
  assert.ok(!requested.some(value=>typeof value==='object'&&value.subjectUid));
  f.rankingBack.click({preventDefault(){}});
  assert.equal(f.detailTitle.textContent,'Desempenho em Atividades');
  f.tick();await turn();
  assert.equal(f.detail.open,true);
  assert.equal(requested.length,2);
  total=9;
  f.rankingButtons.children[1].onclick();await turn();
  assert.equal(requested.length,3);
  assert.match(f.rankingResults.innerHTML,/functional-ranking-points">9 pontos/);
  f.rankingBack.click({preventDefault(){}});
  now+=60001;
  f.rankingButtons.children[1].onclick();await turn();
  assert.equal(requested.length,4);
  f.detail.close();f.tick();await turn();
  assert.equal(f.detail.open,false);
  assert.equal(requested.length,4);
 }finally{cleanup();}
});

test('FK starts with the group selection and shows the confirmed score while the statement loads',async()=>{
 const statement=deferred(),calls=[];
 const f=ui({rankingPeople:[{uid:person.uid,name:'Pessoa',institutionalGroup:'team',items:[]}],
  nativeRanking:async({subjectUid})=>{
   calls.push(subjectUid||'team');
   if(subjectUid)return statement.promise;
   return {rows:[{uid:person.uid,institutionalGroup:'team',total:12,obligationCredits:[]}],rules:[],totals:[]};
  }});
 const cleanup=await f.run();
 try{
  f.show('ranking');await turn();
  assert.deepEqual(calls,[]);
  f.rankingButtons.children[0].onclick();
  assert.deepEqual(calls,['team']);
  await turn();
  const opening=f.rankingResults.onclick({target:{closest:key=>key==='[data-fk-activity-person]'?
    {dataset:{fkActivityPerson:person.uid},focus(){}}:null}});
  assert.match(f.activityBody.innerHTML,/12 pontos.*Carregando atividades/);
  assert.deepEqual(calls,['team',person.uid]);
  statement.resolve({sections:[{source:'FC',entries:[{label:'Registro confirmado',points:12}]}]});
  await opening;
  assert.match(f.activityBody.innerHTML,/Registro confirmado/);
  assert.doesNotMatch(f.activityBody.innerHTML,/Carregando atividades/);
 }finally{cleanup();}
});

test('an administrator can open another member’s statement when FK grants access',async()=>{
 const people=[{uid:'ana',name:'Ana',institutionalGroup:'resident',items:[]}];
 for(const [administrator,canInspectAllActivityScores] of [[true,true],[true,false],[false,true]]){
  const requests=[];
  const f=ui({administrator,rankingPeople:people,nativeRanking:async({subjectUid,group})=>{
   if(subjectUid){
    requests.push({subjectUid,group});
    return {sections:[{source:'FC',entries:[{label:'Lançamento individual',points:3}]}]};
   }
   return {canInspectAllActivityScores,rows:[{uid:'ana',institutionalGroup:'resident',total:7,obligationCredits:[]}],rules:[],totals:[]};
  }});
  const cleanup=await f.run();
  try{
   f.show('activities');await turn();
   f.rankingButtons.children[1].onclick();await turn();
   const allowed=administrator&&canInspectAllActivityScores;
   assert.equal(f.rankingResults.innerHTML.includes('data-fk-activity-person="ana"'),allowed);
   await f.rankingResults.onclick({target:{closest:key=>key==='[data-fk-activity-person]'?{dataset:{fkActivityPerson:'ana'},focus(){}}:null}});
   assert.deepEqual(requests,allowed?[{subjectUid:'ana',group:'resident'}]:[]);
   assert.equal(f.detailTitle.textContent,allowed?'Atividades pontuadas':'Classificação · Residentes');
   if(allowed)assert.match(f.activityBody.innerHTML,/Lançamento individual/);
  }finally{cleanup();}
 }
});

for(const [group,label] of [['resident','Residentes'],['substitute','Substitutos']]){
 test(group+' ranking combines FK and contributions while restricting the group and statement',async()=>{
  const calls=[];
  const rankingPeople=[person.uid,'other'].map(uid=>({uid,name:uid,institutionalGroup:group,items:[]}));
  const f=ui({effectiveMember:false,activityGroup:group,rankingOnly:true,rankingPeople,
   nativeRanking:async({group:requested,subjectUid})=>{
    calls.push([requested,subjectUid]);
    if(subjectUid)return {sections:[{source:'FC',entries:[{label:'Own activity',points:2}]}]};
    return {rows:rankingPeople.map(p=>({uid:p.uid,institutionalGroup:group,total:2,obligationCredits:[]})),
     rules:[],totals:[{uid:person.uid,cents:300}]};
   }});
  const cleanup=await f.run();
  try{
   f.show('activities');await turn();
   const buttons=f.rankingButtons.children;
   assert.deepEqual(buttons.filter(button=>!button.disabled).map(button=>button.textContent),[label]);
   for(const button of buttons.filter(b=>b.disabled))button.onclick();
   await turn();assert.deepEqual(calls,[]);
   buttons.find(b=>!b.disabled).onclick();await turn();
   assert.match(f.rankingResults.innerHTML,/5 pontos/);
   assert.doesNotMatch(f.rankingResults.innerHTML,/data-fk-activity-person="other"/);
   const open=uid=>f.rankingResults.onclick({target:{closest:key=>key==='[data-fk-activity-person]'?
    {dataset:{fkActivityPerson:uid},focus(){}}:null}});
   await open('other');assert.deepEqual(calls,[[group,undefined]]);
   await open(person.uid);assert.deepEqual(calls,[[group,undefined],[group,person.uid]]);
   assert.match(f.activityBody.innerHTML,/Own activity/);
   assert.ok(!f.paths.some(path=>path.startsWith('functionalProfiles')));
  }finally{cleanup();}
 });
}

test('a confirmed replacement performance summary refreshes the open detail and discards an old page',async()=>{
 const uid=person.uid,stamp=Date.now(),pending=deferred(),root='functionalPerformanceDetails/'+uid;
 const score={uid,total:3,percentage:75,updatedAt:stamp};
 const scoreDocs=new Map([['functionalPerformance/'+uid,score],[root,{uid,updatedAt:stamp,sections:[{source:'FC',complete:true,entries:[]}],pageCount:1}],
  [root+'/pages/'+stamp+'-0',pending.promise]]);
 const f=ui({administrator:true,scoreDocs}),cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  scoreDocs.set(root,{uid,updatedAt:stamp+1,sections:[{source:'FC',complete:true,entries:[{label:'Atualizado',points:8}]}]});
  f.emit('functionalPerformance/'+uid,{[uid]:{...score,total:8,updatedAt:stamp+1}});
  await turn();
  pending.resolve({uid,updatedAt:stamp,source:'FC',entries:[{label:'Antigo',points:3}]});await turn();
  assert.doesNotMatch(f.detailBody.innerHTML,/PONTOS TOTAIS ADQUIRIDOS/);
  assert.match(f.detailBody.innerHTML,/8 pontos/);
  assert.match(f.detailBody.innerHTML,/Atualizado/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Antigo/);
 }finally{cleanup();}
});
test('a temporary FK recovery failure stays in the module and retries instead of requesting a Google login',async()=>{
 const f=ui({connected:false,fkState:{status:'pending',code:'AUTH_ELIGIBILITY_UNAVAILABLE'}});
 const cleanup=await f.run();
 assert.equal(f.recovery(),0);
 assert.match(f.root.innerHTML,/Tentar novamente/);
 f.retryButton.click();
 assert.equal(f.retries(),1);
 cleanup();
});

test('FK renders its profile before a slow refresh resolves',async()=>{
 const gate=deferred(),f=ui({refresh:()=>gate.promise});const cleanup=await f.run();
 assert.doesNotMatch(f.root.innerHTML,/data-fk-team|data-fk-survey|Biossegurança/);
 assert.deepEqual([...f.root.innerHTML.matchAll(/data-fk-source="([^"]+)"/g)].map(m=>m[1]),
  ['performance','professionalRegistration','dosimetry','vaccination','climate','stress','epidemiological','notifications']);
 assert.equal(f.root.innerHTML.match(/data-fk-source="([^"]+)"/)?.[1],'performance');
 assert.match(f.root.innerHTML,/aria-haspopup="dialog"/);
 assert.match(f.root.innerHTML,/data-fk-topics hidden/);
 assert.equal(f.intro.hidden,false);
 assert.equal(f.topicsTitle.hidden,true);
 assert.doesNotMatch(f.root.innerHTML,/data-fk-back-intro|Voltar ao Funcional/);
 await turn();
 assert.equal(f.tenure.hidden,false);
 assert.equal(f.duration.textContent,'7 anos, 2 meses e 18 dias');
 f.show('open-topics');
 assert.equal(f.topics.hidden,false);
 assert.equal(f.intro.hidden,true);
 assert.equal(f.topicsTitle.focused,true);
 assert.equal(f.topicsTitle.hidden,false);
 assert.equal(f.header.hidden,true);
 assert.equal(f.shell.labelledBy,'fk-topics-title');
 assert.doesNotMatch(f.root.innerHTML,/ACESSO INDIVIDUAL|SAHMT/);
 const loaded=f.sources.innerHTML;
 cleanup();gate.resolve();await turn();assert.equal(f.sources.innerHTML,loaded);
 assert.equal(f.header.hidden,false);
 assert.equal(f.topicsTitle.hidden,true);
 assert.equal(f.shell.labelledBy,'functional-title');
 assert.equal(f.tenure.hidden,true);
});

test('administrator selection clears the previous profile and ignores responses for an earlier choice',async()=>{
 const ana=deferred(),own=deferred(),calls=[];
 const f=ui({administrator:true,rankingPeople:groupPeople('bia','substitute'),
  nativeRanking:async()=>confirmedRanking('bia','substitute',true,Date.now(),81,100),refresh:()=>own.promise,readTeam:({subjectUid})=>{
  calls.push(subjectUid);
  return subjectUid==='ana'?ana.promise:Promise.resolve({snapshot:null,recognition:'Mensagem da Bia',performance:{uid:'bia',total:12.5,percentage:81,updatedAt:Date.now()}});
 }});
 const cleanup=await f.run();
 try{
  assert.match(f.root.innerHTML,/Selecionar integrante da Equipe/);
  assert.match(f.root.innerHTML,/data-fk-dose-admin>Atualizar histórico de dosimetria/);
  f.openPicker();await turn();
  assert.match(f.select.innerHTML,/<option value="ana">Ana<\/option>/);
  assert.match(f.select.innerHTML,/<optgroup label="Efetivos" data-member-group="team">.*<optgroup label="Residentes" data-member-group="resident"><option value="alvaro">Álvaro<\/option><option value="zelia">Zélia<\/option><\/optgroup><optgroup label="Substitutos" data-member-group="substitute"><option value="bia">Bia<\/option>/);
  const first=f.choose('ana');
  assert.equal(f.sources.innerHTML,'');
  assert.equal(f.recognition.hidden,true);
  await f.choose('bia');assert.deepEqual(calls,['ana','bia']);
  assert.equal(f.status.textContent,'');
  assert.equal(f.owner.textContent,'Bia');assert.equal(f.button.textContent,'Bia · Trocar integrante');assert.equal(f.recognition.textContent,'Mensagem da Bia');assert.match(f.sources.innerHTML,/Histórico Vacinal/);
  assert.equal(f.owner['data-member-group'],'substitute');
  ana.resolve({snapshot:{uid:'ana',sources:{dosimetry:{state:'READY'}}},recognition:'Mensagem da Ana'});
  own.resolve();await first;await turn();
  f.openSource('performance');
  assert.equal(f.detail.open,true);
  assert.equal(f.detailTitle.textContent,'DESEMPENHO');
  await turn();
  assert.match(f.detailBody.innerHTML,/DESEMPENHO EM ATIVIDADES[\s\S]*81%/);
  assert.match(f.detailBody.innerHTML,/data-fk-activity-score data-tone="high"/);
  assert.doesNotMatch(f.detailBody.innerHTML,/12,5 pontos|PONTOS TOTAIS ADQUIRIDOS|Margens de avaliação/);
  assert.match(f.detailBody.innerHTML,/DESEMPENHO FUNCIONAL[\s\S]*Aguardando avaliação/);
  assert.match(f.sources.innerHTML,/Histórico Vacinal/);
  assert.equal(f.recognition.textContent,'Mensagem da Bia');
  f.detail.close();
  assert.equal(f.detailBody.innerHTML,'');
  f.openSource('functionalAssessment');await turn();
  assert.match(f.detailBody.innerHTML,/<strong>Integrante:<\/strong> Bia/);
  f.detail.close();
  await f.choose('');assert.equal(f.owner.textContent,'Pessoa autenticada');assert.equal(f.recognition.textContent,'Mensagem própria');assert.match(f.sources.innerHTML,/Cadastro Profissional/);
 }finally{cleanup();}
});

test('missing FK session returns to central FA recovery without an individual Google button',async()=>{
 const f=ui({connected:false}),cleanup=await f.run();assert.equal(f.recovery(),1);
 assert.doesNotMatch(f.root.innerHTML,/functional-google-auth/);cleanup();
});

test('a first user without a readable snapshot can see Desempenho while generation runs',async()=>{
 const gate=deferred(),f=ui({initialReadFails:true,refresh:()=>gate.promise}),cleanup=await f.run();
 assert.match(f.root.innerHTML,/data-fk-source="performance"/);cleanup();gate.resolve();
});

test('refresh failure preserves the functional screen and reports stale sources',async()=>{
 const f=ui({initialReadFails:true,refresh:async()=>{throw Error('unavailable');}}),cleanup=await f.run();await turn();
 assert.match(f.status.textContent,/não puderam ser atualizadas/);assert.doesNotMatch(f.root.innerHTML,/data-fk-survey|Pesquisas institucionais/);cleanup();
});

test('FK refuses to show a snapshot with a different owner UID',async()=>{
 const f=ui({profileUid:'other-uid',refresh:()=>assert.fail('foreign profile must never be refreshed')});
 await f.run();
 assert.doesNotMatch(f.root.innerHTML,/Dados sincronizados|Cadastro Profissional/);
 assert.match(f.root.innerHTML,/Não foi possível confirmar/);
});

test('FK clears visible data when the destination session changes',async()=>{
 const f=ui();
 await f.run();
 await turn();
 assert.equal(f.owner.textContent,'Pessoa autenticada');
 assert.equal(f.recognition.textContent,'Mensagem própria');
 assert.match(f.root.innerHTML,/Cadastro Profissional/);
 f.changeFkUser('other-uid');
 assert.doesNotMatch(f.root.innerHTML,/Cadastro Profissional/);
 assert.equal(f.owner.hidden,true);
 assert.equal(f.recognition.hidden,true);
 assert.equal(f.recognition.textContent,'');
});


test('pending folder policy resolves FK authentication before showing any directory or reading personal records',async()=>{
 for(const connected of [false,true]){
  const retries=[];
  const f=ui({connected,folderAllowed:()=>false,folderState:()=>null,retryFunctionalFolderPolicy:uid=>retries.push(uid)});
  const cleanup=await f.run();
  assert.equal(f.recovery(),connected?0:1);
  assert.deepEqual(retries,connected?[person.uid]:[]);
  assert.doesNotMatch(f.root.innerHTML,/Biossegurança|data-fk-source/);
  assert.equal(f.paths.length,0);
  cleanup();
 }
});

test('inactive Funcional keeps the nested directory visible without starting source reads',async()=>{
 let refreshes=0;
 const f=ui({folderAllowed:()=>false,refresh:async()=>refreshes++});
 const cleanup=await f.run();
 assert.match(f.root.innerHTML,/<summary data-folder-state="inactive"><span>Biossegurança<\/span>[\s\S]*<summary data-folder-state="inactive"><span>Dosimetria<\/span>/);
 assert.match(f.root.innerHTML,/Pesquisas institucionais/);
 assert.doesNotMatch(f.root.innerHTML,/data-fk-dose-admin|iframe/);
 assert.equal(refreshes,0);
 cleanup();
});

test('inactive functional subfolder opens its status without launching a result request',async()=>{
 const f=ui({folderAllowed:id=>id!=='funcional/cadastro-profissional'});
 const cleanup=await f.run();
 assert.match(f.root.innerHTML,/data-fk-source="professionalRegistration"[^>]*>/);
 assert.doesNotMatch(f.root.innerHTML,/data-fk-source="professionalRegistration"[^>]*disabled/);
 f.openSource('professionalRegistration');
 assert.equal(f.detail.open,true);
 assert.match(f.root.innerHTML,/data-fk-source="professionalRegistration"[^>]*data-folder-state="inactive"/);
 assert.equal(f.detailTitle.textContent,'Cadastro Profissional');
 assert.doesNotMatch(f.detailBody.innerHTML,/data-fk-result|Consultando/);
 cleanup();
});

for(const administrator of [false,true]){
 test('completed climate and stress participation stays visible after folder closure for '+(administrator?'the administrator':'an effective member'),async()=>{
  const pendingProfile=deferred(),checked=[];
  const f=ui({administrator,initialReadFails:true,refresh:()=>pendingProfile.promise,
   folderAllowed:id=>administrator||!id.startsWith('funcional/pesquisas-institucionais/'),
   responseTopics:['climate','stress'],readResponseStatus:async request=>{
    checked.push([request.key,request.subjectUid]);
    return 'complete';
   }});
  const cleanup=await f.run();
  try{
   f.show('open-topics');await turn();
   for(const key of ['climate','stress'])assert.equal(f.card(key).dataset.responseStatus,'complete');
   assert.deepEqual(checked,[['climate',person.uid],['stress',person.uid]]);
   pendingProfile.resolve({uid:person.uid,sources:{}});await turn();
   for(const key of ['climate','stress'])assert.equal(f.card(key).dataset.responseStatus,'complete');
  }finally{
   pendingProfile.resolve({uid:person.uid,sources:{}});
   cleanup();
  }
 });
}

test('closed survey folders show only confirmed participation and keep their content blocked',async()=>{
 const checked=[];
 const f=ui({folderAllowed:id=>!id.startsWith('funcional/pesquisas-institucionais/')&&id!=='funcional/cadastro-profissional',
  responseTopics:['climate','stress','professionalRegistration'],readResponseStatus:async({key})=>{
   checked.push(key);
   if(key==='stress')throw Error('SOURCE_UNAVAILABLE');
   return 'unanswered';
  }});
 const cleanup=await f.run();
 try{
  f.show('open-topics');await turn();
  assert.equal(f.card('climate').dataset.responseStatus,'unanswered');
  assert.equal(f.card('stress').dataset.responseStatus,'');
  assert.deepEqual(checked,['climate','stress']);
  f.openSource('climate');await turn();
  assert.equal(f.detail.open,true);
  assert.equal(f.detailTitle.folderState,'inactive');
  assert.doesNotMatch(f.detailBody.innerHTML,/data-fk-result|Consultando/);
 }finally{cleanup();}
});

test('late survey participation from a previous selected profile cannot overwrite the current profile',async()=>{
 const pendingAna=deferred();
 const f=ui({administrator:true,folderAllowed:id=>!id.startsWith('funcional/pesquisas-institucionais/'),
  responseTopics:['climate','stress'],readResponseStatus:({subjectUid})=>
   subjectUid==='ana'?pendingAna.promise:Promise.resolve('unanswered')});
 const cleanup=await f.run();
 try{
  f.show('open-topics');await turn();
  f.openPicker();await turn();
  await f.choose('ana');await turn();
  await f.choose('bia');await turn();
  for(const key of ['climate','stress'])assert.equal(f.card(key).dataset.responseStatus,'unanswered');
  pendingAna.resolve('complete');await turn();
  assert.equal(f.owner.textContent,'Bia');
  for(const key of ['climate','stress'])assert.equal(f.card(key).dataset.responseStatus,'unanswered');
 }finally{
  pendingAna.resolve('complete');
  cleanup();
 }
});

test('FK waits for a confirmed summary, opens details once per batch and releases the listener',async()=>{
 const uid=person.uid,updatedAt=Date.now(),pending=deferred();
 const path='functionalPerformance/'+uid,root='functionalPerformanceDetails/'+uid;
 const score={uid,total:1,percentage:22,updatedAt};
 const scoreDocs=new Map([[path,pending.promise],[root,{uid,updatedAt,sections:[]}]]);
 const f=ui({administrator:true,scoreDocs}),cleanup=await f.run();
 try{
  f.openDetailedActivities();await turn();
  f.emit(path,{[uid]:score},{fromCache:true});
  f.emit(path,{[uid]:score},{hasPendingWrites:true});await turn();
  assert.deepEqual(f.paths.filter(p=>p.startsWith('functionalPerformance')),[path]);
  pending.resolve(score);await turn();
  f.emit(path,{[uid]:score});await turn();
  assert.deepEqual(f.paths.filter(p=>p.startsWith('functionalPerformance')),[path,root]);
  f.detail.close();await turn();assert.equal(f.live.has(path),false);
  f.openDetailedActivities();await turn();
  assert.deepEqual(f.paths.filter(p=>p.startsWith('functionalPerformance')),[path,root,path,root]);
 }finally{pending.resolve(score);cleanup();}
});

test('own functional editing is limited to professional registration and vaccination; surveys and other members remain read-only',async()=>{
 const participantForms={
  professionalRegistration:{folder:'consultas/cadastro-profissional'},
  vaccination:{folder:'consultas/biosseguranca/vacinacao'},
  climate:{folder:'consultas/pesquisas/clima'},
  stress:{folder:'consultas/pesquisas/estresse'},
  epidemiological:{folder:'consultas/epidemiologico'}
 };
 const f=ui({administrator:true,participantForms,folderAllowed:id=>id!=='consultas/biosseguranca/vacinacao'});
 const cleanup=await f.run();
 try{
  for(const key of Object.keys(participantForms)){
   f.openSource(key);
   assert.match(f.detailBody.innerHTML,/data-fk-result/);
   if(['professionalRegistration','vaccination'].includes(key)){
    assert.match(f.detailBody.innerHTML,new RegExp('data-fk-edit-own="'+key+'"'));
    if(key==='vaccination')assert.match(f.detailBody.innerHTML,/data-fk-edit-own="vaccination" hidden/);
   }else assert.doesNotMatch(f.detailBody.innerHTML,/data-fk-edit-own/);
   f.detail.close();
  }
  f.openPicker();await turn();
  await f.choose('ana');await turn();
  for(const key of Object.keys(participantForms)){
   f.openSource(key);
   assert.match(f.detailBody.innerHTML,/data-fk-result/);
   assert.doesNotMatch(f.detailBody.innerHTML,/data-fk-edit-own/);
   f.detail.close();
  }
 }finally{cleanup();}
});

function groupPeople(uid,group='team',items=[]){
 return [uid,'leader'].map((id,i)=>({uid:id,name:'Pessoa '+i,institutionalGroup:group,items:i?[]:items}));
}

function confirmedRanking(uid,group='team',admin=false,cutoff=1797000000000,points=24,max=40){
 return {group,canInspectAllActivityScores:admin,rankingMonitor:{cutoff},rules:[],totals:[],
  rows:[[uid,points],['leader',max]].map(([uid,total])=>({uid,total,institutionalGroup:group,updatedAt:cutoff,obligationCredits:[]}))};
}

test('o desempenho em atividades usa os totais completos de ambos os integrantes mesmo com percentual individual zero',async()=>{
 for(const admin of [false,true]){
  const uid=admin?'ana':person.uid,cutoff=Date.now(),path='functionalPerformance/'+uid;
  const items=[{kind:'SURVEY',activityId:'climate',edition:'2026',status:'COMPLETED',title:'Atividade',completedAt:100,deadlineAt:200}];
  const ranking=confirmedRanking(uid,'team',admin,cutoff,-5,40);
  ranking.totals=[{uid,cents:3100},{uid:'leader',cents:620}];
  const calls=[];
  const f=ui({administrator:admin,assessment:3.8,rankingPeople:groupPeople(uid,'team',items),
   scoreDocs:new Map([[path,{uid,total:-5,percentage:0,updatedAt:cutoff}]]),
   nativeRanking:async({fast})=>{calls.push(fast);return ranking;}}),cleanup=await f.run();
  try{
   if(admin){f.openPicker();await turn();await f.choose(uid);}
   f.openSource('performance');await turn();
   assert.match(f.detailBody.innerHTML,/data-state="ready">58,44%/);
   assert.match(f.detailBody.innerHTML,/27 pontos.*46,2/);
   assert.match(f.detailBody.innerHTML,/data-state="ready">95%/);
   assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">58,44%/);
   assert.match(f.detailBody.innerHTML,/Faixa amarela/);
   assert.doesNotMatch(f.detailBody.innerHTML,/47,5%|Pessoa 1/);
   f.show('activities');await turn();f.rankingButtons.children[0].onclick();await turn();
   assert.match(f.rankingResults.innerHTML,/46,2 pontos[\s\S]*27 pontos/);
   assert.deepEqual(calls,[false,true]);
  }finally{cleanup();}
 }
});

test('percentuais decimais e saldo zero ou negativo aparecem separadamente após a consolidação',async()=>{
 const uid=person.uid,path='functionalPerformance/'+uid;
 let stamp=Date.now(),points=80.25;
 const f=ui({assessment:3.5,rankingPeople:groupPeople(uid),nativeRanking:async()=>confirmedRanking(uid,'team',false,stamp,points,100)}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/data-state="ready">80,25%/);
  assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">80,25%/);
  for(points of [0,-1]){
   f.emit(path,{[uid]:{uid,total:points,percentage:0,updatedAt:++stamp}});await turn();
   f.openSource('performance');await turn();
   assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">0%/);
  }
 }finally{cleanup();}
});

test('leitura individual travada ou percentual parcial tardio não substituem o resultado completo',async()=>{
 const uid=person.uid,path='functionalPerformance/'+uid,pending=deferred();
 const f=ui({assessment:3.2,rankingPeople:groupPeople(uid),scoreDocs:new Map([[path,pending.promise]]),
  nativeRanking:async()=>confirmedRanking(uid)}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/data-state="ready">60%/);
  assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">60%/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Carregando|leader|Tentar novamente/);
  assert.ok(!f.paths.some(path=>path.startsWith('functionalPerformanceDetails')));
  pending.resolve({uid,total:0,percentage:0,updatedAt:1797000000000});await turn();
  assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">60%/);
 }finally{cleanup();pending.resolve();}
});

test('não atribui zero a uma falha e permite tentar novamente sem perder a avaliação',async()=>{
 const uid=person.uid,requests=[];
 const f=ui({assessment:3.2,rankingPeople:groupPeople(uid),nativeRanking:async({fast})=>{
  requests.push(fast);return requests.length===1?confirmedRanking('unrelated'):confirmedRanking(uid);
 }}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  assert.match(f.detailBody.innerHTML,/data-fk-retry-activity/);
  assert.match(f.detailBody.innerHTML,/data-tone="pending"/);
  assert.match(f.detailBody.innerHTML,/data-state="ready">80%/);
  f.show('retry-activity');await turn();
  assert.deepEqual(requests,[false,false]);
  assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">60%/);
  assert.doesNotMatch(f.detailBody.innerHTML,/data-fk-retry-activity/);
 }finally{cleanup();}
});

test('perfil selecionado usa somente seu grupo, seu UID e autorização administrativa confirmada',async()=>{
 for(const [uid,group,allowed] of [['ana','team',true],['bia','substitute',true],['ana','team',false]]){
  const groups=[];
  const f=ui({administrator:true,effectiveMember:false,assessment:3.2,rankingPeople:groupPeople(uid,group),nativeRanking:async input=>{
   groups.push(input.group);return confirmedRanking(uid,group,allowed);
  }}),cleanup=await f.run();
  try{
   f.openPicker();await turn();await f.choose(uid);f.openSource('performance');await turn();
   assert.deepEqual(groups,[group]);
   if(allowed){
    assert.match(f.detailBody.innerHTML,/functional-total-orb-value" data-state="ready">60%/);
    assert.match(f.detailBody.innerHTML,group==='team'?/dos efetivos/:/dos substitutos/);
   }else assert.match(f.detailBody.innerHTML,/data-state="unavailable"/);
  }finally{cleanup();}
 }
});

test('a resposta tardia é descartada ao fechar o diálogo ou trocar de perfil',async()=>{
 for(const swap of [false,true]){
  const pending=deferred();let signal;
  const f=ui({administrator:true,assessment:3.2,nativeRanking:async input=>{signal=input.signal;return pending.promise;}}),cleanup=await f.run();
  try{
   f.openPicker();await turn();await f.choose('ana');f.openSource('performance');await turn();
   if(swap)await f.choose('bia');
   else f.detail.close();
   assert.equal(signal.aborted,true);
   pending.resolve(confirmedRanking('ana','team',true));await turn();
   assert.equal(f.detailBody.innerHTML,'');
  }finally{cleanup();pending.resolve();}
 }
});

test('a classificação cancela a consulta lenta, tenta a via completa uma vez e se recupera automaticamente',async()=>{
 const timers=new Map(),requests=[],pending=deferred(),uid=person.uid;
 const clock={setTimeout(fn,ms){timers.set(ms,fn);return ms;},clearTimeout(ms){timers.delete(ms);}};
 const f=ui({clock,rankingPeople:groupPeople(uid),nativeRanking:async input=>{
  requests.push(input);return requests.length<3?pending.promise:confirmedRanking(uid);
 }}),cleanup=await f.run();
 try{
  enableVisibleRanking(f);
  f.show('activities');await turn();f.rankingButtons.children[0].onclick();await turn();
  timers.get(12000)();await turn();
  assert.equal(requests[0].signal.aborted,true);
  assert.deepEqual(requests.map(x=>x.fast),[true,false]);
  timers.get(25000)();await turn();
  assert.equal(requests[1].signal.aborted,true);
  assert.match(f.rankingResults.innerHTML,/demorou.*Nova tentativa automática/);
  assert.doesNotMatch(f.rankingResults.innerHTML,/Recarregar lista|data-ranking-refresh/);
  timers.get(15000)();
  await turn();assert.match(f.rankingResults.innerHTML,/data-fk-activity-person/);
  const list=f.rankingResults.innerHTML;
  pending.resolve(confirmedRanking('other'));await turn();
  assert.equal(f.rankingResults.innerHTML,list);
 }finally{pending.resolve();cleanup();}
});

test('duas leituras sem resposta encerram o carregamento e descartam a resposta tardia',async()=>{
 const uid=person.uid,path='functionalPerformance/'+uid;
 const first=deferred(),second=deferred(),timers=new Map();
 const clock={setTimeout(fn,ms){timers.set(ms,fn);return ms;},clearTimeout(ms){timers.delete(ms);}};
 let signal;
 const f=ui({assessment:3.2,clock,scoreDocs:new Map([[path,first.promise]]),
  nativeRanking:async input=>{signal=input.signal;return second.promise;}}),cleanup=await f.run();
 try{
  f.openSource('performance');await turn();
  f.emit(path,{[uid]:{uid,total:1,percentage:1,updatedAt:Date.now()}},{fromCache:true});
  timers.get(30000)();await turn();
  assert.equal(signal.aborted,true);
  second.resolve(confirmedRanking(uid));await turn();
  assert.match(f.detailBody.innerHTML,/data-fk-retry-activity/);
  assert.match(f.detailBody.innerHTML,/data-state="unavailable">Indisponível/);
  assert.doesNotMatch(f.detailBody.innerHTML,/Carregando|functional-total-orb-value" data-state="ready">60%/);
 }finally{cleanup();first.resolve();second.resolve();}
});
