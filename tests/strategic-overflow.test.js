import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFragment} from 'parse5';
import {annualColumnChart,indicatorRate} from '../src/qmentum-charts.js';
import {classifyChartBand,classifyThreshold,validRatio} from '../src/qmentum-thresholds.js';

const attr=(node,name)=>node.attrs?.find(item=>item.name===name)?.value;
const find=(node,predicate)=>[...(predicate(node)?[node]:[]),...(node.childNodes||[]).flatMap(child=>find(child,predicate))];
const text=node=>node.nodeName==='#text'?node.value:(node.childNodes||[]).map(text).join('');
const columns=tree=>find(tree,node=>attr(node,'data-qm-column')!==undefined);
const value=column=>text(find(column,node=>attr(node,'class')==='qm-annual-value')[0]);
const weight=node=>Number(attr(node,'style').split(':')[1]);
const series=ratios=>ratios.map((ratio,index)=>({month:index+1,result:{ratio,status:'VALID',N:ratio===null?null:ratio*100,D:ratio===null?null:100}}));
const chart=(ratios,options={})=>parseFragment(annualColumnChart(series(ratios),ratios.length,'lower',{benchmark:{target:.95},...options}));

test('overflow is explicit for visual rates while targets and clinical proportions remain bounded',()=>{
 assert.equal(validRatio(1.2),false);
 assert.equal(classifyThreshold(1.2,'lower',.95),null);
 for(const options of [undefined,{allowOverflow:false},{allowOverflow:'true'},{allowOverflow:1}])
  assert.equal(classifyChartBand(1.2,.95,options),null);
 assert.deepEqual(classifyChartBand(1.2,.95,{allowOverflow:true}),{band:'red',target:.95,halfBoundary:.475});
 for(const invalid of [null,undefined,NaN,Infinity,-Infinity,-.1,'1.2'])
  assert.equal(classifyChartBand(invalid,.95,{allowOverflow:true}),null);
 assert.equal(classifyChartBand(1.2,1.1,{allowOverflow:true}),null);
 assert.deepEqual([0,.4749,.475,.95,.9501,1,1.2].map(ratio=>classifyChartBand(ratio,.95,{allowOverflow:true})?.band),
  ['green','green','yellow','yellow','red','red','red']);
 assert.deepEqual([0,1.2].map(ratio=>classifyChartBand(ratio,0,{allowOverflow:true})?.band),['green','red']);
});

test('the opted-in annual chart shows 120 percent with proportional bars and reference lines',()=>{
 const ratios=[0,.4,.475,.95,1.2,null],source=series(ratios),before=structuredClone(source);
 const tree=parseFragment(annualColumnChart(source,source.length,'lower',{benchmark:{target:.95},allowOverflow:true}));
 const items=columns(tree);
 assert.deepEqual(items.map(value),['0,00%','40,00%','47,50%','95,00%','120,00%','—']);
 assert.deepEqual(items.map(item=>attr(item,'data-qm-rate-band')),['green','green','yellow','yellow','red',undefined]);
 assert.equal(attr(items[0],'data-state'),'zero');
 assert.equal(attr(items[5],'data-state'),'missing');
 const overflow=items[4],bar=weight(find(overflow,node=>node.tagName==='i')[0]);
 const limit=weight(find(overflow,node=>attr(node,'data-qm-threshold')==='limit')[0]);
 const half=weight(find(overflow,node=>attr(node,'data-qm-threshold')==='half')[0]);
 assert.ok(half>0&&half<limit&&limit<bar&&bar<1,{half,limit,bar});
 assert.ok(Math.abs(bar/limit-1.2/.95)<1e-12);
 assert.ok(Math.abs(half/limit-.5)<1e-12);
 assert.match(attr(overflow,'aria-label'),/120,00%.*vermelho/);
 assert.deepEqual(source,before);
});

