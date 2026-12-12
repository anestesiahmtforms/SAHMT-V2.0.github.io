import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const files=['Config.gs','PerformancePlan.gs','Firestore.gs','Performance.gs','ChecklistValidation.gs','ChecklistRotationCore.gs','Runtime.gs','ScoringRules.gs','ScoringRecovery.gs'];
const source=(await Promise.all(files.map(name=>readFile(new URL('../apps-script-fg/'+name,import.meta.url),'utf8')))).join('\n');
const plain=value=>JSON.parse(JSON.stringify(value));
const day='2026-11-06',signatureId=day+'_'+'b'.repeat(64);
function fixture({self=false,categories=['EFETIVO']}={}){
  const scheduled={id:'scheduled',uid:'scheduled',email:'scheduled@example.test',displayName:'Scheduled',active:true,access:true,permissions:{checklistSign:true},_updateTime:'synthetic-version'};
  const signer=self?scheduled:{...scheduled,id:'author',uid:'author',email:'author@example.test',displayName:'Author'};
  const assignment={schemaVersion:1,identityStatus:'LINKED',uid:signer.uid,email:signer.email,memberCategories:categories};
  const request={id:day,day,revision:'a'.repeat(64),signerUid:signer.uid,signerName:signer.displayName,signerSigla:'AA',declaration:true,justification:'Declaro que tomei ciência das informações deste relatório.',status:'PENDING_VALIDATION',recordKind:'ACKNOWLEDGEMENT',acknowledgedAt:new Date('2026-11-06T15:00:00Z'),rotationSigla:'BB',rotationPosition:1,_updateTime:'synthetic-version'};
  const snapshot={fingerprint:request.revision,revision:'b'.repeat(64),snapshot:{date:day},responsible:{responsibleUid:scheduled.uid,responsibleName:scheduled.displayName,responsibleEmail:scheduled.email,sigla:'BB',position:1},missing:0};
  const rows=new Map([['users/'+signer.uid,signer],['users/scheduled',scheduled],['checklistSignatureRequests/'+day,request],['checklistScienceRuntime/state',{enabled:true,release:'fg-checklist-independent-v2',activatedAt:new Date('2026-11-06T14:00:00Z') }]]);
  rows.set('userCategories/'+createHash('sha256').update(JSON.stringify(signer.email)).digest('hex'),assignment);
  const context=vm.createContext({console,Date,Map,Session:{getEffectiveUser:()=>({getEmail:()=> 'sahmtcheck@gmail.com'})},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'YES'})},ScriptApp:{getScriptId:()=> '1Uz0wbYwRtuRPUVfFgN09S4HM9e5a7QM8D-M9bzZvCI04eRLu5RcDfLJF'},Utilities:{formatDate:()=>day,parseDate:value=>new Date(value.replace(' ','T')+'-03:00'),computeDigest:(_algorithm,text)=>[...createHash('sha256').update(text).digest()],DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'}}});
  vm.runInContext(source,context);context.oscOwner_=()=>{};
  context.evaluationGet_=(collection,id)=>rows.get(collection+'/'+id)||null;
  const query=context.evaluationQuery_;
  context.evaluationQuery_=(collection,...args)=>collection==='fgScoringVersions'?[]:query(collection,...args);
  const realSnapshot=context.readTrustedChecklistSnapshot_;
  context.readTrustedChecklistSnapshot_=()=>snapshot;
  const runTransaction=context.checklistSourceTransaction_;
  const commits=[];context.checklistSourceTransaction_=fn=>{const result=fn('synthetic-transaction');commits.push(result.writes);return result.result;};
  return {context,commits,rows,signer,scheduled,assignment,request,snapshot,runTransaction,realSnapshot};
}
test('FG distingue transferência, ciência própria e outros vínculos no histórico',()=>{
  for(const [input,outcome] of [[{},'TRANSFER'],[{self:true},'SCHEDULED_USER_ACKNOWLEDGEMENT'],
    [{categories:['RESIDENTE_1']},'AUTHOR_OUTSIDE_TEAM'],[{categories:['ADMINISTRADOR','EFETIVO']},'TRANSFER']]){
    const {context,signer,scheduled,assignment}=fixture(input);
    assert.equal(context.planChecklistDailyPerformance({day,signatureId,signer,scheduled,assignment}).receipt.outcome,outcome);
  }
});
test('trusted FG acceptance commits signature, daily receipt, +1 and -1 together in one own-project batch',()=>{
  const f=fixture();assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');assert.equal(f.commits.length,1);
  const writes=f.commits[0],decoded=plain(writes.map(w=>({path:w.update.name.split('/documents/')[1],data:f.context.firestoreFieldsToJs_(w.update.fields)})));
  assert.ok(writes.every(w=>w.update.name.startsWith('projects/sahmt-checklist-fg/databases/(default)/documents/')));
  assert.deepEqual(decoded.filter(w=>w.path.startsWith('fgPerformanceLedger/')).map(w=>[w.data.uid,w.data.points]),[['author',1],['scheduled',-1]]);
  assert.ok(decoded.some(w=>w.path==='checklistSignatures/'+signatureId&&w.data.snapshotValid===true));
  assert.ok(decoded.some(w=>w.path==='fgPerformanceReceipts/'+day));
  assert.ok(decoded.some(w=>w.path==='checklistSignatureRequests/'+day&&w.data.status==='VALIDATED'&&w.data.pointsAwarded===1&&w.data.responsibleAdjustment===-1));
});

