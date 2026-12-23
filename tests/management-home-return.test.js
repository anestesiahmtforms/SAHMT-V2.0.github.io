import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
test('Indicadores Obrigatórios monta a pasta do participante e ignora a sessão anterior',async()=>{
 const start=main.indexOf("  if(route === 'qmentum-team'){");
 const end=main.indexOf("  if(route === 'qmentum'){",start);
 assert.ok(start>0&&end>start);
 const loader=main.slice(start,end).replace(/import\('[^']+'\)/g,'Promise.resolve(services)');
 for(const mode of ['active','changed','failure']){
  const host={isConnected:true,innerHTML:'Carregando'},calls=[];
  const session={user:{uid:'test'},profile:{active:true,access:true},status:'signed-in'};
  const services={
   getIndicatorsAuth:()=>({}),getIndicatorsFirestore:()=>({}),
   async waitForFcModuleSession(root,{sourceUid}){
    calls.push([root,sourceUid]);
    if(mode==='changed')session.user={uid:'different'};
    if(mode==='failure')throw Error('FC_UNAVAILABLE');
    return {};
   },
   createQmentumRepository:({uid})=>({uid}),
   mountTeamAnalysisDirectory(root,{repository}){calls.push([root,repository.uid]);return ()=>{};}
  };
  const context={services,document:{querySelector:id=>id==='#module-content'?host:null},session,
   qmentumTeamEnabled:true,evaluationModuleGeneration:1,currentRoute:()=>'qmentum-team'};
  await vm.runInNewContext("(async function(route){"+loader+"})('qmentum-team')",context);
  assert.deepEqual(calls,mode==='active'?[[host,'test'],[host,'test']]:[[host,'test']]);
  if(mode==='failure')assert.match(host.innerHTML,/Não foi possível carregar/);
  if(mode==='changed')assert.equal(host.innerHTML,'Carregando');
 }
});
const start=main.indexOf("  if (!authLimited && ['qmentum','qmentum-team','fg-performance','fc-performance'].includes(requestedRoute))");
assert.ok(start>=0,'FC module footer lifecycle must be present');
const code=main.slice(start,main.indexOf("  document.querySelector('[data-retry-fh-label-access]')",start));
test('FG performance footer returns to Checklist',()=>{
 const calls=[],events=new Map(),button={textContent:'Home',removeAttribute(){},addEventListener:(name,fn)=>events.set(name,fn)};
 vm.runInNewContext(code,{authLimited:false,requestedRoute:'fg-performance',app:{querySelectorAll:()=>[button]},document:{querySelectorAll:()=>[],querySelector:()=>null},bindProfileRetryControl(){},navigate:(...args)=>calls.push(args)});events.get('click')();assert.equal(calls[0][0],'checklist');
});
test('Governance indicator module footers return to the consolidated Indicators menu',()=>{
 for(const requestedRoute of ['qmentum','qmentum-team','fc-performance']){
  const calls=[],events=new Map(),button={textContent:'Home',removeAttribute(){},addEventListener:(name,fn)=>events.set(name,fn)};
  vm.runInNewContext(code,{authLimited:false,requestedRoute,app:{querySelectorAll:()=>[button]},document:{querySelectorAll:()=>[],querySelector:()=>null},bindProfileRetryControl(){},navigate:(...args)=>calls.push(args)});
  assert.equal(button.textContent,'VOLTAR');events.get('click')();assert.equal(calls[0][0],'management-hub');assert.equal(calls[0][1].panel,'results');
 }
});
test('FB Home navigation targets the main FA entry rather than the Governance dialog',async()=>{
 const source=readFileSync(new URL('../src/router.js',import.meta.url),'utf8'),calls=[];
 const ctx=vm.createContext({deployment:{target:'FB',faBase:'/SAHMT-V2.0.github.io/'},location:{hash:'#/management',assign:url=>calls.push(url)},rememberModuleNavigation(){}});
 vm.runInContext(source.replace(/^import .*;\r?\n/gm,'').replaceAll('export ',''),ctx);await ctx.navigate('home');
 assert.deepEqual(calls,['/SAHMT-V2.0.github.io/#/home']);
});

test('FB Management back targets Governance in FA',async()=>{
 const source=readFileSync(new URL('../src/router.js',import.meta.url),'utf8'),calls=[];
 const ctx=vm.createContext({deployment:{target:'FB',faBase:'/SAHMT-V2.0.github.io/'},location:{hash:'#/management',assign:url=>calls.push(url)},rememberModuleNavigation(){}});
 vm.runInContext(source.replace(/^import .*;\r?\n/gm,'').replaceAll('export ',''),ctx);await ctx.navigate('management-hub');
 assert.deepEqual(calls,['/SAHMT-V2.0.github.io/#/management-hub']);
});
