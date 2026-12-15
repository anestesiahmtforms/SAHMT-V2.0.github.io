import {fiControlRequest} from '../fi-control-client.js';
import manifest from '../modules/satisfacao-cliente/module.json' with {type:'json'};

export async function request(action,input,{uid,signal,isCurrent}){
  if(!isCurrent()||!manifest.actions.includes(action))throw Error('FI_FORBIDDEN');
  return fiControlRequest(action,input,uid,{signal});
}
