import {voluntaryParticipant} from '../src/activity-eligibility.js';
import {fiError} from './store.js';
import {trainingAccessPath,validTrainingFolderPath} from '../src/html-training-folders.js';
import {getIndicator} from '../src/qmentum-catalog.js';

export const contributionCollections = {
 FC:['preparationContext','occurrenceAnalysisCards','ethicalPollResponses','occurrenceFollowups','analysisQuestionnaire','occurrenceGraGrants','qmentumParticipations','qmentumUnits','users'],
 FB:['htmlTrainingStates','htmlTrainings','evaluationParticipations','evaluationActivities','users']
};
const pageSize=16;
const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const segment=value=>typeof value==='string'&&/^[A-Za-z0-9_.@+:%~-]{1,180}$/.test(value)&&!['.','..'].includes(value);
const awardId=async keys=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(keys)))),b=>b.toString(16).padStart(2,'0')).join('');
const graReference=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,180}$/.test(value)&&!/^gr-[1-9][0-9]{0,11}$/.test(value);
const scoreCollection='functionalContributionScores';
const totalCollection='functionalContributionTotals';
const questionnaire=id=>['occurrenceFollowups/'+id+'/analysisQuestionnaire','current'];

export async function canReviewGraContributions(actor,fc){
 if(!segment(actor.uid))return false;
 if(actor.profile?.role==='administrador_app'||actor.profile?.permissions?.admin===true)return true;
 const [profile,grant]=await fc.getMany([['users',actor.uid],['occurrenceGraGrants',actor.uid]],['uid','email','active','access','enabled']);
 return profile?.uid===actor.uid&&profile.active===true&&profile.access===true&&
  clean(profile.email,254).toLowerCase()===actor.email&&grant?.enabled===true;
}

function canReadManagedGra(theme,question,now){
 if(theme?.origin!=='app')return false;
 const deadline=question?.responsesUntil;
 return deadline===undefined||(Number.isFinite(deadline)&&now>=deadline);
}

const graApprovalPolicy='GRA_APPROVAL_V1';
const isAdmin=actor=>actor.profile?.role==='administrador_app'||actor.profile?.permissions?.admin===true;

export function createGraContributionReviewer({fc,fk,now=Date.now}){
 return async (actor,input)=>{
  const {reference,uid,points,version}=input;
  if(voluntaryParticipant(uid)||Object.keys(input).length!==4||!segment(reference)||!segment(uid)||uid.length>128||
    !Number.isFinite(points)||points<0||points>1000||
    !Number.isSafeInteger(version)||version<0)throw fiError('FI_INPUT_INVALID',400);
  const cents=Math.round(points*100);
  if(Math.abs(points*100-cents)>1e-6)throw fiError('FI_INPUT_INVALID',400);
  if(!await canReviewGraContributions(actor,fc))throw fiError('FI_FORBIDDEN',403);
  const source='occurrences',parent='occurrenceFollowups/'+reference;
  const themeKey=['occurrenceFollowups',reference];
  const readProposal=()=>fc.getMany([themeKey,questionnaire(reference),[parent+'/ethicalPollResponses',uid]],
   ['origin','responsesUntil','comment','submittedAt']);
  const [theme,question,response]=await readProposal();
  const gra=theme?.origin==='app'&&graReference(reference);
  const hospital=theme?.origin==='hospital'&&isAdmin(actor)&&actor.email==='wx2064@gmail.com';
  if((!gra&&!hospital)||gra&&!canReadManagedGra(theme,question,now())||
     !clean(response?.comment,2000)||!Number.isFinite(response?.submittedAt))
   throw fiError('FI_CONTRIBUTION_NOT_FOUND',404);
  const id=await awardId([source,parent+'/ethicalPollResponses/'+uid,0]);
  return fk.transaction(async tx=>{
   const [before,total]=await tx.getMany([[scoreCollection,id],[totalCollection,uid]]);
   if(!await canReviewGraContributions(actor,fc))throw fiError('FI_FORBIDDEN',403);
   if(before&&(before.uid!==uid||before.source!==source||!Number.isSafeInteger(before.cents))||
      total&&(total.uid!==uid||!Number.isSafeInteger(total.cents)))throw fiError('CONTRIBUTION_SCORE_CHANGED',409);
   const previous=before&&{cents:before.cents,version:before.version,...(before.policy?{policy:before.policy}:{})};
   if(before?.cents===cents)return previous;
   if(gra&&before&&before.policy!==graApprovalPolicy)throw fiError('FI_CONTRIBUTION_LEGACY',409);
   if(gra&&cents!==0&&cents!==100)throw fiError('FI_INPUT_INVALID',400);
   if((before?.version??0)!==version)throw fiError('CONTRIBUTION_SCORE_CHANGED',409);
   const sum=(total?.cents??0)+cents-(before?.cents??0);
   if(!Number.isSafeInteger(sum))throw fiError('CONTRIBUTION_SCORE_CHANGED',409);
   const nextVersion=version+1,updatedAt=now();
   const policy=gra?graApprovalPolicy:null;
   const title=gra?'Sugestão em GRA · '+reference:'Ocorrência · '+reference;
   tx.set(scoreCollection,id,{id,uid,source,title,cents,version:nextVersion,updatedBy:actor.uid,updatedAt,...(policy?{policy}:{})});
   tx.set(totalCollection,uid,{uid,cents:sum,lastScore:id,updatedAt});
   return {cents,version:nextVersion,...(policy?{policy}:{})};
  });
 };
}
const evaluationStatuses=['PENDING','APPROVED','REJECTED'];
const sourcePlans=Object.freeze({
 occurrences:{station:'FC',collection:'ethicalPollResponses',groupParent:'occurrenceFollowups',fields:['comment','submittedAt']},
 indicators:{station:'FC',collection:'qmentumParticipations',filter:{field:'modality',op:'EQUAL',value:'SUGGESTION'},fields:['analysisId','actorUid','unitId','suggestion','status','createdAt','confirmedPoints','scoreStatus']},
 documents:{station:'FB',collection:'htmlTrainingStates',fields:['trainingId','uid','version','attempts','suggestionDecision']},
 evaluations:{station:'FB',collection:'evaluationParticipations',filter:{field:'suggestion.status',op:'IN',value:evaluationStatuses},fields:['activityId','uid','suggestion','submittedAt']}
});

