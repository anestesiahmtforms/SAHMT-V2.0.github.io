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
