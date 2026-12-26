import test from 'node:test';
import assert from 'node:assert/strict';
import {indicatorWeek} from '../src/indicator-week.js';
import {weeklyHighlight} from '../worker-fi-control/weekly-highlight.js';

const now=Date.parse('2026-12-26T12:00:00Z');
const period='tri-2026-3-QM01';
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
test('Troca na segunda-feira de Brasília, inclusive na virada do ano',()=>{
 assert.equal(indicatorWeek(Date.parse('2026-12-28T02:59:59Z')).number,indicatorWeek(now).number);
 assert.equal(indicatorWeek(Date.parse('2026-12-28T03:00:00Z')).number,indicatorWeek(now).number+1);
 assert.equal(indicatorWeek(Date.parse('2027-01-01T14:00Z')).year,2026);
});
test('Destaque limitado ao gráfico publicado, com período, inclusive com zero medido',async()=>{
 const data=await weeklyHighlight(source({display:'515 · 91,80%',value:91.80035}),now);
 assert.equal(data.highlight.value,'91,80%');
 assert.equal(data.highlight.period,'1º sem. 2026');
 assert.doesNotMatch(JSON.stringify(data),/reservado|515/);
 const next=await weeklyHighlight(source(),now+604800000);
 assert.deepEqual(next.highlight,{value:'0%',period:'Setembro 2026',description:'Taxa de mudança de técnica anestésica'});
});
test('Oculta rascunho, divergência, conteúdo livre e valores sem medida',async()=>{
 for(const options of [{enabled:false},{revision:'v2'},{display:'nome 0%'},{value:null},{value:10}]){
  assert.equal((await weeklyHighlight(source(options),now)).highlight,null);
 }
});
