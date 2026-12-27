const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const {participantDisplayName}=require('../src/system-account-exclusions.js');
const {QMENTUM_TITLE,QMENTUM_DISPLAY_TITLE} = require('../src/qmentum-catalog.js');

const main = readFileSync(join(__dirname, '../src/main.js'), 'utf8').replace(/\r\n/g, '\n');
const features = readFileSync(join(__dirname, '../src/feature-flags.js'), 'utf8').replace(/\r\n/g, '\n');
const yearEnd = readFileSync(join(__dirname, '../src/year-end-schedule.js'), 'utf8').replace(/^import[^\n]+\n/gm,'').replace(/^export /gm, '');
const vacationSource=readFileSync(join(__dirname,'../src/vacations-2027-domain.js'),'utf8');
const vacation=vacationSource.slice(vacationSource.indexOf('export function canUseVacationModule'),vacationSource.indexOf('export function vacationMessage')).replaceAll('export ','');
const affiliation=readFileSync(join(__dirname,'../src/institutional-group.js'),'utf8').replace(/^export /gm,'');
const accessPolicy=readFileSync(join(__dirname,'../src/governance-access.js'),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/^export /gm,'');
const pilot = affiliation+'\n'+accessPolicy+'\n'+vacation+'\n'+yearEnd + '\n' + readFileSync(join(__dirname, '../src/management-pilot.js'), 'utf8').replace(/^import[^\n]+\n/gm, '').replace(/^export /gm, '');
const managementPilotOwnerEmail=pilot.match(/===['\"]([^'\"]+@gmail\.com)['\"]/)[1];

function extractFunction(name, {async = false} = {}) {
  const prefix = `${async ? 'async ' : ''}function ${name}(`;
  const start = main.indexOf(prefix);
  assert.notEqual(start, -1, `${name} deve existir no código real`);
  const end = main.indexOf('\n}', start);
  assert.notEqual(end, -1, `${name} deve terminar no código real`);
  return main.slice(start, end + 2).replaceAll('import.meta.env.BASE_URL', "'/'").replaceAll('import.meta.env', 'env');
}

for(const paused of ['registros/ocorrencias','registros/ocorrencias/analises'])
test('A Home suspende consultas de análises para o administrador com a pasta pausada · '+paused,async()=>{
  let imports=0;
  const source=extractFunction('updateHomeOccurrenceState',{async:true}).replaceAll('import(', 'load(');
  const context={session:approved({admin:true}),document:{querySelector:()=>({isConnected:true})},
    folderSwitches:{automatic:id=>id!==paused},
    currentRoute:()=>'home',load:()=>{imports++;return {};}};
  await vm.runInNewContext(source+';updateHomeOccurrenceState(()=>true)',context);
  assert.equal(imports,0);
});

function approved(permissions = {}, role = 'anestesiologista') {
  return {status: 'signed-in', user: {uid: 'pessoa-ficticia',email:'member@example.invalid',emailVerified:true}, profile: {uid:'pessoa-ficticia',email:'member@example.invalid',memberCategories:['EFETIVO'],active: true, access: true, role, permissions}};
}

function harness({session = approved(), appFeatures = {}, route = 'home', hasContent = true, secondaryDomainProjects = {}} = {}) {
  const imports = [];
  const queries = [];
  const navigations = [];
  const content = {isConnected: true, innerHTML: '', querySelectorAll: () => []};
  const data = {
    listModuleRecords: async (...args) => { queries.push({name: 'listModuleRecords', args}); return []; },
    listNotifications: async (...args) => { queries.push({name: 'listNotifications', args}); return []; },
    listLearningActivities: async (...args) => { queries.push({name: 'listLearningActivities', args}); return []; },
    listLearningActivityReceipts: async (...args) => { queries.push({name: 'listLearningActivityReceipts', args}); return []; }
  };
  const context = vm.createContext({env:{BASE_URL:'/',VITE_FK_FUNCTIONAL_ENABLED:'true'},googleProjectAuthEnabled:true,fcProfessionalRegistrationEnabled:false,isOfflineRuntimeForced:()=>false,onlineValidationRequired:false,operationalContentAllowed:()=>true,operationalFolderNotice:()=>'',operationalRouteFolder:()=>null,
    session, appFeatures, secondaryDomainProjects, QMENTUM_TITLE,QMENTUM_DISPLAY_TITLE, participantDisplayName, readConsultationsAccess:async()=>session.profile?.memberCategories?.includes('EFETIVO')===true, selectedManagementAreaId: '', route, evaluationModuleGeneration:0, cleanupCurrentModule:null,
    deployment:{target:'FA'}, htmlTrainingConfigured:false, climateSurveyEnabled:true,
    fdPerformanceEnabled:false,fePerformanceEnabled:false,communicationFeatureEnabled:false,communicationAdminSession:()=>false,
    location:{hash:'#/management-hub'},history:{replaceState(){}},
    currentRoute: () => context.route,
    document: {querySelector: (selector) => selector === '#module-content' && hasContent ? content : null},
    navigate: (target) => navigations.push(target),
    escapeHtml: String, managementAreaIcon: () => '<span aria-hidden="true"></span>',
    hasFinanceOnlyManagementAccess: () => false,
    todayInputValue: () => '2026-10-02',
    fakeImport: async (path) => {
      imports.push(path);
      if (path === './management-hub.js') return {mountManagementHub: (root, options) => { queries.push({name:'mountManagementHub', options}); return () => {}; }};
      if (path === './functional-access.js') return {getFunctionalAccess:async()=>({allowed:true,group:'EQUIPE'}),readOwnInstitutionalGroup:async()=>session.profile?.memberCategories?.includes('EFETIVO')?'team':null};
      if (path === './data.js') return data;
      if (path === './performance-ui.js') return {mountPerformanceModule: () => {queries.push({name:'mountPerformanceModule'}); return () => {};}};
      throw new Error(`Importação inesperada no teste: ${path}`);
    }
  });
  const labelStart = main.indexOf('const labels = {');
  const labelEnd = main.indexOf('\n};', labelStart) + 3;
  assert.ok(labelStart !== -1 && labelEnd > labelStart);
  vm.runInContext(pilot+'\n'+features.replace(/^export /gm, '') + '\n' + main.slice(labelStart, labelEnd), context);
  const loadModule = extractFunction('loadModule', {async: true}).replace(/import\((['"])([^'"]+)\1\)/g, 'fakeImport("$2")');
  vm.runInContext([
    extractFunction('can'), extractFunction('canBrowseInactiveGovernanceFolder'), extractFunction('canOpenRestrictedModule'), extractFunction('hasOccurrencePermission'), extractFunction('moduleCards'), extractFunction('isCommunityCardAdminAuthorized'), extractFunction('isCommunityCardAdminEntryVisible'),
    extractFunction('actionForm'), loadModule,
    'globalThis.realModuleUi = {can, moduleCards, isCommunityCardAdminAuthorized, isCommunityCardAdminEntryVisible, actionForm, loadModule};'
  ].join('\n'), context);
  return {context, ui: context.realModuleUi, content, imports, queries, navigations};
}

function visibleRoutes(h) {
  return [...h.ui.moduleCards().matchAll(/data-route="([^"]+)"/g)].map((match) => match[1]);
}
test('FD and FE performance never appear on Home even with both releases enabled',()=>{
 const h=harness({session:approved({admin:true},'administrador_app')});
 h.context.fdPerformanceEnabled=true;h.context.fePerformanceEnabled=true;
 h.context.fdPerformanceIdentityCanEnter=()=>true;
 assert.equal(visibleRoutes(h).includes('fd-performance'),false);
 assert.equal(visibleRoutes(h).includes('fe-performance'),false);
});
function cardMarkup(h, route) {
  return h.ui.moduleCards().match(new RegExp(`<button\\b(?=[^>]*data-route="${route}")[^>]*>[\\s\\S]*?<\\/button>`))?.[0] || '';
}

const legacyManagementPermissions = ['managementManage', 'managementRead', 'managementActivityWrite', 'managementIndicatorsRead', 'managementIndicatorsWrite', 'managementPlansManage', 'documentsManage', 'equipmentManage', 'qualityManage', 'financeRead', 'financeWrite', 'financeManage', 'peopleManage', 'usersManage'];

for (const role of ['gestor', 'coordenador', 'anestesiologista', 'temporario']) {
  test(`Governança abre para ${role}, mantendo os destinos protegidos`, async () => {
    for (const permission of legacyManagementPermissions) {
      const session = approved({[permission]: true}, role);
      const before = structuredClone(session);
      const h = harness({session, route: 'management'});
      assert.equal(visibleRoutes(h).includes('management-hub'), true, permission);
      assert.doesNotMatch(cardMarkup(h, 'management-hub'), /disabled/);
      assert.equal(h.context.canOpenRestrictedModule('management'), false);
      await h.ui.loadModule('management');
      assert.deepEqual(h.navigations, ['home'], permission);
      assert.deepEqual(h.imports, [], permission);
      assert.deepEqual(h.queries, [], permission);
      assert.deepEqual(session, before);
    }
  });
}

function renderHarness(session, route='management') {
  const navigations = [], loads = [], shells = [];
  const context = vm.createContext({env:{BASE_URL:'/',VITE_FK_FUNCTIONAL_ENABLED:'true'},googleProjectAuthEnabled:true,isOfflineRuntimeForced:()=>false,onlineValidationRequired:false,
    deployment:{target:'FA',externalManagementEnabled:false},googleAccessPanel:null,
    operationalRouteFolder:()=>null,operationalContentAllowed:()=>true,operationalFolderNotice:()=>'',
    operationalDrafts:{flush:async()=>{},restore:async()=>{}},deniedOperationalModules:new Set(),
    session, appFeatures: {}, secondaryDomainProjects: {}, selectedManagementAreaId: '', evaluationModuleGeneration: 0,
    liveReports: new Map(), reportStates: new Map(), reportPayloads: new Map(),
    labelReportLoad: 0, labelReportLoadingMore: false, labelReportState: 'idle',
    scheduleGridObserver:null, cleanupLabelMedia: null, cleanupCurrentModule: null, cleanupDocumentTraining:null, cleanupUserInspection:null, startupBannerActive: false, yearEndStartup:{visible:false,status:'inactive',setSession(){}},
    stopChecklistQrScanner() {}, currentRoute: () => route,
    app: {innerHTML: '', querySelectorAll: () => []}, notice: '', labels: {management: ['Gestão']},
    navigate: target => navigations.push(target), shellView: () => { shells.push('shell'); return ''; },
    featureEnabledForRoute: () => true, preloadOperationalDataWhenIdle() {}, renderOfflineOperationalView: async () => {},
    document: {querySelectorAll: () => [], querySelector: () => null},
    loadModule: async route => loads.push(route), bindModuleForm: async () => {},
    updateInformationBanner() {}, updateOutboxStatus: async () => {}, syncOutbox: async () => {}, navigator: {onLine: true}
  });
  vm.runInContext(pilot+'\n'+features.replace(/^export /gm, '') + `\n${extractFunction('can')}\n${extractFunction('canBrowseInactiveGovernanceFolder')}\n${extractFunction('canOpenRestrictedModule')}\n${extractFunction('render', {async: true})}\nglobalThis.runRender = render;`, context);
  return {context, navigations, loads, shells};
}

test('produção bloqueia o app em vez de montar um painel offline',()=>{
 assert.match(main,/renderOnlineGate/);assert.doesNotMatch(main,/async function renderOfflineOperationalView/);
});

test('painel offline fica na área do módulo e preserva os contêineres visuais do app', async () => {
  const {offlineOperationalDashboardMarkup} = await import('../src/offline-operational-snapshot.js');
  const markup = offlineOperationalDashboardMarkup({
    route: 'home',
    day: '2026-10-19',
    snapshots: {schedule: {schedule: {positions: ['A']}, cachedAt: Date.now()}},
    permissions: {schedule: true}
  });
  assert.match(markup, /class="offline-operational-dashboard"/);
  assert.match(markup, /class="offline-operational-sections content-grid"/);
  assert.match(markup, /class="offline-operational-section panel"/);
  assert.match(markup, /class="offline-readonly-notice sync-state"/);
  assert.match(markup, /class="siglas-grid"/);
  assert.doesNotMatch(markup, /Última cópia deste aparelho/);
});

test('painel offline mostra apenas a rota aberta', async () => {
  const {offlineOperationalDashboardMarkup} = await import('../src/offline-operational-snapshot.js');
  const markup = offlineOperationalDashboardMarkup({
    route: 'events',
    day: '2026-10-19',
    snapshots: {events: {records: [{eventType: 'Evento'}]}, labels: {records: [{patientName: 'Outro'}]}},
    permissions: {events: true, labels: true}
  });
  assert.match(markup, /<h3>Eventos<\/h3>/);
  assert.doesNotMatch(markup, /<h3>Etiquetas<\/h3>/);
});

function fakeOfflineHost(initial) {
  return {
    innerHTML: initial,
    querySelector(selector) {
      if (selector !== '.offline-operational-dashboard') return null;
      const match = this.innerHTML.match(/<section class="offline-operational-dashboard">[\s\S]*?<\/section>/);
      return match ? {remove: () => { this.innerHTML = this.innerHTML.replace(match[0], ''); }} : null;
    },
    insertAdjacentHTML(position, markup) {
      assert.equal(position, 'beforeend');
      this.innerHTML += markup;
    }
  };
}

test('link direto de Gestão bloqueia antes de renderizar e carregar; revogação também bloqueia', async () => {
  for (const session of [approved({managementRead: true}, 'gestor'), approved({admin: 'true'})]) {
    const h = renderHarness(session);
    await h.context.runRender();
    assert.deepEqual(h.navigations, ['home']);
    assert.deepEqual(h.shells, []);
    assert.deepEqual(h.loads, []);
  }
  for (const session of [approved({}, 'administrador_app'), approved({admin: true})]) {
    const h = renderHarness(session);
    await h.context.runRender();
    assert.deepEqual(h.navigations, []);
    assert.deepEqual(h.loads, ['management']);
    session.profile.role = 'gestor';
    session.profile.permissions = {managementRead: true};
    await h.context.runRender();
    assert.deepEqual(h.navigations, ['home']);
    assert.deepEqual(h.shells, ['shell']);
    assert.deepEqual(h.loads, ['management']);
  }
});

test('Gestão reúne a navegação sem liberar o conteúdo dos grupos ou de Desempenho', () => {
  const session = approved();
  const before = structuredClone(session);
  const h = harness({session});
  assert.deepEqual(visibleRoutes(h), ['schedule', 'occurrences', 'management-hub']);
  assert.doesNotMatch(cardMarkup(h, 'management-hub'), /disabled/);
  assert.equal(h.context.canOpenRestrictedModule('management'), false);
  assert.equal(h.context.canOpenRestrictedModule('training'), false);
  assert.match(h.ui.moduleCards(), /<strong>Governança<\/strong>/);
  assert.doesNotMatch(h.ui.moduleCards(), /data-route="training"/);
  assert.doesNotMatch(h.ui.moduleCards(), /NOTIFICAÇÕES DE EVENTOS/);
  for (const permission of ['trainingsRead', 'trainingsManage', 'notificationsRead', 'notificationsManage', 'usersManage', 'admin']) {
    assert.equal(h.ui.can(permission), false, `${permission} continua sem concessão`);
  }
  assert.equal(h.ui.actionForm('training'), '');
  assert.equal(h.ui.actionForm('notifications'), '');
  assert.deepEqual(session, before);
});

test('Ocorrências aparece logo abaixo de Etiquetas na Home sem conceder novas permissões', () => {
  for (const session of [approved(), approved({notificationsRead: false, occurrencesWrite: false}, 'gestor')]) {
    const before = structuredClone(session);
    const h = harness({session, appFeatures: {occurrences: true, notifications: false}});
    h.context.fhLabelsEnabled=true;
    const cards = h.ui.moduleCards();
    assert.deepEqual(visibleRoutes(h),['schedule','labels','occurrences','management-hub']);
    assert.match(cardMarkup(h,'occurrences'),/<strong>REGISTROS E ANÁLISES DE OCORRÊNCIAS<\/strong>/);
    assert.match(cards, /data-route="management-hub"/);
    assert.equal(h.context.hasOccurrencePermission(), true);
    assert.equal(h.ui.can('occurrencesWrite'),false);
    assert.equal(h.ui.can('occurrencesRead'),false);
    assert.doesNotMatch(cards, /NOTIFICAÇÕES DE EVENTOS|data-route="notifications"/);
    assert.deepEqual(session, before);
  }
});

test('flags false nas permissões não ocultam os cartões comuns nem alteram o mapa do perfil', () => {
  const session = approved({trainingsRead: false, notificationsRead: false, labelsWrite: true});
  const before = structuredClone(session);
  const h = harness({session});
  assert.deepEqual(visibleRoutes(h), ['schedule', 'labels', 'occurrences', 'management-hub']);
  assert.equal(h.ui.can('trainingsRead'), false);
  assert.equal(h.ui.can('notificationsRead'), false);
  assert.deepEqual(session, before);
});

test('administradores preservam os cartões sem duplicar os atalhos da Central FI em Gestão', () => {
  for (const session of [approved({}, 'administrador_app'), approved({admin: true})]) {
    const h = harness({session});
    assert.deepEqual(visibleRoutes(h), ['checklist', 'schedule', 'labels', 'occurrences', 'management-hub']);
    assert.doesNotMatch(cardMarkup(h, 'management-hub'), /disabled/);
    assert.equal(h.context.canOpenRestrictedModule('training'), true);
    assert.equal(h.ui.actionForm('training'), '');
    assert.equal(h.ui.actionForm('notifications'), '');
  }
});

test('Cartões e homenagens abre em Gestão de Pessoas na FA e na FB somente para administrador ativo', () => {
  const session=approved({},'administrador_app');
  for(const target of ['FA','FB']){
    const h=harness({session,route:'management'});
    h.context.fcProfessionalRegistrationEnabled=true;
    h.context.deployment.target=target;
    const args={areaId:'area-gestao-de-pessoas',target,enabled:true,session,administrator:true};
    assert.equal(h.ui.isCommunityCardAdminAuthorized(args),true);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible(args),true);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,areaId:'area-gestao-de-documentos'}),false);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,session:{...session,accountMode:'team'}}),false);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,administrator:false}),false);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,enabled:false}),false);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,session:{...session,profile:{...session.profile,active:false}}}),false);
    assert.equal(h.ui.isCommunityCardAdminEntryVisible({...args,session:{...session,user:{...session.user,emailVerified:false}}}),false);
  }
  assert.match(main,/location\.assign\(deployment\.faBase\+'#\/community-cards\/gestao'\)/);
  assert.match(main,/location\.replace\(base\+peopleActivitiesHash\)/);
  assert.equal(visibleRoutes(harness({session})).includes('community-cards'),false);
});

