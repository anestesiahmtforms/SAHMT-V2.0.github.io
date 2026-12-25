const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const source = readFileSync(join(__dirname, '../src/main.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {let resolve,reject; const promise = new Promise((a,b) => {resolve = a;reject=b;}); return {promise,resolve,reject};};
async function harness({kind='events',pendingRead}={}) {
  const {createReportRuntime}=await import('../src/report-runtime.js');
  const {isValidDateKey}=await import('../src/schedule-date.js');
  const {checklistScoringDayExemption}=await import('../src/checklist-calendar.js');
  const {scheduleReleaseIdentity}=await import('../src/communication-operational-notices.js');
  const {mergeReportPendingRecords}=await import('../src/report-pending.js');
  const nodes=new Map(), subscriptions=[], paints=[], stops=[], pendingReads=[], timers=new Map();
  let route=kind, renders=0, timerId=0;
  const element = extra=>({isConnected:true,innerHTML:'',textContent:'',disabled:false,querySelector:()=>null,replaceChildren(){this.innerHTML='';},append(){},classList:{values:new Set(),toggle(name,on){on?this.values.add(name):this.values.delete(name);}},...extra});
  for(const [module,prefix] of [['events','event'],['labels','label'],['checklist','checklist']]) {
    nodes.set('#'+prefix+'-report-dialog',element({open:module===kind}));
    nodes.set('#'+prefix+'-report-results',element());
    nodes.set('#'+prefix+'-report-day',element({value:'2026-10-02'}));
    nodes.set('#'+prefix+'-report-month',element({value:'2026-09'}));
    nodes.set('#'+prefix+'-report-sync',element());
  }
  nodes.set('#module-content',element()); nodes.set('#checklist-month',element({value:'2026-09'}));
  const ctx=vm.createContext({scheduleReleaseIdentity,updateOutboxStatus:async()=>{},createConnectionLifecycle:()=>({sessionChanged(){},recover(){}}),googleProjectAuthEnabled:false,googleAccessPanel:null,pendingSyncBanner:{reset(){}},
    session:{status:'signed-in',user:{uid:'user-a'},profile:{displayName:'Pessoa fictícia A',sigla:'AA',role:'administrador_app',active:true,access:true,permissions:{admin:true,eventsRead:true,eventsWrite:true,eventsManage:true,labelsRead:true,labelsWrite:true,labelsManage:true,checklistRead:true,checklistWrite:true,checklistSign:true,checklistManage:true}}},
    scheduleGridObserver:null, cleanupCurrentModule:null,evaluationModuleGeneration:0,operationalDrafts:{flush:async()=>{}},
    appFeatures:{events:true,labels:true,checklist:true}, appFeaturesUid:'user-a', appFeaturesLoadSequence:0,
    appFeaturesRefreshPromise:null, appFeaturesRefreshPromiseUid:'', lastForcedAppFeaturesRefresh:{uid:'',at:0},
    DEFAULT_APP_FEATURES:{events:true,labels:true,checklist:true},
    currentRoute:()=>route, featureEnabledForRoute:(value,features)=>features[value]!==false,
    isOfflineRuntimeForced:()=>false, isFirestoreCacheFallbackError:()=>false, setOfflineRuntimeMode() {}, onlineValidationRequired:false, backendFailureDisplayed:false, operationalBackend:{snapshot:()=>({code:''})},
    operationalReportCacheId:()=>'', checklistCacheId:()=>'', checklistCachedCatalogMatches:()=>false,
    readFreshSafeCache:async()=>null, writeSafeCache:async()=>{}, confirmQueuedOperation:async()=>false,
    eventReportMode:'daily',labelReportMode:'daily',checklistReportMode:'daily',eventReportCursor:null,labelReportCursor:null,
    eventReportSourceRecords:[],eventReportStale:false,loadedEventReportRecords:[],loadedLabelRecords:[],checklistReportContext:null,
    navigator:{onLine:true}, document:{querySelector:selector=>nodes.get(selector)||null,createElement:()=>element({dataset:{}})},
    todayInputValue:()=> '2026-10-02', escapeHtml:String, createReportRuntime, mergeReportPendingRecords, isValidDateKey, checklistScoringDayExemption,
    listUnsettledOperations:async uid=>{pendingReads.push(uid);return pendingRead?pendingRead.promise:[];},
    startupReports:{takeLive:()=>null,clear(){},holdLive(){}},
    fakeSubscribe:(module,scope,hooks)=>{const index=subscriptions.length;subscriptions.push({kind:module,scope,hooks});return()=>stops.push(index);},
    renderEventReportRecords:()=>paints.push({kind:'events',records:[...ctx.eventReportSourceRecords]}),
    renderLiveLabelReport:(data,scope)=>paints.push({kind:'labels',data,scope}),
    loadDailyChecklist:(stations,day,data,scope)=>paints.push({kind:'checklist',stations,day,data,scope}),
    loadMonthlyChecklist:(stations,data,scope)=>paints.push({kind:'checklist',stations,data,scope}),
    setTimeout:callback=>{const id=++timerId;timers.set(id,callback);return id;},clearTimeout:id=>timers.delete(id),
    startupBannerActive:false,yearEndStartup:{setSession(){}},notice:'',labelManualConfirmation:{},scheduleOutboxRetry(){},preloadStartupReports(){},preloadOperationalDataWhenIdle(){},syncOutbox(){},
    revalidateOnlineSession(){},render:async()=>{renders++;}, normalizeAppFeatures:features=>({...features}),mockLite:{readAppFeatures:async()=>({...ctx.appFeatures})},console
  });
  ctx.checklistIdentityProfile=()=>ctx.session.profile;
  ctx.can=permission=>ctx.session.status==='signed-in'&&ctx.session.profile.active!==false&&ctx.session.profile.access!==false&&ctx.session.profile.permissions?.[permission]===true;
  let helpers=source.slice(source.indexOf('// Report state is transient'),source.indexOf('function escapeHtml('))
    + source.slice(source.indexOf('function canManageScheduleEvents('),source.indexOf('function renderSchedulePositionGrid('));
  helpers=helpers.replace('subscribe: subscribeLiveReport,','subscribe: fakeSubscribe,');
  vm.runInContext(helpers+'\nglobalThis.testReports={liveReports,reportStates,reportPayloads,reportWaiters,reportPaintKeys,setContext:value=>checklistReportContext=value,setResponsibility:value=>checklistResponsibilityLive=value,getContext:()=>checklistReportContext,setConference:value=>checklistConferenceLive=value,setRotation:value=>checklistRotationLive=value};',ctx);
  const sessions=source.slice(source.indexOf('function sessionChanged('),source.indexOf("window.addEventListener('hashchange'"));
  vm.runInContext(sessions.replaceAll("await import('./data-lite.js')",'mockLite'),ctx);
  const next=(data,{index=subscriptions.length-1,sourceKey='report',...metadata}={})=>subscriptions[index].hooks.next(sourceKey,{data,complete:true,fromCache:false,hasPendingWrites:false,...metadata});
  const payload=(id,fields={})=>({records:id?[{id,date:'2026-10-02',active:true,version:1,createdByUid:'user-a',...fields}]:[],nextCursor:null});
  const close=()=>ctx.testReports.liveReports.clear('test-end');
  return {ctx,nodes,subscriptions,paints,stops,pendingReads,next,payload,close,route:value=>{route=value;},renders:()=>renders};
}

function confirmedRotation(scope) {
  return {key:scope.key,ready:true,current:true,fromCache:false,hasPendingWrites:false,
    rotation:{name:'Escalado fictício',sigla:'AA',position:1}};
}

test('relatório diário mostra Checklist por demanda em fins de semana e nos feriados cadastrados',async()=>{
  const h=await harness({kind:'checklist'});
  h.ctx.todayInputValue=()=> '2027-01-04';
  const dateInput=h.nodes.get('#checklist-report-day'), status={textContent:'',classList:{
    classes:new Set(),toggle(name,active){if(active)this.classes.add(name);else this.classes.delete(name);}
  }};
  h.nodes.set('#checklist-rotation-name',status);
  const color='checklist-rotation-name--by-demand';
  try {
    for(const day of ['2026-12-05','2026-12-06','2026-11-20','2026-04-03','2025-08-15','2026-12-08','2026-12-09','2026-12-23','2026-12-24','2026-12-28','2026-12-31','2027-01-03','2027-01-04']){
      dateInput.value=day;
      const open=h.ctx.startReportLive('checklist');await settle();
      const {scope}=h.subscriptions.at(-1);
      h.ctx.testReports.setRotation(confirmedRotation(scope));
      h.ctx.updateChecklistResponsibilityUI();
      const onDemand=!['2026-12-09','2026-12-23','2027-01-04'].includes(day);
      assert.equal(status.textContent,onDemand?'Checklist por demanda':'Escalado fictício',day);
      assert.equal(status.classList.classes.has(color),onDemand,day);
      h.ctx.closeReportLive('checklist');assert.equal(await open,false);
    }
  } finally {h.close();}
});

test('integração main: dia A → B descarta A atrasado e encerra o listener antes de consultar B',async()=>{
  const h=await harness();
  const a=h.ctx.startReportLive('events'); await settle();
  h.nodes.get('#event-report-day').value='2026-10-01';
  const b=h.ctx.startReportLive('events'); await settle();
  assert.deepEqual(h.stops,[0]); assert.equal(h.subscriptions[1].scope.from,'2026-10-01');
  h.next(h.payload('B',{date:'2026-10-01'}),{index:1}); assert.equal(await b,true); assert.equal(await a,false);
  h.next(h.payload('A'),{index:0});
  assert.equal(h.paints.at(-1).records[0].id,'B'); assert.equal(h.paints.some(p=>p.records?.[0]?.id==='A'),false);
  h.close();
});

test('integração main: saída da rota, troca de usuário e revogação invalidam snapshots do dono anterior',async()=>{
  for(const mutation of [h=>h.route('labels'),h=>{h.ctx.session.user.uid='user-b';},h=>{h.ctx.session.profile.permissions.eventsRead=false;h.ctx.session.profile.permissions.eventsWrite=false;}]) {
    const h=await harness(); const open=h.ctx.startReportLive('events');await settle();
    const scope=h.subscriptions[0].scope;mutation(h); assert.equal(h.ctx.reportScopeCurrent(scope),false);
    h.next(h.payload('privado'));assert.equal(h.paints.length,0); assert.deepEqual(h.stops,[0]);h.close();
    // A closed scope settles through closeReportLive without leaking stale data.
    h.ctx.closeReportLive('events');assert.equal(await open,false);
  }
});

test('integração main: mês escolhido governa período mensal de Eventos, Etiquetas e Checklist',async()=>{
  for(const kind of ['events','labels','checklist']) {
    const h=await harness({kind});h.ctx[kind==='events'?'eventReportMode':kind==='labels'?'labelReportMode':'checklistReportMode']='monthly';
    const scope=h.ctx.makeReportScope(kind);assert.equal(scope.from,'2026-09-01');assert.equal(scope.to,'2026-09-30');assert.equal(scope.month,'2026-09');
    assert.equal(h.ctx.reportScopeCurrent(scope),true);h.close();
  }
});

test('integração main: confirmação verde aguarda servidor e leitura da fila offline',async()=>{
  const pending=deferred(),h=await harness({pendingRead:pending});const open=h.ctx.startReportLive('events');await settle();
  const indicator=h.nodes.get('#event-report-sync');
  h.next(h.payload('item'));assert.equal(indicator.classList.values.has('label-report-sync--synced'),false);
  assert.match(indicator.textContent,/pendentes|Atualizando/);
  pending.resolve([]);await settle();assert.equal(await open,true);
  assert.equal(indicator.classList.values.has('label-report-sync--synced'),true);assert.match(indicator.textContent,/Confirmado pelo servidor/);
  h.next(h.payload('item'),{fromCache:true});assert.equal(indicator.classList.values.has('label-report-sync--synced'),false);
  h.next(h.payload('item',{hasPendingWrites:true}),{hasPendingWrites:true});assert.equal(indicator.classList.values.has('label-report-sync--synced'),false);assert.match(indicator.textContent,/pendentes/);
  h.ctx.testReports.liveReports.setOnline(false);assert.match(indicator.textContent,/Sem conexão/);h.close();
});

test('integração main: Checklist incompleto ou catálogo pendente nunca confirma nem permite assinatura',async()=>{
  const h=await harness({kind:'checklist'});const open=h.ctx.startReportLive('checklist');await settle();
  const catalog={records:[{id:'arsenal',order:1}],truncated:false},report={records:[],priorRecords:[],nextCursor:null,historyIncomplete:true,truncated:false};
  h.next(catalog,{sourceKey:'catalog'});h.next(report);await open;
  const scope=h.subscriptions[0].scope,indicator=h.nodes.get('#checklist-report-sync');
  h.ctx.testReports.setRotation(confirmedRotation(scope));
  h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'current'});h.ctx.testReports.setResponsibility({key:scope.key,confirmed:true,responsible:{name:'Pessoa fictícia'}});
  assert.equal(indicator.classList.values.has('label-report-sync--synced'),false);assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),false);
  h.next({...report,historyIncomplete:false});assert.equal(indicator.classList.values.has('label-report-sync--synced'),true);assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),true);
  h.next(catalog,{sourceKey:'catalog',hasPendingWrites:true});assert.equal(indicator.classList.values.has('label-report-sync--synced'),false);assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),false);
  h.next({...catalog,truncated:true},{sourceKey:'catalog'});assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),false);h.close();
});

