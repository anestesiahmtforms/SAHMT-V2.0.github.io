import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../apps-script-fg/Activation.gs',import.meta.url),'utf8');
const valid={phase:'TARGET_READY',sourceProducersRetired:true,sourceRulesFrozen:true,finalDeltaVerified:true,targetProjectId:'sahmt-checklist-fg',finalDeltaSha256:'a'.repeat(64)};
function fixture(proof,{failPull=false,alreadyActive=false}={}){
  const props=new Map(),triggers=[],removed=[],transactions=[],commits=[];
  const context=vm.createContext({console:{log(){}},Date,Map,SAHMT_V2_CONFIG:{projectId:'sahmt-checklist-fg'},FG_NATIVE_RELEASE:'fg-checklist-independent-v1',OSC:{sheetId:'synthetic-private-sheet',enabled:'enabled',handlers:['own-edit']},fgNativeOwner_(){},getFirestoreDocument_:()=>proof,
    verificarProntidaoChecklistFG(){},configurarRecepcaoCienciaFG_(){},sahmtV2Properties_:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)}),
    checklistSourceTransaction_:fn=>{const result=fn('synthetic');transactions.push(result.writes);return result.result;},evaluationGet_:(collection)=>alreadyActive?{release:'fg-checklist-independent-v1',finalDeltaSha256:valid.finalDeltaSha256,activatedAt:new Date('2026-11-07T18:00:00Z')}:null,
    evaluationWrite_:(collection,id,data,previous,times)=>({collection,id,data,previous,times}),ativarControleOperacionalV1:()=>({code:'SHEET_ACTIVE'}),ScriptApp:{getProjectTriggers:()=>triggers.map(name=>({getHandlerFunction:()=>name})),deleteTrigger:trigger=>removed.push(trigger.getHandlerFunction()),newTrigger:()=>assert.fail('no activation clock')},
    oscRun_:()=>{if(failPull)throw Error('SYNTHETIC_PULL_FAILURE');return {received:0};},instalarApuracaoChecklistFG_:()=>{triggers.push('validarCienciaChecklistFG');return {dueAt:'2026-11-08T02:59:00Z'};},validarCienciaChecklistFG:()=>assert.fail('Activation cannot run scoring outside its schedule'),firestoreDocumentsUrl_:path=>'https://firestore.googleapis.com/v1/projects/sahmt-checklist-fg/databases/(default)/documents'+path,firestoreDocumentName_:(collection,id)=>'projects/sahmt-checklist-fg/databases/(default)/documents/'+collection+'/'+id,firestoreFieldsFromJs_:value=>value,firestoreRequest_:(url,options)=>commits.push({url,body:JSON.parse(options.payload)})});
  vm.runInContext(source,context);context.reconciliarBaseFinalChecklistFG_=hash=>assert.equal(hash,valid.finalDeltaSha256);
  return {context,props,triggers,removed,transactions,commits};
}
test('FG native activation requires source producer retirement, frozen writes and the exact final destination proof',()=>{
  for(const proof of [{},{...valid,sourceRulesFrozen:false},{...valid,sourceProducersRetired:false},{...valid,finalDeltaVerified:false},{...valid,targetProjectId:'sahmt-17a16'}]){
    const f=fixture(proof);assert.throws(()=>f.context.ativarChecklistFG(),/FG_MIGRATION_NOT_VERIFIED/);assert.equal(f.props.size,0);assert.equal(f.transactions.length,0);assert.equal(f.triggers.length,0);
  }
});
test('FG activation initializes its own science and scoring runtime, installs only owned tasks and writes one destination receipt',()=>{
  const f=fixture(valid);f.context.ativarDemandaChecklistFG=()=>f.triggers.push("aoAbrirChecklistFG");const result=f.context.ativarChecklistFG();assert.equal(result.code,'FG_CHECKLIST_INDEPENDENTE_ATIVO');
  assert.equal(f.props.get('FG_CUTOVER_ENABLED'),'YES');assert.deepEqual(f.triggers,['aoAbrirChecklistFG']);assert.equal(result.incrementalPullMinutes,0);
  assert.deepEqual(Array.from(f.transactions[0],w=>w.collection),['checklistScienceRuntime','fgPerformanceRuntime']);
  assert.equal(f.commits.length,1);assert.equal(f.commits[0].body.writes[0].update.name,'projects/sahmt-checklist-fg/databases/(default)/documents/migrationControl/apps-script-activation');
});
test('a failed native activation disables owned automation and cannot leave a success receipt',()=>{
  const f=fixture(valid,{failPull:true});assert.throws(()=>f.context.ativarChecklistFG(),/SYNTHETIC_PULL_FAILURE/);assert.equal(f.props.get('FG_CUTOVER_ENABLED'),'NO');assert.equal(f.props.get('enabled'),'NO');assert.equal(f.commits.length,0);assert.deepEqual(f.triggers,[]);assert.deepEqual(f.removed,[]);
});
test('an activation retry preserves the original science and performance activation epochs',()=>{
  const f=fixture(valid,{alreadyActive:true});f.context.ativarDemandaChecklistFG=()=>{};f.context.ativarChecklistFG();assert.ok(f.transactions[0].every(w=>!w.times.includes('activatedAt')));
});
test('FG installs one owner-checked open trigger before retiring clocks and preserves edit/change and other jobs',()=>{
 const {context:c,props}=fixture(valid);
 const tasks=new Map(),events={ON_EDIT:'edit',ON_CHANGE:'change',ON_OPEN:'open',CLOCK:'clock'};
 const book={getId:()=> 'synthetic-private-sheet'};
 const add=(name,type,k)=>{const task={getUniqueId:()=>k,getEventType:()=>type,getHandlerFunction:()=>name,getTriggerSourceId:book.getId};tasks.set(k,task);return task;};
 add('edit','edit','1');add('change','change','2');add('receberChecklistFG','clock','3');
 add('recuperarPendenciasPontuacaoChecklistFG','clock','4');add('other','clock','5');
 props.set('SAHMT_OPERATIONAL_TRIGGER_IDS','["1","2"]');props.set('enabled','YES');props.set('cursor-checklists','cursor');props.set('FG_CUTOVER_ENABLED','YES');
 c.OSC.handlers=['legacy','edit','change'];c.OSC.cursor='cursor-';c.FG_SCORE_CLOCK_PROPERTY='legacy-clock';
 c.sahmtV2Properties_=()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)});
 c.oscBook_=()=>book;c.oscLocked_=fn=>fn();c.sahmtRequireFolders_=()=>{};c.checklistScienceAssertOperator_=()=>{};
 c.fgScoringRuleForDay_=()=>({version:1});c.checklistSaoPauloDay_=()=> '2026-12-12';
 c.ScriptApp={EventType:events,getProjectTriggers:()=>[...tasks.values()],deleteTrigger:t=>tasks.delete(t.getUniqueId()),
  newTrigger:name=>({forSpreadsheet:b=>{assert.equal(b,book);return {onOpen:()=>({create:()=>add(name,'open','6')})};}})};
 const create=c.ScriptApp.newTrigger;
 c.ScriptApp.newTrigger=()=>{throw Error('NO_OPEN')};
 assert.throws(()=>c.ativarDemandaChecklistFG(),/NO_OPEN/);assert.deepEqual([...tasks.keys()],['1','2','3','4','5']);
 c.ScriptApp.newTrigger=create;
 assert.equal(c.ativarDemandaChecklistFG().code,'FG_DEMAND_ACTIVE');c.ativarDemandaChecklistFG();
 assert.deepEqual([...tasks.keys()],['1','2','5','6']);assert.equal(props.get('cursor-checklists'),'cursor');
 const calls=[];c.oscRun_=mode=>calls.push(mode);c.recuperarPendenciasPontuacaoChecklistFG=()=>calls.push('recover');
 c.aoAbrirChecklistFG({source:book,triggerUid:'9'});c.aoAbrirChecklistFG({source:{getId:()=> 'other'},triggerUid:'6'});
 assert.deepEqual(calls,[]);c.aoAbrirChecklistFG({source:book,triggerUid:'6'});assert.deepEqual(calls,['OPEN','recover']);
});

