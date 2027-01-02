import {professionalRecordFields,validateProfessionalAnswers,legacyProfessionalAnswers,professionalSchemaVersion,REGISTRATION_CYCLE} from '../src/registration-domain.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey,registrationMailboxAllowed,researchGroup} from '../src/institutional-group.js';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {SURVEY_ACTIVITIES,registrationConvocationAffiliation,registrationConvocationScope} from '../communication/obligations.js';
import {formatDisplayDateTime} from '../src/date-format.js';
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validUid=uid=>typeof uid==='string'&&/^[-A-Za-z0-9_.@+:%]{1,128}$/.test(uid);
const registrationActivity=Object.freeze({kind:'SURVEY',id:'professional',title:SURVEY_ACTIVITIES.professional,cycle:REGISTRATION_CYCLE});
export const registrationAdmin=p=>p?.role==='administrador_app'||p?.permissions?.admin===true;
const linkedProfile=(profile,{uid,email})=>Boolean(profile&&profile.uid===uid&&profile.email?.trim().toLowerCase()===email.trim().toLowerCase()&&profile.active===true&&profile.access===true);
const canSaveRegistration=(profile,affiliation,email,convokedGroup=null)=>Boolean(researchGroup(affiliation))&&
 (affiliation==='team'||affiliation==='substitute'||affiliation==='resident'||registrationAdmin(profile))&&
 (!convokedGroup||affiliation===convokedGroup||affiliation==='team')&&registrationMailboxAllowed(email,affiliation);
export async function registrationActor(store,identity,{admin=false,team=false}={}){
 if(!identity?.uid||!/^[-A-Za-z0-9_.@+:%]{1,128}$/.test(identity.uid)||identity.provider!=='google.com'||identity.emailVerified!==true||!/^\S+@\S+\.\S+$/.test(identity.email||''))fail('REGISTRATION_UNAUTHENTICATED',401);
 const p=await store.get('users',identity.uid);if(!linkedProfile(p,identity)||admin&&!registrationAdmin(p))fail('REGISTRATION_FORBIDDEN',403);
 if(team&&!registrationAdmin(p)){const assignment=await store.get('userCategories',await institutionalAssignmentKey(identity.email));if(assignedInstitutionalGroup(assignment,identity)!=='team')fail('REGISTRATION_FORBIDDEN',403);}
 return p;
}

async function registrationAvailable(store,checkAvailability) {
 const policy=await store.get('runtimePolicy','folders');
 if(policy===null)return true; // Same policy as the existing professional registration route.
 try {if(checkAvailability)await checkAvailability(policy);else assertFolderReadable(policy,'consultas/cadastro-profissional');return true;}
 catch(error){if(error.code==='FOLDER_DISABLED')return false;throw error;}
}

async function ownRegistrationComplete(store,{uid,email}) {
 const record=await store.get('professionalRegistrations',uid+'_'+REGISTRATION_CYCLE);
 if(!record)return null;
 if(record.uid!==uid||record.email!==email.toLowerCase()||record.cycle!==REGISTRATION_CYCLE||
    !Number.isSafeInteger(record.version)||record.version<1||record.truth!==true)fail('REGISTRATION_UNAVAILABLE',503);
 return {completed:true,...(Number.isSafeInteger(record.createdAt)&&record.createdAt>0?{completedAt:record.createdAt}:{})};
}

export const professionalObligationActions=new Set(['OBLIGATION_CATALOG','OBLIGATION_ELIGIBILITY','OBLIGATION_STATUS']);