test('integração main: ciência preparada exige o mesmo conteúdo, sem depender do nome do rodízio',async()=>{
  const h=await harness({kind:'checklist'});const open=h.ctx.startReportLive('checklist');await settle();
  h.next({records:[],truncated:false},{sourceKey:'catalog'});h.next({records:[],priorRecords:[],historyIncomplete:false,truncated:false});await open;
  const scope=h.subscriptions[0].scope, responsible={name:'Pessoa fictícia A'};
  h.ctx.testReports.setRotation(confirmedRotation(scope));
  h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'before'});h.ctx.testReports.setResponsibility({key:scope.key,confirmed:true,responsible});
  const signature=h.ctx.reportFingerprint(responsible);assert.equal(h.ctx.checklistSignatureCurrent(scope,'before',signature),true);
  h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'after'});assert.equal(h.ctx.checklistSignatureCurrent(scope,'before',signature),false);
  h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'before'});h.ctx.testReports.setResponsibility({key:scope.key,confirmed:true,responsible:{name:'Pessoa fictícia B'}});
  assert.equal(h.ctx.checklistSignatureCurrent(scope,'before',signature),true);h.close();
});

test('integração main: append aumenta janela sem apagar cartões; reload mantém tamanho já carregado',async()=>{
  const h=await harness();const a=h.ctx.startReportLive('events');await settle();h.next({...h.payload('first'),nextCursor:{nextLimit:200}});await a;
  const target=h.nodes.get('#event-report-results');target.innerHTML='cartões preservados';
  const b=h.ctx.startReportLive('events',{append:true});await settle();
  assert.equal(h.subscriptions[1].scope.loadedLimit,200);assert.equal(target.innerHTML,'cartões preservados');
  h.next({...h.payload('second'),nextCursor:{nextLimit:300}});await b;
  assert.equal(h.ctx.makeReportScope('events').loadedLimit,200);assert.equal(h.ctx.makeReportScope('events',{append:true}).loadedLimit,300);h.close();
});

