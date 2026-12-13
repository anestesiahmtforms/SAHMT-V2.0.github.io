export const catalogCollections=['documents','scopedDocuments','trainings','learningActivities'];
export const catalogIndexId='fb-catalogue';
const maxAge=6*60*60*1000;
const usable=(entry,time,age)=>entry?.schemaVersion===1&&Number.isSafeInteger(entry.updatedAt)&&
 entry.updatedAt<=time&&time-entry.updatedAt<age&&catalogCollections.every(c=>Array.isArray(entry.sections?.[c])&&entry.sections[c].length<301);

async function buildCatalogue({source,target,verifyPolicy=async()=>{},now=Date.now}){
 const updatedAt=now(),sections={};
 // Settle each query before reserving the next part of the same FB read budget.
 for(const collection of catalogCollections){
  const rows=await source.list(collection,[],301);
  sections[collection]=rows.filter(row=>row.deleted!==true&&row.trashed!==true).map(row=>({
   id:row.id,title:String(row.title||''),text:[row.description,row.category].filter(v=>typeof v==='string').join(' · ').slice(0,5000)
  }));
 }
 const entry={schemaVersion:1,sections,updatedAt};
 if(new TextEncoder().encode(JSON.stringify(entry)).length>650000)throw Error('FI_CATALOGUE_TOO_LARGE');
 return target.transaction(async tx=>{
  const prior=await tx.get('fiSearchRecords',catalogIndexId);
  if(usable(prior,now(),maxAge)&&prior.updatedAt>entry.updatedAt)return prior;
  await verifyPolicy();
  tx.set('fiSearchRecords',catalogIndexId,entry);
  return entry;
 });
}

// A manual rebuild is still available to the maintenance script.
export async function refreshFiCatalogue(options){
 const {sections}=await buildCatalogue(options);
 return Object.fromEntries(catalogCollections.map(collection=>[collection,sections[collection].length]));
}

// Only an authorized search can initiate a refresh. A short lease in FI protects
// FB across concurrent Workers. A failed refresh can retry on a later search.
export async function getFiCatalogueOnDemand({source,target,verifyPolicy,now=Date.now}){
 const cached=await target.get('fiSearchRecords',catalogIndexId);
 const time=now();
 if(usable(cached,time,maxAge))return cached;
 const fallback=entry=>usable(entry,time,3*maxAge)?entry:null;
 if(cached?.refreshUntil>time&&cached.refreshUntil<=time+60000)return fallback(cached);
 try{
  const claim=await target.transaction(async tx=>{
   const latest=await tx.get('fiSearchRecords',catalogIndexId);
   if(usable(latest,time,maxAge)||latest?.refreshUntil>time&&latest.refreshUntil<=time+60000)
    return {claimed:false,entry:latest};
   tx.set('fiSearchRecords',catalogIndexId,{...latest,refreshUntil:time+60000});
   return {claimed:true};
  });
  if(!claim.claimed)return fallback(claim.entry);
  return await buildCatalogue({source,target,verifyPolicy,now});
 }catch(error){
  if(error?.code==='FI_FOLDER_POLICY_CHANGED')throw error;
  return fallback(cached);
 }
}
