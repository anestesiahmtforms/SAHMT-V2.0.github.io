// Entirely synthetic UI fixture. No institutional values, Firebase or remote writes.
import {mountQmentumModule} from '../../src/qmentum-ui.js';
import {emptyInputs,initialDefinitions,COUNT_KEYS} from '../../src/qmentum-catalog.js';
import {calculateMonth,periodKey} from '../../src/qmentum-engine.js';
import {quarterFacts} from '../../src/qmentum-quarterly.js';
import {validateTeamAnalysis} from '../../src/qmentum-team-analysis.js';
import {applyTeamOperation,projectTeamState,startTeamAnalysis} from '../../src/qmentum-team-workflow.js';
import {renderQmentumShell} from '../../src/qmentum-shell.js';
import '../../src/styles.css';

export async function mountMonthlyFixture(root,{mandatory=false,role='manager',withLatest=true,withPrints=false,legacy=false,closedMonth=null,team=false,futureDefinition=false,definitionsApproved=true,informedOnly=false}={}) {
 const definitions=initialDefinitions();
 Object.values(definitions.items).forEach(d=>{d.approved=definitionsApproved;d.criterion=definitionsApproved?'Synthetic monthly UI definition':'';});
 // Deliberately different synthetic legacy targets verify that adopted references take priority.
 Object.assign(definitions.items.QM01,{target:.0004,targetValidated:true,targetSource:'INSTITUTION'});
 Object.assign(definitions.items.QM11,{target:.9996,targetValidated:true,targetSource:'INSTITUTION'});
 const currentDefinitions=structuredClone(definitions);
 if(futureDefinition){
  currentDefinitions.version=2;currentDefinitions.validFrom='2027-01';
  currentDefinitions.items.QM01.target=.0002;
 }
 const rows=Array.from({length:6},(_,i)=>{
  const month=i+1,inputs=emptyInputs();
  for(const key of COUNT_KEYS){inputs.counts[key]=10000+month;inputs.origins[key]='IMPORTED';}
  inputs.counts.techniqueChanges=month*25;inputs.counts.headache=Math.round(month*37.5);
  if(informedOnly){
   // A percentage-only report with two percentage decimals, including exact half/limit boundaries.
   const results=calculateMonth(inputs,definitions);
   for(const [id,result] of Object.entries(results))inputs.informedRates[id]=result.ratio===null?null:Number(result.ratio.toFixed(4));
   for(const key of COUNT_KEYS){inputs.counts[key]=null;inputs.origins[key]='UNINFORMED';}
  }
  if(legacy){delete inputs.counts.anestheticProcedures;delete inputs.origins.anestheticProcedures;}
  return {unitId:'synthetic-a',year:2026,month,period:periodKey(2026,month),version:1,status:month===closedMonth?'CLOSED':'DRAFT',definitionVersion:1,referenceDate:periodKey(2026,month)+'-17',inputs};
 });
 const other=structuredClone(rows[0]);other.unitId='synthetic-b';other.year=2025;other.month=9;other.period='2025-09';other.referenceDate='2025-09-13';rows.push(other);
 const state={rows,definitions,writes:[],quarterlyReads:[],latestReads:[],failedYear:null,failedUnit:null,failedDefinition:false};
 const now=new Date('2026-11-20T12:00:00-03:00');
 const uid='synthetic-monthly-ui',absent='synthetic-absent';
 const fasting=new Map();
 const repository={
  fastingYear:async(unitId,year)=>[...fasting.values()].filter(row=>row.unitId===unitId&&row.year===year),
  saveFasting:async entry=>{
   const key=[entry.unitId,entry.year,entry.month].join('/');
   if((fasting.get(key)?.version??0)!==entry.baseVersion)throw Error('QMENTUM_VERSION_CONFLICT');
   fasting.set(key,{...entry,version:entry.baseVersion+1});
  },
  open:async()=>({access:{role,admin:team&&role==='manager'},units:[{unitId:'synthetic-a',name:'Synthetic A'},{unitId:'synthetic-b',name:'Synthetic B'}],definitions:currentDefinitions,teamAnalysisEnabled:team}),
  year:async(unitId,year)=>{
   if(state.failedUnit===unitId||state.failedYear===year)throw Error('Synthetic failed load');
   return structuredClone(rows.filter(r=>r.unitId===unitId&&r.year===year).map(r=>({...r,definitionVersion:state.failedDefinition?2:1,results:calculateMonth(r.inputs,definitions,{inputVersion:r.version,calculatedAt:null})})));
  },
  definition:async version=>{if(version===2){if(futureDefinition)return structuredClone(currentDefinitions);throw Error('Synthetic failed definition');}return structuredClone(definitions);},
  history:async()=>[],
  quarterlyAnalyses:async(unitId,year,quarter,indicatorId)=>{
   state.quarterlyReads.push([unitId,year,quarter,indicatorId]);
   if(year!==2026||quarter!==1)return [];
   const facts=quarterFacts({rows:await repository.year(unitId,year),indicatorId,year,quarter,now});
   return [{facts,status:'REVIEWED',reviewed:true,paragraphs:['Análise trimestral sintética.','Plano de melhoria sintético.']}];
  },
  save:async command=>{
   state.writes.push(structuredClone(command));
   const index=rows.findIndex(r=>r.unitId===command.unitId&&r.year===command.year&&r.month===command.month);
   const saved={...structuredClone(command),version:(rows[index]?.version||0)+1,status:'DRAFT'};
   if(index<0)rows.push(saved);else rows[index]=saved;
   return saved;
  }
 };
 if(team){
  const ids=['A','B','C'];
  const roster=[uid,absent];
  const analysis=validateTeamAnalysis({analysis:'Análise sintética do trimestre.',effectiveness:'Eficácia não verificável.',
   problem:ids.map(id=>({text:`Problema ${id}`,kind:'PROBLEM'})),
   cause:ids.map(id=>({text:`Causa ${id}`,problemIds:[id]})),
   priority:ids.map(id=>({text:`Prioridade ${id}`,causeId:id})),
   action:ids.map(id=>({text:`Revisar formulário ${id}`,causeId:id}))});
  state.teamScores=[];
  repository.teamAnalysis=async()=>{
   if(!state.team)return null;
   const {publicView,management}=projectTeamState(state.team);
   return {summary:publicView,management,receipt:{voted:Object.hasOwn(state.team.ballots,uid),acknowledged:state.team.acknowledgements.includes(uid)}};
  };
  repository.writeTeamAnalysis=async payload=>{
   if(payload.command==='GENERATE'){
    const {indicatorId,year,quarter}=payload;
    const choices=structuredClone(analysis);
    if(payload.template)for(const item of ['cause','priority','action']){
     choices[item].forEach((option,index)=>{option.text=payload.template[item][index];});
    }
    state.team=startTeamAnalysis({analysis:choices,meta:{indicatorId,year,quarter,target:null},roster,uid,now});
   }else{
    const result=applyTeamOperation({current:state.team,uid,admin:role==='manager',manager:role==='manager',command:payload.command,payload,roster,now});
    state.team=result.state;
    state.teamScores.push(...result.scores);
   }
   return {version:state.team.version};
  };
 }
 if(withPrints){state.printCalls=[];repository.prints={scan:async payload=>{state.printCalls.push(payload);return{candidates:[{period:'2026-08',status:'NEW'}]};},preview:async()=>{throw Error('SYNTHETIC_UNUSED');},apply:async()=>{throw Error('SYNTHETIC_UNUSED');}};}
 if(withLatest)repository.latest=async unitId=>{
  state.latestReads.push(unitId);
  if(state.failedUnit===unitId)throw Error('Synthetic failed latest');
  const record=rows.filter(r=>r.unitId===unitId).sort((a,b)=>b.year-a.year||b.month-a.month)[0];
  return record?{year:record.year,month:record.month,period:record.period}:null;
 };
 const drafts={read:()=>null,save:()=>{},remove:()=>{}};
 root.innerHTML=renderQmentumShell({baseUrl:import.meta.env.BASE_URL,displayName:'Synthetic monthly UI'});
 const showQuarter=mandatory?async options=>{
  const {openQuarterly}=await import('../../src/quarterly-ui.js');
  return openQuarterly(root.querySelector('#module-content'),{...options,admin:true,uid,current:()=>true,
   family:'qmentum',restrictFamily:true,request:window.fixtureRequest,exit:()=>{state.exited=true;}});
 }:null;
 state.cleanup=await mountQmentumModule(root.querySelector('#module-content'),{repository,uid,drafts,now,showQuarter});
 return state;
}
