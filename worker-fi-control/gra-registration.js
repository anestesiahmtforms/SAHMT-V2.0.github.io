import {graLayout} from '../src/gra-event-layout.js';

const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function withoutAuthor(reports){
 const names=reports.flatMap(r=>{
  const parts=fold(r?.authorLabel||'').match(/\p{L}+/gu)||[];
  const words=parts.filter(t=>!['anonimo','dr','dra','da','do','de','dos','das','e'].includes(t));
  return words.length?[words]:[];
 });
 return value=>{
  if(typeof value!=='string')return '';
  const text=value.trim().replace(/\S+@\S+/gu,'[contato omitido]')
   .replace(/\b(?:autor[a]?|notificante|assinatura)\s*[:=]\s*[^,;\n.]+/giu,'[autoria omitida]');
  if(!names.length)return text;
  const tokens=Array.from(text.matchAll(/\p{L}[\p{L}\p{M}]*/gu),m=>({word:fold(m[0]),at:m.index,end:m.index+m[0].length}));
  let result='',last=0;
  for(let i=0;i<tokens.length;i++){
   const first=tokens[i];
   const name=names.find(parts=>parts.includes(first.word));
   if(!name)continue;
   let end=i;
   for(let j=i+1;j<tokens.length&&j<=i+name.length*2;j++){
    const w=tokens[j].word;
    if(['da','do','de','dos','das','e'].includes(w))continue;
    if(!name.includes(w))break;
    end=j;
   }
   result+=text.slice(last,first.at)+'[autoria omitida]';
   last=tokens[end].end;
   i=end;
  }
  return result+text.slice(last);
 };
}

// Display-only projection. Never serialize the source reports into a draft, cycle or model input.
export async function registrationViews(store,formId,parts){
 const ids=parts.flatMap(part=>part.ids);
 let rows;
 try{
  rows=await store.getMany(ids.map(id=>['occurrenceReports',id]),
   ['formId','authorLabel','occurredOn','occurrence','description','classification','details']);
 }catch(error){
  if(!error.code?.startsWith('FI_STORE_'))throw error;
  // A temporary read failure must not block the already published analysis.
  rows=[];
 }
 const byId=new Map(ids.map((id,i)=>[id,rows[i]?.formId===formId?rows[i]:null]));
 const fields=graLayout(formId).filter(f=>f.id!=='author'&&!f.fixedValue);
 return parts.map(part=>{
  const reports=part.ids.map(id=>byId.get(id));
  const redact=withoutAuthor(reports);
  const records=reports.map(r=>r?{...r.classification,...r.details,...r.details?.actionFollowup,
   occurrence:r.occurrence,description:r.description,eventDate:r.occurredOn}:{});
  const registro={};
  for(const f of fields){
   const values=records.map(data=>{
    const v=redact(data[f.id]);
    return f.type==='date'?v.replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1'):v;
   });
   if(!values.some(Boolean))continue;
   registro[f.id]=new Set(values).size===1?values[0]:values.map((v,i)=>
    'Relato '+(i+1)+' · '+(v||'Não informado')).join('\n');
  }
  return {registro,incomplete:reports.some(r=>!r),redact};
 });
}
