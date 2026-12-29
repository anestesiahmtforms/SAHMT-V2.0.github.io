import {indicatorDay,indicatorWeek} from '../src/indicator-week.js';
import {quarterFor,quarterEnded,monthLabels} from '../src/quarterly-catalog.js';

// Only these aggregate percentages can appear outside the panel. Never forward report prose.
const survey=[
 ['Segurança durante a anestesia','Sim','dos clientes relataram segurança durante a anestesia.'],
 ['Satisfação na recuperação','Sim','dos clientes ficaram satisfeitos na recuperação.'],
 ['Clareza das orientações pós-anestésicas','Sim','dos clientes consideraram claras as orientações pós-anestésicas.'],
 ['Recomendação','Promotores','dos clientes foram classificados como promotores no NPS.']
];
function percentage(row){
 const match=/^(?:\d+ · )?(\d+(?:[,.]\d{1,8})?)%$/.exec(row?.display);
 if(!match||!Number.isFinite(row.value)||row.value<0||row.value>100)return null;
 const number=match[1].replace(',','.');
 if(Math.abs(Number(number)-row.value)>0.500001*10**-(number.split('.')[1]?.length||0))return null;
 return number.replace('.',',')+'%';
}
async function published(fk,period){
 const [state,report]=await fk.getMany([['functionalSatisfaction',period],['functionalSatisfactionReports',period]],['period','enabled','revision','body']);
 if(state?.enabled!==true||!state.revision||state.period!==period||report?.period!==period||state.revision!==report.revision)return [];
 try{
  const blocks=JSON.parse(report.body);
  return blocks.filter(b=>b?.type==='bars'&&Array.isArray(b.rows));
 }catch{return [];}
}
// A Home pode ensinar antes da abertura da atividade. Nunca projete perguntas,
// alternativas, letras do gabarito, respostas pessoais ou documentos restritos.
function excerpt(value,max=190){
 const text=typeof value==='string'?value.replace(/\s+/g,' ').trim():'';
 if(!text||text.length>max||/[<>@]|https?:|www\.|\d{8,}|\b(?:gabarito|alternativa|opção|letra)\s*(?:correta\s*)?[:–-]?\s*[a-e]\b/i.test(text))return null;
 return text;
}
async function quizLesson(fk,slot){
 const [bank]=await fk.getMany([['functionalQuiz','bank']],['items']);
 const items=(bank?.items||[]).filter(q=>q?.origin==='documents'&&q.restricted===false&&
  excerpt(q.sourceTitle,78)&&excerpt(q.comment)&&Number.isInteger(q.correct)&&q.options?.[q.correct]);
 if(!items.length)return null;
 items.sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const item=items[slot%items.length];
 return {kind:'quiz',title:excerpt(item.sourceTitle,78),explanation:excerpt(item.comment)};
}
async function indicatorLesson(fk,period,title,label,slot){
 const [row]=await fk.getMany([['functionalSatisfaction',period]],['period','phaseQuestion.items']);
 const items=row?.phaseQuestion?.items;
 if(row?.period!==period||!Array.isArray(items)||items.length!==4)return null;
 const texts=items.filter(q=>Number.isInteger(q?.correct)&&q.options?.length===4&&q.options[q.correct])
  .map(q=>excerpt(q.explanation)).filter(Boolean);
 if(!texts.length)return null;
 return {kind:'indicator',title,period:label,explanation:texts[slot%texts.length]};
}
export async function dailyHighlight(fk,now,lessons=false){
 const {number,date,year}=indicatorDay(now);
 const years=[year,year-1].filter(y=>y>=2026);
 const cycle=Math.floor(number/4);
 async function customer(slot){
  for(const y of years)for(const semester of [2,1]){
   if(date.slice(0,7)<=y+(semester===2?'-12':'-06'))continue;
   const bars=await published(fk,y+'-'+semester);
   const options=[];
   for(const [topic,label,description] of survey){
    const value=percentage(bars.find(b=>b.text===topic)?.rows.find(r=>r?.label===label));
    if(value)options.push({value,description,period:semester+'º sem. '+y});
   }
   if(options.length)return options[slot%options.length];
  }
 }
 let catalog;
 async function clinicalCatalog(){
  if(catalog)return catalog;
  const plans=await fk.getMany(years.map(y=>['functionalIndicatorPlanning','quarters-'+y]),['active']);
  const latest=new Map();
  plans.forEach((plan,i)=>{
   for(const key of plan?.active||[]){
    const item=quarterFor(key);
    if(item?.year!==years[i]||!/^QM\d{2}$/.test(item.id)||item.archived||item.legacyPeriod||!quarterEnded(item,date))continue;
    if(!latest.has(item.id)||latest.get(item.id).period<key)latest.set(item.id,item);
   }
  });
  return catalog=[...latest.values()].sort((a,b)=>a.id.localeCompare(b.id));
 }
 async function clinical(){
  const items=await clinicalCatalog();
  for(let i=0;i<Math.min(3,items.length);i++){
   const item=items[(number-cycle+i)%items.length];
   const bars=await published(fk,item.period);
   const measures=[];
   for(const month of monthLabels.slice(3*item.q-3,3*item.q).reverse()){
    const value=percentage(bars.flatMap(b=>b.rows).find(r=>r?.label===month));
    if(value)measures.push({value,description:item.title,period:month+' '+item.year});
   }
   if(measures.length)return measures[items.length===1?number%measures.length:0];
  }
 }
 async function learn(){
  if(number%4===0)return quizLesson(fk,cycle);
  if(number%4!==2)return null;
  if(cycle%3===0){
   for(const y of years)for(const semester of [2,1]){
    if(date.slice(0,7)<=y+(semester===2?'-12':'-06'))continue;
    const lesson=await indicatorLesson(fk,y+'-'+semester,'Pesquisa de Satisfação do Cliente',
     semester+'º semestre de '+y,Math.floor(cycle/3));
    if(lesson)return lesson;
   }
  }
  const items=await clinicalCatalog();
  if(!items.length)return null;
  const item=items[(cycle-Math.floor(cycle/3))%items.length];
  return indicatorLesson(fk,item.period,item.title,item.q+'º trimestre de '+item.year,cycle);
 }
 // Older clients only understand percentages. A missing comment never blocks the card.
 const lesson=lessons&&await learn().catch(()=>null);
 const highlight=lesson||(number%4===3?await customer(lessons?cycle+1:cycle)||await clinical():await clinical()||await customer(number));
 return {day:date,week:indicatorWeek(now).number,highlight:highlight||null};
}

// One shared, short-lived projection per worker. Authentication still runs on every request.
const cache=new Map();
export async function homeHighlight(fk,now,lessons=false){
 const {date}=indicatorDay(now);
 const cached=cache.get(lessons);
 if(cached?.date===date&&now<cached.until)return cached.data;
 const data=dailyHighlight(fk,now,lessons);
 cache.set(lessons,{date,until:now+900000,data});
 try{return await data;}
 catch(error){if(cache.get(lessons)?.data===data)cache.delete(lessons);throw error;}
}
