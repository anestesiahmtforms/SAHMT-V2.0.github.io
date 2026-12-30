import test from 'node:test';
import assert from 'node:assert/strict';
import {situation} from '../src/ane-situation.js';
import {pendingConference,usableCatalog,readMaintenanceAlerts} from '../src/ane-reports.js';
import {sharedStatus,resetAneReads} from '../src/ane-reads.js';
import {homeFirstPhases} from '../src/ane-indicators.js';
import {advise} from '../worker-fi-control/luna.js';
import {advisorControl} from '../worker-fi-control/ane-usage.js';
import {ownSummary} from '../worker-communication/ane-summary.js';
import {createStore,encodeFields} from '../worker-communication/store.js';
import {activityFromRanking} from '../src/functional-total-performance.js';
import {rankGroup} from '../src/functional-activity-ranking.js';

test('ANE · dados incompletos nunca confirmam atividades em dia',()=>{
 const score={points:60,maximum:100};
 for(const test of [{partial:true,items:[]},{items:null},{items:[{title:'A',unavailable:true}]}]){
  assert.doesNotMatch(situation({score,...test}).text,/Parabéns/);
 }
 assert.equal(situation({score,items:[],partial:true}).tone,'blue');
 assert.equal(situation({score,items:[]}).tone,'green');
 assert.equal(situation({score:{points:59,maximum:100},items:[{id:'x',title:'T',open(){}}]}).tone,'yellow');
});
test('ANE · consultas compartilhadas respeitam assinante, falhas, escopo, sessão e invalidação',async()=>{
 const user={},one=new AbortController(),two=new AbortController();
 let calls=0;
 const run=(scope,signal,who=user)=>sharedStatus(who,scope,'activity',signal,async s=>{
  calls++;await new Promise(r=>setTimeout(r,3));assert.equal(s.aborted,false);return 'ok';
 });
 const a=run('now',one.signal),b=run('now',two.signal);
 one.abort();await assert.rejects(a);
 assert.equal(await b,'ok');await run('now');assert.equal(calls,1);
 await run('next');await run('next',null,{});resetAneReads();await run('next');assert.equal(calls,4);
 await assert.rejects(sharedStatus(user,'next','error',null,async()=>{throw Error();}));
 assert.equal(await sharedStatus(user,'next','error',null,async()=>1),1);
});
test('ANE · pula assinaturas de terceiros e aceita apenas catálogo confirmado',async()=>{
 let calls=0;
 const read=async()=>{calls++;return {ready:true,fromCache:false};},current=()=>true;
 await pendingConference('AA',{current:true,rotation:{sigla:'BB'}},read,current);
 assert.equal(calls,0);
 await pendingConference('AA',{current:true,rotation:{sigla:'AA'}},read,current);
 await assert.rejects(pendingConference('AA',null,read,current));
 assert.equal(calls,1);
 const catalog={records:[],fromCache:false,hasPendingWrites:false};
 for(const k of ['stale','error','hasPendingWrites','truncated','fromCache'])assert.equal(usableCatalog({...catalog,[k]:true}),false);
 assert.deepEqual(await readMaintenanceAlerts({signal:new AbortController().signal,current,catalog,today:()=> '2026-12-29'}),[]);
});
test('ANE · períodos ativos confirmados numa chamada, sem segunda busca de recibos',async()=>{
 let calls=0;
 const rows=await homeFirstPhases({signal:new AbortController().signal,year:2026,allowed:()=>true,
  request:async action=>{calls++;assert.equal(action,'satisfaction.quarter.list');return {progress:[
   {period:'2026-1',first:'red',invited:true},
   {period:'tri-2026-2-QM01',first:'yellow',invited:true,family:'qmentum'},
   {period:'tri-2026-2-QM02',first:'red',invited:false,family:'qmentum'}
  ]};}});
 assert.equal(calls,1);assert.equal(rows.length,2);
 assert.deepEqual(rows.flatMap(row=>row.periods),['2026-1','tri-2026-2-QM01']);
});
test('ANE · sete dias por tema e versão, custo e pausa privativos sem modificar os limites',async()=>{
 const data=new Map([['runtime',{enabled:true,dailyUserLimit:5,monthlyBudgetMicros:2000000}]]);
 const store={get:async(c,k)=>data.get(k),getMany:async pairs=>pairs.map(([,k])=>data.get(k)),
  transaction:async f=>f({...store,set:(c,k,v)=>data.set(k,v)})};
 let calls=0,at=Date.now();
 const args={store,now:()=>at,actor:{uid:'privado'},input:{topic:'labels',issue:'tip'},
  guard:{assertOpen:()=>true,recheck(){}},budget:{reserve:()=>({}),settle:async()=>{}},
  model:{enabled:true,generate:async()=>{calls++;return {data:{tip:'Confira os campos.'},usage:{inputTokens:300,outputTokens:60}};}}};
 await advise(args);
 await advise({...args,actor:{uid:'outro'}});
 const {days,enabled}=await advisorControl(store,{enabled:false},at);
 assert.equal(enabled,false);assert.equal(calls,1);assert.equal(days[0].hits,1);assert.equal(days[0].micros,60);
 assert.doesNotMatch(JSON.stringify(days),/privado|outro|Confira/);
 assert.deepEqual(data.get('runtime'),{enabled:true,advisorGeneration:false,dailyUserLimit:5,monthlyBudgetMicros:2000000});
 at+=604800000;await assert.rejects(advise({...args,enabled:false}));await advise(args);assert.equal(calls,2);
});
for(const group of ['team','resident','substitute'])test('ANE · paridade com classificação '+group,()=>{
 const now=Date.now(),rows=['a','b'].map((uid,i)=>({uid,institutionalGroup:group,total:i?40:20,updatedAt:now,obligationCredits:[]}));
 const native={code:'FK_ACTIVITY_RANKING',group,rows,rules:[],totals:[{uid:'a',cents:25}],confirmedAt:now,
  refreshNeeded:true,rankingMonitor:{cutoff:now,stage:'ok',checkedAt:now}};
 const people=rows.map(({uid})=>({uid,institutionalGroup:group,name:uid,items:[]}));
 for(const delta of [0,22,-20]){
  rows[0].total=20+delta;
  const actual=ownSummary(native,people,group,'a',now);
  const reference=activityFromRanking(native,group,'a',rankGroup(native,{people},group));
  assert.deepEqual(actual,{uid:'a',group,points:reference.points,maximum:reference.maximum,confirmedAt:now,cutoff:now});
 }
 assert.equal(ownSummary(native,people,group,'c',now).unconfirmed,true);
 assert.equal(ownSummary(native,people,group,'a',now+900000).unconfirmed,true);
});
test('ANE · projeção compartilhada relê após alteração e não muda a lista original',async()=>{
 let cache=null,queries=0;
 const store=createStore({getToken:async()=>'synthetic',fetchImpl:async(url,options)=>{
  const body=JSON.parse(options.body||'{}');
  if(url.endsWith(':beginTransaction'))return Response.json({transaction:'mock'});
  if(url.endsWith(':commit')){
   const update=body.writes.at(-1).update;
   assert.match(update.name,/communicationScoreViews/);cache={...update,updateTime:'v1'};return Response.json({});
  }
  if(url.endsWith(':runQuery')){
   queries++;return Response.json([{document:{fields:encodeFields({uid:'abc',title:'t'})}}]);
  }
  return cache?Response.json(cache):new Response(null,{status:404});
 }});
 assert.equal((await store.summaryScores())[0].uid,'abc');
 assert.deepEqual(await store.summaryScores(),[{uid:'abc'}]);
 assert.equal(queries,1);
 await store.transaction(tx=>tx.delete('communicationActivityScores','abc'));
 await store.summaryScores();assert.equal(queries,2);
 await store.activityScores();assert.equal(queries,3);
});

