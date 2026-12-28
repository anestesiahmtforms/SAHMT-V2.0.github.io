import {createHash} from 'node:crypto';
import {graFocus} from './gra-prompts.js';
import {fiError} from './store.js';
import {canReviewGraContributions} from './contributions.js';
import {recordActionCredit} from './action-credit.js';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import {occurrenceProtocol,getOccurrenceForm,occurrenceActionFollowupFields,OCCURRENCE_PRIVATE_FIELDS} from '../src/occurrence-schema.js';
import {participation,participationBlocked} from '../src/activity-eligibility.js';

export const graActions=new Set('status draftRead draftSave prepare generate publish publishMonth open vote close grade save finalize ack'.split(' ').map(k=>'gra.'+k));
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
 return {period,items,formId:root.formId};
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
  return !p.disabled&&r.at>(p.since||0);
 });
}
function tally(c,rows){
 const counts=c.opcoes.map((_,i)=>rows.filter(r=>r.choice===i).length);
 const max=Math.max(...counts);
 return {counts,total:rows.length,winner:max?counts.indexOf(max):-1,tie:max>0&&counts.filter(n=>n===max).length>1};
}
function state(c,actor){
 const since=participation(actor.uid,actor.scoredPolicy).since||0;
 return {id:c.id,ids:c.ids,protocols:c.protocols,closedAt:c.closedAt,releasedAt:c.releasedAt,
  responded:c.responses.some(r=>r.uid===actor.uid&&r.at>since),ackAt:c.acks.find(r=>r.uid===actor.uid&&r.at>since)?.at||0};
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
function editParts(saved,parts){
 if(!Array.isArray(parts)||parts.length!==saved.length)changed();
 return saved.map(old=>{
  const item=parts.find(p=>p?.revision===old.revision);
  if(!item||JSON.stringify(item.ids)!==JSON.stringify(old.ids))changed();
  if(!Array.isArray(item.opcoes)||item.opcoes.length!==3)invalid();
  return {...old,analise:editable(item.analise,6000),opcoes:item.opcoes.map(x=>editable(x,600)),compromisso:editable(item.compromisso,700)};
 });
}
async function readOrEdit({action,input,fc,fk,uid,guard,now}){
 const [root]=await fc.getMany([[reports,input.id]],['formId','createdAt','origin']);
 if(root?.origin!=='app'||!getOccurrenceForm(root.formId)||!root.createdAt||month(root)!==input.period)invalid();
 const doc=draftId(root.formId,input.period);
 if(action==='gra.draftRead'){
  const row=await fk.get(drafts,doc);
  return {version:row?.version||0,parts:row?.parts||[]};
 }
 await guard.recheck();
 return fk.transaction(async tx=>{
  const row=await tx.get(drafts,doc);
  if(!row||row.version!==input.version)changed();
  const parts=editParts(row.parts,input.parts);
  const version=row.version+1;
  tx.set(drafts,doc,{...row,parts,version,updatedAt:now(),updatedBy:uid});
  return {version};
 });
}
export async function graRequest({fc,fk,guard,actor,action,input,ai,now=Date.now}){
 if(!actor?.uid||!graActions.has(action))forbidden();
 await guard.assertOpen('registros/ocorrencias/analises');
 const {uid}=actor,{id,ids}=input;
 const [profile]=await fc.getMany([['users',uid]],['uid','email','access','active','name','displayName']);
 if(profile?.uid!==uid||!profile.active||!profile.access||profile.email?.toLowerCase()!==actor.email)forbidden();
 if(action==='gra.status'){
  if(!Array.isArray(ids)||ids.length>450||!ids.every(key))invalid();
  const [refs,dates]=await Promise.all([fk.getMany(ids.map(k=>[links,k])),
   input.includePeriods===true?fc.getMany(ids.map(k=>[reports,k]),['createdAt','origin']):[]]);
  const periods=dates.map((r,i)=>({id:ids[i],period:r?.origin==='app'&&Number.isFinite(r.createdAt)?month(r):''}));
  const unique=[...new Set(refs.filter(Boolean).map(r=>r.id))];
  return {periods,items:(await fk.getMany(unique.map(k=>[cycles,k]))).filter(Boolean).map(c=>state(c,actor))};
 }
 if(!key(id))invalid();
 const manager=!actor.participantOnly&&await canReviewGraContributions(actor,fc);
 if(!manager&&!['gra.open','gra.vote','gra.ack'].includes(action))forbidden();
 if(action==='gra.draftRead'||action==='gra.draftSave')return readOrEdit({action,input,fc,fk,uid,guard,now});
 if(action==='gra.prepare'){
  const {period,items:all,formId}=await sources(fc,fk,id);
  const saved=await fk.get(drafts,draftId(formId,period));
  const usedIds=new Set(saved?.parts.flatMap(p=>p.ids)||[]);
  const items=all.filter(item=>!usedIds.has(item.id));
  if(!items.length)changed();
  if(items.length===1){
   await guard.recheck();
   return {period,groups:[{title:'Análise individual',reason:'Um relato pendente',items}]};
  }
  const {grupos}=await generate(ai,uid,'graRank',period,{relatos:items.map((x,indice)=>({indice,...x.data}))},formId);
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
  const {period,items,formId}=await sources(fc,fk,id);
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
    createdBy:uid,createdAt,responses:[],acks:[],closedAt:0,releasedAt:0};
  });
  if(available.size)changed();
  await guard.recheck();
  if(!await canReviewGraContributions(actor,fc))forbidden();
  return fk.transaction(async tx=>{
   const doc=draftId(formId,period),saved=await tx.get(drafts,doc);
   if((saved?.version||0)!==(input.version??0))changed();
   if(saved&&digest(editParts(saved.parts,parts))!==digest(saved.parts))changed();
   if((await tx.getMany(items.map(x=>[links,x.id]))).some(Boolean))changed();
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
  const {period,items,formId}=await sources(fc,fk,id,ids);
  const doc=draftId(formId,period);
  const revision=digest(items);
  if(action==='gra.generate'){
   if(input.persist){
    const saved=await fk.get(drafts,doc);
    if(saved?.parts.some(p=>p.ids.some(k=>ids.includes(k))))changed();
   }
   const result=await generate(ai,uid,'graStart',period,{relatos:items.map(x=>x.data)},formId);
   const part={revision,...draft(result),ids};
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
  const cycle={formId,id,ids,period,protocols:items.map(x=>x.protocol),...draft(input),createdBy:uid,createdAt:now(),
   responses:[],acks:[],closedAt:0,releasedAt:0};
  await guard.recheck();
  return fk.transaction(async tx=>{
   if((await tx.get(drafts,doc))?.parts?.length||(await tx.getMany(ids.map(k=>[links,k]))).some(Boolean))changed();
   for(const k of ids)tx.create(links,k,{id});
   tx.create(cycles,id,cycle);
   return {ok:true};
  });
 }
 if(action==='gra.open'){
  const c=await fk.get(cycles,id);
  if(!c)changed();
  const rows=participants(c,actor.scoredPolicy);
  return {...state(c,actor),period:c.period,analise:c.analise,opcoes:c.opcoes,compromisso:c.compromisso,manager,version:c.version||0,
   blocked:participationBlocked(uid,actor.scoredPolicy),
   ...(manager?{responses:rows}:{}),
   ...(manager||c.releasedAt?{result:c.result||null,votes:c.votes||tally(c,rows),deadline:c.deadline||''}:{})};
 }
 await guard.recheck();
 const frozen=await fk.transaction(async tx=>{
  const [c,settings]=await tx.getMany([[cycles,id],['runtimePolicy','scoredParticipation']]);
  if(!c)changed();
  const policy=settings?.members||{},at=now();
  const rows=participants(c,policy);
  if(action==='gra.vote'||action==='gra.ack'){
   if(participationBlocked(uid,policy))forbidden();
   const vote=action==='gra.vote',list=vote?c.responses:c.acks;
   if(vote?c.closedAt:!c.releasedAt)changed();
   const prior=list.findIndex(r=>r.uid===uid);
   if(prior>=0){
    if(list[prior].at>(participation(uid,policy).since||0))changed();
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
    c.closedAt=at;c.closedBy=uid;c.deadline=shiftDateKey(localDateKey(new Date(at)),90);
    c.votes=tally(c,rows);
    c.commitments=rows.map(r=>scrub(r.text));
    tx.set(cycles,id,c);
   }
   return c;
  }else if(action==='gra.grade'){
   if(!c.closedAt||!Number.isInteger(input.cents)||input.cents<0||input.cents>100000)invalid();
   const selected=rows.filter(r=>r.cents==null&&(input.target==='group'||input.target===r.uid));
   if(!selected.length)changed();
   await award(tx,c,selected,'Compromisso',input.cents,actor,at,policy);
   for(const r of selected)Object.assign(r,{cents:input.cents,gradedBy:uid,gradedAt:at});
  }else if(action==='gra.save'||action==='gra.finalize'){
   if(!c.result||c.releasedAt||input.version!==c.version)changed();
   const release=action==='gra.finalize';
   Object.assign(c.result,{acao2:clean(input.acao2),esperado:clean(input.esperado),
    observado:release||input.observado?clean(input.observado):''});
   c.version++;c.editedBy=uid;
   if(release){c.releasedAt=at;c.releasedBy=uid;}
  }else invalid();
  tx.set(cycles,id,c);
  return {ok:true};
 });
 if(action!=='gra.close')return frozen;
 const c=frozen;
 const result=await generate(ai,uid,'graClose',c.period,{analise:scrub(c.analise),acoes:c.opcoes.map(scrub),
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
