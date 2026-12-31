// Offline baseline for pre-migration privacy, scoring and cache regression tests.
import {createCommunicationService as central} from '../../worker-communication/service.js';
import {readOverdueObligationScores} from '../../worker-fi-control/overdue.js';
import {monthlyPendingScoreRows} from '../../worker-fi-control/monthly-pending-penalties.js';
import {reconcileDecemberSurveyScore} from '../../communication/obligations.js';
import {activeProfile,adminIdentity,id,fail} from '../../communication/domain.js';
import {participation,canSeeActivityScore,privateActivityScore} from '../../src/activity-eligibility.js';
import {isSystemOwnerEmail,participantDisplayName} from '../../src/system-account-exclusions.js';
import {localDateKey} from '../../src/schedule-date.js';
import {createHash} from 'node:crypto';
const digest=v=>createHash('sha256').update(v).digest('hex');
import {rankGroup} from '../../src/functional-activity-ranking.js';
import {activityFromRanking} from '../../src/functional-total-performance.js';
function fresh(native,now){
 const monitor=native?.rankingMonitor;
 const recent=(at,age)=>Number.isSafeInteger(at)&&at<=now&&now-at<age;
 // FI sets refreshNeeded when reading live contributions too. Check the actual
 // source times and monitor, independently of the full ranking refresh hint.
 return native?.code==='FK_ACTIVITY_RANKING'&&monitor?.stage==='ok'&&
    recent(native.confirmedAt,900000)&&recent(monitor.checkedAt,7200000);
}

// A private score is visible only in its owner's view. Never reuse that view
// for other people, even while calculating the reference maximum.
export function personalRows(native,people,group,uid,now,privateView=false){
 if(!fresh(native,now))return [];
 const ranked=rankGroup(native,{people},group);
 const result=[];
 for(const person of people){
  if(privateView&&person.uid!==uid)continue;
  const score=activityFromRanking(native,group,person.uid,ranked);
  if(score)result.push({uid:person.uid,group,points:score.points,maximum:score.maximum,
   percentage:score.percentage,cutoff:score.updatedAt,confirmedAt:native.confirmedAt,updatedAt:now});
 }
 return result;
}
export function ownSummary(native,people,group,uid,now){
 const row=personalRows(native,people,group,uid,now,true)[0];
 if(!row)return {unconfirmed:true};
 const {updatedAt,percentage,...result}=row;
 return result;
}