test('o acesso comum aos cartões exige sessão aprovada e ambos os indicadores booleanos true', () => {
  const sessions = [
    {status: 'access-pending', user: {uid: 'pessoa-ficticia'}, profile: approved().profile},
    {status: 'blocked', user: {uid: 'pessoa-ficticia'}, profile: approved().profile},
    {status: 'signed-out'},
    {status: 'signed-in', user: {uid: 'pessoa-ficticia'}},
    {status: 'signed-in', profile: {...approved().profile, active: false}},
    {status: 'signed-in', profile: {...approved().profile, access: false}},
    {status: 'signed-in', profile: {access: true, permissions: {}}},
    {status: 'signed-in', profile: {active: true, permissions: {}}},
    {status: 'signed-in', profile: {...approved().profile, active: 'true'}},
    {status: 'signed-in', profile: {...approved().profile, access: 1}}
  ];
  for (const session of sessions) assert.deepEqual(visibleRoutes(harness({session})), [], JSON.stringify(session));
});

test('o menu Gestão permanece disponível quando os destinos estão desativados', () => {
  const common = harness({session: approved(), appFeatures: {management: false, trainings: false, notifications: false}});
  assert.deepEqual(visibleRoutes(common), ['schedule', 'occurrences', 'management-hub']);
  assert.doesNotMatch(cardMarkup(common, 'management-hub'), /disabled/);
  assert.equal(common.context.canOpenRestrictedModule('management'), false);
  assert.equal(common.context.canOpenRestrictedModule('training'), false);
  assert.equal(visibleRoutes(common).includes('notifications'), false);
  const admin = harness({session: approved({}, 'administrador_app'), appFeatures: {management: false, trainings: false, notifications: false}});
  assert.equal(visibleRoutes(admin).includes('training'), false);
  assert.equal(visibleRoutes(admin).includes('notifications'), false);
  assert.deepEqual(visibleRoutes(harness({appFeatures: {trainings: false}})), ['schedule', 'occurrences', 'management-hub']);
  assert.deepEqual(visibleRoutes(harness({appFeatures: {notifications: false}})), ['schedule', 'occurrences', 'management-hub']);
});

