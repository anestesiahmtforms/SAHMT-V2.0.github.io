import {collection,doc,getDoc,getDocs,getFirestore,limit,query,runTransaction,serverTimestamp,where} from 'firebase/firestore/lite';
import {managementDatabase} from './management-domain-store.js';
import {assertOnlineOperation} from './online-only.js';

export function createProgramStore(uid,current) {
  const cache=new Map();
  const pending=new Map();
  const check=()=>{if(!current())throw Error('A sessão mudou. Abra a área novamente.');};
  async function database(){
    check();
    const db=getFirestore((await managementDatabase(uid)).app);
    if(db.app.options.projectId!=='sahmt-gestao-5ae66')throw Error('Abra Gestão no projeto FB.');
    check();
    return db;
  }
  function read(path) {
    check();
    if(cache.has(path))return Promise.resolve(cache.get(path));
    if(pending.has(path))return pending.get(path);
    const request=database().then(db=>getDoc(doc(db,path))).then(snap=>{
      check();
      const row=snap.exists()?snap.data():{};
      cache.set(path,row);
      return row;
    }).finally(()=>pending.delete(path));
    pending.set(path,request);
    return request;
  }
  async function save(path,previous,changes) {
    assertOnlineOperation();
    const update=Object.fromEntries(Object.entries(changes).filter(([k,v])=>(previous[k]??null)!==v && !(previous[k]===undefined && (v===''||v===false))));
    if(!Object.keys(update).length)return previous;
    const db=await database(), ref=doc(db,path);
    const row=await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      check();
      const existing=snap.data()||{};
      if((existing.version||0)!==(previous.version||0)){
        cache.delete(path);
        throw Error('Outra pessoa atualizou esta ficha. Use Atualizar antes de salvar.');
      }
      const next={...update,version:(existing.version||0)+1,updatedBy:uid,updatedAt:serverTimestamp()};
      if(update.status==='Concluída'&&existing.status!=='Concluída'){
        next.completedBy=uid;
        next.completedAt=serverTimestamp();
      }
      tx.set(ref,next,{merge:true});
      return {...existing,...next,updatedAt:new Date(),...(next.completedAt?{completedAt:new Date()}:{})};
    });
    check();
    cache.set(path,row);
    return row;
  }
  const legacy=new Map();
  const names=new Map();
  async function resolveNames(ids,mayConsult) {
    if(!mayConsult)return {};
    const unique=[...new Set(ids||[])].filter(id=>typeof id==='string'&&id&&!id.includes('/'));
    const entries=await Promise.all(unique.map(async id=>{
      if(!names.has(id)){
        names.set(id,database().then(db=>getDoc(doc(db,'users',id))).then(s=>s.data()?.displayName||id).catch(()=>id));
      }
      return [id,await names.get(id)];
    }));
    check();return Object.fromEntries(entries);
  }
  async function hasActivities(area,can) {
    if(['area-gestao-de-documentos','area-coordenacao-clinica','area-gestao-de-pessoas','area-gestao-de-equipamentos'].includes(area.id))return true;
    if(legacy.has(area.id))return legacy.get(area.id);
    const db=await database();
    const checks=[['activities',can('managementRead')||can('managementActivityWrite')],['actionPlans',can('managementRead')||can('managementPlansManage')],['indicators',can('managementIndicatorsRead')||can('managementRead')||can('managementIndicatorsWrite')]];
    for(const [name,allowed] of checks){
      if(allowed && !(await getDocs(query(collection(db,name),where('managementAreaId','==',area.id),limit(1)))).empty){check();legacy.set(area.id,true);return true;}
    }
    check();legacy.set(area.id,false);return false;
  }
  return {read,save,hasActivities,resolveNames,refresh(){cache.clear();legacy.clear();names.clear();}};
}
