import {indicatorWeek} from '../src/indicator-week.js';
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
export async function weeklyHighlight(fk,now){
 const {number,monday,year}=indicatorWeek(now);
 const years=[year,year-1].filter(y=>y>=2026);
 const cycle=Math.floor(number/4);
 async function customer(){
  for(const y of years)for(const semester of [2,1]){
   if(monday.slice(0,7)<=y+(semester===2?'-12':'-06'))continue;
   const bars=await published(fk,y+'-'+semester);
   for(let i=0;i<survey.length;i++){
    const [topic,label,description]=survey[(cycle+i)%survey.length];
    const value=percentage(bars.find(b=>b.text===topic)?.rows.find(r=>r?.label===label));
    if(value)return {value,description,period:semester+'º sem. '+y};
   }
  }
 }
 async function clinical(){
  const plans=await fk.getMany(years.map(y=>['functionalIndicatorPlanning','quarters-'+y]),['active']);
  const latest=new Map();
  plans.forEach((plan,i)=>{
   for(const key of plan?.active||[]){
    const item=quarterFor(key);
    if(item?.year!==years[i]||!/^QM\d{2}$/.test(item.id)||item.archived||item.legacyPeriod||!quarterEnded(item,monday))continue;
    if(!latest.has(item.id)||latest.get(item.id).period<key)latest.set(item.id,item);
   }
  });
  const items=[...latest.values()].sort((a,b)=>a.id.localeCompare(b.id));
  for(let i=0;i<Math.min(3,items.length);i++){
   const item=items[(number-cycle+i)%items.length];
   const bars=await published(fk,item.period);
   for(const month of monthLabels.slice(3*item.q-3,3*item.q).reverse()){
    const value=percentage(bars.flatMap(b=>b.rows).find(r=>r?.label===month));
    if(value)return {value,description:item.title,period:month+' '+item.year};
   }
  }
 }
 const highlight=number%4===0?await customer()||await clinical():await clinical()||await customer();
 return {week:number,highlight:highlight||null};
}

// One shared, short-lived projection per worker. Authentication still runs on every request.
let cached;
export async function homeHighlight(fk,now){
 const {number}=indicatorWeek(now);
 if(cached?.week===number&&now<cached.until)return cached.data;
 const data=await weeklyHighlight(fk,now);
 cached={week:number,until:now+900000,data};
 return data;
}