test('integração main: snapshots idênticos não refazem cartões e exclusão remove o item da projeção',async()=>{
  const h=await harness();const a=h.ctx.startReportLive('events');await settle();h.next(h.payload('item'));await a;
  const count=h.paints.length;h.next(h.payload('item'));assert.equal(h.paints.length,count);
  h.next(h.payload(null));assert.equal(h.paints.at(-1).records.length,0);h.close();
});

test('integração main: primeiro perfil idêntico e configuração repetida preservam a tela e o listener',async()=>{
  const h=await harness();const a=h.ctx.startReportLive('events');await settle();h.next(h.payload('item'));await a;
  const before=h.renders(),session=JSON.parse(JSON.stringify(h.ctx.session));
  h.ctx.sessionChanged(session);await h.ctx.refreshAppFeatures('user-a',true);
  assert.equal(h.renders(),before);assert.equal(h.subscriptions.length,1);assert.deepEqual(h.stops,[]);
  const revoked=JSON.parse(JSON.stringify(h.ctx.session));revoked.profile.permissions.eventsRead=false;revoked.profile.permissions.eventsWrite=false;
  h.ctx.sessionChanged(revoked);assert.equal(h.renders(),before+1);assert.equal(h.ctx.reportScopeCurrent(h.subscriptions[0].scope),false);
  h.ctx.testReports.liveReports.get('events');assert.deepEqual(h.stops,[0]);h.close();
});

