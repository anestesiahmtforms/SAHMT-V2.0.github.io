import test from 'node:test';
import assert from 'node:assert/strict';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';
import {plans} from '../worker-fi-control/indicator-planning.js';
import {otherIndicators} from '../src/other-indicators.js';
import {indicatorPeriodKey} from '../src/quarterly-catalog.js';

function fixture(){
 const records=new Map([[plans+'/control',{enabled:true,version:1}]]);
 const copies=[];
 const fk={syncReport:edition=>copies.push(edition),
  get:async(c,k)=>structuredClone(records.get(c+'/'+k)),
  getMany:keys=>Promise.all(keys.map(k=>fk.get(...k))),
  transaction:fn=>fn({...fk,set:(c,k,v)=>records.set(c+'/'+k,v),create:(c,k,v)=>records.set(c+'/'+k,v)})
 };
 const profile=uid=>({id:uid,uid,displayName:'Pessoa '+uid,access:true,active:uid!=='inactive',role:uid==='admin'?'administrador_app':'temporario'});
 const people={get:async(_,uid)=>profile(uid),list:async()=>['manager','inactive'].map(profile)};
 const service=createSatisfaction({fk,people,clock:()=>Date.parse('2027-02-01'),guard:{assertOpen:async()=>{}}});
 const call=(uid,op,input,participantOnly=false)=>service({uid,profile:profile(uid),participantOnly},'satisfaction.quarter.'+op,input);
 return {records,call,copies};
}
for(const [id] of otherIndicators)test('Responsável limitado ao período de '+id,async()=>{
 const {call,records,copies}=fixture(),quarter=id.startsWith('relatorios')?2:1;
 const period=indicatorPeriodKey(2026,quarter,id),scope={year:2026,id};
 const assign=(uid,version)=>call('admin','assign',{period,uid,version});
 const read=()=>call('manager','inspect',{period});
 await assert.rejects(read(),/FORBIDDEN/);
 const initial=await call('admin','inspect',{period});
 assert.deepEqual(initial.assignment.people.map(p=>p.uid),['manager']);
 await assert.rejects(assign('inactive',0),/ELIGIBLE/);
 const saved=await assign('manager',0);
 await assert.rejects(assign(null,0),/CHANGED/);
 assert.deepEqual((await call('manager','list',scope)).allowed,[quarter]);
 assert.equal((await call('manager','list',{...scope,year:2027})).allowed,undefined);
 assert.equal((await read()).assignment.editable,false);
 assert.deepEqual((await read()).assignment.people,[]);
 await assert.rejects(call('manager','inspect',{period},true),/FORBIDDEN/);
 await assert.rejects(call('manager','assign',{period,uid:null,version:saved.version}),/FORBIDDEN/);
 await assert.rejects(call('other','draft',{period,version:0,file:{}}),/FORBIDDEN/);
 await assign(null,saved.version);
 await assert.rejects(read(),/FORBIDDEN/);
 await assign('manager',(await call('admin','inspect',{period})).assignment.version);
 const items=[1,2,3,4].map(i=>({prompt:'Pergunta '+i,options:['A','B','C','D'],correct:0,explanation:'Resposta'}));
 records.set(plans+'/draft-'+period,{period,revision:'1',version:1,diagnosis:'Teste',quality:{},published:false,enabled:false,blocks:[],items});
 assert.equal(copies.length,0);
 await call('manager','toggle',{period,version:1,enabled:true});
 assert.deepEqual(copies,[{period,revision:'1',body:'[]'}]);
 assert.match(records.get('functionalSatisfaction/'+period).fdDigest,/^[a-f0-9]{64}$/);
 assert.equal(records.get('functionalSatisfaction/'+period).manager.uid,'manager');
 await assert.rejects(call('manager','toggle',{period,version:2,enabled:false}),/FORBIDDEN/);
 await assign(null,(await call('admin','inspect',{period})).assignment.version);
 await assert.rejects(read(),/FORBIDDEN/);
 assert.equal((await call('manager','list',scope)).allowed,undefined);
});
