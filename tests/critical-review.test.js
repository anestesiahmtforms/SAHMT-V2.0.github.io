import test from 'node:test';
import assert from 'node:assert/strict';
import {indicatorPrompt} from '../worker-fi-control/indicator-prompt.js';
import {criticalReview,priorPeriod} from '../worker-fi-control/critical-review.js';
import {quarterlyIndicators,quarterFor,quarterLabels} from '../src/quarterly-catalog.js';

const missing={getMany:async()=>[null]};
const quarterly=(period,values,fk=missing,provisional=false)=>criticalReview({fk,plans:'plan',
 row:{period,masterCycle:{diagnosis:'Síntese da medição.'}},
 blocks:[
   {type:'title',text:quarterFor(period).title},{type:'h2',text:'Resultados'},
   {type:'bars',rows:quarterLabels(quarterFor(period).q).map((label,i)=>({label,value:values[i]})).filter(r=>r.value!=null)},
   ...(provisional?[{type:'p',text:'Resultados provisórios.'}]:[])
 ]});
const text=blocks=>blocks.map(b=>b.text||'').join(' ');

test('Os gráficos ficam juntos antes da interpretação e da identificação das causas',async()=>{
 const original=[
  {type:'title',text:'Pesquisa de satisfação'},
  {type:'h2',text:'Recomendação'},{type:'chart',png:'imagem1'},{type:'caption',text:'Legenda'},
  {type:'p',text:'Análise: comentário inicial'},{type:'h2',text:'Avaliação'},
  {type:'chart',png:'imagem2'},{type:'h3',text:'Pontos fortes'},{type:'p',text:'Boa avaliação'},
  {type:'h2',text:'Conclusão executiva'},{type:'p',text:'Conclusão da equipe'}
 ];
 const snapshot=structuredClone(original);
 const plan={year:2026,historical:true,cycles:[{id:'2026-1',measurement:72,target:80,sourceRevision:'v1',measuredRevision:'v1'}]};
 const result=await criticalReview({fk:{getMany:async()=>[plan]},plans:'p',row:{period:'2026-1',revision:'v1',masterCycle:{diagnosis:'Leitura da equipe'}},blocks:original});
 assert.deepEqual(snapshot,original);
 assert.deepEqual(result.filter(b=>b.type==='chart'),original.filter(b=>b.type==='chart'));
 const before=result.slice(0,result.findIndex(b=>b.part==='analysis'));
 assert.equal(before.filter(b=>b.type==='chart').length,2);
 assert.doesNotMatch(text(before),/comentário inicial|Boa avaliação/);
 assert.match(text(result),/comentário inicial.*Boa avaliação.*Conclusão da equipe/);
 const header=result.find(x=>x.layout==='identity');
 assert.equal(header.rows.length,5);
 assert.match(header.rows[1][1],/80%.*proposta para 2027/);
 assert.match(header.rows[3][1],/72%/);
 assert.ok(result.some(x=>x.layout==='causes'&&x.rows.length===3));
 assert.doesNotMatch(text(result),/ficou fora da meta/);
 assert.doesNotMatch(text(result),/cadastro no Interact/i);
 assert.doesNotMatch(indicatorPrompt,/cadastro no Interact/i);
 assert.equal(result.some(block=>block.type==='action-one'),false);
});

test('Todos os indicadores mantêm a etapa crítica com dados parciais. Zero não representa um mês em branco',async()=>{
 for(const {id} of quarterlyIndicators){
  const blocks=await quarterly('tri-2026-1-'+id,[0,null,2,null,null],missing,true);
  const header=blocks.find(x=>x.layout==='identity');
  assert.match(header.rows[3][1],/Provisório.*janeiro 0%.*março 2%/);
  assert.match(text(blocks),/Faltam medições em fevereiro/);
  assert.match(text(blocks),/Análise do item.*Verificação de eficácia.*Identificação do problema.*Identificação das causas.*Priorização das causas.*Plano de ação/);
  assert.ok(blocks.find(b=>b.layout==='causes').rows.length<=4);
  assert.match(text(blocks),/com responsáveis, prazos e evidências\. A Fase II apresentará os resultados após a liberação\./);
 }
});
test('Uma meta institucional estrita permanece distinta da referência usada nas questões',async()=>{
 const blocks=await quarterly('tri-2026-1-QM12',[95,95,95,95,null]);
 assert.match(text(blocks),/Meta institucional de > 95% não atingida em janeiro, fevereiro, março/);
 assert.equal(blocks.find(b=>b.type==='bars').goal,'≥ 95%');
 assert.doesNotMatch(text(blocks),/Não foi identificado problema/);
});

