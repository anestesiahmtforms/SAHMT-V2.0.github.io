import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseFragment} from 'parse5';
import {annualColumnChart,indicatorRate,monthlyChart} from '../src/qmentum-charts.js';
import {QMENTUM_INDICATORS,emptyInputs,initialDefinitions} from '../src/qmentum-catalog.js';
import {calculateMonth,monthlySeries} from '../src/qmentum-engine.js';
import {benchmarkForIndicator} from '../src/qmentum-benchmarks.js';

const attr=(node,name)=>node.attrs?.find(item=>item.name===name)?.value;
const hasClass=(node,name)=>(attr(node,'class')||'').split(/\s+/).includes(name);
const findAll=(node,predicate)=>[...(predicate(node)?[node]:[]),...(node.childNodes||[]).flatMap(child=>findAll(child,predicate))];
const text=node=>node.nodeName==='#text'?node.value:(node.childNodes||[]).map(text).join('');
const render=(series,options)=>parseFragment(monthlyChart(series,options));
const rows=tree=>findAll(tree,node=>hasClass(node,'qm-monthly-row'));
const result=(patch={})=>({ratio:.25,N:1,D:4,status:'VALID',sourceMode:'COUNTS',definitionVersion:3,target:.9,...patch});

test('barras mensais apresentam os 12 meses em ordem com percentuais HTML legíveis',()=>{
 const tree=render([{month:3,result:result({ratio:1})},{month:1,result:result({ratio:0,N:0})},{month:2,result:result({ratio:.123456})}]);
 const monthlyRows=rows(tree);
 assert.equal(monthlyRows.length,12);
 assert.deepEqual(monthlyRows.map(row=>text(findAll(row,node=>hasClass(node,'qm-monthly-month'))[0])),['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']);
 assert.deepEqual(monthlyRows.slice(0,3).map(row=>text(findAll(row,node=>hasClass(node,'qm-monthly-value'))[0])),['0,00%','12,35%','100,00%']);
 assert.equal(findAll(tree,node=>node.tagName==='svg').length,0);
 assert.equal(findAll(tree,node=>node.tagName==='ol').length,1);
 assert.equal(findAll(monthlyRows[1],node=>hasClass(node,'qm-monthly-fill')).map(node=>attr(node,'style')).join(''),'width:12.3456%');
});

test('zero conserva uma barra de largura zero e ausência continua sem barra nem percentual inventado',()=>{
 const tree=render([{month:1,result:result({ratio:0,N:0})},{month:2,result:null},{month:3,result:result({ratio:null,N:null,D:null,status:'PENDING'})}]);
 const [zero,absent,pending]=rows(tree);
 assert.ok(zero);
 assert.equal(attr(findAll(zero,node=>hasClass(node,'qm-monthly-fill'))[0],'style'),'width:0%');
 for(const row of [absent,pending]){
  assert.equal(findAll(row,node=>hasClass(node,'qm-monthly-fill')).length,0);
  assert.equal(text(findAll(row,node=>hasClass(node,'qm-monthly-value'))[0]),'—');
  assert.match(text(row),/Sem resultado/);
 }
 assert.match(text(pending),/Dados pendentes/);
 assert.equal(findAll(tree,node=>attr(node,'role')==='img').length,0);
 assert.ok(findAll(tree,node=>hasClass(node,'qm-monthly-legend')).some(node=>/Sem resultado/.test(text(node))));
});

test('estado informado ou provisório permanece visível e a tabela mantém a proveniência de cada mês',()=>{
 const tree=render([{month:1,result:result({status:'INFORMED',sourceMode:'INFORMED',N:null,D:null,definitionVersion:7})},{month:2,result:result({status:'PROVISIONAL',definitionVersion:8})}]);
 const monthlyRows=rows(tree);
 assert.equal(monthlyRows.length,12);
 assert.match(text(monthlyRows[0]),/Taxa informada \(sem contagens\)/);
 assert.match(text(monthlyRows[1]),/Definição pendente/);
 assert.ok(hasClass(monthlyRows[0],'qm-monthly-row--unreviewed'));
 assert.ok(hasClass(monthlyRows[1],'qm-monthly-row--unreviewed'));
 const table=findAll(tree,node=>node.tagName==='table')[0];
 const head=findAll(table,node=>node.tagName==='thead')[0];
 assert.deepEqual(findAll(head,node=>node.tagName==='th').map(text),['Mês','Resultado','N / D','Estado','Fonte','Definição','Meta']);
 const body=findAll(table,node=>node.tagName==='tbody')[0];
 assert.deepEqual(findAll(findAll(body,node=>node.tagName==='tr')[0],node=>node.tagName==='td'||node.tagName==='th').map(text),['Jan','25,00%','— / —','Taxa informada (sem contagens)','INFORMED','7','90,00%']);
 assert.equal(findAll(body,node=>node.tagName==='tr').length,12);
});

