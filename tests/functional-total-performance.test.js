import test from 'node:test';
import assert from 'node:assert/strict';
import parse5 from 'parse5';
import {activityFromRanking,normalizePercentage,buildFunctionalTotalPerformance,formatPerformancePercentage,renderFunctionalTotalPerformance} from '../src/functional-total-performance.js';

const attributes=node=>Object.fromEntries((node.attrs??[]).map(({name,value})=>[name,value]));
const nodes=(root,match)=>[...(match(root)?[root]:[]),...(root.childNodes??[]).flatMap(child=>nodes(child,match))];
const textContent=node=>node.value??(node.childNodes??[]).map(textContent).join('');
const withAttribute=(root,key)=>nodes(root,node=>Object.hasOwn(attributes(node),key));
const markup=options=>parse5.parseFragment(renderFunctionalTotalPerformance(options));

test('normalização aceita somente números finitos entre zero e 100, sem coerção ou arredondamento',()=>{
 for(const value of [0,100,40.01,60.01,40.003125])assert.equal(normalizePercentage(value),value);
 for(const value of [null,undefined,'0','40.01','',true,false,[],{},new Number(40),NaN,Infinity,-Infinity,-.01,100.01])
  assert.equal(normalizePercentage(value),null);
 assert.equal(Object.is(normalizePercentage(-0),0),true);
});

test('média ponderada conserva os dois percentuais e inclui zero e 100 como valores válidos',()=>{
 assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:0,functionalPercentage:100}),
  {activityPercentage:0,functionalPercentage:100,finalPercentage:30,tone:'low'});
 assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:100,functionalPercentage:0}),
  {activityPercentage:100,functionalPercentage:0,finalPercentage:70,tone:'high'});
 assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:0,functionalPercentage:0}),
  {activityPercentage:0,functionalPercentage:0,finalPercentage:0,tone:'low'});
 assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:100,functionalPercentage:100}),
  {activityPercentage:100,functionalPercentage:100,finalPercentage:100,tone:'high'});
 assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:80.25,functionalPercentage:91.75}),
  {activityPercentage:80.25,functionalPercentage:91.75,finalPercentage:83.7,tone:'high'});
});

test('faixas respeitam as fronteiras exatas de 40, 40.01, 60 e 60.01',()=>{
 for(const [percentage,tone] of [[40,'low'],[40.01,'medium'],[60,'medium'],[60.01,'high']]){
  const result=buildFunctionalTotalPerformance({activityPercentage:percentage,functionalPercentage:percentage});
  assert.equal(result.finalPercentage,percentage);assert.equal(result.tone,tone);
 }
 assert.equal(buildFunctionalTotalPerformance({activityPercentage:15,functionalPercentage:65}).tone,'low');
 assert.equal(buildFunctionalTotalPerformance({activityPercentage:40,functionalPercentage:80}).tone,'medium');
});

test('a média e a faixa usam a precisão original, mesmo quando a apresentação arredonda para uma fronteira',()=>{
 const above40=buildFunctionalTotalPerformance({activityPercentage:40,functionalPercentage:40.0078125});
 assert.equal(above40.finalPercentage,40.00234375);assert.equal(above40.tone,'medium');
 assert.equal(formatPerformancePercentage(above40.finalPercentage),'40%');
 const above60=buildFunctionalTotalPerformance({activityPercentage:60,functionalPercentage:60.0078125});
 assert.equal(above60.finalPercentage,60.00234375);assert.equal(above60.tone,'high');
 assert.equal(formatPerformancePercentage(above60.finalPercentage),'60%');
});

test('um dado ausente ou inválido deixa o resultado pendente, preservando o outro dado válido',()=>{
 for(const missing of [undefined,null,'50',NaN,Infinity,-1,101]){
  assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:0,functionalPercentage:missing}),
   {activityPercentage:0,functionalPercentage:null,finalPercentage:null,tone:'pending'});
  assert.deepEqual(buildFunctionalTotalPerformance({activityPercentage:missing,functionalPercentage:100}),
   {activityPercentage:null,functionalPercentage:100,finalPercentage:null,tone:'pending'});
 }
 assert.deepEqual(buildFunctionalTotalPerformance({}),
  {activityPercentage:null,functionalPercentage:null,finalPercentage:null,tone:'pending'});
 assert.deepEqual(buildFunctionalTotalPerformance(),
  {activityPercentage:null,functionalPercentage:null,finalPercentage:null,tone:'pending'});
});

