import test from 'node:test';
import assert from 'node:assert/strict';
import {indicatorWeek,indicatorDay} from '../src/indicator-week.js';
import {dailyHighlight,homeHighlight} from '../worker-fi-control/weekly-highlight.js';

const now=Date.parse('2026-12-26T12:00:00Z');
const period='tri-2026-3-QM01';
test('Dicas educativas de atividades inativas ou abertas, sem alternativa, identidade ou texto restrito',async()=>{
 const input={question:'reservado',options:['a','b','c','d'],correct:1,author:'reservado'};
 const item={...input,origin:'documents',sourceTitle:'Checklist',restricted:false,active:false,comment:'Verifique a data.'};
 const db={getMany:async ([[collection,id]])=>collection==='functionalQuiz'
  ?[{items:[{...item,restricted:true,comment:'restrito'},item,{...item,comment:'Gabarito A'}]}]
  :[{period:id,enabled:false,phaseQuestion:{items:Array(4).fill({...input,explanation:'Compare os períodos.'})}}]};
 const quiz=await dailyHighlight(db,Date.parse('2026-12-31T13:00Z'),true);
 assert.deepEqual(quiz.highlight,{kind:'quiz',title:'Checklist',explanation:'Verifique a data.'});
 const indicator=await dailyHighlight(db,Date.parse('2026-12-29T13:00Z'),true);
 assert.deepEqual(indicator.highlight,{kind:'indicator',title:'Pesquisa de Satisfação do Cliente',
  period:'1º semestre de 2026',explanation:'Compare os períodos.'});
});
test('Sem explicação adequada, usa o gráfico e mantém a resposta do cliente antigo',async()=>{
 const at=Date.parse('2026-12-31T13:00Z');
 const db=source();
 const data=await dailyHighlight(db,at,true);
 assert.equal(data.highlight.value,'0%');
 assert.deepEqual(await dailyHighlight(db,at),data);
});
function source({enabled=true,revision='v1',display='0%',value=0,active=[period]}={}){
 return {async getMany(keys){
  return keys.map(([table,id])=>{
   if(table==='functionalIndicatorPlanning')return {active};
   if(![period,'2026-1'].includes(id))return null;
   if(table==='functionalSatisfaction')return {period:id,enabled,revision:'v1'};
   return {period:id,revision,adminBody:'reservado',body:JSON.stringify([
    {type:'p',text:'reservado'},
    {type:'bars',text:'Recomendação',rows:[{label:id===period?'Setembro':'Promotores',display,value}]}
   ])};
  });
 }};
}
test('A semana de compatibilidade permanece na resposta dos clientes anteriores',()=>{
 assert.equal(indicatorWeek(Date.parse('2026-12-28T02:59:59Z')).number,indicatorWeek(now).number);
 assert.equal(indicatorWeek(Date.parse('2026-12-28T03:00:00Z')).number,indicatorWeek(now).number+1);
 assert.equal(indicatorWeek(Date.parse('2027-01-01T14:00Z')).year,2026);
});
test('O cartão vira às 00h de Brasília, mesmo com o cache do dia anterior ainda válido',async()=>{
 const midnight=Date.parse('2026-12-27T03:00:00Z');
 const db=source();
 const before=await homeHighlight(db,midnight-1);
 const after=await homeHighlight(db,midnight);
 assert.equal(before.day,'2026-12-26');
 assert.equal(after.day,'2026-12-27');
 assert.equal(indicatorDay(midnight-1).next,midnight);
 assert.equal(indicatorDay(Date.parse('2027-01-01T03:00Z')).year,2027);
 assert.notDeepEqual(before.highlight,after.highlight);
 assert.equal(await homeHighlight(db,midnight+1000),after);
});
test('Destaque limitado ao gráfico publicado, com período, inclusive com zero medido',async()=>{
 const data=await dailyHighlight(source({display:'515 · 91,80%',value:91.80035}),now);
 assert.equal(data.highlight.value,'91,80%');
 assert.equal(data.highlight.period,'1º sem. 2026');
 assert.doesNotMatch(JSON.stringify(data),/reservado|515/);
 const next=await dailyHighlight(source(),now+86400000);
 assert.deepEqual(next.highlight,{value:'0%',period:'Setembro 2026',description:'Taxa de mudança de técnica anestésica'});
});
test('Oculta rascunho, divergência, conteúdo livre e valores sem medida',async()=>{
 for(const options of [{enabled:false},{revision:'v2'},{display:'nome 0%'},{value:null},{value:10}]){
  assert.equal((await dailyHighlight(source(options),now)).highlight,null);
 }
});
