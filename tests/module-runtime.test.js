import test from 'node:test';
import assert from 'node:assert/strict';
import {createModuleHost} from '../src/module-runtime.js';
import {registerModuleRoutes,currentRoute,navigate} from '../src/router.js';

const route='modulo/biblioteca';
const visit=()=>({status:'signed-in',offline:false,user:{uid:'1',email:'a@example.org',emailVerified:true,providerData:[{providerId:'google.com'}]},
  profile:{uid:'1',email:'a@example.org',active:true,access:true,role:'administrador_app'}});
const entry={id:'biblioteca',enabled:true,access:'admin',title:'Acervo',description:'Guias',placement:'home',actions:['read'],folder:'consultas'};
const host=(opts={},item=entry)=>createModuleHost([item],{target:'FA',folderState:()=>'active',...opts});
const pause=()=>new Promise(resolve=>setImmediate(resolve));
function view(){
 const doc=Object.assign(new EventTarget(),{hidden:false,createElement:()=>({remove(){}})});
 return {ownerDocument:doc,isConnected:true,replaceChildren(){}};
}
test('roteador reserva o prefixo e só aceita entradas cadastradas',async()=>{
 globalThis.location={hash:'#/home'};
 registerModuleRoutes([route,'modulo/../home','modulo/in valido']);
 await navigate(route);assert.equal(currentRoute(),route);
 for (const path of [route+'/outra','modulo/../home','modulo/nao-cadastrado']) {
   location.hash='#/'+path;assert.equal(currentRoute(),'home');
 }
});

test('a mesma autorização controla o cartão e o link direto, inclusive no modo equipe',()=>{
 const h=host();
 assert.equal(h.resolve(route,visit()),entry);
 assert.equal(h.resolve(route,{...visit(),obligationBannerExempt:true}),entry);
 assert.match(h.cards(visit(),String),/Acervo/);
 for (const change of [{status:'auth-limited'},{accountMode:'team'},{offline:true},{activityPreview:true},
  {validatingProfile:true},{user:{...visit().user,emailVerified:false}},{user:{...visit().user,providerData:[]}},
  {profile:{...visit().profile,uid:'wrong'}},{profile:{...visit().profile,access:false}}]) {
  const session={...visit(),...change};
  assert(!h.resolve(route,session));assert.equal(h.cards(session,String),'');
 }
 for (const opts of [{target:'FB'},{folderState:()=>null},{folderState:()=>'inactive'}])assert(!host(opts).resolve(route,visit()));
});

test('um carregamento atrasado não monta após a navegação',async()=>{
 let mounted=0,finish;
 const h=host({},{...entry,load:()=>new Promise(resolve=>{finish=resolve;})});
 const close=h.open(route,view(),visit,()=>true);
 close();finish({mount(){mounted++;}});await pause();assert.equal(mounted,0);
});

test('une requisições idênticas e cancela ao ocultar, sair ou trocar de pessoa',async()=>{
 let context,calls=0,complete,cleaned=0,active=visit();
 const h=host({},{...entry,load:async()=>({mount(panel,ctx){context=ctx;return ()=>cleaned++;}}),
   adapter:async()=>({request(){calls++;return new Promise(resolve=>{complete=resolve;});}})});
 const root=view(),close=h.open(route,root,()=>active,()=>true);
 await pause();assert.equal(calls,0);
 await assert.rejects(context.request('write'),/indisponível/);
 const a=context.request('read'),b=context.request('read');await pause();assert.equal(calls,1);
 complete(4);assert.deepEqual(await Promise.all([a,b]),[4,4]);
 const c=context.request('read');await pause();root.ownerDocument.hidden=true;
 root.ownerDocument.dispatchEvent(new Event('visibilitychange'));complete(3);await assert.rejects(c,{name:'AbortError'});
 root.ownerDocument.hidden=false;active={...active,user:{...active.user,uid:'2'}};
 await assert.rejects(context.request('read'),{name:'AbortError'});
 close();close();assert.equal(cleaned,1);assert(context.signal.aborted);
});

