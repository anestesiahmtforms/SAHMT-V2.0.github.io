import {reportDigest} from './fd-publication.js';
import {releases} from './fd-manifest.js';

// Only verified public-to-participants blocks, never authorization, feedback or admin data.
const cache=new Map();
export async function publishedReport(fd,fk,period,revision,digest){
 const entry=Object.hasOwn(releases,period)&&releases[period];
 const hash=typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)?digest:entry&&entry[0]===revision&&entry[1];
 let missing=false;
 if(fd&&hash){
  const hit=cache.get(hash);
  if(hit?.period===period&&hit.revision===revision)return {...hit};
  try{
   const doc=await fd.get('publishedIndicatorReports',hash);
   missing=doc===null;
   if(doc?.period===period&&doc.revision===revision&&typeof doc.body==='string'&&
      reportDigest(doc)===hash){
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(hash,{period,revision,body:doc.body});
    return {period,revision,body:doc.body};
   }
  }catch{/* FD is optional. Use the original on missing, invalid or unavailable copies. */}
 }
 const original=await fk.get('functionalSatisfactionReports',period);
 if(missing&&original?.period===period&&original.revision===revision&&reportDigest(original)===hash){
  fk.syncReport?.({period,revision,body:original.body});
 }
 return original;
}
