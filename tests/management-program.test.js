import test from 'node:test';
import assert from 'node:assert/strict';
import {MANAGEMENT_AREA_SEED} from '../src/management-seed.js';
import {programSections,programTheme,initialPeriod,periodKey,deadline,meetingKey,meetingAreas,statusOf,combinedRate,publicRestricted,programAccess,safeLink} from '../src/management-program.js';
import {plannedDeadlines} from '../src/management-planning.js';
test('doze áreas, vinte e quatro fichas, seis reuniões e dez funções em ordem',()=>{
 const deliveries=new Set(),meetings=new Set();
 for(const area of MANAGEMENT_AREA_SEED){
   assert.equal(programTheme(area.id).length,4);
   for(const half of [1,2]){
     deliveries.add(area.id+'/'+periodKey(2027,half));meetings.add(meetingKey(area.id,2027,half));
     assert.equal(meetingAreas(area.id,half).length,4);
   }
 }
 assert.equal(deliveries.size,24);assert.equal(meetings.size,6);assert.equal(programSections.length,10);
 assert.deepEqual(initialPeriod('2026-12-31'),{year:2027,half:1});
 assert.deepEqual(initialPeriod('2027-07-01'),{year:2027,half:2});
 assert.deepEqual(initialPeriod('2028-01-01'),{year:2028,half:1});
 assert.equal(deadline(2028,2),'2028-12-31');
 assert.deepEqual(plannedDeadlines('2027-06-30','SEMIANNUAL'),['2027-06-30','2027-12-31']);
 assert.deepEqual(plannedDeadlines('2027-06-15','SEMIANNUAL'),['2027-06-15','2027-12-15']);
 assert.deepEqual(plannedDeadlines('2027-12-31','SEMIANNUAL'),['2027-12-31']);
 assert.equal(statusOf({},'2028-01-01'),'Sem planejamento');
 assert.equal(statusOf({title:'A',status:'Planejada',due:'2027-06-30'},'2027-07-01'),'Em atraso');
});
test('taxas compatíveis, denominador zero, zero real e ausência de dados',()=>{
 const sample=(num,den)=>({num,den,measuredFor:'A'});
 assert.equal(combinedRate([sample(0,10)],'A'),0);
 assert.equal(combinedRate([sample(0,0),sample(1,null)],'A'),null);
 assert.equal(combinedRate([sample(1,2),sample(1,8),{...sample(8,8),measuredFor:'B'}],'A'),20);
 assert.equal(combinedRate([sample(1,2)],''),null);
 assert.throws(()=>safeLink('javascript:alert(1)'));
 assert.equal(publicRestricted('area-gestao-financeira'),true);
 assert.equal(programAccess({id:'area-gestao-financeira'},{permissions:{managementRead:true}},'x').read,false);
});
