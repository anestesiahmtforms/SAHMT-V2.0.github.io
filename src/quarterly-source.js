// Read only the chosen series, in the administrator's existing FC session.
// No notes, user IDs or underlying records are forwarded to the model.
export function quarterlyRates(item,rows){
  const {year,q,id}=item;
  const pick=quarter=>Array.from({length:3},(_,i)=>rows.find(row=>row.indicatorId===id&&row.year===year&&row.month===quarter*3-2+i)?.result);
  const value=r=>Number.isFinite(r?.ratio)?Number((100*r.ratio).toFixed(6)):null;
  const aggregate=series=>{
    if(!series.every(r=>Number.isFinite(r?.N)&&r?.D>0&&Number.isFinite(r?.ratio)))return null;
    const sum=key=>series.reduce((n,r)=>n+r[key],0);
    return value({ratio:sum('N')/sum('D')});
  };
  const series=pick(q);
  return [...series.map(value),aggregate(series),q>1?aggregate(pick(q-1)):null];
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
