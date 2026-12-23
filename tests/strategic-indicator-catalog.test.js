import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGIC_INDICATORS,getStrategicIndicator} from '../src/strategic-indicator-catalog.js';
import {classifyChartBand} from '../src/qmentum-thresholds.js';

const pendingIds=['strategic-faturamento','strategic-eventos-sociais','strategic-satisfacao-dos-clientes','strategic-encaixe-no-ambulatorio','strategic-retorno-no-ambulatorio','strategic-auditoria-consulta-pre-anestesica','strategic-recomendacoes-qmentum'];

test('Planejamento exibe as 13 pastas institucionais na ordem original, sem ROPs',()=>{
 assert.deepEqual(STRATEGIC_INDICATORS.map(item=>item.number),[1,3,4,5,6,7,8,9,10,11,12,13,14]);
 assert.equal(getStrategicIndicator('strategic-controle-de-narcoticos'),null);
 assert.equal(new Set(STRATEGIC_INDICATORS.map(item=>item.id)).size,13);
 assert.deepEqual(STRATEGIC_INDICATORS.filter(item=>item.pendingDefinition).map(item=>item.id),pendingIds);
 for(const item of STRATEGIC_INDICATORS){
  assert.equal(getStrategicIndicator(item.id),item);
  assert.ok(item.title.startsWith(item.number+' – '));
  if(item.pendingDefinition){
   assert.equal(item.benchmark.target,null);
   assert.equal(item.benchmark.referenceType,'PENDING_DEFINITION');
   assert.equal(item.direction,null);
   assert.equal(item.benchmark.sources.length,0);
   assert.equal(classifyChartBand(0,item.benchmark.target),null);
  }else{
   assert.ok(Number.isFinite(item.benchmark.target)&&item.benchmark.target>0&&item.benchmark.target<=1,item.id);
   assert.ok(['higher','lower'].includes(item.direction),item.id);
   assert.equal(item.benchmark.origin,'ADOPTED_INTERNATIONAL_TARGET');
   assert.equal(item.benchmark.targetInclusive,true);
  }
 }
 assert.equal(getStrategicIndicator('not-an-indicator'),null);
});

test('cada meta apresenta fonte primária, fórmula e adaptação visíveis, sem atribuir médias à Qmentum',()=>{
 for(const item of STRATEGIC_INDICATORS.filter(item=>!item.pendingDefinition)){
  const b=item.benchmark;
  assert.ok(['PUBLISHED_TARGET','OBSERVED_REFERENCE','NORMATIVE_REQUIREMENT'].includes(b.referenceType),item.id);
  assert.equal(b.adoptedOn,'2026-12-07');
  assert.equal(b.referenceVersion,'strategic-targets-2026-12-07');
  assert.ok(b.sources.length>0,item.id);
  assert.ok(b.sources.every(source=>source.title&&new URL(source.url).protocol==='https:'),item.id);
  for(const key of ['sourceScope','localScope','adaptation']){
   assert.ok(b[key]?.length>20,`${item.id}: ${key}`);
   assert.ok(b.criterion.includes(b[key]),`${item.id}: ${key} visível`);
  }
  assert.ok(item.definition.numerator.length>15,item.id);
  assert.ok(item.definition.denominator.length>15,item.id);
  assert.ok(item.definition.note.length>15,item.id);
 }
});

test('ocupação conserva a faixa da fonte; comunicação conserva a natureza observada',()=>{
 const occupancy=getStrategicIndicator('strategic-ocupacao-das-agendas');
 assert.equal(occupancy.benchmark.target,.95);
 assert.equal(occupancy.direction,'lower');
 assert.deepEqual(occupancy.benchmark.recommendedRange,{min:.90,max:.95});
 assert.match(occupancy.definition.note,/90.*95/);
 const communication=getStrategicIndicator('strategic-politica-de-comunicacao');
 assert.equal(communication.benchmark.target,.77);
 assert.equal(communication.benchmark.referenceType,'OBSERVED_REFERENCE');
 assert.match(communication.benchmark.adaptation,/instrumento|questionário/);
});

test('as metas numéricas reutilizam exatamente as cores acordadas, inclusive adesão com meta 100%',()=>{
 for(const item of STRATEGIC_INDICATORS.filter(item=>!item.pendingDefinition)){
  const target=item.benchmark.target;
  assert.equal(classifyChartBand(target*.49,target).band,'green',item.id);
  assert.equal(classifyChartBand(target*.5,target).band,'yellow',item.id);
  assert.equal(classifyChartBand(target,target).band,'yellow',item.id);
  if(target<1)assert.equal(classifyChartBand((target+1)/2,target).band,'red',item.id);
 }
});
