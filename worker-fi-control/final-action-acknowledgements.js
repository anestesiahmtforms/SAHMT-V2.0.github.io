import {unscoredParticipant} from '../src/activity-eligibility.js';
import {assignedInstitutionalGroup,institutionalAssignmentKey} from '../src/institutional-group.js';
import {fiError} from './store.js';
import {analysisActionSources,sourceActions,actionId,finalActionGroups} from './analysis-actions.js';
import {fiScoringPolicy,fiScoringPolicies,recordActionCredit} from './action-credit.js';

const workflow='functionalAnalysisActions',scores='functionalContributionScores';
const occurrenceSource=source=>source!=='qmentumImprovementActions';
const columns=['formId','sequence','categorySequence','hospitalNumber','actions','unitId','indicatorId','year','quarter','description','publishedAt'];
const creditRule=topic=>topic==='occurrence'?'fi-occurrence-ack':'fi-indicator-ack';
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const referenceKey=(source,reference)=>source+':'+reference;
const completionId=async (uid,key)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
 new TextEncoder().encode(JSON.stringify(['final-action-acknowledgement',uid,key])))),byte=>byte.toString(16).padStart(2,'0')).join('');

export function createFinalActionAcknowledgements({fc,fk,people,now=Date.now}){
 async function eligibility(actor){
  const assignment=await people.get('userCategories',await institutionalAssignmentKey(actor.email));
  if(!assignedInstitutionalGroup(assignment,actor))throw fiError('FI_FORBIDDEN',403);
 }
 async function lookup(groups){
  const sourceDocs=await fc.getMany(groups.map(({source,reference})=>[source,reference]),columns);
  return Promise.all(groups.map(async ({source,reference},index)=>{
   const document=sourceDocs[index],items=sourceActions(source,reference,document);
   if(!items.length)return null;
   const key=occurrenceSource(source)?referenceKey(source,reference):
    [source,document.unitId,document.indicatorId,document.year,document.quarter].join(':');
   const ids=await Promise.all(items.map(actionId));
   return {source,reference,key,ids,label:items[0].label,topic:occurrenceSource(source)?'occurrence':'indicator'};
  }));
 }
 return async (actor,action,input)=>{
  await eligibility(actor);
  if(action==='actions.finalList'){
   if(Object.keys(input).length)throw fiError('FI_INPUT_INVALID',400);
   const groups=await finalActionGroups(fk);
   if(groups.length>400)throw fiError('FI_ACTION_LIST_LIMIT',409);
   if(!groups.length)return {items:[]};
   const completed=new Map(groups.flatMap(group=>Object.entries(group.done)));
   const ready=(await lookup(groups)).filter(item=>item?.ids.every(id=>completed.has(id)));
   const distinct=[...new Map(ready.map(item=>[item.key,item])).values()];
   const ids=await Promise.all(distinct.map(item=>completionId(actor.uid,item.key)));
   const marked=await fk.getMany(ids.map(id=>[scores,id]),['uid','cents']);
   const topics=new Set(distinct.filter((_,index)=>!marked[index]).map(item=>item.topic));
   const pending=[...topics],policies=await fiScoringPolicies(fk,pending.map(creditRule),now());
   const amounts=new Map(pending.map((topic,index)=>[topic,policies[index].creditPoints]));
   return {items:distinct.map(({source,reference,label,topic,ids},index)=>({source,reference,label,topic,
     points:unscoredParticipant(actor.uid,actor.scoredPolicy)?0:marked[index]?.uid===actor.uid?marked[index].cents/100:amounts.get(topic),
     completedAt:Math.max(...ids.map(id=>completed.get(id))),acknowledged:marked[index]?.uid===actor.uid}))
    .sort((a,b)=>b.completedAt-a.completedAt)};
  }
  const {source,reference}=input;
  if(Object.keys(input).length!==2||!analysisActionSources.includes(source)||!validId(reference))throw fiError('FI_INPUT_INVALID',400);
  const [item]=await lookup([{source,reference}]);
  if(!item)throw fiError('FI_ACTION_NOT_FOUND',404);
  const id=await completionId(actor.uid,item.key);
  return fk.transaction(async tx=>{
   const [previous,...states]=await tx.getMany([[scores,id],...item.ids.map(key=>[workflow,key])]);
   if(previous?.uid===actor.uid)return {acknowledged:true,points:unscoredParticipant(actor.uid,actor.scoredPolicy)?0:previous.cents/100};
   await eligibility(actor);
   if(!states.every(state=>state?.source===source&&state.reference===reference&&Number.isFinite(state.completedAt)&&Number.isInteger(state.minimumPoints)&&state.minimumPoints>0&&state.points>=state.minimumPoints))
    throw fiError('FI_ACTION_PENDING',409);
   const prefix=item.topic==='occurrence'?'Ciência final após cumprimento da ação de ocorrência':'Ciência final trimestral do indicador';
   const timestamp=now();
   if(unscoredParticipant(actor.uid,actor.scoredPolicy)){
     tx.create(scores,id,{id,uid:actor.uid,cents:0,source:'unscored-ack',updatedAt:timestamp,version:1});
     return {acknowledged:true,points:0};
   }
   const policy=await fiScoringPolicy(tx,creditRule(item.topic),timestamp);
   await recordActionCredit(tx,{policy,id,uid:actor.uid,title:prefix+' · '+item.label,actorUid:actor.uid,timestamp,
     source:item.topic==='occurrence'?'occurrence-final-ack':'indicator-final-ack'});
   return {acknowledged:true,points:policy.creditPoints};
  });
 };
}
