import {birthdayTime} from '../src/birthday-time.js';
import {REGISTRATION_CYCLE} from '../src/registration-domain.js';
import {isSystemOwnerEmail,isObligationBannerExempt} from '../src/system-account-exclusions.js';

const pending=new WeakMap();
const email=value=>typeof value==='string'?value.trim().toLowerCase():'';
const unavailable=()=>Object.assign(Error('REGISTRATION_BIRTHDAY_UNAVAILABLE'),{code:'REGISTRATION_BIRTHDAY_UNAVAILABLE',status:403});
function whatsappNumber(value){
 const digits=String(value||'').replace(/\D/g,'');
 if(digits.startsWith('55')&&[12,13].includes(digits.length))return digits;
 return [10,11].includes(digits.length)?'55'+digits:'';
}

async function buildNotice(tx,day){
 const previous=await tx.get('fcBirthdayNotices','current');
 if(previous?.day===day&&Array.isArray(previous.names)&&Array.isArray(previous.recipients))return previous;
 const rows=await tx.birthdayCandidates(REGISTRATION_CYCLE);
 const candidates=new Map();
 for(const row of rows){
  const birth=row.answers?.birthDate,name=row.answers?.fullName,address=email(row.email);
  if(!address||isSystemOwnerEmail(address)||isObligationBannerExempt(address)||
     !/^[\w.@+:%-]{1,128}$/.test(row.uid||'')||row.id!==row.uid+'_'+REGISTRATION_CYCLE||
     typeof name!=='string'||!name.trim()||name.length>180||
     typeof birth!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(birth)||birth>day||
     birth.slice(5)!==day.slice(5)||!Number.isFinite(Date.parse(birth))||
     new Date(birth).toISOString().slice(0,10)!==birth)continue;
  candidates.set(row.uid,{address,name:name.trim().replace(/\s+/g,' ')});
 }
 const ids=[...candidates.keys()];
 const users=ids.length?await tx.getMany('users',ids):[];
 const recipients=[];
 for(const [i,uid] of ids.entries()){
  const user=users[i],person=candidates.get(uid);
  if(user?.uid===uid&&user.active===true&&user.access===true&&email(user.email)===person.address)
   recipients.push({uid,name:person.name,token:crypto.randomUUID()});
 }
 recipients.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const notice={day,names:recipients.map(person=>person.name),recipients};
 tx.set('fcBirthdayNotices','current',notice);
 return notice;
}

export async function todayBirthdays(store,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open)return {day,names:[],recipients:[],early:true};
 const prior=pending.get(store);
 if(prior?.day===day)return prior.promise;
 const promise=store.transaction(tx=>buildNotice(tx,day).then(notice=>({
  day:notice.day,names:notice.names,
  recipients:notice.recipients.map(({name,token})=>({name,token}))
 })));
 pending.set(store,{day,promise});
 try{return await promise;}
 finally{if(pending.get(store)?.promise===promise)pending.delete(store);}
}

export async function birthdayWhatsApp(store,token,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open||typeof token!=='string'||!/^[-\w]{16,64}$/.test(token))throw unavailable();
 return store.readOnly(async tx=>{
  const notice=await tx.get('fcBirthdayNotices','current');
  if(notice?.day!==day||!Array.isArray(notice.recipients))throw unavailable();
  const person=notice.recipients.find(row=>row?.token===token&&typeof row.uid==='string');
  if(!person||!/^[-\w.@+:%]{1,128}$/.test(person.uid))throw unavailable();
  const id=person.uid+'_'+REGISTRATION_CYCLE;
  const [registration,user]=await Promise.all([
   tx.get('professionalRegistrations',id),tx.get('users',person.uid)
  ]);
  const address=email(registration?.email);
  const birth=registration?.answers?.birthDate;
  const name=registration?.answers?.fullName;
  if(registration?.uid!==person.uid||registration.cycle!==REGISTRATION_CYCLE||
     user?.uid!==person.uid||user.active!==true||user.access!==true||!address||email(user.email)!==address||
     typeof birth!=='string'||birth.slice(5)!==day.slice(5)||birth>day||
     typeof name!=='string'||name.trim()!==person.name)throw unavailable();
  return {day,name:person.name,phone:whatsappNumber(registration.answers?.phone)};
 });
}
