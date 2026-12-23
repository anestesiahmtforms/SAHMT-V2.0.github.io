import {getStrategicIndicator,STRATEGIC_INDICATORS} from './strategic-indicator-catalog.js';

export const STRATEGIC_RECORD_COLLECTION='strategicIndicatorRecords';
export const STRATEGIC_COUNT_LIMIT=1000000;
export const STRATEGIC_PERCENTAGE_LIMIT=STRATEGIC_COUNT_LIMIT*100;
const occupancyId='strategic-ocupacao-das-agendas';
const emptyResult=status=>({ratio:null,status,N:null,D:null});
const fail=code=>{throw new Error(code);};

function indicatorFor(id){
 const indicator=getStrategicIndicator(id);
 if(!indicator)fail('STRATEGIC_INDICATOR_UNAVAILABLE');
 return indicator;
}

function periodFor(year,month){
 if(!Number.isInteger(year)||year<2000||year>2099||!Number.isInteger(month)||month<1||month>12)
  fail('STRATEGIC_PERIOD_INVALID');
 return `${year}-${String(month).padStart(2,'0')}`;
}

function normalizedInput(indicatorId,input){
 if(indicatorFor(indicatorId).pendingDefinition&&input?.mode!=='RATE')fail('STRATEGIC_INDICATOR_UNAVAILABLE');
 const overflow=indicatorId===occupancyId;
 if(!input||typeof input!=='object'||Array.isArray(input)||
  Object.keys(input).some(key=>!['mode','numerator','denominator','percentage','notes'].includes(key)))
  fail('STRATEGIC_INPUT_INVALID');
 const notes=input.notes??'';
 if(typeof notes!=='string'||notes.length>2000)fail('STRATEGIC_INPUT_INVALID');
 if(input.mode==='COUNTS'){
  const {numerator,denominator}=input;
  const count=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=STRATEGIC_COUNT_LIMIT&&
   (overflow||Number.isInteger(value));
  if(!count(numerator)||!count(denominator)||(!overflow&&numerator>denominator)||(denominator===0&&numerator!==0)||input.percentage!=null||
   (denominator>0&&(!Number.isFinite(numerator/denominator)||numerator/denominator>STRATEGIC_PERCENTAGE_LIMIT/100)))
   fail('STRATEGIC_INPUT_INVALID');
  return {mode:'COUNTS',numerator,denominator,percentage:null,notes:notes.trim()};
 }
 if(input.mode==='RATE'){
  const {percentage}=input;
  if(typeof percentage!=='number'||!Number.isFinite(percentage)||percentage<0||
   percentage>(overflow?STRATEGIC_PERCENTAGE_LIMIT:100)||input.numerator!=null||input.denominator!=null)
   fail('STRATEGIC_INPUT_INVALID');
  return {mode:'RATE',numerator:null,denominator:null,percentage,notes:notes.trim()};
 }
 fail('STRATEGIC_INPUT_INVALID');
}

// Calculations are derived from the recorded input; stored status/ratios are never trusted.
export function strategicResult(row){
 let input;
 try{input=normalizedInput(row?.indicatorId,row?.input);}catch{return emptyResult('INCONSISTENT');}
 if(input.mode==='RATE')return {ratio:input.percentage/100,status:'INFORMED',N:null,D:null};
 const N=input.numerator,D=input.denominator;
 return {ratio:D===0?null:N/D,status:D===0?'NO_BASE':'PROVISIONAL',N,D};
}

export function strategicSeries(rows,indicatorId,year){
 indicatorFor(indicatorId);periodFor(year,1);
 return Array.from({length:12},(_,index)=>{
  const month=index+1;
  const row=rows.find(item=>item.indicatorId===indicatorId&&item.year===year&&item.month===month)??null;
  return {month,period:periodFor(year,month),record:row,result:row?strategicResult(row):emptyResult('PENDING')};
 });
}

function recordRow(data){
 return {...data,result:strategicResult(data)};
}

