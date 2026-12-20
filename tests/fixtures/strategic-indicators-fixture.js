import {mountManagementHub} from '../../src/management-hub.js';
import {strategicResult} from '../../src/strategic-indicator-data.js';
import '../../src/styles.css';

export function mountStrategicFixture(root,{records=true,inactive=false,browseInactive=false,initialPanel='strategicIndicators',withRepository=false,canWrite=true,rows=[]}={}) {
 const state={panels:[],navigations:[],operations:[],exits:0,rows:structuredClone(rows),openCount:0,failWrites:false};
 const repository={
  open:async()=>{state.openCount++;return {canWrite};},
  year:async year=>structuredClone(state.rows.filter(row=>row.year===year).map(row=>({...row,result:strategicResult(row)}))),
  save:async command=>{
   if(state.failWrites)throw Error('STRATEGIC_UNAVAILABLE');
   const index=state.rows.findIndex(row=>row.indicatorId===command.indicatorId&&row.year===command.year&&row.month===command.month);
   if((state.rows[index]?.version||0)!==command.baseVersion)throw Error('STRATEGIC_VERSION_CONFLICT');
   const row={indicatorId:command.indicatorId,year:command.year,month:command.month,input:structuredClone(command.input),version:command.baseVersion+1};
   if(index<0)state.rows.push(row);else state.rows[index]=row;
   state.operations.push(structuredClone(command));
   return {...structuredClone(row),result:strategicResult(row)};
  }
 };
 state.cleanup=mountManagementHub(root,{
  access:{records,inactiveFolderNavigation:browseInactive},initialPanel,
  now:new Date('2026-12-07T12:00:00-03:00'),displayName:'Pessoa sintética',
  openStrategicRepository:withRepository?async()=>repository:null,
  folderAllowed:id=>!(inactive&&(id==='registros'||id?.startsWith('registros/'))),isSurveySessionCurrent:()=>true,
  performRegistration:async()=>{state.operations.push('registration');throw Error('UNEXPECTED_WRITE');},
  onNavigate:route=>state.navigations.push(route),onExit:()=>state.exits++,
  onPanelChange:panel=>state.panels.push(panel)
 });
 return state;
}