test('opening FG imports the delta without exporting pending sheet edits or advancing past a conflict',async()=>{
 const code=await readFile(new URL('../apps-script-fg/OperationalSheetControl.gs',import.meta.url),'utf8');
 const props=new Map([['SAHMT_OPERATIONAL_SHEETS_ENABLED','YES'],['SAHMT_OPERATIONAL_CURSOR_checklists','{"timestamp":"original"}']]);
 const view={rows:new Map([['checklists/a',{cells:['edited']}],['checklists/b',{cells:['original']}]])};
 const state=new Map(['a','b'].map(k=>['checklists/'+k,{cells:['original'],updateTime:'old'}]));
 const saved=[],range={setValues(){},setNumberFormat(){}},book={getSheetByName:()=>({getRange:()=>range,setColumnWidths(){}})};
 const c=vm.createContext({console:{log(){}},Date,Map,JSON});
 vm.runInContext(code,c);
 Object.assign(c,{sahmtV2Properties_:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)}),
  oscLocked_:fn=>fn(),oscBook_:()=>book,oscState_:()=>state,oscCatalog_:()=>({}),oscRows_:()=>view,
  oscTable_:()=>assert.fail('must not apply outgoing sheet edits'),oscApply_:()=>assert.fail('no outgoing edit'),
  firestoreDocumentsUrl_:v=>v,firestoreRequest_:p=>{assert.equal(p,':runQuery');return ['a','b'].map(k=>({
    document:{name:'checklists/'+k,fields:{updatedAt:{timestampValue:'new'}},updateTime:'new'}}));},
  oscDocKey_:d=>d.name,firestoreFieldsToJs_:v=>v,oscRow_:()=>['new'],oscSetRow_:(_,t,k)=>saved.push(k),oscSaveState_:()=>{}});
 const result=c.oscRun_('OPEN',{});
 assert.equal(result.conflicts,1);assert.equal(result.received,1);assert.deepEqual(saved,['checklists/b']);
 assert.equal(JSON.parse(props.get('SAHMT_OPERATIONAL_CURSOR_checklists')).timestamp,'original');
 view.rows.get('checklists/a').cells=['original'];c.oscRun_('OPEN',{});
 assert.equal(JSON.parse(props.get('SAHMT_OPERATIONAL_CURSOR_checklists')).name,'checklists/b');
});
