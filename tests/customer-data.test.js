import test from 'node:test';
import assert from 'node:assert/strict';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';
import {customerEvidence} from '../worker-fi-control/customer-data.js';
const period='2026-2',data={start:'2026-06-01',end:'2026-07-31',counts:[561,515,36,10,28,556,523,486,8,3,2,1,1,0]};
test('Semestre · denominadores e NPS do exemplo, rejeita inconsistências',()=>{
 const {blocks,stats}=customerEvidence(period,data);
 assert.match(blocks[3].text,/90,02/);
 assert.equal(stats[0].no,75);
 assert.equal(blocks.at(-2).rows[0].display,'8 · 28,57%');
 for(const index of [0,1,5,8])assert.throws(()=>customerEvidence(period,{...data,counts:data.counts.map((v,i)=>i===index?900:v)}));
});
test('Gestão por semestre, troca de gestor, publicação única e leitura sem gabarito',async()=>{
 const records=new Map();
 const profile=uid=>({uid,access:true,active:true,displayName:uid,role:uid==='admin'?'administrador_app':'member'});
 const db={get:async(c,k)=>records.get(c+'/'+k)||null,getMany:keys=>Promise.all(keys.map(k=>db.get(...k))),
  transaction:fn=>fn(db),set:(c,k,v)=>records.set(c+'/'+k,v),create:(c,k,v)=>{assert(!records.has(c+'/'+k));db.set(c,k,v);}};
 const run=createSatisfaction({fk:db,guard:{assertOpen:async()=>{}},people:{get:(_,uid)=>profile(uid),list:async()=>[]}});
 const items=Array.from({length:4},(_,i)=>({prompt:'Qual o resultado '+i+'?',options:['A','B','C','D'],correct:i,explanation:'Explicação da resposta'}));
 const ai={model:{enabled:true,generate:async()=>({data:{items,diagnosis:'Análise',personalPrompt:'Como ajudar?'}})},budget:{reserve:()=>true,settle:()=>{}}};
 const call=(uid,mode,extra={})=>run({uid,profile:profile(uid)},'satisfaction.collection',{period,mode,version:0,published:false,data:null,uid:null,...extra},ai);
 await assert.rejects(call('team','read'),/FORBIDDEN/);
 await call('admin','assign',{uid:'first'});
 await call('admin','assign',{uid:'second',version:1});
 await assert.rejects(call('first','publish',{version:2,data}),/FORBIDDEN/);
 assert.deepEqual((await call('second','access')).allowed,[2]);
 await assert.rejects(call('second','assign',{uid:'first',version:2}),/FORBIDDEN/);
 await call('second','publish',{version:2,data});
 await assert.rejects(call('admin','publish',{version:2,data}),/CHANGED/);
 db.set('functionalPerformanceRuntime','current',{centralScoringFrom:11});
 db.set('functionalScoringRules','satisfaction-result-ack',{version:1,revisions:[],updatedAt:15,points:1,module:'Indicadores – SAHMT'});
 const result=await run({uid:'team',profile:profile('team')},'satisfaction.open',{period});
 assert.ok(result.blocks.some(b=>b.text==='Análise crítica'));
 assert.ok(result.phaseI);
 assert.ok(!JSON.stringify(result).includes('"correct":'));
});
