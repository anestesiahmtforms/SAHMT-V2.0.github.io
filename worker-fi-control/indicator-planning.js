import {quarterlyActions} from './quarterly-indicators.js';
import {fiError} from './store.js';
import {indicatorPrompt} from './indicator-prompt.js';
import {buildCalendar,days,indicators,kind,labelDate,monitor,ranges,title,validSchedule} from '../src/indicator-calendar.js';
import {localDateKey} from '../src/schedule-date.js';

export const plans='functionalIndicatorPlanning';
const config='control';
const operations={
  status:[], toggle:['enabled','version'], read:['year'], prepare:['year'],
  update:['year','id','version','dates','target','expected','measurement','revision'],
  review:['year','version'], document:['year','number']
};
export const planningActions=Object.keys(operations).map(k=>'satisfaction.plan.'+k).concat(quarterlyActions);
const invalid=()=>{throw fiError('FI_INPUT_INVALID',400)};
const stale=()=>{throw fiError('SATISFACTION_CHANGED',409)};
const allowed=state=>{if(state?.enabled!==true)throw fiError('FOLDER_DISABLED',403)};
const percent=n=>Number.isFinite(n)&&n>=0&&n<=100;
const status=v=>({enabled:v?.enabled===true,version:v?.version??0});
const edition='functionalSatisfaction';
const report='functionalSatisfactionReports';

export const nextPlan=(year,previous)=>{
  const cycles=buildCalendar(year).map(({id,dates})=>{
    const prior=previous.cycles.find(c=>c.id===id.replace(String(year),String(year-1)))||
      previous.cycles.find(c=>kind(c.id)===kind(id));
    if(!prior)stale();
    const measured=percent(prior.measurement);
    return {id,dates,expected:null,target:prior.target,baseline:measured?prior.measurement:prior.baseline,
      source:measured?prior.id:prior.source,sourceRevision:measured?prior.measuredRevision:prior.sourceRevision,
      priority:prior.priority,reason:measured?'Rever a prioridade à luz da nova medição.':prior.reason,
      finding:measured?'Última medição registrada pela gestão. Consulte o relatório para conferir a distribuição.':prior.finding,
      measurement:null};
  });
  return {year,version:1,owner:previous.owner,cycles,
    summary:'Proposta anual a partir do último período disponível. Validar cada meta com a respectiva área e revisar a disponibilidade da equipe.'};
};

async function snapshot(fk,plan,guard){
  const today=localDateKey();
  const cycles=plan.cycles;
  const order=cycles.map(c=>c.id);
  const blocked=new Set();
  for(const id of order){
    try{await guard.assertOpen(kind(id)==='customer'?'indicadores/satisfacao-cliente':'indicadores/gestao-pessoas/'+kind(id));}
    catch(e){if(e.code!=='FOLDER_DISABLED')throw e;blocked.add(id);}
  }
  const ids=order.filter(id=>!blocked.has(id));
  const rows=ids.length?await fk.getMany(ids.map(id=>[edition,id]),
    ['period','revision','enabled','releaseDate','releasedAt','manager.name','masterCycle']):[];
  const live=cycles.map(c=>{
    const row=rows[ids.indexOf(c.id)];
    if(blocked.has(c.id))return {blocked:true};
    if(!row?.enabled||row.period!==c.id)return {published:false};
    const m=row.masterCycle||{};
    return {published:true,revision:row.revision,manager:row.manager?.name||null,
      completed:m.completed??null,seen:m.seen??null,suggestions:m.suggestions??null,
      approved:!!(m.plan||m.actionOne),evidence:!!(m.effect?.evidence||m.actionOne),evaluated:!!(m.effect?.assessment||m.actionOne&&row.releasedAt&&m.outcome),
      measured:m.effect?.after??null,deadline:m.deadline||m.plan?.deadline||null,
      released:!!row.releasedAt,releaseDate:row.releaseDate||null};
  });
  return {today,plan,live};
}

