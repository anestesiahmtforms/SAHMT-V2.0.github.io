const FG_SCORING_RULE_ID='checklist-daily-conference';
const FG_SCORING_RULE_PAGE=8;

function fgScoringCutoff_(day,rule,close=false){
  const time=close?rule.closeTime+':00':rule.ownCutoff;
  const instant=Utilities.parseDate(day+' '+time,'America/Sao_Paulo','yyyy-MM-dd HH:mm:ss');
  return close?new Date(instant.getTime()+60000):instant;
}

function fgConferenceWindow_(day,transaction){
  const rule=fgScoringRuleForDay_(day,transaction)||{ownCutoff:'11:00:00',closeTime:'23:59'};
  return {signatureOwnUntil:fgScoringCutoff_(day,rule),signatureCloseBefore:fgScoringCutoff_(day,rule,true)};
}

function fgScoringRuleValues_(data){
  if(!data||!isValidDateKey(data.effectiveDay)||
    ![data.ownCredit,data.substituteCredit,data.debit].every(function(value){return Number.isInteger(value)&&value>=0&&value<=1000;})||
    !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/.test(data.ownCutoff)||
    !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(data.closeTime)||
    data.ownCutoff>=data.closeTime+':59'||
    typeof data.exemptWeekends!=='boolean'||typeof data.exemptNational!=='boolean'||
    !Array.isArray(data.extraHolidays)||data.extraHolidays.length>40||
    new Set(data.extraHolidays).size!==data.extraHolidays.length||
    data.extraHolidays.some(function(value){return typeof value!=='string'||!isValidDateKey('2000-'+value);}))return null;
  return {effectiveDay:data.effectiveDay,ownCredit:data.ownCredit,substituteCredit:data.substituteCredit,
    debit:data.debit,ownCutoff:data.ownCutoff,closeTime:data.closeTime,exemptWeekends:data.exemptWeekends,
    exemptNational:data.exemptNational,extraHolidays:data.extraHolidays.slice().sort()};
}

function fgScoringVersions_(before,operator,limit,transaction){
  const filters=before?[firestoreFilter_('effectiveDay',operator,{stringValue:before})]:[];
  return evaluationQuery_('fgScoringVersions',filters,[{fieldPath:'effectiveDay',direction:'DESCENDING'}],limit,null,transaction);
}

function fgScoringRuleForDay_(day,transaction){
  const state=evaluationGet_('fgScoringControl',FG_SCORING_RULE_ID,transaction);
  // Missing control must never re-enable legacy amounts after a publication.
  if(!state||state.version===0){
    if(fgScoringVersions_(null,null,1,transaction).length)throw Object.assign(Error('FG_RULE_UNAVAILABLE'),{status:503});
    if(!state)return null;
  }
  const days=state.effectiveDays;
  if(!Array.isArray(days)||days.length!==state.version||state.firstDay!==(days[0]??null)||
     state.latestDay!==(days[days.length-1]??null)||
     days.some((date,i)=>!isValidDateKey(date)||(i>0&&date<=days[i-1]))){
    throw Object.assign(Error('FG_RULE_UNAVAILABLE'),{status:503});
  }
  if(!days.length||day<state.firstDay)return null;
  let index=days.length-1;
  while(index>=0&&days[index]>day)index--;
  const version=index>=0?evaluationGet_('fgScoringVersions',days[index],transaction):null;
  const values=version&&fgScoringRuleValues_(version);
  if(!values||version.version!==index+1||values.effectiveDay!==days[index]){
    const error=Error('FG_RULE_UNAVAILABLE');
    error.status=503;
    throw error;
  }
  const periods=fgDemandPeriods_(fgDemandCalendar_(state).periods);
  const onDemand=periods.some(function(p){return day>=p.start&&day<=p.end;});
  // A versão 3 contém dias úteis do recesso original. Fora do intervalo
  // ajustado, retire só essas isenções temporárias sem reescrever a versão.
  if(!onDemand&&version.version===3&&values.effectiveDay==='2026-12-24')
    values.extraHolidays=values.extraHolidays.filter(function(d){return !['12-24','12-28','12-29','12-30','12-31'].includes(d);});
  return {...values,version:version.version,...(onDemand?{onDemand:true}:{})};
}

function fgScoringRulesPage_(state,day,before,transaction){
  const rows=fgScoringVersions_(before,'LESS_THAN',FG_SCORING_RULE_PAGE+1,transaction);
  const versions=rows.slice(0,FG_SCORING_RULE_PAGE).map(function(row){
    return {...fgScoringRuleValues_(row),version:row.version,justification:row.justification,
      publishedAt:row.publishedAt,publishedBy:row.publishedBy};
  });
  const active=fgScoringRuleForDay_(day,transaction);
  return {day,demandPeriods:fgDemandCalendar_(state).periods,revision:state?.revision??0,draft:state?.draft??null,versions,active,
    nextBefore:rows.length>FG_SCORING_RULE_PAGE?versions[versions.length-1].effectiveDay:null};
}

