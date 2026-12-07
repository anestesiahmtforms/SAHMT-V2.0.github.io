import test from 'node:test';
import assert from 'node:assert/strict';
import {QMENTUM_IDS,initialDefinitions} from '../src/qmentum-catalog.js';
import {QMENTUM_BENCHMARKS,benchmarkForIndicator} from '../src/qmentum-benchmarks.js';

// Independently transcribed from the approved reference table, in proportions.
const expectedReferences={
 QM01:{target:.01,inclusive:true,direction:'lower',type:'PUBLISHED_TARGET',source:'PMC11042104'},
 QM02:{target:.0074,inclusive:true,direction:'lower',type:'OBSERVED_REFERENCE',source:'30288736'},
 QM03:{target:.98,inclusive:true,direction:'higher',type:'OBSERVED_REFERENCE',source:'26853119'},
 QM04:{target:.0011,inclusive:true,direction:'lower',type:'OBSERVED_REFERENCE',source:'0389c81b20b429938adec11a62dd04b045930c9a.pdf'},
 QM05:{target:.03,inclusive:false,direction:'lower',type:'PUBLISHED_TARGET',source:'DossieValor2025.pdf#page=108'},
 QM06:{target:.01,inclusive:false,direction:'lower',type:'PUBLISHED_TARGET',source:'reports/6782/content/index.html'},
 QM07:{target:1,inclusive:true,direction:'higher',type:'PUBLISHED_TARGET',source:'RCoA%20Audit%20Recipe%20Book_Combined_Final_23_09_24.pdf#page=81'},
 QM08:{target:0,inclusive:true,direction:'lower',type:'PUBLISHED_TARGET',source:'10.1007/s00125-026-06838-8'},
 QM09:{target:.05,inclusive:false,direction:'lower',type:'PUBLISHED_TARGET',source:'reports/6782/content/index.html'},
 QM10:{target:.0003,inclusive:true,direction:'lower',type:'OBSERVED_REFERENCE',source:'NAP7-Summary2024.pdf'},
 QM11:{target:.985,inclusive:true,direction:'higher',type:'OBSERVED_REFERENCE',source:'RCoA%20Audit%20Recipe%20Book_Combined_Final_23_09_24.pdf#page=262'},
 QM12:{target:.95,inclusive:true,direction:'higher',type:'PUBLISHED_TARGET',source:'DossieValor2025.pdf#page=108'},
 QM13:{target:1,inclusive:true,direction:'higher',type:'NORMATIVE_REQUIREMENT',source:'nice.org.uk/guidance/ng180/'},
 QM14:{target:.99,inclusive:true,direction:'higher',type:'PUBLISHED_TARGET',source:'PMC11042104'},
 QM15:{target:0,inclusive:true,direction:'lower',type:'PUBLISHED_TARGET',source:'PMC11042104'},
 QM16:{target:0,inclusive:true,direction:'lower',type:'PUBLISHED_TARGET',source:'PMC11042104'},
 QM17:{target:.90,inclusive:true,direction:'higher',type:'PUBLISHED_TARGET',source:'siriolibanes.org.br/quem-somos/qualidade-e-seguranca'},
 QM18:{target:1,inclusive:true,direction:'higher',type:'NORMATIVE_REQUIREMENT',source:'2021_rop_handbook.pdf'}
};

test('as dezoito referências retornam a meta, o comparador e o tipo de evidência adotados',()=>{
 assert.deepEqual(Object.keys(QMENTUM_BENCHMARKS),QMENTUM_IDS);
 assert.deepEqual(Object.keys(expectedReferences),QMENTUM_IDS);
 for(const [id,expected] of Object.entries(expectedReferences)){
  const reference=benchmarkForIndicator(id);
  assert.equal(reference.target,expected.target,id);
  assert.equal(reference.limit,expected.target,id);
  assert.equal(reference.targetInclusive,expected.inclusive,id);
  assert.equal(reference.direction,expected.direction,id);
  assert.equal(reference.referenceType,expected.type,id);
  assert.equal(reference.origin,'ADOPTED_INTERNATIONAL_TARGET',id);
  assert.ok(reference.sources.some(source=>source.url.includes(expected.source)),id);
 }
 assert.equal(benchmarkForIndicator('unknown'),null);
});

