import {topics,extraTips,issues,participantTip} from '../src/luna-topics.js';
import {teamTips} from '../src/ane-repertoire.js';
import {fiError} from './store.js';

const collection='fiControlConfig';
const key=topic=>'ane-bank-'+topic;
const invalid=()=>fiError('FI_INPUT_INVALID',400);
const conflict=()=>fiError('FI_STORE_CONFLICT',409);
const valid=(tip,topic)=>typeof tip==='string'&&!!tip&&participantTip(tip,topic)===tip;
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),
 n=>n.toString(16).padStart(2,'0')).join('');

// Import even expired suggestions once. A saved empty list is intentional.
async function initial(tx,topic){
 const items=[...new Set([...(teamTips[topic]||[]),topics[topic][1],...extraTips[topic]])];
 const names=Object.keys(issues);
 const rows=await tx.getMany(names.map(issue=>['fiAiRuns','ane-luna-v1-'+topic+'-'+issue]));
 const recent={};
 rows.forEach((row,i)=>{
  if(!valid(row?.tip,topic))return;
  if(!items.includes(row.tip))items.push(row.tip);
  if(Number.isFinite(row.at))recent[names[i]]={tip:row.tip,at:row.at};
 });
 return {items,recent,removed:[],revision:1};
}
export async function readBank(store,topic){
 const saved=await store.get(collection,key(topic));
 if(saved)return saved;
 return store.transaction(async tx=>{
  const existing=await tx.get(collection,key(topic));
  if(existing)return existing;
  const bank=await initial(tx,topic);
  tx.set(collection,key(topic),bank);
  return bank;
 });
}
export async function remember(store,topic,issue,tip,at){
 const hash=await digest(tip);
 return store.transaction(async tx=>{
  const bank=await tx.get(collection,key(topic));
  if(!bank||bank.removed.includes(hash))return false;
  if(!bank.items.includes(tip)){
   bank.items.push(tip);
   bank.revision++;
  }
  bank.recent[issue]={tip,at};
  tx.set(collection,key(topic),bank);
  return true;
 });
}
export async function manageBank(store,input){
 const {topic,op,index,revision}=input;
 if(typeof topic!=='string'||!Object.hasOwn(topics,topic))throw invalid();
 const view=({items,revision})=>({items,revision});
 if(op==='list'&&Object.keys(input).length===2)return view(await readBank(store,topic));
 const fields={add:'op,revision,tip,topic',edit:'index,op,revision,tip,topic',delete:'index,op,revision,topic'};
 if(typeof op!=='string'||!Object.hasOwn(fields,op)||Object.keys(input).sort().join()!==fields[op])throw invalid();
 const tip=typeof input.tip==='string'?input.tip.trim():'';
 if(op!=='delete'&&!valid(tip,topic))throw invalid();
 return store.transaction(async tx=>{
  const bank=await tx.get(collection,key(topic));
  if(!bank||bank.revision!==revision)throw conflict();
  const {items,recent,removed}=bank;
  if(op!=='add'&&(!Number.isInteger(index)||index<0||index>=items.length))throw invalid();
  if(tip&&items.some((item,i)=>i!==index&&item.toLowerCase()===tip.toLowerCase()))throw fiError('ANE_DUPLICATE',409);
  if(op!=='add'){
   const [old]=items.splice(index,1);
   removed.push(await digest(old));
   for(const issue of Object.keys(recent))if(recent[issue].tip===old)delete recent[issue];
  }
  if(tip){
   const hash=await digest(tip);
   bank.removed=removed.filter(value=>value!==hash);
   items.splice(op==='add'?0:index,0,tip);
  }
  bank.revision++;
  tx.set(collection,key(topic),bank);
  return view(bank);
 });
}
