import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {FF} from '../communication/domain.js';

const ff='projects/'+FF.projectId+'/databases/'+FF.databaseId+'/documents';
const fh='projects/sahmt-etiquetas-fh/databases/(default)/documents';
const collections=['communicationActivityScores','communicationMonthlyPendingPenalties'];
const digest=s=>createHash('sha256').update(s).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error(code)};
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
async function client(root,email){
 const token=await firebaseCliAccountToken(email);
 return async(path,body)=>{
  const r=await fetch('https://firestore.googleapis.com/v1/'+root+path,{
   method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(r.status===404&&!body&&root===fh)return null;
  check(r.ok,(root===ff?'FF':'FH')+'_HTTP_'+r.status);
  return r.json();
 };
}
// One read-only snapshot for both collections. No export files, no source writes.
export async function snapshot(source){
 const {transaction}=await source(':beginTransaction',{options:{readOnly:{}}});
 check(transaction,'FF_TRANSACTION');
 const records=[];
 try{
  for(const collectionId of collections){
   const prefix=ff+'/'+collectionId+'/';
   const query={from:[{collectionId}],limit:250,orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}]};
   let previous='';
   for(;;){
    const result=await source(':runQuery',{transaction,structuredQuery:query});
    check(Array.isArray(result)&&result.length&&result.every(row=>row.readTime&&!row.error&&!row.skippedResults),'FF_INCOMPLETE');
    const docs=result.filter(r=>r.document).map(r=>r.document);
    for(const {name,fields,updateTime} of docs){
     check(name.startsWith(prefix)&&name>previous&&updateTime&&fields,'FF_INVALID_ROW');
     const id=name.slice(prefix.length);
     check(id&&!id.includes('/')&&(collectionId===collections[0]?fields.uid?.stringValue&&fields.status?.stringValue:fields.cutoff?.integerValue),'FF_INVALID_FIELDS');
     records.push({collectionId,id,fields,updateTime});
     previous=name;
    }
    check(records.length<=10000,'FF_MIGRATION_BUDGET');
    if(docs.length<query.limit)break;
    query.startAt={values:[{referenceValue:previous}],before:false};
   }
  }
  check(records[0]?.collectionId===collections[0],'FF_EMPTY');
  return records;
 }finally{await source(':rollback',{transaction}).catch(()=>{});}
}
// Immutable, content-addressed pages. Never replace a live version or a conflicting document.
export async function migrate(source,target,apply=false){
 const records=await snapshot(source);
 const pages=[];
 let lines=[],size=0;
 function flush(){
  if(!lines.length)return;
  const packed='['+lines.join(',')+']';
  pages.push({key:digest(packed),packed});
  lines=[];size=0;
 }
 for(const row of records){
  const line=JSON.stringify(canonical(row)),bytes=Buffer.byteLength(line)+1;
  check(bytes<1000000,'FH_ROW_TOO_LARGE');
  if(size+bytes>480000)flush();
  lines.push(line);size+=bytes;
 }
 flush();
 check(pages.length<=100,'FH_PAGE_BUDGET');
 const manifest={schema:1,counts:collections.map(c=>records.filter(r=>r.collectionId===c).length),pages:pages.map(p=>p.key)};
 const packed=JSON.stringify(manifest),version=digest(packed);
 if(apply){
  async function ensure(path,value){
   const fields={packed:{stringValue:value}};
   let doc=await target('/'+path);
   if(!doc){
    await target(':commit',{writes:[{update:{name:fh+'/'+path,fields},currentDocument:{exists:false}}]});
    doc=await target('/'+path);
   }
   check(isDeepStrictEqual(doc?.fields,fields),'FH_VERIFICATION_FAILED');
   return JSON.parse(doc.fields.packed.stringValue);
  }
  let pos=0;
  for(const page of pages){
   const rows=await ensure('functionalScoreHistoryPages/'+page.key,page.packed);
   for(const row of rows)check(isDeepStrictEqual(row,records[pos++]),'FH_RECORD_MISMATCH');
  }
  check(pos===records.length,'FH_COUNT_MISMATCH');
  await ensure('functionalScoreHistoryVersions/'+version,packed);
 }
 return {version,counts:manifest.counts,pages:pages.length,verified:apply};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const apply=process.argv[2]==='--copy';
  check(process.argv.length===3&&(apply||process.argv[2]==='--dry-run'),'USE_--dry-run_OR_--copy');
  const source=await client(ff,'anestesiahmtforms6@gmail.com');
  const target=apply?await client(fh,'etiquetassahmt@gmail.com'):null;
  console.log(await migrate(source,target,apply));
 }catch(e){console.error(/^[A-Z0-9_-]+$/.test(e.message)?e.message:'MIGRATION_FAILED');process.exitCode=1;}
}
