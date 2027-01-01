import {createHash} from 'node:crypto';
import {boundedJson,fail,FA_PROJECT,DOMAIN_PROJECTS} from '../worker-operational-domain/identity.js';
import {decodeFields,encodeFields} from '../worker-training/firestore.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey} from '../src/institutional-group.js';
import {isValidDateKey,localDateKey,shiftDateKey} from '../src/schedule-date.js';

const root='projects/'+DOMAIN_PROJECTS.FJ+'/databases/(default)/documents';
const api='https://firestore.googleapis.com/v1/';
const kinds=['personal','public','management'];
const deny=()=>{throw fail('DOMAIN_FORBIDDEN',403)};
const invalid=()=>{throw fail('DOMAIN_INPUT_INVALID',400)};
const sigla=s=>typeof s==='string'&&/^(?:[A-Z]{2}|L2)$/.test(s);
export function reminderView(notes,actor,management,admin=false){
 return notes.filter(n=>admin||n.scope==='public'||(n.scope==='personal'&&n.uid===actor.uid)||
  (n.scope==='management'&&management)).map(({sigla,scope,text,at,uid,id,pending})=>({sigla,scope,text,at,pending:pending===true,...(uid===actor.uid?{id}:{})}));
}
export async function scheduleReminders(args){
 let stage='INPUT';
 try{return await execute(args,key=>{stage=key});}
 catch(error){if(error.code)throw error;throw fail('DOMAIN_REMINDER_'+stage);}
}
async function execute({actor,profile,sourceHeaders,body,env,service,fetchImpl},stage){
 const {date,action,own,scope,text,id}=body;
 const recent=action==='recent',alerts=action==='alerts';
 const fields=alerts?['date','action','cursor']:recent?['date','action','cursor','includeFuture']:action==='read'?['date','action','own']:action==='save'?['date','action','own','scope','text','id','pending']:
  action==='status'?['date','action','own','id','pending']:
  action==='remove'?['date','action','own','id']:null;
 if(!fields||Object.keys(body).some(k=>!fields.includes(k))||typeof date!=='string'||!isValidDateKey(date)||
    (own!==undefined&&!sigla(own)))invalid();
 const write=!alerts&&!recent&&action!=='read';
 if(write&&(!sigla(own)||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)))invalid();
 if((action==='status'||body.pending!==undefined)&&typeof body.pending!=='boolean')invalid();
 if(action==='save'&&(!kinds.includes(scope)||typeof text!=='string'||!text.trim()||text.length>600))invalid();
 const perms=profile.permissions||{},admin=profile.role==='administrador_app'||perms.admin===true;
 stage('MANAGER');const manager=actor.emailVerified===true&&String(env.FJ_REMINDER_MANAGERS||'').split(',').includes(
  createHash('sha256').update(JSON.stringify([actor.uid,actor.email])).digest('hex'));
 if(!(admin||manager||perms.scheduleRead===true||perms.scheduleWrite===true||perms.eventsRead===true||perms.eventsWrite===true||perms.checklistSign===true))deny();
 stage('TOKEN');const headers={Authorization:'Bearer '+await service.accessToken(),'Content-Type':'application/json'};
 async function post(method,payload){
  const res=await fetchImpl(api+root+':'+method,{method:'POST',headers,body:JSON.stringify(payload),redirect:'manual',signal:AbortSignal.timeout(12000)});
  if(!res.ok){await res.body?.cancel();throw fail(res.status===409||res.status===400?'DOMAIN_REMINDER_CHANGED':'DOMAIN_STORE_UNAVAILABLE',res.status===409||res.status===400?409:503)}
  return boundedJson(res,method==='runQuery'?12000000:800000);
 }
 const path=root+'/scheduleReminders/'+date,policyPath=root+'/runtimePolicy/folders',contactPath=root+'/contacts/'+own;
 const documents=recent||alerts?[policyPath]:[path,policyPath,...(own?[contactPath]:[])];
 stage('READ');const rows=await post('batchGet',{documents});
 stage('MAP');const docs=new Map(rows.map(r=>[r.found?.name||r.missing,r.found||null]));
 if(!documents.every(k=>docs.has(k)))throw fail('DOMAIN_STORE_UNAVAILABLE');
 const data=k=>decodeFields(docs.get(k)?.fields||{});
 stage('POLICY');const policy=data(policyPath);
 if(!admin&&docs.get(policyPath)&&(policy.schemaVersion!==1||!Array.isArray(policy.disabled)||
    policy.disabled.some(k=>k==='operacao'||k==='operacao/escala')))deny();
 if(alerts){
  if(date!==localDateKey())invalid();
  const cursor=body.cursor;
  if(cursor!==undefined&&(typeof cursor!=='string'||!isValidDateKey(cursor)||cursor>=date))invalid();
  stage('ALERTS');
  const prefix=root+'/scheduleReminders/',through=shiftDateKey(date,3),limit=8;
  // Only unresolved days have pendingDate. A date uniquely identifies a day document.
  async function range(fieldPath,start,end,before,cap){
   const bound=(d,before)=>({values:[fieldPath==='__name__'?{referenceValue:prefix+d}:{stringValue:d}],before});
   const rows=await post('runQuery',{structuredQuery:{
    from:[{collectionId:'scheduleReminders'}],orderBy:[{field:{fieldPath},direction:'ASCENDING'}],
    ...(start?{startAt:bound(start,fieldPath==='__name__')}:{}),endAt:bound(end,before),limit:cap
   }});
   return rows.filter(r=>r.document).map(r=>r.document);
  }
  const [windowDays,overdue]=await Promise.all([
   cursor?[]:range('__name__',date,through,false,4),
   range('pendingDate',cursor,date,true,limit)
  ]);
  const notes=[];
  for(const doc of [...windowDays,...overdue]){
   const d=doc.name.slice(prefix.length),data=decodeFields(doc.fields);
   if(!doc.name.startsWith(prefix)||!isValidDateKey(d)||!Array.isArray(data.notes)||d>through||
      (cursor&&d<=cursor)||(d<date&&data.pendingDate!==d))throw fail('DOMAIN_STORE_UNAVAILABLE');
   for(const note of reminderView(data.notes,actor,manager,admin)){
    if(d>=date||note.pending)notes.push({...note,date:d});
   }
  }
  return {date,through,notes,next:overdue.length===limit?overdue.at(-1).name.slice(prefix.length):null};
 }
 if(recent){
  const today=localDateKey();
  if(date!==today)invalid();
  if(body.includeFuture!==undefined&&typeof body.includeFuture!=='boolean')invalid();
  function offset(months){
   const target=new Date(today+'T12:00:00Z'),day=target.getUTCDate();
   target.setUTCMonth(target.getUTCMonth()+months,1);
   const last=new Date(target);
   last.setUTCMonth(target.getUTCMonth()+1,0);
   target.setUTCDate(Math.min(day,last.getUTCDate()));
   return target.toISOString().slice(0,10);
  }
  const from=offset(-3),to=body.includeFuture?offset(12):today,cursor=body.cursor??from;
  if(typeof cursor!=='string'||!isValidDateKey(cursor)||cursor<from||cursor>to)invalid();
  stage('RECENT');
  const prefix=root+'/scheduleReminders/',limit=8;
  const bound=d=>({values:[{referenceValue:prefix+d}]});
  const result=await post('runQuery',{structuredQuery:{
   from:[{collectionId:'scheduleReminders'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],
   startAt:{...bound(cursor),before:true},endAt:{...bound(to),before:false},limit
  }});
  const days=result.filter(r=>r.document).map(r=>r.document);
  const notes=days.flatMap(doc=>{
   const d=doc.name.slice(prefix.length),items=decodeFields(doc.fields).notes;
   if(!doc.name.startsWith(prefix)||!isValidDateKey(d)||d<cursor||d>to||!Array.isArray(items))throw fail('DOMAIN_STORE_UNAVAILABLE');
   return reminderView(items,actor,manager,admin).map(note=>({date:d,...note}));
  });
  const last=days.at(-1)?.name.slice(prefix.length);
  return {date,from,to,notes,next:days.length===limit&&last<to?shiftDateKey(last,1):null};
 }
 let allowed=false;
 if(own&&actor.emailVerified===true){
  stage('CONTACT');const contact=data(contactPath);
  if(contact.sigla===own&&contact.active===true&&contact.email?.trim().toLowerCase()===actor.email){
   stage('GROUP_KEY');const key=await institutionalAssignmentKey(actor.email);
   stage('GROUP');const res=await fetchImpl(api+'projects/'+FA_PROJECT+'/databases/(default)/documents/userCategories/'+key,
    {headers:sourceHeaders,redirect:'manual',signal:AbortSignal.timeout(10000)});
   stage('IDENTITY');if(res.ok)allowed=assignedInstitutionalGroup(decodeFields((await boundedJson(res,65536)).fields||{}),actor)==='team';
   else await res.body?.cancel();
  }
 }
 stage('NOTES');const notes=data(path).notes??[];
 if(!Array.isArray(notes))throw fail('DOMAIN_STORE_UNAVAILABLE');
 if(write){
  if(!allowed)deny();
  const index=notes.findIndex(n=>n.uid===actor.uid&&n.sigla===own&&n.id===id);
  if(action==='status'){
   if(index<0||notes[index].scope==='management'&&!manager&&!admin)deny();
   notes[index].pending=body.pending;
  }else if(action==='remove'){
   if(index<0||notes[index].scope==='management'&&!manager&&!admin)deny();
   notes.splice(index,1);
  }else if(index<0){
   if(notes.length>=300||notes.filter(n=>n.uid===actor.uid).length>=10)throw fail('DOMAIN_REMINDER_LIMIT',409);
   notes.push({uid:actor.uid,sigla:own,scope,text:text.trim(),id,pending:body.pending===true,at:Date.now()});
  }else if(notes[index].text!==text.trim()||notes[index].scope!==scope)throw fail('DOMAIN_REMINDER_CHANGED',409);
  if(action==='remove'||action==='status'||index<0){
   const old=docs.get(path);
   stage('SAVE');await post('commit',{writes:[{update:{name:path,fields:encodeFields({notes,...(notes.some(n=>n.pending===true)?{pendingDate:date}:{})})},currentDocument:old?{updateTime:old.updateTime}:{exists:false}}]});
  }
 }
 stage('RESULT');return {date,own:allowed?own:null,notes:reminderView(notes,actor,manager,admin)};
}