export function createCommunicationService(options){
 const service=central(options);
 const {store,readNative,readParticipation=async()=>({}),now=Date.now}=options;
 const obligations={overdueScores:async(uids,at)=>readOverdueObligationScores(store,uids,at,{policy:await readParticipation()})};
 const admin=a=>{if(!adminIdentity(a))throw fail('COMM_FORBIDDEN',403);};
 const profile=async(uid,email)=>{
  id(uid);const rows=await store.page('users',{limit:2,filters:[['email',email]]});
  const p=rows[0];if(rows.length!==1||!activeProfile(p)||typeof p.uid!=='string'||p.uid!==p.id||p.email!==email||p.ffUid&&p.ffUid!==uid)throw fail('COMM_FORBIDDEN',403);
  return p;
 };

 const isEffective=profile=>activeProfile(profile)&&profile.institutionalGroup==='team'&&!isSystemOwnerEmail(profile.email);
 return {...service,async execute(action,input,a){
  if(!['ACTIVITY_SCORECARD','ACTIVITY_RANKING'].includes(action))return service.execute(action,input,a);
  const ownProfile=await profile(a.uid,a.email);
  const scoreAdmin=adminIdentity(a)&&a.email==='wx2064@gmail.com'&&a.faUid===ownProfile.uid;
 async function activityRows(subjectUid,subjects,summary=false){
  const asOf=now();
  const saved=summary&&store.summaryScores?store.summaryScores():store.activityScores(subjectUid);
  const [scores,overdue,monthly]=await Promise.all([
   saved,obligations.overdueScores(subjects,asOf),
   monthlyPendingScoreRows(store,subjectUid,saved)
  ]);
  return [...scores.map(({id:_id,...score})=>reconcileDecemberSurveyScore(score,asOf)),...overdue,...monthly];
 }
  if(action==='ACTIVITY_SCORECARD'){
   if(!Object.keys(input).every(key=>key==='subjectUid'))throw fail('COMM_INVALID_INPUT');
   let subject=ownProfile;
   if(Object.hasOwn(input,'subjectUid')){
    admin(a);
    subject=await store.get('users',id(input.subjectUid));
    if(subject?.uid!==input.subjectUid)throw fail('COMM_FORBIDDEN',403);
   }
   if(!isEffective(subject)||!canSeeActivityScore(subject.uid,ownProfile.uid,scoreAdmin))throw fail('COMM_FORBIDDEN',403);
   if(!obligations)throw fail('COMM_HISTORY_CONFIG_REQUIRED',503);
   const rule=participation(subject.uid,await readParticipation());
   const items=rule.disabled||rule.optional?[]:await activityRows(subject.uid,Promise.resolve([subject.uid]));
   return {uid:subject.uid,items:items.map(({uid:_uid,...score})=>score)};
  }
  if(action==='ACTIVITY_RANKING'){
   const personal=input.personal===true;
   if(Object.keys(input).some(key=>key!=='group'&&!(personal&&(key==='personal'||key==='refresh'&&input.refresh===true)))||
      (input.group!==undefined&&!['team','resident','substitute'].includes(input.group)))throw fail('COMM_INVALID_INPUT');
   if(!obligations)throw fail('COMM_HISTORY_CONFIG_REQUIRED',503);
   const group=ownProfile.institutionalGroup;
   const groups=group==='team'?['team','resident','substitute']:
     ['resident','substitute'].includes(group)?[group]:[];
   if(!groups.length||(input.group&&!groups.includes(input.group)))throw fail('COMM_FORBIDDEN',403);
   const policy=await readParticipation();
   if(personal&&(!readNative||ownProfile.uid!==a.faUid||group!==input.group||participation(ownProfile.uid,policy).disabled||isSystemOwnerEmail(a.email)))throw fail('COMM_FORBIDDEN',403);
   // Authorization precedes every lookup. Cache only the private numeric view.
   const stamp=personal?digest(JSON.stringify(policy)):'';
   const at=now();
   const view=personal&&store.personalView?await store.personalView().catch(()=>null):null;
   const day=personal?localDateKey(at):'';
   const current=row=>row?.policy===stamp&&row.updatedAt<=at&&at-row.updatedAt<300000&&
    row.confirmedAt<=at&&at-row.confirmedAt<900000&&row.until>at&&row.day===day;
   const own=rows=>rows.find(row=>row.uid===ownProfile.uid&&row.group===group);
   const response=({uid,group,points,maximum,cutoff,confirmedAt,percentage,updatedAt})=>
    ({uid,group,points,maximum,cutoff,confirmedAt,percentage,updatedAt});
   const cached=view&&!input.refresh&&own(view.rows.filter(current));
   // Revalidate FA profile, App Check, group and source revision before reusing points.
   const verified=cached?await readNative(group,cached.confirmedAt):null;
   if(verified?.code==='ANE_CURRENT'&&verified.uid===ownProfile.uid&&verified.group===group&&verified.cutoff===cached.cutoff)return response(cached);
   const visibleGroups=input.group?[input.group]:groups;
   const list=Promise.all(visibleGroups.map(group=>store.eligibleRecipients(group))).then(groups=>groups.flat())
    .then(profiles=>profiles.filter(row=>row.uid===row.id&&canSeeActivityScore(row.uid,ownProfile.uid,scoreAdmin&&!personal)&&!participation(row.uid,policy).disabled&&!isSystemOwnerEmail(row.email)&&visibleGroups.includes(row.institutionalGroup)));
   const [people,items,native]=await Promise.all([list,activityRows(undefined,list.then(rows=>rows.map(row=>row.uid)),personal),
    personal?(verified?.code==='FK_ACTIVITY_RANKING'?verified:readNative(group)):null]);
   const entries=new Map(people.map(row=>[row.uid,{uid:row.uid,name:participantDisplayName(row.email,row.displayName?.trim()||'Nome não cadastrado'),
    institutionalGroup:row.institutionalGroup,items:[]}]));
   for(const {uid,...score} of items)if(!participation(uid,policy).optional)entries.get(uid)?.items.push(score);
   if(personal){
    const isolated=privateActivityScore(ownProfile.uid);
    const rows=personalRows(native,[...entries.values()],group,ownProfile.uid,now(),isolated);
    const selected=own(rows);
    if(!selected)return {unconfirmed:true};
    if(view){
     const keep=view.rows.filter(row=>current(row)&&!rows.some(fresh=>fresh.uid===row.uid));
     const until=native.rankingMonitor.checkedAt+7200000;
     await view.save([...keep,...rows.map(row=>({...row,until,policy:stamp,day}))]).catch(()=>{});
    }
    return response(selected);
   }
   return {people:[...entries.values()]};
  }
 }};
}
