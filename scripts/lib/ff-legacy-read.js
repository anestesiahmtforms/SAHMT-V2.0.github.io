// Read-only adapter for historical migration comparisons. Not bundled in either Worker.
import {createStore as base} from '../../worker-communication/store.js';
import {decodeFields} from '../../worker-training/firestore.js';
import {id,fail} from '../../communication/domain.js';
export function createStore(options){
 return base({...options,archiveReader:({page,request,source})=>{
 async function monthlyPendingPenalties(){
  const collection='communicationMonthlyPendingPenalties',rows=[];
  let cursor='';
  do{
   const batch=await page(collection,{limit:21,cursor,fields:['cutoff','entries']});
   rows.push(...batch);
   cursor=batch.length===21?batch.at(-1).id:'';
  }while(cursor);
  return rows;
 }
 async function activityScores(uid){
  if(source)throw fail('COMM_SOURCE_DENIED',403);
  const collection='communicationActivityScores',items=[];
  const query={
   from:[{collectionId:collection}],limit:uid?250:750,
   orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],
   select:{fields:['uid','kind','activityId','edition','title','deadlineAt','completedAt','status'].map(fieldPath=>({fieldPath}))},
   ...(uid?{where:{fieldFilter:{field:{fieldPath:'uid'},op:'EQUAL',value:{stringValue:id(uid)}}}}:{})
  };
  for(let page=0;page<3000/query.limit;page++){
   const rows=(await request(':runQuery',{structuredQuery:query},uid?undefined:1536*1024)).filter(row=>row.document);
   for(const {document} of rows)items.push(decodeFields(document.fields||{}));
   if(rows.length<query.limit)return items;
   query.startAt={values:[{referenceValue:rows.at(-1).document.name}],before:false};
  }
  throw fail('COMM_ACTIVITY_SCORE_CAPACITY',503);
 }
 return {activityScores,monthlyPendingPenalties};
 }});
}
