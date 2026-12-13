import test from 'node:test';
import assert from 'node:assert/strict';
import {createOperationalModuleSession} from '../src/operational-module-session.js';
import {absenceScoreRoute,bindOperationalSessionRoute,operationalSessionConsumer,synchronizeOperationalSessionRoute} from '../src/operational-session-route.js';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('FJ opens for scoring and absence review, then closes on return to administration',()=>{
 const states=[];
 const session={setActive:active=>{states.push(active);return Promise.resolve();}};
 for(const hash of ['#/fi-control','#/fi-control/pontuacao',absenceScoreRoute,'#/fi-control']){
  synchronizeOperationalSessionRoute({station:'FJ',session,readRoute:()=>operationalSessionConsumer('fi-control',hash)});
 }
 assert.deepEqual(states,[false,true,true,false]);
});
function fixture({signInDelay, exchangeError, claimsOverride, station = 'FJ'} = {}) {
  let clock = 1800000000000, listener;
  const recoveries = [], timers = new Map(), calls = {exchange: 0, signIn: 0, signOut: 0};
  const source = uid => ({uid, getIdToken: async () => 'synthetic-fa-proof-' + uid});
  const projectId = {FI:'sahmt-operacional-fi',FJ:'sahmt-escala-fj',FH:'sahmt-etiquetas-fh',FG:'sahmt-checklist-fg'}[station];
  const faAuth = {currentUser: source('alice')}, targetAuth = {currentUser: null, app: {options: {projectId}}};
  const session = createOperationalModuleSession({station, faAuth, targetAuth,
    subscribeSource: callback => {listener = callback; return () => {listener = null;};},
    exchange: async ({faUid, faIdToken, recoverFj}) => {
      recoveries.push(recoverFj===true);
      calls.exchange++; assert.equal(faIdToken, 'synthetic-fa-proof-' + faUid);
      if (typeof exchangeError === 'function') exchangeError(calls.exchange);
      else if (exchangeError) throw Error('synthetic-provider-body-must-not-escape');
      return {uid: faUid, customToken: 'synthetic-custom-token', expiresIn: 300};
    },
    signIn: async () => {
      calls.signIn++; const uid = faAuth.currentUser?.uid;
      if (signInDelay) await signInDelay;
      const user = {uid, getIdToken:async()=> 'synthetic-module-proof',getIdTokenResult: async () => ({claims: {
        aud: projectId, sub: uid, sourceProjectId: 'sahmt-17a16', moduleStation: station,
        firebase: {sign_in_provider: 'custom'}, moduleLeaseExpiresAt: Math.floor(clock / 1000) + 300, ...claimsOverride
      }})};
      targetAuth.currentUser = user; return {user};
    },
    signOut: async auth => {calls.signOut++; auth.currentUser = null;},
    now: () => clock, setTimer: (callback, delay) => {const id = Symbol(); timers.set(id, {callback, delay}); return id;},
    clearTimer: id => timers.delete(id)
  });
  return {session, recoveries, calls, timers, faAuth, targetAuth, source,
    advance: milliseconds => {clock += milliseconds;},
    changeSource: user => {faAuth.currentUser = user; listener?.(user);}};
}

test('module sessions reuse only an unexpired lease for the exact FA user and renew before expiry', async () => {
  const f = fixture();
  assert.equal((await f.session.ensure('alice')).uid, 'alice');
  assert.equal((await f.session.ensure('alice')).uid, 'alice');
  assert.equal(f.calls.exchange, 1);
  assert.equal(f.timers.size, 0);
  f.session.retainLiveRead('alice');
  assert.equal(f.timers.size, 1);
  const renewal = [...f.timers.values()].find(timer => timer.delay === 240000);
  assert.ok(renewal);
  f.advance(240000); await renewal.callback();
  assert.equal(f.calls.exchange, 2);
  await f.session.dispose();
  assert.equal(f.targetAuth.currentUser, null);
});

