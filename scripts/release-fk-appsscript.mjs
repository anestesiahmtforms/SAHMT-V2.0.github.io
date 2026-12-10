// Upload FK's standalone Apps Script source and update only its existing Worker-linked deployment.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

const scriptId='1j2gEzrWUxS5ktin4e38LG_ocLG2bHeP_vHl0lIua2aYA-pX1n2iz5hQr';
const owner='anestesiahmtaula@gmail.com';
const api='https://script.googleapis.com/v1/projects/'+scriptId;
const apply=process.argv.includes('--apply');
const demand=(ok,code)=>{if(!ok)throw Error(code);};

async function request(url,token,{method='GET',body}={}){
  const response=await fetch(url,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const value=await response.json().catch(()=>({}));
  if(!response.ok)throw Error('APPS_SCRIPT_API_'+response.status);
  return value;
}
async function tokenForOwner(){
  const path=resolve(process.env.USERPROFILE||'C:/Users/HYPER-IA','.clasprc.json');
  const credentials=JSON.parse(await readFile(path,'utf8')).tokens?.default;
  demand(credentials?.client_id&&credentials?.client_secret&&credentials?.refresh_token,'CLASP_SESSION_UNAVAILABLE');
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:credentials.client_id,client_secret:credentials.client_secret,
      refresh_token:credentials.refresh_token,grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(20000)});
  const value=await response.json().catch(()=>({}));
  demand(response.ok&&value.access_token,'CLASP_SESSION_REFRESH_FAILED');
  const identity=await request('https://www.googleapis.com/oauth2/v2/userinfo',value.access_token);
  demand(identity.email===owner&&identity.verified_email===true,'APPS_SCRIPT_OWNER_MISMATCH');
  return value.access_token;
}

