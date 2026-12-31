import {recordActivityScore} from '../worker-fi-control/receipt-score.js';
import {participationKey} from '../src/activity-eligibility.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {communicationMemory} from './helpers/communication-history-memory.js';
import {createCommunicationService} from './helpers/legacy-ranking.js';
import {createCommunicationHistory} from '../worker-communication/history-service.js';
import {isCurrentMessage} from '../communication/domain.js';
const time=1794740400000,admin={uid:'ff-admin',sourceUid:'admin',email:'wx2064@gmail.com',emailVerified:true},person={uid:'ff-one',sourceUid:'one',email:'one@example.test',emailVerified:true};
function fixture(historyDrive,now=()=>time,readParticipation){
 const store=communicationMemory(),queue=[];let n=0;
 store.data.set('users/admin',{uid:'admin',email:admin.email,active:true,access:true});
 store.data.set('users/one',{uid:'one',email:person.email,displayName:'Pessoa Um',institutionalGroup:'team',active:true,access:true});
 store.data.set('users/two',{uid:'two',email:'two@example.test',displayName:'Pessoa Dois',institutionalGroup:'resident',active:true,access:true});
 const history=createCommunicationHistory({onCompletion:recordActivityScore,store,drive:{write:async()=>({saved:true})},pushQueue:{send:async v=>queue.push(v)},now});
 const source={catalog:async()=>({items:[{kind:'SURVEY',id:'climate',cycle:'2026',title:'Clima'}]}),eligibility:async({recipients})=>({eligibleUids:recipients.filter(r=>r.institutionalGroup==='team').map(r=>r.uid),excluded:recipients.filter(r=>r.institutionalGroup!=='team').map(r=>({uid:r.uid,reason:'SURVEY_FORBIDDEN'}))}),completion:async()=>({completed:true})};
 const service=createCommunicationService({store,history,historyDrive,activitySource:source,now,readParticipation,uuid:()=>`preview-${++n}`,pushQueue:{send:async v=>queue.push(v)}});
 const call=(action,input={},a=admin)=>service.execute(action,input,a);
 return {store,call,queue,service};
}
test('the ranking uses the two test labels without editing the underlying directory',async()=>{
 const f=fixture();
 for(const [email,group,label] of [['wx2901@gmail.com','resident','CONTA TESTE-RESIDENTE'],['sahmtbh@gmail.com','substitute','CONTA TESTE SUBSTITUTOS']]){
  const row=f.store.data.get('users/two');
  Object.assign(row,{email,institutionalGroup:group});
  const {people}=await f.call('ACTIVITY_RANKING',{group},person);
  assert.equal(people.find(p=>p.uid==='two')?.name,label);
  assert.equal(row.displayName,'Pessoa Dois');
  assert.equal(JSON.stringify(people).includes(email),false);
 }
});