test('permissões de leitura existentes permitem consultar sem mostrar formulários de gestão', () => {
  const h = harness({session: approved({trainingsRead: true, notificationsRead: true})});
  assert.deepEqual(visibleRoutes(h), ['schedule', 'occurrences', 'management-hub']);
  assert.equal(h.ui.can('trainingsRead'), true);
  assert.equal(h.ui.can('notificationsRead'), true);
  assert.equal(h.ui.can('trainingsManage'), false);
  assert.equal(h.ui.can('notificationsManage'), false);
  assert.equal(h.ui.actionForm('training'), '');
  assert.equal(h.ui.actionForm('notifications'), '');
});

for (const route of ['training']) {
  test(`${route}: usuário comum retorna à Home antes de importar ou consultar dados`, async () => {
    for (const permissions of [{}, {trainingsRead: false, trainingsManage: false, notificationsRead: false, notificationsManage: false}]) {
      const h = harness({session: approved(permissions), route});
      await h.ui.loadModule(route);
      assert.equal(h.content.innerHTML, '');
      assert.deepEqual(h.imports, []);
      assert.deepEqual(h.queries, []);
      assert.deepEqual(h.navigations, ['home']);
    }
  });

  test(`${route}: módulo globalmente inativo retorna à Home antes de importar ou consultar`, async () => {
    const h = harness({session: approved(), route, appFeatures: {[route === 'training' ? 'trainings' : route]: false}});
    await h.ui.loadModule(route);
    assert.deepEqual(h.navigations, ['home']);
    assert.equal(h.content.innerHTML, '');
    assert.deepEqual(h.imports, []);
    assert.deepEqual(h.queries, []);
  });

  test(`${route}: leitura previamente autorizada conserva a consulta do fluxo existente`, async () => {
    const h = harness({session: approved({trainingsRead:true}, 'administrador_app'), route});
    await h.ui.loadModule(route);
    assert.ok(h.imports.includes(route === 'training' ? './performance-ui.js' : './data.js'));
    if(route === 'training') {assert.equal(h.imports.includes('./training.js'),false); assert.equal(h.queries.some(query=>query.name==='listModuleRecords'),false);}
    assert.ok(h.queries.length > 0);
    assert.doesNotMatch(h.content.innerHTML, /ainda não tem acesso/);
    assert.deepEqual(h.navigations, []);
    if (route === 'training') assert.equal(h.ui.actionForm(route), '');
  });
}

