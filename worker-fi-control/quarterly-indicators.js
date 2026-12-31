import {publishTransaction} from './fd-publication.js';
import {safetySources} from './rop-safety-sources.js';
import {isRiskMap,checkMap,riskReview,planDraft} from '../src/risk-map.js';
import {criticalReview} from './critical-review.js';
import {Buffer} from 'node:buffer';
import {safetyEvidence} from './safety-evidence.js';
import {validSafety,safetyId} from '../src/rop-safety-template.js';
import {prepareQuality,reviewEvidence,reviewMeasured} from './quality-report.js';
import {monthlyMean,usesMonthlyMean} from '../src/quarterly-months.js';
import {fiError} from './store.js';
import {validateQuestion} from './indicator-question.js';
import {reportPeriod,peopleIndicators,fileFamily,periodOptions,periodKey,quarterEnded,families,quarterFor,quarterKey,cycleMonthRange,cycleValueLabels,quarterLabels,rate,goal,quarterlyAccessPath} from '../src/quarterly-catalog.js';
import {localDateKey} from '../src/schedule-date.js';
import {qualityQuarterlyIndicatorIds} from '../src/other-indicators.js';

const prefix='satisfaction.quarter.';
export const quarterlyActions=['list','inspect','draft','toggle','assign','safety','riskMap'].map(k=>prefix+k);
const periods='functionalSatisfaction',reports='functionalSatisfactionReports';
const invalid=()=>{throw fiError('FI_INPUT_INVALID',400);};
const stale=()=>{throw fiError('SATISFACTION_CHANGED',409);};
// Firestore does not accept arrays nested directly inside arrays (table rows).
// Keep the version and publication fields queryable, and encode only the exhibits.
function packDraft(draft){
  if(!draft?.riskVersion)return draft;
  const {blocks,preview,...rest}=draft;
  return {...rest,mapExhibits:JSON.stringify({blocks,preview})};
}
function unpackDraft(draft){
  if(!draft?.mapExhibits)return draft;
  const {mapExhibits,...rest}=draft;
  return {...rest,...JSON.parse(mapExhibits)};
}
const rateValid=v=>v===null||Number.isFinite(v)&&v>=0&&v<=1e8;
export async function quarterOpen(guard,item){
  await guard.assertOpen('indicadores');
  await guard.assertOpen(quarterlyAccessPath(item));
  if(item.family==='qmentum')await guard.assertOpen('registros/analises-indicadores');
}