const publishedRule={version:2,effectiveDay:day,ownCredit:2,substituteCredit:3,debit:4,
  ownCutoff:'11:00:00',closeTime:'23:59',exemptWeekends:true,exemptNational:true,extraHolidays:[]};

test('FG rejects a non-escalado at 11h without settling the day and accepts them immediately after',()=>{
  const blocked=fixture();
  blocked.request.acknowledgedAt=new Date(day+'T11:00:00-03:00');
  assert.equal(blocked.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'REJECTED');
  assert.deepEqual(Array.from(blocked.commits[0],write=>write.update.name.split('/documents/')[1]),['checklistSignatureRequests/'+day]);
  const accepted=fixture();
  accepted.request.acknowledgedAt=new Date(day+'T11:00:00.001-03:00');
  assert.equal(accepted.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');
  assert.deepEqual(writtenLedgers(accepted).map(row=>row.points),[1,-1]);
  const closed=fixture();
  closed.context.fgScoringRuleForDay_=()=>({...publishedRule,closeTime:'20:00'});
  closed.request.acknowledgedAt=new Date(day+'T20:01:00-03:00');
  assert.equal(closed.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'REJECTED');
  assert.deepEqual(writtenLedgers(closed),[]);
});

test('publish validates version order and resolves the right rule by service date',()=>{
  const f=fixture(),created=[];
  f.context.fgInstallScoringRecovery_=()=>{};
  f.context.evaluationWrite_=(collection,id,data)=>({collection,id,data});
  f.context.checklistSourceTransaction_=fn=>{
    const result=fn('synthetic-transaction');
    for(const {collection,id,data} of result.writes){
      const path=collection+'/'+id;
      if(collection==='fgScoringVersions')created.push(data);
      f.rows.set(path,{...f.rows.get(path),...data,_updateTime:'updated'});
    }
    return result.result;
  };
  f.context.evaluationQuery_=(collection,filters)=>collection==='fgScoringVersions'
    ? created.filter(row=>filters.every(filter=>filter.op==='LESS_THAN_OR_EQUAL'
      ? row.effectiveDay<=filter.value.stringValue : row.effectiveDay<filter.value.stringValue))
      .sort((a,b)=>b.effectiveDay.localeCompare(a.effectiveDay)) : [];
  const {version,...body}=publishedRule;
  const publish=(revision,effectiveDay)=>f.context.fgScoringRulesCommand_('rules-publish','synthetic-admin',
    {...body,revision,effectiveDay,justification:'Teste de vigência da regra'});
  assert.equal(publish(0,day).code,'FG_RULE_DATE');
  assert.equal(publish(0,'2026-11-08').data.revision,1);
  assert.equal(publish(0,'2026-11-10').code,'FG_RULE_CONFLICT');
  assert.equal(publish(1,'2026-11-09').data.revision,2);
  assert.equal(f.context.fgScoringRuleForDay_(day,'tx'),null);
  assert.equal(f.context.fgScoringRuleForDay_('2026-11-08','tx').version,1);
  assert.equal(f.context.fgScoringRuleForDay_('2026-11-10','tx').version,2);
  const control=f.rows.get('fgScoringControl/checklist-daily-conference');
  f.rows.delete('fgScoringControl/checklist-daily-conference');
  assert.throws(()=>f.context.fgScoringRuleForDay_('2026-11-08','tx'),/FG_RULE_UNAVAILABLE/);
  for(const patch of [{firstDay:null},{firstDay:'2026-12-10'},{latestDay:null},{version:3},
      {version:3,effectiveDays:['2026-11-08','2026-11-08','2026-11-09']}]){
    f.rows.set('fgScoringControl/checklist-daily-conference',{...control,...patch});
    assert.throws(()=>f.context.fgScoringRuleForDay_('2026-11-08','tx'),/FG_RULE_UNAVAILABLE/);
  }
  f.rows.set('fgScoringControl/checklist-daily-conference',control);
  f.rows.delete('fgScoringVersions/2026-11-08');
  assert.throws(()=>f.context.fgScoringRuleForDay_('2026-11-08','tx'),/FG_RULE_UNAVAILABLE/);
});

function versionedFixture(options){
  const f=fixture(options);
  f.context.fgScoringRuleForDay_=()=>publishedRule;
  f.context.fgScoringCutoff_=(_day,_rule,closing)=>new Date(closing?'2026-11-07T03:00:00Z':'2026-11-06T14:00:00Z');
  return f;
}

function writtenLedgers(f){
  return plain(f.commits[0].filter(w=>w.update.name.includes('/fgPerformanceLedger/'))
    .map(w=>f.context.firestoreFieldsToJs_(w.update.fields)));
}

test('the trusted acceptance applies the published substitution credit and debit with one version',()=>{
  const f=versionedFixture();
  assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');
  assert.deepEqual(writtenLedgers(f).map(v=>[v.uid,v.delta,v.ruleVersion]),[['author',3,2],['scheduled',-4,2]]);
  const request=f.commits[0].find(w=>w.update.name.endsWith('/checklistSignatureRequests/'+day));
  const row=f.context.firestoreFieldsToJs_(request.update.fields);
  assert.equal(row.pointsAwarded,3);
  assert.equal(row.responsibleAdjustment,-4);
});

test('the final minute allows a late self conference to offset the actual existing debit',()=>{
  const f=versionedFixture({self:true});
  f.request.acknowledgedAt=new Date('2026-11-07T02:59:59.999Z');
  f.rows.set('fgScoringIncidents/'+day,{uid:'scheduled',status:'ACTIVE',outcome:'APPLIED'});
  f.rows.set('fgPerformanceLedger/'+day+'_debit',{uid:'scheduled',delta:-4,reason:'CHECKLIST_INCIDENT',ruleVersion:2});
  assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');
  assert.deepEqual(writtenLedgers(f).map(v=>[v.uid,v.delta,v.reason]),[['scheduled',4,'CHECKLIST_LATE_COMPENSATION']]);
});

test('substitution preserves an existing debit unless the incident already reversed it',()=>{
  for(const corrected of [false,true]){
    const f=versionedFixture();
    f.rows.set('fgScoringIncidents/'+day,{uid:'scheduled',status:corrected?'CORRECTED':'ACTIVE',outcome:'APPLIED'});
    f.rows.set('fgPerformanceLedger/'+day+'_debit',{uid:'scheduled',delta:-4,reason:'CHECKLIST_INCIDENT',ruleVersion:2});
    if(corrected)f.rows.set('fgPerformanceLedger/'+day+'_incident_reversal',{uid:'scheduled',delta:4,ruleVersion:2});
    assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');
    assert.deepEqual(writtenLedgers(f).map(v=>[v.uid,v.delta]),corrected?[['author',3],['scheduled',-4]]:[['author',3]]);
  }
});

test('the hourly recovery revisits registered events with a persisted cursor and never closes an empty day',()=>{
  const f=fixture(),processed=[],cursors=new Map();
  f.context.sahmtV2Properties_=()=>({
    getProperty:key=>key==='FG_CUTOVER_ENABLED'?'YES':cursors.get(key),
    setProperty:(key,value)=>cursors.set(key,value),deleteProperty:key=>cursors.delete(key)
  });
  f.context.LockService={getUserLock:()=>({waitLock(){},releaseLock(){}})};
  const pending=Array.from({length:22},(_,n)=>({
    id:'2026-11-'+String(n+1).padStart(2,'0'),recordKind:'ACKNOWLEDGEMENT',acknowledgedAt:new Date('2026-11-06T15:00:00Z')
  })).map(row=>({...row,day:row.id}));
  f.context.evaluationQuery_=(collection,_filters,_order,limit,_fields,_tx,after)=>collection==='checklistSignatureRequests'
    ?pending.filter(row=>!after||row.id>after).slice(0,limit)
    :[{id:day,day,status:'ACTIVE'}];
  f.context.validateChecklistSignatureRequest_=({id})=>processed.push(id);
  f.context.fgScoringRetryIncident_=id=>processed.push('incident/'+id);
  f.context.apurarDiaEncerradoChecklistFG_=()=>assert.fail('Recovery cannot debit an unregistered absence');
  assert.equal(f.context.recuperarPendenciasPontuacaoChecklistFG().acknowledgements,20);
  assert.equal(f.context.recuperarPendenciasPontuacaoChecklistFG().acknowledgements,2);
  assert.equal(new Set(processed.filter(id=>!id.startsWith('incident/'))).size,22);
});
test('FG validates an acknowledgement from the escalado without awarding substitute points',()=>{
  const f=fixture({self:true});
  assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'VALIDATED');
  const paths=f.commits[0].map(w=>w.update.name.split('/documents/')[1]);
  assert.ok(paths.includes('fgPerformanceReceipts/'+day));
  assert.ok(!paths.some(p=>p.startsWith('fgPerformanceLedger/')));
});

