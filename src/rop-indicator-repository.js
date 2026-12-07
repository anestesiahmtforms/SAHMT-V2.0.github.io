import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,query,runTransaction,serverTimestamp,where} from 'firebase/firestore';
import {getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession} from './fc-module-firebase.js';
import {createRopIndicatorRepository} from './rop-indicator-data.js';

export async function openRopIndicatorRepository({uid,ropId,isCurrent,administrator=Boolean(ropId)}) {
 if(!await waitForIndicatorsSession({isCurrent}))throw new Error('ROP_SESSION_REQUIRED');
 return createRopIndicatorRepository({db:getIndicatorsFirestore(),auth:getIndicatorsAuth(),uid,ropId,isCurrent,administrator,
  collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,query,runTransaction,serverTimestamp,where});
}