// Count both opening and closing dates. Administrative milestones can share
// a day without two surveys or participation windows overlapping.
export function reviewCalendar(cycles){
  const scheduled=cycles.filter(c=>c.dates);
  if(!scheduled.length)return 'Histórico sem calendário de participação. Consulte os resultados do exercício.';
  const windows=scheduled.flatMap(({id,dates})=>ranges.map(([start,end,label])=>({
    name:label+' de '+title(id),start:dates[start],end:dates[end],length:days(dates[start],dates[end])+1
  }))).sort((a,b)=>a.start.localeCompare(b.start));
  const lengths=windows.map(w=>w.length),shortest=Math.min(...lengths),longest=Math.max(...lengths);
  const duration=shortest===longest?'de '+shortest+' dias cada':'com duração de '+shortest+' a '+longest+' dias';
  const summary=[windows.length+' janelas '+duration+', contando a abertura e o encerramento.'];
  const crossings=[];
  for(let i=0;i<windows.length;i++){
    const w=windows[i];
    for(let j=i+1;j<windows.length&&windows[j].start<=w.end;j++){
      const other=windows[j];
      crossings.push('Sobreposição entre '+w.name+' e '+other.name+' em '+labelDate(other.start)+'.');
    }
  }
  if(crossings.length)summary.push(...crossings.slice(0,3));
  else summary.push('Sem sobreposição entre coletas e participações nas duas fases.');
  const {months,alerts}=monitor(scheduled);
  const milestones=new Map();
  for(const month of months)for(const {date,id,label} of month.events){
    if(!milestones.has(date))milestones.set(date,[]);
    const task=label==='Reavaliar efetividade'?'reavaliação':label.charAt(0).toLowerCase()+label.slice(1);
    milestones.get(date).push(task+' de '+title(id));
  }
  for(const [date,list] of milestones)if(list.length>1)summary.push(labelDate(date)+' reúne '+list.join(' e ')+'.');
  for(const {id,dates} of scheduled){
    const gap=days(dates.measure,dates.second);
    if(gap<=2)summary.push(title(id)+' tem apenas '+gap+(gap===1?' dia':' dias')+' entre a reavaliação e a Fase II. Reserve tempo para validar as evidências.');
  }
  summary.push(...alerts.filter(alert=>!alert.includes(' coincide com ')).slice(0,3));
  if(scheduled.length<cycles.length)summary.push('Algumas fichas ainda não têm datas.');
  return summary.join(' ');
}

// Only the server can form the AI input. No names, free text, survey answers, receipts or identifiable suggestions.
export function aggregateContext({plan,live}){
  const indicatorCount=new Set(plan.cycles.map(c=>kind(c.id))).size;
  return {year:plan.year,historical:!!plan.historical,indicatorCount,cycleCount:plan.cycles.length,cycles:plan.cycles.map((c,i)=>{
    const s=live[i],metric=indicators[kind(c.id)];
    return {id:c.id,name:title(c.id),metric:metric.metric,lowerIsBetter:!!metric.lower,
      reference:c.source,baseline:c.baseline,target:c.target,
      targetMinusBaselinePP:percent(c.baseline)&&percent(c.target)?Number((c.target-c.baseline).toFixed(2)):null,
      plannedPriority:['Alta','Atenção'].includes(c.priority)?c.priority:null,
      measurement:s.published&&s.revision===c.measuredRevision?c.measurement:null,
      published:!!s.published,approved:!!s.approved,evaluated:!!s.evaluated,released:!!s.released};
  })};
}

function reviewSummary({year,historical,indicatorCount,cycleCount,cycles}){
  const count=indicatorCount+' '+(indicatorCount===1?'indicador':'indicadores')+' em '+cycleCount+' '+(cycleCount===1?'ciclo':'ciclos');
  const measured=cycles.filter(c=>percent(c.measurement));
  const onTarget=measured.filter(c=>c.lowerIsBetter?c.measurement<=c.target:c.measurement>=c.target);
  const semesters=cycles.filter(c=>kind(c.id)==='customer').length===2?' Satisfação do Cliente tem uma edição por semestre.':'';
  const opening=year+' · '+count+'.'+semesters;
  if(historical)return opening+' Os resultados históricos servem de referência para as metas propostas para '+(year+1)+'.';
  if(!measured.length)return opening+' As medições do exercício estão em aberto. As referências históricas servem de base para as metas propostas para '+year+'.';
  return opening+' Com medição · '+measured.length+'. Na meta · '+onTarget.length+'. Fora da meta · '+(measured.length-onTarget.length)+'. A medir · '+(cycleCount-measured.length)+'.';
}

export function annualReview(plan,number,review,stamp){
  const {year,version,owner,cycles}=plan;
  return {year,version,number,owner,cycles:cycles.map(({id,target,dates})=>({id,target,dates:dates??null})),review,...stamp};
}