test('FG rejects substitute signatures from residents and external substitutes',()=>{
  for(const categories of [['RESIDENTE_1'],['SUBSTITUTO'],['ADMINISTRADOR']]){
    const f=fixture({categories});
    assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'REJECTED');
    assert.deepEqual(Array.from(f.commits[0],w=>w.update.name.split('/documents/')[1]),['checklistSignatureRequests/'+day]);
  }
});
test('changed report or rotation, revoked authors and invalid membership cannot create points',()=>{
  for(const mutate of [f=>f.snapshot.fingerprint='c'.repeat(64),f=>f.snapshot.responsible.sigla='CC',f=>f.signer.active=false,f=>f.assignment.uid='foreign']){
    const f=fixture();mutate(f);const outcome=f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true});assert.ok(['REJECTED','NEEDS_REVIEW'].includes(outcome));
    assert.ok(f.commits[0].every(w=>!w.update.name.includes('/fgPerformance')&&!w.update.name.includes('/checklistSignatures/')));
  }
});
test('settled daily requests and replays do not produce another ledger',()=>{
  const f=fixture();f.request.status='VALIDATED';assert.equal(f.context.validateChecklistSignatureRequest_({id:day},{scienceOnly:true}),'DUPLICATE');assert.equal(f.commits[0].length,0);
  assert.throws(()=>f.context.evaluationApplyChecklistTransfer_(day,'scheduled','author',signatureId,{}),/FG_PERFORMANCE_TRANSACTION_REQUIRED/);
});
test('native transaction rejects cross-project writes before committing',()=>{
  const f=fixture(),calls=[];f.context.checklistSourceTransaction_=f.runTransaction;
  f.context.firestoreRequest_=(url,options)=>{calls.push(url);return url.endsWith(':beginTransaction')?{transaction:'synthetic'}:{};};
  assert.throws(()=>f.context.checklistSourceTransaction_(()=>({writes:[{update:{name:'projects/sahmt-17a16/databases/(default)/documents/checklists/foreign',fields:{}}}],result:true})),/FG_TRANSACTION_WRITE_SCOPE/);
  assert.equal(calls.filter(url=>url.endsWith(':commit')).length,0);
});
test('changed FI/FJ inputs abort and retry instead of committing a stale local acceptance',()=>{
  const f=fixture(),calls=[];f.context.checklistSourceTransaction_=f.runTransaction;let reads=0;
  f.context.firestoreRequest_=(url,options)=>{calls.push(url);return url.endsWith(':beginTransaction')?{transaction:'synthetic'}:{};};
  f.context.fgExternalRequest_=()=>[{document:{name:'projects/sahmt-escala-fj/databases/(default)/documents/scheduleDays/'+day,updateTime:String(++reads),fields:{}}}];
  assert.throws(()=>f.context.checklistSourceTransaction_(tx=>{f.context.evaluationQuery_('scheduleDays',[],[],1,null,tx);return {writes:[],result:true};}),/FG_SOURCE_CHANGED/);
  assert.equal(reads,6);assert.equal(calls.filter(url=>url.endsWith(':rollback')).length,3);assert.equal(calls.filter(url=>url.endsWith(':commit')).length,0);
});
test('FG external transport forbids FI/FJ writes and foreign collections before any request',()=>{
  const f=fixture();f.context.UrlFetchApp={fetch:()=>assert.fail('Out-of-scope external operation reached network')};
  assert.throws(()=>f.context.fgExternalRequest_('events',':commit',{writes:[]}),/FG_EXTERNAL_READ_SCOPE/);
  assert.throws(()=>f.context.fgExternalRequest_('contacts',':runQuery',{structuredQuery:{from:[{collectionId:'users'}]}}),/FG_EXTERNAL_READ_SCOPE/);
});
function directoryFixture({conflict=false,ambiguous=false,fallback=false}={}){
  const f=fixture(),contact={id:'contact',sigla:'AA',active:true,name:'Scheduled',email:'scheduled@example.test'};
  f.rows.set('scheduleDays/'+day,{positions:[{position:1,sigla:'AA'}],highlights:{events:[]}});
  f.rows.set('contacts/contact',contact);
  f.context.evaluationQuery_=(collection,filters)=>{
    if(collection==='stations')return [{id:'station',name:'Synthetic',active:true,order:1}];
    if(collection==='contacts')return ambiguous?[contact,{...contact,id:'duplicate'}]:[contact];
    if(collection==='users'){
      if(fallback&&filters[0].field.fieldPath==='sigla')return [];
      return [{...f.scheduled,sigla:fallback?'':'AA',email:conflict?'wrong@example.test':contact.email}];
    }
    return [];
  };
  return f;
}
test('real snapshot reader rejects conflicting FI directory versus FG sigla identities and ambiguous contacts',()=>{
  for(const options of [{conflict:true},{ambiguous:true}]){
    const f=directoryFixture(options);assert.throws(()=>f.realSnapshot(day,'synthetic',{eventRotation:true}),/inconsistente|ambíguos/);
  }
});
test('real snapshot reader preserves consistent identity and the unique directory-email fallback',()=>{
  for(const fallback of [false,true]){
    const f=directoryFixture({fallback}),result=f.realSnapshot(day,'synthetic',{eventRotation:true});
    assert.equal(result.responsible.responsibleUid,'scheduled');assert.equal(result.responsible.responsibleEmail,'scheduled@example.test');assert.equal(result.responsible.sigla,'AA');
  }
});

