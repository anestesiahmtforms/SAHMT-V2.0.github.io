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
   delete root.dataset.weekReady;
  }
  loading=true;
  try{
   if(cache?.uid!==uid||cache.mode!==mode||cache.week!==number||cache.until<Date.now()){
    const data=await request('indicator.weekly',{},uid,{signal});
    if(!valid()||data.week!==number||indicatorWeek(Date.now()).number!==number)return;
    cache={uid,mode,week:number,until:Date.now()+900000,highlight:data.highlight};
   }
   if(!cache.highlight){
    root.querySelector('p').textContent='Nenhum resultado publicado disponível para esta semana.';
    return;
   }
   const {value,description,period}=cache.highlight;
   const survey=period.includes('º sem.');
   root.querySelector('.home-welcome__eyebrow').textContent='Indicador da semana · '+period.replace('º sem. ','º semestre de ');
   root.querySelector('h1').textContent=survey?'Pesquisa de Satisfação do Cliente':description;
   const result=root.querySelector('p'),metric=document.createElement('strong');
   metric.textContent=value;
   if(survey){
    const explanation=description.includes('promotores no NPS')
     ?'dos participantes foram classificados como promotores, o grupo mais disposto a recomendar o serviço de anestesia.'
     :description;
    result.replaceChildren(metric,' '+explanation);
   }else result.replaceChildren('Resultado do mês · ',metric);
   displayed=number;
   root.dataset.weekReady='true';
   root.dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
  }catch{
   if(valid())root.querySelector('p').textContent='Resultado indisponível no momento.';
  }
  finally{loading=false;}
 }
 document.addEventListener('visibilitychange',refresh,{signal});
 signal.addEventListener('abort',()=>{delete root.dataset.weekReady;},{once:true});
 void refresh();
 return ()=>controller.abort();
}