test('FJ keeps its valid lease through a temporary renewal failure and retries automatically', async () => {
  const f = fixture({exchangeError: attempt => {
    if (attempt === 2) throw {code: 'MODULE_SESSION_UNAVAILABLE'};
  }});
  const user = await f.session.ensure('alice');
  f.session.retainLiveRead('alice');
  f.advance(240000);
  await [...f.timers.values()].find(timer => timer.delay === 240000).callback();
  assert.equal(f.targetAuth.currentUser, user);
  assert.equal(f.calls.signOut, 0);
  assert.equal(await f.session.ensure('alice'), user);
  const retry = [...f.timers.values()].find(timer => timer.delay === 5000);
  assert.ok(retry);
  f.advance(5000);
  await retry.callback();
  assert.equal(f.calls.exchange, 3);
  assert.equal(f.targetAuth.currentUser.uid, 'alice');
  await f.session.dispose();
});

test('FJ immediately clears its valid lease if renewal is refused', async () => {
  const f = fixture({exchangeError: attempt => {
    if (attempt === 2) throw {code: 'MODULE_ACCESS_DENIED'};
  }});
  await f.session.ensure('alice');
  f.session.retainLiveRead('alice');
  f.advance(240000);
  await [...f.timers.values()].find(timer => timer.delay === 240000).callback();
  assert.equal(f.targetAuth.currentUser, null);
  assert.equal(f.timers.size, 0);
  await f.session.dispose();
});

test('FH sessions preserve the central UID and refuse other module or expired leases',async()=>{
  const f=fixture({station:'FH'});assert.equal((await f.session.ensure('alice')).uid,'alice');f.changeSource(null);await assert.rejects(f.session.ensure('alice'),/MODULE_SOURCE_SESSION_REQUIRED/);await f.session.dispose();assert.equal(f.targetAuth.currentUser,null);
  for(const claimsOverride of [{aud:'sahmt-17a16'},{moduleStation:'FI'},{moduleLeaseExpiresAt:1}]){
    const denied=fixture({station:'FH',claimsOverride});await assert.rejects(denied.session.ensure('alice'),/MODULE_SESSION_INVALID/);assert.equal(denied.targetAuth.currentUser,null);await denied.session.dispose();
  }
});

test('FA signout clears the module session and rejects reuse', async () => {
  const f = fixture(); await f.session.ensure('alice'); f.changeSource(null);
  await assert.rejects(f.session.ensure('alice'), /MODULE_SOURCE_SESSION_REQUIRED/);
  await f.session.dispose();
  assert.equal(f.targetAuth.currentUser, null);
  assert.equal(f.timers.size, 0);
});

test('a late custom signin cannot survive a source switch or erase the newer module session', async () => {
  let release; const f = fixture({signInDelay: new Promise(resolve => {release = resolve;})});
  const old = f.session.ensure('alice');
  for (let tries = 0; tries < 30 && !f.calls.signIn; tries++) await Promise.resolve();
  assert.equal(f.calls.signIn, 1);
  f.changeSource(f.source('bob'));
  const next = f.session.ensure('bob');
  release();
  await assert.rejects(old, /MODULE_SOURCE_SESSION_CHANGED/);
  assert.equal((await next).uid, 'bob');
  assert.equal(f.targetAuth.currentUser.uid, 'bob');
  await f.session.dispose();
});

test('exchange errors reveal no provider body and never sign into a destination', async () => {
  const f = fixture({exchangeError: true});
  await assert.rejects(f.session.ensure('alice'), error => error.code === 'MODULE_SESSION_UNAVAILABLE' && !error.message.includes('provider'));
  assert.equal(f.calls.signIn, 0);
  await f.session.dispose();
});