test('integração main: pré-carga do dia atual transfere o mesmo listener ao relatório sem consulta duplicada',async()=>{
  const h=await harness(); const warm=h.ctx.makeReportScope('events',{warm:true});
  const lease=h.ctx.testReports.liveReports.warm('events',warm);await settle();h.next(h.payload('pré-carregado'));
  assert.equal(h.paints.length,0);assert.equal(h.subscriptions.length,1);
  const open=h.ctx.startReportLive('events');assert.equal(h.subscriptions.length,1);assert.equal(await open,true);
  assert.equal(h.subscriptions.length,1);assert.equal(h.pendingReads.length,1);assert.equal(h.paints.at(-1).records[0].id,'pré-carregado');
  lease.close();assert.deepEqual(h.stops,[]);h.close();
});

async function signatureHarness({checked = true} = {}) {
  const {checklistConferenceReadiness} = await import('../src/checklist-date.js');
  const h=await harness({kind:'checklist'}),waiting=deferred();
  const open=h.ctx.startReportLive('checklist');await settle();
  const stations=[{id:'arsenal-fictício',name:'Arsenal fictício',active:true,order:1}],result={records:checked?[{id:'checked-today',stationId:'arsenal-fictício',date:'2026-10-02',condition:'SIM'}]:[],priorRecords:[],historyIncomplete:false,truncated:false};
  h.next({records:stations,truncated:false},{sourceKey:'catalog'});h.next(result);await open;
  const scope=h.subscriptions[0].scope;
  h.ctx.testReports.setResponsibility({key:scope.key,confirmed:true,responsible:{name:'Responsável fictício'}});
  h.ctx.testReports.setRotation(confirmedRotation(scope));
  h.ctx.testReports.setConference({key:scope.key,ready:true,fromCache:false,hasPendingWrites:false,confirmation:null});
  const small=()=>({isConnected:true,disabled:false,textContent:'',innerHTML:'',focus(){},replaceChildren(){this.innerHTML='';},querySelector:()=>null,addEventListener(){}});
  for(const selector of ['#checklist-signature-prepare','#checklist-signature-status','#checklist-signature-preview','#checklist-responsible-name','#checklist-preceptor-name','#checklist-confirmation-title']) h.nodes.set(selector,small());
  const dialog=small();dialog.open=false;dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};h.nodes.set('#checklist-confirmation-dialog',dialog);
  const close=small();dialog.querySelector=selector=>selector==='form[method=dialog] button'?close:null;
  const content=h.nodes.get('#module-content');content.querySelector=selector=>h.nodes.get(selector)||null;content.querySelectorAll=()=>[];
  Object.assign(h.ctx,{checklistConferenceReadiness,checklistDayMode:()=> 'today', stationIsInDateRange:()=>true,stationIsValidOn:()=>true,summarizeChecklistDay:()=>({}),resolveChecklistDayRecord:()=>null,sortChecklistStationsForDisplay:value=>[...value],
    checklistArsenalFunction:()=>'',checklistArsenalButtonLabel:station=>station.name,interactionDateTime:String,formatRecordDate:String,reconcileReportMarkup:(target,html)=>{target.innerHTML=html;},
    fgChecklistEnabled:true,isChecklistScienceOpen:()=>true,mockConferencePreparation:{prepareFgConference:async()=> 'FG_CONFERENCE_SCHEDULED'},
    mockSignature:{previewChecklistSignatureRequest:()=>waiting.promise}});
  const daily=source.slice(source.indexOf('async function loadDailyChecklist('),source.indexOf('function revealChecklistStation('))
    .replaceAll("await import('./data.js')",'mockSignature').replaceAll("await import('./fg-science-dispatch.js')",'mockConferencePreparation');
  vm.runInContext(daily,h.ctx);await h.ctx.loadDailyChecklist(stations,scope.day,result,scope);
  return {...h,scope,waiting,prepare:h.nodes.get('#checklist-signature-prepare'),status:h.nodes.get('#checklist-signature-status'),preview:h.nodes.get('#checklist-signature-preview'),dialog};
}

