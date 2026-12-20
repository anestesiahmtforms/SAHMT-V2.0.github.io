import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {buildScheduleView} from '../src/schedule-view.js';
import {createHomeScheduleCache} from '../src/home-entry-cache.js';
import {resolveChecklistRotationCore} from '../src/checklist-rotation-core.js';
import {scheduleReleaseIdentity} from '../src/communication-operational-notices.js';
import {visibleScheduleReleaseSiglas,formatScheduleReleaseTime} from '../src/schedule-release.js';
import {scheduleDelayFromMarker} from '../src/schedule-event-marker.js';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const context = {scheduleReleaseIdentity, visibleScheduleReleaseSiglas, formatScheduleReleaseTime, scheduleDelayFromMarker,
  escapeHtml: text => String(text).replaceAll('<','&lt;'), can: () => true, currentRoute: () => 'schedule',
  appFeatures: {}, featureEnabledForRoute: () => true, session: {profile: {}, user: {}}};
const render = runInNewContext(source.slice(source.indexOf('function vacationRankMarkup'), source.indexOf('function renderLabelManualConfirmation'))
  + '\nrenderSchedulePositionGrid;', context);
const day = '2026-12-29';
const positions = [
  {position:1, sigla:'AB', shiftLabel:'Antes', onDuty:true, function:'1 · Plantão'},
  {position:2, sigla:'CD', shiftLabel:'Antes'},
  {position:3, sigla:'EF', shiftLabel:'Depois'}
];
const schedule = {date:day,positions,assignments:positions.map((item,index)=>index===2?{...item,position:1}:item)};
const grid = (input, options={}) => render(buildScheduleView(input,day),{schedule:input,...options});

test('separa turnos sem perder os índices de ação ou repetir o suporte administrativo', () => {
  const html = grid(schedule,{eventsWritable:true});
  assert.equal(html.match(/class="schedule-shift-title"/g)?.length,2);
  assert.match(html,/Antes<\/div>.*index="0".*index="1".*Depois<\/div>.*index="2"/s);
  assert.equal(html.match(/class="sigla-index">1<\/div>/g)?.length,1);
  assert.equal(html.match(/data-event-support/g)?.length,1);
  assert.doesNotMatch(grid(schedule),/data-event-support/);
  assert.doesNotMatch(grid({positions:[{position:1,sigla:'AB'}]}),/schedule-shift-title|sigla-token--duty|Plantão/);
});

test('plantão não equivale a férias, evento ou liberação e mantém o rodízio', () => {
  for (const mode of ['home','events']) {
    const html = grid(schedule,{mode});
    assert.equal(html.match(/sigla-token--duty/g)?.length,1);
    assert.match(html,/aria-label="[^"]*AB · Antes · Plantão"/);
    assert.doesNotMatch(html,/sigla-token--vacation|sigla-token--checked|sigla-token--event/);
  }
  assert.equal(resolveChecklistRotationCore({schedule,day}).sigla,'AB');
  assert.match(grid({...schedule,highlights:{events:['EVENTO:AB:AB:test']}},{mode:'events'}),/sigla-token--duty sigla-token--event/);
  assert.match(grid({positions:[{sigla:'AB',shiftLabel:'<teste>'}]}),/&lt;teste>/);
});

test('a cópia local conserva turno e plantão sem misturar os dias', () => {
  const values = new Map();
  const cache = createHomeScheduleCache({storage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}});
  assert(cache.write('uid',day,{schedule,vacations:[]}));
  const saved = cache.read('uid',day);
  assert.match(grid(saved.schedule),/sigla-token--duty/);
  assert.equal(saved.schedule.positions[2].shiftLabel,'Depois');
  assert.equal(cache.read('uid','2026-12-30'),null);
});
