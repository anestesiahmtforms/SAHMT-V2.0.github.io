import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

async function load(station, names) {
  const directory = new URL('../apps-script-' + station.toLowerCase() + '/', import.meta.url);
  const sources = await Promise.all(['Config.gs', ...names].map(name => readFile(new URL(name, directory), 'utf8')));
  const context = vm.createContext({console});
  new vm.Script(sources.join('\n')).runInContext(context);
  return {context, sources, run: code => vm.runInContext(code, context)};
}

test('FI controls contain only operational events and target their own project and folder', async () => {
  const script = await load('FI', ['OperationalSheetControl.gs', 'Setup.gs']);
  assert.deepEqual(JSON.parse(script.run('JSON.stringify(OSC.tables.map(t=>t.collection))')), ['events']);
  assert.equal(script.run('SAHMT_V2_CONFIG.projectId'), 'sahmt-operacional-fi');
  assert.equal(script.run('SAHMT_V2_CONFIG.ownerEmail'), 'anestesiahmtforms9@gmail.com');
  assert.equal(script.run('SAHMT_V2_CONFIG.reportsFolderId'), '1ltCtUrtKCosmtYB3RapXvt12z8-jFIVM');
  assert.throws(() => script.run("oscDocKey_({name:'projects/sahmt-17a16/databases/(default)/documents/events/id'})"), /CONTROLE_DOCUMENTO_INVALIDO/);
  assert.throws(() => script.run("oscDocKey_({name:'projects/sahmt-operacional-fi/databases/(default)/documents/labels/id'})"), /CONTROLE_RECURSO_INVALIDO/);
});

test('FI sheet changes queue the cross-project projection instead of writing a local copy of Escala', async () => {
  const script = await load('FI', ['OperationalSheetControl.gs']);
  const writes = JSON.parse(script.run("JSON.stringify(oscScheduleWrites_('events/event-id',{date:'2026-11-06',scheduleSigla:'AA'},{version:2,date:'2026-11-07'},new Date('2026-11-06T14:00:00Z')))"));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].update.name, 'projects/sahmt-operacional-fi/databases/(default)/documents/eventProjectionOutbox/event-id-2');
  assert.equal(writes[0].update.fields.status.stringValue, 'PENDING');
  assert.deepEqual(writes[0].currentDocument, {exists: false});
});

test('FJ publication preserves release markings, times and event highlights when changing positions', async () => {
  const script = await load('FJ', ['ScheduleSourceSync.gs', 'Setup.gs']);
  assert.equal(script.run('SAHMT_V2_CONFIG.projectId'), 'sahmt-escala-fj');
  assert.equal(script.run('SAHMT_V2_CONFIG.ownerEmail'), 'anestesiahmtforms10@gmail.com');
  const plan = JSON.parse(script.run(`JSON.stringify(buildScheduleSourcePlan_({schedule:[{id:'2026-11-06',date:'2026-11-06',positions:[{position:1,sigla:'BB'}]}],vacations:[]},
    {scheduleDays:[{id:'2026-11-06',date:'2026-11-06',positions:[{position:1,sigla:'AA'}],version:4,_documentName:'projects/sahmt-escala-fj/databases/(default)/documents/scheduleDays/2026-11-06',_updateTime:'2026-11-06T14:00:00Z',highlights:{siglas:['AA'],releaseTimes:{AA:1000},events:['EVENTO:AA:BB:id']}}],vacations:[]}))`));
  assert.equal(plan.writes.length, 1);
  assert.ok(!('highlights' in plan.writes[0].update.fields));
  assert.equal(plan.writes[0].update.fields.version.integerValue, '5');
  assert.equal(plan.writes[0].currentDocument.updateTime, '2026-11-06T14:00:00Z');
});

test('FJ seed dates become native sheet dates while publication retains ISO date keys', async () => {
  const script = await load('FJ', ['ScheduleSourceSync.gs', 'Setup.gs']);
  const calls = [];
  script.context.Utilities = {parseDate:(day, timezone, format)=>{calls.push([day, timezone, format]);return new Date(day+'T03:00:00Z');}};
  assert.equal(script.run("sahmtSeedDate_('15/11/2026')").toISOString(), '2026-11-15T03:00:00.000Z');
  assert.deepEqual(calls, [['2026-11-15', 'America/Sao_Paulo', 'yyyy-MM-dd']]);
  assert.equal(script.run("scheduleSourceDate_('15/11/2026')"), '2026-11-15');
  assert.equal(script.run("scheduleSourceDate_('2026-11-15')"), '2026-11-15');
});

