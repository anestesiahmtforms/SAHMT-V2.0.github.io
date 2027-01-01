import {due,firstDeadline,scheduleGra} from './gra-due.js';
import {createHash} from 'node:crypto';
import {graStaticFolders,graPathOpen,graHasMonths,graMonthPath,graFormPath} from '../src/gra-folders.js';
import {graLayout,protectedField,narrativeField} from '../src/gra-event-layout.js';
import {registrationViews} from './gra-registration.js';
import {activeGraCycles,graParticipation} from './gra-participation.js';
import {graFocus} from './gra-prompts.js';
import {fiError} from './store.js';
import {canReviewGraContributions} from './contributions.js';
import {recordActionCredit} from './action-credit.js';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import {occurrenceProtocol,occurrenceAuthorLabel,getOccurrenceForm,occurrenceActionFollowupFields,OCCURRENCE_PRIVATE_FIELDS} from '../src/occurrence-schema.js';
import {participation,participationBlocked,voluntaryParticipant,earnsPrivateCredit} from '../src/activity-eligibility.js';

export const graActions=new Set('pending participation folders folderSet status originalAuthors draftRead reviewFields draftSave prepare generate publish publishMonth open vote close freezeMonth reviewMonth setMonthDeadline regularize grade save finalize ack'.split(' ').map(k=>'gra.'+k));
const links='functionalGraLinks',cycles='functionalGraCycles',reports='occurrenceFollowups';
const invalid=()=>{throw fiError('FI_INPUT_INVALID',400);};
const changed=()=>{throw fiError('FI_ACTION_CHANGED',409);};
const forbidden=()=>{throw fiError('FI_FORBIDDEN',403);};
const key=id=>typeof id==='string'&&/^[\w-]{1,150}$/.test(id);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean=(s,max=4000)=>typeof s==='string'&&s.trim()&&s.length<=max?s.trim():invalid();
const month=row=>localDateKey(new Date(row.createdAt)).slice(0,7);
const normalize=t=>t.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const scrub=value=>String(value??'')
 .replace(/https?:\/\/\S+|\S+@\S+|\b(?:nome|assinatura|prontuário|matrícula|cpf|crm|coren|telefone|atendimento)\s*[:#-]\s*[^,;\n.]+/giu,'[omitido]')
 .replace(/\b(?:[Pp]aciente|[Dd]r[a]?\.?|[Ss]r[a]?\.?|[Pp]rofissional|[Mm]édic[oa]|[Rr]esidente|[Ee]nfermeir[oa])\s*[:#-]?\s+[A-ZÀ-Ý][\p{L}.-]+(?:\s+(?:d[ao]s?\s+)?[A-ZÀ-Ý][\p{L}.-]+){0,4}/gu,'[omitido]')
 .replace(/\b[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:d[ao]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+)+\b|\b(?:\d[\s./()-]*){5,}\b/gu,'[omitido]').trim();
function narrative(row,context){
 const form=getOccurrenceForm(row.formId);
 const fields=[...form.classification,...form.fields,...occurrenceActionFollowupFields(form)];
 const data={...row.classification,...row.details,...context?.fields};
 const details=fields.filter(f=>!OCCURRENCE_PRIVATE_FIELDS.includes(f.id)&&!f.fixedValue&&typeof data[f.id]==='string'&&data[f.id].trim());
 return {tema:form.title,relato:scrub([row.title,row.description].filter(Boolean).join('\n')),
  dados:details.map(f=>({campo:f.label,valor:scrub(data[f.id])}))};
}
// Keep the original revision input stable for saved drafts. Only the filtered records go to the model.
function eventRecord(row,context){
 const data={...row.classification,...row.details,...context?.fields,occurrence:row.title,description:row.description};
 return Object.fromEntries(graLayout(row.formId).flatMap(f=>{
  if(protectedField(f)||f.fixedValue||typeof data[f.id]!=='string')return [];
  const value=data[f.id].trim();
  if(!value||f.options&&!f.options.includes(value))return [];
  return [[f.id,f.type==='select'?value:protect(value)]];
 }));
}
function protect(value){
 return scrub(value).replace(/\b(?:senha|password|token|login|chave de acesso|lote|número de série)\s*[:=#-]?\s*\S+/giu,'[omitido]')
  .replace(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d\d?:\d\d)\b/g,'[omitido]');
}
function structure(formId,records){
 return graLayout(formId).filter(f=>!protectedField(f)&&!f.fixedValue).map(f=>({
  secao:f.factor?'FATORES CONTRIBUINTES':f.section,id:f.id,campo:f.label,
  reformular:narrativeField(f)&&records.some(r=>r[f.id])
 }));
}
function eventFields(formId,records,edits={},closedOnly=false,reviewed=false){
 const campos={};
 for(const f of graLayout(formId)){
  if(protectedField(f)||f.fixedValue||f.id==='description'||closedOnly&&narrativeField(f))continue;
  const values=records.map(r=>r[f.id]||'');
  if(!values.some(Boolean))continue;
  const distinct=[...new Set(values)];
  const original=distinct.length===1?distinct[0]:values.map((v,i)=>'Relato '+(i+1)+' · '+(v||'Não informado')).join('\n');
  if(f.type==='select')campos[f.id]=original;
  else if(reviewed)campos[f.id]=protect(clean(edits?.[f.id],3000));
  else if(!edits?.[f.id]&&original.length>3000)campos[f.id]='';
  else campos[f.id]=protect(clean(edits?.[f.id]??original,3000));
 }
 return campos;
}
// Reconstruct reviewed fields for legacy cycles separately from the read-only registration view.
async function oldRecords(fc,formId,ids){
 const [rows,contexts]=await Promise.all([
  fc.getMany(ids.map(id=>[reports,id]),['formId','classification','details','title']),
  fc.getMany(ids.map(id=>[reports+'/'+id+'/preparationContext','current']),['fields'])
 ]);
 return new Map(ids.map((id,i)=>[id,rows[i]?.formId===formId?eventRecord(rows[i],contexts[i]):{}]));
}
async function restoreParts(fc,formId,parts){
 const ids=parts.filter(p=>!p.campos).flatMap(p=>p.ids);
 if(!ids.length)return parts;
 const records=await oldRecords(fc,formId,ids);
 return parts.map(p=>p.campos?p:{...p,formId,campos:eventFields(formId,p.ids.map(id=>records.get(id)))});
}
export async function sources(fc,fk,id,selection){
 const root=await fc.get(reports,id);
 if(root?.origin!=='app'||!root.createdAt)invalid();
 const period=month(root);
 const rows=selection?(await fc.getMany(selection.map(k=>[reports,k]))).map((r,i)=>({...r,id:selection[i]})):
  (await fc.list(reports,[{field:'formId',op:'EQUAL',value:root.formId}])).filter(r=>r.origin==='app'&&r.formId===root.formId&&r.createdAt&&month(r)===period);
 if(!rows.length||rows.length>225||rows.some(r=>r.origin!=='app'||r.formId!==root.formId||!r.createdAt||month(r)!==period||!key(r.id)))invalid();
 const [taken,cards,contexts]=await Promise.all([fk.getMany(rows.map(r=>[links,r.id])),
  fc.getMany(rows.map(r=>['occurrenceAnalysisCards',r.id])),
  fc.getMany(rows.map(r=>[reports+'/'+r.id+'/preparationContext','current']),['fields'])]);
 const items=rows.flatMap((r,i)=>!cards[i]||taken[i]||cards[i].analysisStarted||cards[i].analysisClosed||r.analysisStarted||r.analysisClosed?[]:
  [{id:r.id,protocol:occurrenceProtocol(r),data:narrative(r,contexts[i])}]);
 const first=items.find(x=>x.id===id);
 if(!first||selection&&items.length!==selection.length)changed();
 const records=new Map(rows.map((r,i)=>[r.id,eventRecord(r,contexts[i])]));
 return {period,items,formId:root.formId,records};
}
async function generate(ai,uid,kind,period,context,formId){
 if(formId && !Object.hasOwn(graFocus,formId))invalid();
 if(!ai.model.enabled)throw fiError('FI_NOT_READY');
 const large=new TextEncoder().encode(JSON.stringify(context)).length>42000;
 const ticket=await ai.budget.reserve(uid,large);
 if(!ticket)throw fiError('FI_AI_LIMIT',429);
 let usage;
 try{
  const reply=await ai.model.generate({kind,period,context,formId});
  usage=reply.usage;
  return reply.data;
 }catch(e){usage=e.usage;throw fiError('FI_AI_UNAVAILABLE');}
 finally{await ai.budget.settle(ticket,usage).catch(()=>{});}
}
function draft(data){
 if(!Array.isArray(data?.opcoes)||data.opcoes.length!==3)invalid();
 const opcoes=data.opcoes.map(s=>clean(s,600));
 if(new Set(opcoes.map(normalize)).size!==3)invalid();
 return {analise:clean(data.analise,6000),opcoes,compromisso:clean(data.compromisso,700)};
}
function participants(c,policy){
 return c.responses.filter(r=>{
  const p=participation(r.uid,policy);
  return !p.disabled&&!p.optional&&r.at>(p.since||0);
 });
}
function tally(c,rows){
 const counts=c.opcoes.map((_,i)=>rows.filter(r=>r.choice===i).length);
 const max=Math.max(...counts);
 return {counts,total:rows.length,winner:max?counts.indexOf(max):-1,tie:max>0&&counts.filter(n=>n===max).length>1};
}
function freezeCycle(c,at,uid,rows){
 c.closedAt=at;c.closedBy=uid;c.deadline=shiftDateKey(localDateKey(new Date(at)),90);
 c.votes=tally(c,rows);
 c.commitments=rows.map(r=>scrub(r.text));
}
function state(c,actor,at){
 const late=phase=>c.regularizations?.some(r=>r.uid===actor.uid&&r.phase===phase);
 const expired=at>=due(c,1),ackExpired=at>=due(c,2);
 const timing=at?{firstDeadline:firstDeadline(c),expired,ackExpired,regularized:!!late(1),ackRegularized:!!late(2)}:{};
 const since=voluntaryParticipant(actor.uid,actor.scoredPolicy)?0:participation(actor.uid,actor.scoredPolicy).since||0;
 return {...timing,id:c.id,ids:c.ids,protocols:c.protocols,prepared:!!c.result,deadline:c.deadline||'',closedAt:c.closedAt,releasedAt:c.releasedAt,
  responded:c.responses.some(r=>r.uid===actor.uid&&(r.at>since||expired)),ackAt:c.acks.find(r=>r.uid===actor.uid&&(r.at>since||ackExpired))?.at||0};
}
async function award(tx,c,rows,type,cents,actor,at,policy){
 const eligible=rows.filter(r=>!participation(r.uid,policy).disabled);
 if(!eligible.length||!cents)return;
 const ids=eligible.map(r=>'gra-'+digest([c.id,type,r.uid,participation(r.uid,policy).version||0]));
 const cached=await tx.getMany(eligible.flatMap((r,i)=>[['functionalContributionScores',ids[i]],['functionalContributionTotals',r.uid]]));
 for(const [i,r] of eligible.entries()){
  await recordActionCredit({...tx,getMany:async()=>cached.slice(i*2,i*2+2)},{
   id:ids[i],uid:r.uid,source:'occurrences',title:'Ocorrência · '+c.protocols[0]+' · '+type,cents,
   actorUid:actor.uid,timestamp:at,policy:{ruleId:type==='Compromisso'?'gra-commitment':type==='Fase I'?'gra-vote':'gra-ack',ruleVersion:1,...(type==='Compromisso'?{minimumPoints:0}:{creditPoints:1})}});
 }
}
const drafts='functionalGraDrafts';
const draftId=(form,period)=>form+'_'+period;
const editable=(value,max)=>typeof value==='string'&&value.length<=max?value:invalid();
function editParts(saved,parts,formId){
 if(!Array.isArray(parts)||parts.length!==saved.length)changed();
 return saved.map(old=>{
  const item=parts.find(p=>p?.revision===old.revision);
  if(!item||JSON.stringify(item.ids)!==JSON.stringify(old.ids))changed();
  if(!Array.isArray(item.opcoes)||item.opcoes.length!==3)invalid();
  if(old.campos&&!item.campos)changed();
  const campos={...old.campos};
  for(const f of graLayout(formId)){
   if(narrativeField(f)&&Object.hasOwn(campos,f.id)&&item.campos)campos[f.id]=editable(item.campos[f.id],3000);
  }
  return {...old,...(old.campos?{campos}:{}),analise:editable(item.analise,6000),opcoes:item.opcoes.map(x=>editable(x,600)),compromisso:editable(item.compromisso,700)};
 });
}
async function readOrEdit({action,input,fc,fk,graReports,uid,guard,now}){
 const [root]=await fc.getMany([[reports,input.id]],['formId','createdAt','origin']);
 if(root?.origin!=='app'||!getOccurrenceForm(root.formId)||!root.createdAt||month(root)!==input.period)invalid();
 const doc=draftId(root.formId,input.period);
 if(action==='gra.reviewFields'){
  const saved=await fk.get(drafts,doc);
  if(!saved?.parts?.length||saved.version!==input.version)changed();
  const views=await registrationViews(graReports,root.formId,saved.parts);
  return {parts:views.map(({registro,incomplete},i)=>({revision:saved.parts[i].revision,registro,incomplete}))};
 }
 if(action==='gra.draftRead'){
  const stored=await fk.get(drafts,doc);
  return {version:stored?.version||0,parts:await restoreParts(fc,root.formId,stored?.parts||[])};
 }
 await guard.recheck();
 return fk.transaction(async tx=>{
  const row=await tx.get(drafts,doc);
  if(!row||row.version!==input.version)changed();
  const restored=await restoreParts(fc,root.formId,row.parts);
  const parts=editParts(restored,input.parts,root.formId);
  const version=row.version+1;
  tx.set(drafts,doc,{...row,parts,version,updatedAt:now(),updatedBy:uid});
  return {version};
 });
}
const accessRef=['runtimePolicy','graFolders'];
const administrator=actor=>!actor.participantOnly&&(actor.profile?.role==='administrador_app'||actor.profile?.permissions?.admin===true);
const policyOf=row=>({version:row?.version||0,disabled:row?.disabled||[],months:row?.months||[]});
const readFolders=async db=>policyOf(await db.get(...accessRef));
const unavailable=()=>{throw fiError('GRA_FOLDER_CLOSED',403);};
async function changeFolder({input,fc,fk,actor,guard,now}){
 if(!administrator(actor))forbidden();
 const {path,enabled,version,id}=input;
 if(typeof enabled!=='boolean'||!Number.isSafeInteger(version)||typeof path!=='string'||!path)invalid();
 const fixed=graStaticFolders.has(path);
 if(!fixed){
  if(!key(id))invalid();
  const [row]=await fc.getMany([[reports,id]],['origin','formId','createdAt']);
  if(row?.origin!=='app'||!Number.isFinite(row.createdAt)||path!==graMonthPath(row.formId,month(row)))invalid();
 }
 await guard.recheck();
 return fk.transaction(async tx=>{
  const policy=await readFolders(tx);
  if(policy.version!==version)changed();
  const list=fixed?'disabled':'months';
  const updated=new Set(policy[list]);
  if(fixed?!enabled:enabled)updated.add(path);
  else updated.delete(path);
  policy[list]=[...updated].sort();
  policy.version++;
  tx.set(...accessRef,{...policy,updatedAt:now(),updatedBy:actor.uid});
  return policy;
 });
}
async function checkCycle(db,fc,actor,c){
 const formId=c.formId||(await fc.getMany([[reports,c.ids[0]]],['formId']))[0]?.formId;
 if(!administrator(actor)&&!graPathOpen(await readFolders(db),graMonthPath(formId,c.period)))unavailable();
 return formId;
}
export async function graRequest({directory,fc,fk,source,activity,graReports,guard,actor,action,input,ai,now=Date.now}){
 if(!actor?.uid||!graActions.has(action))forbidden();
 await guard.assertOpen('registros/ocorrencias/analises');
 const {uid}=actor,{id,ids}=input;
 const [profile]=await fc.getMany([['users',uid]],['uid','email','access','active','name','displayName',...(action==='gra.originalAuthors'?['role','permissions.admin']:[])]);
 if(profile?.uid!==uid||!profile.active||!profile.access||profile.email?.toLowerCase()!==actor.email)forbidden();
 if(action==='gra.originalAuthors'){
  // Same restrictions as opening an original report, including the FC administrator check.
  if(!administrator(actor)||!administrator({profile}))forbidden();
  const {formId,period}=input;
  if(!getOccurrenceForm(formId)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||
   !Array.isArray(ids)||!ids.length||ids.length>450||!ids.every(key)||new Set(ids).size!==ids.length)invalid();
  const rows=await graReports.getMany(ids.map(k=>['occurrenceReports',k]),['formId','createdAt','anonymous','authorLabel']);
  const authors=rows.map((row,i)=>{
   if(row&&(row.formId!==formId||!Number.isFinite(row.createdAt)||month(row)!==period))invalid();
   return {id:ids[i],label:occurrenceAuthorLabel(row)};
  });
  await guard.recheck();
  return {authors};
 }
 if(action==='gra.pending'){
  if(Object.keys(input).length)invalid();
  if(participationBlocked(uid,actor.scoredPolicy))forbidden();
  const folders=await readFolders(fk);
  const rows=await activeGraCycles({source,folders,fk});
  const items=rows.map(c=>({...state(c,actor,now()),period:c.period}))
   .filter(c=>(!c.responded&&!c.regularized)||(c.releasedAt&&!c.ackAt&&!c.ackRegularized))
   .map(({ids,...item})=>item);
  await guard.recheck();
  return {items};
 }
 if(action==='gra.participation'){
  if(!administrator(actor))forbidden();
  if(Object.keys(input).length)invalid();
  const folders=await readFolders(fk);
  const summary=await graParticipation({directory,source,activity,folders,fk,policy:actor.scoredPolicy});
  await guard.recheck();
  return summary;
 }
 if(action==='gra.folders')return readFolders(fk);
 if(action==='gra.folderSet')return changeFolder({input,fc,fk,actor,guard,now});
 if(action==='gra.status'){
  if(!Array.isArray(ids)||ids.length>450||!ids.every(key))invalid();
  const review=administrator(actor)&&input.includePeriods===true;
  const policy=await readFolders(fk);
  const hospital=input.origin==='hospital';
  if(!review&&!(hospital?graPathOpen(policy,'hospital'):graHasMonths(policy)))return {periods:[],visible:[],items:[]};
  const dates=await fc.getMany(ids.map(k=>[reports,k]),['createdAt','origin','formId','analysisStarted','analysisClosed']);
  const editor=review||(!hospital&&input.includePeriods===true&&!actor.participantOnly&&await canReviewGraContributions(actor,fc));
  const periods=[],visible=[],allowed=[],forms=new Map();
  for(const [i,row] of dates.entries()){
   if(row?.origin!==(hospital?'hospital':'app'))continue;
   const period=Number.isFinite(row.createdAt)?month(row):'';
   const path=hospital?graFormPath('hospital',row.formId):graMonthPath(row.formId,period);
   if(!review&&!graPathOpen(policy,path))continue;
   if(input.includePeriods===true)periods.push({id:ids[i],period});
   if(editor||hospital||row.analysisStarted||row.analysisClosed)visible.push(ids[i]);
   forms.set(ids[i],row.formId);
   if(!hospital)allowed.push(ids[i]);
  }
  const refs=await fk.getMany(allowed.map(k=>[links,k]));
  const unique=[...new Set(refs.filter(Boolean).map(r=>r.id))];
  const items=(await fk.getMany(unique.map(k=>[cycles,k]))).filter(c=>{
   if(!c)return false;
   const formId=c.formId||forms.get(c.ids.find(k=>forms.has(k)));
   return review||graPathOpen(policy,graMonthPath(formId,c.period));
  }).map(c=>({...state(c,actor,now()),period:c.period}));
  return {periods,visible:[...new Set([...visible,...items.flatMap(c=>c.ids)])],items};
 }
 if(!key(id))invalid();
 const manager=!actor.participantOnly&&await canReviewGraContributions(actor,fc);
 if(!manager&&!['gra.open','gra.vote','gra.ack','gra.regularize'].includes(action))forbidden();
 if(manager&&!administrator(actor)&&!['gra.open','gra.vote','gra.ack','gra.regularize','gra.close','gra.grade','gra.save','gra.finalize'].includes(action)){
  const [row]=await fc.getMany([[reports,id]],['formId','createdAt','origin']);
  if(row?.origin!=='app'||!Number.isFinite(row.createdAt)||!graPathOpen(await readFolders(fk),graMonthPath(row.formId,month(row))))unavailable();
 }
 if(['gra.draftRead','gra.reviewFields','gra.draftSave'].includes(action))return readOrEdit({action,input,fc,fk,graReports,uid,guard,now});
 if(['gra.freezeMonth','gra.reviewMonth','gra.setMonthDeadline'].includes(action)){
  if(!Array.isArray(ids)||ids[0]!==id||ids.length>225||new Set(ids).size!==ids.length||!ids.every(key))invalid();
  const freeze=action==='gra.freezeMonth';
  await guard.recheck();
  return fk.transaction(async tx=>{
   const [settings,...batch]=await tx.getMany([['runtimePolicy','scoredParticipation'],...ids.map(k=>[cycles,k])]);
   const policy=settings?.members||{};
   if(batch.some((c,i)=>!c||c.id!==ids[i]||c.period!==input.period||c.formId!==input.formId))changed();
   await checkCycle(tx,fc,actor,batch[0]);
   const at=now();
   if(action==='gra.setMonthDeadline'){
    const day=input.deadline;
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
      new Date(day).toISOString().slice(0,10)!==day||day<localDateKey(new Date(at)))invalid();
    if(batch.some(c=>c.closedAt||c.regularizations?.some(r=>r.phase===1)))changed();
    for(const c of batch){c.firstDeadline=day;c.deadlineBy=uid;}
    await scheduleGra(tx,batch,1);
    for(const c of batch)tx.set(cycles,c.id,c);
    return {ok:true};
   }
   const items=batch.map(c=>{
    const rows=participants(c,policy);
    if(freeze&&!c.closedAt){
     freezeCycle(c,at,uid,rows);
    }
    return {id:c.id,protocols:c.protocols,prepared:!!c.result,closedAt:c.closedAt,
     ...(!freeze?{responses:rows.map(({uid,name,text,cents})=>({uid,name,text,cents}))}:{})};
   });
   if(freeze){
    await scheduleGra(tx,batch,1);
    for(const c of batch)tx.set(cycles,c.id,c);
   }
   return {items};
  });
 }
 if(action==='gra.prepare'){
  const {period,items:all,formId,records}=await sources(fc,fk,id);
  const saved=await fk.get(drafts,draftId(formId,period));
  const usedIds=new Set(saved?.parts.flatMap(p=>p.ids)||[]);
  const items=all.filter(item=>!usedIds.has(item.id)).map(({id,protocol})=>({id,protocol}));
  if(!items.length)changed();
  if(items.length===1){
   await guard.recheck();
   return {period,groups:[{title:'Análise individual',reason:'Um relato pendente',items}]};
  }
  const {grupos}=await generate(ai,uid,'graRank',period,{relatos:items.map((x,indice)=>({indice,tema:getOccurrenceForm(formId).title,campos:records.get(x.id)}))},formId);
  const used=new Set();
  const groups=grupos.map(g=>{
   if(!g.indices.length)invalid();
   const members=g.indices.map(i=>{
    if(!Number.isInteger(i)||!items[i]||used.has(i))invalid();
    used.add(i);
    return items[i];
   });
   return {title:clean(g.tema,200),reason:clean(g.motivo,800),items:members};
  });
  if(used.size!==items.length)invalid();
  await guard.recheck();
  return {period,groups};
 }
 if(action==='gra.publishMonth'){
  const {parts}=input;
  if(!Array.isArray(parts)||!parts.length||parts.length>225)invalid();
  const {period,items,formId,records}=await sources(fc,fk,id);
  const available=new Map(items.map(x=>[x.id,x]));
  if(period!==input.period)changed();
  const createdAt=now();
  const planned=parts.map(part=>{
   if(!Array.isArray(part?.ids)||!part.ids.length)invalid();
   const group=part.ids.map(k=>{
    if(!key(k)||!available.has(k))changed();
    const item=available.get(k);
    available.delete(k);
    return item;
   });
   if(part.revision!==digest(group))changed();
   return {formId,id:part.ids[0],ids:part.ids,period,protocols:group.map(x=>x.protocol),...draft(part),
    campos:eventFields(formId,part.ids.map(k=>records.get(k)),part.campos,!part.campos,true),
    createdBy:uid,createdAt,responses:[],acks:[],closedAt:0,releasedAt:0};
  });
  if(available.size)changed();
  await guard.recheck();
  if(!await canReviewGraContributions(actor,fc))forbidden();
  return fk.transaction(async tx=>{
   const doc=draftId(formId,period),saved=await tx.get(drafts,doc);
   if((saved?.version||0)!==(input.version??0))changed();
   if(saved&&digest(editParts(saved.parts,parts,formId))!==digest(saved.parts))changed();
   if((await tx.getMany(items.map(x=>[links,x.id]))).some(Boolean))changed();
   await scheduleGra(tx,planned,1);
   // The FI service may create and update FK documents, but cannot delete them.
   // Retain the version guard without retaining a second copy of the published text.
   if(saved)tx.set(drafts,doc,{formId,period,version:saved.version+1,parts:[],publishedAt:createdAt,updatedAt:createdAt,updatedBy:uid});
   for(const cycle of planned){
    for(const k of cycle.ids)tx.create(links,k,{id:cycle.id});
    tx.create(cycles,cycle.id,cycle);
   }
   return {ok:true,count:planned.length};
  });
 }
 if(action==='gra.generate'||action==='gra.publish'){
  if(!Array.isArray(ids)||!ids.length||ids[0]!==id||!ids.every(key)||new Set(ids).size!==ids.length)invalid();
  const {period,items,formId,records}=await sources(fc,fk,id,ids);
  const relatos=ids.map(k=>records.get(k));
  const doc=draftId(formId,period);
  const revision=digest(items);
  if(action==='gra.generate'){
   if(input.persist){
    const saved=await fk.get(drafts,doc);
    if(saved?.parts.some(p=>p.ids.some(k=>ids.includes(k))))changed();
   }
   const result=await generate(ai,uid,'graStart',period,{estrutura:structure(formId,relatos),relatos},formId);
   const part={revision,...draft(result),ids,formId,campos:eventFields(formId,relatos,result.campos)};
   if(!input.persist)return part;
   await guard.recheck();
   if(!await canReviewGraContributions(actor,fc))forbidden();
   return fk.transaction(async tx=>{
    const [row,...taken]=await tx.getMany([[drafts,doc],...ids.map(k=>[links,k])]);
    const prior=row?.parts||[];
    if(taken.some(Boolean)||prior.some(p=>p.ids.some(k=>ids.includes(k))))changed();
    const version=(row?.version||0)+1;
    tx.set(drafts,doc,{formId,period,version,parts:[...prior,part],updatedBy:uid,updatedAt:now()});
    return {...part,version};
   });
  }
  if(input.revision!==revision)changed();
  const cycle={formId,id,ids,period,protocols:items.map(x=>x.protocol),...draft(input),
   campos:eventFields(formId,relatos,input.campos,!input.campos,true),createdBy:uid,createdAt:now(),
   responses:[],acks:[],closedAt:0,releasedAt:0};
  await guard.recheck();
  return fk.transaction(async tx=>{
   if((await tx.get(drafts,doc))?.parts?.length||(await tx.getMany(ids.map(k=>[links,k]))).some(Boolean))changed();
   await scheduleGra(tx,[cycle],1);
   for(const k of ids)tx.create(links,k,{id});
   tx.create(cycles,id,cycle);
   return {ok:true};
  });
 }
 if(action==='gra.open'){
  const c=await fk.get(cycles,id);
  if(!c)changed();
  const formId=await checkCycle(fk,fc,actor,c);
  const rows=participants(c,actor.scoredPolicy);
  const previous=c.campos?null:await oldRecords(fc,formId,c.ids);
  const campos=c.campos||eventFields(formId,c.ids.map(k=>previous.get(k)),{},true);
  const [{registro,incomplete,redact}]=await registrationViews(graReports,formId,[c]);
  const reviewed=Object.fromEntries(Object.entries(campos).map(([k,v])=>[k,redact(v)]));
  return {...state(c,actor,now()),formId,registro,incomplete,campos:reviewed,legacy:!c.campos,period:c.period,
   analise:redact(c.analise),opcoes:c.opcoes.map(redact),compromisso:redact(c.compromisso),manager,version:c.version||0,
   blocked:participationBlocked(uid,actor.scoredPolicy),
   ...(manager?{responses:rows}:{}),
   ...(manager||c.releasedAt?{result:c.result||null,votes:c.votes||tally(c,rows),deadline:c.deadline||''}:{})};
 }
 await guard.recheck();
 const frozen=await fk.transaction(async tx=>{
  const [c,settings]=await tx.getMany([[cycles,id],['runtimePolicy','scoredParticipation']]);
  if(!c)changed();
  await checkCycle(tx,fc,actor,c);
  const policy=settings?.members||{},at=now();
  const rows=participants(c,policy);
  if(action==='gra.regularize'){
   const phase=input.phase;
   if(participationBlocked(uid,policy))forbidden();
   if(![1,2].includes(phase)||at<due(c,phase)||(phase===2&&!c.releasedAt)||
     (phase===1?c.responses:c.acks).some(r=>r.uid===uid)||c.regularizations?.some(r=>r.uid===uid&&r.phase===phase))changed();
   if(phase===1&&![0,1,2].includes(input.choice))invalid();
   (c.regularizations??=[]).push({uid,phase,at,...(phase===1?{choice:input.choice,text:clean(input.text,1200)}:{})});
  }else if(action==='gra.vote'||action==='gra.ack'){
   if(participationBlocked(uid,policy))forbidden();
   const vote=action==='gra.vote',list=vote?c.responses:c.acks;
   if((vote?c.closedAt:!c.releasedAt)||at>=due(c,vote?1:2))changed();
   const prior=list.findIndex(r=>r.uid===uid);
   if(prior>=0){
    if(voluntaryParticipant(uid,policy)||list[prior].at>(participation(uid,policy).since||0))changed();
    list.splice(prior,1);
   }
   const r={uid,at};
   if(vote){
    if(![0,1,2].includes(input.choice))invalid();
    Object.assign(r,{choice:input.choice,text:clean(input.text,1200),name:profile.displayName||profile.name||actor.profile.displayName||'Participante'});
   }
   list.push(r);
   await award(tx,c,[r],vote?'Fase I':'Ciência da Fase II',100,actor,at,policy);
  }else if(action==='gra.close'){
   if(c.result||c.releasedAt)changed();
   if(!c.closedAt){
    freezeCycle(c,at,uid,rows);
    await scheduleGra(tx,[c],1);
    tx.set(cycles,id,c);
   }
   return c;
  }else if(action==='gra.grade'){
   if(!c.closedAt||!Number.isInteger(input.cents)||input.cents<0||input.cents>100000)invalid();
   const selected=rows.filter(r=>r.cents==null&&(input.target==='group'||input.target===r.uid));
   if(!selected.length)changed();
   if(input.target==='group')selected.push(...c.responses.filter(r=>r.cents==null&&earnsPrivateCredit(r.uid,r.at,policy)));
   await award(tx,c,selected,'Compromisso',input.cents,actor,at,policy);
   for(const r of selected)Object.assign(r,{cents:input.cents,gradedBy:uid,gradedAt:at});
  }else if(action==='gra.save'||action==='gra.finalize'){
   if(!c.result||c.releasedAt||input.version!==c.version)changed();
   const release=action==='gra.finalize';
   if(input.deadline!==undefined){
    const day=input.deadline;
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
      new Date(day).toISOString().slice(0,10)!==day||day<localDateKey(new Date(c.closedAt)))invalid();
    c.deadline=day;
   }
   Object.assign(c.result,{acao2:clean(input.acao2),esperado:clean(input.esperado),
    observado:release||input.observado?clean(input.observado):''});
   c.version++;c.editedBy=uid;
   if(release){
    if(c.deadline<localDateKey(new Date(at)))invalid();
    c.releasedAt=at;c.releasedBy=uid;
    await scheduleGra(tx,[c],2);
   }
  }else invalid();
  tx.set(cycles,id,c);
  return {ok:true};
 });
 if(action!=='gra.close')return frozen;
 const c=frozen;
 const result=await generate(ai,uid,'graClose',c.period,{campos:Object.fromEntries(Object.entries(c.campos||{}).map(([k,v])=>[k,protect(v)])),
  analise:scrub(c.analise),acoes:c.opcoes.map(scrub),
  pergunta:scrub(c.compromisso),votos:c.votes.counts,empate:c.votes.tie,
  prioridade:c.votes.winner<0?'Sem votos':scrub(c.opcoes[c.votes.winner]),respostas:c.commitments,prazo:c.deadline},c.formId||getOccurrenceForm((await fc.get(reports,c.ids[0]))?.formId)?.id);
 await guard.recheck();
 if(!await canReviewGraContributions(actor,fc))forbidden();
 return fk.transaction(async tx=>{
  const current=await tx.get(cycles,id);
  if(!current||current.result||current.closedAt!==c.closedAt)changed();
  current.result={acao1:c.votes.total?clean(result.acao1):'Não houve compromissos registrados pela equipe.',
   analise:clean(result.analise),acao2:clean(result.acao2),esperado:clean(result.esperado),observado:''};
  current.version=1;delete current.commitments;
  tx.set(cycles,id,current);
  return {ok:true};
 });
}
