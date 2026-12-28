import {phaseOneBundle,phaseOneReports,phaseActivity,quarterPhase} from '../communication/phase-one.js';
export function phaseOneHash(id,messageId,itemId){
  if(!phaseActivity(id)||!/^activity-[a-zA-Z0-9-]{1,100}$/.test(messageId)||itemId&&id!==phaseOneBundle)return null;
  if(quarterPhase(id))return '#/management-hub/indicators/required/'+messageId+'?phase1='+id;
  const entry=phaseOneReports.find(r=>r.id===(itemId||id));
  if(!entry&&(id!==phaseOneBundle||itemId))return null;
  return '#/modulo/'+(entry?.module||'indicadores-pessoas')+'?required='+messageId+'&phase1='+id+(itemId?'&item='+itemId:'');
}
// Personal shortcuts never create a Communication obligation or message ID.
export function anePhaseLink(hash){
 const survey=phaseOneReports.find(r=>hash==='#/modulo/'+r.module+'?ane='+r.id);
 if(survey)return {route:'modulo/'+survey.module,id:survey.id,report:survey};
 const id=/^#\/management-hub\/indicators\/ane\/([a-z0-9-]+)$/.exec(hash)?.[1];
 const group=id&&quarterPhase(id);
 return group?{route:'management-hub',id,group}:null;
}

export function phaseOneLink(hash){
  const quarterly=typeof hash==='string'&&/^#\/management-hub\/indicators\/required\/(activity-[a-zA-Z0-9-]{1,100})\?phase1=([a-z0-9-]+)$/.exec(hash);
  if(quarterly){
    const [,messageId,id]=quarterly,group=quarterPhase(id);
    return group&&phaseOneHash(id,messageId)===hash?{route:'management-hub',messageId,id,group}:null;
  }
  if(typeof hash!=='string'||!hash.startsWith('#/modulo/')||!hash.includes('?required='))return null;
  const params=new URLSearchParams(hash.slice(hash.indexOf('?')+1));
  const messageId=params.get('required'),id=params.get('phase1'),itemId=params.get('item');
  if(phaseOneHash(id,messageId,itemId)!==hash)return null;
  const report=phaseOneReports.find(r=>r.id===(itemId||id));
  return {route:hash.slice(2,hash.indexOf('?')),messageId,id,report,
    menu:itemId?phaseOneHash(id,messageId):null,
    entries:report?[]:phaseOneReports.map(r=>({id:r.id,label:r.label,hash:phaseOneHash(id,messageId,r.id)}))};
}
