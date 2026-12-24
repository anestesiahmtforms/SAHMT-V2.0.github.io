// Read only the chosen series, in the administrator's existing FC session.
// No notes, user IDs or underlying records are forwarded to the model.
import {monthlyRates} from './quarterly-months.js';
export function quarterlyRates(item,rows){
  return monthlyRates(item.q,rows.filter(row=>row.indicatorId===item.id&&row.year===item.year));
}

export async function readQuarter(item,uid,isCurrent){
  const opts={uid,isCurrent,indicatorAllowed:id=>id===item.id};
  if(item.family==='qmentum'){
    const [{waitForIndicatorsSession,getIndicatorsFirestore,getIndicatorsAuth},{createQmentumRepository},{quarterFacts}]=await Promise.all([
      import('./fc-module-firebase.js'),import('./qmentum-data.js'),import('./qmentum-quarterly.js')]);
    if(!await waitForIndicatorsSession({isCurrent}))throw Error('FC_SESSION');
    const repository=createQmentumRepository({uid,isCurrent,db:getIndicatorsFirestore(),auth:getIndicatorsAuth()});
    const {units}=await repository.open();
    if(units.length!==1)throw Error('FC_UNIT');
    if(item.id==='fasting'){
      const rows=await repository.fastingYear(units[0].unitId,item.year);
      const sum=(series,key)=>series.reduce((s,row)=>s+row[key],0);
      const pct=series=>series.every(r=>r&&Number.isSafeInteger(r.assessed)&&r.assessed>0&&Number.isSafeInteger(r.withinEightHours)&&r.withinEightHours>=0&&r.withinEightHours<=r.assessed)
        ?Number((100*sum(series,'withinEightHours')/sum(series,'assessed')).toFixed(6)):null;
      const pick=q=>[0,1,2].map(i=>rows.find(r=>r.month===q*3-2+i)),series=pick(item.q);
      return {provisional:false,values:[...series.map(r=>pct([r])),pct(series),item.q>1?pct(pick(item.q-1)):null]};
    }
    const rows=await repository.year(units[0].unitId,item.year);
    const facts=quarterFacts({rows,indicatorId:item.id,year:item.year,quarter:item.q});
    const value=r=>['VALID','PROVISIONAL','INFORMED'].includes(r?.status)&&Number.isFinite(r.ratio)?Number((100*r.ratio).toFixed(6)):null;
    const provisional=facts.months.some(m=>value(m.result)!=null&&m.result.status!=='VALID');
    return {provisional,values:[...facts.months.map(m=>value(m.result)),facts.status==='COMPLETE'?value(facts.aggregate):null,
      facts.comparison==null?null:value(facts.previous.aggregate)]};
  }
  const repo=item.family==='rops'
    ?await (await import('./rop-indicator-repository.js')).openRopIndicatorRepository({...opts,ropId:item.id})
    :await (await import('./strategic-indicator-repository.js')).openStrategicIndicatorRepository(opts);
  const rows=await repo.year(item.year);
  const provisional=rows.some(row=>row.indicatorId===item.id&&Math.ceil(row.month/3)===item.q&&row.result?.status==='PROVISIONAL');
  return {provisional,values:quarterlyRates(item,rows)};
}
