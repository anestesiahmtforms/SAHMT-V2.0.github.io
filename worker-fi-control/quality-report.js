import {extractFile} from './customer-data.js';
import {topics} from './quality-prompts.js';
import {fiError} from './store.js';
import {validateQuestion} from './indicator-question.js';
import {criticalReview,priorPeriod} from './critical-review.js';
import {reportPeriod} from '../src/quarterly-catalog.js';
const normalized=v=>v.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
export function compareSeries(current,earlier,currentLabel,priorLabel){
 const comparisons=[];
 const titleKey=(s,period)=>{
  const year=period.match(/20\d{2}/)?.[0];
  return normalized(s).replace(/\s*[-·–—,(/]?\s*(?:ano de )?(20\d{2})\)?$/i,(part,y)=>y===year?'':part).trim();
 };
 for(const chart of current.filter(b=>b.series)){
  const matches=earlier.filter(b=>b.series&&titleKey(b.series,priorLabel)===titleKey(chart.series,currentLabel)&&normalized(b.unit)===normalized(chart.unit)&&normalized(b.base)===normalized(chart.base));
  if(matches.length!==1||/não informad|desconhecid|indisponível/i.test(chart.base))continue;
  const rows=[];
  for(const row of chart.rows){
   const before=matches[0].rows.filter(b=>normalized(b.label)===normalized(row.label));
   if(before.length!==1||chart.rows.filter(b=>normalized(b.label)===normalized(row.label)).length!==1)continue;
   const delta=Number((row.value-before[0].value).toFixed(6));
   const unit=chart.unit==='%'?'p.p.':chart.unit;
   rows.push({...before[0],label:row.label+' · '+priorLabel},
    {...row,label:row.label+' · '+currentLabel,display:row.display+' ('+(delta>0?'+':'')+delta.toLocaleString('pt-BR',{maximumFractionDigits:6})+' '+unit+')'});
  }
  if(rows.length)comparisons.push({type:'bars',text:'Comparativo · '+chart.text,scale:Math.max(chart.scale,matches[0].scale),rows});
 }
 return comparisons;
}
const invalid=()=>{throw fiError('SURVEY_DOCUMENT_INVALID',400);};
const clean=(v,max=500)=>{
 if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x08\x0b-\x1f]/.test(v))invalid();
 return v.trim();
};
export async function prepareQuality({ai,item,actor,file,revision,fk,plans}){
 if(!Object.hasOwn(topics,item.id)||item.legacyPeriod)invalid();
 if(!ai?.model?.enabled)throw fiError('FI_AI_DISABLED',503);
 const raw=await extractFile(ai,actor.uid,item.period,file,item.id);
 const {charts}=raw;
 if(!Array.isArray(charts)||!charts.length||charts.length>30)invalid();
 const target=clean(raw.target),collection=clean(raw.collection);
 const blocks=[{type:'title',text:item.title},{type:'p',text:item.label+' · '+collection}];
 let count=0;
 for(const chart of charts){
  const sourceUnit=clean(chart.unit,80);
  const unit=/^(%|percentual|porcentagem)$/i.test(sourceUnit)?'%':sourceUnit;
  const series=clean(chart.title),base=clean(chart.base);
  if(!Array.isArray(chart.rows)||!chart.rows.length||chart.rows.length>80)invalid();
  const rows=chart.rows.map(({label,value,count:quantity=-1})=>{
   if(!Number.isFinite(value)||value<0||value>1e9||(/^(%|percentual|porcentagem)$/i.test(unit)&&value>100))invalid();
   if(!Number.isSafeInteger(quantity)||quantity< -1||quantity>1e9)invalid();
   count++;
   const amount=quantity>=0&&unit==='%'?'n='+quantity+' · ':'';
   return {label:clean(label,250),value,display:amount+value.toLocaleString('pt-BR',{maximumFractionDigits:6})+' '+unit};
  });
  blocks.push({type:'bars',series,base,unit,text:series+' · '+base,scale:unit==='%'?100:Math.max(1,...rows.map(r=>r.value)),rows});
 }
 if(count<1)invalid();
 return reviewMeasured({ai,item,actor,revision,fk,plans,blocks,target,extra:[{type:'p',text:clean(raw.evidence,3000)}]});
}
export async function reviewMeasured({ai,item,actor,revision,fk,plans,blocks,target,extra=[]}){
 const prior=priorPeriod(item.period);
 const [status]=await fk.getMany([['functionalSatisfaction',prior]],['period','enabled','revision','quality.result']);
 const previous=status?.enabled&&status.period===prior&&status.quality?.result?{period:prior,result:status.quality.result}:null;
 if(previous&&reportPeriod(prior)){
  const [report]=await fk.getMany([['functionalSatisfactionReports',prior]],['period','revision','body']);
  if(report?.period===prior&&report.revision===status.revision){
   const comparisons=compareSeries(blocks,JSON.parse(report.body),item.label,reportPeriod(prior).label);
   blocks.push(...comparisons);
   if(!comparisons.length)blocks.push({type:'p',text:'O relatório anterior não tem séries com as mesmas unidades, bases e rótulos para comparação direta.'});
  }
 }
 blocks.push(...extra);
 return reviewEvidence({ai,item,actor,revision,fk,plans,blocks,target,previous});
}

