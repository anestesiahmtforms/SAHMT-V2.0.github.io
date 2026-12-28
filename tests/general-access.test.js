import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {GENERAL_READ_PERMISSIONS, withGeneralReadPermissions} from '../src/general-access.js';
import {FIRST_LOGIN_COHORTS} from '../src/management-first-login-cohort.js';
import {createAccountMode,effectiveModeProfile,canPreviewAne} from '../src/account-mode.js';

test('only the verified administrator can use the team view without changing the authenticated profile', () => {
  const uid = 'mode-test';
  const email = 'wx2064@gmail.com';
  const admin = {status: 'signed-in', user: {uid, email, emailVerified: true}, profile: {
    uid, email, active: true, access: true, role: 'administrador_app', sigla: 'FR', permissions: {admin: true, scheduleWrite: true}
  }};
  const mode = createAccountMode();
  assert.equal(mode.update(admin).accountMode, 'administrator');
  assert.equal(mode.select('invalid'), null);
  const team = mode.select('team');
  assert.equal(team.user, admin.user);
  assert.equal(canPreviewAne(team),true);
  assert.equal(canPreviewAne({...team,accountMode:'administrator'}),false);
  assert.equal(canPreviewAne({...team,user:{...team.user,emailVerified:false}}),false);
  const other='other@example.org';
  assert.equal(canPreviewAne({...team,user:{...team.user,email:other},profile:{...team.profile,email:other}}),false);
  assert.equal(canPreviewAne({...team,offline:true}),false);
  assert.equal(team.profile.sigla, 'FR');
  assert.equal(team.profile.role, 'temporario');
  assert.deepEqual(team.profile.memberCategories, ['EFETIVO']);
  assert.equal(team.profile.permissions.managementRead,true);
  assert.equal(team.profile.permissions.managementModuleEnabled,undefined);
  const profile={role:'administrador_app',permissions:{admin:true,labelsWrite:false,checklistManage:true}};
  const operational=effectiveModeProfile(profile,'checklist');
  const labels=effectiveModeProfile(profile,'labels');
  assert.equal(operational.permissions.checklistSign,true);
  assert.equal(operational.permissions.checklistManage,undefined);
  assert.equal(labels.permissions.labelsRead,true);
  assert.equal(labels.permissions.labelsManage,undefined);
  assert.equal(labels.permissions.labelsWrite,undefined);
  assert.equal(team.profile.permissions.checklistSign, true);
  assert.equal(team.profile.permissions.admin, undefined);
  assert.equal(team.profile.permissions.scheduleWrite, undefined);
  assert.equal(admin.profile.permissions.admin, true);
  assert.equal(mode.update(structuredClone(admin)).accountMode, 'team');
  mode.update({...admin,profile:null,validatingProfile:true});
  assert.equal(mode.update(structuredClone(admin)).accountMode, 'team');
  assert.deepEqual(mode.select('administrator').profile, admin.profile);
  for (const change of [
    s => {s.user.email = s.profile.email = 'other@example.test';},
    s => {s.profile.uid = 'different-user';},
    s => {s.user.emailVerified = false;},
    s => {s.profile.active = false;},
    s => {s.profile.role = 'temporario'; s.profile.permissions = {};}
  ]) {
    const denied = structuredClone(admin);
    change(denied);
    assert.equal(mode.update(denied).accountMode, undefined);
    assert.equal(mode.select('team'), null);
  }
  mode.update(admin);
  mode.select('team');
  mode.update({status: 'signed-out'});
  assert.equal(mode.update(admin).accountMode, 'administrator');
});

