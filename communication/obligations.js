import {VACCINATION_YEARS} from '../src/vaccination-domain.js';
import {fail} from './domain.js';
import {isPhaseOne,phaseActivity} from './phase-one.js';
export const OBLIGATION_HOUR=3_600_000;
export const OBLIGATION_DAY=24*OBLIGATION_HOUR;
export const DEFAULT_OBLIGATION_DAYS=5;
export const OBLIGATION_SCORING_START_AT=Date.parse('2026-11-29T00:00:00-03:00');
const registrationLockAt=Date.parse('2026-11-27T00:00:00-03:00');
export const SURVEY_ACTIVITIES=Object.freeze({professional:'Cadastro Profissional - SAHMT',epidemiological:'Cadastro Epidemiológico SAHMT',climate:'Pesquisa de Clima Organizacional',stress:'Avaliação de Estresse e Fadiga',vaccination:'Meu Histórico Vacinal'});
export const FUNCTIONAL_SELF_EVALUATION_ID='functional-self-evaluation';
export const isFunctionalSelfEvaluation=activity=>activity?.kind==='SURVEY'&&activity.id===FUNCTIONAL_SELF_EVALUATION_ID;
export const DECEMBER_SURVEY_REOPENING = Object.freeze({
 appliesFrom: Date.parse('2026-12-02T00:00:00-03:00'),
 bannerExpandsAt: Date.parse('2026-12-04T06:00:00-03:00'),
 dueAt: Date.parse('2026-12-07T18:00:00-03:00')
});
export function decemberSurveyReopening(activity,asOf){
 return asOf>=DECEMBER_SURVEY_REOPENING.appliesFrom&&activity?.kind==='SURVEY'&&activity.cycle==='2026'&&Object.hasOwn(SURVEY_ACTIVITIES,activity.id)
  ?DECEMBER_SURVEY_REOPENING:null;
}
export function obligationDeadlinePassed(item,time,dueAt=effectiveObligationDueAt(item,undefined,time),asOf=time){
 const inclusive=isFunctionalSelfEvaluation(item.activity)||decemberSurveyReopening(item.activity,asOf);
 return inclusive?time>dueAt:time>=dueAt;
}
export function reconcileDecemberSurveyScore(score,asOf){
 const reopening=decemberSurveyReopening({kind:score.kind,id:score.activityId,cycle:score.edition},asOf);
 if(!reopening||score.deadlineAdjusted===true)return score;
 if(score.status==='LATE'&&Number.isSafeInteger(score.completedAt)&&score.completedAt>0&&score.completedAt<=reopening.dueAt){
  return {...score,status:'COMPLETED',deadlineAt:reopening.dueAt};
 }
 return {...score,deadlineAt:reopening.dueAt};
}
export function registrationConvocationGroup(activity,audience){
 if(activity?.kind!=='SURVEY'||activity.cycle!=='2026'||!['professional','epidemiological'].includes(activity.id))return null;
 if(audience==='institutional-substitute')return 'substitute';
 if(audience==='institutional-resident')return 'resident';
 return null;
}
export const registrationConvocationScope=group=>group==='substitute'?{substituteConvocation:true}:group==='resident'?{residentConvocation:true}:{};
export const registrationConvocationAffiliation=input=>input?.substituteConvocation===true?'substitute':input?.residentConvocation===true?'resident':null;
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,199}$/.test(v);
export function validObligationHours(hours,startsAt){
 return Number.isSafeInteger(hours)&&hours>0&&Number.isFinite(new Date(startsAt+hours*OBLIGATION_HOUR).getTime());
}
export const obligationDueAt=({publishAt,dueAt})=>Number.isSafeInteger(dueAt)&&dueAt>publishAt&&Number.isFinite(new Date(dueAt).getTime())?dueAt:publishAt+DEFAULT_OBLIGATION_DAYS*OBLIGATION_DAY;
export function legacyRegistrationDeadline(item,asOf=Date.now()){
 if(decemberSurveyReopening(item.activity,asOf)||item.deadlineAdjusted||item.activityDeadlineHistory?.length)return null;
 const activity=item.activity;
 return activity?.kind==='SURVEY'&&activity.id==='professional'&&activity.cycle==='2026'&&
  item.publishAt<registrationLockAt&&!registrationConvocationAffiliation(item)&&
  !registrationConvocationGroup(activity,item.audienceValue)?registrationLockAt:null;
}
export function effectiveObligationDueAt(item,completedAt,asOf=Date.now()){
 const reopening=decemberSurveyReopening(item.activity,asOf);
 if(reopening){
  // The first entry is the original publication. Only later edits supersede the reopening.
  const history=item.activityDeadlineHistory;
  if(!history&&item.deadlineAdjusted===true)return obligationDueAt(item);
  const limit=Math.min(completedAt??asOf,asOf);
  const revision=history?.findLast((entry,index)=>index>0&&entry.from>=reopening.appliesFrom&&entry.from<=limit);
  return revision?.dueAt??reopening.dueAt;
 }
 if(completedAt!==undefined&&item.activityDeadlineHistory?.length){
  const revision=item.activityDeadlineHistory.findLast(entry=>entry.from<=completedAt);
  return (revision||item.activityDeadlineHistory[0]).dueAt;
 }
 return legacyRegistrationDeadline(item,asOf)??obligationDueAt(item);
}
export const activityEdition=activity=>activity.version??activity.cycle;
export const activityEditionKey=activity=>JSON.stringify([activity.kind,activity.id,activityEdition(activity)]);
export const monthlyPendingTitle=count=>count===1?'Desconto mensal por 1 atividade obrigatória pendente':
 'Desconto mensal por '+count+' atividades obrigatórias pendentes';