for (const role of ['gestor', 'coordenador', 'anestesiologista']) {
  test(`Informações bloqueia ${role} mesmo com permissão antiga de notificações`, async () => {
    const h = harness({session: approved({notificationsRead:true, notificationsManage:true}, role), route:'notifications'});
    assert.equal(h.ui.actionForm('notifications'), '');
    await h.ui.loadModule('notifications');
    assert.deepEqual(h.imports, []);
    assert.deepEqual(h.queries, []);
    assert.deepEqual(h.navigations, ['home']);
  });
}
test('Informações permanece removido e o administrador mantém o acesso a Ocorrências', () => {
  const h = harness({session:approved({}, 'administrador_app')});
  assert.doesNotMatch(h.ui.moduleCards(), /data-route="notifications"/);
  assert.doesNotMatch(h.ui.moduleCards(), /NOTIFICAÇÕES DE EVENTOS/);
  assert.match(h.ui.moduleCards(), /data-route="occurrences"/);
});

test('pausa administrativa mantém os dois módulos inativos mesmo com permissões individuais', () => {
 const h=harness({session:approved({managementRead:true}),secondaryDomainProjects:{management:'FA',training:'FA'}});
 assert.doesNotMatch(cardMarkup(h, 'management-hub'), /disabled/);
 assert.equal(h.context.canOpenRestrictedModule('management'),false);
 assert.equal(h.context.canOpenRestrictedModule('training'),false);
 const p=harness({session:approved({trainingsRead:true}),secondaryDomainProjects:{management:'FA',training:'FA'}});
 assert.doesNotMatch(cardMarkup(p, 'management-hub'), /disabled/);
 assert.equal(p.context.canOpenRestrictedModule('management'),false);
 assert.equal(p.context.canOpenRestrictedModule('training'),false);
});
test('liberação de domínio exige perfil ativo e permissão booleana', () => {
 const h=harness();
 for(const profile of [null,{active:false,access:true,permissions:{managementRead:true}},
 {active:true,access:false,permissions:{managementRead:true}},
 {active:true,access:true,role:'administrador_app',permissions:{}},
 {active:true,access:true,permissions:{managementRead:'true'}}])
 assert.equal(h.context.secondaryDomainAccess('management',profile,{management:'FA'}),false);
});


