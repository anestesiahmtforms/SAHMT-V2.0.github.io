import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ADMINS} from '../../communication/domain.js';
import {quarterInvitation,quarterPhase,phaseFamilies,phaseOneActivities,phaseOneReports,phaseOneBundle} from '../../communication/phase-one.js';
import {validateObligation,decemberSurveyReopening} from '../../communication/obligations.js';
import {createSatisfaction} from '../../worker-fi-control/satisfaction.js';
import {recordActivityScore} from '../../worker-communication/history-service.js';
import {createActivitySource} from '../../worker-communication/activity-source.js';
import {institutionalAssignmentKey} from '../../src/institutional-group.js';
import {phaseOneLink,phaseOneHash} from '../../src/phase-one-link.js';

const id=phaseOneBundle,all=phaseOneActivities[0],client=phaseOneActivities.at(-1);
const person=(uid,email=uid+'@example.test')=>({uid,email,profile:{uid,email,displayName:'Teste',active:true,access:true}});
const admin=person('manager',ADMINS[0]),member=person('person0');
const hash=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
async function fixture(now=1000){
 const data=new Map(),closed=new Set();
 const store={getMany:async keys=>{assert.ok(keys.length<=450);return keys.map(([c,k])=>data.get(c+'/'+k)??null);}};
 const guard={async assertOpen(folder){if(closed.has(folder))throw Object.assign(Error(),{code:'FOLDER_DISABLED'});}};
 const run=createSatisfaction({fk:store,people:store,assignments:store,guard,clock:()=>now});
 for(const {period} of phaseOneReports){
  data.set('functionalSatisfaction/'+period,{period,revision:'v1',enabled:true,
   phaseQuestion:{revision:'v1',prompt:'Qual é a prioridade?',options:['A','B','C','D','E'],correct:0,explanation:'Dados do teste.'}});
  data.set('functionalSatisfactionReports/'+period,{period,revision:'v1',body:'[]'});
 }
 const recipients=[];
 for(const [i,category] of ['EFETIVO','RESIDENTE_2','SUBSTITUTO','GESTOR','EFETIVO'].entries()){
  const {uid,email,profile}=person('person'+i);
  data.set('users/'+uid,{...profile,active:i!==4});
  data.set('userCategories/'+await institutionalAssignmentKey(email),{uid,email,schemaVersion:1,identityStatus:'LINKED',memberCategories:[category]});
  recipients.push({uid:'ff'+i,email});
 }
 function ack(actor,index,at,stage='result'){
  const {period}=phaseOneReports[index],uid=actor.uid;
  data.set('functionalSatisfactionReceipts/'+hash(period,uid),{period,uid,[stage]:{at,points:1}});
 }
 return {run,closed,data,recipients,ack};
}
test('Convocação da Fase I usa edições publicadas, respeita as pastas e restringe a conferência à Central',async()=>{
 const {run,closed,data}=await fixture();
 assert.deepEqual((await run(admin,'satisfaction.phaseCatalog',{})).items,phaseOneActivities);
 for(const activity of phaseOneActivities){
  assert.deepEqual(validateObligation(activity),activity);
  assert.equal(decemberSurveyReopening(activity,Date.now()),null);
 }
 assert.throws(()=>validateObligation({...client,cycle:'2026-2'}));
 assert.throws(()=>validateObligation({...all,title:'Outro'}));
 await assert.rejects(run(member,'satisfaction.phaseCatalog',{}),{code:'FI_FORBIDDEN'});
 await assert.rejects(run(member,'satisfaction.phaseEligibility',{id,recipients:[]}),{code:'FI_FORBIDDEN'});
 await assert.rejects(run(member,'satisfaction.phaseStatus',{id,uid:admin.uid}),{code:'FI_INPUT_INVALID'});
 closed.add(phaseOneReports[0].folder);
 data.delete('functionalSatisfactionReports/2026-1');
 assert.deepEqual((await run(admin,'satisfaction.phaseCatalog',{})).items,phaseOneActivities.slice(2,4));
 assert.equal((await run(member,'satisfaction.phaseStatus',{id})).unavailable,true);
 await assert.rejects(run(admin,'satisfaction.phaseEligibility',{id,recipients:[]}),{code:'FOLDER_DISABLED'});
});
test('Efetivos, residentes e substitutos têm uma pendência conjunta até a última ciência da Fase I',async()=>{
 const {run,recipients,ack}=await fixture();
 const eligible=(activity=all)=>run(admin,'satisfaction.phaseEligibility',{id:activity.id,recipients});
 const status=()=>run(member,'satisfaction.phaseStatus',{id});
 assert.deepEqual((await eligible()).eligibleUids,['ff0','ff1','ff2']);
 ack(member,0,350);ack(member,1,200);ack(member,2,100);ack(member,3,300,'actions');
 const pending=await status();
 assert.equal(pending.completed,false);
 assert.deepEqual(pending.items.map(i=>i.completed),[true,true,true,false]);
 assert.deepEqual((await eligible()).eligibleUids,['ff0','ff1','ff2']);
 assert.deepEqual((await eligible(phaseOneActivities[1])).eligibleUids,['ff1','ff2']);
 ack(member,3,250);
 assert.equal((await status()).completedAt,350);
 assert.deepEqual((await eligible()).eligibleUids,['ff1','ff2']);
 assert.deepEqual((await eligible()).excluded.find(r=>r.uid==='ff0'),{uid:'ff0',reason:'ALREADY_COMPLETED'});
});
test('Comunicação consulta FI com Google e App Check e recebe só a confirmação da própria ciência',async()=>{
 const {run,recipients,ack}=await fixture();
 const sourceFor=(p,check=true)=>{
  const googleUid='provider',now=Math.floor(Date.now()/1000),aud='sahmt-17a16';
  const auth='Bearer header.'+Buffer.from(JSON.stringify({sub:p.uid,email:p.email,email_verified:true,aud,iss:'https://securetoken.google.com/'+aud,
   firebase:{sign_in_provider:'google.com',identities:{'google.com':[googleUid]}},iat:now,auth_time:now,exp:now+2000})).toString('base64url')+'.signature';
  return createActivitySource({actor:{uid:'ff',email:p.email,googleUid},headers:{'X-SAHMT-FA-Authorization':auth,...(check?{'X-SAHMT-FA-AppCheck':'attestation'}:{})},
   async fetchImpl(url,options){
    if(url.includes('accounts:lookup'))return Response.json({users:[{localId:p.uid,email:p.email,emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:googleUid}]}]});
    assert.match(url,/sahmt-fi-control.*\/v1\/control$/);
    assert.equal(options.headers.Authorization,auth);
    assert.equal(options.headers['X-Firebase-AppCheck'],'attestation');
    const {action,input}=JSON.parse(options.body);
    return Response.json(await run(p,action,input));
   }});
 };
 const ff=sourceFor(admin);
 assert.deepEqual((await ff.catalog({kind:'SURVEY',activityId:id})).items,[all]);
 assert.deepEqual((await ff.eligibility({activity:all,recipients})).eligibleUids,['ff0','ff1','ff2']);
 assert.deepEqual(await sourceFor(member).completion({activity:all}),{completed:false});
 await assert.rejects(sourceFor(member,false).completion({activity:all}),{code:'COMM_SOURCE_SESSION_INVALID'});
 phaseOneReports.forEach((_,i)=>ack(member,i,100+i));
 assert.deepEqual(await sourceFor(member).completion({activity:all}),{completed:true,completedAt:103});
});
test('O histórico não concede outro ponto pela ciência que já recebeu crédito no indicador',async()=>{
 let writes=0;
 const tx={get:async()=>null,set:()=>writes++};
 for(const activity of phaseOneActivities)await recordActivityScore(tx,'user',activity,{status:'COMPLETED',completedAt:80,deadlineAt:100});
 assert.equal(writes,0);
 await recordActivityScore(tx,'user',all,{status:'LATE',completedAt:101,deadlineAt:100});
 assert.equal(writes,1);
});
test('O link conjunto leva aos quatro relatórios e rejeita edições ou caminhos adulterados',()=>{
 const msg='activity-test',menu=phaseOneHash(id,msg),parsed=phaseOneLink(menu);
 assert.equal(parsed.entries.length,4);
 for(const [i,entry] of parsed.entries.entries()){
  const link=phaseOneLink(entry.hash);
  assert.equal(link.menu,menu);assert.equal(link.report.period,phaseOneReports[i].period);
  assert.equal(link.route,'modulo/'+link.report.module);
  assert.equal(link.messageId,msg);
 }
 assert.equal(phaseOneLink(phaseOneHash(client.id,msg)).report.period,'2026-1');
 for(const bad of [menu+'&item=other',menu+'&phase1='+id,menu.replace('indicadores-pessoas','satisfacao-cliente'),menu.replace(msg,'x')])assert.equal(phaseOneLink(bad),null);
});

