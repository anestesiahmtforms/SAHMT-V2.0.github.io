import {voluntaryParticipant} from '../src/activity-eligibility.js';
import {participation,participationKey} from '../src/activity-eligibility.js';
import {fiError} from './store.js';

const path=['runtimePolicy','scoredParticipation'];
export const readPolicy=async db=>(await db.get(...path))?.members??{};
export async function changeParticipation(db,people,actor,input,now=Date.now,directory){
  if(actor.participantOnly||!(actor.profile?.role==='administrador_app'||actor.profile?.permissions?.admin===true))
    throw fiError('FI_FORBIDDEN',403);
  const {uid,disabled,version}=input;
  if(typeof uid!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)||uid===actor.uid||voluntaryParticipant(uid)||
      typeof disabled!=='boolean'||!Number.isSafeInteger(version)||Object.keys(input).length!==3)
    throw fiError('FI_INPUT_INVALID',400);
  const profile=await people.get('users',uid);
  if(profile?.uid!==uid){
    // A member may remain scheduled in FI after losing the FA login.
    // A matching directory binding permits only a change to the scoring policy.
    if(profile||!directory)throw fiError('FI_USER_MISSING',404);
    const [member,link]=await directory.getMany([['fiAdminUsers',uid],['fiAdminIdentityLinks',uid]]);
    if(member?.uid!==uid||!member.email||link?.active!==true||link.faUid!==uid||link.email!==member.email)
      throw fiError('FI_USER_MISSING',404);
  }
  return db.transaction(async tx=>{
    const keys=[path,['functionalPerformance',uid],['functionalPerformanceDetails',uid],
      ['functionalActivityDetails',uid],['functionalPerformanceRuntime','current'],['functionalContributionTotals',uid]];
    const [policy,summary,details,statement,runtime,total]=await tx.getMany(keys);
    const members=policy?.members??{},old=participation(uid,members);
    if(old.version!==version||old.disabled===disabled)throw fiError('FI_PARTICIPATION_CHANGED',409);
    const since=now(),key=participationKey(uid);
    const next={disabled,version:version+1,since};
    tx.set(...path,{members:{...members,[key]:next},changedBy:actor.uid,changedAt:since});
    if(summary)tx.set(...keys[1],{...summary,total:0,percentage:0,occurrencePoints:0,obligationCredits:[]});
    for(const [i,data] of [[2,details],[3,statement]])if(data){
      const {pageCount,...record}=data;
      tx.set(...keys[i],{...record,sections:(data.sections??[]).map(s=>({...s,entries:[],total:0}))});
    }
    if(total)tx.set(...keys[5],{...total,cents:0,updatedAt:since});
    if(runtime){
      const updated={...runtime};
      for(const field of ['teamRows','residentRows','substituteRows'])if(runtime[field]){
        const rows=JSON.parse(runtime[field]).filter(r=>r.uid!==uid);
        if(!disabled&&summary&&field===summary.institutionalGroup+'Rows'&&summary.updatedAt===runtime.updatedAt)
          rows.push({uid,total:0,obligationCredits:[],institutionalGroup:summary.institutionalGroup,updatedAt:runtime.updatedAt});
        updated[field]=JSON.stringify(rows);
      }
      for(const field of ['rankingView','teamView'])if(runtime[field]){
        const view=JSON.parse(runtime[field]);
        view.totals=(view.totals??[]).filter(r=>r.uid!==uid);
        updated[field]=JSON.stringify(view);
      }
      tx.set(...keys[4],updated);
    }
    return {members:{...members,[key]:next}};
  });
}