test('todas as metas expõem fonte, data, recorte original e adaptação para a ficha exibida',()=>{
 for(const id of QMENTUM_IDS){
  const reference=benchmarkForIndicator(id);
  assert.equal(reference.adoptedOn,'2026-12-07',id);
  assert.equal(reference.referenceVersion,'international-targets-2026-12-07',id);
  assert.ok(reference.sources.length>0,id);
  assert.ok(reference.sources.every(source=>source.title&&new URL(source.url).protocol==='https:'),id);
  for(const field of ['sourceScope','localScope','adaptation']){
   assert.ok(reference[field]?.length>20,`${id}: ${field}`);
   assert.ok(reference.criterion.includes(reference[field]),`${id}: ${field} visível`);
  }
 }
});

test('a origem visível distingue meta publicada, resultado observado e exigência normativa',()=>{
 const labels={
  PUBLISHED_TARGET:'Meta publicada adotada — adaptação institucional',
  OBSERVED_REFERENCE:'Referência observada adotada como meta — adaptação institucional',
  NORMATIVE_REQUIREMENT:'Adesão integral derivada de recomendação internacional'
 };
 const shortDescriptors={
  PUBLISHED_TARGET:'meta publicada adaptada',
  OBSERVED_REFERENCE:'referência observada adotada como meta',
  NORMATIVE_REQUIREMENT:'adesão integral derivada'
 };
 const counts={PUBLISHED_TARGET:0,OBSERVED_REFERENCE:0,NORMATIVE_REQUIREMENT:0};
 for(const id of QMENTUM_IDS){
  const reference=benchmarkForIndicator(id);
  assert.equal(reference.originLabel,labels[reference.referenceType],id);
  assert.ok(reference.shortLabel.includes(shortDescriptors[reference.referenceType]),id);
  counts[reference.referenceType]++;
 }
 assert.deepEqual(counts,{PUBLISHED_TARGET:11,OBSERVED_REFERENCE:5,NORMATIVE_REQUIREMENT:2});
});

test('QM03 conserva o arredondamento publicado sem apresentar 98% como fração exata',()=>{
 const reference=benchmarkForIndicator('QM03');
 assert.equal(reference.target,.98);
 assert.equal(reference.sourceNumerator,81);
 assert.equal(reference.sourceDenominator,83);
 assert.equal(reference.sourceReportedPercent,98);
 assert.ok(reference.sourceNumerator/reference.sourceDenominator<reference.target);
 assert.equal(reference.referenceType,'OBSERVED_REFERENCE');
});

test('metas correntes ignoram definições históricas, inclusive antigas metas locais validadas',()=>{
 const definitions=initialDefinitions();
 for(const id of QMENTUM_IDS){
  const current=benchmarkForIndicator(id);
  const historical=[
   definitions.items[id],
   {target:.08,targetValidated:true,targetSource:'INSTITUTION'},
   {target:.98,targetValidated:true,targetSource:'WORKSHEET'},
   {target:.95,targetValidated:false,targetSource:'WORKSHEET'},
   {target:.08,targetValidated:'true',targetSource:'INSTITUTION'},
   {target:.08,targetValidated:true,targetSource:'NONE'},
   {target:1,targetValidated:true},
   {target:0,targetValidated:true,targetSource:'INSTITUTION'},
   null
  ];
  for(const candidate of historical){
   const before=candidate&&structuredClone(candidate);
   assert.deepEqual(benchmarkForIndicator(id,candidate),current,id);
   assert.deepEqual(candidate,before,`${id}: histórico preservado`);
  }
 }
});