try{
  const token=await tokenForOwner();
  const [project,content,deployments,localSource,evaluationSource,localManifest,workerConfig]=await Promise.all([
    request(api,token),request(api+'/content',token),request(api+'/deployments',token),
    readFile(new URL('../apps-script-functional/Gateway.gs',import.meta.url),'utf8'),
    readFile(new URL('../apps-script-functional/FunctionalEvaluation.gs',import.meta.url),'utf8'),
    readFile(new URL('../apps-script-functional/appsscript.json',import.meta.url),'utf8'),
    readFile(new URL('../worker-functional-auth/wrangler.toml',import.meta.url),'utf8')
  ]);
  demand(project.scriptId===scriptId&&project.title==='SAHMT Funcional FK','APPS_SCRIPT_PROJECT_MISMATCH');
  const deployedUrl=workerConfig.match(/^APPS_SCRIPT_URL\s*=\s*"([^"]+)"/m)?.[1];
  demand(deployedUrl,'FK_WORKER_SCRIPT_URL_MISSING');
  const candidates=(deployments.deployments||[]).filter(item=>item.entryPoints?.some(entry=>
    entry.entryPointType==='WEB_APP'&&entry.webApp?.url===deployedUrl));
  demand(candidates.length===1,'FK_WEB_APP_DEPLOYMENT_AMBIGUOUS');
  const deployment=candidates[0],config=deployment.deploymentConfig||{};
  demand(config.scriptId===scriptId&&Number.isInteger(config.versionNumber)&&config.manifestFileName,
    'FK_WEB_APP_DEPLOYMENT_INVALID');
  const normalizeSource=source=>String(source||'').replace(/^\uFEFF/,'').replaceAll('\r\n','\n').trimEnd();
  const files=[
    {name:'appsscript',type:'JSON',source:normalizeSource(localManifest)},
    {name:'Gateway',type:'SERVER_JS',source:normalizeSource(localSource)},
    {name:'FunctionalEvaluation',type:'SERVER_JS',source:normalizeSource(evaluationSource)}
  ];
  const existing=content.files||[];
  const matches=(left,right)=>left.name===right.name&&left.type===right.type;
  demand(files.slice(0,2).every(file=>existing.some(remote=>matches(file,remote)))&&
    existing.every(remote=>files.some(file=>matches(file,remote))),'FK_APPS_SCRIPT_FILES_UNEXPECTED');
  const same=({name,type,source})=>existing.some(remote=>matches({name,type},remote)&&normalizeSource(remote.source)===source);
  const current=existing.find(file=>file.name==='Gateway').source||'';
  const live=await request(api+'/content?versionNumber='+config.versionNumber,token);
  const sameFiles=(expected,actual)=>expected.length===actual.length&&expected.every(file=>
    actual.some(remote=>matches(file,remote)&&normalizeSource(file.source)===normalizeSource(remote.source)));
  const paths={appsscript:'appsscript.json',Gateway:'Gateway.gs',FunctionalEvaluation:'FunctionalEvaluation.gs'};
  const liveDrift=files.filter(file=>{
    const deployed=live.files.find(remote=>matches(file,remote));
    if(!deployed||normalizeSource(deployed.source)===file.source)return false;
    const source=execFileSync('git',['show','origin/main:apps-script-functional/'+paths[file.name]],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    return normalizeSource(deployed.source)!==normalizeSource(source);
  }).map(file=>file.name);
  const headDrift=existing.filter(file=>!files.some(candidate=>matches(file,candidate)&&normalizeSource(file.source)===candidate.source)&&
    !live.files.some(remote=>matches(file,remote)&&normalizeSource(file.source)===normalizeSource(remote.source))).map(file=>file.name);
  const liveCurrent=sameFiles(files,live.files);
  const summary={scriptId,projectTitle:project.title,owner,workerUrlMatched:true,deploymentId:deployment.deploymentId,
    liveVersion:config.versionNumber,sourceAlreadyCurrent:files.slice(1).every(same),manifestAlreadyCurrent:same(files[0]),
    liveDrift,headDrift,customLoginCodeStillPresent:/AUTH_SESSION|signInWithCustomToken|createFkCustomToken_/.test(current)};
  if(!apply){
    console.log(JSON.stringify({code:liveCurrent?'FK_APPS_SCRIPT_CURRENT':'FK_APPS_SCRIPT_UPDATE_REQUIRED',...summary}));
  }else if(liveCurrent){
    console.log(JSON.stringify({code:'FK_APPS_SCRIPT_CURRENT',...summary}));
  }else{
    demand(!liveDrift.length&&!headDrift.length,'FK_APPS_SCRIPT_RELEASE_DRIFT');
    demand(sameFiles(existing,(await request(api+'/content',token)).files),'FK_APPS_SCRIPT_CONCURRENT_EDIT');
    await request(api+'/content',token,{method:'PUT',body:{scriptId,files}});
    demand(sameFiles(files,(await request(api+'/content',token)).files),'FK_APPS_SCRIPT_CONTENT_READBACK_FAILED');
    const version=await request(api+'/versions',token,{method:'POST',body:{description:process.env.SAHMT_FK_RELEASE_MESSAGE || 'Atualização do Apps Script do Funcional FK'}});
    demand(Number.isInteger(version.versionNumber)&&version.versionNumber>config.versionNumber,'FK_APPS_SCRIPT_VERSION_INVALID');
    demand(sameFiles(files,(await request(api+'/content?versionNumber='+version.versionNumber,token)).files),'FK_APPS_SCRIPT_VERSION_CONTENT_MISMATCH');
    const deploymentConfig={scriptId,versionNumber:version.versionNumber,manifestFileName:config.manifestFileName,
      description:config.description||'SAHMT Funcional FK - snapshots e pesquisas'};
    const updated=await request(api+'/deployments/'+encodeURIComponent(deployment.deploymentId),token,
      {method:'PUT',body:{deploymentConfig}});
    demand(updated.deploymentConfig?.versionNumber===version.versionNumber&&updated.entryPoints?.some(entry=>
      entry.entryPointType==='WEB_APP'&&entry.webApp?.url===deployedUrl),'FK_APPS_SCRIPT_DEPLOYMENT_READBACK_FAILED');
    console.log(JSON.stringify({code:'FK_APPS_SCRIPT_DEPLOYED',...summary,newVersion:version.versionNumber,
      sameWebAppUrl:true,firestoreProject:'sahmt-funcional-fk'}));
  }
}catch(error){
  console.error(/^[A-Z_0-9]+$/.test(error.message)?error.message:'FK_APPS_SCRIPT_RELEASE_FAILED');process.exitCode=1;
}
