import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,applyReceipt,combine,historyResponse} from '../worker-fi-control/receipt-ledger.js';
import {createCommunicationWorker} from '../worker-communication/worker.js';
const at=Date.parse('2027-01-05T14:00Z');
const message={id:'msg',hasActivity:true,publishAt:at-7*86400000,dueAt:at-86400000,status:'published',activity:{kind:'SURVEY',id:'climate',cycle:'2027',title:'Pesquisa'}};
test('FK aplica nova confirmação uma vez e preserva o crédito depois do cancelamento',async()=>{
 const state=initial(at-100);
 const snapshot={messageId:'msg',items:[{uid:'person',status:'PENDING'}]};
 await applyReceipt(state,message,snapshot,[]);
 assert.equal((await combine(state,[],[],{},at))[0].status,'OVERDUE');
 Object.assign(snapshot.items[0],{status:'COMPLETED',confirmedAt:at,completedAt:at,sourceCompletedAt:at});
 for(const status of ['published','published','cancelled'])await applyReceipt(state,{...message,status},snapshot,[]);
 const items=await combine(state,[],[],{},at);
 assert.equal(items.length,1);assert.equal(items[0].status,'LATE');
});
test('FI não retorna histórico de terceiros nem mistura os grupos',async()=>{
 const actor={uid:'self',profile:{},scoredPolicy:{}};
 const source={rows:async()=>[{uid:'self',status:'LATE'},{uid:'other',status:'COMPLETED'}]};
 await assert.rejects(historyResponse(actor,{history:'card',subjectUid:'other'},source),/DENIED/);
 const view=await historyResponse(actor,{history:'ranking',group:'team'},source,async()=>({people:[{uid:'self'}]}));
 assert.deepEqual(view.people,[{uid:'self',items:[{status:'LATE'}]}]);
});
test('FF recusa consultas antigas de pontuação sem ler documentos',async()=>{
 const worker=createCommunicationWorker({buildService:()=>assert.fail('no FF')});
 for(const action of ['ACTIVITY_RANKING','ACTIVITY_SCORECARD']){
  const r=await worker.fetch(new Request('https://example.org/v1/communication',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action})}),{COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true'});
  assert.equal(r.status,410);
 }
});
