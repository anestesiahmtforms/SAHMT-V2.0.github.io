import {after,before,test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {assertSucceeds,assertFails,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,serverTimestamp,setLogLevel} from 'firebase/firestore';
setLogLevel('silent');
let env;
const id='area-gestao-da-qualidade',finance='area-gestao-financeira';
const path='managementAreas/'+id+'/programDeliveries/2027-S1';
const user=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified,firebase:{sign_in_provider:'google.com'}}).firestore();
const meta=(uid,version)=>({updatedBy:uid,updatedAt:serverTimestamp(),version});
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-sahmt-program',firestore:{rules:await readFile('firestore.independent-fb.rules','utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,'evaluationRuntime/independentFbCutover'),{status:'ACTIVE',release:'fb-independent-20261022-v1'});
    for(const [uid,role,permissions] of [['gestor','gestor',{}],['equipe','gestor',{}],['leitor','gestor',{managementRead:true}],['coord','coordenador',{managementManage:true}]]){
      await setDoc(doc(db,'users',uid),{uid,role,permissions:{managementRead:true,managementModuleEnabled:true,...permissions},active:true,access:true});
    }
    for(const area of [id,finance])await setDoc(doc(db,'managementAreas',area),{active:true,managerUids:area===id?['gestor']:[],memberUids:['equipe']});
  });
});
after(async()=>env?.cleanup());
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
  await assertFails(setDoc(doc(manager,annual),{opinion:'Parecer',...meta('gestor',1)}));
  await assertSucceeds(setDoc(doc(coord,annual),{opinion:'Parecer',...meta('coord',1)}));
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
  await assertSucceeds(updateDoc(full,{...fields,status:'Concluída',completedBy:'coord',completedAt:serverTimestamp(),
    result:'Resultado',decision:'Decisão',evidence:'https://example.org/doc',share:true,
    measuredFor:'Taxa',num:2,den:4,publicTitle:'Resumo',publicResult:'Resultado agregado',publicDecision:'Revisar',
    ...meta('coord',4)}));
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'users/equipe'),{'permissions.managementModuleEnabled':false}));
  await assertFails(getDoc(doc(member,path)));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'runtimePolicy/folders'),{schemaVersion:1,revision:1,disabled:['gestao/'+id]}));
  await assertFails(getDoc(doc(manager,path)));
});
