import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validRatio,classifyThreshold,validatedTarget} from '../src/qmentum-thresholds.js';

test('ratios accept finite proportions without coercion or rounding',()=>{
 for(const value of [0,.000000001,.5,1])assert.equal(validRatio(value),true);
 for(const value of [null,undefined,NaN,Infinity,-Infinity,-.00001,1.00001,'0.5',true,false,[],{}]){
  assert.equal(validRatio(value),false,String(value));
 }
});

test('lower-is-better thresholds retain yellow at half and at the limit',()=>{
 const cases=[[0,'green'],[.049999999,'green'],[.05,'yellow'],[.050000001,'yellow'],[.099999999,'yellow'],[.1,'yellow'],[.100000001,'red'],[1,'red']];
 for(const [ratio,band] of cases){
  assert.deepEqual(classifyThreshold(ratio,'lower',.1),{band,target:.1,halfBoundary:.05},String(ratio));
 }
});

test('higher-is-better thresholds classify the failure complement without reversing quality',()=>{
 const cases=[[0,'red'],[.949999999,'red'],[.95,'yellow'],[.950000001,'yellow'],[.974999999,'yellow'],[.975,'yellow'],[.975000001,'green'],[1,'green']];
 for(const [ratio,band] of cases){
  assert.deepEqual(classifyThreshold(ratio,'higher',.95),{band,target:.95,halfBoundary:.975},String(ratio));
 }
});

test('QM11 keeps exact 99.25% compliance yellow and distinguishes its immediate neighbours',()=>{
 const target=.985,half=1-75/10000;
 const adjacent=step=>{
  const view=new DataView(new ArrayBuffer(8));
  view.setFloat64(0,half);
  view.setBigUint64(0,view.getBigUint64(0)+step);
  return view.getFloat64(0);
 };
 assert.equal(half,.9925);
 const below=adjacent(-1n),above=adjacent(1n);
 assert.ok(below<half&&above>half);
 for(const inclusive of [true,false]){
  for(const [ratio,band] of [[below,'yellow'],[half,'yellow'],[above,'green']]){
   assert.deepEqual(classifyThreshold(ratio,'higher',target,{inclusive}),{band,target,halfBoundary:.9925});
  }
 }
});

test('decimal midpoint supports exponential targets and preserves zero and complete-compliance endpoints',()=>{
 const cases=[[0,.5],[1e-7,.50000005],[2.5e-7,.500000125],[1.23e-12,.500000000000615],[Number.MIN_VALUE,.5],[1,1]];
 for(const [target,halfBoundary] of cases){
  assert.deepEqual(classifyThreshold(halfBoundary,'higher',target),{
   band:target===1?'green':'yellow',target,halfBoundary
  },String(target));
 }
});

test('zero tolerated events and complete effectiveness have no artificial yellow band',()=>{
 assert.deepEqual(classifyThreshold(0,'lower',0),{band:'green',target:0,halfBoundary:0});
 assert.equal(classifyThreshold(Number.MIN_VALUE,'lower',0).band,'red');
 assert.deepEqual(classifyThreshold(1,'higher',1),{band:'green',target:1,halfBoundary:1});
 assert.equal(classifyThreshold(1-Number.EPSILON,'higher',1).band,'red');
 assert.deepEqual(classifyThreshold(.5,'lower',1),{band:'yellow',target:1,halfBoundary:.5});
 assert.deepEqual(classifyThreshold(.5,'higher',0),{band:'yellow',target:0,halfBoundary:.5});
});

test('small mortality-scale proportions are evaluated before display rounding',()=>{
 const cases=[[.0000079999,'green'],[.000008,'yellow'],[.0000159999,'yellow'],[.000016,'yellow'],[.0000160001,'red']];
 for(const [ratio,band] of cases){
  assert.deepEqual(classifyThreshold(ratio,'lower',.000016),{band,target:.000016,halfBoundary:.000008});
 }
});

test('missing or invalid data and directions never receive a performance color',()=>{
 const invalid=[null,undefined,NaN,Infinity,-Infinity,-.01,1.01,'0.05',false,[],{}];
 for(const value of invalid){
  assert.equal(classifyThreshold(value,'lower',.1),null);
  assert.equal(classifyThreshold(.05,'lower',value),null);
  assert.equal(classifyThreshold(value,'higher',.9),null);
  assert.equal(classifyThreshold(.95,'higher',value),null);
 }
 for(const direction of [null,undefined,'LOWER','HIGHER','',false,{}]){
  assert.equal(classifyThreshold(.05,direction,.1),null);
 }
});