test('new message history fixes original audience and records read only after authenticated explicit open',async()=>{
 const f=fixture();const {message}=await f.call('CREATE_EVENT',{id:'event-one',title:'Completa',description:'Mensagem integral',audience:'institutional-team'});
 assert.equal((await f.call('SENT_DETAIL',{id:message.id})).recipients[0].displayName,'Pessoa Um');
 assert.equal((await f.call('INBOX',{},person)).items.length,1);assert.equal((await f.store.get('communicationMessageRecipients',message.id)).items[0].readAt,null);
 f.store.data.get('users/one').institutionalGroup='resident';assert.equal((await f.call('INBOX',{},person)).items.length,1);
 const receipt=await f.call('MESSAGE_READ',{id:message.id},person);assert.equal(receipt.readAt,time);
 await assert.rejects(f.call('SENT_DETAIL',{id:message.id},person),{code:'COMM_FORBIDDEN'});
});
test('catalog loads for an active administrator during FF transaction failures without writing any state',async()=>{
 const f=fixture();
 f.store.transaction=async()=>assert.fail('Catalog must not write state');
 assert.deepEqual(await f.call('ACTIVITY_CATALOG',{kind:'SURVEY'}),{
  items:[{kind:'SURVEY',id:'climate',cycle:'2026',title:'Clima'}]
 });
 await assert.rejects(f.call('ACTIVITY_CATALOG',{kind:'SURVEY'},person),{code:'COMM_FORBIDDEN'});
 f.store.data.get('users/admin').active=false;
 await assert.rejects(f.call('ACTIVITY_CATALOG',{kind:'SURVEY'}),{code:'COMM_FORBIDDEN'});
});
test('activity preview, publication, own pending and confirmed completion use real FF history/index integration',async()=>{
 const f=fixture(),activity={kind:'SURVEY',id:'climate',title:'Clima',cycle:'2026'};
 const preview=await f.call('PREVIEW_ACTIVITY',{activity,audience:'ALL'});assert.equal(preview.recipients.length,1);assert.equal(preview.excluded.length,2);
 const input={id:'activity-one',previewId:preview.previewId,title:'Pesquisa obrigatória',description:'Responda ao ciclo',confirmed:true};
 const published=await f.call('CREATE_ACTIVITY',input);assert.equal(published.message.hasActivity,true);
 assert.equal((await f.call('CREATE_ACTIVITY',input)).alreadySent,true);
 const [pending]=(await f.call('PENDING_ACTIVITIES',{},person)).items;
 const updated={id:pending.id,expectedDueAt:pending.dueAt,deadlineHours:6};
 await assert.rejects(f.call('UPDATE_ACTIVITY_DEADLINE',updated,person),{code:'COMM_FORBIDDEN'});
 const next=await f.call('UPDATE_ACTIVITY_DEADLINE',updated);
 assert.equal(next.dueAt,time+6*3600000);
 assert.equal((await f.call('PENDING_ACTIVITIES',{},person)).items[0].dueAt,next.dueAt);
 assert.equal((await f.call('VERIFY_ACTIVITY',{id:'activity-one'},person)).completed,true);
 assert.equal((await f.call('PENDING_ACTIVITIES',{},person)).items.length,0);
 const detail=await f.call('SENT_DETAIL',{id:'activity-one'});assert.equal(detail.recipients[0].sourceCompletedAt,null);assert.equal(detail.recipients[0].completedAt,time);
 const ownScores=await f.call('ACTIVITY_SCORECARD',{},person);
 assert.deepEqual(ownScores.items,[{kind:'SURVEY',activityId:'climate',edition:'2026',title:'Clima',deadlineAt:next.dueAt,completedAt:time,status:'COMPLETED'}]);
 for(const action of ['ACTIVITY_SCORES','REGISTRATION_SCORE_SEED'])await assert.rejects(f.call(action),{code:'COMM_INVALID_ACTION'});
 await assert.rejects(f.call('ACTIVITY_SCORECARD',{subjectUid:'one'},person),{code:'COMM_FORBIDDEN'});
 await assert.rejects(f.call('ACTIVITY_RANKING'),{code:'COMM_FORBIDDEN'});
 const ranking=await f.call('ACTIVITY_RANKING',{},person);
 assert.equal(ranking.people.length,2);
 const team=ranking.people.find(row=>row.uid==='one');
 assert.deepEqual(team.items,(await f.call('ACTIVITY_SCORECARD',{subjectUid:'one'})).items);
 assert.equal(ranking.people.find(row=>row.uid==='two').items.length,0);
 await assert.rejects(f.call('ACTIVITY_SCORECARD',{uid:'two'},person),{code:'COMM_INVALID_INPUT'});
 await assert.rejects(f.call('REGISTRATION_SCORE_SEED',{},person),{code:'COMM_FORBIDDEN'});
 f.store.data.get('users/one').institutionalGroup='resident';
 assert.deepEqual((await f.call('ACTIVITY_RANKING',{},person)).people.map(row=>row.uid).sort(),['one','two']);
 await assert.rejects(f.call('ACTIVITY_RANKING',{group:'team'},person),{code:'COMM_FORBIDDEN'});
 await assert.rejects(f.call('ACTIVITY_RANKING',{group:'substitute'},person),{code:'COMM_FORBIDDEN'});
 await assert.rejects(f.call('ACTIVITY_SCORECARD',{},person),{code:'COMM_FORBIDDEN'});
});
test('mandatory activity remains active until completion/cancellation rather than ordinary notice expiry',()=>{
 assert.equal(isCurrentMessage({status:'published',publishAt:time,expiresAt:time+100,hasActivity:true,activity:{kind:'SURVEY'}},time+366*86400000),true);
 assert.equal(isCurrentMessage({status:'cancelled',publishAt:time,hasActivity:true,activity:{kind:'SURVEY'}},time+200),false);
});

