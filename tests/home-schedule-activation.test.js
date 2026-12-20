import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {scheduleReadFailure} from '../src/schedule-read-error.js';
import {isValidDateKey, scheduleDateWeekday, scheduleTodayWeekday, shiftDateKey} from '../src/schedule-date.js';
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('async function loadSchedule()'),source.indexOf('function showScheduleContacts(')).replace("import('./data-lite.js')",'Promise.resolve(data)');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(hash='#/schedule'){let route='schedule',reads=0;const saved=[],content={innerHTML:'',isConnected:true,querySelectorAll:()=>[]},date={value:'',isConnected:true,addEventListener(){}},buttons={addEventListener(){}};
 const ctx=vm.createContext({scheduleReadFailure,escapeHtml:String,session:{status:'signed-in',user:{uid:'one'}},cleanupCurrentModule:null,Date,Map,Promise,globalThis:{},currentRoute:()=>route,
  homeScheduleCache:{write:(...args)=>saved.push(args),clear:()=>saved.push('clear')},document:{querySelector:id=>id==='#schedule-content'?content:id==='#schedule-date'?date:buttons},localDateKey:()=> '2026-11-08',
  location:{hash},isValidDateKey,scheduleDateWeekday,scheduleTodayWeekday,shiftDateKey,readCachedSchedule:async()=>null,can:()=>false,buildScheduleView:()=>({positions:[]}),fitSchedulePositionGrid(){},bindEventSupportButton(){},canManageScheduleEvents:()=>false,
  data:{readSchedule:async()=>{reads++;return {positions:['AB']};},listActiveContacts:async()=>[],listVacationsForDate:async()=>[]}});
 vm.runInContext(code,ctx);return {ctx,content,saved,setRoute:v=>route=v,reads:()=>reads};}
test('explicit schedule opens remote module and stores only its complete successful result',async()=>{const h=fixture();await h.ctx.loadSchedule();await tick();await tick();assert.equal(h.reads(),1);assert.equal(h.saved.length,1);assert.equal(h.saved[0][0],'one');assert.equal(h.saved[0][1],'2026-11-08');assert.equal(h.saved[0][2].schedule.positions[0],'AB');});
test('an Escala link loads the date in the URL',async()=>{const h=fixture('#/schedule/2026-11-07');await h.ctx.loadSchedule();await tick();assert.equal(h.saved[0][1],'2026-11-07');});
test('o campo mostra o dia escolhido pelo link, calendário e botões mesmo sem escala publicada', async () => {
  const h=fixture('#/schedule/2026-12-31');
  const controls={};
  const get=id=>controls[id]??={addEventListener(event,handler){this[event]=handler;}};
  h.ctx.document.querySelector=id=>id==='#schedule-content'?h.content:get(id);
  h.ctx.data.readSchedule=async()=>null;
  await h.ctx.loadSchedule();
  const date=get('#schedule-date'),weekday=get('#schedule-weekday'),today=get('#schedule-today small');
  assert.equal(weekday.textContent,'quinta-feira');
  get('#schedule-next').click();
  assert.equal(date.value,'2027-01-01');
  assert.equal(weekday.textContent,'sexta-feira');
  get('#schedule-previous').click();
  assert.equal(weekday.textContent,'quinta-feira');
  date.value='2027-02-06';
  date.input();
  assert.equal(weekday.textContent,'sábado');
  await date.change();
  await tick();
  assert.match(h.content.innerHTML,/Nenhuma escala/);
  assert.equal(weekday.textContent,'sábado');
  assert.equal(today.textContent,scheduleTodayWeekday());
  date.value='';
  await date.change();
  assert.equal(weekday.textContent,'');
  assert.match(h.content.innerHTML,/Escolha uma data/);
  get('#schedule-today').click();
  assert.equal(date.value,'2026-11-08');
  assert.equal(weekday.textContent,'domingo');
});
test('schedule cannot start a read when Home is the consumer',async()=>{const h=fixture();h.setRoute('home');await h.ctx.loadSchedule();assert.equal(h.reads(),0);assert.equal(h.saved.length,0);});
test('denied schedule clears the preview and cannot replace it',async()=>{const h=fixture();h.ctx.data.readSchedule=async()=>{throw {code:'permission-denied'};};await h.ctx.loadSchedule();await tick();assert.deepEqual(h.saved,['clear']);});
test('late response after leaving the module cannot save or paint a preview',async()=>{const h=fixture();let resolve;h.ctx.data.readSchedule=()=>new Promise(r=>resolve=r);await h.ctx.loadSchedule();await tick();h.ctx.cleanupCurrentModule();h.setRoute('home');h.content.innerHTML='entry';resolve({positions:['AB']});await tick();assert.equal(h.content.innerHTML,'entry');assert.equal(h.saved.length,0);});
test('failed vacations never create a misleading partial preview',async()=>{const h=fixture();h.ctx.data.listVacationsForDate=async()=>{throw Error('quota');};await h.ctx.loadSchedule();await tick();assert.deepEqual(h.saved,['clear']);});
test('a session change during initialization cannot start reads under the new user',async()=>{const h=fixture();let release;h.ctx.readCachedSchedule=()=>new Promise(r=>release=r);const loading=h.ctx.loadSchedule();h.ctx.session.user.uid='other';release(null);await loading;await tick();assert.equal(h.reads(),0);assert.equal(h.saved.length,0);});
test('revoked access prevents an outstanding response from painting or saving',async()=>{const h=fixture();let release;h.ctx.data.readSchedule=()=>new Promise(r=>release=r);await h.ctx.loadSchedule();await tick();h.ctx.session.status='blocked';h.content.innerHTML='access denied';release({positions:['AB']});await tick();assert.equal(h.content.innerHTML,'access denied');assert.equal(h.saved.length,0);});
