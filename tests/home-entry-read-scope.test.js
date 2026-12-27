import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const homeTemplate=source.slice(source.indexOf('function shellView()'),source.indexOf('async function loadHome()'));
const routeRenderer=source.slice(source.indexOf('async function render()'),source.indexOf('function renderOnlineGate()'));
test('Home gates FF notices by profile and only activates the year-end schedule on its route',()=>{
 assert.ok(homeTemplate.length>0);
 assert.ok(routeRenderer.length>0);
 assert.doesNotMatch(homeTemplate,/Central de Comunicação/);
 const gate="communicationFeatureEnabled&&session.status==='signed-in'&&profile.active===true&&profile.access===true";
 for(const target of ['data-route="communications"','data-comm-home-notices']){
  const lines=homeTemplate.split('\n').filter(line=>line.includes(target));
  assert.equal(lines.length,1,target);
  assert.ok(lines[0].includes(gate+' ?'),target);
 }
 assert.doesNotMatch(homeTemplate,/data-route="year-end-schedule"/);
 assert.doesNotMatch(homeTemplate,/data-comm-home-banners|INBOX|mountCommunicationHomeBanners/);
 const start=routeRenderer.indexOf('if(bannerRoot&&uid&&communicationFeatureEnabled&&session.profile?.active===true&&session.profile?.access===true)');
 const mount=routeRenderer.indexOf('mountCommunicationHomeBanners(bannerRoot');
 assert.ok(start>=0&&mount>start);
 const guarded=routeRenderer.slice(start,mount);
 assert.ok(guarded.includes("currentRoute()==='home'")&&guarded.includes('session.user?.uid===uid'));
 assert.ok(guarded.includes('if(!isCurrent())return'));
 assert.doesNotMatch(source,/preloadOperationalDataWhenIdle/);
 assert.doesNotMatch(source,/preloadOperationalDataWhenIdle\(next\.user\)/);
 assert.doesNotMatch(source,/yearEndStartup\.setSession\(next\)/);
 assert.ok(routeRenderer.includes("const yearEndActive=requestedRoute==='year-end-schedule'&&"));
 assert.ok(routeRenderer.includes("folderSwitches.automatic('consultas/escala-final-de-ano')"));
 assert.ok(routeRenderer.includes('if(!authLimited&&yearEndActive)yearEndStartup.setSession(session)'));
});
