import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
let env;
const day=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const profile={uid:'member',email:'member@example.test',displayName:'Member',sigla:'AA',role:'anestesiologista',active:true,access:true,permissions:{checklistRead:true,checklistWrite:true,checklistSign:true}};
const db=(uid='member',claims={})=>env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:true,aud:'sahmt-checklist-fg',sourceProjectId:'sahmt-17a16',moduleStation:'FG',moduleLeaseExpiresAt:Math.floor(Date.now()/1000)+300,firebase:{sign_in_provider:'custom'},...claims}).firestore();
const seed=(path,data)=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),path),data));
before(async()=>{if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8494')throw Error('FG_LOCAL_EMULATOR_REQUIRED');env=await initializeTestEnvironment({projectId:'demo-sahmt-fg',firestore:{host:'127.0.0.1',port:8494,rules:await readFile(new URL('../firestore.fg.rules',import.meta.url),'utf8')}});});
beforeEach(async()=>{await env.clearFirestore();await seed('users/member',profile);await seed('users/other',{...profile,uid:'other',email:'other@example.test',displayName:'Other',sigla:'BB'});await seed('stations/s',{id:'s',name:'Synthetic arsenal',qrCode:'synthetic',order:1,active:true});});
after(async()=>{await env?.cleanup();});
const record=()=>({id:'r',clientMutationId:'r',stationId:'s',date:day(),condition:'SIM',status:'COMPLETED',occurrence:'',responsibleUid:null,responsibleName:null,responsibleEmail:null,active:true,version:1,createdByUid:'member',updatedByUid:'member',createdByName:'Member',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
test('FG denies foreign projects, modules, expired leases, direct login and revoked profiles',async()=>{
  await assertSucceeds(getDoc(doc(db(),'stations/s')));
  for(const claims of [{aud:'sahmt-17a16'},{sourceProjectId:'foreign'},{moduleStation:'FH'},{moduleLeaseExpiresAt:1},{firebase:{sign_in_provider:'google.com'}}])await assertFails(getDoc(doc(db('member',claims),'stations/s')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'stations/s')));
  await seed('users/member',{...profile,active:false});await assertFails(getDoc(doc(db(),'stations/s')));
});
test('FG creates immutable valid Checklist records and refuses forged names, dates and responsibility',async()=>{
  await assertSucceeds(setDoc(doc(db(),'checklists/r'),record()));
  await assertFails(updateDoc(doc(db(),'checklists/r'),{occurrence:'changed'}));await assertFails(deleteDoc(doc(db(),'checklists/r')));
  for(const changes of [{createdByName:'Someone else'},{responsibleUid:'other'},{date:'2020-01-01'},{stationId:'missing'}])await assertFails(setDoc(doc(db(),'checklists/invalid'),{...record(),id:'invalid',clientMutationId:'invalid',...changes}));
  await assertFails(updateDoc(doc(db(),'users/member'),{permissions:{admin:true}}));await assertFails(getDoc(doc(db(),'labels/l')));
});
test('FG preserves imported maintenance delays and allows clearing only rescheduled items',async()=>{
  const maintenance={preventiveAnnual:'2026-11',electricalAnnual:'2026-11',calibrationSemiannual:'2027-03-01'};
  const delays=['preventiveAnnual','electricalAnnual'];
  await seed('users/manager',{...profile,uid:'manager',email:'manager@example.test',permissions:{checklistRead:true,checklistManage:true}});
  await seed('stations/s',{id:'s',name:'Synthetic arsenal',qrCode:'synthetic',order:1,active:true,maintenance,
    maintenanceReportedOverdue:delays,createdByUid:'manager',createdAt:new Date(),updatedByUid:'manager',updatedAt:new Date(),version:1});
  const ref=doc(db('manager'),'stations/s');
  const patch={updatedByUid:'manager',updatedAt:serverTimestamp(),version:2};
  const rescheduled={...maintenance,preventiveAnnual:'2026-12-01'};
  await assertFails(updateDoc(ref,{...patch,maintenanceReportedOverdue:[]}));
  await assertFails(updateDoc(ref,{...patch,maintenance:rescheduled,maintenanceReportedOverdue:[]}));
  await assertFails(updateDoc(ref,{...patch,maintenance:rescheduled,maintenanceReportedOverdue:['electricalAnnual','calibrationSemiannual']}));
  await assertFails(updateDoc(ref,{...patch,maintenance:rescheduled,maintenanceReportedOverdue:['electricalAnnual','electricalAnnual']}));
  await assertSucceeds(updateDoc(ref,{...patch,maintenance:rescheduled,maintenanceReportedOverdue:['electricalAnnual']}));
  const reader=await assertSucceeds(getDoc(doc(db(),'stations/s')));
  assert.deepEqual(reader.data().maintenanceReportedOverdue,['electricalAnnual']);
});
test('a shared daily acknowledgement uses trusted identity fields and cannot be replaced by another user',async()=>{
  const request={id:day(),day:day(),revision:'a'.repeat(64),signerUid:'member',signerName:'Member',signerSigla:'AA',declaration:true,justification:'Declaro que tomei ciência das informações deste relatório.',status:'PENDING_VALIDATION',recordKind:'ACKNOWLEDGEMENT',acknowledgedAt:serverTimestamp(),rotationSigla:'BB',rotationPosition:1};
  await seed('checklistResponsibilities/'+day(),{signatureResponsible:{uid:'member',sigla:'BB',position:1},signatureCheckedAt:new Date(),signatureOwnUntil:new Date(0),signatureCloseBefore:new Date(Date.now()+60000)});
  await assertSucceeds(setDoc(doc(db(),'checklistSignatureRequests/'+day()),request));
  await assertSucceeds(getDoc(doc(db('other'),'checklistSignatureRequests/'+day())));
  await assertFails(setDoc(doc(db('other'),'checklistSignatureRequests/'+day()),{...request,signerUid:'other',signerName:'Other',signerSigla:'BB'}));
  await assertFails(setDoc(doc(db(),'checklistSignatureRequests/private-id'),{...request,id:'private-id'}));
  await assertFails(updateDoc(doc(db(),'checklistSignatureRequests/'+day()),{status:'VALIDATED',pointsAwarded:1}));
});
test('FG enforces the published cutoff including the boundary and accepts authorized signers afterwards',async()=>{
  const original=(await readFile(new URL('../firestore.fg.rules',import.meta.url),'utf8')).replaceAll('\r\n','\n');
  for(const [clock,alternateAllowed] of [['13:14:59.999',false],['13:15:00.000',false],['13:15:00.001',true]]){
    const millis=Date.parse('2026-12-11T'+clock+'Z');
    const rules=original.replace('request.time > schedule.signatureOwnUntil','timestamp.value('+millis+') > schedule.signatureOwnUntil');
    assert.notEqual(rules,original);
    const scoped=await initializeTestEnvironment({projectId:'demo-sahmt-fg-sign-window',firestore:{host:'127.0.0.1',port:8494,rules}});
    try{
      await scoped.clearFirestore();
      await scoped.withSecurityRulesDisabled(async c=>{
        const admin=c.firestore();
        await setDoc(doc(admin,'users/member'),profile);
        await setDoc(doc(admin,'users/other'),{...profile,uid:'other',displayName:'Other',sigla:'BB'});
        await setDoc(doc(admin,'checklistResponsibilities/'+day()),
          {signatureResponsible:{uid:'member',sigla:'AA',position:1},signatureCheckedAt:new Date(),
           signatureOwnUntil:new Date('2026-12-11T13:15:00Z'),signatureCloseBefore:new Date(Date.now()+60000)});
      });
      const as=uid=>scoped.authenticatedContext(uid,{email_verified:true,aud:'sahmt-checklist-fg',
        sourceProjectId:'sahmt-17a16',moduleStation:'FG',moduleLeaseExpiresAt:Math.floor(Date.now()/1000)+300,
        firebase:{sign_in_provider:'custom'}}).firestore();
      const sign=(uid,name,sigla,rotationSigla='AA')=>setDoc(doc(as(uid),'checklistSignatureRequests/'+day()),{
        id:day(),day:day(),revision:'a'.repeat(64),signerUid:uid,signerName:name,signerSigla:sigla,declaration:true,
        justification:'Declaro que tomei ciência das informações deste relatório.',status:'PENDING_VALIDATION',
        recordKind:'ACKNOWLEDGEMENT',acknowledgedAt:serverTimestamp(),rotationSigla,rotationPosition:1
      });
      if(alternateAllowed)await assertSucceeds(sign('other','Other','BB'));
      else{
        await assertFails(sign('other','Other','BB'));
        await assertFails(sign('other','Other','BB','BB'));
        await assertSucceeds(sign('member','Member','AA'));
      }
    }finally{await scoped.cleanup();}
  }
});
test('clients cannot forge signatures, performance receipts, points, summaries or group assignments',async()=>{
  for(const path of ['checklistSignatures/s','checklistResponsibilities/'+day(),'fgPerformanceReceipts/'+day(),'fgPerformanceLedger/credit','fgPerformanceSummaries/member','fgPerformanceRuntime/state','userCategories/assignment'])await assertFails(setDoc(doc(db(),path),{uid:'member',points:1}));
  await seed('fgPerformanceLedger/own',{uid:'member',points:1});await seed('fgPerformanceLedger/other',{uid:'other',points:-1});
  await assertSucceeds(getDoc(doc(db(),'fgPerformanceLedger/own')));await assertFails(getDoc(doc(db(),'fgPerformanceLedger/other')));
});
test('Checklist members can read published rules without accessing administrative records or editing rules',async()=>{
  const effectiveDay=day();
  const publicPath='fgScoringPublic/'+effectiveDay;
  await seed(publicPath,{effectiveDay,version:1,ownCredit:1,substituteCredit:1,debit:1});
  await assertSucceeds(getDoc(doc(db(),publicPath)));
  await assertFails(updateDoc(doc(db(),publicPath),{debit:99}));
  await assertFails(getDoc(doc(db('member',{moduleStation:'FH'}),publicPath)));
  for(const path of ['fgScoringControl/checklist-daily-conference','fgScoringVersions/'+effectiveDay,'fgScoringIncidents/'+effectiveDay]){
    await seed(path,{justification:'Registro administrativo'});
    await assertFails(getDoc(doc(db(),path)));
  }
});
test('FG administrators change only another users Checklist permissions, preserving identity and all other grants',async()=>{
  await seed('users/admin',{...profile,uid:'admin',email:'admin@example.test',role:'administrador_app',permissions:{admin:true}});
  const grants={checklistRead:true,checklistWrite:false,checklistSign:true,checklistManage:false};
  await assertSucceeds(updateDoc(doc(db('admin'),'users/other'),{permissions:grants,updatedAt:serverTimestamp()}));
  for(const changes of [{permissions:{...grants,admin:true},updatedAt:serverTimestamp()},{email:'changed@example.test',updatedAt:serverTimestamp()},{active:false,updatedAt:serverTimestamp()},{permissions:{...grants,labelsWrite:true},updatedAt:serverTimestamp()}])await assertFails(updateDoc(doc(db('admin'),'users/other'),changes));
  await assertFails(updateDoc(doc(db('admin'),'users/admin'),{permissions:grants,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(db(),'users/other'),{permissions:grants,updatedAt:serverTimestamp()}));
});

test('FG server deadline accepts the final minute and rejects yesterday after midnight in São Paulo',async()=>{
  const original=await readFile(new URL('../firestore.fg.rules',import.meta.url),'utf8');
  for(const [instant,allowed]of [['2026-11-08T02:58:59.999Z',true],['2026-11-08T02:59:59.999Z',true],['2026-11-08T03:00:00Z',false]]){
    const rules=original.replace('let localTime = request.time -','let localTime = timestamp.value('+Date.parse(instant)+') -')
      .replace('request.time < schedule.signatureCloseBefore','timestamp.value('+Date.parse(instant)+') < schedule.signatureCloseBefore')
      .replace('request.time > schedule.signatureOwnUntil','timestamp.value('+Date.parse(instant)+') > schedule.signatureOwnUntil');
    const testEnv=await initializeTestEnvironment({projectId:'demo-sahmt-fg-deadline',firestore:{host:'127.0.0.1',port:8494,rules}});
    try{
      await testEnv.clearFirestore();await testEnv.withSecurityRulesDisabled(async c=>{
        await setDoc(doc(c.firestore(),'users/member'),profile);
        await setDoc(doc(c.firestore(),'checklistResponsibilities/2026-11-07'),{signatureOwnUntil:new Date('2026-11-07T14:00:00Z'),signatureCloseBefore:new Date('2026-11-08T03:00:00Z')});
      });
      const database=testEnv.authenticatedContext('member',{email:'member@example.test',email_verified:true,aud:'sahmt-checklist-fg',sourceProjectId:'sahmt-17a16',moduleStation:'FG',moduleLeaseExpiresAt:Math.floor(Date.now()/1000)+300,firebase:{sign_in_provider:'custom'}}).firestore();
      const request={id:'2026-11-07',day:'2026-11-07',revision:'a'.repeat(64),signerUid:'member',signerName:'Member',signerSigla:'AA',declaration:true,justification:'Declaro que tomei ciência das informações deste relatório.',status:'PENDING_VALIDATION',recordKind:'ACKNOWLEDGEMENT',acknowledgedAt:serverTimestamp(),rotationSigla:'BB',rotationPosition:1};
      const write=setDoc(doc(database,'checklistSignatureRequests/'+'2026-11-07'),request);await (allowed?assertSucceeds(write):assertFails(write));
    }finally{await testEnv.cleanup();}
  }
});