function individuallyReleased(permissions = {}) {
  const session = approved({managementRead: true, trainingsRead: true, ...permissions});
  session.profile.uid = session.user.uid;
  session.user.email=managementPilotOwnerEmail;session.user.emailVerified=true;session.profile.email=session.user.email;
  return session;
}

test('o programa exige perfil de gestor ou coordenador, leitura, liberação e sessão individual',()=>{
  for(const role of ['gestor','coordenador']){
    const session=individuallyReleased({managementModuleEnabled:true});
    session.profile.role=role;
    session.profile.email=session.user.email='gestor@example.invalid';
    const {context}=harness({session});
    assert.equal(context.canOpenRestrictedModule('management'),true);
    assert.equal(context.canOpenRestrictedModule('training'),false);
    session.accountMode='team';
    assert.equal(context.canOpenRestrictedModule('management'),false);
    session.accountMode='individual';
    session.profile.permissions.managementModuleEnabled=false;
    assert.equal(context.canOpenRestrictedModule('management'),false);
  }
});

test('Governança admite todos os perfis aprovados e mantém contas não aprovadas bloqueadas',async()=>{
 const pilot=individuallyReleased();
 const h=harness({session:pilot});
 assert.doesNotMatch(cardMarkup(h,'management-hub'),/disabled/);
 for(const permission of ['admin','usersManage','managementManage','trainingsManage'])assert.equal(h.ui.can(permission),false);
 const before=structuredClone(pilot);
 for(const change of [s=>s.profile.active=false,s=>s.profile.access=false,s=>s.status='auth-limited']){
  const session=structuredClone(pilot);change(session);
  const denied=harness({session,route:'management-hub'});
  await denied.ui.loadModule('management-hub');
  assert.deepEqual(denied.imports,[]);assert.deepEqual(denied.navigations,['home']);
 }
 assert.deepEqual(pilot,before);
 const common=harness({session:approved(),route:'management-hub'});await common.ui.loadModule('management-hub');
 assert.deepEqual(common.imports,['./management-hub.js','./functional-access.js']);assert.equal(common.queries[0].name,'mountManagementHub');assert.deepEqual(common.navigations,[]);const access=common.queries[0].options.access;assert.equal(access.groups,false);assert.equal(access.records,false);assert.equal(access.results,true);assert.equal(access.functional,true);assert.equal(access.sahmtPerformance,undefined);assert.equal(access.indicatorResults,undefined);assert.equal(access.institutionalSurveys,true);assert.equal(access.surveys,true);assert.equal(access.epidemiological,true);
 const direct=renderHarness(approved(),'management-hub');await direct.context.runRender();
 assert.deepEqual(direct.navigations,[]);assert.deepEqual(direct.loads,['management-hub']);
});