test('meta aparece em texto acessível e como marcador visual sem criar uma meta quando ausente',()=>{
 const tree=render([{month:1,result:result()}],{title:'Resultados mensais',target:.9});
 const targetLabel=findAll(tree,node=>hasClass(node,'qm-monthly-target'))[0];
 assert.ok(targetLabel);
 assert.equal(text(targetLabel),'Meta: 90,00%');
 assert.equal(findAll(tree,node=>hasClass(node,'qm-monthly-target-marker')).length,12);
 assert.equal(attr(findAll(tree,node=>hasClass(node,'qm-monthly-target-marker'))[0],'style'),'left:90%');
 assert.ok(findAll(tree,node=>hasClass(node,'qm-monthly-rail')).every(node=>attr(node,'aria-hidden')==='true'));
 const noTarget=render([]);
 assert.equal(findAll(noTarget,node=>hasClass(node,'qm-monthly-target')).length,0);
 assert.equal(findAll(noTarget,node=>hasClass(node,'qm-monthly-target-marker')).length,0);
});

test('título e proveniência são texto escapado e não podem inserir elementos HTML',()=>{
 const tree=render([{month:1,result:result({sourceMode:'<img src=x onerror=alert(1)>',definitionVersion:'<script>x</script>'})}],{title:'Mensal <img src=x>'});
 assert.equal(text(findAll(tree,node=>node.tagName==='figcaption')[0]),'Mensal <img src=x>');
 assert.equal(findAll(tree,node=>node.tagName==='img'||node.tagName==='script').length,0);
 assert.match(text(tree),/<script>x<\/script>/);
});

test('as colunas dos dezoito indicadores usam a mesma faixa numérica de 50% e 100% da meta',()=>{
 const higher=new Set(['QM03','QM07','QM11','QM12','QM13','QM14','QM17','QM18']);
 for(const indicator of QMENTUM_INDICATORS){
  const isHigher=higher.has(indicator.id),target=isHigher?.9:.1;
  const ratios=isHigher?[0,.449,.45,.89,.9,.901,null]:[0,.049,.05,.09,.1,.101,null];
  const series=ratios.map((ratio,index)=>({month:index+1,result:result({ratio})}));
  const chart=parseFragment(annualColumnChart(series,series.length,indicator.direction,{benchmark:{target}}));
  const columns=findAll(chart,node=>attr(node,'data-qm-column')!==undefined);
  const colors=['green','green','yellow','yellow','yellow','red',undefined];
  assert.deepEqual(columns.map(node=>attr(node,'data-qm-rate-band')),colors,indicator.name);
  assert.equal(attr(columns[0],'data-state'),'zero');
  assert.equal(attr(columns.at(-1),'data-state'),'missing');
  assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')==='limit').length,ratios.length);
  assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')==='half').length,ratios.length);
  assert.deepEqual(ratios.map(ratio=>{
   const rate=parseFragment(indicatorRate(ratio,indicator.direction,target));
   return attr(rate.childNodes[0],'data-qm-rate-band');
  }),colors,indicator.name);
 }
});

test('cores dependem de valores não arredondados e não mudam ao incluir outro mês',()=>{
 const ratios=[.0001,.000149999,.00015,.0003,.0004,null];
 const series=ratios.map((ratio,index)=>({month:index+1,result:result({ratio})}));
 const colors=(lastMonth=series.length)=>{
  const chart=parseFragment(annualColumnChart(series,lastMonth,'lower',{benchmark:{target:.0003}}));
  return findAll(chart,node=>attr(node,'data-qm-column')!==undefined).map(node=>attr(node,'data-qm-rate-band'));
 };
 assert.deepEqual(colors(),['green','green','yellow','yellow','red',undefined]);
 assert.deepEqual(colors(2),['green','green']);
});

test('ausência de limite e metas não validadas mantêm colunas neutras',()=>{
 const series=[{month:1,result:result({ratio:.01,target:.1,targetValidated:false,targetSource:'WORKSHEET'})}];
 for(const options of [undefined,{benchmark:{target:null}}]){
  const chart=parseFragment(annualColumnChart(series,1,'lower',options));
  assert.equal(findAll(chart,node=>attr(node,'data-qm-rate-band')!==undefined).length,0);
  assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')!==undefined).length,0);
  assert.match(text(chart),/Limite aceitável: não definido/);
 }
});

