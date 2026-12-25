import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

const scriptId='1Uz0wbYwRtuRPUVfFgN09S4HM9e5a7QM8D-M9bzZvCI04eRLu5RcDfLJF';
const editors=['sahmtcheck@gmail.com','anestesiahmtaula@gmail.com'];
const api='https://script.googleapis.com/v1/projects/'+scriptId;
const apply=process.argv.includes('--apply');
const demand=(ok,code)=>{if(!ok)throw Error(code);};
const normalize=source=>String(source||'').replace(/^\uFEFF/,'').replaceAll('\r\n','\n').trimEnd();

async function request(url,token,{method='GET',body}={}){
  const response=await fetch(url,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const value=await response.json().catch(()=>({}));
  if(!response.ok)throw Error('FG_APPS_SCRIPT_API_'+response.status);
  return value;
}

async function tokenForEditor(){
  const path=resolve(process.env.USERPROFILE||'C:/Users/HYPER-IA','.clasprc.json');
  const credentials=JSON.parse(await readFile(path,'utf8')).tokens?.[process.argv.includes('--fg-owner')?'sahmt-fg-owner':'default'];
  demand(credentials?.client_id&&credentials?.client_secret&&credentials?.refresh_token,'FG_CLASP_SESSION_UNAVAILABLE');
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:credentials.client_id,client_secret:credentials.client_secret,
      refresh_token:credentials.refresh_token,grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(20000)});
  const value=await response.json().catch(()=>({}));
  demand(response.ok&&value.access_token,'FG_CLASP_SESSION_REFRESH_FAILED');
  const identity=await request('https://www.googleapis.com/oauth2/v2/userinfo',value.access_token);
  demand(editors.includes(identity.email)&&identity.verified_email===true,'FG_APPS_SCRIPT_EDITOR_IDENTITY_MISMATCH');
  if(apply)demand(identity.email==='sahmtcheck@gmail.com','FG_APPS_SCRIPT_DEPLOY_AS_OWNER');
  return value.access_token;
}

