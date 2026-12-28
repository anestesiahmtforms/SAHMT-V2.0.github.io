import test from 'node:test';
import assert from 'node:assert/strict';
import {advise} from '../worker-fi-control/luna.js';
import {createOpenAIProvider} from '../worker-fi-control/ai-provider.js';
import {topicFor} from '../src/luna.js';
import {topics,extraTips,participantTip} from '../src/luna-topics.js';
test('ANE valida o tema e a cota, sem repassar texto, valores nem identidade',async()=>{
 let sent,settled=0;
 const model=createOpenAIProvider({apiKey:'fake',fetchImpl:async(url,{body})=>{
  sent=JSON.parse(body);
  return Response.json({status:'completed',usage:{input_tokens:200,output_tokens:20},output:[{type:'message',content:[{type:'output_text',text:'{"tip":"Confira o período."}'}]}]});
 }});
 const input={topic:'labels',issue:'year'};
 const args={input,actor:{uid:'private-member'},model,guard:{assertOpen:key=>key==='assessor',recheck(){}},
  budget:{reserve:()=>({id:1}),settle:async()=>{settled++;}}};
 for(const bad of [{...input,record:'segredo'},{...input,topic:'constructor'},{...input,issue:'foo'}])
  await assert.rejects(advise({...args,input:bad}));
 await assert.rejects(advise({...args,actor:null}));
 await assert.rejects(advise({...args,guard:{assertOpen:()=>null}}));
 await assert.rejects(advise({...args,budget:{reserve:()=>null}}));
 assert.equal(sent,undefined);
 assert.equal((await advise(args)).tip,'Confira o período.');
 assert.equal(settled,1);assert.equal(sent.model,'gpt-6-luna');assert.equal(sent.store,false);
 assert.doesNotMatch(JSON.stringify(sent),/private-member|segredo/);
 assert.equal(sent.text.format.name,'advisor');
 assert.match(sent.instructions,/usuário comum/);
 const adminModel={enabled:true,generate:async()=>({data:{tip:'Publique o relatório e defina permissões.'}})};
 assert.equal((await advise({...args,model:adminModel})).tip,extraTips.labels[0]);
 assert.equal(settled,2);
 assert.equal(topicFor('management-hub','Painel de Indicadores'),'indicators');
 assert.equal(topicFor('occurrences','PREPARO DAS OCORRÊNCIAS'),'gra');
 assert.equal(topicFor('occurrences','Registros de ocorrências'),'occurrences');
 assert.equal(topicFor('occurrences','Notificação de incidentes assistenciais'),'occurrences');
 assert.equal(topicFor('occurrences','Fase I · Ciência e interação'),'gra');
 assert.equal(topicFor('qmentum','Fase I · Ciência e interação'),'phase');
});

test('ANE · dicas de todos os temas são para quem participa da atividade',()=>{
 for(const [topic,[,initial]] of Object.entries(topics)){
  assert.ok(extraTips[topic].length>=2);
  for(const line of [initial,...extraTips[topic]]){
   assert.doesNotMatch(line,/gestor|administrador|permissões|liberar|destinatários|publicar|definir metas/iu);
   assert.equal(participantTip(line,topic),line);
  }
 }
 for(const tip of ['Publique o documento.','Revise as permissões.','Altere a escala.','Atribua pontos aos participantes.',
   'Escolha o público do aviso.','Defina metas para sua equipe.','Libere a Fase I.','Aprove a participação.',
   'Encerre a coleta.','Selecione o grupo para envio.','Ative os usuários.','Como gestor, distribua as tarefas.']){
  assert.equal(participantTip(tip,'gra'),extraTips.gra[0],tip);
 }
 assert.equal(participantTip('Veja sua escala de hoje.','schedule'),'Veja sua escala de hoje.');
});
