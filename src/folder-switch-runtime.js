import {createFolderSwitches} from './folder-switches.js';
import {operationalFolderState,operationalFolderConfiguredState,operationalFolderPolicy} from './operational-folder-runtime.js';
import {functionalFolderPolicy} from './functional-folder-policy.js';
import {deployment} from './deployment-context.js';
import './folder-switches.css';

export function installFolderSwitches(root,session){
 const controls=createFolderSwitches({
  session,state:operationalFolderState,policyState:operationalFolderConfiguredState,policy:operationalFolderPolicy,functionalPolicy:functionalFolderPolicy,
  notify:text=>root.ownerDocument.defaultView.alert(text),
  async publish({functional,data,uid,valid}){
   if(functional){
    const [{requestFunctionalFolderPolicy},{auth:faAuth}]=await Promise.all([import('./functional-client.js'),import('./firebase-auth.js')]);
    if(!valid())return;
    return requestFunctionalFolderPolicy({faAuth,uid,operation:'PUBLISH',input:data,isCurrent:valid});
   }
   if(deployment.target==='FB'){
    const {publishManagementFolder}=await import('./management-folder-publisher.js');
    if(!valid())return;
    return publishManagementFolder({uid,data,valid});
   }
   const {fiControlRequest}=await import('./fi-control-client.js');
   if(!valid())return;
   return fiControlRequest('folders.publish',data,uid);
  }
 });
 root.addEventListener('click',controls.click,true);
 return controls;
}
