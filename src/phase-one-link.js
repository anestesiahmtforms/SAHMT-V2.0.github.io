import {phaseOneBundle,phaseOneReports,phaseActivity} from '../communication/phase-one.js';
export function phaseOneHash(id,messageId,itemId){
  if(!phaseActivity(id)||!/^activity-[a-zA-Z0-9-]{1,100}$/.test(messageId)||itemId&&id!==phaseOneBundle)return null;
  const entry=phaseOneReports.find(r=>r.id===(itemId||id));
  if(!entry&&(id!==phaseOneBundle||itemId))return null;
  return '#/modulo/'+(entry?.module||'indicadores-pessoas')+'?required='+messageId+'&phase1='+id+(itemId?'&item='+itemId:'');
}
export function phaseOneLink(hash){
  if(typeof hash!=='string'||!hash.startsWith('#/modulo/')||!hash.includes('?required='))return null;
  const params=new URLSearchParams(hash.slice(hash.indexOf('?')+1));
  const messageId=params.get('required'),id=params.get('phase1'),itemId=params.get('item');
  if(phaseOneHash(id,messageId,itemId)!==hash)return null;
  const report=phaseOneReports.find(r=>r.id===(itemId||id));
  return {route:hash.slice(2,hash.indexOf('?')),messageId,id,report,
    menu:itemId?phaseOneHash(id,messageId):null,
    entries:report?[]:phaseOneReports.map(r=>({id:r.id,label:r.label,hash:phaseOneHash(id,messageId,r.id)}))};
}