test('apresentação usa vírgula decimal pt-BR, até duas casas, símbolo de percentual e travessão para inválidos',()=>{
 for(const [value,expected] of [[0,'0%'],[100,'100%'],[12.5,'12,5%'],[12.3456,'12,35%'],[40.01,'40,01%'],[-0,'0%']])
  assert.equal(formatPerformancePercentage(value),expected);
 for(const value of [null,undefined,'0',NaN,Infinity,-1,101])assert.equal(formatPerformancePercentage(value),'—');
});

test('renderer apresenta os dois botões na ordem solicitada e a média final acessível',()=>{
 const dom=markup({activityPercentage:80,functionalPercentage:60,activityReference:'7 de dezembro de 2026',subjectName:'Pessoa sintética'});
 const buttons=nodes(dom,node=>node.tagName==='button');
 assert.equal(buttons.length,2);
 assert.ok(Object.hasOwn(attributes(buttons[0]),'data-fk-activities'));
 assert.equal(attributes(buttons[1])['data-fk-source'],'functionalAssessment');
 assert.ok(buttons.every(button=>attributes(button).type==='button'));
 assert.match(textContent(buttons[0]),/DESEMPENHO EM ATIVIDADES/);
 assert.match(textContent(buttons[0]),/80%/);
 assert.match(textContent(buttons[1]),/DESEMPENHO FUNCIONAL/);
 assert.match(textContent(buttons[1]),/60%/);
 assert.equal(textContent(nodes(dom,node=>node.tagName==='h3')[0]),'SEU DESEMPENHO FINAL');
 const sphere=withAttribute(dom,'data-fk-final')[0];
 assert.equal(attributes(sphere)['data-tone'],'high');
 assert.equal(attributes(sphere).role,'status');assert.equal(attributes(sphere)['aria-live'],'polite');
 assert.match(textContent(sphere),/74%/);
 assert.match(textContent(dom),/70% do desempenho em atividades \+ 30% do desempenho funcional/);
 assert.match(textContent(dom),/7 de dezembro de 2026/);
 assert.match(textContent(dom),/Atividades: percentual em relação à maior pontuação dos efetivos na consolidação de 7 de dezembro de 2026\./);
 assert.match(attributes(withAttribute(dom,'data-fk-total-performance')[0])['aria-label'],/Pessoa sintética/);
 assert.equal(textContent(nodes(dom,node=>attributes(node).class==='functional-total-subject')[0]),'Pessoa sintética');
});

test('renderer conserva estados de atividades, não inventa zero e dá precedência ao percentual válido',()=>{
 for(const [activityState,expected] of [['loading','Carregando'],['unavailable','Indisponível'],['pending','Aguardando consolidação']]){
  const dom=markup({activityState,functionalPercentage:80});
  const button=withAttribute(dom,'data-fk-activities')[0],sphere=withAttribute(dom,'data-fk-final')[0];
  assert.match(textContent(button),new RegExp(expected));
  assert.doesNotMatch(textContent(button),/0%/);
  assert.equal(attributes(sphere)['data-tone'],'pending');assert.doesNotMatch(textContent(sphere),/\d+%/);
  assert.equal(attributes(button)['aria-busy'],activityState==='loading'?'true':'false');
 }
 const dom=markup({activityState:'loading',activityPercentage:0,functionalPercentage:0});
 assert.match(textContent(withAttribute(dom,'data-fk-activities')[0]),/0%/);
 assert.doesNotMatch(textContent(dom),/Carregando|Aguardando avaliação/);
 assert.equal(attributes(withAttribute(dom,'data-fk-final')[0])['data-tone'],'low');
});

test('renderer mantém avaliação ausente neutra e mostra as faixas contínuas',()=>{
 const partial=markup({activityPercentage:100});
 assert.match(textContent(withAttribute(partial,'data-fk-source')[0]),/Aguardando avaliação/);
 const sphere=withAttribute(partial,'data-fk-final')[0];
 assert.equal(attributes(sphere)['data-tone'],'pending');assert.match(textContent(sphere),/Aguardando avaliação/);
 assert.doesNotMatch(textContent(sphere),/\d+%/);
 const empty=markup({});
 assert.equal(nodes(empty,node=>attributes(node).class==='functional-total-subject').length,0);
 assert.match(textContent(withAttribute(empty,'data-fk-final')[0]),/Aguardando resultados/);
 const legend=withAttribute(empty,'data-fk-final-legend')[0];
 assert.deepEqual(nodes(legend,node=>node.tagName==='li').map(textContent),['≤ 40%','> 40% a ≤ 60%','> 60%']);
 for(const [percentage,tone]of [[40,'low'],[40.01,'medium'],[60,'medium'],[60.01,'high']])
  assert.equal(attributes(withAttribute(markup({activityPercentage:percentage,functionalPercentage:percentage}),'data-fk-final')[0])['data-tone'],tone);
});

