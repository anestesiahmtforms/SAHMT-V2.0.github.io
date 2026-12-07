import {benchmarkForIndicator} from './qmentum-benchmarks.js';
import {classifyThreshold,validRatio} from './qmentum-thresholds.js';

const rateFormat=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:4});

/** Snapshot only the public reference used by a newly generated analysis.
 * Source facts and signatures retain their original definition metadata. */
export function currentAnalysisReference(indicatorId) {
 const reference=benchmarkForIndicator(indicatorId);
 if(!reference)return null;
 const fields=['indicatorId','target','targetInclusive','direction','origin','originLabel','referenceType',
  'referenceVersion','adoptedOn','shortLabel','criterion','sourceScope','localScope','adaptation',
  'sourceNumerator','sourceDenominator','sourceReportedPercent'];
 return {...Object.fromEntries(fields.filter(key=>reference[key]!==undefined).map(key=>[key,reference[key]])),
  comparisonBasis:'CURRENT_ADOPTED_REFERENCE',sources:reference.sources.map(source=>({...source}))};
}

/** Null means that the data do not support a performance conclusion. */
export function analysisTargetAttained(result,reference) {
 if(result?.status!=='VALID'||!Number.isFinite(result.D)||result.D<=0||!reference)return null;
 const classification=classifyThreshold(result.ratio,reference.direction,reference.target,{inclusive:reference.targetInclusive});
 return classification?classification.band!=='red':null;
}

/** Words keep strict operators compatible with the analysis text validators. */
export function analysisReferenceTargetLabel(reference) {
 if(!reference||!validRatio(reference.target))return 'Sem referência aplicável';
 const inclusive=reference.targetInclusive!==false;
 const comparator=reference.direction==='higher'?(inclusive?'pelo menos':'superior a'):(inclusive?'até':'inferior a');
 return `${comparator} ${rateFormat.format(reference.target)}`;
}
