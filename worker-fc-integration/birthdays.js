import {birthdayTime} from '../src/birthday-time.js';
import {REGISTRATION_CYCLE} from '../src/registration-domain.js';
import {DEFAULT_BIRTHDAY_MESSAGE,DEFAULT_BIRTHDAY_TEMPLATE,isCommunityCardTemplate,MANUAL_CARD_KINDS} from '../src/community-cards.js';
import {isSystemOwnerEmail,isObligationBannerExempt} from '../src/system-account-exclusions.js';

const stateCollection='fcBirthdayNotices',stateId='current';
const pending=new WeakMap();
const email=value=>typeof value==='string'?value.trim().toLowerCase():'';
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const validUid=value=>typeof value==='string'&&/^[-A-Za-z0-9_.@+:%]{1,128}$/.test(value);
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const cleanText=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'').trim().slice(0,max):'';
const unavailable=()=>Object.assign(Error('REGISTRATION_BIRTHDAY_UNAVAILABLE'),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE',status:403});

function whatsappNumber(value){
 const digits=String(value||'').replace(/\D/g,'');
 if(digits.startsWith('55')&&[12,13].includes(digits.length))return digits;
 return [10,11].includes(digits.length)?'55'+digits:'';
}

function birthdaySettings(state){
 const source=state?.birthdaySettings||{};
 return {
  enabled:source.enabled!==false,
  templateId:isCommunityCardTemplate(source.templateId)?source.templateId:DEFAULT_BIRTHDAY_TEMPLATE,
  message:cleanText(source.message,600)||DEFAULT_BIRTHDAY_MESSAGE,
  version:Number.isSafeInteger(source.version)&&source.version>=0?source.version:0,
  updatedAt:Number.isSafeInteger(source.updatedAt)&&source.updatedAt>0?source.updatedAt:null
 };
}

async function eligibleRoster(tx){
 const rows=await tx.birthdayCandidates(REGISTRATION_CYCLE),candidates=new Map();
 for(const row of rows){
  const address=email(row.email),name=row.answers?.fullName;
  if(!address||isSystemOwnerEmail(address)||isObligationBannerExempt(address)||!validUid(row.uid)||
     row.id!==row.uid+'_'+REGISTRATION_CYCLE||typeof name!=='string'||!name.trim()||name.length>180)continue;
  const birthDate=validDate(row.answers?.birthDate)?row.answers.birthDate:null;
  candidates.set(row.uid,{uid:row.uid,email:address,name:name.trim().replace(/\s+/g,' '),birthDate});
 }
 const ids=[...candidates.keys()],profiles=ids.length?await tx.getMany('users',ids):[];
 return ids.map((uid,index)=>{
  const person=candidates.get(uid),profile=profiles[index];
  return profile?.uid===uid&&profile.active===true&&profile.access===true&&email(profile.email)===person.email?person:null;
 }).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}

async function buildNotice(tx,day,previous){
 if(previous?.day===day&&Array.isArray(previous.names)&&Array.isArray(previous.recipients))return previous;
 const roster=await eligibleRoster(tx),ids=[];
 for(const person of roster)if(person.birthDate&&person.birthDate<=day&&person.birthDate.slice(5)===day.slice(5))ids.push(person.uid);
 const byId=new Map(roster.map(person=>[person.uid,person]));
 const recipients=ids.map(uid=>({uid,name:byId.get(uid).name,token:crypto.randomUUID()}));
 recipients.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const notice={...(previous||{}),day,names:recipients.map(person=>person.name),recipients};
 tx.set(stateCollection,stateId,notice);
 return notice;
}

function publicManualCard(state){
 const card=state?.manualCard;
 if(card?.active!==true||typeof card.id!=='string'||!Array.isArray(card.recipients)||!card.recipients.length)return null;
 return {
  id:card.id,kind:card.kind,templateId:card.templateId,title:card.title,message:card.message,
  names:card.recipients.map(person=>person.name),
  recipients:card.recipients.map(({name,token})=>({name,token}))
 };
}

function publicFeed(state,day,open){
 const settings=birthdaySettings(state),birthdayCard=open&&settings.enabled&&state?.day===day&&
  Array.isArray(state.names)&&state.names.length&&Array.isArray(state.recipients)?{
   id:`birthday-${day}-${settings.version}`,kind:'BIRTHDAY',templateId:settings.templateId,
   title:'Feliz Aniversário!',message:settings.message,names:state.names,
   recipients:state.recipients.map(({name,token})=>({name,token}))
  }:null;
 return {day,early:!open,birthdayCard,manualCard:publicManualCard(state)};
}

export async function todayCardFeed(store,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open){
  return store.readOnly(async tx=>publicFeed(await tx.get(stateCollection,stateId),day,false));
 }
 const prior=pending.get(store);
 if(prior?.day===day)return prior.promise;
 const promise=store.transaction(async tx=>{
  const previous=await tx.get(stateCollection,stateId),settings=birthdaySettings(previous);
  const state=settings.enabled?await buildNotice(tx,day,previous):previous;
  return publicFeed(state,day,true);
 });
 pending.set(store,{day,promise});
 try{return await promise;}
 finally{if(pending.get(store)?.promise===promise)pending.delete(store);}
}

