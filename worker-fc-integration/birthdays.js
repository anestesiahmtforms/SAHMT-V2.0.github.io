import {birthdayTime} from '../src/birthday-time.js';
import {REGISTRATION_CYCLE} from '../src/registration-domain.js';
import {isSystemOwnerEmail,isObligationBannerExempt} from '../src/system-account-exclusions.js';

const pending=new WeakMap();
const email=value=>typeof value==='string'?value.trim().toLowerCase():'';

async function buildNotice(tx,day){
 const previous=await tx.get('fcBirthdayNotices','current');
 if(previous?.day===day&&Array.isArray(previous.names))return {day,names:previous.names};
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
 const names=[];
 for(const [i,uid] of ids.entries()){
  const user=users[i],person=candidates.get(uid);
  if(user?.uid===uid&&user.active===true&&user.access===true&&email(user.email)===person.address)names.push(person.name);
 }
 names.sort((a,b)=>a.localeCompare(b,'pt-BR'));
 // Private singleton, overwritten on the next day of use. No dates of birth or identifiers.
 const notice={day,names};
 tx.set('fcBirthdayNotices','current',notice);
 return notice;
}

export async function todayBirthdays(store,now=Date.now()){
 const {day,open}=birthdayTime(now);
 if(!open)return {day,names:[],early:true};
 const prior=pending.get(store);
 if(prior?.day===day)return prior.promise;
 const promise=store.transaction(tx=>buildNotice(tx,day));
 pending.set(store,{day,promise});
 try{return await promise;}
 finally{if(pending.get(store)?.promise===promise)pending.delete(store);}
}