try{
  const token=await tokenForEditor();
  const [project,content,deployments]=await Promise.all([
    request(api,token),request(api+'/content',token),request(api+'/deployments',token)
  ]);
  demand(project.scriptId===scriptId&&project.title==='Checklist — FG','FG_APPS_SCRIPT_PROJECT_MISMATCH');
  const deploymentId='AKfycbzEVfCqDL80oP7AnUl3gND9UYG0Sk-xzgS-ED9kMF8gtGbTUj_WsdZ165lkhsi8IsKL';
  const webAppUrl='https://script.google.com/macros/s/'+deploymentId+'/exec';
  const deployment=(deployments.deployments||[]).find(item=>item.deploymentId===deploymentId);
  demand(deployment?.entryPoints?.some(entry=>entry.entryPointType==='WEB_APP'&&entry.webApp?.url===webAppUrl),
    'FG_APPS_SCRIPT_PRODUCTION_DEPLOYMENT_INVALID');
  const liveVersion=deployment.deploymentConfig.versionNumber;
  const existing=content.files.map(({name,type,source})=>({name,type,source}));
  const changes=await Promise.all(['Activation','OperationalSheetControl','Config','Firestore','ChecklistValidation','Performance','PerformancePlan','Runtime','ScienceWebhook',
    'ScoringRules','ScoringIncident','ScoringRecovery'].map(async name=>({
    name,type:'SERVER_JS',source:normalize(await readFile(new URL('../apps-script-fg/'+name+'.gs',import.meta.url),'utf8'))
  })));
  // The v15 planner differs from its tracked copy only in the introductory comment.
  const comparable=file=>file.name==='PerformancePlan'?normalize(file.source).replace(/^\/\/ (?:Generated from the tested FG planner and institutional group functions\.|Authoritative FG planner for historic and versioned checklist entries\.)\n/,''):normalize(file.source);
  const equivalent=(local,remote)=>Boolean(local&&remote&&remote.type===local.type&&comparable(remote)===comparable(local));
  const identical=(left,right)=>left.length===right.length&&left.every(file=>equivalent(file,right.find(row=>row.name===file.name)));
  const changed=changes.filter(local=>!equivalent(local,existing.find(remote=>remote.name===local.name)));
  const live=await request(api+'/content?versionNumber='+liveVersion,token);
  const names=new Set(changes.map(file=>file.name));
  const merged=files=>[...files.filter(file=>!names.has(file.name)).map(({name,type,source})=>({name,type,source})),...changes];
  const headDrift=[...new Set([...existing,...live.files].map(file=>file.name))]
    .filter(name=>!names.has(name)&&!equivalent(existing.find(file=>file.name===name),live.files.find(file=>file.name===name)));
  const liveDrift=changes.filter(file=>{
    const deployed=live.files.find(remote=>remote.name===file.name);
    if(!deployed||equivalent(file,deployed))return false;
    let source='';
    try{source=execFileSync('git',['show','origin/main:apps-script-fg/'+file.name+'.gs'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});}
    catch{return true;}
    return !equivalent({...file,source:normalize(source)},deployed);
  }).map(file=>file.name);
  const needsRelease=changes.some(local=>!equivalent(local,live.files.find(remote=>remote.name===local.name)));
  const summary={scriptId,projectTitle:project.title,liveVersion,deploymentId,
    changedFiles:changed.map(file=>file.name),headDrift,liveDrift,stableWebAppUrl:true};
  if(!apply){
    console.log(JSON.stringify({code:needsRelease?'FG_APPS_SCRIPT_UPDATE_READY':'FG_APPS_SCRIPT_CURRENT',...summary}));
  }else if(needsRelease){
    demand(!liveDrift.length,'FG_APPS_SCRIPT_LIVE_DRIFT');
    const liveCandidate=merged(live.files),editorCandidate=merged(existing);
    const put=files=>request(api+'/content',token,{method:'PUT',body:{scriptId,files}});
    const refreshed=await request(api+'/content',token);
    demand(identical(existing,refreshed.files),'FG_APPS_SCRIPT_CONCURRENT_EDIT');
    let version,staged=false;
    try{
      await put(liveCandidate);
      staged=true;
      const readback=await request(api+'/content',token);
      demand(identical(liveCandidate,readback.files),'FG_APPS_SCRIPT_CONTENT_READBACK_FAILED');
      version=await request(api+'/versions',token,{method:'POST',body:{description:'Checklist FG · períodos por demanda, regras e recuperação de pontuação'}});
      const snapshot=await request(api+'/content?versionNumber='+version.versionNumber,token);
      demand(identical(liveCandidate,snapshot.files),'FG_APPS_SCRIPT_VERSION_CONTENT_MISMATCH');
    }finally{
      if(staged){
        const current=await request(api+'/content',token);
        demand(identical(liveCandidate,current.files),'FG_APPS_SCRIPT_CONCURRENT_EDIT');
        await put(version?editorCandidate:existing);
      }
    }
    demand(identical(editorCandidate,(await request(api+'/content',token)).files),'FG_APPS_SCRIPT_EDITOR_READBACK_FAILED');
    demand(Number.isInteger(version.versionNumber)&&version.versionNumber>liveVersion,'FG_APPS_SCRIPT_VERSION_INVALID');
    const deploymentConfig={scriptId,versionNumber:version.versionNumber,manifestFileName:deployment.deploymentConfig.manifestFileName,
      description:deployment.deploymentConfig.description||'Checklist FG'};
    const updated=await request(api+'/deployments/'+encodeURIComponent(deployment.deploymentId),token,{method:'PUT',body:{deploymentConfig}});
    demand(updated.deploymentConfig?.versionNumber===version.versionNumber&&updated.entryPoints?.some(entry=>
      entry.entryPointType==='WEB_APP'&&entry.webApp?.url===webAppUrl),'FG_APPS_SCRIPT_DEPLOYMENT_READBACK_FAILED');
    console.log(JSON.stringify({code:'FG_APPS_SCRIPT_DEPLOYED',...summary,newVersion:version.versionNumber}));
  }else{
    console.log(JSON.stringify({code:'FG_APPS_SCRIPT_CURRENT',...summary}));
  }
}catch(error){
  console.error(/^[A-Z_0-9]+$/.test(error.message)?error.message:'FG_APPS_SCRIPT_RELEASE_FAILED');
  process.exitCode=1;
}