// Kept as a narrow adapter for existing birthday consumers and tests.
export async function todayBirthdays(store,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open)return {day,names:[],recipients:[],early:true};
 const feed=await todayCardFeed(store,now),birthday=feed.birthdayCard;
 return {day:feed.day,names:birthday?.names||[],recipients:birthday?.recipients||[],...(feed.early?{early:true}:{})};
}

function nextBirthdayDate(birthDate,today){
 if(!validDate(birthDate))return null;
 const base=Number(today.slice(0,4));
 for(let offset=0;offset<=8;offset++){
  const candidate=`${base+offset}-${birthDate.slice(5)}`;
  if(validDate(candidate)&&candidate>=today)return candidate;
 }
 return null;
}

function adminCardSummary(card){
 if(!card||typeof card.id!=='string')return null;
 return {id:card.id,active:card.active===true,kind:card.kind,templateId:card.templateId,title:card.title,
  message:card.message,names:Array.isArray(card.recipients)?card.recipients.map(person=>person.name):[],
  issuedAt:Number.isSafeInteger(card.issuedAt)?card.issuedAt:null,closedAt:Number.isSafeInteger(card.closedAt)?card.closedAt:null};
}

export async function birthdayAdminSummary(store,now=Date.now()){
 return store.transaction(async tx=>{
  const state=await tx.get(stateCollection,stateId),roster=await eligibleRoster(tx),today=birthdayTime(now).day;
  const groups=new Map();
  for(const person of roster){
   const date=nextBirthdayDate(person.birthDate,today);
   if(!date)continue;
   const names=groups.get(date)||[];names.push(person.name);groups.set(date,names);
  }
  const upcoming=[...groups].sort(([a],[b])=>a.localeCompare(b)).slice(0,30)
   .map(([date,names])=>({date,names:names.sort((a,b)=>a.localeCompare(b,'pt-BR'))}));
  return {canEditBirthdayPhone:true,today,settings:birthdaySettings(state),upcoming,
   roster:roster.map(({uid,name})=>({uid,name})),manualCard:adminCardSummary(state?.manualCard)};
 });
}

function settingsInput(input){
 if(!input||Object.keys(input).length!==4||!Object.hasOwn(input,'expectedVersion')||!Object.hasOwn(input,'enabled')||
    !Object.hasOwn(input,'templateId')||!Object.hasOwn(input,'message')||!Number.isSafeInteger(input.expectedVersion)||
    input.expectedVersion<0||typeof input.enabled!=='boolean'||!isCommunityCardTemplate(input.templateId))fail('REGISTRATION_BIRTHDAY_INPUT_INVALID');
 const message=cleanText(input.message,600);
 if(!message||input.message.length>600)fail('REGISTRATION_BIRTHDAY_INPUT_INVALID');
 return {expectedVersion:input.expectedVersion,enabled:input.enabled,templateId:input.templateId,message};
}

