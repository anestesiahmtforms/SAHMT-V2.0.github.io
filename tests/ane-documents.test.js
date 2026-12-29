import test from 'node:test';
import assert from 'node:assert/strict';
import {documentLinks} from '../src/ane-documents.js';
import {matchAne} from '../src/ane-search.js';
test('ANE consulta apenas documentos publicados do perfil, sem iniciar atividade',async()=>{
 const calls=[];
 let live=true;
 const common={id:'p',version:4,title:'Via aérea',category:'Protocolos clínicos',status:'PUBLISHED',audienceGroup:'GENERAL'};
 const api=async(action,payload)=>{
  calls.push(action);
  if(action==='LIST')return {trainings:[common,{...common,id:'x',status:'DRAFT'},{...common,id:'y',audienceGroup:'RESTRICTED'}],inactiveTrainings:[common]};
  assert.deepEqual(payload,{trainingId:'p',version:4});
  return {revision:4,sections:[{html:'Conduta'}]};
 };
 const links=await documentLinks(api,()=>live,false,'u');
 assert.equal(links.length,1);
 assert.equal(matchAne(links,'protocolo via aerea').length,1);
 assert.match((await links[0].read())[0].body,/Conduta/);
 assert.deepEqual(calls,['LIST','CONTENT']);
 assert.equal((await documentLinks(api,()=>live,true,'u')).length,2);
 live=false;
 await assert.rejects(links[0].read(),/SESSION_CHANGED/);
});