test('individual inbox spans live and Drive messages with identity-bound, idempotent read receipts',async()=>{
 const archived={id:'event-archived',title:'Antiga',message:'Mensagem arquivada',publishAt:time-36000000,audienceType:'USER',audienceValue:'one',recipientsRecorded:true,recipientStart:5,recipientCount:1};
 const other={...archived,id:'event-other',audienceValue:'two'};
 const archive= new Map([[2,archived],[3,other]]);
 const drive={
  readMessages:async({filters})=>({items:[...archive.values()].filter(row=>row.audienceValue===filters.individual),cursor:null}),
  readMessage:async({row})=>archive.get(row),
  readRecipients:async()=>[{uid:'one',readAt:null}],
  readIndividualReceipts:async()=>new Map()
 };
 const f=fixture(drive);
 f.store.data.set('communicationHistoryState/2026',{nextMessageRow:4,nextRecipientRow:6,nextEventRow:2});
 for(const [row,index] of [[archived,2],[other,3]])f.store.data.set('communicationMessages/'+row.id,{id:row.id,status:'archived',history:{messageRow:index}});
 const {message}=await f.call('CREATE_EVENT',{id:'event-active',title:'Individual',description:'Mensagem para uma pessoa',audience:'USER',recipient:'one'});
 await f.call('CREATE_EVENT',{id:'event-general',title:'Geral',description:'Mensagem para várias pessoas',audience:'ALL'});
 const input={individual:true};
 const first=await f.call('INBOX',input,person);
 assert.equal(first.hasUnread,true);
 assert.deepEqual(first.items.map(m=>m.id),[message.id]);
 const second=await f.call('INBOX',{...input,cursor:first.cursor},person);
 assert.deepEqual(second.items.map(m=>m.id),[archived.id]);
 assert.equal(second.hasUnread,true);
 await assert.rejects(f.call('MESSAGE_READ',{...input,id:other.id},person),{code:'COMM_FORBIDDEN'});
 assert.equal((await f.call('MESSAGE_READ',{...input,id:message.id},person)).readAt,time);
 assert.equal((await f.call('MESSAGE_READ',{...input,id:archived.id},person)).readAt,time);
 assert.equal((await f.call('MESSAGE_READ',{...input,id:archived.id},person)).alreadyRecorded,true);
 assert.equal((await f.call('INBOX',{...input,unreadOnly:true},person)).hasUnread,false);
 assert.equal((await f.call('INBOX',{...input,cursor:first.cursor},person)).items[0].readAt,time);
 assert.equal((await f.call('SENT_DETAIL',{id:archived.id})).recipients[0].readAt,time);
});

test('sent summaries show only the intended recipient names and retain archived names at time of send',async()=>{
 const archived={id:'old-event',title:'Arquivada',message:'Histórico',publishAt:time-10000,audienceType:'USER',audienceValue:'one',recipientsRecorded:true,recipientStart:9,recipientCount:1,historyRow:2};
 const drive={
  readMessages:async()=>({items:[archived],cursor:null}),
  readIndividualRecipients:async rows=>new Map(rows.map(row=>[row.id,{uid:'one',displayName:'Nome na data do envio'}]))
 };
 const f=fixture(drive);
 await f.call('CREATE_EVENT',{id:'event-person',title:'Individual',description:'Mensagem individual',audience:'USER',recipient:'one'});
 await f.call('CREATE_EVENT',{id:'event-team',title:'Equipe',description:'Mensagem coletiva',audience:'institutional-team'});
 f.store.data.get('users/one').displayName='Nome atualizado depois do envio';
 f.store.data.set('communicationMessages/old-event',{status:'archived',history:{messageRow:2},firstPublishedAt:time-8000});
 const first=await f.call('SENT_MESSAGES',{summary:true});
 const byId=new Map(first.items.map(m=>[m.id,m]));
 assert.equal(byId.get('event-person').recipient,'Pessoa Um');
 assert.equal(byId.get('event-team').recipient,'EQUIPE');
 assert.ok(!Object.hasOwn(byId.get('event-person'),'audienceValue'));
 assert.ok(!Object.hasOwn(byId.get('event-person'),'sender'));
 const old=(await f.call('SENT_MESSAGES',{summary:true,cursor:'archive:3'})).items[0];
 assert.equal(old.sentAt,time-8000);
 assert.equal(old.recipient,'Nome na data do envio');
 await assert.rejects(f.call('SENT_MESSAGES',{summary:true},person),{code:'COMM_FORBIDDEN'});
});

