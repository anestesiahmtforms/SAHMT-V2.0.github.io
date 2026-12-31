import {decodeFields} from '../worker-training/firestore.js';
import {fiError} from './store.js';

const valid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function check(ok){if(!ok)throw fiError('FH_SCORE_HISTORY_INVALID');}
async function unpack(store,collection,key){
 check(valid(key));
 const doc=await store.get(collection,key);
 check(typeof doc?.packed==='string');
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(doc.packed));
 check(Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')===key);
 return JSON.parse(doc.packed);
}

// For the authorized server only. A fixed immutable revision never includes live deltas.
export function createHistoryReader(store,version){
 let pending;
 async function load(){
  const manifest=await unpack(store,'functionalScoreHistoryVersions',version);
  check(manifest.schema===1&&manifest.counts?.[0]>0&&Array.isArray(manifest.pages)&&manifest.pages.length<=100);
  const scores=[],months=[],seen=new Set();
  for(const key of manifest.pages){
   const rows=await unpack(store,'functionalScoreHistoryPages',key);
   check(Array.isArray(rows));
   for(const {collectionId,id,fields} of rows){
    const path=collectionId+'/'+id;
    check(id&&!seen.has(path));seen.add(path);
    const row={...decodeFields(fields),id};
    if(collectionId==='communicationActivityScores')scores.push(row);
    else{check(collectionId==='communicationMonthlyPendingPenalties');months.push(row);}
   }
  }
  check(scores.length===manifest.counts[0]&&months.length===manifest.counts[1]);
  return {scores,months};
 }
 const read=()=>pending??=load().catch(error=>{pending=undefined;throw error;});
 return {
  async activityScores(uid){const {scores}=await read();return structuredClone(uid===undefined?scores:scores.filter(s=>s.uid===uid));},
  async monthlyPendingPenalties(){return structuredClone((await read()).months);}
 };
}