test('integração main: erro tardio de preview não apaga rascunho nem aviso da revisão nova',async()=>{
  const h=await signatureHarness();const pending=h.prepare.onclick();
  await settle();
  h.preview.innerHTML='Justificativa preservada';h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'outra revisão'});
  h.ctx.invalidateChecklistSignature('O relatório mudou. Revise a revisão nova.');
  h.waiting.reject(new Error('Falha da consulta antiga'));await pending;
  assert.equal(h.status.textContent,'O relatório mudou. Revise a revisão nova.');assert.equal(h.preview.innerHTML,'Justificativa preservada');assert.equal(h.prepare.disabled,true);h.close();
});

test('integração main: preview sem ownership não substitui rascunho mesmo na mesma revisão',async()=>{
  const h=await signatureHarness();const pending=h.prepare.onclick();
  await settle();
  h.dialog._checklistSignatureRequest={};h.preview.innerHTML='Rascunho da consulta nova';h.status.textContent='Consulta nova';
  h.waiting.resolve({requestStatus:'PENDING_VALIDATION'});await pending;
  assert.equal(h.preview.innerHTML,'Rascunho da consulta nova');assert.equal(h.status.textContent,'Consulta nova');h.close();
});

test('conferência usa o módulo de dados do Checklist sem adaptador tardio',async()=>{
  const daily=source.slice(source.indexOf('async function loadDailyChecklist('),source.indexOf('function revealChecklistStation('));
  assert.doesNotMatch(daily,/import\('\.\/checklist-signature\.js'\)/);
  assert.match(daily,/previewChecklistSignatureRequest: getChecklistSignaturePreview, createChecklistSignatureRequest: signChecklistReport/);
  const h=await signatureHarness(),pending=h.prepare.onclick();
  h.waiting.reject(new Error('Importing a module script failed.'));await pending;
  assert.match(h.status.textContent,/Não foi possível carregar a conferência/);
  assert.doesNotMatch(h.status.textContent,/Importing a module/);h.close();
});

test('conferência concluída pinta o botão, mantém o nome e impede reabrir o modal',async()=>{
  for(const kind of ['scheduled','alternate']) {
    const h=await signatureHarness(),classes=new Set();
    h.prepare.classList={toggle:(name,enabled)=>enabled?classes.add(name):classes.delete(name)};
    const name={textContent:'',hidden:true};h.nodes.set('#checklist-conference-signer',name);
    h.ctx.testReports.setConference({key:h.scope.key,ready:true,fromCache:false,confirmation:{kind,signerName:'Nome registrado'}});
    h.ctx.updateChecklistResponsibilityUI();
    assert.equal(h.prepare.disabled,true);assert.equal(name.textContent,'Nome registrado');assert.equal(name.hidden,false);
    assert.equal(classes.has('checklist-confirmation-button--'+kind),true);
    await h.prepare.onclick();assert.equal(h.dialog.open,false);h.close();
  }
});

test('arsenal ativo sem checagem hoje bloqueia abertura e uma mudança posterior invalida confirmação',async()=>{
  const missing=await signatureHarness({checked:false});
  assert.equal(missing.prepare.disabled,true);await missing.prepare.onclick();assert.equal(missing.dialog.open,false);missing.close();
  const complete=await signatureHarness();
  assert.equal(complete.ctx.checklistSignatureCurrent(complete.scope,complete.ctx.testReports.getContext().fingerprint),true);
  const context=complete.ctx.testReports.getContext();
  complete.ctx.testReports.setContext({...context,conferenceComplete:false});complete.ctx.updateChecklistResponsibilityUI();
  assert.equal(complete.prepare.disabled,true);
  assert.equal(complete.ctx.checklistSignatureCurrent(complete.scope,context.fingerprint),false);complete.close();
});

test('rodízio ausente, desatualizado ou inválido bloqueia a abertura da conferência',async()=>{
  const cases=[()=>null,valid=>({...valid,current:false}),valid=>({...valid,key:'outro-dia'}),
    valid=>({...valid,fromCache:true}),valid=>({...valid,hasPendingWrites:true}),
    valid=>({...valid,error:Error('Escala indisponível')}),valid=>({...valid,rotation:{...valid.rotation,sigla:''}}),
    valid=>({...valid,rotation:{...valid.rotation,position:0}}),valid=>({...valid,rotation:{...valid.rotation,position:31}})];
  for(const invalid of cases) {
    const h=await signatureHarness();h.ctx.testReports.setRotation(invalid(confirmedRotation(h.scope)));
    h.ctx.updateChecklistResponsibilityUI();h.waiting.resolve({requestStatus:'PENDING_VALIDATION'});
    await h.prepare.onclick();assert.equal(h.dialog.open,false);assert.equal(h.prepare.disabled,true);h.close();
  }
});

