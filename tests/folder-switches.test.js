import test from 'node:test';
import assert from 'node:assert/strict';
import {createFolderSwitches,obligationFolder} from '../src/folder-switches.js';
import {operationalFolders,operationalFolderAllowed,functionalFolderAllowed} from '../src/operational-folders.js';

function setup(){
 const user={uid:'test',email:'test@example.test',emailVerified:true};
 const session={status:'signed-in',user,profile:{...user,active:true,access:true,role:'administrador_app'}};
 const fa={schemaVersion:1,revision:2,disabled:['consultas/enquetes']};
 const fk={schemaVersion:1,revision:7,disabled:['funcional/biosseguranca']};
 const changes=[],notices=[];
 const state=id=>(id.startsWith('funcional')?functionalFolderAllowed(fk,id):operationalFolderAllowed(fa,id))?'active':'inactive';
 const controls=createFolderSwitches({session:()=>session,state,policy:()=>fa,functionalPolicy:()=>fk,
  notify:text=>notices.push(text),publish:async({functional,data})=>{changes.push({functional,data});}});
 const click=(folderSwitch,revision='2',command)=>controls.change({dataset:{folderSwitch,revision,state:state(folderSwitch),folderCommand:command},setAttribute(){},removeAttribute(){}});
 return {controls,click,session,fa,fk,changes,notices};
}

test('Controles exclusivos da administração, sem interruptores nas duas Centrais',async()=>{
 const {session,controls,click,changes}=setup();
 for(const id of Object.keys(operationalFolders)){
  if(id!=='comunicacao')assert.match(controls.toggle(id),/role="switch"/,id);
 }
 for(const id of ['comunicacao','fi-control','desconhecida']){
  assert.equal(controls.toggle(id),'');
  await click(id);
 }
 session.accountMode='team';
 assert.equal(controls.toggle('gestao'),'');
 assert.equal(controls.card('consultas/cadastro-profissional','Cadastro'),'');
 await click('gestao');
 session.accountMode='administrator';
 session.user.emailVerified=false;
 await click('gestao');
 assert.deepEqual(changes,[]);
});

test('Desativar e reativar altera somente disponibilidade, usando a revisão da origem',async()=>{
 const {controls,click,changes,fa,notices}=setup();
 const child='funcional/biosseguranca/manual';
 assert.equal(controls.automatic(child),false);
 assert.match(controls.card(child,'Manual'),/Manual.*aria-checked="false"/);
 await click(child,'7');
 await click('indicadores/satisfacao-cliente');
 await click('gestao','1');
 assert.equal(notices.length,1);
 fa.pending=true;
 await click('gestao');
 await click('gestao','2','resume');
 assert.deepEqual(changes,[
  {functional:true,data:{id:child,enabled:true,revision:7}},
  {functional:false,data:{id:'indicadores/satisfacao-cliente',enabled:false,revision:2}},
  {functional:false,data:{revision:2,resume:true}}
 ]);
});

test('Convocação segue o estado da pasta de origem, mesmo para um administrador',()=>{
 const {controls}=setup();
 for(const id of ['professional','epidemiological','stress','climate','vaccination']){
  assert.equal(controls.automatic(obligationFolder({kind:'SURVEY',id})),false);
 }
 assert.equal(obligationFolder({kind:'TRAINING'}),'gestao/area-gestao-de-documentos');
 assert.equal(obligationFolder({kind:'SURVEY',id:'functional-self-evaluation'}),'gestao/area-gestao-de-pessoas/avaliacao');
});

test('Análises de Ocorrências têm controle separado dos registros e respeitam o perfil Efetivos',async()=>{
 const {controls,fa,session,click,changes}=setup();
 const id='registros/ocorrencias/analises';
 assert.match(controls.card(id,'Análises'),/Desativar Análises de Ocorrências/);
 await click(id);
 assert.deepEqual(changes[0].data,{id,revision:2,enabled:false});
 fa.disabled.push(id);
 assert.match(controls.card(id,'Análises'),/Ativar Análises de Ocorrências/);
 assert.equal(controls.automatic(id),false);
 session.accountMode='team';
 assert.equal(controls.card(id,'Análises'),'');
 assert.equal(controls.automatic('registros/ocorrencias'),true);
 fa.disabled=[];
 assert.equal(controls.card(id,'Análises'),'Análises');
});
