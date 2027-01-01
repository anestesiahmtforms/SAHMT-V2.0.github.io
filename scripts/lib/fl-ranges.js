import {cycle,ids,minute} from '../../worker-fl/core.js';

export function planRanges(now,history){
 const ranges=[],step=15*minute;
 let [start]=cycle(now),end=Math.floor((now-5*minute)/step)*step;
 for(let i=0;i<8;i++){
  const prev=history.find(s=>s?.start===start);
  const needed=!i?(!prev||prev.end<end):(!prev?.closed||prev.errors.length>0);
  if(end>start&&end<=now-5*minute&&needed){
   const rows={};
   if(prev?.closed&&prev.end===end){
    for(const id of ids){
     const old=prev.rows[id];
     if(prev.errors.includes(id))continue;
     if(prev.empty?.includes(id)){
      rows[id]={reads:null,writes:null,deletes:null,peak:null,peakAt:null,recent:null};
      continue;
     }
     if(old?.end!==end)continue;
     const {reads,writes,deletes,peak,peakAt,recent}=old;
     rows[id]={reads,writes,deletes,peak,peakAt,recent};
    }
   }
   ranges.push({start,end,rows});
  }
  end=start;[start]=cycle(end-1);
 }
 return ranges;
}