test('FF mantém a prorrogação após a reabertura de dezembro no aviso, no extrato e no ranking',async()=>{
 let clock=Date.parse('2026-12-01T10:00:00-03:00');
 const f=fixture(undefined,()=>clock),id='activity-extended-survey';
 const activity={kind:'SURVEY',id:'climate',title:'Clima',cycle:'2026'};
 const {previewId}=await f.call('PREVIEW_ACTIVITY',{activity,audience:'ALL'});
 await f.call('CREATE_ACTIVITY',{id,previewId,title:'Pesquisa obrigatória',description:'Responda ao ciclo',confirmed:true});
 clock=Date.parse('2026-12-07T18:00:00-03:00');
 const scores=async()=> (await f.call('ACTIVITY_SCORECARD',{},person)).items;
 assert.equal((await scores()).length,0);
 clock++;
 assert.equal((await scores())[0].status,'OVERDUE');
 const {dueAt}=await f.call('UPDATE_ACTIVITY_DEADLINE',{id,expectedDueAt:clock-1,deadlineHours:6});
 assert.equal((await scores()).length,0);
 assert.equal((await f.call('PENDING_ACTIVITIES',{},person)).items[0].dueAt,dueAt);
 clock=dueAt;
 await f.call('VERIFY_ACTIVITY',{id},person);
 clock++;
 const items=await scores();
 assert.equal(items.length,1);
 assert.equal(items[0].deadlineAt,dueAt);
 assert.equal(items[0].status,'COMPLETED');
 assert.deepEqual((await f.call('ACTIVITY_RANKING',{},person)).people.find(p=>p.uid==='one').items,items);
});

test('FF selects the daily checklist only for its audience and never trusts a supplied recipient',async()=>{
 const f=fixture(),id='event-checklist-conference-2026-11-15';
 await f.call('CREATE_EVENT',{id,title:'Conferência',description:'Mensagem individual',audience:'USER',recipient:'one'});
 const page=f.store.page;
 let scoped='';
 f.store.page=(collection,options)=>{
  if(collection==='communicationMessages'){scoped=options.individualUid;assert.equal(scoped,person.sourceUid);}
  return page(collection,options);
 };
 const mine=await f.call('INBOX',{todayChecklist:true},person);
 assert.deepEqual(mine.items.map(m=>m.id),[id]);assert.equal(mine.cursor,null);
 assert.deepEqual((await f.call('INBOX',{todayChecklist:true,uid:'one'},admin)).items,[]);
 assert.equal((await f.call('INBOX',{individual:true,individualUid:'admin'},person)).hasUnread,true);
 assert.equal(scoped,'one');
});

test('FF duplicate daily run stops before reading the FJ schedule and publishing again',async()=>{
 const store=communicationMemory(),day='2026-11-15',id='event-checklist-conference-'+day;
 store.data.set('communicationMessages/'+id,{id,status:'published',createdBy:{sourceUid:'automatic-checklist-conference'}});
 const service=createCommunicationService({store,now:()=>time,scheduleSource:{
  checklistRotationInputs:()=>assert.fail('duplicate rotation')
 }});
 assert.deepEqual(await service.sendChecklistConference(day,'AA'),{sent:false,alreadySent:true,id});
});

test('A desativação impede convocações novas, pendências antigas e confirmação tardia',async()=>{
 const policy={},key=participationKey('one');
 const f=fixture(undefined,()=>time,async()=>policy);
 const activity={kind:'SURVEY',id:'climate',title:'Clima',cycle:'2026'};
 const preview=()=>f.call('PREVIEW_ACTIVITY',{activity,audience:'ALL'});
 const initial=await preview();
 const input={id:'activity-one',previewId:initial.previewId,title:'Pesquisa obrigatória',description:'Responda ao ciclo',confirmed:true};
 policy[key]={disabled:true,since:time};
 await assert.rejects(f.call('CREATE_ACTIVITY',input),{code:'COMM_ACTIVITY_AUDIENCE_CHANGED'});
 assert.equal((await preview()).recipients.length,0);
 delete policy[key];
 await f.call('CREATE_ACTIVITY',input);
 const pending=()=>f.call('PENDING_ACTIVITIES',{},person);
 assert.equal((await pending()).items.length,1);
 policy[key]={disabled:true,since:time+1};
 assert.deepEqual((await pending()).items,[]);
 assert.equal((await pending()).participationDisabled,true);
 await assert.rejects(f.call('VERIFY_ACTIVITY',{id:input.id},person),{code:'COMM_FORBIDDEN'});
 policy[key]={disabled:false,since:time+2};
 assert.deepEqual((await pending()).items,[]);
 assert.equal((await preview()).recipients.length,1);
});

