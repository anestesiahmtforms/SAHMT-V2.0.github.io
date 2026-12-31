import test from 'node:test';
import assert from 'node:assert/strict';
import {summary,cycle,valid,merge,ids,hour} from '../worker-fl/core.js';
import {projects} from '../worker-fl/projects.js';
import {protect} from '../src/fl-read-control.js';
test('FL acompanha mudança do horário do Pacífico sem misturar dias',()=>{
 for(const [date,hours] of [['2027-03-14',23],['2027-11-07',25],['2027-01-01',24]]){
  const [s,e]=cycle(Date.parse(date+'T18:00Z'));assert.equal(e-s,hours*hour);
  assert.equal(cycle(e)[0],e);
 }
});
test('FL recusa conteúdo identificável e separa amostras locais das métricas do provedor',()=>{
 const at=Date.parse('2027-01-02T15:00Z'),[start]=cycle(at);
 const batch={FA:[10,3,0,1,0],FC:[15,0,2,0,1]};
 assert.ok(valid(batch));for(const bad of [{...batch,uid:'person'},{FA:[null,0,0,0,0]},{FL:[1,1,1,1,1]},{FA:[0,0,-1,0,0]}])assert.equal(valid(bad),false);
 assert.equal(merge(merge({},batch),batch).FA[0],20);
 const r=summary(at,[{time:at-5000,value:batch}],{FA:{start,end:at-300000,reads:39000,recent:15},FF:{start:start-86400000,reads:45000,end:start-1}});
 assert.equal(r.rows.length,11);assert.equal(r.rows[0].official.reads,39000);assert.equal(r.rows[0].partial.docs,10);
 assert.equal(r.levels.FA,2);assert.equal(r.levels.FC,4);assert.equal(r.rows[5].official,null);assert.ok(r.rows[2].missing);
});
test('FA a FK agrupam somente consultas idênticas do mesmo usuário no mesmo turno',async()=>{
 for(const alias of ids){
  let user={},reads=0,shared=0;
  const db={app:{options:{projectId:projects[alias]}}},ref={firestore:db,path:'item'};
  const p=protect({refEqual:(a,b)=>a.path===b.path,getDoc:async()=>++reads,setDoc:()=>{}},()=>user,(_,i)=>{if(i===3)shared++;},()=>1);
  const get=p.read('getDoc',true);
  const a=get(ref);assert.equal(a,get({...ref}));assert.equal(shared,1);
  assert.notEqual(a,get({...ref,path:'other'}));assert.notEqual(a,get({...ref,converter:{}}));
  user={};const b=get(ref);assert.notEqual(a,b);
  p.write('setDoc')();assert.notEqual(b,get(ref));
  await a;get(ref);assert.equal(reads,6);
 }
});
test('FL sem identidade não reaproveita respostas e não repete falhas síncronas',()=>{
 let calls=0;
 const get=protect({getDoc(){calls++;throw Error('offline');}},()=>null).read('getDoc',true);
 assert.throws(()=>get({firestore:{app:{options:{projectId:'other'}}}}),/offline/);
 assert.equal(calls,1);
});
