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
