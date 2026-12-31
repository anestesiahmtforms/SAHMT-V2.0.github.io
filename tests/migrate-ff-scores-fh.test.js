import test from 'node:test';
import assert from 'node:assert/strict';
import {migrate} from '../scripts/migrate-ff-scores-fh.mjs';
import {FF} from '../communication/domain.js';

function fixture(n=251){
 const docs=new Map(),writes=[];
 const source=async(path,body)=>{
  if(path===':beginTransaction'){assert.deepEqual(body.options,{readOnly:{}});return {transaction:'snapshot'};}
  assert.equal(body.transaction,'snapshot');
  if(path===':rollback')return {};
  assert.equal(path,':runQuery');
  const q=body.structuredQuery,c=q.from[0].collectionId;
  const monthly=c==='communicationMonthlyPendingPenalties';
  const start=q.startAt?Number(q.startAt.values[0].referenceValue.split('/').at(-1))+1:0;
  const rows=[];
  for(let i=start;i<Math.min(monthly?1:n,start+q.limit);i++){
   const name='projects/'+FF.projectId+'/databases/'+FF.databaseId+'/documents/'+c+'/'+String(i).padStart(4,'0');
   const fields=monthly?{cutoff:{integerValue:'123'},entries:{arrayValue:{}}}:
    {uid:{stringValue:'u'+i},status:{stringValue:i%2?'LATE':'COMPLETED'},title:{stringValue:'a'.repeat(2000)},extra:{integerValue:'9007199254740993'}};
   rows.push({readTime:'t',document:{name,fields,updateTime:'t'}});
  }
  return rows.length?rows:[{readTime:'t'}];
 };
 const target=async(path,body)=>{
  if(!body)return docs.get(path);
  assert.equal(path,':commit');
  const [{currentDocument,update}]=body.writes;
  assert.deepEqual(currentDocument,{exists:false});
  const key=update.name.split('/documents')[1];
  assert.match(key,/^\/functionalScoreHistory(Pages|Versions)\/[a-f0-9]{64}$/);
  assert.ok(!docs.has(key));writes.push(key);docs.set(key,structuredClone(update));
 };
 return {source,target,writes,docs};
}
test('FF → FH preserva cada campo, pagina, verifica e não duplica',async()=>{
 const {source,target,writes,docs}=fixture();
 const dry=await migrate(source,target);
 assert.equal(writes.length,0);
 const result=await migrate(source,target,true);
 assert.deepEqual(result.counts,[251,1]);
 assert.equal(result.version,dry.version);
 assert.ok(result.pages>1);
 assert.match(writes.at(-1),/Versions/);
 assert.equal(JSON.parse(docs.get(writes[0]).fields.packed.stringValue)[0].fields.extra.integerValue,'9007199254740993');
 await migrate(source,target,true);
 assert.equal(writes.length,result.pages+1);
});
test('FF indisponível ou vazio não produz versão no FH',async()=>{
 const {source,target,writes}=fixture(0);
 await assert.rejects(migrate(source,target,true),/FF_EMPTY/);
 await assert.rejects(migrate(async()=>{throw Error('FF_HTTP_429')},target,true),/429/);
 assert.deepEqual(writes,[]);
});
test('FH interrompido retoma sem sobrescrever e divergência impede publicação',async()=>{
 const {source,target,writes,docs}=fixture();
 await assert.rejects(migrate(source,async(p,b)=>{
  if(b&&writes.length)throw Error('offline');
  return target(p,b);
 },true),/offline/);
 const first=docs.get(writes[0]),original=first.fields.packed.stringValue;
 first.fields.packed.stringValue='[]';
 await assert.rejects(migrate(source,target,true),/VERIFICATION_FAILED/);
 assert.equal(writes.length,1);
 first.fields.packed.stringValue=original;
 assert.ok((await migrate(source,target,true)).verified);
});

test('FH usa uma leitura por página da versão e recusa dados corrompidos',async()=>{
 const {createHistoryReader}=await import('../worker-fi-control/fh-score-history.js');
 const {source,target,docs,writes}=fixture();
 const {version,pages}=await migrate(source,target,true);
 let reads=0;
 const store={get:async(c,id)=>{reads++;return {packed:docs.get('/'+c+'/'+id).fields.packed.stringValue};}};
 const reader=createHistoryReader(store,version);
 const [all,one,months]=await Promise.all([reader.activityScores(),reader.activityScores('u1'),reader.monthlyPendingPenalties()]);
 assert.equal(all.length,251);assert.equal(one.length,1);assert.equal(one[0].status,'LATE');assert.equal(months.length,1);
 one[0].status='changed';assert.equal((await reader.activityScores('u1'))[0].status,'LATE');
 assert.equal(reads,pages+1);
 docs.get(writes[0]).fields.packed.stringValue='[]';
 await assert.rejects(createHistoryReader(store,version).activityScores(),/FH_SCORE_HISTORY_INVALID/);
});
