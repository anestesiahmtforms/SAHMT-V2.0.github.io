import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,runTransaction,serverTimestamp,where} from 'firebase/firestore';
import {getIndicatorsAuth,getIndicatorsFirestore,waitForIndicatorsSession} from './fc-module-firebase.js';
import {createStrategicIndicatorRepository} from './strategic-indicator-data.js';

export async function openStrategicIndicatorRepository({uid,isCurrent,indicatorAllowed,administrator=false}){
 if(!await waitForIndicatorsSession({isCurrent}))throw new Error('STRATEGIC_SESSION_REQUIRED');
 return createStrategicIndicatorRepository({db:getIndicatorsFirestore(),auth:getIndicatorsAuth(),uid,isCurrent,indicatorAllowed,administrator,
  collection,doc,getDocFromServer,getDocsFromServer,limit,query,runTransaction,serverTimestamp,where});
}
