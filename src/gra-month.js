import {localDateKey} from './schedule-date.js';

export function graMonthStatus(period,entries,today=localDateKey()){
 const done=entries.length>0&&entries.every(e=>e.analysisClosed===true);
 const valid=/^\d{4}-(0[1-9]|1[0-2])$/.test(period);
 const [year,month]=valid?period.split('-').map(Number):[];
 const deadline=entries.find(e=>e.gra?.firstDeadline)?.gra.firstDeadline||(valid?new Date(Date.UTC(year,month+1,0)).toISOString().slice(0,10):'');
 if(done)return {deadline,color:'blue',label:'Análises finalizadas'};
 if(!deadline)return {deadline,color:'neutral',label:'Prazo indisponível'};
 if(today>deadline)return {deadline,color:'red',label:'Prazo vencido'};
 if(today.slice(0,7)<=period)return {deadline,color:'neutral',label:'Mês de registro'};
 if(today.slice(-2)<='15')return {deadline,color:'green',label:'Dentro do prazo'};
 return {deadline,color:'yellow',label:'Atenção ao prazo'};
}

/** Uma linha por análise publicada, na posição do registro mais recente do grupo. */
export function graPresentationEntries(entries){
 const rows=[],positions=new Map();
 for(const entry of entries){
  const id=entry.gra?.id;
  if(id&&positions.has(id)){
   if(entry.id===id)rows[positions.get(id)]=entry;
   continue;
  }
  if(id)positions.set(id,rows.length);
  rows.push(entry);
 }
 return rows;
}