export async function planningRequest({actor,action,input,fk,guard,clock,ai}){
  const op=action.slice('satisfaction.plan.'.length);
  const required=operations[op];
  if(!required||!input||Object.keys(input).length!==required.length||!required.every(k=>Object.hasOwn(input,k)))invalid();
  const {year,version,id}=input;
  if(required.includes('year')&&(!Number.isInteger(year)||year<2026||year>2099))invalid();
  const key=String(year);
  const stamp={updatedBy:actor.uid,updatedAt:clock()};
  if(op==='status')return status(await fk.get(plans,config));
  if(op==='toggle'){
    if(typeof input.enabled!=='boolean')invalid();
    return fk.transaction(async tx=>{
      const current=status(await tx.get(plans,config));
      if(version!==current.version)stale();
      const next={enabled:input.enabled,version:version+1};
      tx.set(plans,config,{...next,...stamp});
      return next;
    });
  }
  if(op==='prepare'||op==='update'){
    await fk.transaction(async tx=>{
      const [control,plan]=await tx.getMany([[plans,config],[plans,key]]);
      allowed(control);
      if(op==='prepare'){
        if(plan||year<=2026)stale();
        const earlier=await tx.get(plans,String(year-1));
        if(!earlier)stale();
        tx.create(plans,key,{...nextPlan(year,earlier),...stamp});
        return;
      }
      if(!plan||plan.version!==version||!Number.isInteger(version)||plan.year!==year||plan.historical)stale();
      const cycle=plan.cycles.find(c=>c.id===id);
      if(!cycle||!validSchedule(year,input.dates)||!percent(input.target)||
        !(input.expected===null||Number.isInteger(input.expected)&&input.expected>0&&input.expected<=10000))invalid();
      if(input.measurement!==cycle.measurement||input.revision!==null){
        if(!percent(input.measurement))invalid();
        await guard.assertOpen(kind(id)==='customer'?'indicadores/satisfacao-cliente':'indicadores/gestao-pessoas/'+kind(id));
        const [row,source]=await tx.getMany([[edition,id],[report,id]]);
        if(!row?.enabled||row.period!==id||source?.period!==id||!row.revision||source.revision!==row.revision||input.revision!==row.revision)stale();
        Object.assign(cycle,{measurement:input.measurement,measuredRevision:row.revision,measuredAt:clock()});
      }
      Object.assign(cycle,{target:input.target,expected:input.expected,dates:input.dates});
      tx.set(plans,key,{...plan,version:version+1,...stamp});
    });
  }
  const [control,plan]=await fk.getMany([[plans,config],[plans,key]]);
  if(!plan&&op==='read')return {...status(control),plan:null};
  if(!plan||plan.year!==year)stale();
  if(op==='document'){
    const {number}=input;
    if(!Number.isSafeInteger(number)||number<1||number>(plan.reviewCount||0))invalid();
    const doc=await fk.get(plans,'review-'+year+'-'+number);
    if(doc?.year!==year||doc.number!==number||!doc.review)stale();
    const {version,cycles,review,owner,savedAt,imported}=doc;
    return {year,number,version,cycles,review,owner,savedAt,imported:!!imported};
  }
  if(op==='review'){
    allowed(control);
    if(version!==plan.version)stale();
    if(!ai?.model?.enabled)throw fiError('FI_AI_DISABLED',503);
  }
  const data=await snapshot(fk,plan,guard);
  if(op!=='review'){
    const {owner,cycles,summary,historical=false}=plan;
    return {...status(control),today:data.today,live:data.live,prompt:indicatorPrompt,
      plan:{owner,cycles,summary,historical,year,version:plan.version,reviewCount:plan.reviewCount||0}};
  }
  const reservation=await ai.budget.reserve(actor.uid);
  if(!reservation)throw fiError('FI_AI_BUDGET',429);
  let usage,review;
  try{
    const context=aggregateContext(data);
    const response=await ai.model.generate({kind:'indicators',period:key,context});
    usage=response.usage;
    const {priorities,attention}=response.data;
    const summary=reviewSummary(context);
    const balance=reviewCalendar(plan.cycles);
    if(![summary,balance,priorities,attention].every(x=>typeof x==='string'&&x.trim()&&x.length<=3600))throw Error();
    review={summary,balance,priorities,attention};
  }catch(e){
    usage??=e.usage;
    throw fiError('FI_AI_UNAVAILABLE',503);
  }finally{await ai.budget.settle(reservation,usage);}
  return fk.transaction(async tx=>{
    const [current,latest]=await tx.getMany([[plans,config],[plans,key]]);
    allowed(current);
    if(current.version!==control.version||latest?.year!==year||latest.version!==version)stale();
    const number=(latest.reviewCount||0)+1;
    const doc=annualReview(plan,number,review,{savedAt:clock(),savedBy:actor.uid});
    tx.create(plans,'review-'+year+'-'+number,doc);
    tx.set(plans,key,{...latest,reviewCount:number});
    return {...review,number};
  });
}
