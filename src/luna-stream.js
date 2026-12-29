// The SVG nozzle is 30 units from its centre on a 72-unit drawing.
export function liquidJet(host,from,to,scale,ms,delay){
 const wrap=host.shadowRoot.querySelector('#wrap');
 const dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy);
 const nozzle=30*62/72*scale-3;
 if(d<nozzle+4)return ()=>{};
 const stream=document.createElement('div');
 stream.className='jet';stream.setAttribute('aria-hidden','true');
 stream.style.left=from.x+nozzle*dx/d+'px';
 stream.style.top=from.y+nozzle*dy/d+'px';
 stream.style.width=(d-nozzle)+'px';
 stream.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
 stream.innerHTML='<i></i><b></b>';
 wrap.append(stream);
 const opts={duration:ms,delay,fill:'both'};
 const animations=[stream.firstChild.animate([
  {transform:'scaleX(0)',opacity:0},{transform:'scaleX(1)',opacity:1,offset:.22},
  {transform:'scaleX(1)',opacity:1,offset:.78},{transform:'scaleX(.03)',opacity:0}
 ],opts)];
 if(ms>1000){
  for(let i=0;i<10;i++){
   const particle=document.createElement('span');
   stream.append(particle);
   const angle=i*2.4,dist=14+(i%3)*6;
   const delta='translate('+Math.round(Math.cos(angle)*dist)+'px,'+Math.round(Math.sin(angle)*dist)+'px)';
   animations.push(particle.animate([
    {opacity:0,transform:'scale(0)'},{opacity:1,offset:.24},
    {opacity:0,transform:delta+' scale(.4)'}
   ],{duration:ms*.34,delay:delay+ms*(.2+.03*(i%4)),iterations:2,fill:'both'}));
  }
 }
 const pearl=document.createElement('em');
 for(const offset of [0,.17,.34,.51]){
  const bead=pearl.cloneNode();
  stream.append(bead);
  animations.push(bead.animate([
   {transform:'translateX(0)',opacity:0},{opacity:1,offset:.22},
   {transform:'translateX('+(d-nozzle)+'px)',opacity:0}
  ],{duration:ms*.36,delay:delay+ms*offset,fill:'both'}));
 }
 animations.push(stream.children[1].animate([
  {opacity:0,transform:'scale(.15)'},{opacity:1,transform:'scale(.55)',offset:.24},
  {opacity:0,transform:'scale(1.6)'}
 ],{duration:ms*.46,delay:delay+ms*.19,iterations:2,fill:'both'}));
 return ()=>{for(const a of animations)a.cancel();stream.remove();};
}

export function injectBubble(host,panel){
 const shadow=host.shadowRoot,icon=shadow.querySelector('#mascot');
 const base=host.getBoundingClientRect(),b=panel.getBoundingClientRect();
 const up=b.top<base.top,from={x:27,y:27};
 const to=panel.dataset.flank?{x:(panel.dataset.flank==='left'?b.right-12:b.left+12)-base.left,y:27}:
  {x:Math.max(b.left-base.left+52,Math.min(b.right-base.left-52,27)),
  y:(up?b.bottom-12:b.top+10)-base.top};
 const angle=Math.atan2(to.y-27,to.x-27)*180/Math.PI-125;
 const turn=angle<-180?angle+360:angle;
 const pose='rotate('+turn+'deg) scale(1.12)';
 const anim=[];
 const play=(el,frames)=>anim.push(el.animate(frames,{duration:1550,easing:'ease-in-out'}));
 play(icon,[{transform:'none'},{transform:pose,offset:.28},{transform:pose,offset:.76},{transform:'none'}]);
 for(const [selector,transform] of [['#liquid','scaleY(.015)'],['#plunger','translateY(21.5px)'],['#face','rotate('+(-turn)+'deg)']]){
  const face=selector==='#face';
  play(shadow.querySelector(selector),[{transform:'none',offset:face?0:.28},{transform,offset:face ? .28 : .66},{transform,offset:.76},{transform:'none'}]);
 }
 const clearJet=liquidJet(host,from,to,1.12,780,480);
 play(panel,[{opacity:.5},{opacity:1,offset:.48},{opacity:1}]);
 const clear=()=>{for(const a of anim)a.cancel();clearJet();};
 anim[0].onfinish=clear;
 return clear;
}

// A single burst from the tip. No timers or particles survive dismissal.
export function celebrateActivities(host){
 const shadow=host.shadowRoot;
 const icon=shadow.querySelector('#mascot');
 if(!icon.animate)return;
 const spray=document.createElement('div');
 spray.className='ane-spray';
 spray.setAttribute('aria-hidden','true');
 shadow.querySelector('#wrap').append(spray);
 const box=icon.getBoundingClientRect();
 const w=spray.clientWidth,h=spray.clientHeight;
 const angle=Math.atan2(h,w),turn=angle*180/Math.PI-125;
 const ox=box.left+box.width/2+32*Math.cos(angle),oy=box.top+box.height/2+32*Math.sin(angle);
 const animations=[];
 const play=(element,frames,options)=>animations.push(element.animate(frames,options));
 for(const [el,pose] of [[icon,'rotate('+turn+'deg) scale(1.13)'],[shadow.querySelector('#face'),'rotate('+(-turn)+'deg)'],
  [shadow.querySelector('#liquid'),'scaleY(.06)'],[shadow.querySelector('#plunger'),'translateY(20px)']]){
  const inject=el.id==='plunger'||el.id==='liquid';
  play(el,[{transform:'none',offset:inject?.25:0},{transform:pose,offset:inject?.65:.24},
   {transform:pose,offset:.7},{transform:'none'}],{duration:1560,easing:'ease-in-out'});
 }
 const colors=['#07c984','#ffcb33','#178ef2'];
 for(let i=0;i<42;i++){
  const drop=document.createElement('i'),size=7+i*7%13;
  const dx=(w-ox-18)*(.06+.93*((i*17)%43)/43);
  const dy=(h-oy-18)*(.15+.82*((i*29)%43)/43);
  drop.style.backgroundColor=colors[i%3];
  drop.style.width=size+'px';drop.style.height=(size*1.32)+'px';
  spray.append(drop);
  const frame=(t,scale,opacity)=>({
   opacity,offset:t,transform:'translate('+(ox+dx*t)+'px,'+(oy+dy*t*(.48+.52*t))+'px) rotate('+(turn+t*115)+'deg) scale('+scale+')'
  });
  play(drop,[frame(0,.3,0),frame(.13,.75,1),frame(.7,1,.95),frame(1,.46,0)],
   {duration:940+i%7*90,delay:390+(i%14)*42,fill:'both',easing:'cubic-bezier(.15,.45,.43,1)'});
 }
 let timer;
 const stop=()=>{clearTimeout(timer);for(const animation of animations)animation.cancel();spray.remove();};
 timer=setTimeout(stop,2600);
 return stop;
}
