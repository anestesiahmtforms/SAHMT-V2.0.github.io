import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const read=name=>readFile(new URL('../apps-script-fh/'+name,import.meta.url),'utf8');
test('final sheet reconciliation includes old timestamps and removes stale rows before activation',async()=>{
 const properties=new Map(),rows=new Map([['labels/removed',{cells:['old']}] ]),state=new Map([['labels/removed',{cells:['old'],deleted:false}]]),written=[];
 const documents=[{name:'labels/late-copy',updateTime:'old-version',fields:{active:true}}];
 const sheet={getMaxRows:()=>100,getLastRow:()=>2,getRange:()=>({clearContent(){written.push('clear');},setValues(values){written.push(values);}})};
 const context=vm.createContext({console,Date,Map,OSC:{enabled:'enabled',cursor:'cursor-'},oscOwner_(){},oscLocked_:fn=>fn(),sahmtV2Properties_:()=>({getProperty:key=>properties.get(key),setProperty:(key,value)=>properties.set(key,value)}),oscBook_:()=>({}),oscTable_:()=>({}),oscRows_:()=>({sheet,rows}),oscState_:()=>state,oscEqual_:(a,b)=>JSON.stringify(a)===JSON.stringify(b),oscList_:()=>documents,oscBackup_(){},firestoreFieldsToJs_:x=>x,oscDocKey_:x=>x.name,oscRow_:()=>['new'],oscCanonical_:x=>x,oscHeaders_:()=>['value'],oscSaveState_:(_,next)=>written.push([...next.keys()]),oscSummary_(){},SpreadsheetApp:{flush(){}}});
 vm.runInContext(await read('Activation.gs'),context);
 context.reconciliarBaseFinalEtiquetasFH('a'.repeat(64));
 assert.equal(written[0],'clear');assert.deepEqual(JSON.parse(JSON.stringify(written[1])),[['new']]);assert.deepEqual(written[2],['labels/late-copy']);assert.equal(properties.get('FH_FINAL_BASE_RECONCILED'),'a'.repeat(64));
 properties.set('enabled','YES');context.reconciliarBaseFinalEtiquetasFH('a'.repeat(64));
 assert.throws(()=>context.reconciliarBaseFinalEtiquetasFH('b'.repeat(64)),/CONTROLE_INATIVO/);
});
test('FH native sheet control accepts only its own labels and owner and begins inactive',async()=>{
 const c=vm.createContext({console,Session:{getEffectiveUser:()=>({getEmail:()=> 'wrong@example.test'})},PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})}});vm.runInContext((await Promise.all(['Config.gs','OperationalSheetControl.gs'].map(read))).join('\n'),c);
 assert.equal(vm.runInContext('SAHMT_V2_CONFIG.projectId',c),'sahmt-etiquetas-fh');assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(OSC.tables.map(t=>t.collection))',c)),['labels']);
 assert.throws(()=>c.oscOwner_(),/CONTROLE_EXECUTOR_INVALIDO/);assert.throws(()=>c.ativarControleOperacionalV1(),/FH_AGUARDANDO_MIGRACAO/);
 for(const project of ['sahmt-17a16','sahmt-operacional-fi'])assert.throws(()=>c.oscDocKey_({name:'projects/'+project+'/databases/(default)/documents/labels/l1'}),/CONTROLE_DOCUMENTO_INVALIDO/);
 assert.throws(()=>c.oscDocKey_({name:'projects/sahmt-etiquetas-fh/databases/(default)/documents/checklists/c1'}),/CONTROLE_RECURSO_INVALIDO/);
});
test('FH native activation demands a final own-project proof before enabling triggers or writing a receipt',async()=>{
 const source=(await Promise.all(['Config.gs','Activation.gs'].map(read))).join('\n');
 const valid={phase:'TARGET_READY',finalDeltaVerified:true,sourceProducersRetired:true,targetProjectId:'sahmt-etiquetas-fh',finalDeltaSha256:'a'.repeat(64)};
 for(const proof of [{},{...valid,sourceProducersRetired:false},{...valid,targetProjectId:'sahmt-17a16'},valid]){
  const props=new Map(),calls=[],triggers=[],c=vm.createContext({console,Date,OSC:{sheetId:'synthetic-private-sheet'},oscOwner_(){},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},ativarControleOperacionalV1:()=>({code:'ACTIVE'}),oscRun_:()=>({received:0})});
  vm.runInContext(source,c);c.ativarDemandaEtiquetasFH=()=>triggers.push('aoAbrirEtiquetasFH');c.reconciliarBaseFinalEtiquetasFH=hash=>{assert.equal(hash,valid.finalDeltaSha256);};c.sahmtV2RequirePrivateSpreadsheet_=()=>{};c.firestoreFieldsToJs_=x=>x;c.firestoreRequest_=(url,options)=>{calls.push({url,options});return {fields:proof};};
  if(proof===valid){assert.equal(c.ativarEtiquetasFH().periodicReads,false);assert.equal(props.get('FH_CUTOVER_ENABLED'),'YES');assert.deepEqual(triggers,['aoAbrirEtiquetasFH']);assert.ok(calls.every(x=>x.url.includes('/sahmt-etiquetas-fh/')));}else{assert.throws(()=>c.ativarEtiquetasFH(),/FH_MIGRACAO_NAO_CONFERIDA/);assert.equal(props.size,0);assert.equal(triggers.length,0);assert.equal(calls.length,1);}
 }
});

