import {benchmarkForIndicator} from './qmentum-benchmarks.js';

// Proportions for the SAHMT dashboard. Published references retain their own thresholds.
const goals = {
 QM01: {target:.05},
 QM02: {target:.02},
 QM03: {target:.99, strict:true},
 QM04: {target:.003, strict:true},
 QM05: {target:.20, strict:true},
 QM06: {target:.20},
 QM07: {target:.90},
 QM08: {target:.05},
 QM09: {target:.10, strict:true},
 QM10: {target:.0013},
 QM11: {target:.99, strict:true},
 QM12: {target:.95, strict:true, scope:'Consulta pré-anestésica ambulatorial em procedimentos eletivos'},
 QM13: {target:.99, strict:true, scope:'Excelência'},
 QM14: {target:.95, strict:true},
 QM15: {target:.0000001, scope:'Procedimentos eletivos · seguimento de 48 horas'},
 QM16: {target:.0000001, scope:'Procedimentos eletivos · seguimento de 30 dias'},
 QM17: {target:.90},
 QM18: {target:.95}
};

export function dashboardGoal(id) {
 const reference = benchmarkForIndicator(id);
 const goal = goals[id];
 if (!goal || !reference) return reference;
 return {
  indicatorId:id, target:goal.target, direction:reference.direction, targetInclusive:!goal.strict,
  origin:'INSTITUTIONAL_TARGET', adoptedOn:'2026-12-08', referenceVersion:'sahmt-targets-2026-12-08',
  shortLabel:goal.scope || 'Meta institucional', originLabel:'Meta definida pelo SAHMT',
  criterion:goal.scope || '',
  sources:reference.sources, publicationCriterion:reference.criterion
 };
}

export const fastingIndicator = {
 name:'Pacientes em pré-operatório com jejum de até 8 horas',
 benchmark:{
  target:1, targetInclusive:true, exactTarget:true, direction:'higher', origin:'INSTITUTIONAL_TARGET',
  adoptedOn:'2026-12-08', referenceVersion:'sahmt-targets-2026-12-08',
  shortLabel:'Jejum de até 8 horas', originLabel:'Meta definida pelo SAHMT',
  criterion:'Proporção de pacientes avaliados no pré-operatório com jejum de até 8 horas.'
 }
};
