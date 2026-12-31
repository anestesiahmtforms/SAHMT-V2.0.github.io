// Run after deploying the writer and before switching the active notices query.
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import assert from 'node:assert/strict';
const token=await firebaseCliAccountToken('anestesiahmtforms6@gmail.com');
const url='https://firestore.googleapis.com/v1/projects/sahmt-comunicacao-ff/databases/comunicacao/documents:runQuery';
const stamp=String(Date.now());
async function query(key){
 const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{
 from:[{collectionId:'communicationMessages'}],limit:360,select:{fields:['status','activity','expiresAt','noticeExpiresAt'].map(fieldPath=>({fieldPath}))},
 where:{fieldFilter:{field:{fieldPath:key},op:'GREATER_THAN',value:{integerValue:stamp}}}
 }})});
 assert(r.ok);const rows=(await r.json()).filter(x=>x.document).map(x=>x.document);
 assert(rows.length<360);return rows;
}
const all=await query('expiresAt'),indexed=await query('noticeExpiresAt');
const visible=list=>list.filter(x=>!x.fields.activity?.mapValue&&x.fields.status?.stringValue==='published');
const expected=visible(all),actual=visible(indexed);
console.log({before:all.length,after:indexed.length,notices:expected.length});
assert(expected.length===actual.length&&expected.every(x=>actual.some(y=>x.name===y.name&&x.fields.expiresAt.integerValue===y.fields.noticeExpiresAt.integerValue)),'Index not ready');
