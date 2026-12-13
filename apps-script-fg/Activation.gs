/** Owner activation only after scoped source retirement and final reconciliation. */
function ativarChecklistFG(){
  fgNativeOwner_();
  const proof=getFirestoreDocument_('migrationControl','fg-cutover');
  if(!proof||!['TARGET_READY','ACTIVE'].includes(proof.phase)||proof.sourceProducersRetired!==true||proof.sourceRulesFrozen!==true||proof.finalDeltaVerified!==true||proof.targetProjectId!==SAHMT_V2_CONFIG.projectId||!/^[a-f0-9]{64}$/.test(proof.finalDeltaSha256||''))throw Error('FG_MIGRATION_NOT_VERIFIED');
  verificarProntidaoChecklistFG();reconciliarBaseFinalChecklistFG_(proof.finalDeltaSha256);
  configurarRecepcaoCienciaFG_();
  const props=sahmtV2Properties_();props.setProperty('FG_CUTOVER_ENABLED','NO');
  try{
    checklistSourceTransaction_(function(transaction){
      const previous=evaluationGet_('checklistScienceRuntime','state',transaction),performance=evaluationGet_('fgPerformanceRuntime','state',transaction);
      if(performance&&(performance.release!==FG_NATIVE_RELEASE||performance.finalDeltaSha256!==proof.finalDeltaSha256))throw Error('FG_ACTIVATION_CONFLICT');
      const times=previous&&previous.release===FG_NATIVE_RELEASE?['updatedAt']:['activatedAt','updatedAt'];
      return {writes:[
        evaluationWrite_('checklistScienceRuntime','state',{enabled:true,release:FG_NATIVE_RELEASE},previous,times),
        evaluationWrite_('fgPerformanceRuntime','state',{status:'ACTIVE',projectId:SAHMT_V2_CONFIG.projectId,release:FG_NATIVE_RELEASE,rule:'FG_DAILY_ACKNOWLEDGEMENT_V3',finalDeltaSha256:proof.finalDeltaSha256},performance,performance?['updatedAt']:['activatedAt','updatedAt'])
      ],result:true};
    });
    props.setProperty('FG_CUTOVER_ENABLED','YES');
    const activated=ativarControleOperacionalV1();
    ScriptApp.getProjectTriggers().forEach(function(trigger){if(['receberChecklistFG','validarCienciaChecklistFG'].includes(trigger.getHandlerFunction()))ScriptApp.deleteTrigger(trigger);});
    const pull=receberChecklistFG();
    ativarDemandaChecklistFG();
    const receipt={station:'FG',spreadsheetId:OSC.sheetId,activatedAt:new Date(),finalDeltaSha256:proof.finalDeltaSha256,incrementalPullMinutes:0,scoringSchedule:'ON_DEMAND',scoringTimezone:'America/Sao_Paulo',immediateAcknowledgement:true,performanceRule:'FG_DAILY_ACKNOWLEDGEMENT_V3'};
    firestoreRequest_(firestoreDocumentsUrl_(':commit'),{method:'post',contentType:'application/json',payload:JSON.stringify({writes:[{update:{name:firestoreDocumentName_('migrationControl','apps-script-activation'),fields:firestoreFieldsFromJs_(receipt)}}]})});
    const result={code:'FG_CHECKLIST_INDEPENDENTE_ATIVO',spreadsheetId:OSC.sheetId,preparation:activated.code,received:pull.received||0,scoringSchedule:'ON_DEMAND',performance:'DESEMPENHO_FG',incrementalPullMinutes:0};
    console.log(JSON.stringify(result));return result;
  }catch(error){
    props.setProperty('FG_CUTOVER_ENABLED','NO');props.setProperty(OSC.enabled,'NO');
    ScriptApp.getProjectTriggers().forEach(function(trigger){if([...OSC.handlers,'aoAbrirChecklistFG','receberChecklistFG','validarCienciaChecklistFG'].includes(trigger.getHandlerFunction()))ScriptApp.deleteTrigger(trigger);});
    throw error;
  }
}
function receberChecklistFG(){fgNativeOwner_();if(sahmtV2Properties_().getProperty('FG_CUTOVER_ENABLED')!=='YES')throw Error('FG_NOT_ACTIVE');return oscRun_('PULL',null);}
function reconciliarBaseFinalChecklistFG_(hash){
  return oscLocked_(function(){
    const props=sahmtV2Properties_();if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('FG_FINAL_BASE_PROOF_REQUIRED');
    if(props.getProperty('FG_FINAL_BASE_RECONCILED')===hash)return;
    if(props.getProperty(OSC.enabled)==='YES')throw Error('FG_FINAL_BASE_REQUIRES_INACTIVE_CONTROL');
    const book=oscBook_(),table=oscTable_('checklists'),view=oscRows_(book,table),old=oscState_(book),catalog=oscCatalog_(book,true);
    old.forEach(function(state,key){const row=view.rows.get(key);if(!state.deleted&&(!row||!oscEqual_(row.cells,state.cells)))throw Error('FG_LOCAL_SHEET_EDIT_PENDING');});
    view.rows.forEach(function(_,key){if(!old.has(key))throw Error('FG_LOCAL_SHEET_ROW_UNKNOWN');});
    const started=new Date().toISOString(),documents=oscList_('checklists'),state=new Map(),rows=[];
    oscBackup_(book,documents);
    documents.forEach(function(document){const fields=firestoreFieldsToJs_(document.fields),key=oscDocKey_(document);if(fields.sheetDeleted===true||fields.active===false)return;
      const cells=oscRow_(table,document,catalog);rows.push(cells);state.set(key,{updateTime:document.updateTime,cells:oscCanonical_(cells),deleted:false});
    });
    const width=oscHeaders_(table).length,sheet=view.sheet;
    if(rows.length+1>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),rows.length+1-sheet.getMaxRows());
    if(sheet.getLastRow()>1)sheet.getRange(2,1,sheet.getLastRow()-1,width).clearContent();
    if(rows.length)sheet.getRange(2,1,rows.length,width).setValues(rows);
    oscSaveState_(book,state);SpreadsheetApp.flush();props.setProperty(OSC.cursor+'checklists',JSON.stringify({timestamp:started}));props.setProperty('FG_FINAL_BASE_RECONCILED',hash);
    console.log(JSON.stringify({code:'FG_FINAL_BASE_RECONCILED',rows:rows.length,firestoreWrites:0}));
  });
}

