import {fiControlRequest} from './fi-control-client.js';
import {indicatorWeek} from './indicator-week.js';

function celebrateHighlight(root,signal){
 const card=root.closest('.home-welcome');
 if(!card||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)return;
 const w=card.clientWidth,h=card.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2);
 canvas.width=w*dpr;
 canvas.height=h*dpr;
 canvas.className='weekly-fireworks';
 canvas.setAttribute('aria-hidden','true');
 ctx.scale(dpr,dpr);
 card.prepend(canvas);
 const bursts=[[.87,.42,0,'#ffda75'],[.10,.55,290,'#68ffeb'],[.72,.29,570,'#9deaff'],[.94,.64,850,'#ffcf72']];
 let frame,start;
 function stop(){
  cancelAnimationFrame(frame);
  canvas.remove();
  signal.removeEventListener('abort',stop);
  document.removeEventListener('visibilitychange',stop);
 }
 function draw(now){
  start??=now;
  const elapsed=now-start;
  if(elapsed>=4700||!canvas.isConnected)return stop();
  ctx.clearRect(0,0,w,h);
  ctx.lineCap='round';
  for(const [x,y,delay,color] of bursts){
   if(elapsed-delay>=4200)continue;
   const t=((elapsed-delay)%1400)/1000;
   if(t<0||t>=1)continue;
   ctx.strokeStyle=color;
   ctx.fillStyle='#fffde3';
   ctx.globalAlpha=.93*(1-t*t);
   if(t<.16){
    const top=h*(1-(1-y)*t/.16);
    ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(w*x,top+14);ctx.lineTo(w*x,top);ctx.stroke();
    continue;
   }
   const p=(t-.16)/.84;
   for(let i=0;i<28;i++){
    const angle=i*Math.PI/14+delay*.001;
    const radius=Math.min(70,h*.58)*(i%2?.68:1);
    const point=u=>[w*x+Math.cos(angle)*radius*u*(2-u),h*y+Math.sin(angle)*radius*u*(2-u)+26*u*u];
    const tip=point(p);
    ctx.lineWidth=1.9-p;
    ctx.beginPath();ctx.moveTo(...point(Math.max(0,p-.105)));ctx.lineTo(...tip);ctx.stroke();
    ctx.beginPath();ctx.arc(...tip,1.55-p,0,Math.PI*2);ctx.fill();
   }
  }
  frame=requestAnimationFrame(draw);
 }
 signal.addEventListener('abort',stop,{once:true});
 document.addEventListener('visibilitychange',stop,{once:true});
 frame=requestAnimationFrame(draw);
}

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
   celebrateHighlight(root,signal);
  }catch{
   if(valid())root.querySelector('p').textContent='Resultado indisponível no momento.';
  }
  finally{loading=false;}
 }
 document.addEventListener('visibilitychange',refresh,{signal});
 void refresh();
 return ()=>controller.abort();
}