test('default charts still reject over-100 rates and opted-in charts retain missing and invalid values',()=>{
 for(const options of [{},{allowOverflow:false},{allowOverflow:'true'}]){
  const item=columns(chart([1.2],options))[0];
  assert.equal(attr(item,'data-state'),'missing');
  assert.equal(value(item),'—');
  assert.equal(attr(item,'data-qm-rate-band'),undefined);
 }
 assert.equal(indicatorRate(1.2,'lower',.95),'—');
 for(const invalid of [null,undefined,NaN,Infinity,-Infinity,-.1,'1.2']){
  const item=columns(chart([invalid],{allowOverflow:true}))[0];
  assert.equal(attr(item,'data-state'),'missing');
  assert.equal(value(item),'—');
 }
 const noReference=columns(chart([1.2],{benchmark:{target:1.1},allowOverflow:true}))[0];
 assert.equal(value(noReference),'120,00%');
 assert.equal(attr(noReference,'data-qm-rate-band'),undefined);
 assert.equal(find(noReference,node=>attr(node,'data-qm-threshold')!==undefined).length,0);
});

test('overflow keeps provenance, precise values above 100 percent, and the zero-target rule',()=>{
 const informed=[{month:1,result:{ratio:1.2,status:'INFORMED',N:null,D:null}}];
 const tree=parseFragment(annualColumnChart(informed,1,'lower',{benchmark:{target:.95},allowOverflow:true}));
 assert.match(attr(columns(tree)[0],'aria-label'),/120,00%.*Taxa informada \(sem contagens\)/);
 assert.match(text(tree),/O estado do dado permanece identificado/);
 assert.equal(value(columns(chart([1.00000001],{allowOverflow:true}))[0]),'100,000001%');
 const zero=columns(chart([0,1.2],{benchmark:{target:0},allowOverflow:true}));
 assert.deepEqual(zero.map(item=>attr(item,'data-qm-rate-band')),['green','red']);
 assert.equal(find(zero[0],node=>attr(node,'data-qm-threshold')==='half').length,0);
});

test('optional result labels describe strategic counts and empty bases without changing clinical defaults or colors',()=>{
 const source=[
  {month:1,result:{ratio:null,status:'NO_BASE',N:0,D:0}},
  {month:2,result:{ratio:.25,status:'PROVISIONAL',N:1,D:4}},
  {month:3,result:{ratio:1.2,status:'PROVISIONAL',N:12,D:10}},
  {month:4,result:{ratio:.8,status:'INFORMED',N:null,D:null}}
 ];
 const before=structuredClone(source),resultLabels={PROVISIONAL:'Contagens informadas',NO_BASE:'Sem base de cálculo'};
 const options={benchmark:{target:.95},allowOverflow:true};
 const strategic=parseFragment(annualColumnChart(source,4,'lower',{...options,resultLabels}));
 const items=columns(strategic);
 assert.match(attr(items[0],'aria-label'),/Sem base de cálculo/);
 assert.equal(attr(items[0],'data-state'),'missing');
 assert.equal(value(items[0]),'—');
 assert.match(attr(items[1],'aria-label'),/25,00%.*Contagens informadas/);
 assert.match(attr(items[2],'aria-label'),/120,00%.*Contagens informadas/);
 assert.match(attr(items[3],'aria-label'),/Taxa informada \(sem contagens\)/);
 assert.deepEqual(items.map(item=>attr(item,'data-qm-rate-band')),[undefined,'green','red','yellow']);
 assert.match(text(strategic),/Taxas informadas e contagens registradas recebem cores/);
 const clinical=parseFragment(annualColumnChart(source,4,'lower',options));
 assert.match(attr(columns(clinical)[1],'aria-label'),/Definição pendente/);
 assert.match(text(clinical),/Taxas informadas e resultados com definição pendente recebem cores/);
 assert.deepEqual(columns(clinical).map(item=>attr(item,'data-qm-rate-band')),items.map(item=>attr(item,'data-qm-rate-band')));
 assert.deepEqual(source,before);
 assert.deepEqual(resultLabels,{PROVISIONAL:'Contagens informadas',NO_BASE:'Sem base de cálculo'});
});
