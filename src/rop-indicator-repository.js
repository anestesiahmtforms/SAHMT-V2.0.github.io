import {doc,getDocFromServer,serverTimestamp,setDoc} from 'firebase/firestore';
import {getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession} from './fc-module-firebase.js';
import {ropIndicatorIds} from './rop-indicator-catalog.js';

export async function openRopIndicatorRepository({uid,ropId,isCurrent}) {
  if(!ropIndicatorIds.includes(ropId)||!await waitForIndicatorsSession({isCurrent}))
    throw Error('ROP_SESSION_REQUIRED');
  const auth=getIndicatorsAuth(),db=getIndicatorsFirestore();
  const target=period=>{
    if(!isCurrent()||auth.currentUser?.uid!==uid)throw Error('ROP_SESSION_CHANGED');
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))throw Error('ROP_PERIOD_INVALID');
    return doc(db,'ropIndicatorRecords',ropId,'periods',period);
  };
  return {
    async load(period) {
      const record=await getDocFromServer(target(period));
      return record.data()??null;
    },
    async save(period,fields,version) {
      const next={...fields,version:version+1};
      await setDoc(target(period),{...next,updatedBy:uid,updatedAt:serverTimestamp()});
      return next;
    }
  };
}