export function obligationScoreStatus(message,recipient,serverNow){
 if(recipient.status==='COMPLETED'&&recipient.completedAt>0){
  const reopening=decemberSurveyReopening(message.activity,serverNow);
  if(recipient.late===true&&!reopening)return 'LATE';
  const time=recipient.sourceCompletedAt??(reopening?recipient.completedAt:null);
  if(Number.isSafeInteger(time)&&time>0){
   const dueAt=effectiveObligationDueAt(message,time,serverNow);
   if(dueAt>=OBLIGATION_SCORING_START_AT&&obligationDeadlinePassed(message,time,dueAt,serverNow))return 'LATE';
  }
  return 'COMPLETED';
 }
 if(recipient.status==='PENDING'&&message.status==='published'&&message.publishAt<=serverNow){
  const dueAt=effectiveObligationDueAt(message,undefined,serverNow);
  if(dueAt>=OBLIGATION_SCORING_START_AT&&obligationDeadlinePassed(message,serverNow,dueAt))return 'OVERDUE';
 }
 return null;
}
const scorePriority=Object.freeze({OVERDUE:1,COMPLETED:2,LATE:3,MONTHLY_PENDING:1});
export function keepActivityScore(items,key,value){
 if(!items.has(key)||scorePriority[value.status]>scorePriority[items.get(key).status])items.set(key,value);
}
export function obligationStage(publishedAt,serverNow,dueAt){
 if(![publishedAt,serverNow].every(v=>Number.isSafeInteger(v)&&v>=0))throw fail('COMM_INVALID_ACTIVITY');
 const deadline=obligationDueAt({publishAt:publishedAt,dueAt});
 if(serverNow>=deadline)return 5;
 return Math.min(4,Math.max(0,Math.floor((serverNow-publishedAt)*5/(deadline-publishedAt))));
}
export function validateObligation(value){
 const keys=value?.kind==='TRAINING'?['kind','id','title','version','minimumScore','maxScore']:['kind','id','title','cycle'];
 if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||!identifier(value.id)||typeof value.title!=='string'||!value.title.trim()||value.title.length>240)throw fail('COMM_INVALID_ACTIVITY');
 if(value.kind==='TRAINING'){
  if(!Number.isSafeInteger(value.version)||value.version<1||![value.minimumScore,value.maxScore].every(v=>Number.isFinite(v)&&v>0&&v<=1000)||value.minimumScore>value.maxScore)throw fail('COMM_INVALID_ACTIVITY');
 }else if(isPhaseOne(value)){
  const item=phaseActivity(value.id);
  // Previously issued invitations retain their exact roster, cycle and identity.
  const legacy=value.id.startsWith('phase1-qmentum-')&&value.title===item.title.replace('Indicadores Obrigatórios','Qmentum');
  if(value.cycle!==item.cycle||value.title!==item.title&&!legacy)throw fail('COMM_INVALID_ACTIVITY');
  if(legacy)return {...item};
 }else if(isFunctionalSelfEvaluation(value)){
  if(typeof value.cycle!=='string'||!/^[a-f0-9]{32}$/.test(value.cycle))throw fail('COMM_INVALID_ACTIVITY');
 }else if(value.kind!=='SURVEY'||!Object.hasOwn(SURVEY_ACTIVITIES,value.id)||!/^20\d{2}$/.test(value.cycle)||value.id==='vaccination'&&!VACCINATION_YEARS.includes(Number(value.cycle)))throw fail('COMM_INVALID_ACTIVITY');
 return Object.fromEntries(keys.map(k=>[k,value[k]]));
}
export function sameObligation(first,second){
 try{
  const left=validateObligation(first),right=validateObligation(second);
  return Object.keys(left).every(key=>left[key]===right[key]);
 }catch{return false;}
}
export function trainingCompletion(training,state,activity,subjectUid){
 const pending={completed:false};
 if(!subjectUid||activity?.kind!=='TRAINING'||training?.id!==activity.id||training.version!==activity.version||training.maxScore!==activity.maxScore||state?.uid!==subjectUid||state.trainingId!==activity.id||!Array.isArray(state.attempts))return pending;
 const attempts=state.attempts.filter(a=>a.trainingVersion===activity.version&&Number.isSafeInteger(a.acknowledgedAt)&&a.acknowledgedAt>0&&Number.isSafeInteger(a.completedAt)&&a.completedAt>=a.acknowledgedAt&&Number.isFinite(a.score)&&a.score>=activity.minimumScore&&a.score<=activity.maxScore&&a.maxScore===activity.maxScore).sort((a,b)=>a.completedAt-b.completedAt);
 return attempts.length?{completed:true,completedAt:attempts[0].completedAt,score:attempts[0].score}:pending;
}
