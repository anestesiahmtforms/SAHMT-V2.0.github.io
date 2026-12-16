import {collection,getCount,getDocs,getFirestore,limit,query,where} from 'firebase/firestore/lite';
import {MANAGEMENT_AREA_SEED} from './management-seed.js';

const project='sahmt-gestao-5ae66';
function assigned(db,uid,take){
  if(!uid||db.app.options.projectId!==project)throw Error('Sessão de Gestão inválida.');
  return query(collection(db,'managementAreas'),where('active','==',true),where('managerUids','array-contains',uid),limit(take));
}

// On FA, check existence only. Firebase UIDs can differ across installations.
// No result is used to authorize the destination or stored on the device.
const probes=new WeakMap();
export async function hasManagerAssignment(current){
  const {waitForGoogleProjectSession,getGoogleProjectAuth}=await import('./google-project-auth-runtime.js');
  if(!current()||!await waitForGoogleProjectSession('FB',{isCurrent:current})||!current())return false;
  const auth=getGoogleProjectAuth('FB'),user=auth?.currentUser;
  if(!user?.emailVerified)return false;
  let task=probes.get(user);
  if(!task){
    task=getCount(assigned(getFirestore(auth.app),user.uid,1)).then(result=>result.data().count>0)
      .finally(()=>probes.delete(user));
    probes.set(user,task);
  }
  return await task&&current()&&auth.currentUser===user;
}

// FB always checks the roster again. Reuse the returned records as the area
// cache so the first click needs no additional metadata request.
export async function managedAreas(uid,current,available){
  const {managementDatabase}=await import('./management-domain-store.js');
  if(!current())return [];
  const db=getFirestore((await managementDatabase(uid)).app);
  if(!current())return [];
  const result=await getDocs(assigned(db,uid,MANAGEMENT_AREA_SEED.length));
  if(!current())return [];
  const rows=new Map(result.docs.map(s=>[s.id,s.data()]));
  return MANAGEMENT_AREA_SEED.flatMap(seed=>{
    const row=rows.get(seed.id);
    if(row?.active!==true||!Array.isArray(row.managerUids)||!row.managerUids.includes(uid)||!available('gestao/'+seed.id))return [];
    return [{...seed,...row,id:seed.id}];
  });
}
