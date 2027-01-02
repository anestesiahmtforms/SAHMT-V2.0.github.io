import {after,before,test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {assertSucceeds,assertFails,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,serverTimestamp,setLogLevel,collection,query,where,limit,getDocs,getCountFromServer} from 'firebase/firestore';
import assert from 'node:assert/strict';
setLogLevel('silent');
let env;
const id='area-gestao-da-qualidade',finance='area-gestao-financeira';
const path='managementAreas/'+id+'/programDeliveries/2027-S1';
const user=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified,firebase:{sign_in_provider:'google.com'}}).firestore();
const meta=(uid,version)=>({updatedBy:uid,updatedAt:serverTimestamp(),version});
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-sahmt-program',firestore:{rules:await readFile(process.env.SAHMT_PROGRAM_RULES||'firestore.independent-fb.rules','utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,'evaluationRuntime/independentFbCutover'),{status:'ACTIVE',release:'fb-independent-20261022-v1'});
    for(const [uid,role,permissions] of [['admin','administrador_app',{}],['gestor','gestor',{}],['equipe','gestor',{}],['leitor','gestor',{managementRead:true}],['coord','coordenador',{managementManage:true}]]){
      await setDoc(doc(db,'users',uid),{uid,role,permissions:{managementRead:true,managementModuleEnabled:true,...permissions},active:true,access:true});
    }
    for(const area of [id,finance])await setDoc(doc(db,'managementAreas',area),{active:true,managerUids:area===id?['gestor']:[],memberUids:['equipe']});
  });
});
after(async()=>env?.cleanup());
test('O programa completo começa em 2026 e preserva as atribuições, as versões e os limites do exercício',async()=>{
  const area='area-gestao-de-documentos',base='managementAreas/'+area;
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),base),{id:area,active:true,managerUids:['gestor'],memberUids:['equipe']});
  });
  const manager=user('gestor'),annual=base+'/programYears/2026',ref=doc(manager,annual);
  const long=doc(manager,base+'/programYears/2029');
  await assertSucceeds(setDoc(long,{priority:'A'.repeat(20000),...meta('gestor',1)}));
  await assertFails(updateDoc(long,{priority:'A'.repeat(20001),...meta('gestor',2)}));
  await assertSucceeds(updateDoc(long,{extraPriorities:['Segunda','Terceira'],...meta('gestor',2)}));
  await assertFails(updateDoc(long,{extraPriorities:'texto',...meta('gestor',3)}));
  await assertFails(updateDoc(long,{priority:'',...meta('gestor',3)}));
  await assertFails(updateDoc(doc(user('equipe'),base+'/programYears/2029'),{extraPriorities:['Mudança'],...meta('equipe',3)}));
  await assertSucceeds(setDoc(ref,{priority:'Revisar documentos',...meta('gestor',1)}));
  assert.equal((await getDoc(ref)).data().priority,'Revisar documentos');
  await assertSucceeds(updateDoc(ref,{priority:'Concluir revisão',...meta('gestor',2)}));
  assert.equal((await getDoc(doc(user('coord'),annual))).data().priority,'Concluir revisão');
  await assertFails(updateDoc(doc(user('equipe'),annual),{priority:'Indevido',...meta('equipe',3)}));
  await assertFails(updateDoc(ref,{priority:'x'.repeat(20001),...meta('gestor',3)}));
  await assertFails(updateDoc(ref,{priority:'Versão antiga',...meta('gestor',2)}));
  await assertSucceeds(updateDoc(ref,{indicator:'Indicador',frequency:'YEARLY',...meta('gestor',3)}));
  await assertSucceeds(updateDoc(ref,{opinion:'Parecer',...meta('gestor',4)}));
  await assertFails(updateDoc(doc(user('coord'),annual),{opinion:'Outro',...meta('coord',5)}));
  await assertFails(setDoc(doc(manager,base+'/programYears/2025'),{priority:'Fora do período',...meta('gestor',1)}));
  const delivery=base+'/programDeliveries/2026-S2';
  const action={title:'Revisar documentos',owner:'Gestor',status:'Em andamento',due:'2026-12-31',result:'Inventário',num:3,den:4,measuredFor:'Indicador'};
  await assertFails(setDoc(doc(user('equipe'),delivery),{...action,...meta('equipe',1)}));
  await assertFails(setDoc(doc(manager,base+'/programDeliveries/2025-S2'),{...action,due:'2025-12-31',...meta('gestor',1)}));
  await assertFails(setDoc(doc(manager,delivery),{...action,due:'2027-01-01',...meta('gestor',1)}));
  await assertSucceeds(setDoc(doc(manager,delivery),{...action,...meta('gestor',1)}));
  await assertSucceeds(updateDoc(doc(manager,delivery),{risk:'Documento vencido',...meta('gestor',2)}));
  await assertSucceeds(updateDoc(doc(manager,delivery),{minuteDate:'2026-03-26',minuteDecision:'Revisar',minuteOwner:'Gestor',...meta('gestor',3)}));
  await assertSucceeds(updateDoc(doc(manager,delivery),{result:'Inventário revisado',...meta('gestor',4)}));
  const meeting='managementProgramMeetings/2026-12';
  await assertFails(setDoc(doc(manager,meeting),{date:'2026-12-21',...meta('gestor',1)}));
  await assertSucceeds(setDoc(doc(user('coord'),meeting),{date:'2026-12-21',...meta('coord',1)}));
  await assertFails(setDoc(doc(user('coord'),'managementProgramMeetings/2025-12'),{date:'2025-12-21',...meta('coord',1)}));
  await assertSucceeds(setDoc(doc(manager,base+'/programYears/2027'),{priority:'Outro exercício',...meta('gestor',1)}));
  assert.equal((await getDoc(ref)).data().priority,'Concluir revisão');
});
test('vínculo ativo libera apenas as áreas do gestor e as agendas correspondentes sem editar o perfil',async()=>{
  const uid='pessoa',areas=['area-gestao-de-prontuario','area-gestao-financeira'];
  const profile={uid,role:'anestesiologista',active:true,access:true,permissions:{checklistRead:true,managementModuleEnabled:false}};
  const actor=user(uid),admin=user('admin'),ref=a=>doc(admin,'managementAreas',a);
  const delivery=a=>doc(actor,'managementAreas',a,'programDeliveries','2027-S2');
  const meeting=m=>doc(actor,'managementProgramMeetings','2027-'+m);
  const owned=query(collection(actor,'managementAreas'),where('active','==',true),where('managerUids','array-contains',uid));
  const bind=(a,managerUids,version)=>updateDoc(ref(a),{managerUids,version,updatedByUid:'admin',updatedAt:serverTimestamp()});
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,'users',uid),profile);
    await setDoc(doc(db,'users','admin'),{uid:'admin',active:true,access:true,role:'administrador_app',permissions:{}});
    await setDoc(doc(db,'runtimePolicy/folders'),{schemaVersion:1,revision:1,disabled:[]});
    for(const a of ['area-coordenacao-clinica','area-gestao-de-documentos','area-gestao-de-equipamentos']){
      await setDoc(doc(db,'managementAreas',a),{id:a,active:true,managerUids:['other'],memberUids:[],version:0});
    }
    for(const a of areas)await setDoc(doc(db,'managementAreas',a),{id:a,active:true,managerUids:[],memberUids:['equipe'],version:0});
  });
  await assertFails(getDoc(delivery(areas[0])));
  await assertFails(getDoc(meeting(12)));
  await assertFails(updateDoc(doc(actor,'managementAreas',areas[0]),{managerUids:[uid]}));
  for(const a of areas)await assertSucceeds(bind(a,[uid],1));
  await assertFails(getDocs(collection(actor,'managementAreas')));
  await assertFails(getDocs(query(collection(actor,'managementAreas'),where('managerUids','array-contains','gestor'),where('active','==',true),limit(12))));
  assert.equal((await assertSucceeds(getCountFromServer(query(owned,limit(1))))).data().count,1);
  assert.equal((await assertSucceeds(getDocs(query(owned,limit(12))))).size,2);
  await assertSucceeds(getDoc(meeting(12)));await assertSucceeds(getDoc(meeting(10)));
  await assertFails(getDoc(meeting(11)));
  await assertFails(getDoc(delivery(id)));
  await assertFails(getDoc(doc(user(uid,false),'managementAreas',areas[0])));
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'runtimePolicy/folders'),{disabled:['gestao/'+areas[0]]}));
  await assertFails(getDoc(delivery(areas[0])));await assertFails(getDoc(meeting(12)));
  await env.withSecurityRulesDisabled(async ctx=>{
    await updateDoc(doc(ctx.firestore(),'runtimePolicy/folders'),{disabled:[]});
    await updateDoc(doc(ctx.firestore(),'users',uid),{active:false});
  });
  await assertFails(getDoc(delivery(areas[0])));await assertFails(getDocs(query(owned,limit(12))));
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'users',uid),{active:true}));
  await assertSucceeds(setDoc(delivery(areas[0]),{title:'Revisão',owner:'Gestor',status:'Planejada',due:'2027-12-31',...meta(uid,1)}));
  await assertFails(updateDoc(delivery(areas[0]),{actionException:'Extra',...meta(uid,2)}));
  const annual=doc(actor,'managementAreas',areas[0],'programYears','2027');
  await assertSucceeds(setDoc(annual,{priority:'Meta anual',...meta(uid,1)}));
  await assertFails(updateDoc(annual,{opinion:'Parecer',...meta(uid,2)}));
  await assertSucceeds(bind(areas[0],[],2));
  await assertFails(getDoc(delivery(areas[0])));await assertFails(getDoc(meeting(12)));
  await assertFails(updateDoc(annual,{priority:'Mudança',...meta(uid,2)}));
  await assertSucceeds(getDoc(delivery(areas[1])));
  assert.deepEqual((await getDoc(doc(actor,'users',uid))).data(),profile);
  await assertSucceeds(bind(areas[1],[],2));
  assert.equal((await getDocs(query(owned,limit(12)))).size,0);
  await assertFails(getDoc(delivery(areas[1])));
});
test('perfil, vínculo, dados restritos e período são validados no servidor',async()=>{
  const manager=user('gestor'),member=user('equipe'),reader=user('leitor'),coord=user('coord');
  const fields={title:'Revisar resultado',owner:'Gestor',status:'Planejada',due:'2027-06-30',...meta('gestor',1)};
  await assertFails(getDoc(doc(user('gestor',false),path)));
  await assertFails(getDoc(doc(reader,'managementAreas',finance,'programDeliveries','2027-S1')));
  await assertFails(getDoc(doc(reader,path)));
  await assertSucceeds(getDoc(doc(member,path)));
  await assertFails(setDoc(doc(member,path),{...fields,...meta('equipe',1)}));
  await assertFails(setDoc(doc(manager,path),{...fields,due:'2028-01-01'}));
  await assertFails(setDoc(doc(manager,path),{...fields,due:'2027-02-29'}));
  await assertFails(setDoc(doc(manager,path.replace('S1','S3')),fields));
  await assertFails(setDoc(doc(manager,path),{...fields,actionException:'Motivo'}));
  await assertSucceeds(setDoc(doc(manager,path),fields));
  await assertFails(updateDoc(doc(manager,path),{status:'Concluída',...meta('gestor',2)}));
  await assertSucceeds(updateDoc(doc(coord,path),{indicatorException:'Decisão em março',...meta('coord',2)}));
  await assertSucceeds(updateDoc(doc(manager,path),{quarterFor:'taxa',quarterNum:0,quarterDen:3,...meta('gestor',3)}));
  await assertFails(updateDoc(doc(manager,path),{quarterResult:'Ação sem exceção',...meta('gestor',4)}));
  await assertSucceeds(updateDoc(doc(manager,path),{result:'Concluído',status:'Concluída',completedBy:'gestor',completedAt:serverTimestamp(),...meta('gestor',4)}));
  await assertFails(updateDoc(doc(manager,path),{result:'Reescrito',...meta('gestor',5)}));
  const annual='managementAreas/'+id+'/programYears/2027';
  await assertSucceeds(setDoc(doc(manager,annual),{opinionS1:'Parecer',...meta('gestor',1)}));
  await assertFails(setDoc(doc(coord,annual),{opinionS1:'Outro',...meta('coord',2)}));
  await assertFails(updateDoc(doc(manager,annual),{frequency:'MONTHLY',...meta('gestor',2)}));
  await assertSucceeds(updateDoc(doc(manager,annual),{indicator:'Taxa',frequency:'YEARLY',...meta('gestor',2)}));
  const agenda='managementProgramMeetings/2027-06';
  await assertFails(setDoc(doc(manager,agenda),{date:'2027-06-15',...meta('gestor',1)}));
  await assertFails(setDoc(doc(coord,agenda),{date:'2027-07-15',...meta('coord',1)}));
  await assertSucceeds(setDoc(doc(coord,agenda),{date:'2027-06-15',...meta('coord',1)}));
  const full=doc(coord,path.replace('S1','S2'));
  await assertSucceeds(setDoc(full,{actionException:'Motivo',indicatorException:'Motivo',...meta('coord',1)}));
  await assertSucceeds(updateDoc(full,{quarterFor:'Taxa',quarterNum:0,quarterDen:2,quarterResult:'Parcial',...meta('coord',2)}));
  await assertSucceeds(updateDoc(full,{minuteDate:'2027-12-15',minuteOwner:'Gestor',minuteDecision:'Ata',...meta('coord',3)}));
  await assertSucceeds(updateDoc(full,{...fields,due:'2027-12-31',status:'Concluída',completedBy:'coord',completedAt:serverTimestamp(),
    result:'Resultado',decision:'Decisão',evidence:'https://example.org/doc',share:true,
    measuredFor:'Taxa',num:2,den:4,publicTitle:'Resumo',publicResult:'Resultado agregado',publicDecision:'Revisar',
    ...meta('coord',4)}));
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'users/equipe'),{'permissions.managementModuleEnabled':false}));
  await assertFails(getDoc(doc(member,path)));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'runtimePolicy/folders'),{schemaVersion:1,revision:1,disabled:['gestao/'+id]}));
  await assertFails(getDoc(doc(manager,path)));
});