test('renderer trata nome e referência como texto, sem criar HTML ou atributos executáveis',()=>{
 const unsafe='<img src=x onerror="alert(1)"> & "Teste"';
 const dom=markup({activityReference:unsafe,subjectName:unsafe});
 assert.equal(nodes(dom,node=>node.tagName==='img'||node.tagName==='script').length,0);
 assert.equal(nodes(dom,node=>Object.keys(attributes(node)).some(name=>/^on/i.test(name))).length,0);
 assert.ok(textContent(dom).includes(unsafe));
 assert.ok(attributes(withAttribute(dom,'data-fk-total-performance')[0])['aria-label'].includes(unsafe));
});

test('abertura funcional pode ser desativada explicitamente sem desativar o acesso às atividades',()=>{
 const locked=markup({canOpenFunctional:false});
 assert.ok(Object.hasOwn(attributes(withAttribute(locked,'data-fk-source')[0]),'disabled'));
 assert.equal(Object.hasOwn(attributes(withAttribute(locked,'data-fk-activities')[0]),'disabled'),false);
 const available=markup({});
 assert.equal(Object.hasOwn(attributes(withAttribute(available,'data-fk-source')[0]),'disabled'),false);
});

test('esfera distingue valores acima de 40 ou 60 mesmo quando duas casas arredondariam para a fronteira',()=>{
 for(const [boundary,tone]of [[40,'medium'],[60,'high']]){
  const dom=markup({activityPercentage:boundary,functionalPercentage:boundary+.0078125});
  const sphere=withAttribute(dom,'data-fk-final')[0];
  assert.equal(attributes(sphere)['data-tone'],tone);
  assert.match(textContent(sphere),new RegExp('>'+boundary+'%'));
 }
});

test('a média usa somente a pontuação consolidada do grupo e da publicação corretos',()=>{
 const cutoff=1797000000000;
 const member=(uid,total)=>({uid,total,updatedAt:cutoff,institutionalGroup:'team'});
 const rank=(...rows)=>({group:'team',rankingMonitor:{cutoff},rows});
 const a=member('a',10.5),b=member('b',18);
 const ranked=(...rows)=>rows.filter(Boolean).map(row=>({...row,group:'EFETIVO',performanceUpdatedAt:row.updatedAt}));
 const read=(...rows)=>activityFromRanking(rank(...rows),'team','a',ranked(...rows));
 const final=(points,functionalPercentage)=>buildFunctionalTotalPerformance({
  activityPercentage:read(member('a',points),b).percentage,functionalPercentage
 }).finalPercentage;
 assert.equal(final(20,100),100);
 assert.equal(final(18,0),70);
 assert.equal(final(9,100),65);
 assert.equal(final(9,80),59);
 assert.deepEqual(read(a,b),{percentage:10.5/18*100,points:10.5,maximum:18,updatedAt:cutoff});
 assert.equal(activityFromRanking(rank(a,b),'team','a',ranked(a,a)),null);
 assert.equal(activityFromRanking(rank(a,b),'team','a',ranked({...a,updatedAt:cutoff-1},b)),null);
 assert.equal(activityFromRanking(rank(a,b),'team','a',ranked(a,{...b,updatedAt:cutoff-1})),null);
 assert.equal(activityFromRanking(rank(a,b),'team','a',ranked(a,member('other',50))),null);
 assert.equal(read(member('a',0),b).percentage,0);
 assert.equal(read(member('a',-1),member('b',-2)).percentage,0);
 assert.equal(read(a,member('b',0)).percentage,100);
 for(const invalid of [[b],[a,a],[a,{...b,updatedAt:cutoff+1}],[a,{...b,institutionalGroup:'resident'}],
   [a,member('b',NaN)],[a,member('b',null)],[member('a','10'),b],[],[a,null]]){
  assert.equal(read(...invalid),null);
 }
 assert.equal(activityFromRanking(rank(a,b),'substitute','a'),null);
 assert.equal(activityFromRanking({group:'team',rows:[a,b]},'team','a'),null);
});

test('Perfil exclusivamente funcional mostra a avaliação sem média ou extrato de atividades',()=>{
 const data={functionalOnly:true,functionalPercentage:82,activityPercentage:5,activityPoints:-3,activityMaximum:40};
 const html=renderFunctionalTotalPerformance(data);
 assert.match(html,/DESEMPENHO FUNCIONAL/);
 assert.match(html,/82%/);
 assert.doesNotMatch(html,/data-fk-activities|data-fk-final|[Aa]tividades|pontos|÷/);
 assert.match(renderFunctionalTotalPerformance({...data,functionalOnly:false}),/data-fk-activities/);
});
