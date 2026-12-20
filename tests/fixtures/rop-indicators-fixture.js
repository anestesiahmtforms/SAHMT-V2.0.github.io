import {mountManagementHub} from '../../src/management-hub.js';
import {normalizeRopRecord,ropResult} from '../../src/rop-indicator-data.js';
import '../../src/styles.css';

export function mountRopFixture(root,{records=true,inactive=false,browseInactive=false,initialPanel='ropIndicators',canWrite=true,rows=[],legacy=[]}={}) {
 const state={panels:[],navigations:[],operations:[],exits:0,rows:structuredClone(rows),openCount:0,readYears:[],failWrites:false,unconfirmedWrites:false,current:true};
 for(const record of legacy)state.rows.push(normalizeRopRecord(record.indicatorId,record.period,record.data));
 const repository={
  open:async()=>{state.openCount++;return {canWrite};},
  year:async year=>{
   state.readYears.push(year);
   return structuredClone(state.rows.filter(row=>row.year===year).map(row=>({...row,result:ropResult(row)})));
  },
  save:async command=>{
   if(state.failWrites)throw Error('ROP_UNAVAILABLE');
   const index=state.rows.findIndex(row=>row.indicatorId===command.indicatorId&&row.year===command.year&&row.month===command.month);
   if((state.rows[index]?.version||0)!==command.baseVersion)throw Error('ROP_VERSION_CONFLICT');
   const row={indicatorId:command.indicatorId,year:command.year,month:command.month,input:structuredClone(command.input),version:command.baseVersion+1,legacy:false};
   if(index<0)state.rows.push(row);else state.rows[index]=row;
   state.operations.push(structuredClone(command));
   if(state.unconfirmedWrites)throw Error('ROP_SAVE_UNCONFIRMED');
   return {...structuredClone(row),result:ropResult(row)};
  }
 };
 state.cleanup=mountManagementHub(root,{
  access:{records,inactiveFolderNavigation:browseInactive},initialPanel,
  now:new Date('2026-12-07T12:00:00-03:00'),displayName:'Pessoa sintética',
  openRopRepository:async()=>repository,
  folderAllowed:id=>!(inactive&&(id==='registros'||id?.startsWith('registros/'))),isSurveySessionCurrent:()=>state.current,
  performRegistration:async()=>{state.operations.push('registration');throw Error('UNEXPECTED_WRITE');},
  onNavigate:route=>state.navigations.push(route),onExit:()=>state.exits++,
  onPanelChange:panel=>state.panels.push(panel)
 });
 return state;
}
