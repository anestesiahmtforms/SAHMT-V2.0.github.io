import {ropIndicatorIds} from './rop-indicator-catalog.js';

export const ROP_COUNT_LIMIT=1000000;
const collectionName='ropIndicatorRecords';
const fail=code=>{throw new Error(code);};
const noResult=status=>({ratio:null,status,N:null,D:null});
function assertIndicator(id){if(!ropIndicatorIds.includes(id))fail('ROP_INDICATOR_UNAVAILABLE');}
function periodFor(year,month){
 if(!Number.isInteger(year)||year<2000||year>2099||!Number.isInteger(month)||month<1||month>12)fail('ROP_PERIOD_INVALID');
 return `${year}-${String(month).padStart(2,'0')}`;
}
function parsePeriod(period){
 if(typeof period!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))fail('ROP_PERIOD_INVALID');
 return {year:Number(period.slice(0,4)),month:Number(period.slice(5,7))};
}
function normalizedInput(id,input){
 assertIndicator(id);
 if(!input||typeof input!=='object'||Array.isArray(input)||
  Object.keys(input).some(key=>!['mode','numerator','denominator','percentage','notes'].includes(key)))fail('ROP_INPUT_INVALID');
 const notes=input.notes??'';
 if(typeof notes!=='string'||notes.length>2000)fail('ROP_INPUT_INVALID');
 if(input.mode==='COUNTS'){
  const {numerator,denominator}=input;
  if(!Number.isInteger(numerator)||!Number.isInteger(denominator)||numerator<0||denominator<0||
   numerator>denominator||denominator>ROP_COUNT_LIMIT||input.percentage!=null)fail('ROP_INPUT_INVALID');
  return {mode:'COUNTS',numerator,denominator,percentage:null,notes:notes.trim()};
 }
 if(input.mode==='RATE'){
  const {percentage}=input;
  if(typeof percentage!=='number'||!Number.isFinite(percentage)||percentage<0||percentage>100||
   input.numerator!=null||input.denominator!=null)fail('ROP_INPUT_INVALID');
  return {mode:'RATE',numerator:null,denominator:null,percentage,notes:notes.trim()};
 }
 fail('ROP_INPUT_INVALID');
}

export function ropResult(row){
 let input;try{input=normalizedInput(row?.indicatorId,row?.input);}catch{return noResult('INCONSISTENT');}
 if(input.mode==='RATE')return {ratio:input.percentage/100,status:'INFORMED',N:null,D:null};
 const N=input.numerator,D=input.denominator;
 return {ratio:D===0?null:N/D,status:D===0?'NO_BASE':'PROVISIONAL',N,D};
}

// Legacy counters retain their exact meaning: compliant / evaluated.
export function normalizeRopRecord(indicatorId,period,data){
 assertIndicator(indicatorId);const {year,month}=parsePeriod(period);
 if(data==null)return null;
 if(!Number.isSafeInteger(data.version)||data.version<1)fail('ROP_RECORD_INVALID');
 const legacy=data.schemaVersion===undefined;
 if(!legacy&&data.schemaVersion!==2)fail('ROP_RECORD_INVALID');
 let input;
 try{input=normalizedInput(indicatorId,legacy
  ? {mode:'COUNTS',numerator:data.compliant,denominator:data.evaluated,percentage:null,notes:data.notes}
  : data.input);}catch{fail('ROP_RECORD_INVALID');}
 if(!legacy&&(data.compliant!==input.numerator||data.evaluated!==input.denominator||data.notes!==data.input.notes))
  fail('ROP_RECORD_INVALID');
 const row={...data,indicatorId,year,month,input,legacy};
 return {...row,result:ropResult(row)};
}

