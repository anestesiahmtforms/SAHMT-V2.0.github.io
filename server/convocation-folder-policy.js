import {assertFolderReadable} from './folder-read-policy.js';
import {readFirestoreFolderPolicy} from './firestore-folder-policy.js';
import {functionalFolderPolicyValid} from '../src/operational-folders.js';

const functionalForms=Object.freeze({
 'consultas/biosseguranca/vacinacao':'funcional/biosseguranca/vacinacao',
 'consultas/cadastro-profissional':'funcional/cadastro-profissional',
 'consultas/epidemiologico':'funcional/cadastro-epidemiologico',
 'consultas/pesquisas/clima':'funcional/pesquisas-institucionais/clima',
 'consultas/pesquisas/estresse':'funcional/pesquisas-institucionais/estresse-fadiga'
});
const functionalPolicyRoot='https://firestore.googleapis.com/v1/projects/sahmt-funcional-fk/databases/(default)/documents';
export async function readFunctionalConvocationPolicy(getAccessToken,fetchImpl){
 return readFirestoreFolderPolicy({root:functionalPolicyRoot,token:await getAccessToken(),fetchImpl});
}

export async function assertConvocationFolderReadable(policy,folder,readFunctionalPolicy){
 try{
  if(policy!==null)assertFolderReadable(policy,folder);
 }catch(error){
  if(error.code!=='FOLDER_DISABLED'||!Object.hasOwn(functionalForms,folder)||!readFunctionalPolicy)throw error;
  const functionalPolicy=await readFunctionalPolicy();
  if(functionalPolicy===null)throw error;
  if(!functionalFolderPolicyValid(functionalPolicy))throw Object.assign(Error('FOLDER_POLICY_INVALID'),{status:503,code:'FOLDER_POLICY_INVALID'});
  assertFolderReadable(functionalPolicy,functionalForms[folder]);
 }
}
