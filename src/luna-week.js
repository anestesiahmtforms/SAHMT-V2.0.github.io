import {liquidJet} from './luna-stream.js';
// Move the one mascot already in the top layer. No second copy or extra data request.
export function injectWeek(host,copy,onFinish){
 const card=copy.closest('.home-welcome'),shadow=host.shadowRoot;
 const start=host.getBoundingClientRect(),target=card.getBoundingClientRect();
 if(!target.width||target.top<52||target.top>=innerHeight||!host.animate)return;
 const depth=Math.min(62,target.height*.54);
 const contact={x:target.left+target.width*.32-start.left,y:target.top-start.top+depth};
 const reach=Math.min(108,target.top-30)+depth;
 const x=contact.x-27+reach*Math.sin(Math.PI/9);
 const y=contact.y-27-reach*Math.cos(Math.PI/9);
 const animations=[];
 const duration=3450;
 let clearJet;
 function animate(el,frames){
  animations.push(el.animate(frames,{duration,easing:'linear'}));
 }
 let finished=false;
 function clear(){
  if(finished)return;
  finished=true;
  clearJet?.();
  for(const a of animations)a.cancel();
  host.removeAttribute('data-injecting');
  onFinish?.();
 }
 try{
  host.dataset.injecting='true';
  const pose=(dx,dy,r,k)=>'translate('+dx+'px,'+dy+'px) rotate('+r+'deg) scale('+k+')';
  const dock=pose(x,y,345,1.35);
  clearJet=liquidJet(host,{x:x+27,y:y+27},contact,1.35,1280,1240);
  animate(shadow.querySelector('#mascot'),[
   {transform:pose(0,0,0,1),offset:0,easing:'ease-in'},
   {transform:pose(x*.65,y*.42,215,1.35),offset:.2,easing:'ease-out'},
   {transform:dock,offset:.35},
   {transform:dock,offset:.74,easing:'ease-in-out'},
   {transform:pose(0,0,360,1),offset:1}
  ]);
  for(const [id,pressed] of [['#plunger','translateY(21.5px)'],['#liquid','scaleY(.015)']]){
   animate(shadow.querySelector(id),[
    {transform:'none',offset:.4},{transform:pressed,offset:.68},
    {transform:pressed,offset:.72},{transform:'none',offset:.94}
   ]);
  }
  const wash=document.createElement('span');
  wash.setAttribute('aria-hidden','true');
  wash.style.cssText='position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(ellipse at 32% 54%,#80ffd8,#0bb58e 52%,#057260)';
  card.prepend(wash);
  const remove=clearJet;clearJet=()=>{remove();wash.remove();};
  animate(wash,[
   {opacity:0,clipPath:'circle(0% at 32% 54%)',offset:0},
   {opacity:0,clipPath:'circle(0% at 32% 54%)',offset:.43},
   {opacity:.68,clipPath:'circle(27% at 32% 54%)',offset:.51},
   {opacity:.38,clipPath:'circle(120% at 32% 54%)',offset:.68},
   {opacity:0,offset:.78},{opacity:0}
  ]);
  animate(copy,[
   {opacity:0,offset:0},{opacity:0,clipPath:'circle(0% at 32% 54%)',offset:.57},
   {opacity:1,clipPath:'circle(110% at 32% 54%)',offset:.79},{opacity:1,offset:1}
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
