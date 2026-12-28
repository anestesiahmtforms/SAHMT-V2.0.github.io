import test from 'node:test';
import assert from 'node:assert/strict';
import {advise} from '../worker-fi-control/luna.js';
import {createOpenAIProvider} from '../worker-fi-control/ai-provider.js';
import {topicFor} from '../src/luna.js';
test('Luna valida o tema e a cota, sem repassar texto, valores nem identidade',async()=>{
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
 assert.equal(topicFor('management-hub','Painel de Indicadores'),'indicators');
 assert.equal(topicFor('occurrences','PREPARO DAS OCORRÊNCIAS'),'gra');
});
