import {goal,monthLabels,rate} from './quarterly-catalog.js';
import {usesMonthlyMean,monthlyMean} from './quarterly-months.js';

// Missing values stay null throughout calculations. Only the chart displays a zero.
export function quarterFigures(item,values,consolidated=[]){
 const point=(label,value)=>({label,value:value??null,display:rate(value??null)});
 if((item.cadence||item.periodicity)==='semiannual'||(item.cadence||item.periodicity)==='annual'){
  const semiannual=(item.cadence||item.periodicity)==='semiannual',end=semiannual?item.q*6:12;
  const months=monthLabels.slice(0,end).map((label,i)=>({label,value:values[i]??null,display:rate(values[i]??null)}));
  const summaries=semiannual?Array.from({length:item.q},(_,i)=>{
    const rows=monthLabels.slice(i*6,(i+1)*6).map((label,j)=>({label,value:values[i*6+j]??null}));
    return point((i+1)+'º semestre',monthlyMean(rows.map(row=>row.value)));
  }):[point('Ano '+item.year,monthlyMean(values.slice(0,12)))];
  const bars=(text,rows)=>({type:'bars',text,scale:Math.max(item.target||0,...rows.map(row=>row.value||0))||1,
    rows,showMissing:true,zeroPlaceholder:true,target:item.target,goal:goal(item)});
  return [{type:'h2',text:'Resultados de janeiro a '+months.at(-1).label.toLocaleLowerCase('pt-BR')},
    bars('Percentuais mensais · '+item.year,months),
    bars(semiannual?'Média mensal por semestre':'Média mensal do ano',summaries),
    ...(semiannual&&item.q===2?[{type:'h2',text:'Resultados do '+item.label},bars('Meses do período selecionado',months.slice(-6))]:[])];
 }
 const monthly=usesMonthlyMean(item.family);
 const months=monthLabels.slice(0,item.q*3).map((label,i)=>point(label,values[i]));
 const totals=Array.from({length:item.q},(_,i)=>point((i+1)+'º trimestre',
  monthly?monthlyMean(months.slice(i*3,i*3+3).map(row=>row.value)):consolidated[i]));
 const bars=(text,rows)=>({
  type:'bars',text,scale:Math.max(item.target||0,...rows.map(r=>r.value||0))||1,rows,
  showMissing:true,zeroPlaceholder:monthly,target:item.target,goal:goal(item)
 });
 const figures=[{type:'h2',text:'Resultados de janeiro a '+months.at(-1).label.toLocaleLowerCase('pt-BR')},
  bars('Evolução mensal · '+item.year,months)];
 if(monthly||totals.some(row=>Number.isFinite(row.value))){
  figures.push(bars(monthly?'Média mensal por trimestre':'Resultados consolidados por trimestre',totals));
 }
 if(monthly)figures.push({type:'p',text:'O gráfico mostra 0% em cinza enquanto não há lançamento. A média mensal considera os três percentuais do trimestre, com o mesmo peso, e só é calculada quando todos estão preenchidos.'});
 figures.push({type:'h2',text:'Resultados do '+item.q+'º trimestre'});
 if(item.q>1)figures.push(bars('Meses do trimestre selecionado',months.slice(-3)));
 return figures;
}
