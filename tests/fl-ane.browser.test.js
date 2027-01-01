import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
test('ANE mostra o relatório somente à administração, sem depender de FL para abrir',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
 try{
  const bundle=await build({entryPoints:['src/luna.js'],bundle:true,format:'iife',globalName:'ANE',write:false,
   plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^\.\/firebase-auth\.js$/},()=>({path:'auth',namespace:'fixture'}));
    b.onResolve({filter:/^\.\/firebase-app\.js$/},()=>({path:'app',namespace:'fixture'}));
    b.onResolve({filter:/^firebase\/app-check$/},()=>({path:'check',namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const auth={currentUser:{uid:'test',getIdToken:async()=>'test'}},appCheckReady=Promise.resolve({}),getToken=async()=>({token:'test'});"}));
   }}]});
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:720}});
   page.setDefaultTimeout(4500);
   let calls=0;
   await page.route('**/admin/report*',route=>{
    calls++;
    return route.fulfill({json:{at:Date.now(),google:{at:Date.now(),source:'Google local',events:[],dates:Array(7).fill('2027-01-01'),rows:[...'ABCDEFGHIJK'].map(c=>({alias:'F'+c,points:[0,null,12,5,1,2,3],mean:4}))},links:{date:'2027-01-01',rows:{FA:{cloud:{total:52,interrupted:2,percent:3.8}},FC:{state:'pending'}},remote:{at:Date.now(),source:'CODEX',total:14,failed:[]}},ffDaily:{date:'2027-01-01',reads:1200,cloud:{total:100,interrupted:10,percent:10},app:{aborted:2,network:1,total:50,percent:6}},rows:[...'ABCDEFGHIJK'].map(c=>({alias:'F'+c,official:c==='D'?null:{reads:34680,end:Date.now()},partial:{docs:12,calls:36,shared:4,errors:0,quota:0},level:2,forecast:51000}))}});
   });
   await page.setContent('<div class="home-welcome__copy"></div>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   for(const admin of [false,true]){
    await page.evaluate(admin=>{window.stopAne=ANE.mountLuna({uid:'test',mode:'admin',route:'home',active:()=>true,available:()=>true,controls:{admin:()=>admin,toggle:()=>''},request:async()=>({items:[]})});},admin);
    assert.equal(await page.locator('#fl-report').count(),admin?1:0);
    if(admin){
     await page.locator('#mascot').click();assert.equal(calls,0);
     await page.locator('#fl-report').click();
     await page.locator('#fl h3').last().waitFor();
     assert.match(await page.locator('#fl').innerText(),/2 desconexões em 52 chamadas/);
     assert.match(await page.locator('#fl').innerText(),/14 de 14/);
     assert.equal(await page.locator('#fl article').count(),12); assert.equal(await page.locator('#fl .trend').count(),11);
     assert.match(await page.locator('#fl').innerText(),/10 desconexões em 100 chamadas/);
     assert.match(await page.locator('#fl').innerText(),/-15,9 p.p./);
     assert.equal(await page.locator('#fl').evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().right<=innerWidth),true);
     await page.locator('#fl select').selectOption({index:1});
     await page.locator('#fl article').last().waitFor();assert.equal(calls,2);
     await page.getByText('Voltar à ANE').click();
     await page.locator('#fl-report').waitFor();
    }
    await page.evaluate(()=>stopAne());
   }
   await page.close();
  }
 }finally{await browser.close();}
});