test('perder o rodízio depois do preview impede gravar pedido imutável sem escalado',async()=>{
  const h=await signatureHarness(),writes=[];let confirmClick;
  const confirm={disabled:false,addEventListener:(_event,callback)=>{confirmClick=callback;}};
  h.preview.querySelector=selector=>selector==='#checklist-signature-confirm'?confirm:null;
  h.ctx.mockSignature.createChecklistSignatureRequest=async request=>{writes.push(request);};
  h.waiting.resolve({requestStatus:'',revision:'a'.repeat(64)});await h.prepare.onclick();
  assert.equal(h.dialog.open,true);assert.equal(typeof confirmClick,'function');
  h.ctx.testReports.setRotation({...confirmedRotation(h.scope),current:false});
  await confirmClick();assert.equal(writes.length,0);h.close();
});

function catalogAdapterHarness({catalogGate, scopeOwned=true}={}) {
  const stations=Array.from({length:28},(_,index)=>({id:'fictício-'+String(index+1).padStart(2,'0'),name:'Arsenal fictício '+(index+1),active:true,order:index+1}));
  const ids=stations.map(station=>station.id).sort(),initial={stationIds:ids,records:[{id:'safe-answer',stationId:ids[0],condition:'NAO',date:'2026-10-02'}],priorRecords:[]};
  const catalogs=[],reports=[],events=[],writes=[],reads=[],stops=[],conferences=[],rotations=[],deadlines=[];let owned=scopeOwned;
  const ctx=vm.createContext({googleProjectAuthEnabled:false,
    checklistCatalogLive:null,checklistResponsibilityLive:null,stationIsInDateRange:()=>true,can:()=>false,
    session:{status:'signed-in',user:{uid:'user-a'},profile:{sigla:'AA'}},checklistConferenceLive:null,checklistRotationLive:null,
    checklistCacheId:scope=>scope.mode==='daily'?scope.day:'month:'+scope.month,checklistCachedCatalogMatches:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
    readOperationalDraft:async()=>null,checklistLocalIntent:null,
    setTimeout:fn=>{deadlines.push(fn);return deadlines.length;},clearTimeout(){},
    mockConference:{watchChecklistConference:async(options,next)=>{conferences.push({options,next});return()=>stops.push('conference');}},
    mockRotation:{watchChecklistRotation:async(options,next,error)=>{rotations.push({options,next,error});return()=>stops.push('rotation');}},
    isOfflineRuntimeForced:()=>false, isFirestoreCacheFallbackError:()=>false, navigator:{onLine:true},subscribeReportWithDeadline:({subscribe,callbacks})=>subscribe(callbacks),
    mockCatalog:{watchChecklistStations:async(next,error)=>{catalogs.push({next,error});return()=>stops.push('catalog');}},
    mockChecklist:{watchChecklistReport:async(options,next,error)=>{const index=reports.length;reports.push({options,next,error});return()=>stops.push('report:'+index);}},
    mockCache:{readSafeCache:async(uid,type,key)=>{reads.push({uid,type,key});return type==='stations'?(catalogGate?catalogGate.promise:{data:stations}):type==='checklists'?{data:initial}:null;},writeSafeCache:async(uid,type,key,data)=>{writes.push({uid,type,key,data});}},
    reportFingerprint:JSON.stringify,invalidateChecklistSignature(){},updateChecklistResponsibilityUI(){}
  });
  ctx.checklistIdentityProfile=()=>ctx.session.profile;
  ctx.readFreshSafeCache=(...args)=>ctx.mockCache.readSafeCache(...args);
  let adapter=source.slice(source.indexOf('async function emitCachedOfflineReport('),source.indexOf('function receiveLiveReport('));
  adapter=adapter.replaceAll("import('./report-live-data.js')",'Promise.resolve(mockCatalog)').replaceAll("import('./checklist-report-listener.js')",'Promise.resolve(mockChecklist)').replaceAll("import('./outbox.js')",'Promise.resolve(mockCache)');
  adapter=adapter.replaceAll("import('./checklist-conference-listener.js')",'Promise.resolve(mockConference)').replaceAll("import('./checklist-rotation-listener.js')",'Promise.resolve(mockRotation)');
  vm.runInContext(adapter,ctx);
  const scope={kind:'checklist',module:'checklist',key:'checklist:user-a:today',uid:'user-a',day:'2026-10-02',mode:'daily',isAdmin:false,from:'2026-10-02',to:'2026-10-02',pageSize:1000};
  const subscribe=()=>ctx.subscribeLiveReport('checklist',scope,{isCurrent:()=>owned,next:(key,event)=>events.push({key,event}),error:error=>{throw error;}});
  const emit=(records=[],metadata={})=>catalogs[0].next({records,fromCache:true,hasPendingWrites:false,truncated:false,serverConfirmed:false,...metadata});
  return {ctx,scope,stations,ids,initial,catalogs,reports,events,writes,reads,stops,conferences,rotations,deadlines,subscribe,emit,revoke:()=>{owned=false;},lastCatalog:()=>events.filter(item=>item.key==='catalog').at(-1)?.event};
}

