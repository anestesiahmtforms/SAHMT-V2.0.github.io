import {createVaccinationService} from '../worker-training/vaccination-service.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey,institutionalGroup,registrationMailboxAllowed} from '../src/institutional-group.js';
import {createVaccinationProofService} from './vaccination-proofs.js';
import {SURVEY_ACTIVITIES} from '../communication/obligations.js';
import {VACCINATION_YEARS,vaccinationCatalogYear,validateVaccinationInput,isVaccinationAdmin} from '../src/vaccination-domain.js';
import {awardUpdatedVaccinations} from './vaccination-performance.js';
import {formatDisplayDateTime} from '../src/date-format.js';

const folder = 'consultas/biosseguranca/vacinacao';
const actions=new Set(['OBLIGATION_CATALOG','OBLIGATION_ELIGIBILITY','OBLIGATION_STATUS','ADMIN_PARTICIPATION']);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const emailKey=value=>typeof value==='string'&&/^\S+@\S+\.\S+$/.test(value.trim())&&value.length<=254?value.trim().toLowerCase():null;
const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_.@+:%-]{1,128}$/.test(uid)&&uid!=='.'&&uid!=='..';
const fail = (code,status=403) => { throw Object.assign(Error(code),{code,status}); };

export function createFeBiosafetyService({store,obligationAdminStore=null,checkFolder,now=Date.now}) {
  const active=(profile,uid,email)=>profile?.active===true&&profile.access===true&&profile.uid===uid&&emailKey(profile.email)===email;
  function verifiedEmail(identity){
    const email=emailKey(identity?.email);
    if(identity?.provider!=='google.com'||identity.emailVerified!==true||!validUid(identity.uid)||!email)fail('VAC_UNAUTHENTICATED',401);
    return email;
  }
  async function checkMember(tx,identity,profile,adminOnly=false){
    const email=verifiedEmail(identity);
    if(!active(profile,identity.uid,email))fail('VAC_FORBIDDEN');
    const assignment=await tx.get('userCategories',await institutionalAssignmentKey(email));
    const group=assignedInstitutionalGroup(assignment,{uid:identity.uid,email});
    if(!group||(group!=='team'&&(adminOnly||!registrationMailboxAllowed(email,null))))fail('VAC_FORBIDDEN');
    return group;
  }
  async function vaccinationAccess(tx,identity,profile,adminOnly){
    const group=await checkMember(tx,identity,profile,adminOnly);
    if(group!=='team'||!isVaccinationAdmin(profile))await checkFolder(folder,tx);
    return profile;
  }
  async function folderAvailable(tx){
    try{await checkFolder(folder,tx);return true;}
    catch(error){if(error.code==='VAC_FOLDER_DISABLED'||error.code==='FOLDER_DISABLED')return false;throw error;}
  }
  function vaccinationCompletion(record,uid,year,email){
    if(!record||record.uid!==uid||record.year!==year||(Object.hasOwn(record,'email')&&emailKey(record.email)!==email)||
       !Number.isSafeInteger(record.version)||record.version<1)return {completed:false};
    try{
      validateVaccinationInput({year,awareness:record.awareness,truth:record.truth,states:record.states,declaration:record.declaration,expectedVersion:record.version});
    }catch{return {completed:false};}
    return {completed:true,...(Number.isSafeInteger(record.createdAt)&&record.createdAt>0?{completedAt:record.createdAt}:{})};
  }
  async function completion(tx,uid,year,email){
    return vaccinationCompletion(await tx.get('occupationalVaccinations',uid+'_'+year),uid,year,email);
  }
  async function obligations(action,input,identity){
    const email=verifiedEmail(identity),catalog=action==='OBLIGATION_CATALOG',eligibility=action==='OBLIGATION_ELIGIBILITY';
    const participation=action==='ADMIN_PARTICIPATION';
    const year=Number(input.cycle);
    if(!exact(input,catalog?[]:eligibility?['survey','cycle','recipients']:['survey','cycle'])||
      !catalog&&(input.survey!=='vaccination'||input.cycle!==String(year)||!VACCINATION_YEARS.includes(year))||
      eligibility&&(!Array.isArray(input.recipients)||input.recipients.length>8||
        input.recipients.some(r=>!exact(r,['uid','email'])||!validUid(r.uid)||!emailKey(r.email))||
        new Set(input.recipients.map(r=>r.uid)).size!==input.recipients.length))fail('VAC_INVALID_INPUT',400);
    const administrative=catalog||eligibility||participation;
    const confirmAdmin=profile=>{
      if(!active(profile,identity.uid,email)||!isVaccinationAdmin(profile))fail('VAC_FORBIDDEN');
    };
    const authorizeAdmin=async tx=>confirmAdmin(await (obligationAdminStore||tx).get('users',identity.uid));
    if(participation){
      await authorizeAdmin(store);
      const filters=[{field:'year',op:'EQUAL',value:year}];
      const [records,proofs]=await Promise.all([
        store.listWithCreateTime('occupationalVaccinations',filters,1000),
        store.list('feVaccinationProofs',filters,1000).catch(()=>null)
      ]);
      const completions=records.flatMap(({id,record,createdAt})=>{
        const savedEmail=emailKey(record.email);
        if(!validUid(record.uid)||id!==record.uid+'_'+year||Object.hasOwn(record,'email')&&!savedEmail)return [];
        const result=vaccinationCompletion(record,record.uid,year,savedEmail);
        return result.completed?[{uid:record.uid,savedEmail,date:formatDisplayDateTime(result.completedAt??createdAt,{seconds:true})||null}]:[];
      });
      const uploaded=new Map();
      for(const proof of proofs||[]){
       const address=emailKey(proof.email);
       if(!address||!validUid(proof.uid)||proof.year!==year||proof.id!==proof.uid+'_'+proof.requestId||
          !Number.isSafeInteger(proof.parts)||proof.parts<1||!Number.isSafeInteger(proof.uploadedAt)||proof.uploadedAt<1)continue;
       if(!uploaded.has(proof.uid))uploaded.set(proof.uid,new Set());
       uploaded.get(proof.uid).add(address);
      }
      const pendingDocumentUids=proofs?completions.filter(({uid,savedEmail})=>
       !uploaded.has(uid)||savedEmail&&!uploaded.get(uid).has(savedEmail)).map(({uid})=>uid):null;
      await authorizeAdmin(store);
      return {cycle:input.cycle,completedUids:completions.map(({uid})=>uid),
       completionDates:Object.fromEntries(completions.map(({uid,date})=>[uid,date])),pendingDocumentUids};
    }
    if(administrative&&obligationAdminStore)await authorizeAdmin(store);
    return store.transaction(async tx=>{
      if(administrative){
        if(!obligationAdminStore)await authorizeAdmin(tx);
      }else{
        await checkMember(tx,identity,await tx.get('users',identity.uid));
        const result=await completion(tx,identity.uid,year,email);
        if(result.completed)return result;
        return await folderAvailable(tx)?result:{...result,unavailable:true,reason:'VAC_FOLDER_DISABLED'};
      }
      const available=await folderAvailable(tx);
      if(catalog){
        const current=vaccinationCatalogYear(now());
        return {items:available&&current?[{kind:'SURVEY',id:'vaccination',title:SURVEY_ACTIVITIES.vaccination,cycle:String(current)}]:[]};
      }
      const eligibleUids=[],excluded=[];
      for(const person of input.recipients){
        let reason=available?null:'VAC_FOLDER_DISABLED';
        if(available){
          const address=emailKey(person.email),assignment=await tx.get('userCategories',await institutionalAssignmentKey(address));
          const uid=assignment?.uid;
          const group=assignedInstitutionalGroup(assignment,{uid,email:address});
          if(!validUid(uid)||!group||group!=='team'&&!registrationMailboxAllowed(address,null)||
             !active(await tx.get('users',uid),uid,address))reason='VAC_FORBIDDEN';
          else if((await completion(tx,uid,year,address)).completed)reason='ALREADY_COMPLETED';
        }
        if(reason)excluded.push({uid:person.uid,reason});else eligibleUids.push(person.uid);
      }
      return {eligibleUids,excluded};
    });
  }
  const vaccination = createVaccinationService({
    store,now,authorizeAccess:vaccinationAccess,
    eligibleParticipant:profile=>profile.active===true&&profile.access===true&&institutionalGroup(profile.memberCategories)==='team',
    onSaved:(tx,record,previous)=>record.category==='Equipe'?awardUpdatedVaccinations(tx,record,previous):undefined
  });
  const documents = createVaccinationProofService({
    store,now,authorize:async(tx,identity,adminOnly)=>vaccinationAccess(tx,identity,await tx.get('users',identity.uid),adminOnly)
  });
  const services = {vaccination,documents};
  return {
    async execute(action,input,identity) {
      if(input?.kind==='dosimetry')fail('DOSIMETRY_MOVED_TO_FK',410);
      if (!input || !Object.hasOwn(services,input.kind) || Object.keys(input).length!==2 ||
          !input.payload || typeof input.payload!=='object' || Array.isArray(input.payload)) fail('VAC_INVALID_INPUT',400);
      if(input.kind==='vaccination'&&actions.has(action))return obligations(action,input.payload,identity);
      return services[input.kind].execute(action,input.payload,identity);
    }
  };
}
