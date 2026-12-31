import {createHash} from 'node:crypto';
import {createServiceTokenProvider} from '../worker-fa-performance/service-token.js';

export const reportDigest=({period,revision,body})=>
 createHash('sha256').update(JSON.stringify([period,revision,body])).digest('hex');

// FK may retry the callback. Schedule only the body returned by the committed attempt.
export async function publishTransaction(fk,work){
 const {result,edition}=await fk.transaction(async tx=>{
  let edition;
  const result=await work(tx,({period,revision,body})=>{
   edition={period,revision,body};
   return reportDigest(edition);
  });
  return {result,edition};
 });
 if(edition)fk.syncReport?.(edition);
 return result;
}

const root='https://firestore.googleapis.com/v1/projects/rotinas-8a617/databases/(default)/documents/publishedIndicatorReports';
export async function createCopy({period,revision,body},getToken,send){
 const documentId=reportDigest({period,revision,body});
 const fields={period:{stringValue:period},revision:{stringValue:revision},body:{stringValue:body}};
 const response=await send(root+'?documentId='+documentId+'&mask.fieldPaths=period',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
  headers:{Authorization:'Bearer '+await getToken(),'Content-Type':'application/json'},
  body:JSON.stringify({fields})
 });
 await response.body?.cancel();
 if(response.ok||response.status===409)return;
 throw Object.assign(Error('FD_CREATE_FAILED'),{status:response.status});
}

export function publicationSync(env,send,wait){
 let getToken;
 return edition=>{
  const task=(async()=>{
   if(!getToken){
    const credentials=JSON.parse(env.FOLDER_POLICY_SERVICE_ACCOUNT_JSON||'null');
    if(credentials?.client_email!=='sahmt-folder-policy@sahmt-17a16.iam.gserviceaccount.com')throw Error('FD_IDENTITY');
    getToken=createServiceTokenProvider({credentials,fetchImpl:send});
   }
   try{await createCopy(edition,getToken,send);}
   catch(error){
    if(error.status<500||send.remaining?.()<2)throw error;
    await new Promise(resolve=>setTimeout(resolve,400));
    await createCopy(edition,getToken,send);
   }
  })().catch(()=>console.warn('FD_SYNC_DEFERRED'));
  if(wait)wait(task);
 };
}
