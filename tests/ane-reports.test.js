import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatSummary,firstConfirmed,readReportSummary} from '../src/ane-reports.js';
import {mergePending} from '../src/ane-pending.js';
import {situation} from '../src/ane-situation.js';
const day='2026-11-23';
const scope={day,from:day,to:day,month:'2026-11',mode:'daily',kind:'checklist'};
const catalog={records:['01','02','03','04'].map(id=>({id,name:'Arsenal '+id,active:id!=='04'}))};
const report={records:[
 {date:day,stationId:'01',condition:'NAO'},
 {date:day,stationId:'02',condition:'SIM',pendingSync:true},
 {date:day,stationId:'03',condition:'SIM',inherited:true}
]};
test('ANE · checagem confirmada, pendências por arsenal e rodízio sem confundir o substituto',()=>{
 const data=formatSummary(scope,{catalog,report},{onDemand:false,rotation:{name:'Pessoa A'},conference:{confirmation:{signerName:'Pessoa B',validated:true}}});
 assert.match(data,/1 de 3/);
 assert.match(data,/Arsenal 02, Arsenal 03/);
 assert.doesNotMatch(data,/Arsenal 01|Arsenal 04/);
 assert.match(data,/Escalado.*Pessoa A/);
 assert.match(data,/validada.*Pessoa B/);
 assert.doesNotMatch(formatSummary(scope,{catalog,report},{onDemand:true,rotation:{name:'Pessoa A'}}),/Escalado|Pessoa A/);
 assert.doesNotMatch(formatSummary(scope,{catalog,report:{...report,truncated:true}}),/Arsenal 02/);
 assert.throws(()=>formatSummary(scope,{catalog,report:{...report,stale:true}}));
});
test('ANE · resumos por mês, sem exibir valores, texto livre nem identificação de pacientes',async()=>{
 const labels={...scope,kind:'labels',mode:'monthly',from:'2026-11-01',to:'2026-11-30'};
 const data=formatSummary(labels,{records:[
  {type:'CONVENIO',patientName:'Pessoa A',amount:217,date:day},
  {type:'SADT',patientName:'Pessoa B',date:'2026-11-24'},
  {type:'Pessoa C',date:day},{type:'SADT',date:'2026-12-01'},{date:day,pendingSync:true}
 ],hasMore:true});
 assert.match(data,/11\/2026/);
 assert.match(data,/parcial/);
 assert.match(data,/Convênio: 1 · SADT: 1 · Outras: 1/);
 assert.match(data,/Dias com registros: 2/);
 assert.match(data,/sincronização: 1/);
 assert.doesNotMatch(data,/Pessoa|217/);
 assert.equal(await readReportSummary(labels,{current:()=>false}),undefined);
});
test('ANE · só usa a primeira resposta confirmada e cancela assinaturas na saída',async()=>{
 let stopped=0;
 const controller=new AbortController();
 const item=await firstConfirmed(next=>{
  next({fromCache:true});next({fromCache:false,hasPendingWrites:true});next({fromCache:false,count:2});
  return ()=>stopped++;
 },controller.signal);
 assert.equal(item.count,2);
 await new Promise(r=>setImmediate(r));
 assert.equal(stopped,1);
 const job=firstConfirmed(async()=>{controller.abort();return ()=>stopped++;},controller.signal);
 await assert.rejects(job,{name:'AbortError'});
 await new Promise(r=>setImmediate(r));
 assert.equal(stopped,2);
});
test('ANE · a mesma convocação aparece uma única vez e não inventa prazos para atividades abertas',()=>{
 const obligation={id:'a',title:'Clima',activityId:'climate',dueAt:1800000000000};
 const direct={id:'b',title:'Pesquisa de clima',activityId:'climate'};
 assert.deepEqual(mergePending([obligation],[direct]),[obligation]);
 assert.equal(mergePending(null,[]),null);
 assert.equal(situation({items:[direct]}).rows[0].label,direct.title);
});

