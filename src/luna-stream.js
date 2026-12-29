export function letters(host,target,finish){
 const shadow=host.shadowRoot,start=host.getBoundingClientRect(),rect=target.getBoundingClientRect();
 if(!rect.width||!rect.height||!host.animate)return;
 const palette=['#ffce39','#16cd96','#47bdff','#ff647a','#b99aff'];
 const glyphs=Array.from(target.textContent.slice(0,200)).filter(c=>/\p{L}/u.test(c));
 if(!glyphs.length)return;
 const layer=document.createElement('div'),animations=[];
 layer.className='jet';layer.setAttribute('aria-hidden','true');shadow.querySelector('#wrap').append(layer);
 const x=rect.left-start.left+rect.width*.46,y=rect.top-start.top+Math.min(rect.height*.5,55);
 const angle=Math.atan2(y-27,x-27),sx=27+26*Math.cos(angle),sy=27+26*Math.sin(angle);
 const duration=finish?2100:990;
 let done=false;
 const timer=setTimeout(clear,duration+120);
 function clear(){
  if(done)return;
  done=true;
  clearTimeout(timer);
  for(const a of animations)a.cancel();
  layer.remove();finish?.();
 }
 function animate(el,frames,options={}){
  const a=el.animate(frames,{duration,fill:'both',...options});animations.push(a);return a;
 }
 try{
  const turn='rotate('+(angle*180/Math.PI-125)+'deg)';
  animate(shadow.querySelector('#mascot svg'),[{transform:'none'},{transform:turn,offset:.095},{transform:turn,offset:.68},{transform:'none'}]);
  for(let i=0;i<56;i++){
   const letter=document.createElement('b');
   letter.textContent=glyphs[i%glyphs.length];letter.style.color=palette[i%palette.length];layer.append(letter);
   const ex=x+Math.cos(i*2.4)*Math.sqrt(i)*5,ey=y+Math.sin(i*2.4)*Math.sqrt(i)*1.8;
   const launch=.1+i*.007,land=launch+.24;
   const at=(a,b,k,r)=>'translate('+a+'px,'+b+'px) translate(-50%,-50%) scale('+k+') rotate('+r+'deg)';
   const end=at(ex,ey,1.1,0);
   animate(letter,[
    {opacity:0,transform:at(sx,sy,.5,-60),offset:launch},
    {opacity:1,transform:at(sx,sy,.72,-15),offset:launch+.008},
    {opacity:1,transform:at((sx+ex)*.5+(i%5-2)*5,(sy+ey)*.5,.95,i%2?22:-22),offset:launch+.12},
    {opacity:1,transform:end,offset:land},
    {opacity:1,transform:end,offset:.74},
    {opacity:0,transform:at(x+(ex-x)*1.65,ey,1.2,0),offset:.86}
   ]);
  }
  animate(target,[{opacity:0,transform:'scale(.58)'},{opacity:0,transform:'scale(.78)',offset:.735},
   {opacity:1,transform:'scale(1)',offset:.96},{opacity:1,transform:'none'}]).onfinish=clear;
  return clear;
 }catch{clear();}
}