function extracts(source,{path,data}){
 if(source==='occurrences'){
  const [,reference,,uid]=path.split('/');
  return [{uid,theme:['occurrenceFollowups',reference],text:clean(data.comment,2000),at:data.submittedAt,reference}];
 }
 if(source==='indicators'){
  const {unitId,analysisId,actorUid,status,confirmedPoints,scoreStatus}=data;
  if(!segment(unitId)||!segment(analysisId))return [];
  const nativePending=status==='APPROVED'?scoreStatus==='PENDING':status!=='REJECTED';
  return [{uid:actorUid,theme:['qmentumUnits/'+unitId+'/quarterlyAnalyses',analysisId],text:clean(data.suggestion,2000),
   at:data.createdAt,reference:analysisId.slice(0,12),unitId,nativePending,
   nativePoints:status==='APPROVED'&&!nativePending?(confirmedPoints??2):status==='REJECTED'?0:null}];
 }
 if(source==='evaluations'){
  const {activityId,uid,suggestion}=data;
  if(!segment(activityId)||!evaluationStatuses.includes(suggestion?.status))return [];
  const text=clean(suggestion.text,10000)||[
   ['Problema',suggestion.problem],['Proposta',suggestion.proposal],['Benefício',suggestion.benefit]
  ].flatMap(([label,value])=>clean(value,3000)?[label+'\n'+clean(value,3000)]:[]).join('\n\n');
  const nativePoints=suggestion.status==='APPROVED'?2:suggestion.status==='REJECTED'?0:null;
  return [{uid,theme:['evaluationActivities',activityId],text,at:data.submittedAt,reference:activityId,nativePoints}];
 }
 if(!segment(data.trainingId)||!Array.isArray(data.attempts))return [];
 const suggestions=data.attempts.slice(0,2).flatMap((attempt,index)=>{
  const suggestion=clean(attempt?.suggestion,6000);
  return suggestion?[{attempt:index+1,text:suggestion}]:[];
 });
 if(!suggestions.length)return [];
 return [{uid:data.uid,theme:['htmlTrainings',data.trainingId],text:suggestions[0].text,suggestions,at:data.attempts.at(-1)?.completedAt,
  nativePoints:data.suggestionDecision?.points??null,reference:data.trainingId,
  trainingReview:{trainingId:data.trainingId,version:Number.isSafeInteger(data.version)?data.version:0,note:clean(data.suggestionDecision?.note,8000)}}];
}

function contributionOrigin(source,item,theme,unit,title){
 const id=item.theme.join('/');
 if(source==='occurrences'&&theme){
  const origin=['app','hospital'].includes(theme.origin)?theme.origin:null;
  const formId=clean(theme.formId,12);
  const sequence=Number.isSafeInteger(theme.sequence)&&theme.sequence>0?theme.sequence:null;
  const categorySequence=theme.categorySequence;
  const hospitalNumber=clean(theme.hospitalNumber,12);
  return {id,label:title,folders:[],occurrence:{origin,formId,sequence,hospitalNumber,
   ...(Number.isSafeInteger(categorySequence)&&categorySequence>0?{categorySequence}:{})}};
 }
 if(source==='documents'&&theme){
  const path=trainingAccessPath(theme);
  const folders=validTrainingFolderPath(path)?path.map(label=>({id:label,label})):[];
  return {id,label:title,folders};
 }
 if(source==='indicators'){
  const indicatorId=clean(theme?.indicatorId,30);
  const folders=[{id:item.unitId,label:clean(unit?.name,160)||'Unidade · '+item.unitId}];
  if(indicatorId)folders.push({id:indicatorId,label:getIndicator(indicatorId)?.name||'Indicador '+indicatorId});
  const period=Number.isInteger(theme?.year)&&Number.isInteger(theme?.quarter)
   ?theme.quarter+'º trimestre de '+theme.year:null;
  return {id,label:period||title,folders,analysisDate:theme?.generatedAt??null};
 }
 return {id,label:title,folders:[]};
}