test('Indicadores preservam a consulta aberta em atualizações alheias, mas não com outra rota, conta ou autorização',async()=>{
 const route='modulo/indicadores-pessoas',folder='indicadores/gestao-pessoas';
 const indicator={...entry,id:'indicadores-pessoas',folder,access:'members',actions:['satisfaction.open']};
 let active=visit(),hash='#/'+route,context,finish,cleaned=0;
 const originalHash=hash,states=new Map();
 const h=host({folderState:id=>states.get(id)??'active'},{...indicator,
   load:async()=>({mount(panel,ctx){context=ctx;return ()=>cleaned++;}}),
   adapter:async()=>({request:()=>new Promise(resolve=>{finish=resolve;})})});
 const close=h.open(route,view(),()=>active,()=>hash===originalHash);
 await pause();
 const request=context.request('satisfaction.open',{period:'pessoas-2026-climate'});
 await pause();
 states.set('consultas/escalas','inactive');
 active={...active,profile:{...active.profile,displayName:'Nome atualizado'}};
 assert.equal(close.canPreserveIndicatorView(),true);
 finish({period:'pessoas-2026-climate'});
 assert.deepEqual(await request,{period:'pessoas-2026-climate'});
 hash+="?required=activity-test";
 assert.equal(close.canPreserveIndicatorView(),false);
 hash=originalHash;
 active={...active,accountMode:'team'};
 assert.equal(close.canPreserveIndicatorView(),false);
 active={...visit(),offline:true};
 assert.equal(close.canPreserveIndicatorView(),false);
 active={...visit(),profile:{...visit().profile,active:false}};
 assert.equal(close.canPreserveIndicatorView(),false);
 active=visit();
 states.set(folder+'/stress','inactive');
 assert.equal(close.canPreserveIndicatorView(),false);
 await assert.rejects(context.request('satisfaction.open'),{name:'AbortError'});
 close();assert.equal(cleaned,1);
});

test('Indicadores encerram imediatamente a espera ao ocultar o app, mesmo se o transporte não responder',async t=>{
 const route='modulo/satisfacao-cliente';
 let context,signal,finish,calls=0;
 const h=host({},{...entry,id:'satisfacao-cliente',access:'members',folder:'indicadores/satisfacao-cliente',actions:['satisfaction.open'],
   load:async()=>({mount(panel,ctx){context=ctx;}}),adapter:async()=>({request(a,d,options){
     calls++;signal=options.signal;
     return calls===1?new Promise(resolve=>{finish=resolve;}):Promise.resolve('recuperado');
   }})});
 const root=view(),close=h.open(route,root,visit,()=>true);
 t.after(close);await pause();
 const pending=context.request('satisfaction.open',{period:'2026-1'});
 const rejected=assert.rejects(pending,{name:'AbortError'});
 await pause();root.ownerDocument.hidden=true;
 root.ownerDocument.dispatchEvent(new Event('visibilitychange'));
 await rejected;assert.equal(signal.aborted,true);
 root.ownerDocument.hidden=false;
 assert.equal(await context.request('satisfaction.open',{period:'2026-1'}),'recuperado');
 finish('atrasado');await pause();assert.equal(calls,2);
});

test('Indicadores liberam uma leitura suspensa e permitem nova tentativa sem aceitar a resposta anterior',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const route='modulo/satisfacao-cliente';
 let context,calls=0,finish,signal;
 const h=host({},{...entry,id:'satisfacao-cliente',access:'members',folder:'indicadores/satisfacao-cliente',actions:['satisfaction.open'],
   load:async()=>({mount(panel,ctx){context=ctx;}}),adapter:async()=>({request(a,d,options){
     calls++;signal=options.signal;
     return calls===1?new Promise(resolve=>{finish=resolve;}):Promise.resolve('novo resultado');
   }})});
 const close=h.open(route,view(),visit,()=>true);
 t.after(close);await pause();
 const first=context.request('satisfaction.open',{period:'2026-1'});
 const rejected=assert.rejects(first,{code:'INDICATOR_TIMEOUT'});
 await pause();t.mock.timers.tick(20000);await rejected;
 assert.equal(signal.aborted,true);
 assert.equal(await context.request('satisfaction.open',{period:'2026-1'}),'novo resultado');
 finish('resultado atrasado');await pause();
 assert.equal(calls,2);assert.equal(close.canPreserveIndicatorView(),true);
});
