import test from 'node:test';
import assert from 'node:assert/strict';
import {createFirestoreStore,encodeFields} from '../worker-training/firestore.js';
import {readFePerformance} from '../worker-fe-surveys/performance-read.js';
import {vaccinationMemoryStore} from './helpers/vaccination-memory-store.js';

const S='fePerformanceSummaries',V='feVaccinationUpdatedPerformanceSummaries',R='fePerformanceReference';
function synthetic(scores,ref=0){
  const store=vaccinationMemoryStore();
  store.seed(R,'current',{maxTotal:ref,eligibleCount:scores.length});
  for(const [uid,s,v] of scores){
    if(s)store.seed(S,uid,{uid,total:s});
    if(v)store.seed(V,uid,{uid,total:v});
  }
  return store;
}

test('FE stops at the first proven maximum and reads only personal awards',async()=>{
  const db=synthetic([['me',1,1],['z',3,4],...Array.from({length:110},(_,i)=>['p'+i,1,4])],3);
  const pages=[];
  const res=await db.readOnly(tx=>readFePerformance({...tx,
    topTotals:(...args)=>{pages.push(args);return tx.topTotals(...args);},
    getMany:()=>assert.fail('unnecessary peer reads'),
    list:(c,filters)=>{assert.deepEqual(filters,[{field:'uid',op:'EQUAL',value:'me'}]);return tx.list(c,filters);}
  },'me'));
  assert.deepEqual(pages,[[S,1],[V,1]]);
  assert.equal(res.summary.total,2);
  assert.deepEqual(res.reference,{maxTotal:7,eligibleCount:112});
});

test('FE follows tied pages to the best combination with different leaders and a stale reference',async()=>{
  const scores=[['z',8,0],['a',7,4],['me',1,2],['y',0,5],...Array.from({length:33},(_,i)=>['p'+i,1,4])];
  const db=synthetic(scores,1);
  const res=await db.readOnly(tx=>readFePerformance(tx,'me'));
  assert.equal(res.reference.maxTotal,11);
  assert.equal(res.summary.total,3);
  assert.equal(JSON.stringify(res).includes('"uid":"a"'),false);
});

test('FE agrees with exhaustive sums across sparse, empty and overlapping ledgers',async()=>{
  let state=27;
  const random=n=>(state=state*16807%2147483647)%n;
  for(let round=0;round<100;round++){
    const rows=Array.from({length:round},(_,i)=>['u'+i,random(5),random(9)]);
    const ref=round%5===0?0:Math.max(0,...rows.map(r=>r[1]));
    const db=synthetic(rows,ref);
    for(const uid of ['u0','u'+random(100),'absent']){
      const res=await db.readOnly(tx=>readFePerformance(tx,uid));
      const [,s,v]=rows.find(r=>r[0]===uid)||[uid,0,0];
      assert.equal(res.summary.total,s+v);
      assert.equal(res.reference.maxTotal,Math.max(ref,s+v,...rows.filter(r=>r[2]).map(r=>r[1]+r[2])));
    }
  }
});

test('FE REST keeps one read-only snapshot, projects totals, uses an exclusive cursor and closes on failure',async()=>{
  const seen=[];
  const store=createFirestoreStore({projectId:'outros-48120',getAccessToken:async()=>'synthetic',
    fetchImpl:async(url,init)=>{
      const op=url.split(':').pop();
      seen.push([op,JSON.parse(init.body)]);
      if(op==='beginTransaction')return Response.json({transaction:'t'});
      if(op==='rollback')return Response.json({});
      if(seen.length===2)return Response.json([{document:{name:'projects/outros-48120/databases/(default)/documents/'+V+'/z',fields:encodeFields({total:4})}}]);
      return Response.json({error:{status:'UNAVAILABLE'}},{status:503});
    }});
  await assert.rejects(store.readOnly(async tx=>{
    assert.equal(tx.set,undefined);
    const [first]=await tx.topTotals(V,1);
    await tx.topTotals(V,4,first);
  }),{code:'TRAINING_STORE_UNAVAILABLE'});
  assert.deepEqual(seen.map(r=>r[0]),['beginTransaction','runQuery','runQuery','rollback']);
  assert.deepEqual(seen[0][1],{options:{readOnly:{}}});
  for(const [,body] of seen.slice(1))assert.equal(body.transaction,'t');
  const q=seen[2][1].structuredQuery;
  assert.deepEqual(q.select.fields,[{fieldPath:'total'}]);
  assert.deepEqual(q.orderBy.map(o=>[o.field.fieldPath,o.direction]),[['total','DESCENDING'],['__name__','DESCENDING']]);
  assert.deepEqual(q.startAt,{before:false,values:[{integerValue:'4'},{referenceValue:'projects/outros-48120/databases/(default)/documents/'+V+'/z'}]});
});