export async function saveBirthdaySettings(store,input,actor,now=Date.now()){
 const value=settingsInput(input);
 return store.transaction(async tx=>{
  const state=await tx.get(stateCollection,stateId)||{},current=birthdaySettings(state);
  if(value.expectedVersion!==current.version)fail('REGISTRATION_BIRTHDAY_CONFLICT',409);
  const settings={enabled:value.enabled,templateId:value.templateId,message:value.message,version:current.version+1,
   updatedAt:now,updatedBy:actor.uid};
  tx.set(stateCollection,stateId,{...state,birthdaySettings:settings});
  return {saved:true,settings:birthdaySettings({birthdaySettings:settings})};
 });
}

function manualCardInput(input){
 const keys=['kind','templateId','title','message','honoreeUids','replaceId'];
 if(!input||Object.keys(input).length!==keys.length||keys.some(key=>!Object.hasOwn(input,key))||
    !MANUAL_CARD_KINDS.some(kind=>kind.id===input.kind)||!isCommunityCardTemplate(input.templateId)||
    !Array.isArray(input.honoreeUids)||input.honoreeUids.length<1||input.honoreeUids.length>20||
    input.honoreeUids.some(uid=>!validUid(uid))||new Set(input.honoreeUids).size!==input.honoreeUids.length||
    typeof input.replaceId!=='string'||input.replaceId.length>80)fail('REGISTRATION_BIRTHDAY_INPUT_INVALID');
 const title=cleanText(input.title,100),message=cleanText(input.message,700);
 if(!title||!message||input.title.length>100||input.message.length>700)fail('REGISTRATION_BIRTHDAY_INPUT_INVALID');
 return {...input,title,message};
}

export async function publishManualCard(store,input,actor,now=Date.now()){
 const value=manualCardInput(input);
 return store.transaction(async tx=>{
  const state=await tx.get(stateCollection,stateId)||{},current=state.manualCard;
  if((current?.id||'')!==value.replaceId)fail('REGISTRATION_BIRTHDAY_CONFLICT',409);
  const registrationIds=value.honoreeUids.map(uid=>uid+'_'+REGISTRATION_CYCLE);
  const registrations=await tx.getMany('professionalRegistrations',registrationIds);
  const profiles=await tx.getMany('users',value.honoreeUids),recipients=[];
  for(const [index,uid] of value.honoreeUids.entries()){
   const registration=registrations[index],profile=profiles[index],address=email(registration?.email),name=registration?.answers?.fullName;
   if(registration?.uid!==uid||registration.cycle!==REGISTRATION_CYCLE||
      !validUid(uid)||!address||!profile||profile.uid!==uid||profile.active!==true||profile.access!==true||email(profile.email)!==address||
      isSystemOwnerEmail(address)||isObligationBannerExempt(address)||typeof name!=='string'||!name.trim()||name.length>180)
    fail('REGISTRATION_BIRTHDAY_RECIPIENT_INVALID',422);
   recipients.push({uid,name:name.trim().replace(/\s+/g,' '),token:crypto.randomUUID()});
  }
  const manualCard={id:crypto.randomUUID(),active:true,kind:value.kind,templateId:value.templateId,title:value.title,message:value.message,
   recipients,issuedAt:now,issuedBy:actor.uid};
  tx.set(stateCollection,stateId,{...state,manualCard});
  return {published:true,manualCard:adminCardSummary(manualCard)};
 });
}

export async function closeManualCard(store,input,actor,now=Date.now()){
 if(!input||Object.keys(input).length!==1||typeof input.id!=='string'||!/^[-\w]{16,64}$/.test(input.id))fail('REGISTRATION_BIRTHDAY_INPUT_INVALID');
 return store.transaction(async tx=>{
  const state=await tx.get(stateCollection,stateId)||{},card=state.manualCard;
  if(card?.id!==input.id)fail('REGISTRATION_BIRTHDAY_CONFLICT',409);
  if(card.active===true)tx.set(stateCollection,stateId,{...state,manualCard:{...card,active:false,closedAt:now,closedBy:actor.uid}});
  return {closed:true,id:input.id};
 });
}

