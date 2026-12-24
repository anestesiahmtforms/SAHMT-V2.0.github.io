import test from 'node:test';
import assert from 'node:assert/strict';
import {indicatorUiHarness} from './helpers/indicator-ui-harness.js';
import {createStrategicIndicatorController,renderStrategicIndicator} from '../src/strategic-indicator-ui.js';
import {strategicResult} from '../src/strategic-indicator-data.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
const countInput=(numerator,denominator)=>({mode:'COUNTS',numerator,denominator,percentage:null,notes:''});
const indicatorId='strategic-reunioes-administrativas';

const harness=options=>indicatorUiHarness({createController:createStrategicIndicatorController,renderOverview:props=>renderStrategicIndicator({...props,indicatorId:options?.indicatorId||indicatorId}),resultFor:strategicResult,quarter:options?.quarter??1,...options});

test('monthly entry saves only the selected indicator and updates the graph after acknowledgement',async()=>{
 const other={indicatorId:'strategic-reunioes-clinicas',year:2026,month:1,version:3,input:countInput(8,10)};
 const view=harness({rows:[other]});await settle();
 view.host.querySelector('[data-strategic-entry]').onclick();
 view.choose('[data-strategic-month]','1');
 view.fill('percentage','30');
 view.submit();await settle();
 assert.equal(view.controller.entryOpen,false);
 assert.deepEqual(view.state.writes,[{indicatorId,year:2026,month:1,input:{mode:'RATE',percentage:30,numerator:null,denominator:null,notes:''},baseVersion:0}]);
 assert.deepEqual(view.state.rows.find(row=>row.indicatorId===other.indicatorId),other);
 assert.equal(view.controller.props(2026).seriesById[indicatorId][0].result.status,'INFORMED');
 assert.equal(view.controller.props(2026).seriesById[indicatorId][0].result.ratio,.3);
 assert.match(view.state.html,/data-qm-rate-band="green"/);
 assert.equal(view.state.opens,1);assert.equal(view.state.reads,1);
 view.controller.dispose();
});

test('an unconfirmed write preserves fields, does not claim success and can reload the actual saved record',async()=>{
 const view=harness({quarter:4,write:async(command,state)=>{
  state.rows.push({indicatorId,year:2026,month:12,version:1,input:command.input});
  throw Error('unavailable');
 }});await settle();
 view.host.querySelector('[data-strategic-entry]').onclick();
 view.fill('percentage','70');view.submit();await settle();
 assert.equal(view.controller.entryOpen,true);
 assert.equal(view.host.querySelector('[data-strategic-input="percentage"]').value,'70');
 assert.match(view.state.html,/Não foi possível confirmar.*confira o registro antes de reenviar/);
 assert.deepEqual(view.controller.props(2026).seriesById[indicatorId],[]);
 await view.host.querySelector('[data-strategic-entry-reload]').onclick();
 assert.equal(view.host.querySelector('[data-strategic-input="percentage"]').value,'70');
 assert.equal(view.controller.props(2026).seriesById[indicatorId][0].result.ratio,.7);
 assert.equal(view.state.writes.length,1);
 view.controller.dispose();
});

test('pending definitions accept manual percentages only and read-only access cannot submit measurements',async()=>{
 const readOnly=harness({canWrite:false});await settle();
 assert.equal(readOnly.host.querySelector('[data-strategic-entry]'),null);
 assert.equal(readOnly.controller.props(2026).canEnterData,false);
 assert.deepEqual(readOnly.state.writes,[]);readOnly.controller.dispose();
 const view=harness({indicatorId:'strategic-faturamento'});await settle();view.host.querySelector('[data-strategic-entry]').onclick();
 assert.equal(view.host.querySelector('[data-strategic-indicator]'),null);
 assert.doesNotMatch(view.state.html,/Meta aguardando proposta do SAHMT/);
 assert.equal(view.host.querySelector('[data-strategic-input="numerator"]'),null);
 view.fill('percentage','83,5');view.submit();await settle();
 assert.equal(view.state.writes[0].input.percentage,83.5);
 assert.match(view.state.html,/Meta aguardando proposta do SAHMT/);
 view.controller.dispose();
});

test('a whitespace-only reported percentage remains missing and cannot be saved as zero',async()=>{
 const view=harness();await settle();view.host.querySelector('[data-strategic-entry]').onclick();
 view.fill('percentage','   \t');view.submit();await settle();
 assert.equal(view.state.writes.length,0);
 assert.equal(view.controller.entryOpen,true);
 assert.match(view.state.html,/Informe um percentual entre 0 e 100/);
 view.controller.dispose();
});

test('occupancy accepts fractional percentages and rates above capacity without changing other indicators',async()=>{
 const view=harness({indicatorId:'strategic-ocupacao-das-agendas'});await settle();view.host.querySelector('[data-strategic-entry]').onclick();
 view.fill('percentage','120');view.submit();await settle();
 assert.equal(view.state.writes[0].input.percentage,120);
 assert.match(view.state.html,/120,00%/);assert.match(view.state.html,/data-qm-rate-band="red"/);
 view.host.querySelector('[data-strategic-entry]').onclick();
 view.fill('percentage','125,5');view.submit();await settle();
 assert.equal(view.state.writes[1].input.percentage,125.5);
 assert.equal(view.state.writes[1].baseVersion,1);
 assert.equal(view.controller.props(2026).seriesById['strategic-ocupacao-das-agendas'][0].result.status,'INFORMED');
 view.controller.dispose();
});