test('o limite permanece visível acima da maior coluna e taxas raras não viram zero',()=>{
 const chart=parseFragment(annualColumnChart([{month:1,result:result({ratio:.0000016})}],1,'lower',{benchmark:{target:.00001}}));
 assert.equal(text(findAll(chart,node=>hasClass(node,'qm-annual-value'))[0]),'0,00016%');
 const marker=findAll(chart,node=>attr(node,'data-qm-threshold')==='limit')[0];
 const markerWeight=Number(attr(marker,'style').split(':')[1]);
 const bar=findAll(chart,node=>node.tagName==='i')[0];
 const barWeight=Number(attr(bar,'style').split(':')[1]);
 assert.ok(markerWeight>barWeight&&markerWeight<1);
});

test('meta de 100% usa metade em 50% e igualdade numérica amarela',()=>{
 const chart=parseFragment(annualColumnChart([.49,.5,.999,1].map((ratio,index)=>({month:index+1,result:result({ratio})})),4,'higher',{benchmark:{target:1}}));
 assert.deepEqual(findAll(chart,node=>attr(node,'data-qm-column')!==undefined).map(node=>attr(node,'data-qm-rate-band')),['green','yellow','yellow','yellow']);
 assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')==='limit').length,4);
 assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')==='half').length,4);
 assert.match(text(chart),/50% da meta: 50,00%/);
});

test('meta zero mantém zero verde e qualquer valor positivo vermelho',()=>{
 const chart=parseFragment(annualColumnChart([0,.0001].map((ratio,index)=>({month:index+1,result:result({ratio})})),2,'lower',{benchmark:{target:0}}));
 assert.deepEqual(findAll(chart,node=>attr(node,'data-qm-column')!==undefined).map(node=>attr(node,'data-qm-rate-band')),['green','red']);
 assert.equal(findAll(chart,node=>attr(node,'data-qm-threshold')==='half').length,0);
});

test('a referência tem fonte acessível e conteúdo escapado',()=>{
 const benchmark={target:.1,originLabel:'Meta <img>',criterion:'Critério <script>',sources:[{title:'Fonte <svg>',url:'https://example.org/ref?a=1&b=2'},{title:'Inválida',url:'javascript:alert(1)'}]};
 const chart=parseFragment(annualColumnChart([{month:1,result:result()}],1,'lower',{benchmark}));
 assert.equal(findAll(chart,node=>node.tagName==='a').length,1);
 assert.equal(findAll(chart,node=>['img','script','svg'].includes(node.tagName)).length,0);
 assert.match(text(chart),/Critério <script>/);
});

test('o fluxo real colore taxas calculadas sem aprovação e taxas informadas sem aprovar registros',()=>{
 for(const status of ['PROVISIONAL','INFORMED']){
  const definitions=initialDefinitions();
  const months=[4,6,11].map((count,index)=>{
   const inputs=emptyInputs();
   if(status==='INFORMED')inputs.informedRates.QM01=count/1000;
   else{inputs.counts.surgical=1000;inputs.counts.techniqueChanges=count;}
   return {year:2026,month:index+1,inputs,results:calculateMonth(inputs,definitions)};
  });
  const before=structuredClone({definitions,months});
  const chart=parseFragment(annualColumnChart(monthlySeries(months,'QM01',2026),4,'lower',{benchmark:benchmarkForIndicator('QM01')}));
  const columns=findAll(chart,node=>attr(node,'data-qm-column')!==undefined);
  assert.deepEqual(columns.map(node=>attr(node,'data-qm-rate-band')),['green','yellow','red',undefined],status);
  assert.equal(attr(columns[3],'data-state'),'missing');
  assert.deepEqual(months.map(month=>month.results.QM01.status),[status,status,status]);
  assert.deepEqual({definitions,months},before);
  assert.match(attr(columns[0],'aria-label'),status==='PROVISIONAL'?/Definição pendente/:/Taxa informada/);
  assert.match(text(chart),/comparação numérica/);
  assert.doesNotMatch(attr(columns[0],'aria-label'),/favorável|aprovada/);
 }
});