import {communicationMemory} from './helpers/communication-history-memory.js';
import {createCommunicationService} from '../worker-communication/service.js';
test('ANE · resumo autenticado não admite outro usuário ou grupo e não retorna a equipe',async()=>{
 const store=communicationMemory(),now=Date.now();
 const actor={uid:'ff-1',faUid:'one',email:'one@example.test',emailVerified:true};
 const group='team';
 for(const uid of ['one','two'])store.data.set('users/'+uid,{uid,email:uid+'@example.test',displayName:uid,institutionalGroup:group,active:true,access:true});
 const rows=['one','two'].map((uid,i)=>({uid,institutionalGroup:group,total:i+1,obligationCredits:[],updatedAt:now}));
 let saved=[],reads=0;
 store.personalView=async()=>({rows:saved,save:async rows=>{saved=rows;}});
 const svc=createCommunicationService({store,now:()=>now,history:{},activitySource:{},readNative:async(g,at)=>at===now?{code:'ANE_CURRENT',uid:'one',group:g,cutoff:now}:(reads++,{
  code:'FK_ACTIVITY_RANKING',group,rows,totals:[],rules:[],confirmedAt:now,rankingMonitor:{stage:'ok',cutoff:now,checkedAt:now}
 })});
 const read=(options,who=actor)=>svc.execute('ACTIVITY_RANKING',{group,personal:true,...options},who);
 await assert.rejects(read({group:'resident'}));
 await assert.rejects(read({subjectUid:'two'}));
 await assert.rejects(read({},{...actor,faUid:'two'}));
 const expected={uid:'one',points:1,maximum:2,percentage:50,updatedAt:now,group,confirmedAt:now,cutoff:now};
 assert.deepEqual(await read({}),expected);
 assert.deepEqual(await read({}),expected);
 assert.deepEqual(await read({},{...actor,faUid:'two',email:'two@example.test'}),{...expected,uid:'two',points:2,percentage:100});
 assert.equal(reads,2); // a different session cannot reuse the first actor's verification
 rows[0].total=2;
 assert.deepEqual(await read({refresh:true}),{...expected,points:2,percentage:100});
 assert.equal(reads,3);
 await assert.rejects(read({subjectUid:'two'}));
});