export async function reviewEvidence({ai,item,actor,revision,fk,plans,blocks,target,previous,facts}){
 if(!ai?.model?.enabled)throw fiError('FI_AI_DISABLED',503);
 const ticket=await ai.budget.reserve(actor.uid);
 if(!ticket)throw fiError('FI_AI_BUDGET',429);
 let usage,stage='provider';
 try{
  const reply=await ai.model.generate({kind:'quality',id:item.id,period:item.period,context:{...facts,name:item.title,period:item.label,target,blocks,previous}});
  usage=reply.usage;stage='fields';
  const d=item.id==='relatorios-trimestrais'
   ?JSON.parse(JSON.stringify(reply.data),(_,v)=>typeof v==='string'?v.replace(/\s+/g,' ').trim():v)
   :reply.data;
  if(!Array.isArray(d.problems)||d.problems.length>3)invalid();
  const problems=d.problems.map(p=>({name:clean(p.name),process:clean(p.process),check:clean(p.check),action:clean(p.action)}));
  const quality={target,efficacy:clean(d.efficacy,1000),result:clean(d.result,900),comparison:clean(d.comparison,900),criterion:clean(d.criterion,900),priority:problems.length?clean(d.priority,900):'',problems};
  const diagnosis=clean(d.diagnosis,3600),personalPrompt=clean(d.personalPrompt);
  stage='questions';
  const {items}=validateQuestion({items:d.items},revision);
  stage='references';
  const numbers=new Set(blocks.filter(b=>b.series||item.family==='qmentum'&&b.type==='bars').flatMap(b=>b.rows.filter(r=>item.family!=='qmentum'||r.label!=='Trimestre anterior').flatMap(r=>r.display.startsWith('n=')?[r.value,Number(r.display.slice(2).split(' ')[0])]:[r.value])));
  for(const q of items){
   const cited=q.explanation.match(/\d+(?:[.,]\d+)?/g)||[];
   if(!cited.some(v=>numbers.has(Number(v.replace(',','.'))))||/não (mede|informa|apresenta)|não foi (avaliad|medid)|não há dados/i.test(q.options[q.correct]))invalid();
  }
  stage='preview';
  const preview=await criticalReview({fk,plans,row:{period:item.period,quality,masterCycle:{diagnosis,personalPrompt}},blocks});
  return {quality,blocks,preview,diagnosis,personalPrompt,items};
 }catch(error){
  if(item.id==='relatorios-trimestrais')console.warn('safety-review',stage,error.code||'unavailable',!!usage);
  usage??=error.usage;throw fiError('FI_AI_UNAVAILABLE',503);}
 finally{await ai.budget.settle(ticket,usage);}
}