function closingFixture(){
  const f=fixture();f.rows.delete('checklistSignatureRequests/'+day);
  f.rows.set('fgPerformanceRuntime/state',{status:'ACTIVE',projectId:'sahmt-checklist-fg',rule:'FG_DAILY_TEAM_ACKNOWLEDGEMENT_TRANSFER_V2',activatedAt:new Date('2026-11-06T14:00:00Z'),_updateTime:'runtime-version'});
  f.context.Utilities.formatDate=(date,zone,format)=>{
    assert.equal(zone,'America/Sao_Paulo');const local=new Date(date.getTime()-3*3600000).toISOString();return format==='yyyy-MM-dd'?local.slice(0,10):local.slice(0,19).replace('T',' ');
  };
  f.context.evaluationQuery_=(collection,filters)=>[...f.rows.entries()].filter(([key])=>key.startsWith(collection+'/')).map(([,row])=>row).filter(row=>row[filters[0].field.fieldPath]===filters[0].value.stringValue);
  f.apply=()=>{for(const write of f.commits.at(-1)){const path=write.update.name.split('/documents/')[1],data=f.context.firestoreFieldsToJs_(write.update.fields);f.rows.set(path,{...f.rows.get(path),...data,_updateTime:'new-version'});}};
  f.cutoff=new Date('2026-11-07T03:00:00Z');return f;
}
test('midnight absence closes only the scheduled day with one atomic FG receipt, debit and summary',()=>{
  const f=closingFixture(),result=f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff);assert.equal(result.outcome,'NO_ACKNOWLEDGEMENT');
  const writes=f.commits[0],paths=writes.map(w=>w.update.name.split('/documents/')[1]);
  assert.deepEqual(plain(paths),['fgPerformanceReceipts/'+day,'fgPerformanceLedger/'+day+'_debit','fgPerformanceSummaries/scheduled']);
  const debit=f.context.firestoreFieldsToJs_(writes[1].update.fields);assert.equal(debit.points,-1);assert.equal(debit.uid,'scheduled');
  f.apply();f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff);assert.equal(f.commits[1].length,0);
  assert.throws(()=>f.context.apurarDiaEncerradoChecklistFG_('2026-11-05',f.cutoff),/FG_DAY_NOT_ELIGIBLE/);
});
test('23:58:59 stays open, while midnight closes using São Paulo rather than UTC',()=>{
  const f=closingFixture();assert.throws(()=>f.context.apurarDiaEncerradoChecklistFG_(day,new Date('2026-11-07T02:58:59.999Z')),/FG_DAY_NOT_ELIGIBLE/);
  assert.equal(f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff).outcome,'NO_ACKNOWLEDGEMENT');
});
test('pending on-time acknowledgement and settled transfer or zero receipt prevent another penalty',()=>{
  for(const previous of [null,{schemaVersion:1,day,outcome:'TRANSFER'},{schemaVersion:1,day,outcome:'SCHEDULED_USER_ACKNOWLEDGEMENT'}]){
    const f=closingFixture();if(previous)f.rows.set('fgPerformanceReceipts/'+day,previous);
    else f.rows.set('checklistSignatureRequests/'+day,{...f.request,acknowledgedAt:new Date('2026-11-07T02:58:59.999Z')});
    f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff);assert.equal(f.commits[0].length,0);
  }
});
test('unresolved scheduled identity produces review without penalty',()=>{
  const f=closingFixture();f.context.readTrustedChecklistSnapshot_=()=>{throw Error('INCONSISTENT_DIRECTORY');};
  assert.equal(f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff).outcome,'NEEDS_REVIEW');assert.equal(f.commits[0].length,0);
});
test('activation after the deadline cannot penalize an already closed day retroactively',()=>{
  const f=closingFixture();f.rows.get('checklistScienceRuntime/state').activatedAt=new Date('2026-11-07T03:00:00Z');
  assert.equal(f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff).outcome,'OUTSIDE_RELEASE');
  assert.equal(f.commits[0].length,0);
});
test('an exempt day closes without reading the schedule or entering a scoring transaction',()=>{
  const f=closingFixture();
  for(const [exempt,instant] of [['2026-11-07','2026-11-08T03:00:00Z'],['2026-11-08','2026-11-09T03:00:00Z'],['2026-11-20','2026-11-21T03:00:00Z']]){
    assert.equal(f.context.apurarDiaEncerradoChecklistFG_(exempt,new Date(instant)).outcome,'NON_SCORING_DAY');
  }
  assert.equal(f.commits.length,0);
});
test('native science records a national holiday signed by the escalado with no points or group lookup',()=>{
  const f=fixture({self:true}),holiday='2026-11-20';
  f.context.Utilities.formatDate=()=>holiday;
  const request={...f.request,id:holiday,day:holiday,acknowledgedAt:new Date(holiday+'T15:00:00Z')};
  f.rows.set('checklistSignatureRequests/'+holiday,request);
  const read=f.context.evaluationGet_;
  f.context.evaluationGet_=(collection,id)=>{assert.notEqual(collection,'userCategories');return read(collection,id);};
  assert.equal(f.context.validateChecklistSignatureRequest_(request,{scienceOnly:true}),'VALIDATED');
  const paths=Array.from(f.commits[0],write=>write.update.name.split('/documents/')[1]);
  assert.ok(paths.includes('fgPerformanceReceipts/'+holiday));
  assert.ok(!paths.some(path=>path.startsWith('fgPerformanceLedger/')||path.startsWith('fgPerformanceSummaries/')));
});