function contextFor(item,values,provisional=false){
  if(typeof provisional!=='boolean')invalid();
  if(!Array.isArray(values)||!values.every(rateValid))invalid();
  const monthly=usesMonthlyMean(item.family);
  if(monthly){
    const monthCount=cycleMonthRange(item).length,labels=cycleValueLabels(item),mean=monthlyMean(values.slice(0,monthCount));
    const max=item.id==='strategic-ocupacao-das-agendas'?1e8:100;
    if(values.length!==labels.length||mean===null||values.some(v=>v!==null&&v>max)||item.q===1&&values.at(-1)!==null)invalid();
    values=[...values.slice(0,monthCount),mean,values.at(-1)];
  }else if(values.length!==5||!values.slice(0,4).some(Number.isFinite))invalid();
  const labels=monthly?cycleValueLabels(item):quarterLabels(item.q);
  const results=values.map((v,i)=>({label:labels[i],value:v===null?null:Number(v.toFixed(6))}));
  const {target,direction,inclusive}=item;
  return {...(monthly?{method:'monthlyMean'}:{}),family:item.family,name:item.title,group:qualityQuarterlyIndicatorIds.includes(item.id)?'Indicadores da Qualidade':families[item.family],period:item.label,unit:'%',provisional,target,direction,inclusive,results};
}
function evidence(item,facts){
  const rows=facts.results.filter(r=>r.value!=null).map(r=>({...r,display:rate(r.value)}));
  return [{type:'title',text:item.title},{type:'p',text:facts.group+' · '+item.label},
    {type:'h2',text:item.cadence==='quarterly'?'Resultados do trimestre':'Resultados do período'},{type:'p',text:goal(item)},
    {type:'bars',text:'Resultados disponíveis',scale:Math.max(1,...rows.map(r=>r.value)),rows},
    {type:'table',rows:[['Período','Resultado'],...facts.results.map(r=>[r.label,rate(r.value)])]},
    ...(facts.method==='monthlyMean'?[{type:'p',text:'A média do período é a soma dos percentuais mensais disponíveis, dividida pelo número de meses registrados. Cada mês tem o mesmo peso.'}]:[]),
    {type:'p',text:facts.provisional?'Resultados provisórios. Confira as medições na origem antes de concluir sobre a meta.':'Fonte · Resultados agregados informados pela gestão. Ausência de medição não equivale a zero.'}];
}
async function generate(ai,uid,item,facts,revision){
  if(!ai?.model?.enabled)throw fiError('FI_AI_DISABLED',503);
  const ticket=await ai.budget.reserve(uid);
  if(!ticket)throw fiError('FI_AI_BUDGET',429);
  let usage;
  try{
    const reply=await ai.model.generate({kind:item.cadence==='quarterly'?'quarter':'period',period:item.period,context:facts});
    usage=reply.usage;
    const {diagnosis,items,personalPrompt}=reply.data;
    if(personalPrompt!==undefined&&(typeof personalPrompt!=='string'||!personalPrompt.trim()||personalPrompt.length>500))throw Error();
    if(typeof diagnosis!=='string'||!diagnosis.trim()||diagnosis.length>3600)throw Error();
    const quiz=validateQuestion({items},revision);
    return {diagnosis:diagnosis.trim(),items:quiz.items,personalPrompt:personalPrompt?.trim()||
      'O que você fará pessoalmente a partir de agora para melhorar ou manter o resultado de “'+item.title+'”? Quando começará e como vai conferir o efeito?'};
  }catch(error){
    usage??=error.usage;
    throw fiError('FI_AI_UNAVAILABLE',503);
  }finally{await ai.budget.settle(ticket,usage);}
}

