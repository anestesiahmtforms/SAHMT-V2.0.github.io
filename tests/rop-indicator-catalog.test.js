import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../src/rop-indicator-catalog.js';

const existingIds=[
 'responsabilizacao-qualidade','gestao-incidentes','relatorios-trimestrais','divulgacao-incidentes',
 'identificacao-paciente','abreviacoes-perigosas','conciliacao-prioridade','conciliacao-internados',
 'conciliacao-ambulatorio','cirurgia-segura','transferencia-informacoes',
 'eletrolitos-concentrados','alta-vigilancia','bomba-de-infusao','narcoticos',
 'manutencao-preventiva','capacitacao-seguranca','violencia-trabalho','plano-seguranca',
 'aderencia-higiene','capacitacao-higiene','profilaxia-tev'
];

test('o catálogo preserva os 22 identificadores persistidos e a ordem das seis áreas',()=>{
 assert.deepEqual(catalog.ropIndicatorIds,existingIds);
 assert.deepEqual(catalog.ropIndicatorAreas.map(area=>[area.id,area.items.length]),[
  ['cultura',4],['comunicacao',7],['medicamentos',4],['forca-de-trabalho',4],['controle-de-infeccao',2],['avaliacao-de-riscos',1]
 ]);
 assert.deepEqual(catalog.ROP_INDICATORS?.map(item=>item.id),existingIds);
 for(const area of catalog.ropIndicatorAreas)for(const [id,title] of area.items){
  const item=catalog.getRopIndicator(id);
  assert.equal(item.title,title);assert.equal(item.areaId,area.id);assert.equal(item.areaTitle,area.title);
 }
});

test('as metas são adesão integral derivada, com procedência auditável e sem média inventada',()=>{
 assert.ok(Object.isFrozen(catalog.ROP_INDICATORS));
 for(const item of catalog.ROP_INDICATORS){
  assert.equal(item.direction,'higher');assert.equal(item.pendingDefinition,false);
  assert.ok(['monthly','quarterly','annual'].includes(item.periodicity));
  const ref=item.benchmark;
  assert.equal(ref.target,1);assert.equal(ref.targetInclusive,true);
  assert.equal(ref.origin,'ADOPTED_INTERNATIONAL_TARGET');
  assert.equal(ref.referenceType,'NORMATIVE_REQUIREMENT');
  assert.equal(ref.referenceVersion,'rop-targets-2026-12-07');assert.equal(ref.adoptedOn,'2026-12-07');
  for(const key of ['originLabel','shortLabel','sourceScope','localScope','adaptation','criterion'])assert.ok(ref[key]?.trim(),`${item.id}: ${key}`);
  assert.match(ref.originLabel,/derivada/i);assert.match(ref.adaptation,/não é média/i);
  assert.ok(ref.sources.length>=1);
  for(const source of ref.sources){assert.equal(new URL(source.url).protocol,'https:');assert.ok(source.title);assert.ok(Object.isFrozen(source));}
  assert.ok(ref.sources.some(source=>/2021/.test(source.title)&&/2021_rop_handbook\.pdf#page=\d+$/.test(source.url)));
  for(const object of [item,ref,ref.sources,item.definition])assert.ok(Object.isFrozen(object));
  for(const key of ['numerator','denominator','note'])assert.ok(item.definition[key]?.trim(),`${item.id}: ${key}`);
  assert.match(item.definition.note,/sem base de cálculo/i);
 }
});

test('obrigações trimestrais e anuais só contam quando devidas, sem fabricar resultados nos outros meses',()=>{
 const quarterly=catalog.getRopIndicator('relatorios-trimestrais');
 assert.equal(quarterly.periodicity,'quarterly');
 assert.match(quarterly.definition.denominator,/devid[oa]s/i);
 assert.match(quarterly.definition.note,/vencimento/i);assert.match(quarterly.definition.note,/futur[oa]s/i);
 const plan=catalog.getRopIndicator('plano-seguranca');
 assert.equal(plan.periodicity,'annual');assert.match(plan.definition.denominator,/devid[oa]s/i);
 assert.match(plan.definition.note,/ciclo anual.*local/i);assert.match(plan.definition.note,/futur[oa]s/i);
 assert.equal(catalog.getRopIndicator('capacitacao-seguranca').periodicity,'annual');
});

test('as definições preservam conformidade e distinguem elegibilidade e recortes específicos de segurança',()=>{
 assert.match(catalog.getRopIndicator('gestao-incidentes').definition.note,/não.*incidência/i);
 assert.match(catalog.getRopIndicator('gestao-incidentes').definition.note,/proporcional/i);
 assert.match(catalog.getRopIndicator('conciliacao-ambulatorio').definition.note,/medicamentosa.*componente relevante/i);
 assert.match(catalog.getRopIndicator('profilaxia-tev').definition.note,/contraindicaç/i);
 assert.match(catalog.getRopIndicator('profilaxia-tev').definition.note,/não.*anticoagul/i);
 assert.match(catalog.getRopIndicator('bomba-de-infusao').definition.note,/DERS/);
 assert.match(catalog.getRopIndicator('aderencia-higiene').definition.denominator,/oportunidades/i);
 assert.match(catalog.getRopIndicator('aderencia-higiene').definition.note,/mesma oportunidade/i);
});

test('busca desconhecida não atribui uma meta nem altera o catálogo legado',()=>{
 assert.equal(catalog.getRopIndicator('unknown'),null);
 assert.equal(catalog.getRopIndicator('rop-identificacao-paciente'),null);
 assert.equal(catalog.getRopIndicator('__proto__'),null);
 assert.strictEqual(catalog.getRopIndicator(existingIds[0]),catalog.ROP_INDICATORS[0]);
 assert.deepEqual(catalog.ropIndicatorIds,existingIds);
});