test('FH preserves label values and archives edits without adding fields rejected by the PWA',async()=>{
 const c=vm.createContext({Date,Utilities:{parseDate:v=>new Date(v+'T12:00:00Z')}});
 vm.runInContext((await Promise.all(['Config.gs','OperationalSheetControl.gs','OperationalSheetPush.gs','Activation.gs','Setup.gs'].map(read))).join('\n'),c);
 const table=c.oscTable_('labels'),tag={date:'2026-12-12',patientName:'Teste',encounterCode:'123',type:'Particular',
  creditor:'Plantão',staffSiglas:['AA'],amount:12.5,consultation:false,version:1,active:true};
 const current={name:c.oscFullName_('labels/demo'),fields:c.firestoreFieldsFromJs_(tag),updateTime:'v1'};
 const cells=c.oscRow_(table,current),baseline={cells:c.oscCanonical_(cells),updateTime:'v1'};
 assert.equal(cells[7],12.5);
 cells[7]=0;cells[8]='aa, bb';
 const changes=c.oscEditedFields_(table,cells,baseline);
 const plan=c.oscPlanMutation_(table,current,baseline,changes,false,'backup',new Date());
 assert.equal(plan.after.amount,0);
 assert.equal(plan.after.version,2);
 assert.deepEqual(Array.from(plan.after.staffSiglas),['AA','BB']);
 assert.equal(Object.hasOwn(plan.after,'lastEditSource'),false);
 assert.equal(plan.writes.length,2);
 assert.equal(plan.writes[0].update.fields.source.stringValue,'PLANILHA');
 assert.equal(plan.writes[1].currentDocument.updateTime,'v1');
 assert.throws(()=>c.oscValidate_({collection:'events'},tag),/CONTROLE_RECURSO_INVALIDO/);
 assert.throws(()=>c.oscValidate_(table,{...tag,amount:-1}),/CONTROLE_VALOR_INVALIDO/);
 assert.throws(()=>c.oscValidate_(table,{...tag,staffSiglas:[]}),/CONTROLE_PLANTONISTAS_INVALIDOS/);
 const deleted=c.oscPlanMutation_(table,current,baseline,{},true,'backup',new Date());
 assert.equal(deleted.after.sheetArchiveId,'backup');
 assert.equal(deleted.after.active,false);
 assert.equal(deleted.after.patientName,undefined);
});

test('FH limits sheet queries and commits to its own collections and folder policy',async()=>{
 const c=vm.createContext({});
 vm.runInContext(await read('Config.gs'),c);
 const root=c.firestoreDocumentsUrl_('');
 const checked=[];
 c.sahmtRequireFolders_=ids=>checked.push(...ids);
 c.sahmtGuardFirestoreRequest_(root+':commit',{payload:JSON.stringify({writes:['labels','operationalSheetArchives'].map(key=>({update:{name:c.firestoreDocumentName_(key,'demo')}}))})});
 assert.deepEqual(checked,['operacao/etiquetas']);
 for(const collection of ['events','checklists','fgPerformanceLedger','users']){
  assert.throws(()=>c.sahmtGuardFirestoreRequest_(root+':runQuery',{payload:JSON.stringify({structuredQuery:{from:[{collectionId:collection}]}})}),/CONTROLE_RECURSO_INVALIDO/);
 }
});

