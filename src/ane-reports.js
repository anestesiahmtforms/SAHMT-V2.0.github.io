import {checklistConferenceReadiness} from './checklist-date.js';
import {stationIsInDateRange} from './checklist-qr.js';
import {checklistMaintenanceOverdue} from './checklist-maintenance.js';
import {checklistArsenalButtonLabel} from './checklist-display.js';
import {checklistScoringDayExemption} from './checklist-calendar.js';

// Borrow the module's own permission-scoped reader for a single server snapshot.
export function firstConfirmed(start,signal){
 return new Promise((resolve,reject)=>{
  let stop,done=false;
  function finish(fn,value){
   if(done)return;
   done=true;
   signal.removeEventListener('abort',abort);
   stop?.();
   fn(value);
  }
  const fail=()=>finish(reject,Error('REPORT_UNCONFIRMED'));
  const abort=()=>finish(reject,signal.reason);
  if(signal.aborted)return abort();
  signal.addEventListener('abort',abort,{once:true});
  function next(row){
   if(row?.error)return fail();
   if(row?.ready!==false&&row?.fromCache===false&&!row.hasPendingWrites)finish(resolve,row);
  }
  Promise.resolve().then(()=>!done?start(next,fail):null).then(unsubscribe=>{
   if(done)unsubscribe?.();else stop=unsubscribe;
  },fail);
 });
}

const confirmed=r=>!r.pendingSync&&!r.pendingFirestore&&!r.syncConflict&&!r.syncFailed&&
 !r.provisionalShared&&!r.pendingEdit&&!r.hasPendingWrites;
const names={checklist:'Checklist',schedule:'Escala',events:'Eventos',labels:'Etiquetas'};
const types=new Map(['Particular','Complementação','Plantão','Convênio','SADT','Consulta pré-anestésica']
 .map(label=>[normalize(label),label]));
function normalize(value){return String(value).normalize('NFD').replace(/[^a-zA-Z]/g,'').toLowerCase();}

export function maintenanceAlerts(catalog,day){
 if(catalog?.fromCache!==false||catalog.hasPendingWrites||catalog.stale||catalog.error||catalog.ready===false)return [];
 const lines=[];
 for(const station of catalog.records||[]){
  if(!station?.id||station.active!==true||!confirmed(station)||!stationIsInDateRange(station,day))continue;
  const overdue=checklistMaintenanceOverdue(station.maintenance,day);
  const items=[];
  const types=[
   ['preventiveAnnual','Preventiva anual'],
   ['electricalAnnual','Elétrica anual'],
   ['calibrationSemiannual',station.maintenanceCalibrationPeriod==='annual'?'Calibração anual':'Calibração semestral']
  ];
  for(const [key,type] of types){
   if(!overdue[key]&&!station.maintenanceReportedOverdue?.includes(key))continue;
   const date=station.maintenance?.[key]?.trim?.();
   // An overdue marker may be the only information in the maintenance plan.
   const due=overdue[key]?date.split('-').reverse().join('/'):'em atraso no plano, data não confirmada';
   items.push(type+' · '+due);
  }
  if(items.length)lines.push(['Arsenal '+checklistArsenalButtonLabel(station),...items].join('\n'));
 }
 return lines;
}

export function usableCatalog(catalog){
 return catalog?.fromCache===false&&catalog.hasPendingWrites===false&&!catalog.truncated&&!catalog.stale&&
  !catalog.error&&catalog.ready!==false&&Array.isArray(catalog.records)&&catalog.records.every(confirmed);
}

export async function readMaintenanceAlerts({signal,current,today,catalog:confirmedCatalog,save}){
 if(signal.aborted||!current())return;
 if(usableCatalog(confirmedCatalog))return maintenanceAlerts(confirmedCatalog,today());
 const {watchChecklistStations}=await import('./report-live-data.js');
 if(signal.aborted||!current())return;
 const catalog=await firstConfirmed(watchChecklistStations,signal);
 if(signal.aborted||!current())return;
 if(!usableCatalog(catalog))throw Error('CATALOG_UNCONFIRMED');
 save?.(catalog);
 return maintenanceAlerts(catalog,today());
}