function fgScoringPreview_(rule){
  const day=rule.effectiveDay;
  const scheduled={uid:'escalado',email:'escalado@example.test',active:true,access:true};
  const signer={uid:'colega',email:'colega@example.test',active:true,access:true};
  const assignment={schemaVersion:1,identityStatus:'LINKED',uid:signer.uid,email:signer.email,memberCategories:['EFETIVO']};
  const simulationRule={...rule,version:1,exemptWeekends:false,exemptNational:false,extraHolidays:[]};
  const data={day:day,signatureId:'simulacao',scheduled:scheduled,acknowledgedAt:fgScoringCutoff_(day,rule),rule:simulationRule};
  const own=planChecklistDailyPerformance({...data,signer:scheduled});
  const substitution=planChecklistDailyPerformance({...data,signer:signer,assignment:assignment});
  return [
    {label:'Escalado confere no prazo',points:own.entries[0]?.points||0},
    {label:'Integrante efetivo autorizado substitui o escalado',points:substitution.entries.find(function(row){return row.uid===signer.uid;})?.points||0},
    {label:'Débito do escalado na substituição ou registro validado',points:substitution.entries.find(function(row){return row.uid===scheduled.uid;})?.points||0},
    {label:'Compensação ao conferir após atraso já debitado',points:rule.debit},
    {label:'Saldo do escalado após compensação',points:0},
    {label:'Dia isento ou conferência por outro grupo',points:0}
  ];
}

function fgScoringRulesCommand_(action,actorUid,data){
  const day=checklistSaoPauloDay_();
  const code=function(value){return {code:value,data:null};};
  if(action==='rules-read'){
    if(data.before!==undefined&&!isValidDateKey(data.before))return code('FG_RULE_INVALID');
    return {code:'FG_RULES_READ',data:fgScoringRulesPage_(evaluationGet_('fgScoringControl',FG_SCORING_RULE_ID),day,data.before)};
  }
  const publish=action==='rules-publish';
  const effectiveDay=data.effectiveDay||(!publish?day:'');
  const rule=fgScoringRuleValues_({...data,effectiveDay});
  if(!rule)return code('FG_RULE_INVALID');
  if(action==='rules-preview')return {code:'FG_RULES_PREVIEW',data:{examples:fgScoringPreview_(rule)}};
  const justification=typeof data.justification==='string'?data.justification.trim():'';
  if(!Number.isSafeInteger(data.revision)||data.revision<0||
    ((publish||justification)&&justification.length<8)||justification.length>200)return code('FG_RULE_INVALID');
  if(!publish&&action!=='rules-draft')return code('FG_RULE_INVALID');
  const saved=checklistSourceTransaction_(function(transaction){
    const state=evaluationGet_('fgScoringControl',FG_SCORING_RULE_ID,transaction);
    const prior=state||{revision:0,firstDay:null,version:0,latestDay:null,effectiveDays:[]};
    const unchanged=function(error){return {writes:[],result:error};};
    if(prior.revision!==data.revision)return unchanged('FG_RULE_CONFLICT');
    if(publish&&(rule.effectiveDay<=checklistSaoPauloDay_()||rule.effectiveDay<=prior.latestDay))return unchanged('FG_RULE_DATE');
    const revision=prior.revision+1;
    const next={revision,firstDay:prior.firstDay,latestDay:prior.latestDay,version:prior.version,effectiveDays:prior.effectiveDays,
      draft:{...rule,effectiveDay:data.effectiveDay||'',revision,justification,updatedBy:actorUid},updatedBy:actorUid};
    const writes=[];
    if(publish){
      next.firstDay=prior.firstDay||rule.effectiveDay;
      next.latestDay=rule.effectiveDay;
      next.version++;
      next.effectiveDays=prior.effectiveDays.concat(rule.effectiveDay);
      next.draft=null;
      writes.push(evaluationWrite_('fgScoringVersions',rule.effectiveDay,
        {...rule,version:next.version,justification,publishedBy:actorUid},null,['publishedAt']));
      writes.push(evaluationWrite_('fgScoringPublic',rule.effectiveDay,{...rule,version:next.version},null,[]));
    }
    writes.push(evaluationWrite_('fgScoringControl',FG_SCORING_RULE_ID,next,state,['updatedAt']));
    return {writes,result:publish?'FG_RULES_PUBLISHED':'FG_RULES_DRAFT_SAVED'};
  });
  if(saved==='FG_RULE_CONFLICT'||saved==='FG_RULE_DATE')return code(saved);
  return {code:saved,data:fgScoringRulesPage_(evaluationGet_('fgScoringControl',FG_SCORING_RULE_ID),day)};
}

