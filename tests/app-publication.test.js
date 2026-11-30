import test from 'node:test';
import assert from 'node:assert/strict';
import {planAppPublication,prepareAppPublication,assertAppPublicationCurrent,validateAppPublication} from '../scripts/lib/app-publication.js';
import {build} from 'esbuild';
import {APP_VERSION} from '../src/app-version.js';
const old='8ca87a6e2382bf26ad15c6ca1e0b334cd25e378d',next='a'.repeat(40),release=1793453478943;
const legacy={schema:1,appVersion:'V3.4',targets:{FA:release,FB:release}};
const metadata={...legacy,appVersion:'V2.72',sourceRevision:old};
const input={metadata,deployedRevision:old,sourceRevision:next,comparison:'ahead',now:release+100};

test('the next publication starts at V3.6 and retries keep the published version',()=>{
 assert.deepEqual(planAppPublication(input),{schema:1,appVersion:'V3.6',sourceRevision:next,release:release+100});
 for(const appVersion of ['V2.72','V3.4','V3.5'])assert.equal(planAppPublication({...input,metadata:{...metadata,appVersion}}).appVersion,'V3.6');
 assert.equal(planAppPublication({...input,metadata:legacy}).appVersion,'V3.6');
 assert.deepEqual(planAppPublication({...input,metadata:{...metadata,appVersion:'V3.6'},sourceRevision:old,comparison:'identical'}),{schema:1,appVersion:'V3.6',sourceRevision:old,release});
 assert.throws(()=>planAppPublication({...input,now:release-1}),/PUBLICATION_TIME_INVALID/);
 assert.throws(()=>validateAppPublication({...planAppPublication(input),appVersion:'V3.4'}),/VERSION_NOT_APPROVED/);
});

test('successive releases advance the version once even beyond V3.9',()=>{
 let state={...metadata,appVersion:'V3.5'},deployedRevision=old;
 for(const [index,character]of ['a','b','c','d','e'].entries()){
  const now=release+(index+1)*1000,sourceRevision=character.repeat(40);
  const plan=planAppPublication({metadata:state,deployedRevision,sourceRevision,comparison:'ahead',now});
  assert.equal(plan.appVersion,'V3.'+(6+index));assert.equal(plan.release,now);
  state={schema:1,appVersion:plan.appVersion,sourceRevision,targets:{FA:now,FB:now}};deployedRevision=sourceRevision;
 }
});

test('stale, unproven or diverged publication state never assigns a new version',()=>{
 for(const change of [{deployedRevision:next},{comparison:'behind'},{comparison:'diverged'},{metadata:{...legacy,appVersion:'V2.3'}},{metadata:{...metadata,targets:{FA:release,FB:release-1}}},{metadata:{...metadata,appVersion:'bad'}},{sourceRevision:'not-a-sha'}])assert.throws(()=>planAppPublication({...input,...change}));
});

function remote({meta=metadata,compare='ahead',failedFirst=false,deployed=old}={}){
 const calls=[];return {calls,fetchImpl:async(url,options)=>{
  const u=new URL(url);calls.push({url,options});
  if(u.pathname.endsWith('/deployments'))return Response.json([...(failedFirst?[{id:3,sha:'b'.repeat(40),environment:'github-pages'}]:[]),{id:2,sha:deployed,environment:'github-pages'}]);
  if(u.pathname.endsWith('/3/statuses'))return Response.json([{state:'failure'}]);
  if(u.pathname.endsWith('/2/statuses'))return Response.json([{state:'success'}]);
  if(u.pathname.includes('/compare/'))return Response.json({status:compare});
  if(u.pathname.endsWith('/tools/app-release.json')){assert.equal(options.headers.Authorization,undefined);return Response.json(meta);}
  assert.fail('Unexpected URL '+url);
 }};
}

test('only successful deployments count; preparation is read-only and fixed to the app repository',async()=>{
 const fixture=remote({failedFirst:true});const plan=await prepareAppPublication({sourceRevision:next,repository:'anestesiahmtforms/SAHMT-V2.0.github.io',token:'fixture-token',fetchImpl:fixture.fetchImpl,now:release+100});
 assert.equal(plan.appVersion,'V3.6');assert.ok(fixture.calls.every(call=>!call.options.method||call.options.method==='GET'));
 assert.ok(fixture.calls.filter(call=>new URL(call.url).hostname==='api.github.com').every(call=>call.options.headers.Authorization==='Bearer fixture-token'));
 await assert.rejects(prepareAppPublication({sourceRevision:next,repository:'other/repo',fetchImpl:()=>assert.fail('foreign repository')}));
});

