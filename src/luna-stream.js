export function letters(host,target,finish){
 const shadow=host.shadowRoot,start=host.getBoundingClientRect(),rect=(target.closest('.home-welcome, #bubble')||target).getBoundingClientRect();
 if(!rect.width||!rect.height||!host.animate)return;
 const palette=['#ffce39','#16cd96','#47bdff','#ff647a','#b99aff'];
 const glyphs=Array.from(target.textContent.slice(0,200)).filter(c=>/\p{L}/u.test(c));
 if(!glyphs.length)return;
 const layer=document.createElement('div'),animations=[];
 layer.className='jet';layer.setAttribute('aria-hidden','true');shadow.querySelector('#wrap').append(layer);
 const x=rect.left-start.left+rect.width/2,y=rect.top-start.top+rect.height/2;
 const count=Math.min(240,Math.max(144,Math.ceil(rect.width*rect.height/850)));
 const spanX=Math.max(0,rect.width-24),spanY=Math.max(0,rect.height-20);
 const angle=Math.atan2(y-27,x-27),sx=27+26*Math.cos(angle),sy=27+26*Math.sin(angle);
 const duration=finish?2100:1220;
 // The whole stream lands in a tight spiral before a synchronized radial release.
 const radius=Math.min(30,spanX*.21,spanY*.4);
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
  for(let i=0;i<count;i++){
   const letter=document.createElement('b');
   letter.textContent=glyphs[i%glyphs.length];letter.style.color=palette[i%palette.length];layer.append(letter);
   // Offset the distribution slightly to break up diagonal patterns on wide cards.
   const ex=x+spanX*(((i+1)*.754877666+.019*Math.sin(i*13.7))%1-.5);
   const ey=y+spanY*(((i+1)*.569840291+.029*Math.cos(i*4.37))%1-.5);
   const launch=.1+.235*i/count,land=launch+.175;
   const theta=i*2.39996323,r=radius*Math.sqrt((i+.5)/count);
   const dx=Math.cos(theta)*r,dy=Math.sin(theta)*r;
   const at=(a,b,k,r)=>'translate('+a+'px,'+b+'px) translate(-50%,-50%) scale('+k+') rotate('+r+'deg)';
   const end=at(ex,ey,1.1,0);
   animate(letter,[
    {opacity:0,transform:at(sx,sy,.5,-60),offset:launch},
    {opacity:1,transform:at(sx,sy,.72,-15),offset:launch+.008},
    {opacity:1,transform:at((sx+x)*.5+dx*.36,(sy+y)*.5+dy*.36,.88,i%2?22:-22),offset:launch+.09},
    {opacity:1,transform:at(x+dx,y+dy,1,i%2?24:-24),offset:land},
    {opacity:1,transform:at(x+dx*.72,y+dy*.72,.85,0),offset:.595,easing:'cubic-bezier(.1,.8,.23,1)'},
    {opacity:1,transform:end,offset:.755},
    {opacity:0,transform:at(ex,ey,.35,0),offset:.87}
   ]);
  }
  animate(target,[{opacity:0,transform:'scale(.18)'},{opacity:0,transform:'scale(.18)',offset:.735,easing:'cubic-bezier(.18,.82,.32,1)'},
   {opacity:1,transform:'scale(1)',offset:.935},{opacity:1,transform:'none'}]).onfinish=clear;
  return clear;
 }catch{clear();}
}
