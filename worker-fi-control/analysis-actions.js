import {fiError} from './store.js';
import {occurrenceProtocol} from '../src/occurrence-schema.js';
import {isValidDateKey} from '../src/schedule-date.js';
import {fiScoringPolicy,recordActionCredit} from './action-credit.js';

export const analysisActionSources=['occurrencePublishedActions','occurrencePublishedHospitalActions','qmentumImprovementActions'];
const workflow='functionalAnalysisActions';
const pageSize=12;
// The FI role can read FK by document key only. Maintain the projection in the
// same transaction as the approval. The authoritative receipts stay separate.
const indexKey=['functionalFinalActionIndex','current'];
export async function finalActionGroups(store){
 const index=await store.get(...indexKey);
 if(!index)return [];
 if(index.schemaVersion!==1||!Array.isArray(index.groups)||!index.groups.every(group=>
   allowedSource(group?.source)&&validId(group.reference)&&group.done&&
   Object.entries(group.done).every(([id,at])=>/^[a-f0-9]{64}$/.test(id)&&Number.isSafeInteger(at)&&at>0)))
  throw fiError('FI_ACTION_INDEX_INVALID');
 return index.groups;
}

async function prepareFinalIndex(tx,item,timestamp){
 const groups=await finalActionGroups(tx);
 // Keep the existing 400 group limit on listing without blocking approvals.
 if(groups.length>400)return null;
 let group=groups.find(g=>g.source===item.source&&g.reference===item.reference);
 if(!group){
  group={source:item.source,reference:item.reference,done:{}};
  groups.push(group);
 }
 group.done[item.id]=timestamp;
 return {schemaVersion:1,groups};
}
const sourceFolders={occurrencePublishedActions:'registros/ocorrencias/analises',occurrencePublishedHospitalActions:'registros/ocorrencias/analises',
 qmentumImprovementActions:'registros/analises-indicadores'};
const allowedSource=source=>analysisActionSources.includes(source);
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const fields=['formId','sequence','categorySequence','hospitalNumber','actions','unitId','indicatorId','year','quarter','description','dueDate','publishedAt'];
const active=(profile,uid)=>profile?.uid===uid&&profile.active===true&&profile.access===true;
const text=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
const digest=async parts=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)))),byte=>byte.toString(16).padStart(2,'0')).join('');

export function sourceActions(source,id,row){
 if(!row||!validId(id)||!Number.isFinite(row.publishedAt))return [];
 const item={source,reference:id,dueDate:row.dueDate??null};
 if(source!=='qmentumImprovementActions'){
  if(!Array.isArray(row.actions)||row.actions.length>8)return [];
  const hospital=source==='occurrencePublishedHospitalActions';
  const hospitalNumber=String(row.hospitalNumber??id.slice(3));
  const label=occurrenceProtocol({origin:hospital?'hospital':'app',hospitalNumber,formId:row.formId,sequence:row.sequence,categorySequence:row.categorySequence});
  return row.actions.flatMap((value,index)=>{
   const description=text(value,500);
   return description?[{...item,index,description,label}]:[];
  });
 }
 const description=text(row.description,500);
 if(!description||!validId(row.unitId)||!/^QM(?:0[1-9]|1[0-8])$/.test(row.indicatorId)||
   !Number.isInteger(row.year)||![1,2,3,4].includes(row.quarter))return [];
 return [{...item,index:0,description,unitId:row.unitId,label:`${row.indicatorId} · ${row.quarter}º trimestre de ${row.year}`}];
}

async function managerAccess(fc,uid){
 const [profile,gra,hospital,indicator]=await fc.getMany([['users',uid],['occurrenceGraGrants',uid],['occurrenceDescriptionGrants',uid],['qmentumAccess',uid]],
  ['uid','active','access','email','enabled','role','units']);
 if(!active(profile,uid))return {gra:false,hospital:false,units:[],email:null};
 return {gra:gra?.enabled===true,hospital:hospital?.enabled===true,
  units:indicator?.uid===uid&&indicator.active===true&&indicator.role==='manager'&&Array.isArray(indicator.units)?indicator.units:[],
  email:typeof profile.email==='string'?profile.email.trim().toLowerCase():null};
}

const sourceAuthorized=(access,item)=>item.source==='occurrencePublishedActions'?access.gra:
 item.source==='occurrencePublishedHospitalActions'?access.hospital:access.units.includes(item.unitId);
