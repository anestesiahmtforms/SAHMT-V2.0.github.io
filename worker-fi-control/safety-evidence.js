import {months,indicators,notes,validSafety} from '../src/rop-safety-template.js';
import {fiError} from './store.js';

const invalid=()=>{throw fiError('SURVEY_DOCUMENT_INVALID',400);};
export function safetyEvidence(item,d){
 if(!validSafety(d))invalid();
 const quarter=months.slice((item.q-1)*3,item.q*3);
 const blocks=[{type:'title',text:item.title},{type:'p',text:item.label+' · '+(d.basis==='registration'?'Mês do registro':'Mês do evento')+'. Campos sem medição não equivalem a zero.'}];
 const goals=[];
 indicators.forEach((_,i)=>{
  const series=d['name'+i].trim(),goal=d['goal'+i].trim();
  const rows=[],missing=[];
  let unit;
  quarter.forEach((month,j)=>{
   const raw=d['abc'[j]+i].trim();
   if(!raw||/^(-|—|n\/a|não se aplica|sem dados)$/i.test(raw)){missing.push(month);return;}
   if(!series||!/^\d+(?:[.,]\d+)?\s*%?$/.test(raw))invalid();
   const value=Number(raw.replace('%','').replace(',','.'));
   const u=raw.endsWith('%')||i>0&&i<14||i>=14&&goal.endsWith('%')?'%':i===0?'incidentes':'registros';
   if(unit&&unit!==u||u==='%'&&value>100||u!=='%'&&(!Number.isSafeInteger(value)||value>1e9))invalid();
   unit=u;
   rows.push({label:month+' '+item.year,value,display:value.toLocaleString('pt-BR',{maximumFractionDigits:10})+' '+unit});
  });
  if(!rows.length)return;
  const base=(goal&&goal!=='-'?'Meta: '+goal:'Sem meta informada')+(missing.length?' · Sem medição: '+missing.join(', '):'');
  goals.push(series+' — '+base);
  blocks.push({type:'bars',series,base,unit,rows,text:series+' · '+base,scale:unit==='%'?100:Math.max(1,...rows.map(r=>r.value))});
 });
 if(!goals.length)invalid();
 // Only parse complete summaries matching the aggregate format produced by safetyNotes.
 for(const m of d.note0.matchAll(/(?:^|\s)(Incidentes assistenciais|Não conformidades) · (\d+) registros em (\d+) análises por mês de registro\. Temas mencionados nas análises: ([^.]+)\./gu)){
  const [,title,total,n,summary]=m;
  const terms=summary.split(', ').map(t=>/^([\p{L} /-]{2,90}) \((\d+)\)$/u.exec(t));
  if(!terms.length||terms.length>20||+n<1||+n>+total||+total>1e9||terms.some(t=>!t||+t[2]>+n))continue;
  const rows=terms.map(([,label,v])=>({label,value:+v,display:v+' '+(+v===1?'menção':'menções')}));
  const series=title+' · temas mencionados',base=total+' registros em '+n+' análises por mês de registro. Uma análise pode citar vários temas.';
  blocks.push({type:'bars',series,base,unit:'menções',rows,text:series+' · '+base,scale:Math.max(1,...rows.map(r=>r.value))});
 }
 const add=(title,value)=>{if(value?.trim())blocks.push({type:'p',text:title+' · '+value.trim()});};
 add('Acompanhamento anterior',[d.carry,d.followup].filter(Boolean).join(' '));
 quarter.forEach((month,j)=>{
  const i=(item.q-1)*3+j;
  add('Reunião do NSP · '+month,[d['p'+i]&&'Planejada: '+d['p'+i],d['r'+i]&&'Realizada: '+d['r'+i]].filter(Boolean).join(' '));
 });
 notes.slice(0,3).forEach((title,i)=>add(title,d['note'+i]));
 for(let i=0;i<3;i++)add('Recomendação '+(i+1),['O quê','Motivo','Como','Validação','Status'].map((k,j)=>d['rec'+(i*5+j)]?k+': '+d['rec'+(i*5+j)]:'').filter(Boolean).join(' · '));
 add(notes[3],d.note3);
 return {blocks,target:goals.length===1?goals[0]:'Metas específicas indicadas nos gráficos de cada série medida.'};
}