test('Não inventar causas ou ações quando as medições confirmadas são estáveis e atendem à meta',async()=>{
 const blocks=await quarterly('tri-2026-1-QM01',[0,0,0,0,0]);
 assert.match(text(blocks),/Não foi identificado problema/);
 assert.match(text(blocks),/Identificação das causas.*Priorização das causas.*Plano de ação/);
});
test('A Ação 1 destaca conscientização e compromisso individual antes da Fase II',async()=>{
 const row={period:'tri-2026-1-QM01',masterCycle:{personalPrompt:'Como posso contribuir para a melhoria?'}};
 const open=await criticalReview({fk:missing,plans:'plan',row,
  blocks:[{type:'title',text:'QM01'},{type:'bars',rows:[{label:'janeiro',value:0},{label:'fevereiro',value:0},{label:'março',value:0}]}]});
 const card=open.find(block=>block.type==='action-one');
 assert.equal(card.title,'Conscientização da equipe e compromisso pessoal com as melhorias');
 assert.match(card.text,/Cada participante analisa os resultados, responde às questões/);
 assert.match(text(open)+' '+card.title,/Plano de ação.*Conscientização da equipe.*compromisso pessoal/);
 assert.doesNotMatch(text(open)+' '+card.title,/Interact/i);
 row.masterCycle.closedAt=123;
 row.masterCycle.actionOne='12 pessoas responderam às quatro questões e registraram seus compromissos pessoais.';
 const closed=await criticalReview({fk:missing,plans:'plan',row,
  blocks:[{type:'title',text:'QM01'},{type:'bars',rows:[{label:'janeiro',value:0},{label:'fevereiro',value:0},{label:'março',value:0}]}]});
 assert.match(closed.find(block=>block.type==='action-one').text,/12 pessoas responderam às quatro questões/);
 assert.match(closed.find(block=>block.type==='action-one').text,/A gestão acompanhará os compromissos na Fase II/);
});

test('Eficácia usa só avaliação liberada do mesmo indicador e ciclo imediatamente anterior',async()=>{
 assert.equal(priorPeriod('2027-1'),'2026-2');
 assert.equal(priorPeriod('pessoas-2027-climate'),'pessoas-2026-climate');
 const prev={period:'tri-2026-4-QM01',enabled:true,releasedAt:null,masterCycle:{
  plan:{what:'Verificar documentos',direction:'down',before:4,goal:2},effect:{after:1,evidence:'Registro',assessment:'Resultado conferido.'}}};
 const fk={getMany:async pairs=>{assert.deepEqual(pairs,[['functionalSatisfaction',prev.period]]);return [prev];}};
 const view=()=>quarterly('tri-2027-1-QM01',[2,3,1,2,4],fk);
 assert.doesNotMatch(text(await view()),/Resultado conferido/);
 prev.releasedAt=123;
 assert.match(text(await view()),/4% para 1%.*meta de 2% foi atingida.*Resultado conferido/);
 prev.enabled=false;
 assert.doesNotMatch(text(await view()),/Verificar documentos|Resultado conferido/);
});

test('Indicadores Obrigatórios mostram apenas medições publicadas do próprio ano até o trimestre selecionado',async()=>{
 const period='tri-2026-3-QM01';
 const fk={getMany:async keys=>keys.map(([collection,p])=>{
  assert.match(p,/^tri-2026-[12]-QM01$/);
  const first=p==='tri-2026-1-QM01';
  return collection==='functionalSatisfaction'?{period:p,revision:'1',enabled:first}:
   {period:p,revision:'1',body:JSON.stringify([{type:'bars',rows:[{label:first?'Janeiro':'Abril',value:first?0:55}]}])};
 })};
 const blocks=await quarterly(period,[1,2,3,null,null],fk,true);
 const graph=blocks.find(x=>x.type==='bars');
 assert.equal(graph.rows.length,9);
 assert.equal(graph.goal,'≤ 1%');
 assert.match(blocks.find(b=>b.layout==='identity').rows[1][1],/≤ 5% .*SAHMT.*≤ 1% .*referência/);
 assert.match(text(blocks),/Todos os meses com medição atendem à meta institucional de ≤ 5%/);
 assert.deepEqual(graph.rows.map(r=>r.value),[0,null,null,null,null,null,1,2,3]);
 assert.match(text(blocks),/janeiro.*setembro/i);
 assert.doesNotMatch(text(blocks),/Qmentum|outubro/i);
 assert.equal(blocks.filter(b=>b.type==='bars').length,2);
 assert.ok(blocks.findLastIndex(b=>b.type==='bars')<blocks.findIndex(b=>b.part==='analysis'));
});