test('adapter real Checklist ignores the initial SDK cache until server data arrives',async()=>{
 const h=catalogAdapterHarness(),close=await h.subscribe();await settle();h.emit();await settle();
 assert.equal(h.lastCatalog(),undefined);assert.equal(h.reports.length,0);assert.equal(h.writes.length,0);close();
});

test('adapter real Checklist: catálogo vazio confirmado no servidor substitui baseline e encerra históricos antigos',async()=>{
  const h=catalogAdapterHarness(),close=await h.subscribe();await settle();h.emit();await settle();
  h.emit([],{fromCache:false,serverConfirmed:true});await settle();
  assert.equal(h.lastCatalog().data.records.length,0);assert.equal(h.lastCatalog().fromCache,false);
  assert.deepEqual(Array.from(h.reports.at(-1).options.stationIds),[]);assert.equal(h.stops.includes('report:0'),false);
  assert.equal(h.writes.length,1);assert.equal(h.writes[0].data.length,0);close();
});

test('adapter real Checklist: grava cache seguro apenas de catálogo confirmado, completo e sem writes locais',async()=>{
  const h=catalogAdapterHarness(),close=await h.subscribe();
  h.emit(h.stations);await settle();assert.equal(h.writes.length,0);
  h.emit(h.stations,{fromCache:false,hasPendingWrites:true});await settle();assert.equal(h.writes.length,0);
  h.emit(h.stations,{fromCache:false,truncated:true});await settle();assert.equal(h.writes.length,0);
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();assert.equal(h.writes.length,1);
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();assert.equal(h.writes.length,1);
  close();h.emit([],{fromCache:false,serverConfirmed:true});await settle();assert.equal(h.writes.length,1);
});

test('adapter real Checklist: fechamento cancela a consulta independente e ignora cache seguro tardio',async()=>{
  const gate=deferred(),h=catalogAdapterHarness({catalogGate:gate});const close=await h.subscribe();await settle();
  assert.equal(h.catalogs.length,1);
  h.revoke();close();gate.resolve({data:h.stations});await settle();
  assert.ok(h.stops.includes('catalog'));assert.equal(h.reports.length,0);assert.equal(h.events.length,0);assert.equal(h.writes.length,0);
});

test('adapter real Checklist: relatório interrompe os listeners depois do snapshot completo',async()=>{
  const h=catalogAdapterHarness();h.scope.mode='monthly';h.scope.day=null;h.scope.month='2026-10';
  const close=await h.subscribe();
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();
  assert.equal(h.reports.length,1);
  h.reports[0].next({records:[],priorRecords:[],stationIds:h.ids,ready:true,confirmed:true,fromCache:false,hasPendingWrites:false,historyIncomplete:false,truncated:false});
  assert.ok(h.stops.includes('catalog'));
  assert.equal(h.stops.includes('report:0'),false);
  close();
});

test('daily report stops static readers but receives another preceptor until report closes',async()=>{
  const h=catalogAdapterHarness(),close=await h.subscribe();
  const meta={ready:true,fromCache:false,hasPendingWrites:false,error:null};
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();
  h.rotations[0].next({...meta,current:true});h.conferences[0].next({...meta,confirmation:null});
  h.reports[0].next({records:[],priorRecords:[],stationIds:h.ids,...meta,confirmed:true,historyIncomplete:false,truncated:false});
  assert.ok(h.stops.includes('catalog'));assert.equal(h.stops.includes('report:0'),false);assert.ok(h.stops.includes('rotation'));
  assert.equal(h.stops.includes('conference'),false);
  h.conferences[0].next({...meta,confirmation:{signerName:'Another preceptor',kind:'alternate',validated:false}});
  assert.equal(h.ctx.checklistConferenceLive.confirmation.signerName,'Another preceptor');
  close();assert.ok(h.stops.includes('conference'));
  h.conferences[0].next({...meta,confirmation:{signerName:'Stale callback'}});
  assert.equal(h.ctx.checklistConferenceLive.confirmation.signerName,'Another preceptor');
});

test('confirmed Checklist snapshot stops catalog reads but keeps the report listener live',async()=>{
  const h=catalogAdapterHarness(),close=await h.subscribe();
  const meta={ready:true,fromCache:false,hasPendingWrites:false,error:null};
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();
  h.rotations[0].next({...meta,current:true});h.conferences[0].next({...meta,confirmation:null});
  h.reports[0].next({records:[],priorRecords:[],stationIds:h.ids,...meta,confirmed:true});
  h.emit(h.stations.slice(1),{fromCache:false,serverConfirmed:true});await settle();
  assert.equal(h.reports.length,1);assert.ok(h.stops.includes('catalog'));
  assert.equal(h.stops.includes('report:0'),false);
  assert.equal(h.stops.includes('conference'),false);close();
});

