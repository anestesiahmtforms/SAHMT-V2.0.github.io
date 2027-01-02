import {collection,doc,documentId,getDoc,getDocs,getFirestore,limit,query,runTransaction,serverTimestamp,where} from 'firebase/firestore/lite';
import {managementDatabase} from './management-domain-store.js';
import {assertOnlineOperation} from './online-only.js';
import {isSystemOwnerEmail,participantDisplayName} from './system-account-exclusions.js';

export function createProgramStore(uid,current,assigned=[]) {
  const cache=new Map();
  for(const area of assigned)cache.set('managementAreas/'+area.id,area);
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
  // The menu uses local titles. Only the open board needs a batch of area records.
  async function loadAreas(areas,refresh=false) {
    check();
    const pathFor=area=>'managementAreas/'+area.id;
    if(refresh)for(const area of areas)cache.delete(pathFor(area));
    const missing=areas.filter(a=>!cache.has(pathFor(a))&&!pending.has(pathFor(a)));
    if(missing.length>1){
      const ids=missing.map(a=>a.id);
      const batch=database().then(db=>getDocs(query(collection(db,'managementAreas'),where(documentId(),'in',ids))))
        .then(snapshot=>{
          check();
          return new Map(snapshot.docs.map(s=>[s.id,s.data()]));
        });
      for(const area of missing){
        const path=pathFor(area);
        pending.set(path,batch.then(rows=>rows.get(area.id)||{}).finally(()=>pending.delete(path)));
      }
    }
    await Promise.all(areas.map(async area=>{
      const path=pathFor(area),data=await read(path);
      check();
      // Retain the same object as the assignment editor.
      if(data!==area)Object.assign(area,{managerUids:[],memberUids:[],version:0},data,{id:area.id,active:data.active===true});
      cache.set(path,area);
    }));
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
      const actor=path.split('/').length===2&&path.startsWith('managementAreas/')?'updatedByUid':'updatedBy';
      const next={...update,version:(existing.version||0)+1,[actor]:uid,updatedAt:serverTimestamp()};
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
  let directory=null;
  function people(){
    check();
    if(directory)return directory;
    // Fetch only on explicit edit. Keep a projection in this module session, never on disk.
    const request=database().then(db=>getDocs(query(collection(db,'users'),where('active','==',true),where('access','==',true))))
      .then(snapshot=>{
        check();
        const rows=[];
        for(const item of snapshot.docs){
          const p=item.data();
          if(p.uid!==item.id||!p.active||!p.access||isSystemOwnerEmail(p.email))continue;
          const name=participantDisplayName(p.email,p.displayName)?.trim();
          if(!name)continue;
          const rights=p.permissions||{};
          const enabled=['gestor','coordenador'].includes(p.role)&&rights.managementModuleEnabled===true;
          const ready=p.role==='administrador_app'||rights.admin===true||(enabled&&rights.managementRead===true);
          const finance=enabled&&!!(rights.financeManage||rights.financeWrite||rights.financeRead);
          rows.push({id:item.id,name,sigla:p.sigla?.trim()||'',email:p.email||'',ready,finance});
          names.set(item.id,Promise.resolve(name));
        }
        const key=p=>(p.name+'|'+p.sigla).toLocaleLowerCase('pt-BR');
        const counts=new Map();
        for(const person of rows)counts.set(key(person),(counts.get(key(person))||0)+1);
        for(const person of rows)if(counts.get(key(person))===1)delete person.email;
        return rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.sigla.localeCompare(b.sigla,'pt-BR'));
      }).catch(error=>{if(directory===request)directory=null;throw error;});
    directory=request;
    return request;
  }
  async function resolveNames(ids,mayConsult) {
    if(!mayConsult)return {};
    const unique=[...new Set(ids||[])].filter(id=>typeof id==='string'&&id&&id!==uid&&!id.includes('/'));
    const entries=await Promise.all(unique.map(async id=>{
      if(!names.has(id)){
        names.set(id,database().then(db=>getDoc(doc(db,'users',id))).then(s=>s.data()?.displayName||id).catch(()=>id));
      }
      return [id,await names.get(id)];
    }));
    check();return Object.fromEntries(entries);
  }
  async function hasActivities(area,can,active=current) {
    if(['area-gestao-de-documentos','area-coordenacao-clinica','area-gestao-de-pessoas','area-gestao-de-equipamentos'].includes(area.id))return true;
    if(legacy.has(area.id))return legacy.get(area.id);
    const db=await database();
    const checks=[['activities',can('managementRead')||can('managementActivityWrite')],['actionPlans',can('managementRead')||can('managementPlansManage')],['indicators',can('managementIndicatorsRead')||can('managementRead')||can('managementIndicatorsWrite')]];
    for(const [name,allowed] of checks){
      if(!active())return false;
      if(allowed && !(await getDocs(query(collection(db,name),where('managementAreaId','==',area.id),limit(1)))).empty){check();legacy.set(area.id,true);return true;}
    }
    check();legacy.set(area.id,false);return false;
  }
  function refresh(paths) {
    if(paths){for(const path of paths)cache.delete(path);return;}
    cache.clear();legacy.clear();names.clear();directory=null;
  }
  return {read,loadAreas,save,hasActivities,resolveNames,people,refresh};
}
