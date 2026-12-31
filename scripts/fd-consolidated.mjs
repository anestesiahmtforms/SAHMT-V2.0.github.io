// Manual, create-only copy of released report bodies. No feedback, raw data or adminBody.
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const apply=process.argv.includes('--apply');
const fk='sahmt-funcional-fk',fd='rotinas-8a617';
const auth=new Map(await Promise.all([[fk,'anestesiahmtaula'],[fd,'anestesiahmtforms4']].map(async([project,owner])=>[project,'Bearer '+await firebaseCliAccountToken(owner+'@gmail.com')])));
async function call(p,path,body){
 const r=await fetch('https://firestore.googleapis.com/v1/projects/'+p+'/databases/(default)/documents'+path,{
  method:body?'POST':'GET',headers:{Authorization:auth.get(p),'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Firestore '+r.status);
 return r.json();
}
const name=(p,c,k)=>'projects/'+p+'/databases/(default)/documents/'+c+'/'+k;
const batch=async(p,paths,fields)=>{
 const rows=await call(p,':batchGet',{documents:paths,mask:{fieldPaths:fields}});
 const map=new Map(rows.map(r=>[r.found?.name||r.missing,r.found]));
 assert.equal(map.size,paths.length);assert(paths.every(path=>map.has(path)));return map;
};
const source=await call(fk,'/functionalSatisfactionReports?pageSize=100&mask.fieldPaths=period&mask.fieldPaths=revision&mask.fieldPaths=body');
assert(!source.nextPageToken&&source.documents?.length);
const docs=source.documents.map(({fields:f,name:path})=>{
 const [period,revision,body]=['period','revision','body'].map(k=>f[k]?.stringValue);
 assert(period&&revision&&body&&path===name(fk,'functionalSatisfactionReports',period));
 assert(Array.isArray(JSON.parse(body))&&Buffer.byteLength(body)<900000);
 const hash=createHash('sha256').update(JSON.stringify([period,revision,body])).digest('hex');
 return {period,revision,hash,name:name(fd,'publishedIndicatorReports',hash),fields:{period:f.period,revision:f.revision,body:f.body}};
});
const states=await batch(fk,docs.map(d=>name(fk,'functionalSatisfaction',d.period)),['period','revision','enabled']);
let active=0;
for(const d of docs){
 const s=states.get(name(fk,'functionalSatisfaction',d.period))?.fields;
 assert(s?.period.stringValue===d.period&&s.revision.stringValue===d.revision,'FK version mismatch');
 if(s.enabled?.booleanValue)active++;
}
const read=()=>batch(fd,docs.map(d=>d.name),['period','revision','body']);
const existing=await read();
const missing=docs.filter(d=>!existing.get(d.name));
function verify(rows,subset){
 for(const d of subset)assert(JSON.stringify(['period','revision','body'].map(k=>rows.get(d.name)?.fields[k]?.stringValue))===JSON.stringify(Object.values(d.fields).map(v=>v.stringValue)),'FD mismatch');
}
verify(existing,docs.filter(d=>existing.get(d.name)));
console.log({reports:docs.length,active,missing:missing.length,bytes:Buffer.byteLength(JSON.stringify(docs))});
if(apply){
 if(missing.length)await call(fd,':commit',{writes:missing.map(({name,fields})=>({update:{name,fields},currentDocument:{exists:false}}))});
 verify(await read(),docs);
 const manifest=Object.fromEntries(docs.map(d=>[d.period,[d.revision,d.hash]]));
 await writeFile(new URL('../worker-fi-control/fd-manifest.js',import.meta.url),'// Verified, immutable releases only. No report bodies.\nexport const releases='+JSON.stringify(manifest,null,1)+';\n');
 console.log('Verified',docs.length);
}
