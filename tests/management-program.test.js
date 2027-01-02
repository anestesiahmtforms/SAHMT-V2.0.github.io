import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {MANAGEMENT_AREA_SEED} from '../src/management-seed.js';
import {programSections,programTheme,initialPeriod,currentHalf,programYears,periodKey,deadline,meetingKey,meetingAreas,statusOf,combinedRate,publicRestricted,programAccess,safeLink} from '../src/management-program.js';
import {plannedDeadlines} from '../src/management-planning.js';
import {isSystemOwnerEmail,participantDisplayName} from '../src/system-account-exclusions.js';
test('acesso automático consulta apenas vínculos do UID de Gestão, sem duplicar a leitura da área',async()=>{
 const source=await readFile(new URL('../src/management-manager-access.js',import.meta.url),'utf8');
 const auth={app:{options:{projectId:'sahmt-gestao-5ae66'}},currentUser:{uid:'fb-user',emailVerified:true}};
 const requests=[];
 const sdk={
   MANAGEMENT_AREA_SEED,collection:(_,path)=>path,query:(...args)=>args,limit:n=>n,where:(...args)=>args,
   getFirestore:app=>({app}),getGoogleProjectAuth:()=>auth,waitForGoogleProjectSession:async()=>true,
   managementDatabase:async uid=>{assert.equal(uid,'fb-user');return auth;},
   getCount:async q=>{requests.push(q);return {data:()=>({count:1})};},
   getDocs:async q=>{requests.push(q);return {docs:MANAGEMENT_AREA_SEED.map(({id},i)=>({id,data:()=>({active:i!==1,managerUids:[i<4?'fb-user':'someone-else']})}))};}
 };
 const helpers=runInNewContext(source.slice(source.indexOf('const project=')).replaceAll('export async','async')
  .replace(/await import\('[^']+'\)/g,'sdk')+'\n;({managedAreas,hasManagerAssignment})',{...sdk,sdk});
 const current=()=>true;
 const result=await Promise.all([helpers.hasManagerAssignment(current),helpers.hasManagerAssignment(current)]);
 assert.deepEqual(result,[true,true]);
 const areas=await helpers.managedAreas('fb-user',current,key=>key!=='gestao/'+MANAGEMENT_AREA_SEED[2].id);
 assert.deepEqual(Array.from(areas,a=>a.id),[MANAGEMENT_AREA_SEED[0].id,MANAGEMENT_AREA_SEED[3].id]);
 assert.deepEqual(requests,[1,12].map(n=>['managementAreas',['active','==',true],['managerUids','array-contains','fb-user'],n]));
 const profile={role:'coordenador',permissions:{managementManage:true}};
 assert.deepEqual(programAccess(areas[0],profile,'fb-user',true),{coord:false,write:true,read:true});
 assert.deepEqual(programAccess(areas[0],profile,'other',true),{coord:false,write:false,read:false});
 const src=await readFile(new URL('../src/management-program-store.js',import.meta.url),'utf8');
 const create=runInNewContext(src.slice(src.indexOf('export function createProgramStore')).replace('export ','')+'\ncreateProgramStore',{});
 const store=create('fb-user',current,areas);
 await store.loadAreas([areas[0]]);
 assert.equal(await store.read('managementAreas/'+areas[0].id),areas[0]);
 assert.equal(await helpers.hasManagerAssignment(()=>false),false);
 assert.equal(requests.length,2);
});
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
test('duas entregas semestrais por área desde 2027, três encontros conjuntos e dez funções',()=>{
 const deliveries=new Set(),meetings=new Set();
 for(const area of MANAGEMENT_AREA_SEED){
   assert.equal(programTheme(area.id).length,4);
   for(const month of ['01','06','07','12']){
     const {year}=initialPeriod('2027-'+month+'-01');
     deliveries.add(area.id+'/'+periodKey(year,currentHalf('2027-'+month+'-01')));
     meetings.add(meetingKey(area.id,year));
     assert.equal(meetingAreas(area.id).length,4);
   }
 }
 assert.equal(deliveries.size,24);assert.equal(programSections.length,10);
 assert.deepEqual([...meetings].sort(),['2027-10','2027-11','2027-12']);
 assert.deepEqual(initialPeriod('2026-12-31'),{year:2026});
 assert.equal(periodKey(2026,1),'2026-S2');
 assert.equal(periodKey(2027,currentHalf('2027-06-30')),'2027-S1');
 assert.equal(periodKey(2027,currentHalf('2027-07-01')),'2027-S2');
 assert.equal(deadline(2027,1),'2027-06-30');
 assert.equal(deadline(2027,2),'2027-12-31');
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

import {annualProgress,sectionProgress} from '../src/management-program.js';
import {mountProgram} from '../src/management-program-ui.js';

test('o resumo distingue prioridade, execução, vencimento e conclusão',()=>{
 const plan={priority:'Qmentum'},date='2027-05-02';
 const action={title:'Revisar',due:date,status:'Planejada'};
 assert.equal(annualProgress({priority:'  '},{},date),'Não iniciado');
 assert.equal(annualProgress(plan,{},date),'Em planejamento');
 assert.equal(annualProgress(plan,action,date),'Planejado');
 assert.equal(annualProgress({}, {...action,status:'Em andamento'},date),'Em andamento');
 assert.equal(annualProgress(plan,action,'2027-05-03'),'Em atraso');
 assert.equal(annualProgress(plan,{...action,status:'Concluída'},'2027-05-03'),'Concluído');
});

test('dez estados independentes e resumo por área e exercício',async()=>{
 for(const area of MANAGEMENT_AREA_SEED)for(const year of programYears()){
   const root={isConnected:true,addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];}};
   const store={read:async path=>path.endsWith('/programYears/'+year)?{priority:'Qmentum',opinion:'Aprovado',opinionS1:'Sim',opinionS2:'Sim'}:{}};
   const close=mountProgram(root,{area:{...area,managerUids:['u'],active:true},profile:{role:'administrador_app'},user:{uid:'u'},store,period:{year},current:()=>true,can:()=>true});
   await new Promise(resolve=>setImmediate(resolve));
   const html=root.innerHTML;
   assert.match(html,/Resumo (?:anual|semestral) · [^>]*>Em planejamento/);
   assert.doesNotMatch(html,/Sem planejamento/);
   const buttons=html.split('<nav class="mp-grid">')[1].split('</nav>')[0];
   assert.equal((buttons.match(/class="mp-status /g)||[]).length,10);
   for(const label of ['Com gestor','Prioridade definida','Não iniciado','Sem prazo','Sem indicador','Sem registro','Sem evidência','Data proposta','Sem ação','Com parecer'])assert.ok(buttons.includes(label),label);
   close();
 }
 const row={risk:'A',minuteDate:'2027-10-01',minuteDecision:'B',minuteOwner:'C',evidence:'https://example.org'};
 assert.equal(sectionProgress('meeting',{}, {},row,{}),'Com ata');
 assert.equal(sectionProgress('documents',{}, {},row,{}),'Com evidência');
 assert.equal(sectionProgress('risk',{}, {},row,{}),'Registrado');
});