const dataSource = readFileSync(new URL('../src/data.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const functionStart = dataSource.indexOf('export async function saveUserProfile(');
const functionEnd = dataSource.indexOf('\n}', functionStart);
assert.ok(functionStart >= 0 && functionEnd > functionStart, 'saveUserProfile deve existir no código real');
const permissionIdsStart = dataSource.indexOf('const managedUserPermissionIds =');
const saveSource = dataSource.slice(permissionIdsStart, functionEnd + 2).replace('export ', '') + '\nglobalThis.saveUserProfile = saveUserProfile;';
const plain = (value) => structuredClone(value);

function profileInput(overrides = {}) {
  return {
    uid: 'pessoa-ficticia', email: 'test-user-1@example.test', displayName: 'Pessoa Fictícia',
    sigla: 'PF', phone: '000000000', role: 'anestesiologista', active: true, access: true,
    permissions: {}, ...overrides
  };
}

function harness({current = null, request = null, readError, commitError, writeError, fgEnabled = false} = {}) {
  const db = {};
  const reads = [];
  const writes = [];
  const queuedBatch = [];
  let batchCount = 0;
  let commitCount = 0;
  let timestampCount = 0;
  const context = vm.createContext({assertOnlineOperation(){},
    operationalModuleEnabled: station => station === 'FG' && fgEnabled,
    db, withGeneralReadPermissions, FIRST_LOGIN_COHORTS,
    doc: (actualDb, collection, id) => {
      assert.equal(actualDb, db);
      return {collection, id};
    },
    getDocFromServer: async (ref) => {
      reads.push(ref);
      if (readError) throw readError;
      const data = ref.collection === 'users' ? current : request;
      return {exists: () => data !== null, data: () => data};
    },
    serverTimestamp: () => ({serverTimestamp: ++timestampCount}),
    setDoc: async (ref, record) => {
      if (writeError) throw writeError;
      writes.push({kind: 'set', ref: plain(ref), record: plain(record)});
    },
    writeBatch: (actualDb) => {
      assert.equal(actualDb, db);
      batchCount++;
      return {
        set: (ref, record) => queuedBatch.push({kind: 'set', ref: plain(ref), record: plain(record)}),
        update: (ref, record) => queuedBatch.push({kind: 'update', ref: plain(ref), record: plain(record)}),
        commit: async () => {
          commitCount++;
          if (commitError) throw commitError;
          writes.push(...queuedBatch);
        }
      };
    }
  });
  vm.runInContext(saveSource, context);
  return {save: context.saveUserProfile, reads, writes, queuedBatch, batchCount: () => batchCount, commitCount: () => commitCount};
}

test('FA administration preserves legacy Checklist grants after FG takes ownership',async()=>{
  const current={...profileInput(),permissions:{checklistRead:false,checklistWrite:true,checklistSign:false,checklistManage:true},createdAt:'ORIGINAL'};
  const f=harness({current,fgEnabled:true});
  await f.save(profileInput({permissions:{checklistRead:true,checklistWrite:false,checklistSign:true,checklistManage:false,eventsWrite:true}}),'admin-fixture');
  const permissions=f.writes[0].record.permissions;
  for(const key of ['checklistRead','checklistWrite','checklistSign','checklistManage'])assert.equal(permissions[key],current.permissions[key]);
  assert.equal(permissions.eventsWrite,true);
});

test('as duas permissões gerais são explícitas e a lista não pode ser ampliada por mutação', () => {
  assert.deepEqual(GENERAL_READ_PERMISSIONS, ['trainingsRead', 'notificationsRead']);
  assert.equal(Object.isFrozen(GENERAL_READ_PERMISSIONS), true);
  assert.throws(() => GENERAL_READ_PERMISSIONS.push('admin'), TypeError);
});

test('helper concede apenas as duas consultas para perfil aprovado sem mutar o mapa original', () => {
  const permissions = Object.freeze({labelsRead: true, eventsWrite: false, trainingsManage: false, notificationsManage: false, admin: false});
  const result = withGeneralReadPermissions(permissions, {active: true, access: true});
  assert.notEqual(result, permissions);
  assert.deepEqual(result, {...permissions, trainingsRead: true, notificationsRead: true});
  assert.deepEqual(permissions, {labelsRead: true, eventsWrite: false, trainingsManage: false, notificationsManage: false, admin: false});
  result.labelsRead = false;
  assert.equal(permissions.labelsRead, true);
});

test('helper trata consultas ausentes ou false como leitura geral autorizada para aprovados', () => {
  for (const permissions of [undefined, {}, {trainingsRead: false, notificationsRead: false}]) {
    assert.deepEqual(withGeneralReadPermissions(permissions, {active: true, access: true}), {trainingsRead: true, notificationsRead: true});
  }
});

test('helper mantém mapa sem concessão automática quando falta aprovação booleana completa', () => {
  const cases = [undefined, {}, {active: false, access: true}, {active: true, access: false},
    {active: true}, {access: true}, {active: 'true', access: true}, {active: true, access: 1}];
  const permissions = Object.freeze({labelsRead: true, trainingsRead: false, notificationsManage: false});
  for (const flags of cases) {
    const result = withGeneralReadPermissions(permissions, flags);
    assert.deepEqual(result, permissions);
    assert.notEqual(result, permissions);
  }
  assert.deepEqual(withGeneralReadPermissions(), {});
});

test('helper preserva permissões existentes em perfil bloqueado e não as revoga implicitamente', () => {
  const permissions = {trainingsRead: true, notificationsRead: true, trainingsManage: true};
  assert.deepEqual(withGeneralReadPermissions(permissions, {active: false, access: false}), permissions);
});

test('saveUserProfile importa o helper real em vez de duplicar concessões no registro', () => {
  assert.match(dataSource, /import \{withGeneralReadPermissions\} from '\.\/general-access\.js';/);
});

test('novo perfil aprovado recebe somente as duas consultas gerais e conserva metadados normais', async () => {
  const h = harness();
  const input = profileInput();
  const before = structuredClone(input);
  const result = await h.save(input, 'admin-ficticio');
  assert.equal(result.id, 'pessoa-ficticia');
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.writes[0].ref, {collection: 'users', id: 'pessoa-ficticia'});
  const record = h.writes[0].record;
  assert.deepEqual(record.permissions, {trainingsRead: true, notificationsRead: true});
  assert.equal(record.active, true);
  assert.equal(record.access, true);
  assert.equal(record.role, 'anestesiologista');
  assert.equal(record.firstLoginCohort, 'REVIEW');
  assert.ok(record.createdAt.serverTimestamp);
  assert.ok(record.updatedAt.serverTimestamp);
  assert.deepEqual(h.reads.map((ref) => ref.collection), ['users']);
  assert.equal(h.batchCount(), 0);
  assert.deepEqual(input, before);
});

test('saveUserProfile preserva firstLoginCohort existente e ignora qualquer tentativa de alterá-lo pelo formulário comum', async () => {
  for (const cohort of FIRST_LOGIN_COHORTS) {
    const h = harness({current: {uid:'pessoa-ficticia',createdAt:{seconds:123,nanoseconds:0},firstLoginCohort:cohort,permissions:{}}});
    await h.save(profileInput({firstLoginCohort:'OPERATIONAL'}), 'admin-ficticio');
    assert.equal(h.writes[0].record.firstLoginCohort, cohort);
  }
});

test('saveUserProfile deixa perfis legados sem classificação e bloqueia classificação persistida inválida sem escrita', async () => {
  const legacy = harness({current: {uid:'pessoa-ficticia',createdAt:{seconds:123,nanoseconds:0},permissions:{}}});
  await legacy.save(profileInput({firstLoginCohort:'OPERATIONAL'}), 'admin-ficticio');
  assert.equal(Object.hasOwn(legacy.writes[0].record,'firstLoginCohort'), false);
  const invalid = harness({current: {uid:'pessoa-ficticia',createdAt:{seconds:123,nanoseconds:0},firstLoginCohort:'ADMIN',permissions:{}}});
  await assert.rejects(invalid.save(profileInput(), 'admin-ficticio'), /classificação de primeiro login existente é inválida/);
  assert.deepEqual(invalid.writes, []);
});

test('perfil existente mantém createdAt e todas as outras permissões aceitas fornecidas pelo formulário', async () => {
  const createdAt = {seconds: 1234, nanoseconds: 0};
  const current = {createdAt, permissions: {eventsRead: true, checklistWrite: true}};
  const h = harness({current});
  const permissions = Object.freeze({eventsRead: true, checklistWrite: true, labelsWrite: true, trainingsManage: true});
  const input = profileInput({permissions});
  const result = await h.save(input, 'admin-ficticio');
  assert.equal(result.createdAt, createdAt);
  assert.deepEqual(h.writes[0].record.createdAt, createdAt);
  assert.deepEqual(h.writes[0].record.permissions, {eventsRead:true, checklistWrite:true, trainingsManage:true, trainingsRead: true, notificationsRead: true});
  assert.deepEqual(current, {createdAt, permissions: {eventsRead: true, checklistWrite: true}});
  assert.equal(permissions.trainingsManage, true);
  assert.equal(Object.hasOwn(permissions, 'notificationsRead'), false);
});

test('perfil aprovado sem mapa ou com leituras false recebe as duas consultas ao salvar', async () => {
  for (const permissions of [undefined, null, {trainingsRead: false, notificationsRead: false}]) {
    const h = harness();
    await h.save(profileInput({permissions}), 'admin-ficticio');
    assert.deepEqual(h.writes[0].record.permissions, {trainingsRead: true, notificationsRead: true});
  }
});

test('saveUserProfile mantém o filtro de IDs conhecidos e de valores exatamente true', async () => {
  const h = harness();
  const input = profileInput({permissions: {
    labelsRead: true, eventsWrite: true, checklistWrite: false, occurrencesRead:true, occurrencesWrite:true, occurrencesAuditRead:true,
    usersManage: 'true', admin: 1, financeRead: 'yes', desconhecida: true,
    trainingsRead: false, notificationsRead: false, notificationsManage: false
  }});
  const before = structuredClone(input);
  await h.save(input, 'admin-ficticio');
  assert.deepEqual(h.writes[0].record.permissions, {eventsWrite: true, occurrencesRead:true, occurrencesWrite:true,
    occurrencesAuditRead:true, trainingsRead: true, notificationsRead: true});
  assert.deepEqual(input, before);
});

test('salvar perfil não aprovado não acrescenta as consultas gerais nem privilégios administrativos', async () => {
  for (const flags of [{active: false, access: true}, {active: true, access: false}, {active: false, access: false},
    {active: undefined, access: true}, {active: true, access: undefined}, {active: 'true', access: true}, {active: true, access: 1}]) {
    const h = harness();
    const input = profileInput({...flags, permissions: {labelsRead: true, trainingsRead: false, notificationsRead: false}});
    await h.save(input, 'admin-ficticio');
    assert.deepEqual(h.writes[0].record.permissions, {});
    assert.equal(h.writes[0].record.active, flags.active === true);
    assert.equal(h.writes[0].record.access, flags.access === true);
  }
});

test('FA profile administration preserves legacy Etiquetas grants without accepting new changes',async()=>{
  const h=harness({current:{createdAt:{seconds:1},permissions:{labelsRead:true,labelsWrite:false}}});
  await h.save(profileInput({permissions:{labelsRead:false,labelsWrite:true,labelsManage:true}}),'admin-ficticio');
  assert.deepEqual(h.writes[0].record.permissions,{trainingsRead:true,notificationsRead:true,labelsRead:true,labelsWrite:false});
});

test('normalização de UID, e-mail, nome, sigla, telefone e função é preservada', async () => {
  const h = harness();
  await h.save(profileInput({uid: ' pessoa-ficticia ', email: ' test-user-1@example.test ', displayName: ' Pessoa Fictícia ',
    sigla: ' pf ', phone: ' 000000000 ', role: ' anestesiologista '}), 'admin-ficticio');
  const record = h.writes[0].record;
  assert.equal(record.uid, 'pessoa-ficticia');
  assert.equal(record.email, 'test-user-1@example.test');
  assert.equal(record.displayName, 'Pessoa Fictícia');
  assert.equal(record.sigla, 'PF');
  assert.equal(record.phone, '000000000');
  assert.equal(record.role, 'anestesiologista');
});

test('a recusa de alteração das próprias permissões continua antes de qualquer consulta ou gravação', async () => {
  for (const permissions of [{}, {trainingsRead: true, notificationsRead: true}, {admin: true}]) {
    const h = harness();
    await assert.rejects(h.save(profileInput({uid: ' admin-ficticio ', permissions}), 'admin-ficticio'), /não pode alterar as próprias permissões/);
    assert.deepEqual(h.reads, []);
    assert.deepEqual(h.writes, []);
    assert.equal(h.batchCount(), 0);
  }
});

test('entrada inválida continua impedindo consultas e gravações antes da concessão', async () => {
  for (const overrides of [{uid: 'invalid/path'}, {email: 'sem-arroba'}, {displayName: ''}, {sigla: 'x'.repeat(21)},
    {phone: 'x'.repeat(41)}, {role: 'papel-desconhecido'}]) {
    const h = harness();
    await assert.rejects(h.save(profileInput(overrides), 'admin-ficticio'), /Confira UID/);
    assert.deepEqual(h.reads, []);
    assert.deepEqual(h.writes, []);
  }
});

test('cadastro direto não consulta nem atualiza solicitações antigas', async () => {
  const h = harness({request: {status: 'PENDING'}});
  await h.save(profileInput({permissions: {eventsRead: true}}), 'admin-ficticio');
  assert.equal(h.batchCount(), 0);
  assert.equal(h.commitCount(), 0);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].kind, 'set');
  assert.deepEqual(h.writes[0].ref, {collection: 'users', id: 'pessoa-ficticia'});
  assert.deepEqual(h.writes[0].record.permissions, {eventsRead: true, trainingsRead: true, notificationsRead: true});
  assert.deepEqual(h.reads.map(ref=>ref.collection),['users']);
});

