import {fiControlRequest} from '../fi-control-client.js';
import manifest from '../modules/satisfacao-cliente/module.json' with {type:'json'};

export async function request(action,input,{uid,signal,isCurrent}){
  if(!isCurrent()||!manifest.actions.includes(action)||!/^20\d{2}-[12]$/.test(input?.period))throw Error('FI_FORBIDDEN');
  return fiControlRequest(action,input,uid,{signal});
}