export function createRopIndicatorRepository({db,auth,uid,isCurrent=()=>true,administrator=false,ropId,indicatorAllowed=()=>true,
 doc,collection,documentId,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp}){
 const ensure=()=>{
  if([db?.app?.options?.projectId,auth?.app?.options?.projectId].some(project=>project&&project!=='indicadores---sahmt'))fail('ROP_PROJECT_MISMATCH');
  if(!uid||!isCurrent()||auth.currentUser?.uid!==uid)fail('ROP_SESSION_CHANGED');
 };
 const periods=id=>collection(db,collectionName,id,'periods');
 const record=(id,period)=>doc(db,collectionName,id,'periods',period);
 let opening;
 const open=async()=>{
  ensure();
  if(!opening)opening=(async()=>{
   const snapshot=await getDocFromServer(doc(db,'users',uid));ensure();
   const profile=snapshot.data();
   if(!snapshot.exists()||profile.uid!==uid||profile.active!==true||profile.access!==true||
    !(profile.role==='administrador_app'||profile.permissions?.admin===true))fail('ROP_ACCESS_DENIED');
   const probe=ropIndicatorIds.find(id=>indicatorAllowed(id));
   if(!probe)fail('FOLDER_DISABLED');
   await getDocsFromServer(query(periods(probe),limit(1)));ensure();
   return {canWrite:administrator===true};
  })().catch(error=>{opening=undefined;throw error;});
  const access=await opening;ensure();return access;
 };
 const save=async({indicatorId,year,month,input,baseVersion})=>{
  if(!indicatorAllowed(indicatorId))fail('FOLDER_DISABLED');
  const period=periodFor(year,month),normalized=normalizedInput(indicatorId,input);
  if(!Number.isSafeInteger(baseVersion)||baseVersion<0||baseVersion>=Number.MAX_SAFE_INTEGER)fail('ROP_VERSION_INVALID');
  const access=await open();ensure();if(!access.canWrite)fail('ROP_WRITE_FORBIDDEN');
  const ref=record(indicatorId,period);
  try{
   await runTransaction(db,async transaction=>{
    ensure();const current=await transaction.get(ref);ensure();
    const previous=current.exists()?current.data():null;
    if((previous?.version??0)!==baseVersion)fail('ROP_VERSION_CONFLICT');
    let priorHistory,priorSnapshot;
    if(previous){
     const old=normalizeRopRecord(indicatorId,period,previous);
     if(old.legacy){
      priorHistory=doc(db,collectionName,indicatorId,'periods',period,'history',String(previous.version));
      priorSnapshot=await transaction.get(priorHistory);ensure();
     }
    }
    const version=baseVersion+1;
    const data={schemaVersion:2,input:normalized,evaluated:normalized.denominator,compliant:normalized.numerator,
     notes:normalized.notes,version,updatedBy:uid,updatedAt:serverTimestamp()};
    if(priorHistory&&!priorSnapshot.exists())transaction.set(priorHistory,previous);
    transaction.set(ref,data);
    transaction.set(doc(db,collectionName,indicatorId,'periods',period,'history',String(version)),data);
   });
  }catch(error){
   ensure();
   if(['permission-denied','aborted','failed-precondition'].includes(error.code)){
    let latest;try{latest=await getDocFromServer(ref);}catch{/* Keep the original server error. */}ensure();
    if(latest?.exists()&&latest.data()?.version>baseVersion)throw new Error('ROP_VERSION_CONFLICT',{cause:error});
   }
   throw error;
  }
  ensure();let persisted;
  try{persisted=await getDocFromServer(ref);}catch(error){ensure();throw new Error('ROP_SAVE_UNCONFIRMED',{cause:error});}
  ensure();
  let row;
  try{row=persisted.exists()?normalizeRopRecord(indicatorId,period,persisted.data()):null;}catch{fail('ROP_SAVE_UNCONFIRMED');}
  if(!row||row.legacy||row.version<baseVersion+1)fail('ROP_SAVE_UNCONFIRMED');
  return row;
 };
 return {
  open,
  async year(year){
   const first=periodFor(year,1),last=periodFor(year,12);await open();ensure();
   const groups=await Promise.all(ropIndicatorIds.filter(id=>indicatorAllowed(id)).map(async id=>{
    const snapshot=await getDocsFromServer(query(periods(id),where(documentId(),'>=',first),where(documentId(),'<=',last),limit(12)));ensure();
    return snapshot.docs.map(item=>normalizeRopRecord(id,item.id,item.data()));
   }));
   ensure();return groups.flat().sort((a,b)=>a.month-b.month||a.indicatorId.localeCompare(b.indicatorId));
  },
  async load(period){
   assertIndicator(ropId);if(!indicatorAllowed(ropId))fail('FOLDER_DISABLED');parsePeriod(period);await open();ensure();
   const snapshot=await getDocFromServer(record(ropId,period));ensure();
   const data=snapshot.exists()?snapshot.data():null;
   normalizeRopRecord(ropId,period,data);return data;
  },
  async save(args,fields,version){
   if(typeof args!=='string')return save(args);
   assertIndicator(ropId);if(!indicatorAllowed(ropId))fail('FOLDER_DISABLED');const {year,month}=parsePeriod(args);
   return save({indicatorId:ropId,year,month,baseVersion:version,
    input:{mode:'COUNTS',numerator:fields?.compliant,denominator:fields?.evaluated,percentage:null,notes:fields?.notes}});
  }
 };
}
