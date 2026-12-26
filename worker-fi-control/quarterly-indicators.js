import {prepareQuality} from './quality-report.js';
import {monthlyMean,usesMonthlyMean} from '../src/quarterly-months.js';
import {fiError} from './store.js';
import {validateQuestion} from './indicator-question.js';
import {quarterEnded,families,quarterFor,quarterKey,cycleMonthRange,cycleValueLabels,quarterLabels,rate,goal,quarterlyAccessPath} from '../src/quarterly-catalog.js';
import {localDateKey} from '../src/schedule-date.js';
import {qualityQuarterlyIndicatorIds} from '../src/other-indicators.js';

const prefix='satisfaction.quarter.';
export const quarterlyActions=['list','inspect','draft','toggle'].map(k=>prefix+k);
const periods='functionalSatisfaction',reports='functionalSatisfactionReports';
const invalid=()=>{throw fiError('FI_INPUT_INVALID',400);};
const stale=()=>{throw fiError('SATISFACTION_CHANGED',409);};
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

export async function quarterlyRequest({plans,actor,admin,action,input,ai,fk,guard,clock}){
  const op=action.slice(prefix.length);
  if(!input||typeof input!=='object')invalid();
  if(op==='list'){
    const {year,id}=input;
    const scope=id===undefined?null:quarterFor(quarterKey(year,1,id));
    if(!Number.isInteger(year)||year<2026||year>2099||Object.keys(input).length!==(scope?2:1)||
       (id!==undefined&&(!scope||scope.archived||typeof id!=='string')))invalid();
    // A manual administrative review uses exactly the same gate as satisfaction.open.
    // An inactive parent never grants participation or permission to publish.
    const readable=async check=>{
      try{await check();return true;}
      catch(error){if(error.code!=='FOLDER_DISABLED'||!admin)throw error;return false;}
    };
    const open=await readable(()=>scope?quarterOpen(guard,scope):guard.assertOpen('indicadores'));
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
    return open?{available}:{available,reviewOnly:true};
  }
  if(!admin)throw fiError('FI_FORBIDDEN',403);
  const {period,version,enabled,values,provisional=false}=input,item=quarterFor(period);
  if(!item||item.archived||Object.keys(input).length!==(op==='inspect'?1:op==='draft'&&Object.hasOwn(input,'provisional')?4:3))invalid();
  const key=[plans,'draft-'+period],state=[periods,period],result=[reports,period],config=[plans,'control'];
  if(op==='inspect'){
    let paused=false;
    try{await quarterOpen(guard,item);}
    catch(error){if(error.code!=='FOLDER_DISABLED')throw error;paused=true;}
    const draft=await fk.get(...key);
    return {draft:draft||null,paused};
  }
  if(!Number.isSafeInteger(version)||version<0)invalid();
  const now=clock();
  const check=(control,draft)=>{
    if(control?.enabled!==true)throw fiError('FOLDER_DISABLED',403);
    if((draft?.version||0)!==version)stale();
  };
  if(((op==='draft'&&item.family!=='others')||enabled===true)&&!quarterEnded(item,localDateKey(new Date(now))))invalid();
  if(op==='draft'){
    await quarterOpen(guard,item);
    const quality=item.family==='others';
    if(quality&&(!input.file||Object.hasOwn(input,'values')||Object.hasOwn(input,'provisional')))invalid();
    const facts=quality?null:contextFor(item,values,provisional);
    const [control,draft]=await fk.getMany([config,key]);
    check(control,draft);
    if(draft?.published)stale();
    const revision=period+'-v'+(version+1);
    const content=quality?await prepareQuality({ai,item,actor,file:input.file,revision,fk,plans}):await generate(ai,actor.uid,item,facts,revision);
    await guard.recheck?.();
    return fk.transaction(async tx=>{
      const [current,existing,row]=await tx.getMany([config,key,state]);
      check(current,existing);
      if(current.version!==control.version||row||existing?.published)stale();
      const next={...content,period,version:version+1,revision,values:quality?[]:facts.results.map(r=>r.value),provisional,enabled:false,published:false,createdAt:now,createdBy:actor.uid};
      tx.set(...key,next);
      return {draft:next};
    });
  }
  if(op!=='toggle'||typeof enabled!=='boolean')invalid();
  if(enabled)await quarterOpen(guard,item);
  const index=[plans,'quarters-'+item.year];
  return fk.transaction(async tx=>{
    const [control,draft,registry,row]=await tx.getMany([config,key,index,state]);
    check(control,draft);
    if(!draft||draft.period!==period||draft.enabled===enabled||draft.published!==!!row)stale();
    const stamp={updatedBy:actor.uid,updatedAt:now};
    if(row){
      if(row.revision!==draft.revision||row.period!==period||row.enabled!==draft.enabled)stale();
      tx.set(...state,{...row,...stamp,enabled,version:row.version+1});
    }else{
      const {revision,diagnosis,items}=draft;
      if(item.family==='others'&&!draft.quality)stale();
      const blocks=draft.quality?draft.blocks:evidence(item,contextFor(item,draft.values,draft.provisional));
      tx.create(...result,{period,revision,body:JSON.stringify(blocks),...stamp});
      tx.create(...state,{period,revision,enabled,version:1,manager:null,actions:[],comments:[],
        ...(draft.quality?{quality:draft.quality}:{}),phaseQuestion:validateQuestion({items},revision),masterCycle:{completed:0,seen:0,suggestions:0,diagnosis,...(draft.personalPrompt?{personalPrompt:draft.personalPrompt}:{})},...stamp});
    }
    const active=new Set(registry?.active||[]);
    if(enabled)active.add(period);else active.delete(period);
    tx.set(...index,{active:[...active],...stamp});
    const next={...draft,...stamp,enabled,published:true,version:version+1};
    tx.set(...key,next);
    return {draft:next};
  });
}