test('classification remains fixed when other months or their order change',()=>{
 const baseline=classifyThreshold(.02,'lower',.05);
 for(const series of [[.02],[.001,.02,.04],[.9,.02,0],[1,.7,.02,.03]]){
  for(const ratio of series)classifyThreshold(ratio,'lower',.05);
  assert.deepEqual(classifyThreshold(.02,'lower',.05),baseline);
  assert.equal(baseline.band,'green');
 }
});

test('only explicitly validated institutional or worksheet targets are usable',()=>{
 for(const targetSource of ['INSTITUTION','WORKSHEET']){
  for(const target of [0,.000016,.95,1]){
   const result=Object.freeze({target,targetSource,targetValidated:true});
   assert.equal(validatedTarget(result),target);
  }
 }
 for(const targetSource of ['NONE','INTERNATIONAL','institution','',null,undefined]){
  assert.equal(validatedTarget({target:.95,targetSource,targetValidated:true}),null);
 }
 for(const targetValidated of [false,undefined,null,'true',1]){
  assert.equal(validatedTarget({target:.95,targetSource:'INSTITUTION',targetValidated}),null);
 }
 for(const target of [null,undefined,NaN,Infinity,-.01,1.01,'0.95']){
  assert.equal(validatedTarget({target,targetSource:'INSTITUTION',targetValidated:true}),null);
 }
 assert.equal(validatedTarget(null),null);
 assert.equal(validatedTarget(undefined),null);
 assert.equal(validatedTarget({}),null);
});

test('strict upper limits reject equality while retaining the attention boundary',()=>{
 const cases=[[0,'green'],[.002499999,'green'],[.0025,'yellow'],[.004999999,'yellow'],[.005,'red'],[.005000001,'red']];
 for(const [ratio,band] of cases){
  assert.deepEqual(classifyThreshold(ratio,'lower',.005,{inclusive:false}),{band,target:.005,halfBoundary:.0025},String(ratio));
 }
 assert.equal(classifyThreshold(.005,'lower',.005).band,'yellow');
 assert.equal(classifyThreshold(1,'lower',1,{inclusive:false}).band,'red');
 assert.equal(classifyThreshold(1-Number.EPSILON,'lower',1,{inclusive:false}).band,'yellow');
});

test('strict lower limits reject equality for higher-is-better indicators',()=>{
 const cases=[[.949999999,'red'],[.95,'red'],[.950000001,'yellow'],[.975,'yellow'],[.975000001,'green'],[1,'green']];
 for(const [ratio,band] of cases){
  assert.deepEqual(classifyThreshold(ratio,'higher',.95,{inclusive:false}),{band,target:.95,halfBoundary:.975},String(ratio));
 }
 assert.equal(classifyThreshold(.95,'higher',.95).band,'yellow');
 assert.equal(classifyThreshold(0,'higher',0,{inclusive:false}).band,'red');
 assert.equal(classifyThreshold(Number.MIN_VALUE,'higher',0,{inclusive:false}).band,'yellow');
});

test('impossible strict extremes classify every valid proportion as red',()=>{
 for(const ratio of [0,Number.MIN_VALUE,.5,1-Number.EPSILON,1]){
  assert.deepEqual(classifyThreshold(ratio,'lower',0,{inclusive:false}),{band:'red',target:0,halfBoundary:0});
  assert.deepEqual(classifyThreshold(ratio,'higher',1,{inclusive:false}),{band:'red',target:1,halfBoundary:1});
 }
});

test('comparison options default to inclusive and reject invalid option types',()=>{
 const expected={band:'yellow',target:.1,halfBoundary:.05};
 for(const options of [undefined,{},Object.create(null),{inclusive:undefined},{inclusive:true}]){
  assert.deepEqual(classifyThreshold(.1,'lower',.1,options),expected);
 }
 for(const options of [null,true,false,0,1,'strict',[],new Date(0),new Map(),()=>{}]){
  assert.equal(classifyThreshold(.1,'lower',.1,options),null);
 }
 for(const inclusive of [null,0,1,'true','false',NaN,[],{}]){
  assert.equal(classifyThreshold(.1,'lower',.1,{inclusive}),null);
 }
 for(const ratio of [null,NaN,-.1,1.1]){
  assert.equal(classifyThreshold(ratio,'lower',.1,{inclusive:false}),null);
 }
});