// Only the project owner installs the spreadsheet open trigger. Leave the edit
// and row-change triggers, spreadsheet contents and incremental cursors alone.
function ativarDemandaChecklistFG(){
  fgNativeOwner_();
  const props=sahmtV2Properties_();
  if(props.getProperty(OSC.enabled)!=='YES'||!props.getProperty(OSC.cursor+'checklists'))throw Error('FG_SHEET_INACTIVE');
  checklistScienceAssertOperator_();
  sahmtRequireFolders_(['operacao/checklist/desempenho']);
  if(!fgScoringRuleForDay_(checklistSaoPauloDay_()))throw Error('FG_RULE_UNAVAILABLE');
  const book=oscBook_();
  return oscLocked_(function(){
    const existing=ScriptApp.getProjectTriggers();
    const valid=function(t,name,event){
      return t.getHandlerFunction()===name&&t.getEventType()===event&&t.getTriggerSourceId()===OSC.sheetId;
    };
    const ids=JSON.parse(props.getProperty('SAHMT_OPERATIONAL_TRIGGER_IDS')||'[]').map(String);
    [ScriptApp.EventType.ON_EDIT,ScriptApp.EventType.ON_CHANGE].forEach(function(event,i){
      if(!existing.some(function(t){return valid(t,OSC.handlers[i+1],event)&&ids.includes(String(t.getUniqueId()));}))
        throw Error('FG_SHEET_TRIGGERS_INCOMPLETE');
    });
    const name='aoAbrirChecklistFG';
    const opened=existing.filter(function(t){return valid(t,name,ScriptApp.EventType.ON_OPEN);});
    const selected=opened[0]||ScriptApp.newTrigger(name).forSpreadsheet(book).onOpen().create();
    if(!valid(selected,name,ScriptApp.EventType.ON_OPEN))throw Error('FG_OPEN_TRIGGER_INVALID');
    props.setProperty('FG_OPEN_TRIGGER_ID',String(selected.getUniqueId()));
    const timers=['receberChecklistFG','recuperarPendenciasPontuacaoChecklistFG','validarCienciaChecklistFG'];
    existing.filter(function(t){return timers.includes(t.getHandlerFunction())&&t.getEventType()===ScriptApp.EventType.CLOCK;})
      .concat(opened.slice(1)).forEach(function(t){ScriptApp.deleteTrigger(t);});
    props.deleteProperty(FG_SCORE_CLOCK_PROPERTY);
    const current=ScriptApp.getProjectTriggers();
    if(current.filter(function(t){return valid(t,name,ScriptApp.EventType.ON_OPEN);}).length!==1||
      current.some(function(t){return timers.includes(t.getHandlerFunction())&&t.getEventType()===ScriptApp.EventType.CLOCK;}))
      throw Error('FG_TRIGGER_REVIEW');
    console.log('FG_DEMAND_ACTIVE');
    return {code:'FG_DEMAND_ACTIVE',periodicReads:false};
  });
}

function aoAbrirChecklistFG(event){
  fgNativeOwner_();
  const p=sahmtV2Properties_(),trigger=p.getProperty('FG_OPEN_TRIGGER_ID');
  if(!trigger||!event?.triggerUid||String(event.triggerUid)!==trigger||event.source?.getId()!==OSC.sheetId||
     p.getProperty(OSC.enabled)!=='YES'||p.getProperty('FG_CUTOVER_ENABLED')!=='YES')return;
  const result=oscRun_('OPEN',event);
  sahmtRequireFolders_(['operacao/checklist/desempenho']);
  recuperarPendenciasPontuacaoChecklistFG();
  return result;
}