test('o banner encaminha os dois cadastros à validação dos formulários sem depender da sessão de comunicação',async()=>{
 for(const kind of ['professional','epidemiological']){
  for(const groupReady of [true,false]){
   const session=approved({},'temporario');
   if(!groupReady)session.profile.memberCategories=[];
   const h=harness({session,route:'management-hub'}),calls=[];
   let active='activity-test';
   h.context.location.hash='#/management-hub/'+kind+'/required/'+active;
   h.context.activeObligationId=()=>active;
   h.context.obligationBanner={hasRegistrationConvocation(){assert.fail('O formulário não deve consultar o controlador do banner.');}};
   const originalImport=h.context.fakeImport;
   h.context.fakeImport=path=>path==='./registration-client.js'?Promise.resolve({
    async callRegistrationApi(options){
     if(!options.isCurrent())throw Error('REGISTRATION_FORBIDDEN');
     calls.push(options.kind);
     assert.equal(options.invitationId,undefined);
     return {ready:true};
    }
   }):originalImport(path);
   await h.ui.loadModule('management-hub');
   const hub=h.queries.find(query=>query.name==='mountManagementHub').options;
   assert.equal(hub.requiredRegistrationPanel,kind);
   assert.equal((await hub.performRegistration(kind,'BOOTSTRAP',{})).ready,true);
   assert.deepEqual(calls,[kind]);
   if(!groupReady){
    await assert.rejects(hub.performRegistration('drive','LIST_OWN',{}),/REGISTRATION_FORBIDDEN/);
    await assert.rejects(hub.performRegistration(kind==='professional'?'epidemiological':'professional','BOOTSTRAP',{}),/REGISTRATION_FORBIDDEN/);
    active=null;
    await assert.rejects(hub.performRegistration(kind,'BOOTSTRAP',{}),/REGISTRATION_FORBIDDEN/);
   }
  }
 }
});

