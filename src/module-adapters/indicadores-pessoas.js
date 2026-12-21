import {phaseOneBundle} from '../../communication/phase-one.js';
import {fiControlRequest} from '../fi-control-client.js';
import manifest from '../modules/indicadores-pessoas/module.json' with {type:'json'};

export async function request(action,input,{uid,signal,isCurrent}){
  if(!isCurrent()||!manifest.actions.includes(action))throw Error('FI_FORBIDDEN');
  if(action==='satisfaction.phaseStatus'){
    if(input?.id!==phaseOneBundle||Object.keys(input).length!==1)throw Error('FI_FORBIDDEN');
    return fiControlRequest(action,input,uid,{signal});
  }
  if(typeof input?.period!=='string'||
      !/^pessoas-20\d{2}-(epidemiological|climate|stress)$/.test(input.period))throw Error('FI_FORBIDDEN');
  return fiControlRequest(action,input,uid,{signal});
}
