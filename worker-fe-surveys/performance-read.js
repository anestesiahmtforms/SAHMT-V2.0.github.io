const surveys='fePerformanceSummaries';
const vaccinations='feVaccinationUpdatedPerformanceSummaries';

// Each summary is keyed by UID. Only the caller's balance and a scalar maximum leave this function.
export async function readFePerformance(tx,uid){
  const byUid=[{field:'uid',op:'EQUAL',value:uid}];
  const [summary,vaccination,reference,awards,vaccinationAwards,[leader],first]=await Promise.all([
    tx.get(surveys,uid),tx.get(vaccinations,uid),tx.get('fePerformanceReference','current'),
    tx.list('fePerformanceAwards',byUid,200),tx.list('feVaccinationUpdatedPerformanceAwards',byUid,200),
    tx.topTotals(surveys,1),tx.topTotals(vaccinations,1)
  ]);
  const total=(summary?.total||0)+(vaccination?.total||0);
  let maxTotal=Math.max(reference?.maxTotal||0,total);
  // The actual survey leader sets the upper bound even when the reference lags.
  const ceiling=leader?.total||0;
  let page=first,limit=1,seen=0;
  while(page.length){
    const candidates=[];
    for(const row of page){
      if(row.total+ceiling<=maxTotal)break;
      if(row.id===uid)continue;
      if(!ceiling||row.id===leader.id)maxTotal=row.total+ceiling;
      else candidates.push(row);
    }
    const pending=candidates.filter(row=>row.total+ceiling>maxTotal);
    if(pending.length){
      const values=await tx.getMany(surveys,pending.map(row=>row.id));
      for(const [i,row] of pending.entries())maxTotal=Math.max(maxTotal,row.total+(values[i]?.total||0));
    }
    const last=page.at(-1);
    if(page.length<limit||last.total+ceiling<=maxTotal)break;
    seen+=page.length;
    if(seen>=1000)throw Object.assign(Error('TRAINING_STORE_QUERY_TRUNCATED'),{code:'TRAINING_STORE_QUERY_TRUNCATED',status:503});
    limit=Math.min(50,limit*4,1000-seen);
    page=await tx.topTotals(vaccinations,limit,last);
  }
  return {status:'READY',uid,summary:{...summary,uid,total},reference:{...reference,maxTotal},
    awards:[...awards,...vaccinationAwards].sort((a,b)=>b.createdAt-a.createdAt).slice(0,200)};
}
