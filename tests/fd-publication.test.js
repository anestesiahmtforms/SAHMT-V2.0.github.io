import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {publishTransaction,publicationSync,reportDigest,createCopy} from '../worker-fi-control/fd-publication.js';
import {publishedReport} from '../worker-fi-control/fd-reports.js';
const edition={period:'tri-2027-1-QM01',revision:'v2',body:'[{"type":"p","text":"Teste"}]'};

test('Commit repetido ou recusado não dispara publicação fantasma',async()=>{
 const sent=[];
 const fk={transaction:async fn=>{await fn(1);assert.equal(sent.length,0);return fn(2);},syncReport:e=>sent.push(e)};
 const work=(n,stage)=>{stage({...edition,revision:'v'+n,adminBody:'privado'});return n};
 assert.equal(await publishTransaction(fk,work),2);
 assert.deepEqual(sent,[edition]);
 fk.transaction=async fn=>{await fn(3);throw Error('abort')};
 await assert.rejects(publishTransaction(fk,work),/abort/);
 fk.transaction=fn=>fn(4);
 await publishTransaction(fk,()=>({enabled:false}));
 assert.deepEqual(sent,[edition]);
});

test('Criação imutável por digest, sem consultas, sem dados administrativos e com recuperação após erro temporário',async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={project_id:'sahmt-17a16',client_email:'sahmt-folder-policy@sahmt-17a16.iam.gserviceaccount.com',
 private_key:privateKey.export({format:'pem',type:'pkcs8'})};
 const calls=[],pending=[];
 const send=async(url,options)=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fixture',expires_in:3600});
  calls.push([url,options.method,Object.keys(JSON.parse(options.body).fields)]);
  return new Response(null,{status:calls.length===1?503:409});
 };
 const sync=publicationSync({FOLDER_POLICY_SERVICE_ACCOUNT_JSON:JSON.stringify(credentials)},send,p=>pending.push(p));
 sync({...edition,adminBody:'secret'});
 assert.equal(pending.length,1);await Promise.all(pending);
 assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);
 assert.equal(calls[0][0],'https://firestore.googleapis.com/v1/projects/rotinas-8a617/databases/(default)/documents/publishedIndicatorReports?documentId='+reportDigest(edition)+'&mask.fieldPaths=period');
 assert.deepEqual(calls[0].slice(1),['POST',['period','revision','body']]);
 await assert.rejects(createCopy(edition,async()=>'fixture',async()=>new Response(null,{status:403})),/FD_CREATE_FAILED/);
});

test('Leitura autorizada recupera cópia ausente e rejeita conteúdo de outra versão',async()=>{
 const sent=[],fk={get:async()=>({...edition,adminBody:'secret'}),syncReport:e=>sent.push(e)};
 const fd={get:async()=>null};
 const read=rev=>publishedReport(fd,fk,edition.period,rev,reportDigest(edition));
 assert.equal((await read('v2')).body,edition.body);
 assert.deepEqual(sent,[edition]);
 fd.get=async()=>edition;
 fk.get=async()=>null;
 assert.deepEqual(await read('v2'),edition);
 assert.equal(await read('v3'),null);
});
