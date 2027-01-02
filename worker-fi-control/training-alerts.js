import {documentGroupsFromAccess} from '../src/document-access.js';
import {trainingAccessPath,trainingDocumentAllowed,parseTrainingFolderAccess} from '../src/html-training-folders.js';
import {htmlTrainingActivityState} from '../src/html-training-activity.js';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {fiError} from './store.js';

export async function trainingAlerts(actor,fb){
 const email=actor.email?.trim().toLowerCase();
 if(!email||email.includes('/'))throw fiError('FI_FORBIDDEN',403);
 const policy=await fb.get('htmlTrainingSettings','folders');
 if(!policy?.trainingAlerts?.length)return {items:[]};
 const access=parseTrainingFolderAccess(policy);
 if(!access||!Array.isArray(policy.trainingAlerts)||policy.trainingAlerts.length>450)throw fiError('FI_FOLDER_POLICY_INVALID');
 const ids=[...new Set(policy.trainingAlerts)];
 const area=await fb.get('runtimePolicy','folders');
 if(area)try{assertFolderReadable(area,'gestao/area-gestao-de-documentos');}catch(e){if(e.code==='FOLDER_DISABLED')return {items:[]};throw e}
 const users=await fb.list('users',[{field:'email',op:'EQUAL',value:email}],2);
 const p=users[0];
 if(users.length!==1||!p?.uid||p.uid!==p.id||p.email!==email||p.active!==true||p.access!==true)return {items:[]};
 const groups=documentGroupsFromAccess(await fb.get('documentAccessEmails',email),email);
 const documents=await fb.getMany(ids.map(id=>['htmlTrainings',id]),['id','title','category','subcategory','folderPath','managerUid','audienceGroup','status','version','maxScore']);
 const visible=documents.filter((t,i)=>t?.id===ids[i]&&t.status==='PUBLISHED'&&t.title&&
  trainingDocumentAllowed(access,trainingAccessPath(t),t.id)&&
  (groups.includes(t.audienceGroup)||t.managerUid===p.uid||p.role==='administrador_app'||p.permissions?.admin===true));
 if(!visible.length)return {items:[]};
 const states=await fb.getMany(visible.map(t=>['htmlTrainingStates',t.id+'_'+p.uid]),['uid','trainingId','attempts','run']);
 return {items:visible.flatMap((t,i)=>{
  const state=states[i];
  if(state&&(state.uid!==p.uid||state.trainingId!==t.id||!Array.isArray(state.attempts)))throw fiError('FI_STORE_RESPONSE_INVALID');
  const result=htmlTrainingActivityState(t,state,p.uid);
  if(result.complete)return [];
  return [{id:t.id,title:t.title,progress:result.color,label:state?.attempts.length>=2?'Tentativas esgotadas. Consulte o gestor':result.label}];
 })};
}
