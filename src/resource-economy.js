// Only current-tab memory. Never persist documents, tokens or role grants.
let states=new WeakMap(),epoch=0;
export function resetEconomy(){states=new WeakMap();epoch++;}
export function economyFor(owner,scope,revision,clock=Date.now){
 if(!owner||typeof owner!=='object')return null;
 let state=states.get(owner);
 const day=new Date(clock()).toISOString().slice(0,10);
 if(!state||state.scope!==scope||state.revision!==revision||state.day!==day){
  state={scope,revision,day,level:0,cache:new Map()};
  states.set(owner,state);
 }
 const valid=()=>states.get(owner)===state&&!scope?.controller?.signal.aborted&&new Date(clock()).toISOString().slice(0,10)===day;
 return {
  level:()=>valid()?state.level:0,
  report(level){if(valid()&&Number.isInteger(level)&&level>=0&&level<=4)state.level=level;},
  version:()=>epoch,
  clear(){state.cache.clear();epoch++;},
  save(key,value,version){
   if(!valid()||version!==epoch)return;
   if(state.cache.size>=24)state.cache.delete(state.cache.keys().next().value);
   state.cache.set(key,{at:clock(),value:structuredClone(value)});
  },
  read(key,ttl){
   const item=valid()&&state.cache.get(key);
   if(!item||clock()<item.at||clock()-item.at>=ttl)return;
   return structuredClone(item);
  }
 };
}
if(typeof window!=='undefined'){
 for(const event of ['communication:activity-completed','html-training-score-updated','sahmt-activities-changed','online'])
  window.addEventListener(event,resetEconomy);
 globalThis.navigator?.serviceWorker?.addEventListener?.('message',e=>{
  if(e.data?.source==='SAHMT_FF'&&e.data.type==='NEW_COMMUNICATION')resetEconomy();
 });
}