export async function quarterlyRequest({safetyFc,safetyReads,plans,actor,admin,action,input,ai,fk,guard,clock,people,member}){
  const op=action.slice(prefix.length);
  if(!input||typeof input!=='object')invalid();
  if(op==='list'){
    const {year,id}=input;
    const person=peopleIndicators.find(i=>i.id===id);
    const scope=id===undefined?null:person?reportPeriod(periodKey(person,year,1)):quarterFor(quarterKey(year,1,id));
    if(!Number.isInteger(year)||year<2026||year>2099||Object.keys(input).length!==(scope?2:1)||
       (id!==undefined&&(!scope||scope.archived||typeof id!=='string')))invalid();
    // A manual administrative review uses exactly the same gate as satisfaction.open.
    // An inactive parent never grants participation or permission to publish.
    const readable=async check=>{
      try{await check();return true;}
      catch(error){if(error.code!=='FOLDER_DISABLED'||!admin)throw error;return false;}
    };
    const open=await readable(()=>scope?quarterOpen(guard,scope):guard.assertOpen('indicadores'));
    if(person){
      const [owner,row]=await fk.getMany([[plans,'owner-'+scope.period],[periods,scope.period]],['period','enabled','manager.uid']);
      const allowed=open&&!actor.participantOnly&&actor.uid&&(row||owner)?.manager?.uid===actor.uid?[1]:[];
      return {available:row?.enabled&&row.period===scope.period?[scope.period]:[],allowed,reviewOnly:!open};
    }
    const index=await fk.get(plans,'quarters-'+year);
    const available=[],today=localDateKey(new Date(clock())),paths=new Map();
    for(const period of index?.active||[]){
      const item=quarterFor(period);
      if(item?.archived||item?.year!==year||scope&&item.id!==scope.id||!quarterEnded(item,today))continue;
      if(!admin){
        const path=quarterlyAccessPath(item);
        if(!paths.has(path)){
          try{await quarterOpen(guard,item);paths.set(path,true);}
          catch(e){if(e.code!=='FOLDER_DISABLED')throw e;paths.set(path,false);}
        }
        if(!paths.get(path))continue;
      }
      available.push(period);
    }
    if(open&&scope&&fileFamily(scope.family)&&!admin&&!actor.participantOnly){
      const options=periodOptions(scope);
      const rows=await fk.getMany(options.flatMap(({index})=>{
        const id=periodKey(scope,year,index);
        return [[plans,'owner-'+id],[periods,id]];
      }),['manager.uid']);
      const allowed=options.filter((_,i)=>(rows[2*i+1]||rows[2*i])?.manager?.uid===actor.uid).map(o=>o.index);
      if(allowed.length)return {available,allowed};
    }
    return open?{available}:{available,reviewOnly:true};
  }
  const {period,version,enabled,values,provisional=false}=input,item=reportPeriod(period);
  const qualityPeriod=item&&fileFamily(item.family)&&!item.archived&&!item.legacyPeriod&&item.period===period;
  const deny=()=>{throw fiError('FI_FORBIDDEN',403);};
  if(!admin&&(!qualityPeriod||actor.participantOnly||!actor.uid))deny();
  if(!item||item.archived||Object.keys(input).length!==(op==='inspect'?1:op==='draft'&&Object.hasOwn(input,'provisional')?4:3))invalid();
  const key=[plans,'draft-'+period],state=[periods,period],result=[reports,period],config=[plans,'control'];
  const ownerKey=[plans,'owner-'+period];
  const authorize=(owner,row)=>{
    const record=row||owner;
    if(!admin&&record?.manager?.uid!==actor.uid)deny();
    return record;
  };
  const safety=qualityPeriod&&item.family==='rops'&&item.id===safetyId;
  const safetyKey=[plans,'safety-'+period];
  const risk=qualityPeriod&&isRiskMap(item);
  const riskKey=[plans,'risk-'+period];
  if(op==='riskMap'){
    if(!risk||actor.participantOnly||!actor.uid)deny();
    if(!Number.isSafeInteger(version)||version<0||checkMap(input.data,item.year))invalid();
    await quarterOpen(guard,item);
    await guard.recheck?.();
    return fk.transaction(async tx=>{
      const [owner,row,old]=await tx.getMany([ownerKey,state,riskKey]);
      authorize(owner,row);
      if(row||(old?.version||0)!==version)stale();
      const updatedAt=clock();
      tx.set(...riskKey,{period,version:version+1,updatedAt,updatedBy:actor.uid,body:JSON.stringify(input.data)});
      return {version:version+1,updatedAt};
    });
  }
  if(op==='safety'){
    if(!safety||actor.participantOnly||!actor.uid)deny();
    if(!Number.isSafeInteger(version)||version<0||!validSafety(input.data))invalid();
    if(!admin)await quarterOpen(guard,item);
    await guard.recheck?.();
    return fk.transaction(async tx=>{
      const [owner,row,old]=await tx.getMany([ownerKey,state,safetyKey]);
      authorize(owner,row);
      if((old?.version||0)!==version)stale();
      const updatedAt=clock();
      tx.set(...safetyKey,{period,version:version+1,updatedAt,updatedBy:actor.uid,data:input.data});
      return {version:version+1,updatedAt};
    });
  }
  if(op==='assign'){
    if(!admin||!qualityPeriod)deny();
    if(!Number.isSafeInteger(version)||version<0||!Object.hasOwn(input,'uid'))invalid();
    await quarterOpen(guard,item);
    const manager=input.uid===null?null:await member(input.uid);
    await guard.recheck?.();
    return fk.transaction(async tx=>{
      const [owner,row]=await tx.getMany([ownerKey,state]);
      const old=row||owner;
      const stamp=(old?.version||0)*2+Number(!!row);
      if(stamp!==version||old?.masterCycle?.plan)stale();
      const next={...old,manager,period,version:(old?.version||0)+1,updatedBy:actor.uid,updatedAt:clock()};
      tx.set(...(row?state:ownerKey),next);
      return {manager,version:stamp+2};
    });
  }
  if(op==='inspect'){
    let paused=false;
    try{await quarterOpen(guard,item);}
    catch(error){if(error.code!=='FOLDER_DISABLED')throw error;paused=true;}
    if(qualityPeriod){
      if(paused&&!admin)deny();
      const [owner,row,stored,report]=await fk.getMany([ownerKey,state,key,...(safety?[safetyKey]:risk?[riskKey]:[])]);
      const record=authorize(owner,row);
      const draft=unpackDraft(stored);
      const sources=safety&&safetyFc?await safetySources({fc:safetyFc,safetyReads,admin,fk,item,guard,clock}):null;
      const locked=!!record?.masterCycle?.plan||paused;
      const list=admin&&!locked?await people.list('users',[{field:'active',op:'EQUAL',value:true}],501):[];
      const candidates=list.filter(u=>u.id===u.uid&&u.active&&u.access&&u.displayName)
        .map(u=>({uid:u.uid,name:u.displayName})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
      const riskMap=risk&&report?{version:report.version,updatedAt:report.updatedAt,data:JSON.parse(report.body)}:null;
      return {...(riskMap?{riskMap}:{}),...(sources?{sources}:{}),...(safety&&report?{safety:{version:report.version,updatedAt:report.updatedAt,data:report.data}}:{}),draft:draft||(row?{published:true,enabled:!!row.enabled,existing:true}:null),paused,assignment:{manager:record?.manager||null,editable:admin&&!locked,
        people:candidates,version:(record?.version||0)*2+Number(!!row)}};
    }
    const draft=await fk.get(...key);
    return {draft:draft||null,paused};
  }
  if(!Number.isSafeInteger(version)||version<0)invalid();
  const now=clock();
  const check=(control,draft)=>{
    if(control?.enabled!==true)throw fiError('FOLDER_DISABLED',403);
    if((draft?.version||0)!==version)stale();
  };
  const quality=qualityPeriod&&(!['strategy','rops'].includes(item.family)||Object.hasOwn(input,'file'));
  if(!admin&&op==='draft'&&!quality)deny();
  if(item.family==='people'&&enabled===true&&item.year>Number(localDateKey(new Date(now)).slice(0,4)))invalid();
  if(item.family!=='people'&&((op==='draft'&&!quality)||enabled===true)&&!quarterEnded(item,localDateKey(new Date(now))))invalid();
  if(op==='draft'){
    await quarterOpen(guard,item);
    if(item.family==='others'&&!quality)invalid();
    if(quality&&(!input.file||Object.hasOwn(input,'values')||Object.hasOwn(input,'provisional')))invalid();
    const facts=quality?null:contextFor(item,values,provisional);
    const [control,draft,owner,published]=await fk.getMany([config,key,...qualityPeriod?[ownerKey,state]:[]]);
    authorize(owner,published);
    const previewOnly=safety&&admin&&input.file?.previewOnly===true;
    if(safety&&(!quality||!Number.isSafeInteger(input.file?.safetyVersion)||Object.keys(input.file).length!==(previewOnly?2:1)))invalid();
    check(control,draft);
    if(draft?.published||published)stale();
    const revision=period+'-v'+(version+1);
    let file=input.file;
    const fromForm=safety&&quality&&Object.hasOwn(file,'safetyVersion');
    let structured;
    if(fromForm){
      const report=await fk.get(...safetyKey);
      if(!report||report.version!==file.safetyVersion)stale();
      if(!Object.entries(report.data).some(([k,v])=>/^[abc]\d+$/.test(k)&&v.trim()))invalid();
      structured=safetyEvidence(item,report.data);
    }
    const fromMap=risk&&quality&&Object.hasOwn(file,'riskVersion');
    let content;
    if(fromMap){
      const record=await fk.get(...riskKey);
      if(!record||record.version!==file.riskVersion)stale();
      const data=JSON.parse(record.body);
      if(checkMap(data,item.year))invalid();
      const review=riskReview(data);
      const {quality:summary,diagnosis,personalPrompt,blocks}=review;
      const preview=await criticalReview({fk,plans,row:{period,quality:summary,masterCycle:{diagnosis,personalPrompt}},blocks});
      content={...review,preview,items:validateQuestion(review,revision).items,riskVersion:record.version,riskPlan:planDraft(data)};
    }else if(fromForm){
      content=await reviewMeasured({ai,item,actor,revision,fk,plans,...structured});
    }else content=quality?await prepareQuality({ai,item,actor,file,revision,fk,plans}):
      item.family==='qmentum'?await reviewEvidence({ai,item,actor,revision,fk,plans,blocks:evidence(item,facts),target:goal(item),facts}):
      await generate(ai,actor.uid,item,facts,revision);
    await guard.recheck?.();
    if(previewOnly)return {simulation:content};
    return fk.transaction(async tx=>{
      const [current,existing,row,currentOwner]=await tx.getMany([config,key,state,...qualityPeriod?[ownerKey]:[]]);
      authorize(currentOwner,row);
      check(current,existing);
      if(current.version!==control.version||row||existing?.published)stale();
      if(fromForm&&(await tx.get(...safetyKey))?.version!==input.file.safetyVersion)stale();
      if(fromMap&&(await tx.get(...riskKey))?.version!==file.riskVersion)stale();
      const next={...content,...(fromForm?{safetyVersion:input.file.safetyVersion}:{}),period,version:version+1,revision,values:quality?[]:facts.results.map(r=>r.value),provisional,enabled:false,published:false,createdAt:now,createdBy:actor.uid};
      tx.set(...key,packDraft(next));
      return {draft:next};
    });
  }
  if(op!=='toggle'||typeof enabled!=='boolean')invalid();
  if(!admin&&!enabled)deny();
  if(enabled)await quarterOpen(guard,item);
  const index=[plans,'quarters-'+item.year];
  return publishTransaction(fk,async(tx,stage)=>{
    const [control,stored,registry,row,owner]=await tx.getMany([config,key,index,state,...qualityPeriod?[ownerKey]:[]]);
    authorize(owner,row);
    const draft=unpackDraft(stored);
    if(!admin&&row)deny();
    check(control,draft);
    if(!draft||draft.period!==period||draft.enabled===enabled||draft.published!==!!row)stale();
    const stamp={updatedBy:actor.uid,updatedAt:now};
    if(row){
      if(row.revision!==draft.revision||row.period!==period||row.enabled!==draft.enabled)stale();
      tx.set(...state,{...row,...stamp,enabled,version:row.version+1});
    }else{
      if(safety&&draft.safetyVersion&&(await tx.get(...safetyKey))?.version!==draft.safetyVersion)stale();
      if(risk&&draft.riskVersion&&(await tx.get(...riskKey))?.version!==draft.riskVersion)stale();
      const {revision,diagnosis,items}=draft;
      if((item.family==='others'||item.family==='people'||!admin)&&!draft.quality)stale();
      const blocks=draft.quality?draft.blocks:evidence(item,contextFor(item,draft.values,draft.provisional));
      const edition={period,revision,body:JSON.stringify(blocks),...stamp};
      tx.create(...result,edition);
      tx.create(...state,{period,revision,fdDigest:stage(edition),enabled,version:1,manager:owner?.manager||null,actions:[],comments:[],
        ...(draft.quality?{quality:draft.quality}:{}),phaseQuestion:validateQuestion({items},revision),masterCycle:{completed:0,seen:0,suggestions:0,diagnosis,...(risk&&draft.riskPlan?{riskPlan:draft.riskPlan}:{}),...(draft.personalPrompt?{personalPrompt:draft.personalPrompt}:{})},...stamp});
    }
    const active=new Set(registry?.active||[]);
    if(enabled)active.add(period);else active.delete(period);
    if(item.family!=='people')tx.set(...index,{active:[...active],...stamp});
    const next={...draft,...stamp,enabled,published:true,version:version+1};
    tx.set(...key,packDraft(next));
    return {draft:next};
  });
}
