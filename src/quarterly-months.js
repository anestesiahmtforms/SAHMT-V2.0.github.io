// Annual records are stored as ratios. A monthly percentage has equal
// weight regardless of the number of events that produced it.
export const usesMonthlyMean=value=>{
 const family=typeof value==='string'?value:value?.family;
 return family==='strategy'||family==='rops'||family==='others';
};
export const monthlyMean=values=>values.length>0&&values.every(Number.isFinite)
 ?Number(((values[0]+values[1]+values[2])/3).toFixed(6)):null;
export const monthlyLabels=months=>[...months.slice(0,3),'Média mensal','Média mensal do trimestre anterior'];
export function monthlyRates(q,series){
 const months=n=>Array.from({length:3},(_,i)=>{
  const result=series.find(row=>row.month===n*3-2+i)?.result;
  return Number.isFinite(result?.ratio)?Number((100*result.ratio).toFixed(6)):null;
 });
 const values=months(q);
 return [...values,monthlyMean(values),q>1?monthlyMean(months(q-1)):null];
}