// The SDK is injected so the model and repository can be tested without Firebase globals.
export function createStrategicIndicatorRepository({db,auth,uid,isCurrent=()=>true,administrator=false,indicatorAllowed=()=>true,
 doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp}){
 const ensure=()=>{
  if([db?.app?.options?.projectId,auth?.app?.options?.projectId].some(project=>project&&project!=='indicadores---sahmt'))
   fail('STRATEGIC_PROJECT_MISMATCH');
  if(!uid||!isCurrent()||auth.currentUser?.uid!==uid)fail('STRATEGIC_SESSION_CHANGED');
 };
 const records=()=>collection(db,STRATEGIC_RECORD_COLLECTION);
 const scope=()=>{
  const ids=STRATEGIC_INDICATORS.map(item=>item.id).filter(id=>indicatorAllowed(id));
  if(!ids.length)fail('FOLDER_DISABLED');
  return [where('indicatorId','in',ids)];
 };
 let opening;
 const open=async()=>{
  ensure();
  if(!opening)opening=(async()=>{
   const snapshot=await getDocFromServer(doc(db,'users',uid));ensure();
   const profile=snapshot.data();
   const adminProfile=profile?.role==='administrador_app'||profile?.permissions?.admin===true;
   if(!snapshot.exists()||profile.uid!==uid||profile.active!==true||profile.access!==true||!adminProfile)
    fail('STRATEGIC_ACCESS_DENIED');
   // A server read verifies the published collection rules and the records-folder gate.
   await getDocsFromServer(query(records(),...scope(),limit(1)));ensure();
   return {canWrite:administrator===true};
  })().catch(error=>{opening=undefined;throw error;});
  const access=await opening;ensure();return access;
 };
 return {
  open,
  async year(year){
   periodFor(year,1);await open();ensure();
   const snapshot=await getDocsFromServer(query(records(),where('year','==',year),...scope(),limit(204)));ensure();
   return snapshot.docs.map(item=>recordRow(item.data())).sort((a,b)=>a.month-b.month||a.indicatorId.localeCompare(b.indicatorId));
  },
  async save({indicatorId,year,month,input,baseVersion}){
   if(!indicatorAllowed(indicatorId))fail('FOLDER_DISABLED');
   const period=periodFor(year,month),normalized=normalizedInput(indicatorId,input);
   if(!Number.isSafeInteger(baseVersion)||baseVersion<0||baseVersion>=Number.MAX_SAFE_INTEGER)
    fail('STRATEGIC_VERSION_INVALID');
   const access=await open();ensure();
   if(!access.canWrite)fail('STRATEGIC_WRITE_FORBIDDEN');
   const ref=doc(db,STRATEGIC_RECORD_COLLECTION,`${period}_${indicatorId}`);
   try{
    await runTransaction(db,async transaction=>{
     ensure();
     const current=await transaction.get(ref);ensure();
     const previous=current.exists()?current.data():null;
     if((previous?.version??0)!==baseVersion)fail('STRATEGIC_VERSION_CONFLICT');
     const version=baseVersion+1;
     const data={schemaVersion:1,indicatorId,year,month,version,input:normalized,
      createdBy:previous?.createdBy??uid,createdAt:previous?.createdAt??serverTimestamp(),
      updatedBy:uid,updatedAt:serverTimestamp()};
     transaction.set(ref,data);
     transaction.set(doc(db,STRATEGIC_RECORD_COLLECTION,`${period}_${indicatorId}`,'history',String(version)),data);
    });
   }catch(error){
    ensure();
    // Concurrent creation can hit immutable-history rules before the SDK retries.
    // Report conflict only when an authorized server read confirms a newer version.
    if(['permission-denied','aborted','failed-precondition'].includes(error.code)){
     let latest;
     try{latest=await getDocFromServer(ref);}catch{/* Preserve the original permission/network error. */}
     ensure();
     if(latest?.exists()&&latest.data()?.version>baseVersion)
      throw new Error('STRATEGIC_VERSION_CONFLICT',{cause:error});
    }
    throw error;
   }
   ensure();
   let persisted;
   try{persisted=await getDocFromServer(ref);}catch(error){ensure();throw new Error('STRATEGIC_SAVE_UNCONFIRMED',{cause:error});}
   ensure();
   const saved=persisted.data();
   if(!persisted.exists()||saved?.indicatorId!==indicatorId||saved.year!==year||saved.month!==month||
    !Number.isSafeInteger(saved.version)||saved.version<baseVersion+1||strategicResult(saved).status==='INCONSISTENT')
    fail('STRATEGIC_SAVE_UNCONFIRMED');
   return recordRow(saved);
  }
 };
}
