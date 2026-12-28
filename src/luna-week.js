// Move the one mascot already in the top layer. No second copy or extra data request.
export function injectWeek(host,copy){
 const card=copy.closest('.home-welcome'),shadow=host.shadowRoot;
 const start=host.getBoundingClientRect(),target=card.getBoundingClientRect();
 if(!target.width||target.top<52||target.top>=innerHeight||!host.animate)return;
 const x=target.left+target.width*.32-start.left-27+12;
 const y=target.top-start.top-27-33;
 const animations=[];
 const duration=2650;
 function animate(el,frames){
  animations.push(el.animate(frames,{duration,easing:'linear'}));
 }
 function clear(){
  for(const a of animations)a.cancel();
  host.removeAttribute('data-injecting');
 }
 try{
  host.dataset.injecting='true';
  const pose=(dx,dy,r,k)=>'translate('+dx+'px,'+dy+'px) rotate('+r+'deg) scale('+k+')';
  const dock=pose(x,y,345,1.35);
  animate(shadow.querySelector('#mascot'),[
   {transform:pose(0,0,0,1),offset:0,easing:'ease-in'},
   {transform:pose(x*.65,y*.42,215,1.42),offset:.2,easing:'ease-out'},
   {transform:dock,offset:.39},
   {transform:pose(x,y+5,345,1.35),offset:.48},
   {transform:pose(x,y+5,345,1.35),offset:.68},
   {transform:dock,offset:.74,easing:'ease-in-out'},
   {transform:pose(0,0,360,1),offset:1}
  ]);
  for(const [id,pressed] of [['#plunger','translateY(9px)'],['#liquid','scaleY(.18)']]){
   animate(shadow.querySelector(id),[
    {transform:'none',offset:.44},{transform:pressed,offset:.63},
    {transform:pressed,offset:.72},{transform:'none',offset:.94}
   ]);
  }
  animate(copy,[
   {opacity:0,offset:0},{opacity:0,clipPath:'circle(0% at 32% 0%)',offset:.45},
   {opacity:1,clipPath:'circle(110% at 32% 0%)',offset:.74},{opacity:1,offset:1}
  ]);
  animate(card,[
   {boxShadow:'inset 0 0 0 transparent',offset:.39},
   {boxShadow:'inset 0 0 26px #43eb9766,0 0 14px #43eb97aa',offset:.55},
   {boxShadow:'inset 0 0 0 transparent',offset:.82}
  ]);
  animations[0].onfinish=clear;
  return clear;
 }catch{clear();}
}