test('a timed-out SDK signin completes its cleanup before a new FA account enters the module', async () => {
  let release; const f = fixture({signInDelay: new Promise(resolve => {release = resolve;})});
  const old = f.session.ensure('alice');
  const rejected = assert.rejects(old, /MODULE_SESSION_TIMEOUT/);
  for (let tries = 0; tries < 30 && !f.calls.signIn; tries++) await Promise.resolve();
  assert.equal(f.calls.signIn, 1);
  [...f.timers.values()].find(timer => timer.delay === 20000).callback(); await rejected;
  f.changeSource(f.source('bob')); const next = f.session.ensure('bob'); release();
  assert.equal((await next).uid, 'bob'); assert.equal(f.targetAuth.currentUser.uid, 'bob');
  await f.session.dispose();
});

test('wrong module, UID or lease claims cannot establish a destination session', async () => {
  for (const claimsOverride of [{moduleStation: 'FI'}, {sub: 'other'}, {moduleLeaseExpiresAt: 1},
    {moduleLeaseExpiresAt: 1900000000}, {firebase: {sign_in_provider: 'google.com'}}]) {
    const f = fixture({claimsOverride});
    await assert.rejects(f.session.ensure('alice'), /MODULE_SESSION_INVALID/);
    assert.equal(f.targetAuth.currentUser, null); await f.session.dispose();
  }
});

test('returning to Home cancels renewal and reentry requires a fresh exchange',async()=>{
 const f=fixture();await f.session.ensure('alice');
 f.session.retainLiveRead('alice');
 const lateRenewal=[...f.timers.values()].find(t=>t.delay===240000);
 await f.session.setActive(false);
 assert.equal(f.timers.size,0);assert.equal(f.targetAuth.currentUser,null);
 await lateRenewal.callback();assert.equal(f.calls.exchange,1);
 await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
 await f.session.setActive(true);await f.session.ensure('alice');
 assert.equal(f.calls.exchange,2);await f.session.dispose();
});

test('Home during a pending signin cannot erase a rapidly reopened session',async()=>{
 let release;const f=fixture({signInDelay:new Promise(r=>release=r)});
 const old=f.session.ensure('alice');const rejected=assert.rejects(old,/MODULE_SOURCE_SESSION_CHANGED/);
 for(let i=0;i<30&&!f.calls.signIn;i++)await Promise.resolve();
 const pause=f.session.setActive(false);void f.session.setActive(true);
 const next=f.session.ensure('alice');release();
 await rejected;await pause;assert.equal((await next).uid,'alice');
 assert.equal(f.calls.exchange,2);assert.equal(f.targetAuth.currentUser.uid,'alice');await f.session.dispose();
});

test('route subscription prevents Home exchanges and reopening stays lazy until explicitly requested',async()=>{
 const f=fixture();let route='home',listener,removed=0;
 const stop=bindOperationalSessionRoute({station:'FJ',session:f.session,readRoute:()=>route,
  subscribe:callback=>{listener=callback;return()=>removed++;}});
 await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
 assert.equal(f.calls.exchange,0);
 route='schedule';listener();assert.equal(f.calls.exchange,0);
 await f.session.ensure('alice');assert.equal(f.calls.exchange,1);
 route='home';listener();assert.equal(f.session.isActive(),false);
 assert.equal([...f.timers.values()].some(t=>t.delay===240000),false);
 await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
 route='events';listener();assert.equal(f.calls.exchange,1);
 await f.session.ensure('alice');assert.equal(f.calls.exchange,2);
 stop();assert.equal(removed,1);await f.session.dispose();
});