export function formatSummary(scope,payload,assignment={},today){
 const {kind,mode,month,day,from,to}=scope;
 const period=(mode==='monthly'?month:day).split('-').reverse().join('/');
 const lines=[names[kind]+' · '+period];
 const report=payload?.report||payload;
 if(kind!=='schedule'){
  if(!Array.isArray(report?.records)||report.stale||report.fromCache||report.hasPendingWrites)throw Error('REPORT_UNCONFIRMED');
  const visible=report.records.filter(r=>r.date>=from&&r.date<=to&&r.active!==false&&!r.sheetDeleted&&!r.inherited);
  const rows=visible.filter(confirmed);
  const partial=!!(report.hasMore||report.truncated||report.nextCursor||payload.catalog?.truncated);
  if(partial)lines.push('Resumo parcial dos registros carregados.');
  if(kind==='checklist'&&mode==='daily'&&day===today){
   const alerts=maintenanceAlerts(payload.catalog,day);
   if(alerts.length)lines.push('Atenção! O cadastro indica manutenção vencida.',...alerts,
    'Confirme os prazos no equipamento e comunique qualquer divergência.');
  }
  if(kind==='checklist'&&mode==='daily'&&!partial){
   const stations=payload.catalog?.records;
   if(!Array.isArray(stations)||payload.catalog.fromCache||payload.catalog.hasPendingWrites)throw Error('CATALOG_UNCONFIRMED');
   const checks=report.records.map(r=>confirmed(r)?r:{...r,pendingSync:true});
   const {total,missing}=checklistConferenceReadiness(day,stations,checks);
   const pending=stations.filter(s=>checklistConferenceReadiness(day,[s],checks).missing);
   lines.push('Arsenais com checagem confirmada: '+(total-missing)+' de '+total+'.');
   if(missing)lines.push('Sem checagem confirmada: '+pending.slice(0,4).map(s=>'Arsenal '+checklistArsenalButtonLabel(s)).join(', ')+
     (missing>4?' e mais '+(missing-4):'')+'.');
  }else{
   lines.push('Registros confirmados no seu acesso: '+rows.length+'.');
   if(kind==='labels'){
    const count=new Map();
    for(const r of rows){
     const type=types.get(normalize(r.type))||'Outras';
     count.set(type,(count.get(type)||0)+1);
    }
    if(rows.length)lines.push([...count].map(([type,n])=>type+': '+n).join(' · '));
   }
   if(mode==='monthly')lines.push('Dias com registros: '+new Set(rows.map(r=>r.date)).size+'.');
   if(kind==='checklist')lines.push('Registros com não conformidade: '+rows.filter(r=>r.condition==='NAO').length+'.');
  }
  if(rows.length<visible.length)lines.push('Sem confirmação de sincronização: '+(visible.length-rows.length)+'.');
 }
 if(['checklist','schedule'].includes(kind)&&mode==='daily'){
  const {onDemand,rotation,conference}=assignment;
  if(onDemand===true)lines.push('Checklist por demanda. O preceptor escalado não precisa fazer a conferência diária. A checagem dos arsenais que serão usados continua obrigatória.');
  else if(onDemand===false&&rotation?.name)lines.push('Escalado para conferir o Checklist: '+rotation.name+'.');
  else lines.push('Não foi possível confirmar a escala do Checklist.');
  if(onDemand===false&&day===today&&!conference?.confirmation)lines.push('O preceptor escalado deve concluir a conferência até as 11h, no horário de Brasília.');
  if(conference?.confirmation){
   const {validated,signerName}=conference.confirmation;
   lines.push((validated?'Conferência validada':conference.confirmation.underReview?'Conferência em revisão':'Conferência em análise')+(signerName?' · '+signerName:'')+'.');
  }else if(conference)lines.push('Ainda não há conferência registrada.');
 }
 return lines.join('\n');
}

