import {fiControlRequest} from './fi-control-client.js';
import {indicatorDay} from './indicator-week.js';

let cache;
export function mountWeeklyIndicator(root,uid,mode,active,request=fiControlRequest){
 if(!root)return;
 const controller=new AbortController(),{signal}=controller;
 const original=root.cloneNode(true);
 let loading=false,displayed,timer;
 const valid=()=>!signal.aborted&&active()&&root.isConnected;
 async function refresh(){
  if(loading)return;
  clearTimeout(timer);
  if(!valid()||document.hidden)return;
  const {date,next}=indicatorDay(Date.now());
  timer=setTimeout(refresh,Math.max(100,next-Date.now()+100));
  if(displayed===date)return;
  if(displayed!==undefined){
   root.replaceChildren(...original.cloneNode(true).childNodes);
   displayed=undefined;
   delete root.dataset.weekReady;
  }
  loading=true;
  delete root.dataset.weekSettled;
  try{
   if(cache?.uid!==uid||cache.mode!==mode||cache.day!==date||cache.until<=Date.now()){
    // Retain the authenticated endpoint used by already-installed versions.
    const data=await request('indicator.weekly',{lessons:true},uid,{signal});
    if(!valid()||indicatorDay(Date.now()).date!==date)return;
    if(data.day!==date)throw Error('DAY_MISMATCH');
    cache={uid,mode,day:date,until:Date.now()+900000,highlight:data.highlight};
   }
   if(!cache.highlight){
    root.querySelector('p').textContent='Nenhum resultado publicado disponível hoje.';
    return;
   }
   const {kind,title,explanation,value,description,period}=cache.highlight;
   const eyebrow=root.querySelector('.home-welcome__eyebrow'),heading=root.querySelector('h1');
   const result=root.querySelector('p'),metric=document.createElement('strong');
   if(kind==='quiz'||kind==='indicator'){
    eyebrow.textContent=kind==='quiz'?'Dica do dia · Quiz de Conhecimentos':'Indicadores · '+period;
    heading.textContent=title;
    result.textContent=title==='Pesquisa de Satisfação do Cliente'
     ?explanation.replace(/^Na pergunta sobre clareza, /,'Sobre a clareza das orientações pós-anestésicas, ')
     :explanation;
   }else{
    const survey=period.includes('º sem.');
    eyebrow.textContent='Indicador do dia · '+period.replace('º sem. ','º semestre de ');
    heading.textContent=survey?'Pesquisa de Satisfação do Cliente':description;
    metric.textContent=value;
    if(survey){
     const detail=description.includes('promotores no NPS')
      ?'dos participantes foram classificados como promotores, o grupo mais disposto a recomendar o serviço de anestesia.'
      :description;
     result.replaceChildren(metric,' '+detail);
    }else result.replaceChildren('Resultado do mês · ',metric);
   }
   displayed=date;
   root.dataset.weekReady='true';
   root.dispatchEvent(new Event('sahmt-week-ready',{bubbles:true}));
  }catch{
   if(valid())root.querySelector('p').textContent='Resultado indisponível no momento.';
  }
  finally{
   loading=false;
   if(valid()&&!root.dataset.weekReady){
    root.dataset.weekSettled='true';
    root.dispatchEvent(new Event('sahmt-week-settled',{bubbles:true}));
   }
   if(valid()&&!document.hidden&&indicatorDay(Date.now()).date!==date)void refresh();
  }
 }
 document.addEventListener('visibilitychange',refresh,{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);delete root.dataset.weekReady;},{once:true});
 void refresh();
 return ()=>controller.abort();
}
