const GRID_W=16,GRID_H=24;

function darkMask({rgba,width,height}) {
 const pixels=new Uint8Array(width*height);
 for(let n=0;n<pixels.length;n++){
  const i=n*4;
  const luma=rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114;
  pixels[n]=(luma*rgba[i+3]+255*(255-rgba[i+3]))/255<165?1:0;
 }
 return {pixels,width,height};
}

function glyphs(raster) {
 const {pixels,width,height}=darkMask(raster);
 const groups=[];
 let from=-1,top=height,bottom=-1;
 for(let x=0;x<=width;x++){
  let y0=height,y1=-1;
  for(let y=0;x<width&&y<height;y++)if(pixels[y*width+x]){y0=Math.min(y0,y);y1=y;}
  if(y1>=0){if(from<0)from=x;top=Math.min(top,y0);bottom=Math.max(bottom,y1);}
  else if(from>=0){
   groups.push({x:from,y:top,w:x-from,h:bottom-top+1,pixels,stride:width});
   from=-1;top=height;bottom=-1;
  }
 }
 return groups;
}

function normalizeGlyph(glyph) {
 const mask=new Float32Array(GRID_W*GRID_H);
 for(let y=0;y<GRID_H;y++)for(let x=0;x<GRID_W;x++){
  let coverage=0;
  for(const dy of [.25,.75])for(const dx of [.25,.75]){
   const ox=glyph.x+Math.floor((x+dx)*glyph.w/GRID_W);
   const oy=glyph.y+Math.floor((y+dy)*glyph.h/GRID_H);
   coverage+=glyph.pixels[oy*glyph.stride+ox];
  }
  mask[y*GRID_W+x]=coverage/4;
 }
 return {mask,ratio:glyph.w/glyph.h};
}

export function makeDigitTemplates() {
 const canvas=document.createElement('canvas');
 canvas.width=48;
 canvas.height=42;
 const context=canvas.getContext('2d',{willReadFrequently:true});
 const templates=Array.from({length:10},()=>[]);
 for(const family of ['Arial','Segoe UI','Tahoma','Verdana','Liberation Sans','Roboto']){
  for(const weight of ['normal','bold']){
   for(const size of [12,14,16,20]){
    context.font=`${weight} ${size}px "${family}", sans-serif`;
    for(let digit=0;digit<10;digit++){
     context.clearRect(0,0,48,42);
     context.fillText(String(digit),5,30);
     const {data:rgba,width,height}=context.getImageData(0,0,48,42);
     const [glyph]=glyphs({rgba,width,height});
     if(glyph)templates[digit].push(normalizeGlyph(glyph));
    }
   }
  }
 }
 return templates;
}

function distance(a,b) {
 let difference=0;
 for(let i=0;i<a.mask.length;i++)difference+=Math.abs(a.mask[i]-b.mask[i]);
 return difference/a.mask.length+.18*Math.abs(a.ratio-b.ratio);
}

function countHoles(glyph) {
 const {w,h,x,y,stride,pixels}=glyph;
 const visited=new Uint8Array(w*h);
 let holes=0;
 for(let row=0;row<h;row++)for(let col=0;col<w;col++){
  const index=row*w+col;
  if(visited[index]||pixels[(y+row)*stride+x+col])continue;
  const queue=[[col,row]];
  visited[index]=1;
  let touchesEdge=false;
  for(let i=0;i<queue.length;i++){
   const [gx,gy]=queue[i];
   if(gx===0||gy===0||gx===w-1||gy===h-1)touchesEdge=true;
   for(const [nx,ny] of [[gx-1,gy],[gx+1,gy],[gx,gy-1],[gx,gy+1]]){
    if(nx<0||ny<0||nx>=w||ny>=h)continue;
    const next=ny*w+nx;
    if(visited[next]||pixels[(y+ny)*stride+x+nx])continue;
    visited[next]=1;
    queue.push([nx,ny]);
   }
  }
  if(!touchesEdge&&queue.length>=4)holes++;
 }
 return holes;
}

export function recognizePrintedInteger(raster,templates) {
 const segments=glyphs(raster);
 const height=Math.max(0,...segments.map(part=>part.h));
 if(height<9||!segments.length||segments.length>12)return null;
 const bottom=Math.max(...segments.map(part=>part.y+part.h));
 if(segments.some((part,index)=>index>0&&part.x-segments[index-1].x-segments[index-1].w>height*.55))return null;
 let result='';
 for(const segment of segments){
  if(segment.h<=height*.35&&segment.w<=height*.4&&segment.y+segment.h>=bottom-4){
   result+='.';
   continue;
  }
  if(segment.h<height*.72||segment.w/segment.h>1.05||bottom-segment.y-segment.h>height*.22)return null;
  const sample=normalizeGlyph(segment);
  const ranked=templates.map((variants,digit)=>({digit,score:Math.min(...variants.map(variant=>distance(sample,variant)))}))
   .sort((a,b)=>a.score-b.score);
  const best=ranked[0];
  if(ranked[1].score-best.score<.035){
   const holes=countHoles(segment);
   const candidates=ranked.filter(({digit})=>holes===2?digit===8:holes===1?([0,4,6,9].includes(digit)):![0,6,8,9].includes(digit));
   if(best!==candidates[0]||(candidates[1]&&candidates[1].score-best.score<.024))return null;
  }
  if(best.score>.24)return null;
  result+=best.digit;
 }
 return /^\d+$|^\d{1,3}(?:\.\d{3})+$/.test(result)?result:null;
}