test('Qualidade só altera o parecer anual de outro grupo ativo e perde acesso ao sair da função',async()=>{
 const target='area-gestao-de-equipamentos',annual='managementAreas/'+target+'/programYears/2030';
 const db=user('gestor'),ref=doc(db,annual);
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,'runtimePolicy/folders'),{schemaVersion:1,revision:1,disabled:[]});
  await setDoc(doc(db,'managementAreas',target),{active:true,managerUids:['leitor'],memberUids:[]});
  await updateDoc(doc(db,'managementAreas',id),{active:true,managerUids:['gestor']});
 });
 await assertFails(setDoc(doc(user('coord'),annual),{opinionS1:'Inválido',...meta('coord',1)}));
 await assertFails(setDoc(doc(user('leitor'),annual),{opinionS1:'Inválido',...meta('leitor',1)}));
 await assertSucceeds(setDoc(ref,{opinionS1:'Analisado',...meta('gestor',1)}));
 await assertFails(updateDoc(ref,{opinionS1:'Alterado',priority:'Teste',...meta('gestor',2)}));
 await assertFails(updateDoc(ref,{priority:'Teste',...meta('gestor',2)}));
 await assertSucceeds(updateDoc(doc(user('leitor'),annual),{priority:'Meta',...meta('leitor',2)}));
 await assertSucceeds(updateDoc(ref,{opinionS1:'Revisado',...meta('gestor',3)}));
 assert.equal((await getDoc(ref)).data().priority,'Meta');
 const op='managementAreas/area-gestao-operacional';
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),op),{active:true,managerUids:['leitor']}));
 const assessment=doc(db,op+'/programYears/2027');
 await assertFails(setDoc(assessment,{opinion:'Anual',...meta('gestor',1)}));
 await assertFails(setDoc(doc(user('leitor'),op+'/programYears/2027'),{opinionS1:'Parecer',...meta('leitor',1)}));
 await assertSucceeds(setDoc(assessment,{opinionS1:'Primeiro',...meta('gestor',1)}));
 await assertSucceeds(updateDoc(assessment,{opinionS2:'Segundo',...meta('gestor',2)}));
 assert.equal((await getDoc(assessment)).data().opinionS1,'Primeiro');
 await assertFails(updateDoc(ref,{opinion:'Teste',...meta('gestor',4)}));
 for(const half of [1,2]){
  const path=doc(user('leitor'),op+'/programDeliveries/2027-S'+half);
  const action={title:'Objetivo',owner:'Gestor',status:'Planejada',...meta('leitor',1)};
  await assertFails(setDoc(path,{...action,due:half===1?'2027-07-01':'2027-06-30'}));
  await assertSucceeds(setDoc(path,{...action,due:half===1?'2027-06-30':'2027-12-31'}));
 }
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'managementAreas',id),{managerUids:[]}));
 await assertFails(updateDoc(ref,{opinionS1:'Alterado',...meta('gestor',4)}));
});