export function createFiContributionReader({stores,people,fk,now=Date.now}){
 return async (actor,input)=>{
  if(!Object.hasOwn(sourcePlans,input.source)||Object.keys(input).some(key=>!['source','cursor'].includes(key)))throw fiError('FI_INPUT_INVALID',400);
  const graOnly=actor.email!=='wx2064@gmail.com';
  if(graOnly&&(input.source!=='occurrences'||!await canReviewGraContributions(actor,stores.FC)))throw fiError('FI_FORBIDDEN',403);
  const {station,collection,...query}=sourcePlans[input.source],store=stores[station];
  const rows=await store.page(collection,{...query,cursor:input.cursor??null,limit:pageSize});
  let candidates=rows.flatMap(row=>extracts(input.source,row).filter(item=>segment(item.uid)&&item.text).map(item=>({...item,path:row.path})));
  if(graOnly){
   const references=[...new Set(candidates.map(item=>item.reference).filter(graReference))];
   const gates=await store.getMany(references.flatMap(id=>[['occurrenceFollowups',id],questionnaire(id)]),['origin','responsesUntil']);
   const allowed=new Set(references.filter((_id,index)=>canReadManagedGra(gates[index*2],gates[index*2+1],now())));
   candidates=candidates.filter(item=>allowed.has(item.reference));
  }
  const themes=[...new Map(candidates.map(item=>[item.theme.join('/'),item.theme])).values()];
  const authors=[...new Set(candidates.map(item=>item.uid))];
  const units=[...new Set(candidates.map(item=>item.unitId).filter(Boolean))];
  const fields=['title','indicatorId','year','quarter','uid','displayName','name','folderPath','category','subcategory'];
  if(input.source==='occurrences')fields.push('origin','formId','sequence','categorySequence','hospitalNumber');
  if(input.source==='indicators')fields.push('generatedAt');
  const values=await store.getMany([...themes,...authors.map(uid=>['users',uid]),...units.map(unitId=>['qmentumUnits',unitId])],fields);
  const themeDocs=new Map(themes.map((key,index)=>[key.join('/'),values[index]]));
  const unitDocs=new Map(units.map((id,index)=>[id,values[themes.length+authors.length+index]]));
  const names=new Map(authors.map((uid,index)=>{
   const profile=values[index+themes.length];
   return [uid,profile?.uid===uid?clean(profile.displayName||profile.name,160):''];
  }));
  const unnamed=authors.filter(uid=>!names.get(uid));
  if(unnamed.length){
   const profiles=await people.getMany(unnamed.map(uid=>['users',uid]),['uid','displayName','name']);
   unnamed.forEach((uid,index)=>{
    const profile=profiles[index];
    if(profile?.uid===uid)names.set(uid,clean(profile.displayName||profile.name,160));
   });
  }
  const items=await Promise.all(candidates.map(async item=>{
   const theme=themeDocs.get(item.theme.join('/'));
   const title=clean(theme?.title,220)||
    (input.source==='indicators'&&clean(theme?.indicatorId,30)?
     'Indicador '+theme.indicatorId+(Number.isInteger(theme.year)&&Number.isInteger(theme.quarter)?' · '+theme.quarter+'º trimestre de '+theme.year:''):
     ({occurrences:'Ocorrência',indicators:'Análise de indicador',documents:'Documento',evaluations:'Avaliação de documento'})[input.source]+' · '+item.reference);
   return {id:await awardId([input.source,item.path,item.index??0]),uid:item.uid,title,
    name:names.get(item.uid)||'Participante sem nome cadastrado',text:item.text,
    origin:contributionOrigin(input.source,item,theme,unitDocs.get(item.unitId),title),
    nativePoints:item.nativePoints??null,at:Number.isFinite(item.at)?item.at:null,
    ...(item.trainingReview?{trainingReview:item.trainingReview,suggestions:item.suggestions}:{}),
    ...(item.nativePending?{nativePending:true}:{}),
    ...(input.source==='occurrences'?{reference:item.reference}:{})};
  }));
  if(graOnly&&items.length){
   const grades=await fk.getMany(items.map(item=>[scoreCollection,item.id]),['uid','source','cents','version','policy']);
   items.forEach((item,index)=>{
    const grade=grades[index];
    if(grade?.uid===item.uid&&grade.source==='occurrences'&&Number.isSafeInteger(grade.cents)&&Number.isSafeInteger(grade.version))
     item.grade={cents:grade.cents,version:grade.version,...(grade.policy?{policy:grade.policy}:{})};
   });
  }
  return {items,nextCursor:rows.length===pageSize?rows.at(-1).path:null};
 };
}