test('solicitação já resolvida mantém gravação direta e não altera a solicitação', async () => {
  const h = harness({request: {status: 'APPROVED'}});
  await h.save(profileInput(), 'admin-ficticio');
  assert.equal(h.batchCount(), 0);
  assert.equal(h.commitCount(), 0);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].ref.collection, 'users');
});

test('erro de leitura ou gravação é propagado sem concessão local nem resultado de sucesso falso', async () => {
  for (const option of ['readError', 'writeError']) {
    const error = Object.assign(new Error('Falha fictícia de acesso'), {code: 'permission-denied'});
    const h = harness({[option]: error});
    await assert.rejects(h.save(profileInput(), 'admin-ficticio'), (actual) => actual === error);
    assert.deepEqual(h.writes, []);
    assert.equal(h.commitCount(), 0);
  }
});


test('salvar a edição administrativa conserva as liberações individuais explícitas e não as concede por padrão', async () => {
  const h = harness({current: profileInput({permissions: {managementModuleEnabled: true, performanceModuleEnabled: true}, createdAt: 'ORIGINAL'})});
  const input = profileInput({permissions: {managementModuleEnabled: true, performanceModuleEnabled: true, managementRead: true}});
  await h.save(input, 'admin-ficticio');
  assert.equal(h.writes[0].record.permissions.managementModuleEnabled, true);
  assert.equal(h.writes[0].record.permissions.performanceModuleEnabled, true);
  assert.equal(h.writes[0].record.permissions.admin, undefined);
  const ordinary = harness();
  await ordinary.save(profileInput({permissions: {managementModuleEnabled: 'true', performanceModuleEnabled: false}}), 'admin-ficticio');
  assert.equal(ordinary.writes[0].record.permissions.managementModuleEnabled, undefined);
  assert.equal(ordinary.writes[0].record.permissions.performanceModuleEnabled, undefined);
});
