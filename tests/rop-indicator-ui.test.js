import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRopOverview,renderRopIndicator,createRopIndicatorController} from '../src/rop-indicator-ui.js';
import {ROP_INDICATORS,ropIndicatorAreas} from '../src/rop-indicator-catalog.js';
import {normalizeRopRecord,ropResult} from '../src/rop-indicator-data.js';
import {indicatorUiHarness} from './helpers/indicator-ui-harness.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
const counts=(numerator,denominator)=>({mode:'COUNTS',numerator,denominator,percentage:null,notes:''});
const firstId=ROP_INDICATORS[0].id;
const harness=options=>indicatorUiHarness({createController:createRopIndicatorController,renderOverview:renderRopOverview,resultFor:ropResult,...options});

test('ROP overview and six areas render all twenty-two annual charts with references and no fabricated results',()=>{
 const overview=renderRopOverview({year:2026});
 assert.equal((overview.match(/data-rop-card=/g)||[]).length,22);
 assert.equal((overview.match(/data-hub-item=/g)||[]).length,6);
 assert.equal((overview.match(/data-qm-column=/g)||[]).length,22*12);
 assert.equal((overview.match(/data-qm-threshold="limit"/g)||[]).length,22*12);
 assert.equal((overview.match(/data-qm-threshold="half"/g)||[]).length,22*12);
 assert.equal((overview.match(/data-state="missing"/g)||[]).length,22*12);
 assert.doesNotMatch(overview,/data-qm-rate-band=|data-state="(?:zero|value)"/);
 for(const area of ropIndicatorAreas){
  const html=renderRopOverview({year:2025,areaId:area.id});
  assert.equal((html.match(/data-rop-card=/g)||[]).length,area.items.length);
  assert.doesNotMatch(html,/data-hub-item=/);
  for(const [id] of area.items)assert.ok(html.includes(`data-indicator-open="rop-${id}"`));
 }
 assert.equal(renderRopOverview({areaId:'invalid'}),'');
});

test('ROP historical years, monthly states and source details retain their own catalog semantics',()=>{
 const indicator=ROP_INDICATORS[0];
 const html=renderRopIndicator({indicatorId:indicator.id,year:2000,seriesById:{[indicator.id]:[
  {month:1,result:{ratio:1,status:'PROVISIONAL',N:10,D:10}},
  {month:2,result:{ratio:null,status:'NO_BASE',N:0,D:0}}
 ]}});
 assert.match(html,/<option value="2000" selected>/);
 assert.match(html,/<option value="2099">/);
 assert.doesNotMatch(html,/<option value="(?:1999|2100)">/);
 assert.match(html,/data-qm-column="1"[^>]*data-qm-rate-band="yellow"/);
 assert.match(html,/100,00%/);
 assert.match(html,/Contagens informadas/);
 assert.match(html,/Sem base de cálculo/);
 assert.match(html,/Fórmula de cálculo/);
 assert.ok(indicator.benchmark.sources.every(source=>html.includes(source.url)));
 assert.doesNotMatch(html,/data-qm-column="2"[^>]*data-qm-rate-band=/);
});

test('ROP entry edits an existing legacy period using its version and preserves other indicators',async()=>{
 const legacy=normalizeRopRecord(firstId,'2025-03',{version:4,evaluated:10,compliant:8,notes:'Registro anterior'});
 const other={indicatorId:ROP_INDICATORS[1].id,year:2025,month:3,version:2,input:counts(4,5)};
 const view=harness({year:2025,rows:[legacy,other]});await settle();
 view.host.querySelector('[data-strategic-entry]').onclick();
 view.choose('[data-strategic-month]','3');
 assert.equal(view.host.querySelector('[data-strategic-input="numerator"]').value,'8');
 assert.equal(view.host.querySelector('[data-strategic-input="denominator"]').value,'10');
 view.fill('numerator','10');view.submit();await settle();
 assert.equal(view.controller.entryOpen,false);
 assert.deepEqual(view.state.writes,[{indicatorId:firstId,year:2025,month:3,input:{...counts(10,10),notes:'Registro anterior'},baseVersion:4}]);
 assert.deepEqual(view.state.rows.find(row=>row.indicatorId===other.indicatorId),other);
 assert.equal(view.controller.props(2025).seriesById[firstId][0].result.ratio,1);
 assert.match(view.state.html,/data-qm-rate-band="yellow"/);
 view.controller.dispose();
});

test('ROP unconfirmed save preserves the draft until a reload confirms what was stored',async()=>{
 const view=harness({write:async(command,state)=>{
  state.rows.push({indicatorId:command.indicatorId,year:command.year,month:command.month,version:1,input:command.input});
  throw Error('ROP_SAVE_UNCONFIRMED');
 }});await settle();view.host.querySelector('[data-strategic-entry]').onclick();
 view.choose('[data-strategic-mode]','RATE');view.fill('percentage','75');view.submit();await settle();
 assert.equal(view.controller.entryOpen,true);
 assert.equal(view.host.querySelector('[data-strategic-input="percentage"]').value,'75');
 assert.match(view.state.html,/Gravação enviada; não foi possível confirmar/);
 assert.match(view.state.html,/Recarregue o registro antes de tentar novamente/);
 assert.deepEqual(view.controller.props(2026).seriesById[firstId],[]);
 await view.host.querySelector('[data-strategic-entry-reload]').onclick();
 assert.equal(view.controller.props(2026).seriesById[firstId][0].result.ratio,.75);
 assert.equal(view.controller.props(2026).seriesById[firstId][0].result.status,'INFORMED');
 assert.equal(view.state.writes.length,1);view.controller.dispose();
});

test('ROP entry rejects overflow, missing percentages and fractional counts, while read-only access has no write control',async()=>{
 const view=harness();await settle();view.host.querySelector('[data-strategic-entry]').onclick();
 view.fill('numerator','1.5');view.fill('denominator','2');view.submit();await settle();
 assert.match(view.state.html,/contagens inteiras/);
 view.choose('[data-strategic-mode]','RATE');view.fill('percentage','101');view.submit();await settle();
 assert.match(view.state.html,/percentual entre 0 e 100/);
 view.fill('percentage','  \t');view.submit();await settle();
 assert.equal(view.state.writes.length,0);view.controller.dispose();
 const readOnly=harness({canWrite:false});await settle();
 assert.equal(readOnly.host.querySelector('[data-strategic-entry]'),null);
 assert.match(readOnly.state.html,/Acesso somente para consulta/);
 assert.equal(readOnly.state.writes.length,0);readOnly.controller.dispose();
});