const anyAccess=access=>access.admin||access.gra||access.hospital||access.units.length>0;
export const actionId=item=>digest(['analysis-action',item.source,item.reference,item.index]);

export function createAnalysisActions({fc,fk,people,now=Date.now}){
 async function sourceOpen(source){
  const policy=await fc.get('runtimePolicy','folders');
  if(!policy)return true;
  if(policy.schemaVersion!==1||!Array.isArray(policy.disabled))throw fiError('FI_ACTION_POLICY_INVALID');
  const folder=sourceFolders[source];
  return !policy.disabled.some(id=>folder===id||folder.startsWith(id+'/'));
 }
 async function accessFor(actor,admin){
  if(admin)return {admin:true,gra:true,hospital:true,units:[]};
  const access=await managerAccess(fc,actor.uid);
  if(access.email!==actor.email)return {admin:false,gra:false,hospital:false,units:[]};
  return {...access,admin:false};
 }
 const canManage=(access,item,row,uid)=>access.admin||(sourceAuthorized(access,item)&&row?.managerUid===uid);

 async function lookup(input){
  if(!allowedSource(input.source)||!validId(input.reference)||!Number.isInteger(input.index)||input.index<0||input.index>7)
   throw fiError('FI_INPUT_INVALID',400);
  const row=await fc.get(input.source,input.reference);
  const item=sourceActions(input.source,input.reference,row).find(candidate=>candidate.index===input.index);
  if(!item)throw fiError('FI_ACTION_NOT_FOUND',404);
  return {...item,id:await actionId(item)};
 }

 return async (actor,admin,action,input)=>{
  const access=await accessFor(actor,admin);
  if(action==='actions.access'){
   if(Object.keys(input).length)throw fiError('FI_INPUT_INVALID',400);
   return {authorized:anyAccess(access),gra:access.gra===true};
  }
  if(!anyAccess(access))throw fiError('FI_FORBIDDEN',403);
  if(action==='actions.list'){
   const {source,cursor=null}=input;
   if(!allowedSource(source)||Object.keys(input).some(k=>!['source','cursor'].includes(k)))throw fiError('FI_INPUT_INVALID',400);
   if(!access.admin&&(source==='qmentumImprovementActions'?!access.units.length:!sourceAuthorized(access,{source})))return {items:[],nextCursor:null};
   if(!await sourceOpen(source))return {items:[],nextCursor:null};
   const page=await fc.page(source,{fields,cursor,limit:pageSize,recentBy:'publishedAt'});
   const candidates=page.flatMap(row=>sourceActions(source,row.path.split('/').at(-1),row.data))
    .filter(item=>access.admin||sourceAuthorized(access,item));
   const ids=await Promise.all(candidates.map(actionId));
   const states=await fk.getMany(ids.map(id=>[workflow,id]));
   const selected=candidates.flatMap((item,index)=>{
    const state=states[index];
    return canManage(access,item,state,actor.uid)?[{...item,dueDate:state?.dueDate??item.dueDate,id:ids[index],managerUid:state?.managerUid??null,
     responsibleUid:state?.responsibleUid??null,points:state?.points??null,version:state?.version??0}]:[];
   });
   const uids=[...new Set(selected.flatMap(item=>[item.managerUid,item.responsibleUid]).filter(validId))];
   const profiles=await people.getMany(uids.map(uid=>['users',uid]),['uid','displayName','name']);
   const names=new Map(uids.map((uid,index)=>[uid,profiles[index]?.uid===uid?text(profiles[index].displayName??profiles[index].name,160):'']));
   const policy=selected.some(item=>item.points==null)?await fiScoringPolicy(fk,'fi-action-minimum',now()):null;
   for(const item of selected){
    if(item.points==null)item.minimumPoints=policy.minimumPoints;
    item.managerName=names.get(item.managerUid)??'';
    item.responsibleName=names.get(item.responsibleUid)??'';
   }
   return {items:selected,nextCursor:page.length===pageSize?page.at(-1).cursor:null};
  }
  const item=await lookup(input);
  if(!await sourceOpen(item.source))throw fiError('FI_FORBIDDEN',403);
  if(action==='actions.people'){
   if(Object.keys(input).length!==3)throw fiError('FI_INPUT_INVALID',400);
   const state=await fk.get(workflow,item.id);
   if(!canManage(access,item,state,actor.uid))throw fiError('FI_FORBIDDEN',403);
   const profiles=await people.list('users',[{field:'active',op:'EQUAL',value:true}],501);
   return {people:profiles.filter(profile=>active(profile,profile.id)&&validId(profile.id))
    .map(profile=>({uid:profile.id,name:text(profile.displayName??profile.name,160)||'Usuário sem nome cadastrado'}))
    .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))};
  }
  const {command,version,value}=input;
  const gra=item.source==='occurrencePublishedActions';
  const graAssignment=gra&&command==='ASSIGN';
  const dated=graAssignment&&value!==null&&typeof value==='object';
  if(dated&&(Object.keys(value).length!==2||!validId(value.uid)||typeof value.dueDate!=='string'||!isValidDateKey(value.dueDate)))
   throw fiError('FI_INPUT_INVALID',400);
  const fieldValue=dated?value.uid:value;
  const pointsInCents=command==='COMPLETE'&&Number.isFinite(value)?Math.round(value*100):null;
  if(Object.keys(input).length!==6||!Number.isSafeInteger(version)||version<0||
    !['MANAGER','ASSIGN','COMPLETE'].includes(command)||
    (command==='COMPLETE'?(pointsInCents===null||pointsInCents<=0||pointsInCents>100000||Math.abs(pointsInCents-value*100)>1e-6):!validId(fieldValue)))
   throw fiError('FI_INPUT_INVALID',400);
  if(command==='MANAGER'&&!access.admin)throw fiError('FI_FORBIDDEN',403);
  return fk.transaction(async tx=>{
   const state=await tx.get(workflow,item.id);
   const freshAccess=await accessFor(actor,admin);
   if(!canManage(freshAccess,item,state,actor.uid)||!await sourceOpen(item.source))throw fiError('FI_FORBIDDEN',403);
   const field={MANAGER:'managerUid',ASSIGN:'responsibleUid',COMPLETE:'points'}[command];
   const existingDeadline=state?.dueDate??item.dueDate;
   const dueDate=dated?value.dueDate:existingDeadline;
   if(graAssignment&&(typeof dueDate!=='string'||!isValidDateKey(dueDate)))throw fiError('FI_INPUT_INVALID',400);
   if(state?.[field]===fieldValue&&state.version===version+1&&(!graAssignment||existingDeadline===dueDate))return state;
   if(state?.points!=null||(state?.version??0)!==version)throw fiError('FI_ACTION_CHANGED',409);
   const timestamp=now();
   const policy=command==='COMPLETE'?await fiScoringPolicy(tx,'fi-action-minimum',timestamp):null;
   if(policy&&pointsInCents<policy.minimumPoints*100)throw fiError('FI_INPUT_INVALID',400);
   const next={...state,id:item.id,source:item.source,reference:item.reference,index:item.index,
    updatedBy:actor.uid,updatedAt:timestamp,version:version+1};
   if(command==='MANAGER'){
    if(!sourceAuthorized(await managerAccess(fc,value),item))throw fiError('FI_ACTION_MANAGER_NOT_ELIGIBLE',400);
    next.managerUid=value;
   }else if(command==='ASSIGN'){
    if(!active(await people.get('users',fieldValue),fieldValue))throw fiError('FI_ACTION_MEMBER_NOT_ELIGIBLE',400);
    next.responsibleUid=fieldValue;
    if(graAssignment)next.dueDate=dueDate;
   }else{
    const uid=state?.responsibleUid;
    if(uid===actor.uid)throw fiError('FI_ACTION_SELF_REVIEW',400);
    if(!validId(uid)||!active(await people.get('users',uid),uid))throw fiError('FI_ACTION_MEMBER_NOT_ELIGIBLE',400);
    const title='Execução de ação · '+item.label;
    const index=await prepareFinalIndex(tx,item,timestamp);
    Object.assign(next,await recordActionCredit(tx,{policy,id:item.id,uid,cents:pointsInCents,title,actorUid:actor.uid,timestamp}));
    if(index)tx.set(...indexKey,index);
    next.completedBy=actor.uid;
    next.completedAt=timestamp;
    next.points=value;
   }
   tx.set(workflow,item.id,next);
   return next;
  });
 };
}