// O calendário é independente das versões de valores. Alterar a regra de pontos
// nunca sobrescreve os períodos, e nenhuma exceção se repete no ano seguinte.
function fgDemandPeriods_(periods){
  return periods[0]?.start==='2026-12-24'?periods:[{start:'2026-12-24',end:'2027-01-03'},...periods];
}

function fgDemandCalendar_(state){
  const periods=state?.demandPeriods??[], revision=state?.demandRevision??0;
  if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(periods)||periods.length>revision||
      periods.some(function(p,i){
        return typeof p?.start!=='string'||typeof p.end!=='string'||!isValidDateKey(p.start)||!isValidDateKey(p.end)||
          p.start>p.end||(i?p.start<=periods[i-1].end:p.start!=='2026-12-24'&&p.start<='2027-01-03');
      }))throw Error('FG_RULE_UNAVAILABLE');
  return {periods,revision};
}

function fgDemandCommand_(action,uid,email,data){
  const read=action==='rules-demand-read',remove=action==='rules-demand-remove';
  if(!read&&!remove&&action!=='rules-demand-save')return {code:'FG_RULE_INVALID',data:null};
  const fields=read?[]:remove?['revision','original']:['revision','original','start','end'];
  const validDate=function(value){return typeof value==='string'&&isValidDateKey(value);};
  const refuse=function(code){return {code,data:null};};
  if(Object.keys(data).length!==fields.length||!fields.every(function(k){return Object.hasOwn(data,k);})||
      (!read&&(!Number.isSafeInteger(data.revision)||data.revision<0||
        ((remove||data.original!==null)&&!validDate(data.original))||
        (!remove&&(!validDate(data.start)||!validDate(data.end)||data.end<data.start||data.end==='9999-12-31')))))
    return refuse('FG_RULE_INVALID');
  return checklistSourceTransaction_(function(tx){
    const stop=function(code){return {writes:[],result:refuse(code)};};
    const actor=evaluationGet_('users',uid,tx);
    if(!evaluationActiveProfile_(actor,uid)||String(actor.email||'').toLowerCase()!==email||
        !(actor.role==='administrador_app'||actor.permissions?.admin===true))return stop('FG_WEBHOOK_DENIED');
    const state=evaluationGet_('fgScoringControl',FG_SCORING_RULE_ID,tx);
    if(!state?.version)return stop('FG_RULE_UNAVAILABLE');
    const day=checklistSaoPauloDay_();
    const {periods,revision}=fgDemandCalendar_(state);
    const reply=function(code,calendar,writes){return {writes,result:{code,data:{day,...calendar}}};};
    if(read)return reply('FG_DEMAND_CALENDAR',{periods,revision},[]);
    if(data.revision!==revision)return stop('FG_RULE_CONFLICT');
    const original=fgDemandPeriods_(periods).find(function(p){return p.start===data.original;});
    if(data.original&&!original)return stop('FG_RULE_CONFLICT');
    if(original&&(original.end<day||original.start<=day&&(remove||data.start!==original.start||data.end<day)))
      return stop('FG_RULE_DATE');
    const next=periods.filter(function(p){return p!==original;});
    if(!remove){
      if(data.start<day&&data.start!==original?.start)return stop('FG_RULE_DATE');
      if((original?.start!=='2026-12-24'&&data.start<=fgDemandPeriods_(periods)[0].end)||next.some(function(p){return data.start<=p.end&&data.end>=p.start;}))
        return stop('FG_RULE_OVERLAP');
      if(data.start===day&&original?.start!==day&&
          (evaluationGet_('fgPerformanceReceipts',day,tx)||evaluationGet_('fgScoringIncidents',day,tx)))
        return stop('FG_RULE_DAY_SETTLED');
      next.push({start:data.start,end:data.end});
      next.sort(function(a,b){return a.start.localeCompare(b.start);});
    }
    const calendar={revision:revision+1,periods:next};
    const published=evaluationGet_('fgScoringPublic','checklist-demand',tx);
    if((published?.revision??0)!==revision)return stop('FG_RULE_UNAVAILABLE');
    if(checklistSaoPauloDay_()!==day)return stop('FG_RULE_CONFLICT');
    return reply('FG_DEMAND_SAVED',calendar,[
      evaluationWrite_('fgScoringControl',FG_SCORING_RULE_ID,
        {demandPeriods:next,demandRevision:calendar.revision,demandUpdatedBy:uid},state,['demandUpdatedAt']),
      evaluationWrite_('fgScoringPublic','checklist-demand',calendar,published,[])
    ]);
  });
}