test('FH installs one owner-checked open trigger before retiring clocks and preserves edit/change and other jobs',async()=>{
 const props=new Map(),c=vm.createContext({console,OSC:{sheetId:'synthetic-private-sheet',enabled:'enabled',ready:'ready'},oscOwner_(){},oscRows_(){},oscTable_(){}});vm.runInContext(await read('Activation.gs'),c);
 const tasks=new Map(),events={ON_EDIT:'edit',ON_CHANGE:'change',ON_OPEN:'open',CLOCK:'clock'};
 const book={getId:()=> 'synthetic-private-sheet'};
 const add=(name,type,k)=>{const task={getUniqueId:()=>k,getEventType:()=>type,getHandlerFunction:()=>name,getTriggerSourceId:book.getId};tasks.set(k,task);return task;};
 add('edit','edit','1');add('change','change','2');add('receberEtiquetasFH','clock','3');
 add('other','clock','5');
 props.set('SAHMT_OPERATIONAL_TRIGGER_IDS','["1","2"]');props.set('enabled','YES');props.set('ready','YES');props.set('cursor-labels',JSON.stringify({timestamp:'2026-11-12'}));props.set('FH_CUTOVER_ENABLED','YES');
 c.OSC.handlers=['legacy','edit','change'];c.OSC.cursor='cursor-';
 c.sahmtV2Properties_=()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)});
 c.oscBook_=()=>book;c.oscLocked_=fn=>fn();
 c.ScriptApp={EventType:events,getProjectTriggers:()=>[...tasks.values()],deleteTrigger:t=>tasks.delete(t.getUniqueId()),
  newTrigger:name=>({forSpreadsheet:b=>{assert.equal(b,book);return {onOpen:()=>({create:()=>add(name,'open','6')})};}})};
 const create=c.ScriptApp.newTrigger;
 c.ScriptApp.newTrigger=()=>{throw Error('NO_OPEN')};
 assert.throws(()=>c.ativarDemandaEtiquetasFH(),/NO_OPEN/);assert.deepEqual([...tasks.keys()],['1','2','3','5']);
 c.ScriptApp.newTrigger=create;
 assert.equal(c.ativarDemandaEtiquetasFH().code,'FH_DEMANDA_ATIVA');c.ativarDemandaEtiquetasFH();
 assert.deepEqual([...tasks.keys()],['1','2','5','6']);assert.equal(JSON.parse(props.get('cursor-labels')).timestamp,'2026-11-12');
 const calls=[];c.oscRun_=mode=>calls.push(mode);
 c.aoAbrirEtiquetasFH({source:book,triggerUid:'9'});c.aoAbrirEtiquetasFH({source:{getId:()=> 'other'},triggerUid:'6'});
 assert.deepEqual(calls,[]);c.aoAbrirEtiquetasFH({source:book,triggerUid:'6'});assert.deepEqual(calls,['OPEN']);
});

test('opening FH imports the delta without exporting pending sheet edits or advancing past a conflict',async()=>{
 const code=await readFile(new URL('../apps-script-fh/OperationalSheetControl.gs',import.meta.url),'utf8');
 const props=new Map([['SAHMT_OPERATIONAL_SHEETS_ENABLED','YES'],['SAHMT_OPERATIONAL_CURSOR_labels','{"timestamp":"original"}']]);
 const view={rows:new Map([['labels/a',{cells:['edited']}],['labels/b',{cells:['original']}]])};
 const state=new Map(['a','b'].map(k=>['labels/'+k,{cells:['original'],updateTime:'old'}]));
 const saved=[],range={setValues(){},setNumberFormat(){}},book={getSheetByName:()=>({getRange:()=>range,setColumnWidths(){}})};
 const c=vm.createContext({console:{log(){}},Date,Map,JSON});
 vm.runInContext(code,c);
 Object.assign(c,{sahmtV2Properties_:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)}),
  oscLocked_:fn=>fn(),oscBook_:()=>book,oscState_:()=>state,oscSummary_:()=>{},oscRows_:()=>view,
  oscTable_:()=>assert.fail('must not apply outgoing sheet edits'),oscApply_:()=>assert.fail('no outgoing edit'),
  firestoreDocumentsUrl_:v=>v,firestoreRequest_:p=>{assert.equal(p,':runQuery');return ['a','b'].map(k=>({
    document:{name:'labels/'+k,fields:{updatedAt:{timestampValue:'new'}},updateTime:'new'}}));},
  oscDocKey_:d=>d.name,firestoreFieldsToJs_:v=>v,oscRow_:()=>['new'],oscSetRow_:(_,k)=>saved.push(k),oscSaveState_:()=>{}});
 const result=c.oscRun_('OPEN',{});
 assert.equal(result.conflicts,1);assert.equal(result.received,1);assert.deepEqual(saved,['labels/b']);
 assert.equal(JSON.parse(props.get('SAHMT_OPERATIONAL_CURSOR_labels')).timestamp,'original');
 view.rows.get('labels/a').cells=['original'];c.oscRun_('OPEN',{});
 assert.equal(JSON.parse(props.get('SAHMT_OPERATIONAL_CURSOR_labels')).name,'labels/b');
});
