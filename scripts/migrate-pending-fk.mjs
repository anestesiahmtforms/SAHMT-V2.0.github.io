import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {decodeFields} from '../worker-training/firestore.js';
import {version,collection} from '../worker-fi-control/receipt-ledger.js';
import {pendingFor} from '../worker-fi-control/pending.js';
import assert from 'node:assert/strict';
const fk=await firebaseCliAccountToken('anestesiahmtaula@gmail.com'),ff=await firebaseCliAccountToken('anestesiahmtforms6@gmail.com');
const root='https://firestore.googleapis.com/v1/projects/',f=root+'sahmt-comunicacao-ff/databases/comunicacao/documents/',k=root+'sahmt-funcional-fk/databases/(default)/documents/'+collection+'/current';
async function read(path,token,options={}){
 const r=await fetch(path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('MIGRATION_HTTP_'+r.status);
 return r.json();
}
const doc=await read(k,fk),state=JSON.parse(doc.fields.packed.stringValue);
assert.equal(state.version,version);
const before=structuredClone(state);
const idx=decodeFields((await read(f+'communicationObligationIndex/current',ff)).fields);
const ids=[...new Set(idx.entries.flatMap(e=>e.ids))];
const dismiss=await read(f+'communicationObligationBannerDismissals?pageSize=100&mask.fieldPaths=ids',ff);
assert.ok(!dismiss.nextPageToken);
state.dismissals=(dismiss.documents||[]).map(d=>({uid:d.name.split('/').pop(),ids:decodeFields(d.fields).ids}));
assert.ok(state.dismissals.every(d=>Array.isArray(d.ids)&&d.ids.every(id=>typeof id==='string')));
state.bannerVersion=1;
assert.equal(state.pending.length,ids.length);
let recipients=0;
for(const m of state.pending){
 assert.ok(ids.includes(m.id)&&/^[a-zA-Z0-9_-]{1,128}$/.test(m.id));
 const get=async c=>decodeFields((await read(f+c+'/'+m.id,ff)).fields);
 const message=await get('communicationMessages'),snapshot=await get('communicationMessageRecipients');
 assert.ok(snapshot.messageId===m.id&&message.status==='published'&&message.hasActivity);
 const uids=snapshot.items.filter(p=>p.status==='PENDING').map(p=>p.uid).sort();
 assert.ok(JSON.stringify(uids)===JSON.stringify([...m.uids].sort()));
 const indexed=idx.entries.filter(e=>e.ids.includes(m.id)).map(e=>e.uid);
 assert.ok(indexed.every(uid=>snapshot.items.some(p=>p.uid===uid&&['PENDING','COMPLETED','CANCELLED'].includes(p.status))));
 const excluded=uids.filter(uid=>!indexed.includes(uid));
 if(excluded.length)m.bannerExcluded=excluded;
 const visible=uid=>!state.dismissals.some(d=>d.uid===uid&&d.ids.includes(m.id));
 assert.ok(JSON.stringify(uids.filter(uid=>!excluded.includes(uid)&&visible(uid)))===JSON.stringify(indexed.filter(uid=>uids.includes(uid)&&visible(uid)).sort()));
 for(const key of ['activity','publishAt','dueAt','audienceType','audienceValue','activityDeadlineHistory','deadlineAdjusted']){
  try{assert.deepEqual(message[key],m[key]);}catch{throw Error('DIFFERENCE_'+key);}
 }
 m.title=message.title;m.message=message.message;
 assert.ok(typeof m.message==='string'&&typeof m.title==='string');
 for(const uid of uids)pendingFor(state,{uid,email:'test@example.org',scoredPolicy:{}},0);
 recipients+=uids.length;
}
for(const e of idx.entries)pendingFor(state,{uid:e.uid,email:'test@example.org',scoredPolicy:{}},Date.now());
const packed=JSON.stringify(state);
assert.ok(Buffer.byteLength(packed)<900000);
const check=structuredClone(state);
for(const key of ['bannerVersion','dismissals'])delete check[key];
for(const m of check.pending){delete m.title;delete m.message;delete m.bannerExcluded;}
for(const key of ['bannerVersion','dismissals'])delete before[key];
for(const m of before.pending){delete m.title;delete m.message;delete m.bannerExcluded;}
assert.ok(JSON.stringify(check)===JSON.stringify(before));
console.log('verified',ids.length,recipients,state.dismissals.length,Buffer.byteLength(packed));
if(JSON.parse(doc.fields.packed.stringValue).bannerVersion===1)assert.ok(doc.fields.packed.stringValue===packed);
if(process.argv.includes('--apply')&&doc.fields.packed.stringValue!==packed){
 await read(k+'?updateMask.fieldPaths=packed&currentDocument.updateTime='+encodeURIComponent(doc.updateTime),fk,{method:'PATCH',body:JSON.stringify({fields:{packed:{stringValue:packed}}})});
 assert.ok((await read(k,fk)).fields.packed.stringValue===packed);
 console.log('verified write');
}
