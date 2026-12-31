import {requestFcPerformance} from './fc-performance-demand.js';
import * as sdk from 'firebase/firestore';
import {FIREBASE_PROJECTS} from './firebase-projects.js';
import {calculateMonth,periodKey,validateDefinitions,validateInputs} from './qmentum-engine.js';
import {createQmentumCommandSender} from './qmentum-command.js';
import {participationId,validateParticipation} from './qmentum-participation.js';
import {latestRecordedMonth} from './qmentum-overview.js';
import {createQmentumPrintClient} from './qmentum-print-client.js';
const unitPattern=/^[A-Za-z0-9_-]{1,80}$/;
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
const canonical=value=>value&&typeof value==='object'?Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}':JSON.stringify(value);
export {transitionMonth} from './qmentum-workflow.js';
export function createQmentumRepository({db,auth,uid,isCurrent=()=>true,canCheckManagement=()=>true,firestore=sdk,writeCommand,writeEndpoint}={}) {
 const api=firestore,definitions=new Map();
 const notify=(access='qmentum',passive=false)=>{void requestFcPerformance({auth,uid,isCurrent,access,passive});};
 const ensure=()=>{
  if(db?.app?.options?.projectId!==FIREBASE_PROJECTS.FC.projectId||auth?.app?.options?.projectId!==FIREBASE_PROJECTS.FC.projectId)throw Error('QMENTUM_FC_REQUIRED');
  if(!uid||!isCurrent()||auth.currentUser?.uid!==uid){definitions.clear();throw Error('QMENTUM_SESSION_CHANGED');}
 };
 const sendCommand=writeCommand||createQmentumCommandSender({db,auth,uid,ensure,firestore:api,endpoint:writeEndpoint});
 const ref=(...segments)=>api.doc(db,...segments);
 const read=async(...segments)=>{ensure();const snapshot=await api.getDocFromServer(ref(...segments));ensure();return snapshot.exists()?snapshot.data():null;};
 const definition=async version=>{
  ensure();if(!Number.isSafeInteger(version)||version<1)throw Error('QMENTUM_DEFINITION_INVALID');
  if(!definitions.has(version)){
   const pending=read('qmentumDefinitions',String(version)).then(value=>{validateDefinitions(value);if(value.version!==version)throw Error('QMENTUM_DEFINITION_INVALID');return structuredClone(value);});
   definitions.set(version,pending);pending.catch(()=>{if(definitions.get(version)===pending)definitions.delete(version);});
  }
  const value=await definitions.get(version);ensure();return structuredClone(value);
 };
 const materialize=async documents=>{
  const versions=new Map();
  for(const d of documents)if(!versions.has(d.definitionVersion)){versions.set(d.definitionVersion,await definition(d.definitionVersion));}
  return documents.map(d=>({...d,results:calculateMonth(d.inputs,versions.get(d.definitionVersion),{inputVersion:d.version,calculatedAt:null})}));
 };
 const access=async(unitId=null)=>{
  ensure();const user=auth.currentUser,token=await user.getIdTokenResult();ensure();
  if(token.claims?.aud!==FIREBASE_PROJECTS.FC.projectId||token.claims?.iss!=='https://securetoken.google.com/'+FIREBASE_PROJECTS.FC.projectId||token.claims?.sub!==uid)throw Error('QMENTUM_FC_AUTH_REQUIRED');
  const p=await read('users',uid);if(!p||p.uid!==uid||p.active!==true||p.access!==true)throw Error('QMENTUM_PERMISSION_DENIED');
  const a=await read('qmentumAccess',uid);
  if(!a||a.active!==true||a.uid!==uid||!['collector','reviewer','manager'].includes(a.role)||!Array.isArray(a.units)||a.units.length>20||a.units.some(u=>!unitPattern.test(u))||unitId!==null&&!a.units.includes(unitId))throw Error('QMENTUM_PERMISSION_DENIED');
  return {...a,admin:p.role==='administrador_app'||p.permissions?.admin===true};
 };
 const open=async()=>{
  const a=await access();const units=(await Promise.all(a.units.map(id=>read('qmentumUnits',id)))).filter(u=>u?.active===true);
  const config=await read('qmentumConfig','current');
  if(config?.enabled!==true||!Number.isSafeInteger(config.definitionVersion))throw Error('QMENTUM_CONFIG_REQUIRED');
  const definitions=await definition(config.definitionVersion);
  notify('qmentum',true);
  return {access:a,units,definitions,teamAnalysisEnabled:config.teamAnalysisEnabled===true};
 };
 const printClient=createQmentumPrintClient({auth,uid,isCurrent,endpoint:writeEndpoint});
 const printCall=operation=>async payload=>{const grant=await access(payload?.unitId);if(grant.role!=='manager')throw Error('QMENTUM_PERMISSION_DENIED');const result=await printClient[operation](payload);ensure();return result;};
 const prints={scan:printCall('scan'),preview:printCall('preview'),apply:printCall('apply')};
 const month=async(unitId,year,month)=>{await access(unitId);const d=await read('qmentumUnits',unitId,'months',periodKey(year,month));return d?(await materialize([d]))[0]:null;};
 const fastingYear=async(unitId,year)=>{
  ensure();periodKey(year,1);
  const months=api.collection(db,'qmentumUnits',unitId,'fastingYears',String(year),'months');
  const snapshot=await api.getDocsFromServer(api.query(months,api.limit(12)));
  ensure();return snapshot.docs.map(d=>({...d.data(),month:Number(d.id.slice(-2))}));
 };
 const saveFasting=async({unitId,year,month,assessed,withinEightHours,baseVersion})=>{
  await access(unitId);
  if(![assessed,withinEightHours].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000)||withinEightHours>assessed)throw Error('QMENTUM_COUNT_INVALID');
  const path=['qmentumUnits',unitId,'fastingYears',String(year),'months',periodKey(year,month)];
  await api.runTransaction(db,async tx=>{
   const target=ref(...path),old=await tx.get(target);
   ensure();
   if((old.data()?.version??0)!==baseVersion)throw Error('QMENTUM_VERSION_CONFLICT');
   const version=baseVersion+1;
   const next={assessed,withinEightHours,version,updatedBy:uid,updatedAt:api.serverTimestamp()};
   tx.set(target,next);
   tx.set(ref(...path,'history',String(version)),next);
  });
  ensure();
 };
 const year=async(unitId,year)=>{
  await access(unitId);periodKey(year,1);
  const response=await api.getDocsFromServer(api.query(api.collection(db,'qmentumUnits',unitId,'months'),api.where('year','==',year),api.orderBy('month','asc'),api.limit(12)));
  ensure();return materialize(response.docs.map(d=>({...d.data(),id:d.id})));
 };
 // The quarter calculation compares exactly two consecutive quarters.
 const quarterWindow=async(unitId,year,quarter)=>{
  if(!Number.isInteger(quarter)||quarter<1||quarter>4)throw Error('QMENTUM_QUARTER_INVALID');
  const end=periodKey(year,quarter*3);
  const start=quarter===1?periodKey(year-1,10):periodKey(year,quarter*3-5);
  await access(unitId);
  const result=await api.getDocsFromServer(api.query(api.collection(db,'qmentumUnits',unitId,'months'),
   api.orderBy(api.documentId()),api.startAt(start),api.endAt(end),api.limit(6)));
  ensure();return materialize(result.docs.map(d=>({...d.data(),id:d.id})));
 };
 const latest=async unitId=>{
  await access(unitId);let cursor=null;
  // The existing unit capacity is 120 months. Keep every query within FC's
  // twelve-document list limit and skip empty drafts instead of selecting them.
  for(let page=0;page<10;page++){
   ensure();const response=await api.getDocsFromServer(api.query(api.collection(db,'qmentumUnits',unitId,'months'),api.orderBy('period','desc'),...(cursor?[api.startAfter(cursor)]:[]),api.limit(12)));ensure();
   const last=latestRecordedMonth(response.docs.map(doc=>({...doc.data(),id:doc.id})));
   if(last)return {year:last.year,month:last.month,period:last.period};
   if(response.docs.length<12)return null;cursor=response.docs.at(-1);
  }
  return null;
 };
 const history=async(unitId,year,month)=>{
  await access(unitId);
  const response=await api.getDocsFromServer(api.query(api.collection(db,'qmentumUnits',unitId,'months',periodKey(year,month),'history'),api.orderBy('version','desc'),api.limit(30)));
  ensure();return materialize(response.docs.map(d=>({...d.data(),id:d.id})));
 };
 const save=async({unitId,year,month,inputs,baseVersion=0,definitionVersion=null,referenceDate,action='SAVE',reason='',importHash=null}={})=>{
  await access(unitId);periodKey(year,month);validateInputs(inputs);
  const result=await sendCommand('SAVE_MONTH',{unitId,year,month,inputs,baseVersion,definitionVersion,referenceDate,action,reason,importHash});ensure();return result;
 };
 const stageImport=async({preview,backupReference,sourceCells})=>{
  const a=await access(preview.unitId);if(a.role!=='manager'||preview.year===null||!/^https:\/\/(drive|docs)\.google\.com\//.test(backupReference||'')&&!/^LOCAL_BACKUP_CONFIRMED$/.test(backupReference||''))throw Error('QMENTUM_IMPORT_BACKUP_REQUIRED');
  if(!/^[a-f0-9]{64}$/.test(preview.hash)||!Array.isArray(sourceCells))throw Error('QMENTUM_IMPORT_INVALID');
  const chunks=[];let chunk=[];
  for(const cell of sourceCells){if(bytes(cell)>20000)throw Error('QMENTUM_SOURCE_CELL_TOO_LARGE');if(bytes([...chunk,cell])>60000){chunks.push(chunk);chunk=[];}chunk.push(cell);}if(chunk.length)chunks.push(chunk);
  if(chunks.length>40)throw Error('QMENTUM_IMPORT_TOO_LARGE');
  const root=ref('qmentumUnits',preview.unitId,'imports',preview.hash);
  await api.runTransaction(db,async tx=>{
   const prior=await tx.get(root);if(prior.exists()){if(prior.data().year!==preview.year)throw Error('QMENTUM_IMPORT_YEAR_CONFLICT');return;}
   ensure();tx.set(root,{schemaVersion:1,hash:preview.hash,unitId:preview.unitId,year:preview.year,status:'STAGED',backupReference,chunkCount:chunks.length,createdBy:uid,createdAt:api.serverTimestamp(),sheetNames:preview.sourceSheetNames});
   chunks.forEach((cells,index)=>tx.set(ref('qmentumUnits',preview.unitId,'imports',preview.hash,'cells',String(index)),{cells,hash:preview.hash,index}));
  });ensure();return {status:'STAGED',chunks:chunks.length};
 };
 const publishDefinition=async(definitions)=>{
  const a=await access();if(a.role!=='manager')throw Error('QMENTUM_PERMISSION_DENIED');validateDefinitions(definitions);
  const {version,validFrom,reason,referenceVersion,items}=definitions;
  await sendCommand('PUBLISH_DEFINITION',{definitions:{version,validFrom,reason,referenceVersion,items}});ensure();
 };
 const quarterlyAnalyses=async(unitId,year,quarter,indicatorId)=>{
  await access(unitId);periodKey(year,1);if(![1,2,3,4].includes(quarter))throw Error('QMENTUM_QUARTER_INVALID');
  const response=await api.getDocsFromServer(api.query(api.collection(db,'qmentumUnits',unitId,'quarterlyAnalyses'),api.where('year','==',year),api.where('quarter','==',quarter),api.where('indicatorId','==',indicatorId),api.orderBy('generatedAt','desc'),api.limit(10)));
  ensure();return response.docs.map(d=>({...d.data(),id:d.id}));
 };
 const requestAnalysisReview=async({unitId,analysisId,signature,reason})=>{
  const a=await access(unitId);if(!['reviewer','manager'].includes(a.role)||!/^[a-f0-9]{64}$/.test(analysisId)||!/^[a-f0-9]{64}$/.test(signature)||typeof reason!=='string'||reason.trim().length<8||reason.length>1000)throw Error('QMENTUM_REVIEW_DENIED');
  const id=analysisId+'_'+uid,target=ref('qmentumAnalysisReviewRequests',id);
  await api.runTransaction(db,async tx=>{const old=await tx.get(target);if(old.exists())return;ensure();tx.set(target,{unitId,analysisId,signature,reason:reason.trim(),actorUid:uid,status:'PENDING',createdAt:api.serverTimestamp()});});ensure();notify();return {code:'QMENTUM_REVIEW_PENDING'};
 };
 const participate=async({unitId,analysisId,signature,modality,suggestion=''})=>{
  await access(unitId);const text=validateParticipation({analysisId,uid,modality,suggestion}),id=participationId(analysisId,uid,modality);
  if(!/^[a-f0-9]{64}$/.test(signature))throw Error('QMENTUM_PARTICIPATION_INVALID');
  await api.runTransaction(db,async tx=>{const target=ref('qmentumParticipations',id),old=await tx.get(target);if(old.exists())return;ensure();tx.set(target,{unitId,analysisId,signature,actorUid:uid,modality,suggestion:text,status:'PENDING',createdAt:api.serverTimestamp()});});ensure();notify();return {code:'QMENTUM_PARTICIPATION_PENDING'};
 };
 const participations=async(unitId,analysisId)=>{
  const a=await access(unitId),filters=[api.where('unitId','==',unitId),api.where('analysisId','==',analysisId)];
  if(a.role!=='manager')filters.push(api.where('actorUid','==',uid));
  const snap=await api.getDocsFromServer(api.query(api.collection(db,'qmentumParticipations'),...filters,api.limit(100)));ensure();return snap.docs.map(d=>({...d.data(),id:d.id}));
 };
 const reviewSuggestion=async({unitId,participation,decision,reason})=>{
  const a=await access(unitId);if(a.role!=='manager'||participation.actorUid===uid||participation.unitId!==unitId||participation.modality!=='SUGGESTION'||!['APPROVE','REJECT'].includes(decision)||typeof reason!=='string'||reason.trim().length<8||reason.length>1000)throw Error('QMENTUM_SUGGESTION_REVIEW_DENIED');
  const id=participationId(participation.analysisId,participation.actorUid,'SUGGESTION'),target=ref('qmentumParticipationReviews',id);
  await api.runTransaction(db,async tx=>{if((await tx.get(target)).exists())return;ensure();tx.set(target,{participationId:id,unitId,actorUid:uid,decision,reason:reason.trim(),status:'PENDING',createdAt:api.serverTimestamp()});});ensure();notify();
 };
 const teamAnalysis=async({unitId,year,quarter,indicatorId},{participantOnly=false}={})=>{
  // The team directory and the management registry have independent folder policies.
  // Only the optional role lookup can be denied without blocking a participant.
  let grant=null;
  if(!participantOnly)grant=await access(unitId);
  else if(canCheckManagement()){
   try{grant=await read('qmentumAccess',uid);}
   catch(error){
    ensure();
    if(!['permission-denied','firestore/permission-denied'].includes(error?.code))throw error;
   }
  }
  const manager=grant?.active===true&&grant.uid===uid&&grant.role==='manager'&&Array.isArray(grant.units)&&grant.units.includes(unitId);
  const admin=!participantOnly&&grant?.admin===true;
  const path=['qmentumUnits',unitId,'teamAnalyses',
   [year,quarter,indicatorId].join('_')];
  const summary=await read(...path);
  if(!summary)return null;
  const [receipt,management]=await Promise.all([
   read(...path,'receipts',uid),admin||manager?read(...path,'private','management'):null
  ]);
  return {summary,receipt,management,manager};
 };
 const writeTeamAnalysis=async payload=>{
  if(!['VOTE','ACK'].includes(payload.command))await access(payload.unitId);
  return sendCommand('TEAM_ANALYSIS',payload);
 };
 const teamDirectory=async(cursor)=>{
  ensure();
  const snapshot=await api.getDocsFromServer(api.query(api.collection(db,'qmentumTeamDirectory'),
   api.orderBy('updatedAt','desc'),...(cursor?[api.startAfter(cursor)]:[]),api.limit(40)));
  ensure();
  if(!cursor)notify('team',true);
  return {entries:snapshot.docs.map(row=>row.data()),next:snapshot.docs.length===40?snapshot.docs.at(-1):null};
 };
 return {open,access,month,year,quarterWindow,fastingYear,saveFasting,latest,history,save,prints,stageImport,publishDefinition,quarterlyAnalyses,requestAnalysisReview,participate,participations,reviewSuggestion,teamAnalysis,writeTeamAnalysis,teamDirectory,definition:async version=>{await access();const config=await read('qmentumConfig','current');if(config?.enabled!==true)throw Error('QMENTUM_CONFIG_REQUIRED');return definition(version);}};
}

export function createDraftStore() {
 return {read:()=>null,save:()=>{},remove:()=>{}};
}