export async function manualCardWhatsApp(store,input,now=Date.now()){
 if(!input||Object.keys(input).length!==2||typeof input.cardId!=='string'||!/^[-\w]{16,64}$/.test(input.cardId)||
    typeof input.token!=='string'||!/^[-\w]{16,64}$/.test(input.token))throw unavailable();
 return store.readOnly(async tx=>{
  const state=await tx.get(stateCollection,stateId),card=state?.manualCard;
  if(card?.active!==true||card.id!==input.cardId||!Array.isArray(card.recipients))throw unavailable();
  const person=card.recipients.find(row=>row?.token===input.token&&validUid(row.uid));
  if(!person)throw unavailable();
  const id=person.uid+'_'+REGISTRATION_CYCLE;
  const [registration,user]=await Promise.all([
   tx.get('professionalRegistrations',id),tx.get('users',person.uid)
  ]);
  const address=email(registration?.email),name=registration?.answers?.fullName;
  if(registration?.uid!==person.uid||registration.cycle!==REGISTRATION_CYCLE||!address||
     user?.uid!==person.uid||user.active!==true||user.access!==true||email(user.email)!==address||
     typeof name!=='string'||name.trim()!==person.name)throw unavailable();
  return {cardId:card.id,name:person.name,phone:whatsappNumber(registration.answers?.phone)};
 });
}

export async function birthdayContact(store,input,actor,save=false,now=Date.now()){
 const {uid,phone,expectedVersion}=input;
 if(!validUid(uid)||Object.keys(input).length!==(save?3:1)||
    (save&&(!Number.isSafeInteger(expectedVersion)||expectedVersion<0||typeof phone!=='string'||
     (phone!==''&&(!/^\+?[0-9 ().-]{10,24}$/.test(phone)||!/^55[1-9]\d9\d{8}$/.test(whatsappNumber(phone)))))))
  fail('REGISTRATION_INVALID_PHONE',422);
 return store.transaction(async tx=>{
  const [user,record,state]=await Promise.all([tx.get('users',uid),
   tx.get('professionalRegistrations',uid+'_'+REGISTRATION_CYCLE),tx.get(stateCollection,stateId)]);
  if(!user?.active||!user.access||user.uid!==uid||record?.uid!==uid||record.cycle!==REGISTRATION_CYCLE||
     !email(user.email)||email(user.email)!==email(record.email)||!validDate(record.answers?.birthDate)||
     isSystemOwnerEmail(user.email)||isObligationBannerExempt(user.email))throw unavailable();
  const key='user_'+uid,contacts=state?.birthdayContacts||{},entry=contacts[key];
  const version=entry?.version||0;
  let override=entry?.phone||'';
  if(save){
   if(version!==expectedVersion)fail('REGISTRATION_BIRTHDAY_CONFLICT',409);
   override=whatsappNumber(phone);
   tx.set(stateCollection,stateId,{...state,birthdayContacts:{...contacts,
    [key]:{phone:override,version:version+1,updatedBy:actor.uid,updatedAt:now}}});
  }
  return {uid,version:save?version+1:version,custom:Boolean(override),phone:override||whatsappNumber(record.answers.phone)};
 });
}

export async function birthdayWhatsApp(store,token,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open||typeof token!=='string'||!/^[-\w]{16,64}$/.test(token))throw unavailable();
 return store.readOnly(async tx=>{
  const notice=await tx.get(stateCollection,stateId);
  if(notice?.day!==day||!Array.isArray(notice.recipients))throw unavailable();
  const person=notice.recipients.find(row=>row?.token===token&&typeof row.uid==='string');
  if(!person||!validUid(person.uid))throw unavailable();
  const id=person.uid+'_'+REGISTRATION_CYCLE;
  const [registration,user]=await Promise.all([
   tx.get('professionalRegistrations',id),tx.get('users',person.uid)
  ]);
  const address=email(registration?.email);
  const birth=registration?.answers?.birthDate;
  const name=registration?.answers?.fullName;
  if(registration?.uid!==person.uid||registration.cycle!==REGISTRATION_CYCLE||
     user?.uid!==person.uid||user.active!==true||user.access!==true||!address||email(user.email)!==address||
     !validDate(birth)||birth.slice(5)!==day.slice(5)||birth>day||
     typeof name!=='string'||name.trim()!==person.name)throw unavailable();
  const custom=notice.birthdayContacts?.['user_'+person.uid]?.phone;
  return {day,name:person.name,phone:whatsappNumber(custom||registration.answers?.phone)};
 });
}
