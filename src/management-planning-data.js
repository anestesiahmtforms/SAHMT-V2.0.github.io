import {collection,doc,getDocs,query,runTransaction,serverTimestamp,where,getFirestore} from 'firebase/firestore/lite';
import {managementDatabase} from './management-domain-store.js';
import {assertOnlineOperation} from './online-only.js';
import {isValidDateKey} from './schedule-date.js';
import {managementPeriods,isDelegatedManagementRecord} from './management-planning.js';
import {withinDeadline} from './async-deadline.js';
import {mergeMemberCategoryAssignments} from './member-categories.js';
import {combinePeople,peopleDirectoryGroup,peopleDirectoryGroups} from './people-directory.js';

const openPlan=plan=>['OPEN','IN_PROGRESS'].includes(plan?.status);
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128&&!/[\/]/.test(id)&&id!=='.'&&id!=='..';
const sorted=(items,key)=>items.sort((a,b)=>String(a[key]||'').localeCompare(String(b[key]||''),'pt-BR')||a.id.localeCompare(b.id));
const versionOf=row=>Number.isInteger(row.version)?row.version:0;

export function createManagementPlanningStore({uid,current}){
 const database=async()=>getFirestore((await managementDatabase(uid)).app);
 async function list(name,field,value){
  const db=await database();
  const result=await getDocs(query(collection(db,name),where(field,'==',value)));
  return result.docs.map(snapshot=>({...snapshot.data(),id:snapshot.id}));
 }
 return {
  async users(){
   const {listUserProfiles,listContactCatalog,listMemberCategoryAssignments}=await import('./fi-admin-data.js');
   const [profilesResult,contactsResult,assignmentsResult]=await Promise.allSettled([
    listUserProfiles(),
    withinDeadline(()=>listContactCatalog({uid}),{timeoutMs:4000}),
    withinDeadline(listMemberCategoryAssignments,{timeoutMs:4000})
   ]);
   if(profilesResult.status==='rejected')throw profilesResult.reason;
   let profiles=profilesResult.value;
   if(assignmentsResult.status==='fulfilled'){
    try{profiles=mergeMemberCategoryAssignments(profiles,assignmentsResult.value);}
    catch{/* The profile categories remain available if the assignment catalog is inconsistent. */}
   }
   const people=combinePeople(contactsResult.value||[],profiles);
   const groups=new Map(peopleDirectoryGroups.map(([id,label])=>[id,{id,label,users:[]}]));
   const seen=new Set();
   for(const person of people){
    const id=person.profile?.uid;
    if(!id||seen.has(id))continue;
    seen.add(id);
    groups.get(peopleDirectoryGroup(person)).users.push({id,name:person.name||'Nome não informado'});
   }
   return [...groups.values()].filter(group=>group.users.length);
  },
  areas:async()=>sorted((await list('managementAreas','active',true)),'name'),
  activities:async areaId=>sorted((await list('activities','managementAreaId',areaId)).filter(row=>isDelegatedManagementRecord(row)),'title'),
  plans:async areaId=>sorted((await list('actionPlans','managementAreaId',areaId)).filter(openPlan),'title'),
  actions:async planId=>sorted((await list('actionPlanItems','planId',planId)).filter(row=>isDelegatedManagementRecord(row,{action:true})),'description'),
  async save({mode,areaId,planId,id,version,dueAt,periodicity}){
   assertOnlineOperation();
   const action=mode==='acoes';
   if(!['gestao','acoes'].includes(mode)||!validId(areaId)||!validId(id)||(action&&!validId(planId))||
     !Number.isInteger(version)||version<0||!isValidDateKey(dueAt)||!Object.hasOwn(managementPeriods,periodicity))
    throw new Error('Confira a atividade, o prazo e a periodicidade.');
   const db=await database();
   const ref=doc(db,action?'actionPlanItems':'activities',id);
   return runTransaction(db,async tx=>{
    const snapshot=await tx.get(ref);
    const row=snapshot.data();
    if(!current())throw new Error('A sessão ou a tela mudou. Abra o planejamento novamente.');
    if(!snapshot.exists()||!isDelegatedManagementRecord(row,{action})||
      (action?row.planId!==planId:row.managementAreaId!==areaId))
     throw new Error('A atividade delegada mudou ou já foi encerrada.');
    if(action){
     const plan=(await tx.get(doc(db,'actionPlans',planId))).data();
     if(!openPlan(plan)||plan.managementAreaId!==areaId)throw new Error('O plano não está aberto nesta área.');
    }
    if(!current())throw new Error('A sessão ou a tela mudou. Abra o planejamento novamente.');
    if(row.dueAt===dueAt&&row.periodicity===periodicity)return {...row,id};
    if(versionOf(row)!==version)throw new Error('O registro foi atualizado. Reabra o painel antes de salvar novamente.');
    const next={dueAt,periodicity,version:version+1};
    tx.update(ref,{...next,updatedByUid:uid,updatedAt:serverTimestamp()});
    return {...row,...next,id};
   });
  }
 };
}
