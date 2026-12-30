import {participation} from '../src/activity-eligibility.js';
import {clinicalPolicy,annualView} from '../src/clinical-annual.js';
import {assertFolderReadable} from '../server/folder-read-policy.js';
import {assignedInstitutionalGroup} from '../src/institutional-group.js';
import {isSystemOwnerEmail} from '../src/system-account-exclusions.js';
import {fail,identifier,text} from './domain-validation.js';

const areaId='area-coordenacao-clinica';

const invalid=()=>fail('TRAINING_CLINICAL_INVALID');
const denied=()=>fail('TRAINING_CLINICAL_DENIED',403);
const email=value=>String(value||'').trim().toLowerCase();
const active=(p,uid)=>p?.uid===uid&&p.active===true&&p.access===true;
const today=now=>new Date(now-3*3600000).toISOString().slice(0,10);
const day=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||
    new Date(value).toISOString().slice(0,10)!==value)invalid();
  return value;
};

async function roster(tx){
  const [users,categories]=await Promise.all([tx.list('users'),tx.list('userCategories')]);
  const byUid=new Map(categories.map(c=>[c.uid,c]));
  return users.flatMap(p=>{
    if(!active(p,p.id)||isSystemOwnerEmail(p.email))return [];
    const group=assignedInstitutionalGroup(byUid.get(p.uid),p);
    return group?[{uid:p.uid,name:p.displayName||p.sigla||p.uid,group}]:[];
  }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}

export async function clinicalEducation(tx,action,input,identity,now,policyMembers={}){
  const eligible=(member,when)=>{
    const rule=participation(member,policyMembers);
    return rule.optional||(!rule.disabled||rule.unscored===true)&&(!rule.since||when>rule.since);
  };
  const team=action.startsWith('CLINICAL_TEAM_');
  const collection=team?'clinicalTeamTrainings':'clinicalInstitutionalTrainings';
  const history=team?'clinicalTeamAttendanceHistory':'clinicalAttendanceHistory';
  if(team)action=action.replace('CLINICAL_TEAM_','CLINICAL_');
  const uid=identity.uid;
  const [actor,area,policy]=await Promise.all([tx.get('users',uid),tx.get('managementAreas',areaId),tx.get('runtimePolicy','folders')]);
  if(!active(actor,uid)||!identity.email||email(actor.email)!==email(identity.email)||area?.active!==true)denied();
  const admin=actor.role==='administrador_app'||actor.permissions?.admin===true;
  const manage=admin||(Array.isArray(area.managerUids)&&area.managerUids.includes(uid));
  // Only an explicit folder release opens the personal view. Managers can
  // prepare the roster before release, subject to the parent Gestão policy.
  if(!admin){
    if(!policy)denied();
    assertFolderReadable(policy,manage?'gestao':'gestao/'+areaId);
  }
  const exact=keys=>{if(Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)))invalid();};
  const view=t=>{
    const {id,title,date,description,url}=t;
    const mine=t.people.find(p=>p.uid===uid);
    const summary={id,title,date,description,url,ownAt:mine?.at??null};
    if(!manage)return summary;
    return {...summary,version:t.version,people:t.people.filter(p=>eligible(p.uid,t.createdAt)).map(({uid,name,group,at})=>({uid,name,group,at}))};
  };
  if(action==='CLINICAL_LIST'){
    exact([]);
    const rows=await tx.list(collection,manage?[]:[{field:'audience',op:'ARRAY_CONTAINS',value:uid}],1000);
    const record=team?null:await tx.get('clinicalAnnualReports',clinicalPolicy.id);
    const annual=annualView(record?{...record,people:record.people.filter(p=>eligible(p.uid,record.createdAt))}:null,manage,uid);
    return {manage,annual,today:today(now),items:rows.filter(t=>manage||eligible(uid,t.createdAt)&&t.people.some(p=>p.uid===uid))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt).map(view)};
  }
  if(!manage)denied();
  if(action==='CLINICAL_ROSTER'){
    exact([]);
    return {people:(await roster(tx)).filter(p=>eligible(p.uid,now))};
  }
  const id=identifier(input.id);
  const old=await tx.get(collection,id);
  if(action==='CLINICAL_CREATE'){
    exact(['id','title','date','description','url','audience']);
    const title=text(input.title,160).trim(),date=day(input.date);
    const description=text(input.description,1500,true).trim(),url=text(input.url,1000,true).trim();
    if(url){
      let parsed;
      try{parsed=new URL(url);}catch{invalid();}
      if(parsed.protocol!=='https:'||parsed.username||parsed.password)invalid();
    }
    if(!Array.isArray(input.audience)||!input.audience.length||input.audience.length>500||
      new Set(input.audience).size!==input.audience.length)invalid();
    const audience=input.audience.map(identifier).sort();
    if(old){
      if(old.createdBy===uid&&old.title===title&&old.date===date&&old.description===description&&old.url===url&&
        JSON.stringify(old.audience)===JSON.stringify(audience))return view(old);
      fail('TRAINING_CLINICAL_CONFLICT',409);
    }
    const directory=new Map((await roster(tx)).map(p=>[p.uid,p]));
    const people=audience.map(key=>{
      if(!directory.has(key)||!eligible(key,now))invalid();
      return {...directory.get(key),at:null};
    });
    const record={id,title,date,description,url,audience,people,createdAt:now,createdBy:uid,version:1};
    tx.create(collection,id,record);
    return view(record);
  }
  if(action!=='CLINICAL_ATTENDANCE')invalid();
  exact(['id','version','present']);
  if(!old)fail('TRAINING_CLINICAL_MISSING',404);
  if(old.date>today(now)||!Array.isArray(input.present)||input.present.length>old.people.length)invalid();
  const present=new Set(input.present);
  if(present.size!==input.present.length||input.present.some(key=>!old.audience.includes(key)))invalid();
  const changes=[];
  const people=old.people.map(p=>{
    if(!eligible(p.uid,old.createdAt)||(p.at!==null)===present.has(p.uid))return p;
    changes.push({uid:p.uid,present:present.has(p.uid)});
    return {...p,at:present.has(p.uid)?now:null};
  });
  if(!changes.length)return view(old);
  if(input.version!==old.version)fail('TRAINING_CLINICAL_CONFLICT',409);
  const next={...old,people,version:old.version+1};
  tx.create(history,id+'_'+next.version,{trainingId:id,actor:uid,at:now,changes,version:next.version});
  tx.set(collection,id,next);
  return view(next);
}
