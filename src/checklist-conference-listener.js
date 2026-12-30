import {isValidDateKey} from './schedule-date.js';

import {checklistConferenceDisplay} from './checklist-conference-display.js';
export {checklistConferenceDisplay};
/** One shared daily acknowledgement and a bounded historical signature query. */
export function createChecklistConferenceListener(options,onNext,onError,{sdk,db}={}) {
  const {uid,day,ownSigla,readSignatures=true}=options||{};
  if(!uid||typeof uid!=='string'||!isValidDateKey(day))throw Error('Conferência sem sessão ou data válida.');
  const sources=[{key:'request',reference:sdk.doc(db,'checklistSignatureRequests',day)}];
  if(readSignatures)sources.push({key:'signatures',reference:sdk.query(sdk.collection(db,'checklistSignatures'),
    sdk.where('date','==',day),sdk.limit(101))});
  const states=new Map(sources.map(({key})=>[key,{ready:false,fromCache:true,pending:false}]));
  let stopped=false,signatures=[],request=null;const stops=new Map();
  const publish=()=>{
    if(stopped)return;
    const values=[...states.values()],error=values.find(value=>value.error)?.error||null;
    onNext({ready:values.every(value=>value.ready),fromCache:values.some(value=>value.fromCache),
      hasPendingWrites:values.some(value=>value.pending),error,
      confirmation:checklistConferenceDisplay({day,uid,ownSigla,signatures,request})});
  };
  const closeSource=key=>{const unsubscribe=stops.get(key);stops.delete(key);unsubscribe?.();};
  const stop=()=>{stopped=true;for(const key of [...stops.keys()])closeSource(key);};
  try {
    for(const {key,reference} of sources)stops.set(key,sdk.onSnapshot(reference,{includeMetadataChanges:true},snapshot=>{
      if(stopped||(key==='signatures'&&states.get(key)?.settled))return;
      const pending=snapshot.metadata?.hasPendingWrites===true;
      if(key==='request')request=!pending&&snapshot.exists()?{id:snapshot.id,...snapshot.data()}:null;
      else signatures=snapshot.docs.filter(item=>!item.metadata?.hasPendingWrites).map(item=>({id:item.id,...item.data()}));
      const truncated=key==='signatures'&&snapshot.docs.length>100;
      const settled=key==='signatures'&&snapshot.metadata?.fromCache===false&&!pending;
      states.set(key,{ready:true,fromCache:snapshot.metadata?.fromCache!==false,pending,settled,
        error:truncated?Error('Conferências do dia requerem revisão.'):null});publish();
      // History is read once; only the single daily acknowledgement stays live.
      if(settled)queueMicrotask(()=>closeSource(key));
    },error=>{if(stopped)return;states.set(key,{ready:true,fromCache:true,error});publish();onError?.(error);}));
  }catch(error){stop();throw error;}
  return stop;
}

export async function watchChecklistConference(options,onNext,onError) {
  const [sdk,{db}]=await Promise.all([import('firebase/firestore'),import('./firebase.js')]);
  const modules=await import('./operational-module-firebase.js');
  const targetDb=modules.operationalModuleEnabled('FG')?await modules.getOperationalModuleDatabase('FG',options.uid,{realtime:true}):db;
  return createChecklistConferenceListener(options,onNext,onError,{sdk,db:targetDb});
}