export async function pendingConference(ownSigla,rotation,read,current){
 if(!current()||rotation?.current!==true||rotation.truncated||!rotation.rotation?.sigla)throw Error('ROTATION_UNCONFIRMED');
 if(rotation.rotation.sigla!==ownSigla)return null;
 const entry=await read();
 if(!current()||entry?.ready!==true||entry.error||entry.fromCache!==false||entry.hasPendingWrites)throw Error('CONFERENCE_UNCONFIRMED');
 return entry;
}

async function readAssignment(scope,{allowSchedule,fg,signal,current,ownSigla,onlyPending=false}){
 const {day,uid}=scope;
 let onDemand=checklistScoringDayExemption(day)!==null;
 if(fg&&day>='2026-12-24'&&(day<='2027-01-03'||!onDemand)){
  const demand=await import('./checklist-demand.js');
  if(!current())return {};
  onDemand=await demand.readDemandDay(uid,day).catch(()=>null);
 }
 if(onlyPending&&onDemand===null)throw Error('DEMAND_UNCONFIRMED');
 if(!current()||onlyPending&&onDemand!==false)return {};
 const limited=AbortSignal.any([signal,AbortSignal.timeout(6500)]);
 const rotationJob=onDemand===false&&allowSchedule()?firstConfirmed(async(next,fail)=>{
   const mod=await import('./checklist-rotation-listener.js');
   if(current()&&allowSchedule()&&!limited.aborted)return mod.watchChecklistRotation(scope,next,fail);
  },limited).catch(()=>null):null;
 const read=()=>firstConfirmed(async(next,fail)=>{
   const mod=await import('./checklist-conference-listener.js');
   if(current()&&!limited.aborted)return mod.watchChecklistConference({...scope,ownSigla,readSignatures:true},next,fail);
  },limited).catch(()=>null);
 const [rotation,conference]=await Promise.all([rotationJob,onlyPending?
  pendingConference(ownSigla,await rotationJob,read,current):read()]);
 return {onDemand,conference,rotation:allowSchedule()&&rotation?.current&&!rotation.truncated?rotation.rotation:null};
}

export async function readReportSummary(scope,options){
 const {signal,current,opened,allowSchedule}=options;
 if(!current())return;
 const {kind}=scope;
 const checks=['checklist','schedule'].includes(kind);
 const assignment=checks&&scope.mode==='daily'?readAssignment(scope,options).catch(()=>({})):null;
 let payload=opened;
 if(!payload){
  if(kind==='checklist'){
   const [catalog,records]=await Promise.all([import('./report-live-data.js'),import('./checklist-report-listener.js')]);
   if(!current())return;
   const [stations,report]=await Promise.all([
    usableCatalog(options.catalog)?options.catalog:firstConfirmed(catalog.watchChecklistStations,signal),
    firstConfirmed((next,fail)=>records.watchChecklistReport({uid:scope.uid,day:scope.day,readOnly:true},next,fail),signal)
   ]);
   payload={catalog:stations,report};
  }else if(kind==='labels'||kind==='events'){
   const reader=kind==='labels'?(await import('./label-report-reader.js')).watchLabelRecords:(await import('./report-live-data.js')).watchEventRecords;
   if(!current())return;
   payload=await firstConfirmed((next,fail)=>reader(scope,next,fail),signal);
  }
 }
 const info=await assignment;
 if(!current())return;
 if(info&&!allowSchedule())info.rotation=null;
 return formatSummary(scope,payload,info,options.today?.());
}

export async function scheduledForMe(scope,options){
 const {rotation,onDemand,conference}=await readAssignment(scope,{...options,onlyPending:true});
 return options.current()&&onDemand===false&&rotation?.sigla===options.ownSigla&&conference?.ready===true&&!conference.confirmation;
}