test('viewer without rotation access still receives shared confirmation after static read deadline',async()=>{
  const h=catalogAdapterHarness(),close=await h.subscribe();
  h.emit(h.stations,{fromCache:false,serverConfirmed:true});await settle();
  h.rotations[0].error(Error('permission-denied'));
  h.deadlines[0]();assert.ok(h.stops.includes('catalog'));assert.equal(h.stops.includes('conference'),false);
  h.conferences[0].next({ready:true,fromCache:false,hasPendingWrites:false,confirmation:{signerName:'First preceptor',kind:'recorded'}});
  assert.equal(h.ctx.checklistConferenceLive.confirmation.signerName,'First preceptor');close();
  assert.ok(h.stops.includes('conference'));
});

test('integração main: render ao sair de Etiquetas elimina dados transitórios mesmo se runtime já encerrou o listener',async()=>{
  const h=await harness({kind:'labels'}),opening=h.ctx.startReportLive('labels');await settle();
  h.next(h.payload('etiqueta-fictícia',{patientName:'Pessoa fictícia sem dados reais'}));await opening;
  h.ctx.loadedLabelRecords=[{patientName:'Pessoa fictícia sem dados reais'}];assert.equal(h.ctx.testReports.reportPayloads.has('labels'),true);
  h.route('checklist');h.ctx.testReports.liveReports.get('labels');assert.deepEqual(h.stops,[0]);
  const start=source.indexOf('async function render() {'),end=source.indexOf('  labelReportLoad++;',start);
  vm.runInContext(source.slice(start,end)+'\n}',h.ctx);await h.ctx.render();
  assert.equal(h.ctx.testReports.reportPayloads.has('labels'),false);assert.equal(h.ctx.testReports.reportPaintKeys.has('labels'),false);assert.equal(h.ctx.testReports.reportStates.has('labels'),false);assert.equal(h.ctx.loadedLabelRecords.length,0);h.close();
});


test('Checklist: indicador fica na faixa da data sem ocupar a linha expansível dos arsenais',()=>{
  const shell=source.slice(source.indexOf('function shellView()'),source.indexOf('async function loadHome()')).replaceAll('import.meta.env.BASE_URL',"'/SAHMT-V2.0.github.io/'");
  for(const mode of ['daily','monthly'])for(const write of [true,false]) {
    const context=vm.createContext({forwardingButton:()=>'',deployment:{target:'FA'},googleProjectAuthEnabled:false,currentRoute:()=> 'checklist',session:{profile:{displayName:'Pessoa fictícia'},user:{uid:'fixture',displayName:'Pessoa fictícia'}},labels:{checklist:['Checklist','']},can:permission=>permission!=='checklistWrite'||write,todayInputValue:()=> '2026-10-02',escapeHtml:String,checklistReportMode:mode,notice:''});
    vm.runInContext(shell,context);const html=context.shellView();
    const dialog=html.slice(html.indexOf('<dialog class="checklist-report-dialog"'),html.indexOf('</dialog>',html.indexOf('<dialog class="checklist-report-dialog"'))+9);
    const root={children:[]},stack=[root],voidTags=new Set(['input','img','br','hr','meta','link']);let indicator;
    for(const match of dialog.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/gi)) {
      const [,close,tag,attrs]=match;
      if(close){stack.pop();continue;}
      const node={tag,attrs,children:[],parent:stack.at(-1)};node.parent.children.push(node);
      if(attrs.includes('id="checklist-report-sync"'))indicator=node;
      if(!voidTags.has(tag)&&!attrs.endsWith('/'))stack.push(node);
    }
    assert.deepEqual(root.children[0].children.map(node=>node.tag),['header','div','div','footer']);
    assert.match(indicator.parent.attrs,/class="checklist-report-periods"/);
    assert.doesNotMatch(indicator.parent.attrs,/\bhidden\b/);
    const direct=root.children[0].children;
    assert.match(direct[2].attrs,/id="module-content"/);
    assert.equal((html.match(/data-checklist-report-launch="/g)||[]).length,2);
    assert.equal(html.includes('id="checklist-scan-qr"'),write);
  }
});

 test('ciência permite qualquer elegível com rodízio confirmado sem exigir que seja o escalado', async()=>{
 const h=await harness({kind:'checklist'}),open=h.ctx.startReportLive('checklist');await settle();
 h.next({records:[],truncated:false},{sourceKey:'catalog'});h.next({records:[],priorRecords:[],historyIncomplete:false,truncated:false});await open;
 const scope=h.subscriptions[0].scope;h.ctx.testReports.setContext({conferenceComplete:true,fingerprint:'current'});h.ctx.testReports.setResponsibility(null);
 h.ctx.testReports.setRotation({...confirmedRotation(scope),rotation:{name:'Outro escalado fictício',sigla:'BB',position:2}});
 assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),true);
 h.ctx.session.profile.permissions.checklistSign=false;
 assert.equal(h.ctx.checklistSignatureCurrent(scope,'current'),false);h.close();
 });
