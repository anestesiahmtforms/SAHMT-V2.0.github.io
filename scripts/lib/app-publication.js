import seed from '../../src/app-version-seed.json' with {type:'json'};
import maintenanceBaseline from './app-publication-maintenance-baseline.json' with {type:'json'};
export const APP_REPOSITORY='anestesiahmtforms/SAHMT-V2.0.github.io';
export const APP_RELEASE_URL='https://anestesiahmtforms.github.io/SAHMT-V2.0.github.io/tools/app-release.json';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const fail=code=>{throw Error('APP_PUBLICATION_'+code);};

const versionPattern=/^V([1-9]\d{0,2})\.(0|[1-9]\d{0,5})$/;
const [,baselineMajor,baselineMinor]=versionPattern.exec(seed.appVersion).map(Number);

export function validateAppPublication(value){
 const version=versionPattern.exec(value?.appVersion||'');
 if(value?.schema!==1||!version||!sha(value.sourceRevision)||!Number.isSafeInteger(value.release)||value.release<=0)fail('PLAN_INVALID');
 if(seed.versionPolicy!=='increment-minor'||Number(version[1])!==baselineMajor||Number(version[2])<baselineMinor)fail('VERSION_NOT_APPROVED');
 return value;
}
export function planAppPublication({metadata,deployedRevision,sourceRevision,comparison,now=Date.now()}){
 if(!sha(deployedRevision)||!sha(sourceRevision)||metadata?.schema!==1)fail('STATE_INVALID');
 const release=metadata.targets?.FA;
 if(!Number.isSafeInteger(release)||release<=0||metadata.targets?.FB!==release)fail('STATE_INVALID');
 const legacy=metadata.sourceRevision===undefined&&metadata.appVersion===seed.legacyAppVersion&&release===seed.release&&deployedRevision===seed.sourceRevision;
 if(!legacy&&metadata.sourceRevision!==deployedRevision)fail('STATE_MISMATCH');
 const match=versionPattern.exec(metadata.appVersion||'');
 if(!match||Number(match[1])>baselineMajor)fail('STATE_INVALID');
 if(sourceRevision===deployedRevision)return validateAppPublication({schema:1,appVersion:metadata.appVersion,sourceRevision,release});
 if(comparison!=='ahead')fail('REVISION_NOT_NEWER');
 if(!Number.isSafeInteger(now)||now<=release)fail('PUBLICATION_TIME_INVALID');
 const liveMinor=Number(match[1])===baselineMajor?Number(match[2]):0;
 const nextVersion='V'+baselineMajor+'.'+(Math.max(baselineMinor,liveMinor)+1);
 return validateAppPublication({schema:1,appVersion:nextVersion,sourceRevision,release:now});
}

export async function prepareAppPublication({sourceRevision,repository,token,fetchImpl=fetch,now=Date.now()}){
 if(repository!==APP_REPOSITORY||!sha(sourceRevision))fail('REPOSITORY_INVALID');
 const api='https://api.github.com/repos/'+APP_REPOSITORY;
 const read=async(url,github=true,missingValue)=>{
  let response;try{response=await fetchImpl(url,{method:'GET',headers:{Accept:'application/json','Cache-Control':'no-cache',...(github&&token?{Authorization:'Bearer '+token}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});}catch{fail('SOURCE_UNAVAILABLE');}
  if(response.status===404&&missingValue!==undefined)return missingValue;
  if(!response.ok)fail('SOURCE_HTTP_'+response.status);
  try{return await response.json();}catch{fail('SOURCE_INVALID');}
 };
 let deployedRevision;
 for(let page=1;page<=5&&!deployedRevision;page++){
  const rows=await read(api+'/deployments?environment=github-pages&per_page=100&page='+page);if(!Array.isArray(rows))fail('SOURCE_INVALID');
  for(const row of rows){
   if(!Number.isSafeInteger(row.id)||row.environment!=='github-pages'||!sha(row.sha))fail('SOURCE_INVALID');
   const statuses=await read(api+'/deployments/'+row.id+'/statuses');if(!Array.isArray(statuses))fail('SOURCE_INVALID');
   if(statuses.some(status=>status.state==='success')){deployedRevision=row.sha;break;}
  }
  if(rows.length<100)break;
 }
 if(!deployedRevision)fail('SUCCESSFUL_DEPLOYMENT_MISSING');
 // Pages was deliberately unpublished for FI/FJ maintenance. The recovery
 // baseline is usable only while GitHub still proves that exact deployment.
 const recovery=maintenanceBaseline.sourceRevision===deployedRevision?maintenanceBaseline:undefined;
 const metadata=await read(APP_RELEASE_URL+'?publication='+sourceRevision+'-'+now,false,recovery);
 const comparison=sourceRevision===deployedRevision?'identical':(await read(api+'/compare/'+deployedRevision+'...'+sourceRevision)).status;
 return planAppPublication({metadata,deployedRevision,sourceRevision,comparison,now});
}

// A deploy-only retry may reuse an artifact built before another publication.
// Recheck immediately before mutation, including version and numeric release.
export async function assertAppPublicationCurrent({plan,...options}){
 validateAppPublication(plan);
 const current=await prepareAppPublication({...options,sourceRevision:plan.sourceRevision,now:plan.release});
 if(current.appVersion!==plan.appVersion||current.release!==plan.release)fail('ARTIFACT_STALE');
 return current;
}