import {activeFirstPhases,markFirstPhase} from '../src/ane-indicators.js';
import {reportsFor} from '../communication/phase-one.js';
test('ANE · consulta um único lote do trimestre e não convida para fase fechada ou só pela cor',async()=>{
 const rows=['QM01','QM02','QM03','QM04'].map((id,i)=>({family:'qmentum',period:'tri-2026-2-'+id,id,first:i===3?'green':'red'}));
 let calls=0;
 const pending=await activeFirstPhases(rows,async id=>{
  calls++;
  return {items:reportsFor(id).map((r,i)=>({id:r.id,completed:i===1,closed:i===2}))};
 },new AbortController().signal);
 assert.equal(calls,1);
 assert.deepEqual([...pending],['tri-2026-2-QM01']);
 const b={textContent:'Indicadores Obrigatórios',dataset:{indicatorProgress:'family:qmentum'},closest:()=>null,querySelector:()=>null};
 markFirstPhase(b,rows,pending);
 assert.match(b.dataset.anePending,/Fase I/);
 b.disabled=true;
 markFirstPhase(b,rows,pending);
 assert.equal(b.dataset.anePending,undefined);
 const missing=await activeFirstPhases(rows,async()=>({unavailable:true}),new AbortController().signal);
 assert.equal(missing.size,0);
});

import {teamTips,teamTipOrder} from '../src/ane-repertoire.js';

test('ANE · dicas de cada tela alternam sem misturar o repertório das pessoas',()=>{
 const state=new Map();
 for(const [topic,count] of [['checklist',7],['labels',7],['home',3],['occurrences',6],['gra',3],['schedule',10]]){
  const tips=Array.from({length:count},()=>teamTipOrder(topic,state)[0]);
  assert.deepEqual(tips,teamTips[topic]);
  assert.equal(new Set(tips).size,count);
  assert.equal(teamTipOrder(topic,state)[0],tips[0]);
  assert.equal(teamTipOrder(topic,new Map())[0],tips[0]);
 }
 assert.deepEqual(teamTipOrder('other',state),[]);
 assert.ok(teamTips.checklist.includes('Antes de usar o equipamento, confira a validade da cal sodada.'));
 assert.match(teamTips.home.join(' '),/vermelho.*Amarelo.*Verde.*azul/);
 assert.match(teamTips.labels.join(' '),/Relatório diário.*manual.*financeiro.*complementação.*endoscopia/);
});

test('ANE · resumo de hoje identifica a manutenção vencida de cada arsenal ativo com dados confirmados',()=>{
 const station={id:'02',name:'Arsenal 02',active:true,maintenance:{preventiveAnnual:'2026-10',electricalAnnual:day,calibrationSemiannual:'2026-11-22'}};
 const data={report,catalog:{fromCache:false,hasPendingWrites:false,records:[
  station,{...station,id:'03',name:'Arsenal 03',maintenance:{},maintenanceReportedOverdue:['electricalAnnual']},
  {...station,id:'04',name:'Arsenal 04',active:false},
  {...station,id:'05',name:'Arsenal 05',end:'2026-10-12'},
  {...station,id:'06',name:'Arsenal 06',hasPendingWrites:true},
  {...station,id:'07',name:'Arsenal 07',maintenance:{preventiveAnnual:'2026-11',electricalAnnual:'invalid',calibrationSemiannual:'2027-03'}}
 ]}};
 const text=formatSummary(scope,data,{onDemand:false},day);
 assert.match(text,/Arsenal 02\nPreventiva anual · 10\/2026\nCalibração semestral · 22\/11\/2026/);
 assert.match(text,/Arsenal 03\nElétrica anual · em atraso no plano, data não confirmada/);
 assert.doesNotMatch(text,/Arsenal 0[4567]\n|23\/11\/2026\nCalibração/);
 assert.match(text,/11h/);
 const demand=formatSummary(scope,data,{onDemand:true},day);
 assert.match(demand,/por demanda.*arsenais.*obrigatória/);
 assert.doesNotMatch(demand,/11h/);
 assert.doesNotMatch(formatSummary(scope,data,{onDemand:false},'2026-11-24'),/manutenção vencida|11h/);
 assert.doesNotMatch(formatSummary(scope,{...data,catalog:{...data.catalog,stale:true}},{},day),/manutenção vencida/);
 const annual=formatSummary(scope,{report,catalog:{...data.catalog,records:[{...station,maintenanceCalibrationPeriod:'annual'}]}},{},day);
 assert.match(annual,/Calibração anual · 22\/11\/2026/);
});