test('cada competência conserva seu limite, sem espalhar uma validação a outro mês',()=>{
 const chart=parseFragment(annualColumnChart([
  {month:1,result:result({ratio:.06}),benchmark:{target:.1,definitionVersion:1,validFrom:'2026-01'}},
  {month:2,result:result({ratio:.06}),benchmark:{target:.2,definitionVersion:2,validFrom:'2026-02'}},
  {month:3,result:result({ratio:.06}),benchmark:{target:null}}
 ],3,'lower',{benchmark:{target:null}}));
 const columns=findAll(chart,node=>attr(node,'data-qm-column')!==undefined);
 assert.deepEqual(columns.map(node=>attr(node,'data-qm-rate-band')),['yellow','green',undefined]);
 assert.match(text(chart),/Limites conforme a competência/);
 assert.match(text(chart),/definição 1.*vigência 2026-01/);
 assert.equal(findAll(columns[2],node=>attr(node,'data-qm-threshold')!==undefined).length,0);
 const recorded=parseFragment(annualColumnChart([
  {month:1,result:result({ratio:.06,target:.1,targetValidated:true,targetSource:'INSTITUTION'})},
  {month:2,result:result({ratio:.06,target:.1,targetValidated:false,targetSource:'INSTITUTION'})}
 ],2,'lower'));
 assert.deepEqual(findAll(recorded,node=>attr(node,'data-qm-column')!==undefined).map(node=>attr(node,'data-qm-rate-band')),['yellow',undefined]);
});

test('precisão distingue metade do limite e não apresenta conformidade incompleta como 100%',()=>{
 const chart=parseFragment(annualColumnChart([{month:1,result:result({ratio:.00006})}],1,'lower',{benchmark:{target:.0001}}));
 assert.match(text(chart),/Limite máximo: ≤ 0,01%/);
 assert.match(text(chart),/50% da meta: 0,005%/);
 const incomplete=parseFragment(indicatorRate(.9999999,'higher',1));
 assert.equal(text(incomplete),'99,99999%');
 assert.equal(attr(incomplete.childNodes[0],'data-qm-rate-band'),'yellow');
 const nearHalf=parseFragment(indicatorRate(.00019996,'lower',.0004));
 assert.equal(text(nearHalf),'0,019996%');
 assert.equal(attr(nearHalf.childNodes[0],'data-qm-rate-band'),'green');
});

test('a faixa numérica mantém igualdade amarela e preserva o comparador estrito da fonte',()=>{
 const benchmark={target:.03,targetInclusive:false};
 const ratios=[.0149,.015,.029999,.03,.031];
 const chart=parseFragment(annualColumnChart(ratios.map((ratio,index)=>({month:index+1,result:result({ratio})})),5,'lower',{benchmark}));
 const columns=findAll(chart,node=>attr(node,'data-qm-column')!==undefined);
 assert.deepEqual(columns.map(node=>attr(node,'data-qm-rate-band')),['green','yellow','yellow','yellow','red']);
 assert.match(text(chart),/Limite máximo: < 3,00%/);
 assert.match(text(chart),/igualdade.*amarela/);
 assert.equal(text(findAll(columns[2],node=>hasClass(node,'qm-annual-value'))[0]),'2,9999%');
 const higher=parseFragment(indicatorRate(.95,'higher',.95,{inclusive:false}));
 assert.equal(attr(higher.childNodes[0],'data-qm-rate-band'),'yellow');
});

test('comparadores diferentes preservam a fonte sem mudar a mesma faixa numérica',()=>{
 const chart=parseFragment(annualColumnChart([
  {month:1,result:result({ratio:.03}),benchmark:{target:.03,targetInclusive:true}},
  {month:2,result:result({ratio:.03}),benchmark:{target:.03,targetInclusive:false}}
 ],2,'lower'));
 assert.deepEqual(findAll(chart,node=>attr(node,'data-qm-column')!==undefined).map(node=>attr(node,'data-qm-rate-band')),['yellow','yellow']);
 assert.match(text(chart),/Limites conforme a competência/);
 assert.match(text(chart),/Jan: ≤ 3,00%/);
 assert.match(text(chart),/Fev: < 3,00%/);
});

test('a referência adotada é identificada como comparação corrente, com fonte e adaptação',()=>{
 const reference=benchmarkForIndicator('QM05');
 const chart=parseFragment(annualColumnChart([{month:1,result:result({ratio:0,definitionVersion:1}),benchmark:reference}],1,'lower'));
 assert.match(text(chart),/Meta SAHMT/);
 assert.match(text(chart),/adaptação institucional/i);
 assert.match(text(chart),/Referência adotada em 07\/12\/2026, aplicada à comparação de todo o período/);
 assert.match(text(chart),/dados e as definições históricas permanecem preservados/);
 assert.ok(findAll(chart,node=>node.tagName==='a').length>0);
 assert.doesNotMatch(text(chart),/vigência 2026-01/);
});
