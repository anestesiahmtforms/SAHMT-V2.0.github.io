import {createHash} from 'node:crypto';
import {releases} from './fd-manifest.js';

// Only verified public-to-participants blocks, never authorization, feedback or admin data.
const cache=new Map();
export async function publishedReport(fd,fk,period,revision){
 const entry=Object.hasOwn(releases,period)&&releases[period];
 if(fd&&entry&&entry[0]===revision){
  const hash=entry[1];
  if(cache.has(hash))return {period,revision,body:cache.get(hash)};
  try{
   const doc=await fd.get('publishedIndicatorReports',hash);
   if(doc?.period===period&&doc.revision===revision&&typeof doc.body==='string'&&
      createHash('sha256').update(JSON.stringify([period,revision,doc.body])).digest('hex')===hash){
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(hash,doc.body);
    return {period,revision,body:doc.body};
   }
  }catch{/* FD is optional. Use the original on missing, invalid or unavailable copies. */}
 }
 return fk.get('functionalSatisfactionReports',period);
}
