import test from 'node:test';
import assert from 'node:assert/strict';
import {topics,extraTips} from '../src/luna-topics.js';
import {teamTips} from '../src/ane-repertoire.js';
import {manageBank} from '../worker-fi-control/ane-bank.js';
import {advise} from '../worker-fi-control/luna.js';

function setup(){
 const records=new Map([['ane-luna-v1-labels-tip',{tip:'Confira o horário.',at:1}]]);
 const store={get:async(c,key)=>structuredClone(records.get(key)),
  getMany:async pairs=>pairs.map(([,key])=>records.get(key)),
  transaction:async f=>f({...store,set:(c,k,v)=>records.set(k,structuredClone(v))})};
 const list=topic=>manageBank(store,{topic,op:'list'});
 const read=(topic,overrides={})=>advise({actor:{uid:'u'},guard:{assertOpen:()=>true,recheck(){}},
  store,input:{topic,issue:'bank'},enabled:false,...overrides});
 return {store,list,read};
}
test('ANE reúne todas as orientações e importa o último cache mesmo vencido',async()=>{
 const {list,read}=setup();
 for(const topic of Object.keys(topics)){
  const {items}=await list(topic);
  assert.deepEqual(items,[...new Set([...(teamTips[topic]||[]),topics[topic][1],...extraTips[topic],
   ...(topic==='labels'?['Confira o horário.']:[])])]);
  assert.deepEqual(await read(topic),{items});
 }
});
test('Toda dica de origem é editável e a equipe recebe a nova versão sem gasto de geração',async()=>{
 const {list,store,read}=setup();
 for(const topic of Object.keys(topics)){
  const {items}=await list(topic);
  for(const [index,text] of items.entries()){
   const tip=text[0].toLowerCase()+text.slice(1);
   assert.notEqual(tip,text);
   const {revision}=await list(topic);
   await manageBank(store,{topic,op:'edit',revision,index,tip});
   assert.equal((await read(topic)).items[index],tip);
  }
 }
});
test('ANE mantém as alterações por área, protege edições concorrentes e respeita lista vazia',async()=>{
 const {store,list,read}=setup(),topic='labels';
 const update=input=>manageBank(store,{topic,...input});
 let {revision}=await list(topic);
 const tip='Confira a data da etiqueta.';
 await update({op:'add',revision,tip});
 await assert.rejects(update({op:'delete',revision,index:0}),{code:'FI_STORE_CONFLICT'});
 revision++;
 await assert.rejects(update({op:'add',revision,tip}),{code:'ANE_DUPLICATE'});
 await update({op:'edit',revision,index:0,tip:'Veja o período.'});
 assert.equal((await read(topic)).items[0],'Veja o período.');
 assert.ok(!(await read('home')).items.includes(tip));
 let data=await list(topic);
 while(data.items.length)data=await update({op:'delete',index:0,revision:data.revision});
 assert.deepEqual(await read(topic),{items:[]});
});
test('ANE rejeita área desconhecida, conteúdo indevido e acesso sem autorização',async()=>{
 const {store,read,list}=setup();
 await assert.rejects(list('__proto__'));
 await assert.rejects(read('home',{actor:null}));
 await assert.rejects(read('home',{guard:{assertOpen:()=>false}}));
 const {revision}=await list('home');
 for(const tip of ['  ','https://example.org','x'.repeat(281),'Ative a gestão.']){
  await assert.rejects(manageBank(store,{op:'add',topic:'home',tip,revision}));
 }
});
test('ANE conserva novas sugestões e impede que a geração restaure uma dica apagada',async()=>{
 const {store,read,list}=setup(),topic='home',tip='Confira a atividade de hoje.';
 const generate=()=>read(topic,{enabled:true,input:{topic,issue:'tip'},budget:{reserve:()=>({}),settle:async()=>{}},
  model:{enabled:true,generate:async()=>({data:{tip}})}});
 await generate();
 const {items,revision}=await list(topic);
 assert.ok(items.includes(tip));
 await manageBank(store,{op:'delete',topic,revision,index:items.indexOf(tip)});
 await assert.rejects(generate());
 assert.ok(!(await read(topic)).items.includes(tip));
});