test('shared schedule dependencies survive direct navigation but unrelated sessions stop renewing',async()=>{
 for(const station of ['FJ']){
  const f=fixture({station});let route='schedule',update;
  const stop=bindOperationalSessionRoute({station,session:f.session,readRoute:()=>route,subscribe:fn=>{update=fn;return()=>{};}});
  await f.session.ensure('alice');f.session.retainLiveRead('alice');const timer=[...f.timers.values()].find(t=>t.delay===240000);
  route='events';update();await f.session.ensure('alice');assert.equal(f.calls.exchange,1);
  route='checklist';update();await f.session.ensure('alice');assert.equal(f.calls.exchange,1);
  route='qmentum';update();await timer.callback();
  await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.calls.exchange,1);assert.equal(f.timers.size,0);
  route='schedule';update();await f.session.ensure('alice');assert.equal(f.calls.exchange,2);
  stop();await f.session.dispose();
 }
});

test('FH and FG are suspended outside their own consumers including direct cross-module navigation',async()=>{
 for(const [station,first,shared,unrelated] of [['FH','labels','admin','events'],['FG','checklist','fg-performance','labels']]){
  const f=fixture({station});let route=first,update;
  const stop=bindOperationalSessionRoute({station,session:f.session,readRoute:()=>route,subscribe:fn=>{update=fn;return()=>{};}});
  await f.session.ensure('alice');route=shared;update();await f.session.ensure('alice');assert.equal(f.calls.exchange,1);
  route=unrelated;update();await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.timers.size,0);assert.equal(f.calls.exchange,1);
  route=first;update();assert.equal(f.calls.exchange,1);await f.session.ensure('alice');assert.equal(f.calls.exchange,2);
  stop();await f.session.dispose();
 }
});

test('unknown routes and stations cannot keep a session active',async()=>{
 for(const [station,route] of [['FJ','unknown'],['FJ','year-end-schedule'],['FI','people'],['FI','communications'],['FH','offline'],['FG','management-hub'],['FB','schedule'],['toString','schedule']]){
  const f=fixture();const stop=bindOperationalSessionRoute({station,session:f.session,readRoute:()=>route,subscribe:()=>()=>{}});
  await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.calls.exchange,0);stop();await f.session.dispose();
 }
});

test('direct route change invalidates a delayed signin before reentry in a shared consumer',async()=>{
 let release,route='schedule',update;
 const f=fixture({signInDelay:new Promise(r=>release=r)});
 const stop=bindOperationalSessionRoute({station:'FJ',session:f.session,readRoute:()=>route,subscribe:fn=>{update=fn;return()=>{};}});
 const old=f.session.ensure('alice');const rejected=assert.rejects(old,/MODULE_SOURCE_SESSION_CHANGED/);
 for(let i=0;i<30&&!f.calls.signIn;i++)await Promise.resolve();
 route='labels';update();route='events';update();const next=f.session.ensure('alice');release();
 await rejected;assert.equal((await next).uid,'alice');assert.equal(f.targetAuth.currentUser.uid,'alice');
 assert.equal(f.calls.exchange,2);stop();await f.session.dispose();
});

test('a canceled renewal already queued before route departure cannot refresh the reopened session',async()=>{
 const f=fixture();await f.session.ensure('alice');
 f.session.retainLiveRead('alice');
 const stale=[...f.timers.values()].find(t=>t.delay===240000);
 await f.session.setActive(false);await f.session.setActive(true);await f.session.ensure('alice');
 assert.equal(f.calls.exchange,2);await stale.callback();assert.equal(f.calls.exchange,2);
 await f.session.dispose();
});

test('Pessoas uses only FJ and leaving for Home stops its renewal',async()=>{
 for(const station of ['FI','FJ','FH','FG']){
  const f=fixture({station});let route='people',update;
  const stop=bindOperationalSessionRoute({station,session:f.session,readRoute:()=>route,subscribe:fn=>{update=fn;return()=>{};}});
  if(station==='FJ')await f.session.ensure('alice');else await assert.rejects(f.session.ensure('alice'),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.calls.exchange,station==='FJ'?1:0);
  route='home';update();assert.equal(f.session.isActive(),false);assert.equal([...f.timers.values()].some(t=>t.delay===240000),false);
  stop();await f.session.dispose();
 }
});