test('Participação ignora dispensados pendentes e concluídos sem mudar o histórico original',async()=>{
 const policy={},f=fixture(undefined,()=>time,async()=>policy);
 const activity={kind:'SURVEY',id:'climate',title:'Clima',cycle:'2026'};
 const {previewId}=await f.call('PREVIEW_ACTIVITY',{activity,audience:'ALL'});
 const id='activity-one';
 await f.call('CREATE_ACTIVITY',{id,previewId,title:'Pesquisa obrigatória',description:'Responda ao ciclo',confirmed:true});
 const snapshot=f.store.data.get('communicationMessageRecipients/'+id);
 snapshot.items.push({...snapshot.items[0],uid:'two',status:'COMPLETED',completedAt:time});
 const detail=()=>f.call('SENT_DETAIL',{id});
 assert.equal((await detail()).participation.percent,50);
 policy[participationKey('one')]={disabled:true};
 const view=await detail();
 assert.deepEqual(view.recipients.map(r=>r.uid),['two']);
 assert.deepEqual(view.participation,{completed:1,pending:0,total:1,percent:100});
 policy[participationKey('two')]={disabled:true};
 assert.equal((await detail()).participation.percent,null);
 assert.equal(snapshot.items.length,2);
});

test('FF consulta a confirmação individual uma única vez no resumo da Home',async()=>{
 const f=fixture();
 const {message}=await f.call('CREATE_EVENT',{id:'event-summary',title:'Individual',description:'Aviso',audience:'USER',recipient:'one'});
 const home=()=>f.call('INBOX',{ane:true,summary:true},person);
 assert.equal((await home()).unread.hasUnread,true);
 await f.call('MESSAGE_READ',{id:message.id},person);
 const reads=[],get=f.store.getMany;
 f.store.getMany=(c,ids)=>{if(ids.length)reads.push([c,ids.length]);return get(c,ids);};
 const seen=await home();
 assert.equal(seen.unread.hasUnread,false);
 assert.deepEqual(seen.items,[]);
 assert.deepEqual(reads,[['communicationMessageRecipients',1]]);
});

test('ANE entrega apenas ao destinatário e retira a mensagem após confirmação',async()=>{
 const f=fixture();
 const {message}=await f.call('CREATE_EVENT',{id:'event-ane',title:'Reunião',description:'Hoje',audience:'institutional-team'});
 const inbox=async who=>(await f.call('INBOX',{ane:true,todayChecklist:true},who)).items.map(m=>m.id);
 assert.deepEqual(await inbox(person),[message.id]);
 assert.deepEqual(await inbox({...person,uid:'ff-two',sourceUid:'two',email:'two@example.test'}),[]);
 await f.call('MESSAGE_READ',{id:message.id},person);
 assert.deepEqual(await inbox(person),[]);
 const history=await f.call('INBOX',{ane:true,collective:true},person);
 assert.deepEqual(history.items.map(m=>[m.id,m.readAt]),[[message.id,time]]);
});

test('FF delivers one fixed checklist message to the active recipient and deduplicates retries',async()=>{
 const {service,store}=fixture();
 const day='2026-11-15',key='communicationMessages/event-checklist-conference-'+day;
 await assert.rejects(service.sendChecklistConference(day,'AA'),{code:'COMM_INVALID_AUDIENCE'});
 store.data.get('users/one').sigla='AA';
 assert.equal((await service.sendChecklistConference(day,'AA')).sent,true);
 assert.equal(store.data.get(key).audienceValue,'one');
 assert.equal((await service.sendChecklistConference(day,'AA')).alreadySent,true);
});