test('liberação individual não supera a nova pausa dos destinos administrativos', async () => {
  const session = individuallyReleased({managementModuleEnabled: true, performanceModuleEnabled: true});
  const before = structuredClone(session);
  const h = harness({session, route: 'training'});
  assert.equal(h.context.canOpenRestrictedModule('management'),false);
  assert.equal(h.context.canOpenRestrictedModule('training'),false);
  for (const permission of ['admin', 'usersManage', 'managementManage', 'trainingsManage']) assert.equal(h.ui.can(permission), false);
  await h.ui.loadModule('training');
  assert.deepEqual(h.navigations, ['home']);
  assert.deepEqual(h.queries, []);
  assert.deepEqual(session, before);
  const direct = renderHarness(session);
  await direct.context.runRender();
  assert.deepEqual(direct.navigations, ['home']);
  assert.deepEqual(direct.loads, []);
});

test('liberações de Gestão e Desempenho são independentes e não liberam QMENTUM', () => {
  for (const [flag, route, blocked] of [['managementModuleEnabled','management','training'], ['performanceModuleEnabled','training','management']]) {
    const h = harness({session: individuallyReleased({[flag]: true})});
    assert.equal(h.context.canOpenRestrictedModule(route),false);
    assert.equal(h.context.canOpenRestrictedModule(blocked),false);
    assert.equal(h.context.canOpenRestrictedModule('qmentum'), false);
  }
});