function accessBoundary(f,readRoute){
 const file=readFileSync(new URL('../src/operational-module-firebase.js',import.meta.url),'utf8');
 let code=file.slice(file.indexOf('function assertOperationalSessionRoute'),file.indexOf('export async function disposeOperationalModuleSessions'));
 code=code.replaceAll('export async function','async function').replaceAll("await import('firebase/firestore')",'fakeSdk').replaceAll("await import('firebase/firestore/lite')",'fakeSdk');
 const instance={session:f.session,faAuth:f.faAuth,auth:f.targetAuth,app:{projectId:'sahmt-escala-fj'}};
 const context=vm.createContext({operationalModuleEnabled:()=>true,getInstance:async()=>instance,currentRoute:readRoute,synchronizeOperationalSessionRoute,
  assertStationReadable(){},fakeSdk:{getFirestore:app=>app}});
 vm.runInContext(code,context);return context;
}

test('cached FJ database access recovers after a route change with no hashchange notification',async()=>{
 const f=fixture();let route='home';
 const stop=bindOperationalSessionRoute({station:'FJ',session:f.session,readRoute:()=>route,subscribe:()=>()=>{}});
 const access=accessBoundary(f,()=>route);assert.equal(f.session.isActive(),false);
 route='schedule';
 try{assert.equal((await access.getOperationalModuleDatabase('FJ','alice')).projectId,'sahmt-escala-fj');assert.equal(f.calls.exchange,1);}
 finally{stop();await f.session.dispose();}
});

test('cached FJ token access recovers on reentry and still rejects Home without navigation notifications',async()=>{
 const f=fixture();let route='schedule';const access=accessBoundary(f,()=>route);
 await f.session.ensure('alice');await f.session.setActive(false);
 try{
  assert.equal(await access.getOperationalModuleIdToken('FJ','alice'),'synthetic-module-proof');assert.equal(f.calls.exchange,2);
  route='home';await assert.rejects(access.getOperationalModuleDatabase('FJ','alice'),/MODULE_SESSION_INACTIVE/);
  await assert.rejects(access.getOperationalModuleIdToken('FJ','alice'),/MODULE_SESSION_INACTIVE/);assert.equal(f.calls.exchange,2);
 }finally{await f.session.dispose();}
});


test('silent departure while a module login is pending cannot return its database',async()=>{
 let release,route='schedule';const f=fixture({signInDelay:new Promise(r=>release=r)}),access=accessBoundary(f,()=>route);
 const reading=access.getOperationalModuleDatabase('FJ','alice');const rejected=assert.rejects(reading,/MODULE_SESSION_INACTIVE/);
 for(let i=0;i<40&&!f.calls.signIn;i++)await Promise.resolve();assert.equal(f.calls.signIn,1);
 route='home';release();await rejected;assert.equal(f.session.isActive(),false);await f.session.dispose();
});

test('route synchronization also recovers FH and FG without starting unrelated module sessions',async()=>{
 for(const [station,route]of [['FH','labels'],['FG','checklist']]){
  const f=fixture({station});await f.session.setActive(false);
  const access=accessBoundary(f,()=>route);
  try{assert.ok(await access.getOperationalModuleDatabase(station,'alice'));assert.equal(f.calls.exchange,1);}
  finally{await f.session.dispose();}
 }
});

test('FJ requests recovery once per visit even after access checks and lease renewal', async()=>{
  const f=fixture();
  await f.session.ensure('alice');
  await f.session.ensure('alice',{recoverFj:true});
  f.session.retainLiveRead('alice');
  const renewal=[...f.timers.values()].find(timer=>timer.delay===240000);
  f.advance(240000);
  await renewal.callback();
  await f.session.ensure('alice',{recoverFj:true});
  assert.deepEqual(f.recoveries,[false,true,false]);
  await f.session.setActive(false);
  await f.session.setActive(true);
  await f.session.ensure('alice',{recoverFj:true});
  assert.deepEqual(f.recoveries,[false,true,false,true]);
});