import {quarterlyIndicators,quarterFor} from '../../src/quarterly-catalog.js';
test('A lista fixa de cada convocação corresponde aos indicadores, às pastas e à família do trimestre',()=>{
 for(const family of Object.keys(phaseFamilies)){
  const list=quarterlyIndicators.filter(i=>i.family===family);
  const active=new Set(list.map(i=>'tri-2026-1-'+i.id));
  const item=quarterInvitation(family,2026,1,active);
  assert.deepEqual(validateObligation(item),item);
  const link=phaseOneLink(phaseOneHash(item.id,'activity-test'));
  assert.equal(link.group.reports.length,list.length);
  if(family==='qmentum'){
   assert.equal(link.group.reports.at(-1).code,'fasting');assert.match(item.title,/Indicadores Obrigatórios/);
   const previous=quarterPhase('phase1-qmentum-2026-2-3ffff');
   assert.equal(previous.reports.length,18);
   assert.deepEqual(validateObligation({...previous.activity,title:previous.activity.title.replace('Indicadores Obrigatórios','Qmentum')}),previous.activity);
  }
  for(const r of link.group.reports){
    assert.ok(active.has(r.period));
    assert.equal(quarterFor(r.period).path,r.folder);
  }
  assert.equal(phaseOneLink(phaseOneHash(item.id,'activity-test')+'&item=other'),null);
  assert.equal(quarterInvitation(family,2026,4,active),null);
  assert.throws(()=>validateObligation({...item,cycle:'2026-2'}));
 }
 for(const id of ['phase1-qmentum-2026-1-fffff','phase1-rops-2026-5-1','phase1-others-2026-2-1','phase1-strategy-2026-2-0'])
  assert.equal(quarterPhase(id),null);
});
test('A Central inclui só os trimestres encerrados com análises abertas. Exige todas as conclusões e preserva a lista enviada',async()=>{
 const {run,data,recipients,closed}=await fixture(Date.parse('2026-12-28T16:00:00Z'));
 const active=[];
 data.set('functionalIndicatorPlanning/quarters-2026',{active});
 function publish(period){
  active.push(period);
  data.set('functionalSatisfaction/'+period,{period,enabled:true,revision:'v1',
   phaseQuestion:{revision:'v1',items:[1,2,3,4].map(n=>({prompt:'Leitura '+n,options:['a','b','c','d'],correct:1,explanation:'Total'}))}});
  data.set('functionalSatisfactionReports/'+period,{period,revision:'v1'});
 }
 const catalog=async()=> (await run(admin,'satisfaction.phaseCatalog',{})).items.filter(v=>quarterPhase(v.id));
 for(const item of quarterlyIndicators.filter(i=>i.family==='qmentum'&&i.id!=='fasting'))publish('tri-2026-2-'+item.id);
 publish('tri-2026-4-QM01');publish('tri-2026-3-narcoticos');publish('tri-2026-1-strategic-reunioes-administrativas');
 publish('tri-2026-1-strategic-controle-de-narcoticos');
 assert.ok(quarterFor('tri-2026-1-strategic-controle-de-narcoticos').archived);
 const groups=await catalog();
 assert.equal(groups.length,3);
 assert.deepEqual(quarterPhase(groups.find(x=>quarterPhase(x.id).family==='strategy').id).reports.map(r=>r.code),['strategic-reunioes-administrativas']);
 const q=groups.find(x=>quarterPhase(x.id).family==='qmentum');
 assert.equal(quarterPhase(q.id).reports.length,18);
 assert.ok(groups.every(x=>quarterPhase(x.id).q!==4));
 const status=()=>run(member,'satisfaction.phaseStatus',{id:q.id});
 const eligible=()=>run(admin,'satisfaction.phaseEligibility',{id:q.id,recipients});
 assert.deepEqual((await eligible()).eligibleUids,['ff0','ff1','ff2']);
 const entries=quarterPhase(q.id).reports;
 const receipt=i=>{
  const {period}=entries[i],uid=member.uid;
  data.set('functionalSatisfactionReceipts/'+hash(period,uid),{period,uid,result:{at:2000+i}});
 };
 for(let i=0;i<17;i++)receipt(i);
 const progress=await status();
 assert.equal(progress.completed,false);
 assert.equal(progress.items.filter(v=>v.completed).length,17);
 receipt(17);
 assert.equal((await status()).completedAt,2017);
 assert.deepEqual((await eligible()).eligibleUids,['ff1','ff2']);
 data.get('functionalSatisfaction/'+entries[0].period).masterCycle={closedAt:10};
 assert.equal((await status()).completed,true);
 assert.equal(quarterPhase((await catalog()).find(x=>quarterPhase(x.id).family==='qmentum').id).reports.length,17);
 closed.add('registros/analises-indicadores');
 assert.equal((await status()).unavailable,true);
 assert.equal((await catalog()).length,2);
 await assert.rejects(eligible(),/FOLDER_DISABLED/);
});
test('Uma convocação de 22 ROPs e 32 integrantes respeita o limite de leituras por lote',async()=>{
 const {data,run}=await fixture(Date.parse('2026-12-28T16:00:00Z'));
 const ids=quarterlyIndicators.filter(x=>x.family==='rops').map(x=>'tri-2026-1-'+x.id);
 data.set('functionalIndicatorPlanning/quarters-2026',{active:ids});
 for(const period of ids){
  data.set('functionalSatisfaction/'+period,{period,revision:'v1',enabled:true,
   phaseQuestion:{revision:'v1',items:[1,2,3,4].map(n=>({prompt:'Pergunta '+n,correct:0,options:['1','2','3','4'],explanation:'Dados'}))}});
  data.set('functionalSatisfactionReports/'+period,{period,revision:'v1'});
 }
 const recipients=[];
 for(let i=0;i<32;i++){
  const {uid,email,profile}=person('eligible'+i);
  recipients.push({uid:'ff'+i,email});
  data.set('users/'+uid,profile);
  data.set('userCategories/'+await institutionalAssignmentKey(email),{uid,email,schemaVersion:1,identityStatus:'LINKED',memberCategories:['RESIDENTE']});
 }
 const a=quarterInvitation('rops',2026,1,new Set(ids));
 const group=await run(admin,'satisfaction.phaseEligibility',{id:a.id,recipients});
 assert.equal(group.eligibleUids.length,32);
});