test('preparation fails closed on mismatched CDN metadata and unavailable source state',async()=>{
 const stale=remote({meta:{...metadata,sourceRevision:next}});
 await assert.rejects(prepareAppPublication({sourceRevision:next,repository:'anestesiahmtforms/SAHMT-V2.0.github.io',fetchImpl:stale.fetchImpl,now:release+100}),/PUBLICATION/);
 await assert.rejects(prepareAppPublication({sourceRevision:next,repository:'anestesiahmtforms/SAHMT-V2.0.github.io',fetchImpl:async()=>new Response('{}',{status:503}),now:release+100}),/PUBLICATION/);
});

test('a build override cannot change the approved label or actual device receipts',async()=>{
 const result=await build({stdin:{contents:"export {APP_VERSION} from './src/app-version.js';export {createTargetedAppUpdates} from './src/app-updates-targeted.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',define:{'import.meta.env':JSON.stringify({VITE_APP_VERSION:'V9.99',VITE_APP_RELEASE:'123'})}});
 const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64')),records=[];
 assert.equal(module.APP_VERSION,'V3.5');
 const controller=module.createTargetedAppUpdates({target:'FA',release:123,deviceId:'fixture',platform:'Android',displayMode:'standalone',record:value=>records.push(value),enforce:()=>{}});
 controller.setSession({status:'signed-in',user:{uid:'fixture'},profile:{uid:'fixture'},offline:false});await new Promise(setImmediate);
 assert.equal(records[0].appVersion,APP_VERSION);assert.equal(records[0].loadedRelease,123);
});

test('approved build version is embedded in both the badge and the device receipt',async()=>{
 const result=await build({stdin:{contents:"export {PUBLISHED_APP_VERSION} from './src/app-version.js';export {createTargetedAppUpdates} from './src/app-updates-targeted.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',define:{__SAHMT_PUBLISHED_APP_VERSION__:JSON.stringify('V3.6'),'import.meta.env':JSON.stringify({VITE_APP_VERSION:'V9.99'})}});
 const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64')),records=[];
 const controller=module.createTargetedAppUpdates({target:'FA',release:123,deviceId:'fixture',platform:'Android',displayMode:'standalone',record:value=>records.push(value),enforce:()=>{}});
 controller.setSession({status:'signed-in',user:{uid:'fixture'},profile:{uid:'fixture'},offline:false});await new Promise(setImmediate);
 assert.equal(module.PUBLISHED_APP_VERSION,'V3.6');assert.equal(records[0].appVersion,'V3.6');assert.equal(records[0].loadedRelease,123);
});

test('maintenance recovery requires a 404 and the exact previously verified successful deployment',async()=>{
 const baseline='9fdde44fab69ba74a113bf9b564fc86298ac88f4';
 const options={sourceRevision:next,repository:'anestesiahmtforms/SAHMT-V2.0.github.io',now:1794000000000};
 const fixture=(deployed,status)=>{const original=remote({deployed}).fetchImpl;return (url,init)=>new URL(url).pathname.endsWith('/tools/app-release.json')?Promise.resolve(new Response('{}',{status})):original(url,init);};
 const plan=await prepareAppPublication({...options,fetchImpl:fixture(baseline,404)});
 assert.equal(plan.appVersion,'V3.6');assert.equal(plan.release,options.now);
 await assert.rejects(prepareAppPublication({...options,fetchImpl:fixture(old,404)}),/SOURCE_HTTP_404/);
 await assert.rejects(prepareAppPublication({...options,fetchImpl:fixture(baseline,503)}),/SOURCE_HTTP_503/);
 const live=remote({deployed:baseline,meta:{schema:1,sourceRevision:baseline,appVersion:'V2.45',targets:{FA:1793900000000,FB:1793900000000}}});
 assert.equal((await prepareAppPublication({...options,fetchImpl:live.fetchImpl})).appVersion,'V3.6');
});

test('a deploy-only retry cannot publish an obsolete artifact after another revision has advanced production',async()=>{
 const plan=planAppPublication(input),options={repository:'anestesiahmtforms/SAHMT-V2.0.github.io'};
 await assert.doesNotReject(assertAppPublicationCurrent({...options,plan,fetchImpl:remote().fetchImpl}));
 const published={schema:1,sourceRevision:next,appVersion:plan.appVersion,targets:{FA:plan.release,FB:plan.release}};
 await assert.doesNotReject(assertAppPublicationCurrent({...options,plan,fetchImpl:remote({meta:published,deployed:next}).fetchImpl}));
 const other='b'.repeat(40),newer={...published,sourceRevision:other};
 await assert.rejects(assertAppPublicationCurrent({...options,plan,fetchImpl:remote({meta:newer,deployed:other,compare:'behind'}).fetchImpl}),/PUBLICATION/);
 await assert.rejects(assertAppPublicationCurrent({...options,plan,fetchImpl:remote({meta:newer,deployed:other,compare:'ahead'}).fetchImpl}),/PUBLICATION/);
});