test('FH does not renew an idle lease, but retains it for each active report',async()=>{
 const f=fixture({station:'FH'}),access=accessBoundary(f,()=> 'labels');
 const read=opts=>access.getOperationalModuleDatabase('FH','alice',opts);
 const timers=()=>[...f.timers.values()].filter(t=>t.delay===240000);
 try{
  await read();assert.equal(timers().length,0);
  const releases=[];
  for(let i=0;i<2;i++)await read({realtime:true,onLabelReport:stop=>releases.push(stop)});
  assert.equal(timers().length,1);assert.equal(f.calls.exchange,1);
  releases[0]();releases[0]();assert.equal(timers().length,1);
  const first=timers()[0];f.advance(240000);await first.callback();
  assert.equal(f.calls.exchange,2);assert.equal(timers().length,1);
  const last=timers()[0];releases[1]();assert.equal(timers().length,0);
  await last.callback();assert.equal(f.calls.exchange,2);
  f.advance(300001);await read();assert.equal(f.calls.exchange,3);assert.equal(timers().length,0);
 }finally{await f.session.dispose();}
});

test('Pessoas opens the FH lease only on permission requests, never on entry or for reports',async()=>{
 const f=fixture({station:'FH'});let route='people';
 const access=accessBoundary(f,()=>route);
 try{
  const read=opts=>access.getOperationalModuleDatabase('FH','alice',opts);
  await assert.rejects(read(),/MODULE_SESSION_INACTIVE/);
  await assert.rejects(read({permissionPanel:true,realtime:true}),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.calls.exchange,0);
  await read({permissionPanel:true});assert.equal(f.calls.exchange,1);assert.equal(f.timers.size,0);
  route='home';await assert.rejects(read({permissionPanel:true}),/MODULE_SESSION_INACTIVE/);
  assert.equal(f.calls.exchange,1);
 }finally{await f.session.dispose();}
});

test('FJ obtains a new lease only on use and only live listeners share a timer',async()=>{
 for(const route of ['events','schedule','absence-score-review','schedule-score-rules','people','checklist','admin']){
  const f=fixture(),access=accessBoundary(f,()=>route);
  const read=options=>access.getOperationalModuleDatabase('FJ','alice',options);
  try{
   await read({realtime:true});
   assert.equal(f.timers.size,0);
   f.advance(3600000);
   await read();
   assert.deepEqual(f.recoveries,[['events','schedule','absence-score-review'].includes(route),false]);
   assert.equal(f.timers.size,0);
   if(!['events','checklist'].includes(route))continue;
   const releases=[];
   for(let i=0;i<2;i++)await read({realtime:true,onFjListener:release=>releases.push(release)});
   assert.equal(f.timers.size,1);
   releases[0]();releases[0]();assert.equal(f.timers.size,1);
   const last=[...f.timers.values()][0];
   releases[1]();assert.equal(f.timers.size,0);
   await last.callback();assert.equal(f.calls.exchange,2);
  }finally{await f.session.dispose();}
 }
});

test('Checklist releases the FJ lease on stop or subscription failure without recovering events',async()=>{
 const f=fixture(),access=accessBoundary(f,()=> 'checklist');
 try{
  let stops=0;
  const stop=await access.watchFjSchedule('alice',null,db=>{
   assert.equal(db.projectId,'sahmt-escala-fj');
   return ()=>{stops++;};
  });
  assert.equal(f.timers.size,1);
  stop();assert.equal(stops,1);assert.equal(f.timers.size,0);
  await assert.rejects(access.watchFjSchedule('alice',null,()=>{throw Error('denied');}),/denied/);
  assert.equal(f.timers.size,0);assert.deepEqual(f.recoveries,[false]);
 }finally{await f.session.dispose();}
});