test('the 11 AM debit is booked once and a late self acknowledgement offsets it',()=>{
  const f=closingFixture();
  f.rows.get('checklistScienceRuntime/state').activatedAt=new Date(day+'T09:00:00-03:00');
  const deadline=new Date(day+'T11:00:01-03:00');
  f.context.apurarDiaEncerradoChecklistFG_(day,deadline,true);
  f.apply();
  assert.equal(f.rows.get('fgPerformanceSummaries/scheduled').points,-1);
  assert.equal(f.rows.has('fgPerformanceReceipts/'+day),false);
  f.context.apurarDiaEncerradoChecklistFG_(day,deadline,true);
  assert.equal(f.commits.at(-1).length,0);
  const res=f.context.evaluationApplyChecklistTransfer_(day,'scheduled','scheduled',signatureId,{transaction:'synthetic',acknowledgedAt:new Date(day+'T23:59:59.999-03:00')});
  f.commits.push(res.writes);f.apply();
  assert.equal(f.rows.get('fgPerformanceSummaries/scheduled').points,0);
  assert.equal(f.rows.get('fgPerformanceLedger/'+day+'_credit').points,1);
  f.context.apurarDiaEncerradoChecklistFG_(day,f.cutoff);
  assert.equal(f.commits.at(-1).length,0);
});