test('flag ausente, inválida, UID divergente, conta inativa ou sem leitura mantém bloqueio individual', async () => {
  const base = individuallyReleased({managementModuleEnabled: true, performanceModuleEnabled: true});
  const variants = [
    s => { delete s.profile.permissions.managementModuleEnabled; },
    s => { s.profile.permissions.managementModuleEnabled = 'true'; },
    s => { s.profile.uid = 'outra-pessoa'; },
    s => { delete s.profile.uid; },
    s => { s.profile.active = false; },
    s => { s.profile.access = false; },
    s => { s.profile.permissions.managementRead = false; }
  ];
  for (const mutate of variants) {
    const session = structuredClone(base); mutate(session);
    const h = harness({session, route: 'management'});
    assert.equal(h.context.canOpenRestrictedModule('management'), false);
    await h.ui.loadModule('management');
    assert.deepEqual(h.navigations, ['home']);
    assert.deepEqual(h.imports, []);
  }
});

test('troca de usuário e revogação não transportam a liberação para outra conta', async () => {
  const session = individuallyReleased({managementModuleEnabled: true, performanceModuleEnabled: true});
  const h = harness({session});
  assert.equal(h.context.canOpenRestrictedModule('management'), false);
  h.context.session = individuallyReleased();
  assert.equal(h.context.canOpenRestrictedModule('management'), false);
  h.context.session = session;
  session.profile.permissions.managementModuleEnabled = false;
  await h.ui.loadModule('management');
  assert.deepEqual(h.navigations, ['home']);
});

test('troca de tela encerra observação de treinamentos e o módulo aberto sem trocar a identidade',async()=>{
 const session=approved({},'administrador_app'),h=renderHarness(session);let documents=0,module=0;
 h.context.cleanupDocumentTraining=()=>documents++;h.context.cleanupCurrentModule=()=>module++;
 await h.context.runRender();assert.equal(documents,1);assert.equal(module,1);assert.equal(h.context.cleanupDocumentTraining,null);assert.equal(h.context.cleanupCurrentModule,null);assert.equal(session.user.uid,'pessoa-ficticia');
});

test('todas as rotas de desempenho exigem administrador mesmo com liberação individual',()=>{
 for(const session of [approved(),individuallyReleased({managementModuleEnabled:true,performanceModuleEnabled:true,trainingsRead:true}),approved({},'gestor')]){
  const h=harness({session}); for(const route of ['training','fa-performance','fb-performance','fc-performance','fe-performance'])assert.equal(h.context.canOpenRestrictedModule(route),false);
 }
 for(const session of [approved({},'administrador_app'),approved({admin:true})]){session.profile.uid=session.user.uid;const h=harness({session});h.context.fcPerformanceEnabled=true;h.context.fdPerformanceEnabled=true;h.context.fePerformanceEnabled=true;h.context.fdPerformanceIdentityCanEnter=()=>true;for(const route of ['training','fa-performance','fb-performance','fc-performance','fe-performance'])assert.equal(h.context.canOpenRestrictedModule(route),true,route);}
});
