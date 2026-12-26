import {fiControlRequest} from './fi-control-client.js';
import {indicatorWeek} from './indicator-week.js';

let cache;
export function mountWeeklyIndicator(root,uid,mode,active,request=fiControlRequest){
 if(!root)return;
 const controller=new AbortController(),{signal}=controller;
 const original=root.cloneNode(true);
 let loading=false,displayed;
 const valid=()=>!signal.aborted&&active()&&root.isConnected;
 async function refresh(){
  if(!valid()||document.hidden||loading)return;
  const {number}=indicatorWeek(Date.now());
  if(displayed===number)return;
  if(displayed!==undefined){
   root.replaceChildren(...original.cloneNode(true).childNodes);
   displayed=undefined;
  }
  loading=true;
  try{
   if(cache?.uid!==uid||cache.mode!==mode||cache.week!==number||cache.until<Date.now()){
    const data=await request('indicator.weekly',{},uid,{signal});
    if(!valid()||data.week!==number||indicatorWeek(Date.now()).number!==number)return;
    cache={uid,mode,week:number,until:Date.now()+900000,highlight:data.highlight};
   }
   if(!cache.highlight)return;
   const {value,description,period}=cache.highlight;
   root.querySelector('.home-welcome__eyebrow').textContent='Indicador da semana · '+period;
   root.querySelector('h1').textContent=value;
   root.querySelector('p').textContent=description;
   displayed=number;
  }catch{/* Preserve the welcome message when the service is unavailable. */}
  finally{loading=false;}
 }
 document.addEventListener('visibilitychange',refresh,{signal});
 void refresh();
 return ()=>controller.abort();
}
