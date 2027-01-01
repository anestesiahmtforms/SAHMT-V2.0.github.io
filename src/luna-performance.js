// Local feedback only. The ranking already supplies the accessible color band.
export function celebratePerformance(host,dialog,tone,reduced){
 const shadow=host.shadowRoot,mascot=shadow.querySelector('#mascot');
 const win=tone==='high',palette=win?['#ff4679','#ffda32','#24e798','#30cfff','#bc89ff']:
  [tone==='low'?'#ff303c':'#ffda00'];
 const layer=document.createElement('div'),animations=[];
 layer.className='jet performance-jet';
 layer.setAttribute('aria-hidden','true');
 shadow.querySelector('#wrap').append(layer);
 const start=host.getBoundingClientRect(),box=dialog.getBoundingClientRect();
 const x=box.left-start.left,y=box.top-start.top,w=box.width,h=box.height;
 const pose=shadow.querySelector('#pose');
 mascot.dataset.answer=win?'right':'wrong';
 mascot.style.setProperty('--liquid',win?'#38efa0':palette[0]);
 mascot.setAttribute('aria-description',win?'Parabéns pelo desempenho em atividades!':'Confira seu desempenho em atividades.');
 if(!reduced&&pose.animate){
  const moves=win?['translateY(0)','translateY(-10px) rotate(-22deg)','translateY(1px) scale(1.08)','translateY(-8px) rotate(22deg)','translateY(0)']:
   ['translateX(0)','translateX(-4px) rotate(-12deg)','translateX(4px) rotate(12deg)','translateX(-3px) rotate(-6deg)','translateX(0)'];
  animations.push(pose.animate(moves.map(transform=>({transform})),{duration:win?690:300,iterations:win?3:5,easing:'ease-in-out'}));
  const glyphs=win?'PARABÉNS':'ATIVIDADES',count=win?54:32;
  const point=(a,b,r)=>'translate('+a+'px,'+b+'px) rotate('+r+'deg)';
  for(let i=0;i<count;i++){
   const letter=document.createElement('b'),angle=i*2.4,radius=Math.sqrt((i+1)/count);
   letter.textContent=glyphs[i%glyphs.length];
   letter.style.color=palette[i%palette.length];
   letter.style.fontSize=(13+i%7)+'px';
   layer.append(letter);
   const dx=x+w/2-8+(w/2-17)*radius*Math.cos(angle);
   const dy=y+h/2-9+(h/2-20)*radius*Math.sin(angle);
   animations.push(letter.animate([
    {transform:point(start.width/2,start.height/2,-35),opacity:0},
    {transform:point(start.width*.82,start.height*.82,0),offset:.1,opacity:1},
    {transform:point(win?x+w/2:dx*.7,win?y+h*.42:dy*.62,20),offset:.4,opacity:1},
    {transform:point(dx,dy-12,Math.sin(angle)*50),offset:.83,opacity:1},
    {transform:point(dx,dy,0),opacity:0}
   ],{duration:win?1650:1400,delay:win?i%6*25:i*19,easing:'ease-out'}));
  }
 }
 if(win){
  const label=document.createElement('strong');
  label.textContent='PARABÉNS!';
  label.style.cssText='position:absolute;white-space:nowrap;border-radius:24px;padding:6px 14px;background:#075c42;color:white;font:900 18px/1.2 system-ui;box-shadow:0 3px 10px #002e3540;transform:translateX(-50%)';
  const orb=dialog.querySelector('[data-fk-activity-score]').getBoundingClientRect();
  label.style.left=orb.left+orb.width/2-start.left+'px';
  label.style.top=orb.bottom-start.top-40+'px';
  layer.append(label);
  if(!reduced&&label.animate)animations.push(label.animate([{opacity:0,scale:'.55'},{opacity:1,scale:'1.14'},{opacity:1,scale:'1'}],{delay:450,duration:440,fill:'backwards'}));
 }
 return ()=>{
  for(const item of animations)item.cancel();
  layer.remove();
  mascot.style.removeProperty('--liquid');
 };
}
