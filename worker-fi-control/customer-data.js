import {questions,themes} from '../src/modules/satisfacao-cliente/survey-fields.js';
import {isValidDateKey} from '../src/schedule-date.js';
import {validateQuestion} from './indicator-question.js';
import {fiError} from './store.js';
const fail=(code='FI_INPUT_INVALID',status=400)=>{throw fiError(code,status);};
const deny=()=>fail('FI_FORBIDDEN',403);
const stale=()=>fail('SATISFACTION_CHANGED',409);
export function customerEvidence(period,data){
 const {start,end,counts:c}=data||{};
 if(![start,end].every(d=>typeof d==='string'&&isValidDateKey(d))||start>end||
    !Array.isArray(c)||c.length!==8+themes.length||!c.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000))fail();
 const [total,promoters,neutral,detractors,comments]=c;
 if(!total||promoters+neutral+detractors!==total||c.some(n=>n>total)||c.slice(8).some(n=>n>comments))fail();
 const pct=(n,base=total)=>(100*n/base).toFixed(2).replace('.',',');
 const stats=questions.map((label,i)=>({label,no:total-c[i+5]})).sort((a,b)=>b.no-a.no);
 const bars=(text,labels,values,base=total)=>({type:'bars',text,scale:100,rows:labels.map((label,i)=>({
  label,value:100*values[i]/base,display:values[i]+' · '+pct(values[i],base)+'%'
 }))});
 const date=d=>d.split('-').reverse().join('/');
 const blocks=[{type:'title',text:'Pesquisa de Satisfação do Cliente'},
  {type:'p',text:period.at(-1)+'º semestre de '+period.slice(0,4)+' · Coleta de '+date(start)+' a '+date(end)},
  {type:'h2',text:'1. Resultado global'},
  {type:'p',text:'Resultado geral de '+total+' pacientes anestesiados · NPS de '+pct(promoters-detractors)+' pontos.'},
  {type:'h2',text:'2. Índice de recomendação (NPS)'},
  bars('Recomendação',['Promotores','Neutros','Detratores'],c.slice(1,4)),
  bars('Manifestações espontâneas',['Com manifestação','Sem manifestação'],[comments,total-comments]),
  {type:'h2',text:'3. Qualidade assistencial'},
  ...questions.map((label,i)=>bars(label,['Sim','Não'],[c[5+i],total-c[5+i]])),
  {type:'h2',text:'4. Motivos das manifestações espontâneas'},
  ...(comments?[bars('Percentual entre as '+comments+' manifestações',themes,c.slice(8),comments),
   {type:'p',text:'Uma manifestação pode citar vários temas ou não ter motivo classificado.'}]:
   [{type:'p',text:'Nenhuma manifestação registrada. Isso não comprova satisfação.'}])];
 return {blocks,stats};
}

export async function customerData({actor,admin,input,fk,plans,people,member,guard,ai,clock}){
 const {period,mode,version}=input;
 if(actor.participantOnly||!/^20\d{2}-[12]$/.test(period))deny();
 const key=p=>[plans,'customer-'+p],state=p=>['functionalSatisfaction',p],report=['functionalSatisfactionReports',period];
 if(mode==='access'){
  if(admin)return {admin:true,allowed:[1,2]};
  const year=period.slice(0,5);
  const rows=await fk.getMany([key(year+'1'),key(year+'2'),state(year+'1'),state(year+'2')],['manager.uid','period']);
  return {allowed:[1,2].filter(i=>(rows[i+1]||rows[i-1])?.manager?.uid===actor.uid)};
 }
 const check=([draft,row])=>{
  const current=row||draft;
  if(!admin&&current?.manager?.uid!==actor.uid)deny();
  if(mode!=='read'&&((current?.version||0)!==version||!!row!==input.published))stale();
  return current;
 };
 const keys=[key(period),state(period)];
 const rows=await fk.getMany(keys);
 const current=check(rows);
 if(mode==='read'){
  const list=admin?await people.list('users',[{field:'active',op:'EQUAL',value:true}],501):[];
  return {admin,locked:!!current?.masterCycle?.plan,version:current?.version||0,published:!!rows[1],manager:current?.manager||null,
   people:list.filter(u=>u.id===u.uid&&u.access&&u.active&&u.displayName).map(u=>({uid:u.uid,name:u.displayName})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))};
 }
 if(mode==='assign'){
  if(!admin)deny();
  if(current?.masterCycle?.plan)stale();
  const manager=input.uid===null?null:await member(input.uid);
  await guard.recheck?.();
  return fk.transaction(async tx=>{
   const pair=await tx.getMany(keys);
   const old=check(pair);
   tx.set(...keys[Number(!!pair[1])],{...old,period,manager,version:version+1});
   return {saved:true};
  });
 }
 if(mode!=='publish'||rows[1])stale();
 const {blocks,stats}=customerEvidence(period,input.data);
 if(!ai?.model?.enabled)fail('FI_AI_DISABLED',503);
 const ticket=await ai.budget.reserve(actor.uid);
 if(!ticket)fail('FI_AI_BUDGET',429);
 const revision=period+'-customer-v1';
 let usage,phaseQuestion,diagnosis,personalPrompt;
 try{
  const reply=await ai.model.generate({kind:'customer',period,context:{blocks}});
  usage=reply.usage;
  ({diagnosis,personalPrompt}=reply.data);
  if(![diagnosis,personalPrompt].every(t=>typeof t==='string'&&t.trim())||diagnosis.length>3600||personalPrompt.length>500)throw Error();
  phaseQuestion=validateQuestion({items:reply.data.items},revision);
 }catch(e){usage??=e.usage;fail('FI_AI_UNAVAILABLE',503);}
 finally{await ai.budget.settle(ticket,usage);}
 await guard.recheck?.();
 return fk.transaction(async tx=>{
  const pair=await tx.getMany([...keys,report]);
  check(pair);
  if(pair[1]||pair[2])stale();
  const stamp={period,revision,createdAt:clock(),createdBy:actor.uid};
  tx.create(...report,{...stamp,body:JSON.stringify(blocks)});
  tx.create(...state(period),{...stamp,enabled:true,version:1,manager:current?.manager||null,actions:[],comments:[],phaseQuestion,
   masterCycle:{completed:0,seen:0,suggestions:0,diagnosis,personalPrompt},customerStats:stats});
  return {published:true};
 });
}