test('Print da Enfermagem é privado do gestor operacional e tem versão',async()=>{
 const path='managementAreas/area-gestao-operacional/operationalMonths/2026-12';
 const ref=doc(user('leitor'),path),image='/9j/'+'A'.repeat(128);
 await assertSucceeds(getDoc(ref));
 await assertFails(setDoc(ref,{image:'texto',...meta('leitor',1)}));
 await assertSucceeds(setDoc(ref,{image,...meta('leitor',1)}));
 await assertFails(updateDoc(ref,{image,...meta('leitor',1)}));
 await assertFails(getDoc(doc(user('coord'),path)));
 await assertFails(getDoc(doc(user('gestor'),path)));
 await assertFails(setDoc(doc(user('equipe'),path),{image,...meta('equipe',2)}));
});

test('Semestre operacional limita a escrita ao gestor e preserva o print privado',async()=>{
 const p='managementAreas/area-gestao-operacional/operationalSemesters/2026-S2';
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'managementAreas',id),{managerUids:['gestor']}));
 const ref=doc(user('leitor'),p);
 await assertSucceeds(setDoc(ref,{opinion:'Revisado',...meta('leitor',1)}));
 await assertFails(updateDoc(ref,{opinion:'Outra versão',...meta('leitor',1)}));
 await assertSucceeds(getDoc(doc(user('gestor'),p)));
 await assertFails(getDoc(doc(user('gestor'),p.replace('operationalSemesters/2026-S2','operationalMonths/2026-12'))));
 await assertFails(updateDoc(doc(user('gestor'),p),{opinion:'x',...meta('gestor',2)}));
 await assertFails(getDoc(doc(user('coord'),p)));
});

test('Finalidades da gestão só permitem texto pelo administrador, sem alteração de vínculos',async()=>{
 const p='managementAreas/area-gestao-operacional',ref=doc(user('admin'),p);
 const data=(uid,version,n)=>({description:'A'.repeat(n),version,updatedByUid:uid,updatedAt:serverTimestamp()});
 for(const uid of ['gestor','leitor','coord'])await assertFails(updateDoc(doc(user(uid),p),data(uid,1,100)));
 await assertSucceeds(updateDoc(ref,data('admin',1,20000)));
 await assertFails(updateDoc(ref,data('admin',2,20001)));
 await assertFails(updateDoc(ref,data('admin',1,200)));
 await assertFails(updateDoc(ref,{...data('admin',2,200),managerUids:[]}));
 assert.equal((await getDoc(ref)).data().description.length,20000);
});