import {homeFirstPhases} from '../src/ane-indicators.js';
import {anePhaseLink} from '../src/phase-one-link.js';
import {readOccurrenceChain} from '../src/occurrence-analysis-state.js';
test('Uma pendência por análise agrupada, prazo no fim do mês seguinte e baixa após resposta',async()=>{
 const cycle={id:'a',period:'2026-11',protocols:['002','001'],responded:false,ackAt:0};
 const repository={listFollowups:async()=>({entries:[cycle,cycle,{...cycle,id:'b',responded:true},
  {...cycle,id:'c',closedAt:5}].map(gra=>({origin:'app',gra,analysisStarted:true}))})};
 let items;
 const read=()=>readOccurrenceChain(repository,'user','app',(_,rows)=>{items=rows;});
 await read();
 assert.equal(items.length,1);
 assert.match(items[0].title,/001.*002/);
 assert.equal(new Date(items[0].dueAt).toISOString(),'2027-01-01T02:59:59.999Z');
 cycle.responded=true;
 await read();assert.equal(items.length,0);
 cycle.releasedAt=10;
 await read();assert.equal(items[0].phase,'II');assert.equal(items[0].dueAt,undefined);
 cycle.ackAt=20;
 await read();assert.equal(items.length,0);
});
test('Home · consulta apenas fases abertas, sem confundir atalhos com convocações',async()=>{
 let enabled=false,opened='',calls=0;
 const options={allowed:()=>enabled,year:2026,signal:new AbortController().signal,open:hash=>{opened=hash;},
  request:async(action,input)=>{
   calls++;
   if(action==='satisfaction.quarter.list')return {progress:[{period:'2026-1',first:'red'},
    {period:'tri-2026-2-QM01',family:'qmentum',first:'yellow'},{period:'tri-2026-2-QM02',family:'qmentum',first:'red'}]};
   return {items:reportsFor(input.id).map(report=>({id:report.id,completed:false,closed:report.period.endsWith('QM02')}))};
  }};
 assert.deepEqual(await homeFirstPhases(options),[]);assert.equal(calls,0);
 enabled=true;
 const items=await homeFirstPhases(options);
 assert.equal(items.length,2);
 items[0].open();
 assert.equal(anePhaseLink(opened).report.period,'2026-1');
 assert.equal(anePhaseLink(opened).messageId,undefined);
 assert.equal(mergePending([{id:'notice',title:'Aviso',activityId:'phase1-all-2026-1'}],items).length,2);
 items[1].open();
 assert.deepEqual(anePhaseLink(opened).group.reports.map(r=>r.period),['tri-2026-2-QM01']);
 enabled=false;opened='';items[1].open();assert.equal(opened,'');
 assert.equal(anePhaseLink('#/modulo/indicadores-pessoas?ane=desconhecido'),null);
});
test('Home · agrupa ocorrências, exclui fases encerradas e participações já realizadas',async()=>{
 const records=[{id:'joined',responded:false},{id:'joined',responded:false},{id:'done',responded:true},
  {id:'closed',closedAt:1,responded:false},{id:'read',releasedAt:1,ackAt:2},{id:'new',releasedAt:1,ackAt:0}];
 let total;
 const state=await readOccurrenceChain({listFollowups:async({after})=>after?
  {entries:records.map(gra=>({origin:'app',analysisStarted:true,gra}))}:
  {entries:[{origin:'app'}],next:1}},'me','app',count=>{total=count;});
 assert.equal(state,'awaiting-preparation');assert.equal(total,2);
});
