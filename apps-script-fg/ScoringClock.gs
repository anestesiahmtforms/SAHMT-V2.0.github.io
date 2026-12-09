const FG_SCORE_CLOCK_PROPERTY='FG_SCORING_TRIGGER';
function instalarApuracaoChecklistFG_(){
  fgNativeOwner_();
  const props=sahmtV2Properties_(),saved=JSON.parse(props.getProperty(FG_SCORE_CLOCK_PROPERTY)||'null');
  const triggers=ScriptApp.getProjectTriggers().filter(trigger=>trigger.getHandlerFunction()==='validarCienciaChecklistFG');
  if(saved?.intervalMinutes===60&&triggers.length===1&&String(triggers[0].getUniqueId())===saved.triggerUid)return saved;
  const trigger=ScriptApp.newTrigger('validarCienciaChecklistFG').timeBased().everyHours(1).create();
  const scheduled={triggerUid:String(trigger.getUniqueId()),intervalMinutes:60};
  try{props.setProperty(FG_SCORE_CLOCK_PROPERTY,JSON.stringify(scheduled));}
  catch(error){ScriptApp.deleteTrigger(trigger);throw error;}
  triggers.forEach(old=>ScriptApp.deleteTrigger(old));
  return scheduled;
}
function fgClaimScoringClock_(event){
  const scheduled=JSON.parse(sahmtV2Properties_().getProperty(FG_SCORE_CLOCK_PROPERTY)||'null');
  return Boolean(event?.triggerUid&&scheduled?.intervalMinutes===60&&String(event.triggerUid)===scheduled.triggerUid);
}