async function registrationObligation(store,action,input,identity,checkAvailability) {
 const catalog=action==='OBLIGATION_CATALOG',eligibility=action==='OBLIGATION_ELIGIBILITY';
 const convokedGroup=catalog?null:registrationConvocationAffiliation(input);
 if(!exact(input,catalog?[]:['survey','cycle',...(eligibility?['recipients']:[]),...Object.keys(registrationConvocationScope(convokedGroup))])||
    !catalog&&(input.survey!==registrationActivity.id||input.cycle!==registrationActivity.cycle))fail('REGISTRATION_INVALID_INPUT');
 if(eligibility&&(!Array.isArray(input.recipients)||input.recipients.length>8||
    input.recipients.some(person=>!exact(person,['uid','email'])||!validUid(person.uid)||
      typeof person.email!=='string'||person.email.length>254||!/^\S+@\S+\.\S+$/.test(person.email.trim()))||
    new Set(input.recipients.map(person=>person.uid)).size!==input.recipients.length))fail('REGISTRATION_INVALID_INPUT');
 return store.transaction(async tx=>{
  const profile=await registrationActor(tx,identity,{admin:catalog||eligibility});
  if(catalog)return {items:await registrationAvailable(tx,checkAvailability)?[registrationActivity]:[]};
  if(!eligibility){
   const completion=await ownRegistrationComplete(tx,identity);
   if(completion)return completion;
   const assignment=await tx.get('userCategories',await institutionalAssignmentKey(identity.email));
   if(!canSaveRegistration(profile,assignedInstitutionalGroup(assignment,identity),identity.email,convokedGroup))
    return {completed:false,unavailable:true,reason:'REGISTRATION_FORBIDDEN'};
   if(!await registrationAvailable(tx,checkAvailability))return {completed:false,unavailable:true,reason:'REGISTRATION_FOLDER_DISABLED'};
   return {completed:false};
  }
  const available=await registrationAvailable(tx,checkAvailability),eligibleUids=[],excluded=[];
  for(const recipient of input.recipients){
   const email=recipient.email.trim().toLowerCase();
   const assignment=available?await tx.get('userCategories',await institutionalAssignmentKey(email)):null;
   const uid=assignment?.uid;
   const member=validUid(uid)?await tx.get('users',uid):null;
   if(available&&linkedProfile(member,{uid,email})&&canSaveRegistration(member,assignedInstitutionalGroup(assignment,{uid,email}),email,convokedGroup))
    eligibleUids.push(recipient.uid);
   else excluded.push({uid:recipient.uid,reason:available?'REGISTRATION_FORBIDDEN':'REGISTRATION_FOLDER_DISABLED'});
  }
  return {eligibleUids,excluded};
 });
}
export function createProfessionalRegistrationService({store,drive,verifyInvitation,checkAvailability,now=Date.now}={}){
 return {async execute(action,input,identity){
  if(professionalObligationActions.has(action))return registrationObligation(store,action,input,identity,checkAvailability);
  const profile=await registrationActor(store,identity);const ownId=identity.uid+'_'+REGISTRATION_CYCLE;
  if(action==='LIST'){
   const includeDocuments=input?.includeDocumentStatus===true;
   if(!exact(input,includeDocuments?['includeDocumentStatus']:[]))fail('REGISTRATION_INVALID_INPUT');
   await registrationActor(store,identity,{admin:true});
   const [rows,attachments]=await Promise.all([
    store.list('professionalRegistrations',[{field:'cycle',op:'EQUAL',value:REGISTRATION_CYCLE}],1000),
    includeDocuments?Promise.all([store.list('professionalRegistrationFiles',[{field:'status',op:'EQUAL',value:'STORED'}],1000),
     store.list('userCategories',[],1000)]).catch(()=>null):null
   ]);
   const output=rows.map(r=>includeDocuments
    ?{uid:r.uid,email:r.email,group:r.group,completedAt:Number.isSafeInteger(r.createdAt)&&r.createdAt>0
     ?formatDisplayDateTime(r.createdAt,{seconds:true})||null:null}
    :{uid:r.uid,email:r.email,fullName:r.answers?.fullName||'',group:r.group,version:r.version,updatedAt:r.updatedAt});
   if(attachments){
    const [files,assignments]=attachments;
    const categories=new Map(assignments.map(row=>[row.id,row]));
    const documented=new Set(files.filter(file=>file.status==='STORED').map(file=>JSON.stringify([file.uid,file.email])));
    await Promise.all(output.map(async row=>{
     if(!validUid(row.uid)||typeof row.email!=='string'||row.group!=='team')return;
     const email=row.email.trim().toLowerCase(),assignment=categories.get(await institutionalAssignmentKey(email));
     if(assignedInstitutionalGroup(assignment,{uid:row.uid,email})==='team')
      row.documentsPending=!documented.has(JSON.stringify([row.uid,email]));
    }));
   }
   await registrationActor(store,identity,{admin:true});
   return includeDocuments?{cycle:REGISTRATION_CYCLE,rows:output.map(({group,...row})=>row)}:{rows:output};
  }
  if(action==='ADMIN_SAVE'){
   if(!exact(input,['uid','expectedVersion','changes'])||!validUid(input.uid)||input.uid===identity.uid||
      !Number.isSafeInteger(input.expectedVersion)||!input.changes||typeof input.changes!=='object'||
      Array.isArray(input.changes)||!Object.keys(input.changes).length)fail('REGISTRATION_INVALID_INPUT');
   return store.transaction(async tx=>{
    await registrationActor(tx,identity,{admin:true});
    const id=input.uid+'_'+REGISTRATION_CYCLE;
    const record=await tx.get('professionalRegistrations',id),target=await tx.get('users',input.uid);
    if(!record?.answers||record.uid!==input.uid||record.cycle!==REGISTRATION_CYCLE||
       !linkedProfile(target,record))fail('REGISTRATION_FORBIDDEN',403);
    if(record.version!==input.expectedVersion)fail('REGISTRATION_VERSION_CONFLICT',409);
    const compact=record.formVariant==='resident',fields=professionalRecordFields(record.answers,compact);
    const changed=Object.keys(input.changes);
    if(changed.some(key=>!fields.some(field=>field.id===key)))fail('REGISTRATION_INVALID_INPUT');
    const proposed={...record.answers,...input.changes};
    if(professionalRecordFields(proposed,compact)!==fields)fail('REGISTRATION_SCHEMA_CHANGED',409);
    const valid=validateProfessionalAnswers(proposed,{compact}),answers={...record.answers};
    for(const key of changed)answers[key]=valid[key];
    if(changed.includes('outsideWork'))answers.outsideWorkDetails=valid.outsideWorkDetails;
    const saved={...record,answers,version:record.version+1,updatedAt:now(),lastAdminEdit:{uid:identity.uid,at:now(),fields:changed}};
    tx.set('professionalRegistrations',id,saved);
    return {record:saved};
   });
  }
  if(action==='DETAIL'){
   if(!exact(input,['uid'])||!/^[-A-Za-z0-9_.@+:%]{1,128}$/.test(input.uid))fail('REGISTRATION_INVALID_INPUT');await registrationActor(store,identity,{admin:true});const record=await store.get('professionalRegistrations',input.uid+'_'+REGISTRATION_CYCLE);if(record&&(record.uid!==input.uid||record.cycle!==REGISTRATION_CYCLE))fail('REGISTRATION_UNAVAILABLE',503);await registrationActor(store,identity,{admin:true});return {record,canAdminEdit:true};
  }
  const hasInvitation=Boolean(input&&Object.hasOwn(input,'invitation'));
  const fields=action==='BOOTSTRAP'?[]:['expectedVersion','answers','truth'];
  if(!['BOOTSTRAP','SAVE'].includes(action)||!exact(input,[...fields,...(hasInvitation?['invitation']:[])]))fail('REGISTRATION_INVALID_INPUT');
  if(action==='SAVE'&&(input.truth!==true||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0))fail('REGISTRATION_INVALID_INPUT');
  const invitationGroup=hasInvitation?await verifyInvitation?.(input.invitation,{survey:registrationActivity.id,cycle:REGISTRATION_CYCLE,email:identity.email}):null;
  if(hasInvitation&&!invitationGroup)fail('REGISTRATION_FORBIDDEN',403);
  const result=await store.transaction(async tx=>{
   const current=await registrationActor(tx,identity),assignment=await tx.get('userCategories',await institutionalAssignmentKey(identity.email)),affiliation=assignedInstitutionalGroup(assignment,identity),group=researchGroup(affiliation),record=await tx.get('professionalRegistrations',ownId);
   if(invitationGroup&&affiliation!==invitationGroup&&affiliation!=='team')fail('REGISTRATION_FORBIDDEN',403);
   const compact=affiliation==='resident';
   const mailboxAllowed=registrationMailboxAllowed(identity.email,affiliation);
   const limitedRegistration=(affiliation==='substitute'||compact)&&mailboxAllowed;
   if(affiliation!=='team'&&!registrationAdmin(current)&&!limitedRegistration)fail('REGISTRATION_FORBIDDEN',403);
   if(record&&(record.uid!==identity.uid||record.email!==identity.email.toLowerCase()||record.cycle!==REGISTRATION_CYCLE||!Number.isSafeInteger(record.version)))fail('REGISTRATION_UNAVAILABLE',503);
   if(action==='BOOTSTRAP')return {record,isAdmin:registrationAdmin(current),profile:{email:identity.email.toLowerCase(),displayName:current.displayName||current.name||'',group},
    ...(limitedRegistration?{invitationOnly:true}:{}),...(compact?{formVariant:'resident'}:{})};
   if(limitedRegistration&&record)fail('REGISTRATION_VERSION_CONFLICT',409);
   if(!group||!mailboxAllowed)fail('REGISTRATION_GROUP_UNAVAILABLE',422);
   if((record?.version||0)!==input.expectedVersion)fail('REGISTRATION_VERSION_CONFLICT',409);
   const answers=validateProfessionalAnswers(input.answers,{compact});
   const schemaVersion=compact?4:professionalSchemaVersion(answers);
   if(record?.schemaVersion>schemaVersion)fail('REGISTRATION_SCHEMA_CHANGED',409);
   const legacyAnswers={...record?.legacyAnswers,...(record?.schemaVersion<schemaVersion?legacyProfessionalAnswers(record.answers):{})};
   const saved={schemaVersion,cycle:REGISTRATION_CYCLE,uid:identity.uid,email:identity.email.toLowerCase(),group,answers,
    ...(Object.keys(legacyAnswers).length?{legacyAnswers}:{}),
    ...(compact?{formVariant:'resident'}:{}),truth:true,version:input.expectedVersion+1,createdAt:record?.createdAt||now(),updatedAt:now()};
   if(record)tx.set('professionalRegistrations',ownId,saved);else tx.create('professionalRegistrations',ownId,saved);return {record:saved};
  });
  if(action==='BOOTSTRAP')result.drive=await drive?.status(identity)||{connected:false,canConnect:registrationAdmin(profile)};
  return result;
 }};
}