test('initial scripts block activation/publication until the cutover is explicitly enabled', async () => {
  const fi = await load('FI', ['OperationalSheetControl.gs']);
  const fj = await load('FJ', ['ScheduleSourceSync.gs']);
  for (const script of [fi, fj]) script.context.PropertiesService = {getScriptProperties: () => ({getProperty: () => null})};
  assert.throws(() => fi.run('ativarControleOperacionalV1()'), /CONTROLE_AGUARDANDO_MIGRACAO/);
  assert.throws(() => fj.run('publishScheduleSourceToFirestore()'), /Publicação aguardando/);
});

for (const station of ['FI', 'FJ']) {
  async function privacyFixture(options = {}) {
    const script = await load(station, []);
    const expectedOwner = script.run('SAHMT_V2_CONFIG.ownerEmail');
    const expectedId = script.run('SAHMT_V2_CONFIG.reportsFolderId');
    const grants = [{email: 'collaborator@example.com', role: 'writer'}];
    let access = options.access || 'ANYONE_WITH_LINK', writes = 0, reads = 0;
    const folder = {
      getId: () => options.folderId || expectedId,
      getOwner: () => ({getEmail: () => options.owner || expectedOwner}),
      getSharingAccess: () => access,
      setSharing: (nextAccess, permission) => {
        writes++;
        assert.equal(nextAccess, 'PRIVATE');
        assert.equal(permission, 'VIEW');
        if (options.failWrite) throw Error('WRITE_FAILED');
        if (!options.failReadback) access = nextAccess;
      },
    };
    script.context.Session = {getEffectiveUser: () => ({getEmail: () => options.executor || expectedOwner})};
    script.context.PropertiesService = {getScriptProperties: () => ({getProperty: () => options.prepared ? 'existing-sheet' : null})};
    script.context.DriveApp = {
      Access: {PRIVATE: 'PRIVATE'}, Permission: {VIEW: 'VIEW'},
      getFolderById: id => {assert.equal(id, expectedId); reads++; return folder;},
    };
    return {...script, grants, writes: () => writes, reads: () => reads};
  }

  test(station + ' initial privacy repair is idempotent and preserves explicit grants', async () => {
    const script = await privacyFixture();
    script.run('sahmtPreparePrivateFolder_()');
    script.run('sahmtPreparePrivateFolder_()');
    assert.equal(script.writes(), 1);
    assert.equal(script.reads(), 4);
    assert.deepEqual(script.grants, [{email: 'collaborator@example.com', role: 'writer'}]);
  });

  test(station + ' rejects wrong executor, owner or folder before changing sharing', async () => {
    for (const options of [{executor: 'other@example.com'}, {owner: 'anestesiahmtforms@gmail.com'}, {folderId: 'wrong-folder'}]) {
      const script = await privacyFixture(options);
      assert.throws(() => script.run('sahmtPreparePrivateFolder_()'), /EXECUTOR_PASTA_INVALIDO|PROPRIETARIO_PASTA_INVALIDO/);
      assert.equal(script.writes(), 0);
    }
  });

  test(station + ' privacy repair fails closed and never repairs an established sheet', async () => {
    for (const options of [{failWrite: true}, {failReadback: true}, {prepared: true}]) {
      const script = await privacyFixture(options);
      assert.throws(() => script.run('sahmtPreparePrivateFolder_()'), /WRITE_FAILED|não está privada/);
      assert.equal(script.writes(), options.prepared ? 0 : 1);
    }
    const script = await privacyFixture();
    assert.throws(() => script.run('sahmtV2RequirePrivateFolder_()'), /não está privada/);
    assert.equal(script.writes(), 0);
  });
}

test('FJ seed values cannot become spreadsheet formulas', async () => {
  const script = await load('FJ', ['Setup.gs']);
  assert.deepEqual(JSON.parse(script.run(`JSON.stringify(sahmtSafeSeedRow_(['=IMPORTXML("https://example.com")','+1','-2','@x','AA','2026-11-06',17]))`)),
    ['\'=IMPORTXML("https://example.com")', "'+1", "'-2", "'@x", 'AA', '2026-11-06', 17]);
});

test('FJ conserva a edição de atraso, o arquivo e a fila de projeção sem campos de outros módulos',async()=>{
 const {context:c,run}=await load('FJ',['OperationalSheetControl.gs','EventsActivation.gs']);
 const table=c.oscTable_('events');
 const event={active:true,version:1,eventType:'ATRASO',memberStatus:'Pessoa',date:'2026-12-10',delayMultiple:1,
  payer:'Pessoa',creditor:'Equipe',amountToPay:null};
 const current={name:c.oscFullName_('events/demo'),fields:c.firestoreFieldsFromJs_(event),updateTime:'v1'};
 const plan=c.oscPlanMutation_(table,current,{updateTime:'v1'},{delayMultiple:3},false,'backup',run('new Date()'));
 assert.equal(plan.after.delayMultiple,3);
 assert.equal(plan.after.amountToPay,null);
 assert.equal(plan.after.version,2);
 assert.equal(Object.hasOwn(plan.after,'lastEditSource'),false);
 assert.equal(plan.writes[0].update.fields.source.stringValue,'PLANILHA');
 assert.equal(plan.writes[1].currentDocument.updateTime,'v1');
 const [queued]=c.oscScheduleWrites_('events/demo',plan.after,run('new Date()'));
 assert.equal(queued.update.name,c.oscFullName_('eventProjectionOutbox/demo-2'));
 assert.equal(queued.update.fields.status.stringValue,'PENDING');
 for(const name of ['events','eventProjectionOutbox','operationalSheetArchives','scheduleDays','vacations'])
  assert.equal(c.sahmtCollectionFolders_(name).length,1);
 for(const name of ['labels','checklists','fgPerformanceLedger'])
  assert.throws(()=>c.sahmtCollectionFolders_(name),/CONTROLE_RECURSO_INVALIDO/);
 assert.throws(()=>c.oscValidate_(table,{...event,delayMultiple:7}),/CONTROLE_ATRASO_INVALIDO/);
});

