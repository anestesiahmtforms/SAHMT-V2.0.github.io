import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {MANAGEMENT_AREA_SEED} from '../src/management-seed.js';
import {programSections,programTheme,initialPeriod,programYears,periodKey,deadline,meetingKey,meetingAreas,statusOf,combinedRate,publicRestricted,programAccess,safeLink} from '../src/management-program.js';
import {plannedDeadlines} from '../src/management-planning.js';
import {isSystemOwnerEmail,participantDisplayName} from '../src/system-account-exclusions.js';
test('seleção por nome compartilha uma consulta na sessão e não relê perfis ao salvar',async()=>{
 const source=await readFile(new URL('../src/management-program-store.js',import.meta.url),'utf8');
 const users=[{uid:'1',displayName:'Ana',sigla:'AS',phone:'private'},{uid:'2',displayName:'Ana',sigla:'AS'},
   {uid:'3',displayName:'Bia',sigla:'BA'},{uid:'4',active:false},{uid:'5',access:false},{uid:'6',displayName:'Técnico',email:'anestesiahmtforms@gmail.com'}];
 let requests=0,active=true;
 const create=runInNewContext(source.slice(source.indexOf('export function createProgramStore')).replace('export ','')+'\ncreateProgramStore',{
   managementDatabase:async()=>({app:{options:{projectId:'sahmt-gestao-5ae66'}}}),getFirestore:app=>({app}),
   isSystemOwnerEmail,participantDisplayName,collection:(_,name)=>name,query:(...args)=>args,where:(...args)=>args,
   getDocs:async args=>{
     assert.deepEqual(args,['users',['active','==',true],['access','==',true]]);
     requests++;
     return {docs:users.map(u=>({id:u.uid,data:()=>({active:true,access:true,email:u.uid+'@example.invalid',...u})}))};
   }
 });
 const store=create('admin',()=>active);
 assert.equal(requests,0);
 const groups=await Promise.all(MANAGEMENT_AREA_SEED.map(()=>store.people()));
 assert.equal(requests,1);
 assert.equal(groups[0],groups[11]);
 assert.deepEqual(Array.from(groups[0],p=>p.id),['1','2','3']);
 assert.equal(groups[0][0].email,'1@example.invalid');assert.equal(groups[0][0].phone,undefined);
 assert.equal(groups[0][2].email,undefined);
 assert.equal((await store.resolveNames(['3'],true))['3'],'Bia');
 assert.equal(await store.people(),groups[0]);assert.equal(requests,1);
 active=false;assert.throws(()=>store.people(),/sessão/);
});
test('catálogo local, 3 documentos por abertura, reúso de agendas e atualização isolada',async()=>{
 const source=await readFile(new URL('../src/management-program-store.js',import.meta.url),'utf8');
 const reads=[],batches=[];
 const snapshot=id=>({id,exists:()=>true,data:()=>({active:true,managerUids:['self']})});
 const create=runInNewContext(source.slice(source.indexOf('export function createProgramStore')).replace('export ','')+'\ncreateProgramStore',{
   managementDatabase:async()=>({app:{options:{projectId:'sahmt-gestao-5ae66'}}}),getFirestore:app=>({app}),
   doc:(_, ...parts)=>parts.join('/'),getDoc:async path=>{reads.push(path);return snapshot(path.split('/').pop());},
   collection:(_,id)=>id,query:(_,ids)=>ids,where:(_,op,ids)=>{assert.equal(op,'in');return ids;},documentId:()=>'id',
   getDocs:async ids=>{batches.push(ids.length);return {docs:ids.map(snapshot)};}
 });
 let current=true;
 const store=create('self',()=>current),areas=MANAGEMENT_AREA_SEED.map(a=>({...a}));
 const fetchRow=a=>Promise.all([store.read('managementAreas/'+a.id+'/programDeliveries/'+periodKey(2027)),
     store.read('managementProgramMeetings/'+meetingKey(a.id,2027)),store.resolveNames(a.managerUids,true)]);
 assert.equal(reads.length,0);
 await Promise.all([store.loadAreas([areas[0]]),store.loadAreas([areas[0]])]);
 await Promise.all([fetchRow(areas[0]),fetchRow(areas[0])]);
 assert.equal(reads.length,3);
 await store.loadAreas(areas);
 await Promise.all(areas.map(fetchRow));
 assert.deepEqual(batches,[11]);
 assert.equal(reads.length,1+12+3);
 areas[1].managerUids=['self','second','second'];
 await store.loadAreas(areas);
 await Promise.all(areas.map(fetchRow));
 assert.equal(reads.at(-1),'users/second');
 assert.equal(reads.length,17);
 store.refresh([reads[1]]);
 await Promise.all(areas.map(fetchRow));
 assert.equal(reads.length,18);
 assert.equal(reads[17],reads[1]);
 assert.deepEqual(batches,[11]);
 current=false;
 assert.throws(()=>store.read(reads[1]),/sessão/);
});
test('Exercícios de 2026 a 2030 para todas as áreas e painel geral',()=>{
 assert.deepEqual(programYears(),[2026,2027,2028,2029,2030]);
 assert.deepEqual(initialPeriod('2025-12-31'),{year:2026});
 assert.deepEqual(initialPeriod('2031-01-01'),{year:2030});
 for(const year of programYears()){
   assert.deepEqual(initialPeriod(year+'-01-01'),{year});
   for(const area of MANAGEMENT_AREA_SEED){
     assert.ok(meetingKey(area.id,year).startsWith(year+'-'));
   }
 }
});
test('uma entrega anual por área, três encontros conjuntos e dez funções',()=>{
 const deliveries=new Set(),meetings=new Set();
 for(const area of MANAGEMENT_AREA_SEED){
   assert.equal(programTheme(area.id).length,4);
   for(const month of ['01','06','07','12']){
     const {year}=initialPeriod('2027-'+month+'-01');
     deliveries.add(area.id+'/'+periodKey(year));
     meetings.add(meetingKey(area.id,year));
     assert.equal(meetingAreas(area.id).length,4);
   }
 }
 assert.equal(deliveries.size,12);assert.equal(programSections.length,10);
 assert.deepEqual([...meetings].sort(),['2027-10','2027-11','2027-12']);
 assert.deepEqual(initialPeriod('2026-12-31'),{year:2026});
 assert.deepEqual(initialPeriod('2027-06-30'),initialPeriod('2027-07-01'));
 assert.deepEqual(initialPeriod('2028-01-01'),{year:2028});
 assert.equal(periodKey(2027),'2027-S2');
 assert.notEqual(periodKey(2027),periodKey(2028));
 assert.equal(deadline(2028),'2028-12-31');
 const action={title:'A',status:'Planejada',due:deadline(2027)};
 assert.equal(statusOf(action,'2027-07-01'),'Planejada');
 assert.equal(statusOf(action,'2027-12-31'),'Planejada');
 assert.equal(statusOf(action,'2028-01-01'),'Em atraso');
});
test('datas explícitas e periodicidades de atividades preexistentes são preservadas',()=>{
 assert.deepEqual(plannedDeadlines('2027-12-31','YEARLY'),['2027-12-31','2028-12-31','2029-12-31']);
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
