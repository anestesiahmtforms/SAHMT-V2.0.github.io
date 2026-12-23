import test from 'node:test';
import assert from 'node:assert/strict';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';
import {nextPlan,plans,reviewCalendar} from '../worker-fi-control/indicator-planning.js';
import {buildCalendar,validSchedule,monitor} from '../src/indicator-calendar.js';
import {renderFiControl} from '../src/fi-control-ui.js';
import {report} from '../src/indicator-planning.js';

function demo(){
 const uid='admin';
 const actor={uid,profile:{uid,access:true,active:true,role:'administrador_app',displayName:'Nome reservado'}};
 const previous={owner:'Nome reservado',cycles:buildCalendar(2026).map(({id})=>({
   id,measurement:50,measuredRevision:'rev',priority:'Alta',target:55,reason:'<img src=x>',finding:'Dado privado'
 }))};
 const initial=nextPlan(2027,previous);
 const db=new Map([[plans+'/2027',initial]]);
 const fk={
   get:async(c,k)=>structuredClone(db.get(c+'/'+k)??null),
   getMany:async keys=>Promise.all(keys.map(k=>fk.get(...k))),
   create:(c,k,v)=>{assert(!db.has(c+'/'+k));fk.set(c,k,v);},
   set:(c,k,v)=>db.set(c+'/'+k,structuredClone(v)),
   transaction:async fn=>fn(fk)
 };
 const run=createSatisfaction({fk,guard:{assertOpen:async()=>{}}});
 const call=(op,input,ai)=>run(actor,'satisfaction.plan.'+op,input,ai);
 return {call,actor,db,initial};
}
test('O calendário distribui cinco ciclos sem superposição entre atividades da equipe',()=>{
 const rows=buildCalendar(2027);
 assert.equal(rows.length,5);
 assert.ok(rows.every(c=>validSchedule(2027,c.dates)));
 assert.deepEqual(monitor(rows).alerts,[]);
 assert.equal(monitor(rows).months.length,12);
 rows[1].dates=rows[0].dates;
 assert.ok(monitor(rows).alerts.length);
 assert.equal(validSchedule(2027,{...rows[1].dates,analysis:'2027-02-29'}),false);
 assert.equal(validSchedule(2027,{...rows[1].dates,second:'2028-01-01'}),false);
});
test('Apenas a administração abre o planejamento e ativa a edição. Nada abre pesquisas ou pontua',async()=>{
 const {actor,call,db}=demo();
 assert.match(renderFiControl({profile:actor.profile}),/Planejamento Inteligente/);
 actor.profile.role='member';
 assert.doesNotMatch(renderFiControl({profile:actor.profile,graReviewer:true}),/Planejamento Inteligente/);
 await assert.rejects(call('read',{year:2027}),/FORBIDDEN/);
 actor.profile.role='administrador_app';
 assert.deepEqual(await call('status',{}),{enabled:false,version:0});
 const view=await call('read',{year:2027});
 assert.doesNotMatch(report(view),/<img src=x>/);
 const {id,dates}=view.plan.cycles[0];
 const edit={year:2027,version:1,id,dates,target:65,measurement:null,revision:null,expected:30};
 await assert.rejects(call('update',edit),/DISABLED/);
 await call('toggle',{enabled:true,version:0});
 await assert.rejects(call('toggle',{enabled:false,version:0}),/CHANGED/);
 await assert.rejects(call('update',{...edit,measurement:77,revision:'x'}),/CHANGED/);
 await assert.rejects(call('update',{...edit,dates:{...dates,end:dates.start}}),/INVALID/);
 await assert.rejects(call('update',{...edit,target:101}),/INVALID/);
 const result=await call('update',edit);
 assert.equal(result.plan.cycles[0].target,65);
 await assert.rejects(call('update',edit),/CHANGED/);
 await assert.rejects(call('prepare',{year:2027}),/CHANGED/);
 assert.equal(db.size,2);
});
test('O modelo recebe somente os números do plano e depende do orçamento da FI',async()=>{
 const {call,db}=demo();
 await call('toggle',{enabled:true,version:0});
 const ai={model:{enabled:true},budget:{reserve:async()=>null}};
 const input={year:2027,version:1};
 await assert.rejects(call('review',input,ai),/BUDGET/);
 let sent,settled=false;
 ai.budget.reserve=async()=>({id:'reservation'});
 ai.budget.settle=async()=>{settled=true;};
 ai.model.generate=async data=>{
   sent=JSON.stringify(data);
   return {data:{summary:'Resumo',balance:'Equilíbrio',priorities:'Urgências',attention:'Análise'}};
 };
 const response=await call('review',input,ai);
 assert.match(response.summary,/4 indicadores em 5 ciclos/);
 assert.match(response.summary,/uma edição por semestre/);
 assert.match(response.summary,/metas propostas para 2027/);
 assert.ok(JSON.parse(sent).context.indicatorCount===4);
 assert.match(response.balance,/15 janelas de 15 dias/);
 assert.doesNotMatch(sent,/"dates"|2027-01-18|2027-01-25/);
 assert.ok(settled);
 assert.doesNotMatch(sent,/Nome reservado|Dado privado|img src|uid|sugestão identificada/i);
 assert.equal(db.size,3);
 const doc=await call('document',{year:2027,number:1});
 assert.equal(doc.review.summary,response.summary);
 assert.equal(doc.version,1);
 const row=db.get(plans+'/2027');
 row.cycles[0].target=67;
 row.version++;
 assert.equal((await call('document',{year:2027,number:1})).cycles[0].target,55);
 assert.equal((await call('review',{...input,version:2},ai)).number,2);
 await assert.rejects(call('document',{year:2027,number:3}),/INVALID/);
 ai.model.generate=async()=>{db.get(plans+'/2027').version++;return {data:doc.review};};
 await assert.rejects(call('review',{year:2027,version:2},ai),/CHANGED/);
 assert.equal((await call('read',{year:2027})).plan.reviewCount,2);
});
test('Revisão calcula o intervalo inclusivo e separa marcos de janelas de participação',()=>{
 const [a,,,b]=buildCalendar(2027);
 // Um prazo para reavaliar coincide com o fim de uma coleta, sem sobrepor janelas.
 Object.assign(a.dates,{measure:b.dates.end,second:'2027-06-28',secondEnd:'2027-07-12'});
 const text=reviewCalendar([a,b]);
 assert.match(text,/6 janelas de 15 dias/);
 assert.match(text,/sem sobreposição/i);
 assert.match(text,/21\/06\/2027/);
 assert.match(text,/reavaliação/i);
 assert.match(text,/fim da coleta/i);
 assert.match(reviewCalendar([{id:a.id,dates:null}]),/sem calendário/i);
});
test('Revisão detecta o último dia em comum e respeita períodos editados',()=>{
 const [a,b]=buildCalendar(2027);
 b.dates.start=a.dates.firstEnd;
 const overlap=reviewCalendar([a,b]);
 assert.match(overlap,/sobreposição entre/i);
 assert.match(overlap,/Fase I/);
 assert.match(overlap,/Coleta/);
 assert.doesNotMatch(overlap,/sem sobreposição|janelas de 15 dias/i);
 b.dates.start='2027-03-04';
 assert.match(reviewCalendar([a,b]),/sem sobreposição/i);
});