// A former clock invocation must only hand off to the spreadsheet open trigger.
async function pullFixture(){
 const {context:c}=await load('FJ',['OperationalSheetControl.gs','EventsActivation.gs']);
 const id='1tkFlErSuz9iaj-uoR6zcAiGxvH5sT3n2HOAJi331i8Q';
 const props=new Map([['FJ_EVENTS_SPREADSHEET_ID',id],['FJ_EVENTS_CUTOVER_ENABLED','YES'],['SAHMT_OPERATIONAL_SHEETS_ENABLED','YES'],['FJ_EVENTS_PULL_TRIGGER_ID','old']]);
 const actions=[],trigger=(uid,name,type)=>({getUniqueId:()=>uid,getHandlerFunction:()=>name,getEventType:()=>type,getTriggerSourceId:()=>id});
 const triggers=[trigger('old','receberEventosEscalaFJ','CLOCK'),trigger('edit','aoEditarRegistrosOperacionaisV1','EDIT'),trigger('menu','abrirMenuEscalaFJ','OPEN')];
 c.oscOwner_=()=>{}; c.sahmtV2Properties_=()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)});
 c.oscLocked_=fn=>fn();
 c.sahmtV2RequirePrivateSpreadsheet_=key=>assert.equal(key,id);
 c.oscRun_=mode=>actions.push(mode);
 c.ScriptApp={EventType:{CLOCK:'CLOCK',ON_OPEN:'OPEN'},getProjectTriggers:()=>triggers.slice(),
  newTrigger:name=>({forSpreadsheet:key=>{assert.equal(key,id);return {onOpen:()=>({create(){
   const item=trigger('new',name,'OPEN');triggers.push(item);actions.push('create');return item;
  }})}}}),deleteTrigger:item=>{actions.push('delete:'+item.getUniqueId());triggers.splice(triggers.indexOf(item),1)}};
 return {c,id,actions,triggers,props};
}

test('FJ moves only the old events clock to open, without a Firestore pull or duplicate triggers',async()=>{
 const {c,id,actions,triggers}=await pullFixture();
 c.receberEventosEscalaFJ({triggerUid:'old'});
 assert.deepEqual(actions,['create','delete:old']);
 assert.deepEqual(triggers.map(t=>t.getUniqueId()),['edit','menu','new']);
 c.receberEventosEscalaFJ({triggerUid:'old'});
 assert.deepEqual(actions,['create','delete:old']);
 const open=triggers.at(-1).getHandlerFunction();
 c[open]({triggerUid:'new',source:{getId:()=>id}});
 assert.equal(actions.at(-1),'PULL');
});

test('FJ checks trigger, workbook and enabled state before opening and retains manual recovery',async()=>{
 const {c,id,actions,triggers,props}=await pullFixture();
 c.receberEventosEscalaFJ({triggerUid:'old'});
 const open=triggers.at(-1).getHandlerFunction();
 actions.length=0;
 c[open]({triggerUid:'other',source:{getId:()=>id}});
 c[open]({triggerUid:'new',source:{getId:()=>id+'x'}});
 props.set('SAHMT_OPERATIONAL_SHEETS_ENABLED','NO');
 c[open]({triggerUid:'new',source:{getId:()=>id}});
 assert.deepEqual(actions,[]);
 props.set('SAHMT_OPERATIONAL_SHEETS_ENABLED','YES');
 c.receberEventosEscalaFJ();
 assert.deepEqual(actions,['PULL']);
});

test('FJ does not delete the existing trigger if creating the on-open handler fails',async()=>{
 const {c,actions,triggers}=await pullFixture();
 c.ScriptApp.newTrigger=()=>{throw Error('quota')};
 assert.throws(()=>c.receberEventosEscalaFJ({triggerUid:'old'}),/quota/);
 assert.deepEqual(actions,[]);
 assert.equal(triggers[0].getUniqueId(),'old');
});
