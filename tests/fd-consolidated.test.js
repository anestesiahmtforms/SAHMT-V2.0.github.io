import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {publishedReport} from '../worker-fi-control/fd-reports.js';
import {releases} from '../worker-fi-control/fd-manifest.js';
import {createQmentumRepository} from '../src/qmentum-data.js';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';

test('FD verifica edição, integridade e retorno à origem. Nunca inclui o campo administrativo',async()=>{
 const period='demo',revision='v1',body='[{"type":"p","text":"Teste"}]';
 const hash=createHash('sha256').update(JSON.stringify([period,revision,body])).digest('hex');
 releases[period]=[revision,hash];
 const fk={get:async()=> 'original'};
 try{
  for(const get of [async()=>null,async()=>{throw Error()},async()=>({period,revision,body:'[]'})]){
   assert.equal(await publishedReport({get},fk,period,revision),'original');
  }
  let calls=0;
  const fd={get:async(c,k)=>{calls++;assert.equal(k,hash);return {period,revision,body,adminBody:'private'};}};
  for(let i=0;i<2;i++)assert.deepEqual(await publishedReport(fd,fk,period,revision),{period,revision,body});
  assert.equal(await publishedReport(fd,fk,period,'v2'),'original');
  assert.equal(calls,1);
 }finally{delete releases[period];}
});

test('publicação suspensa bloqueia FD antes de ler o relatório',async()=>{
 let calls=0;
 const service=createSatisfaction({guard:{assertOpen:async()=>{}},fk:{getMany:async()=>[{enabled:false}]},fd:{get:async()=>{calls++}}});
 await assert.rejects(service({uid:'test',profile:{uid:'test',access:true,active:true,role:'member',displayName:'Demo',email:'test@example.test'}},'satisfaction.open',{period:'2026-1'}),{code:'SATISFACTION_UNPUBLISHED'});
 assert.equal(calls,0);
});

test('FC lê seis meses por análise, inclusive ao atravessar a virada do ano',async()=>{
 const projectId='indicadores---sahmt',app={options:{projectId}},uid='test',queries=[];
 const auth={app,currentUser:{uid,getIdTokenResult:async()=>({claims:{aud:projectId,iss:'https://securetoken.google.com/'+projectId,sub:uid}})}};
 const identity=x=>x;
 const firestore={doc:(_,c)=>c,getDocFromServer:async()=>({exists:()=>true,data:()=>({uid,access:true,active:true,units:['unit'],role:'manager'})}),
 collection:(_,c,u,k)=>[c,u,k].join('/'),query:(...args)=>args,orderBy:identity,documentId:()=>'id',startAt:identity,endAt:identity,limit:identity,
 getDocsFromServer:async q=>{queries.push(q);return {docs:[]}}};
 const repo=createQmentumRepository({uid,auth,db:{app},firestore});
 for(let q=1;q<=4;q++)await repo.quarterWindow('unit',2026,q);
 assert.deepEqual(queries.map(q=>q.slice(2)),[['2025-10','2026-03',6],['2026-01','2026-06',6],['2026-04','2026-09',6],['2026-07','2026-12',6]]);
 await assert.rejects(repo.quarterWindow('other',2026,1),/PERMISSION_DENIED/);
 assert.equal(queries.length,4);
});
