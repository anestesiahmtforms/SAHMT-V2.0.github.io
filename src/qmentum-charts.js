import {getIndicator} from './qmentum-catalog.js';
import {RESULT_LABELS,compareResults,percent} from './qmentum-engine.js';
import {classifyChartBand,classifyThreshold,validChartRatio,validRatio,validatedTarget} from './qmentum-thresholds.js';
export const escapeQ=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const MONTHS=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const chartPercentFormatter=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
export const chartPercent=(value,{direction=null,target=null,inclusive=true,boundary=false,allowOverflow=false,higherIsBetter=false}={})=>{
 if(!validChartRatio(value,{allowOverflow}))return '—';
 const classification=classifyThreshold(value,direction,target,{inclusive});
 const visual=classifyChartBand(value,target,{allowOverflow,higherIsBetter});
 const minimumDigits=value>0&&value<.00005?Math.max(2,1-Math.floor(Math.log10(value*100))):2;
 // Preserve a nonzero rate, incomplete compliance, and the visible side of a cutoff.
 for(let digits=boundary?Math.max(12,minimumDigits):minimumDigits;digits<=18;digits++){
  const rounded=Number(value.toFixed(digits+2));
  if(value>0&&rounded===0||value!==1&&rounded===1)continue;
  if(classification&&classifyThreshold(rounded,direction,target,{inclusive})?.band!==classification.band)continue;
  if(visual&&classifyChartBand(rounded,target,{allowOverflow,higherIsBetter})?.band!==visual.band)continue;
  return new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:digits}).format(value);
 }
 return chartPercentFormatter.format(value);
};
const ratePalette={
 red:{fill:'#c33d36',ink:'#8b2926',label:'vermelho: acima de 100% da meta'},
 yellow:{fill:'#e9b52d',ink:'#765307',label:'amarelo: de 50% até 100% da meta'},
 green:{fill:'#329866',ink:'#175c3b',label:'verde: abaixo de 50% da meta'}
};
const higherBandLabels={
 green:'verde: valor igual ou superior à meta',
 yellow:'amarelo: de 50% da meta até abaixo da meta',
 red:'vermelho: valor abaixo de 50% da meta'
};
function ratePresentation(ratio,target,options={}) {
 const classification=classifyChartBand(ratio,target,options);
 if(!classification)return null;
 const {band}=classification,{fill,ink}=ratePalette[band];
 const label=options.higherIsBetter?higherBandLabels[band]:
  target===0&&band==='green'?'verde: valor zero para meta zero':ratePalette[band].label;
 return {label,attributes:` data-qm-rate-band="${band}" style="--qm-rate-fill:${fill};--qm-rate-ink:${ink}"`};
}
export function indicatorRate(ratio,direction,target=null,{inclusive=true}={}) {
 const appearance=ratePresentation(ratio,target);
 const formatted=chartPercent(ratio,{direction,target,inclusive});
 return appearance?`<span class="qm-rate-value"${appearance.attributes} title="${appearance.label}">${formatted}</span>`:formatted;
}
const targetComparison=(direction,inclusive)=>direction==='higher'?(inclusive?'≥':'>'):(inclusive?'≤':'<');
const targetLabel=(target,direction,inclusive=true,exact=false)=>`${exact?'=':targetComparison(direction,inclusive)} ${chartPercent(target,{boundary:true})}`;
const adoptionDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):value;
function benchmarkNotes(benchmark,target,direction,{varying=false,higherIsBetter=false,unreviewed=false,months=[],currentReference=false,resultLabels=RESULT_LABELS}={}) {
 const colorRule=target===null&&!varying?'As colunas ficam neutras enquanto não houver referência numérica aplicável.':
  higherIsBetter?'Cores das colunas: verde para resultado igual ou superior à meta, amarelo de 50% da meta até abaixo da meta e vermelho abaixo de 50% da meta.':
  target===0&&!varying?'Meta zero: valor zero em verde; qualquer valor positivo em vermelho.':
   'Cores pela comparação numérica: verde abaixo de 50% da meta, amarelo de 50% até 100% da meta e vermelho acima de 100% da meta. A igualdade numérica à meta permanece amarela.';
 const sources=(benchmark?.sources||[]).filter(source=>/^https:\/\//.test(source.url||''));
 const unreviewedKinds=resultLabels===RESULT_LABELS?'Taxas informadas e resultados com definição pendente':'Taxas informadas e contagens registradas';
 return `<details class="qm-benchmark-details"><summary>Referência e critério</summary>
  ${benchmark?.originLabel?`<p>${escapeQ(benchmark.originLabel)}</p>`:''}
  ${currentReference?`<p>Referência adotada em ${escapeQ(adoptionDate(benchmark.adoptedOn))}, aplicada à comparação de todo o período exibido. Os dados e as definições históricas permanecem preservados.</p>`:''}
  ${benchmark?.criterion?`<p>${escapeQ(benchmark.criterion)}</p>`:''}
  ${benchmark?.publicationCriterion?`<details><summary>Referência bibliográfica anterior</summary><p>${escapeQ(benchmark.publicationCriterion)}</p></details>`:''}
  <p>${escapeQ(colorRule)}</p>
  ${higherIsBetter&&months.some(({benchmark})=>benchmark.targetInclusive===false)?'<p>Quando a meta exige um valor superior ao limite, a igualdade recebe a cor verde e o resultado é marcado como meta não atingida.</p>':''}
  ${target!==null||varying?'<p>Linha contínua: meta de referência. Linha tracejada: 50% da meta.</p>':''}
  ${unreviewed?`<p>${unreviewedKinds} recebem cores pela comparação numérica. O estado do dado permanece identificado; a cor não aprova os registros.</p>`:''}
  ${varying?`<p>Cada mês usa a referência da sua competência.</p><ul>${months.map(({month,benchmark:reference})=>`<li>${MONTHS[month-1]}: ${reference.target===null?'sem limite':escapeQ(targetLabel(reference.target,direction,reference.targetInclusive,reference.exactTarget))} · ${escapeQ(reference.originLabel||'Meta validada')}${reference.definitionVersion?` · definição ${escapeQ(reference.definitionVersion)}`:''}${reference.validFrom?` · vigência ${escapeQ(reference.validFrom)}`:''}</li>`).join('')}</ul>`:''}
  ${sources.length?`<ul>${sources.map(source=>`<li><a href="${escapeQ(source.url)}" target="_blank" rel="noopener noreferrer">${escapeQ(source.title)}</a></li>`).join('')}</ul>`:''}
 </details>`;
}
const technicalSheetPath=/^(?:https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/view|\/(?:[\w.-]+\/)*assets\/qmentum\/[\w-]+\.pdf)$/;
export function annualColumnChart(series,lastMonth,direction,{zeroPlaceholder=false,benchmark=null,allowOverflow=false,higherIsBetter=false,resultLabels=RESULT_LABELS,technicalSheetUrl=null}={}) {
 const months=series.slice(0,lastMonth);
 const sheetLink=typeof technicalSheetUrl==='string'&&technicalSheetPath.test(technicalSheetUrl)
  ?`<a class="qm-technical-sheet" href="${escapeQ(technicalSheetUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Ficha Técnica (PDF, abre em nova aba)">Ficha Técnica</a>`:'';
 if(!months.length){
  const empty='<p class="qm-annual-empty">Nenhuma competência disponível neste ano.</p>';
  return sheetLink?`<div class="qm-benchmark-with-sheet">${empty}${sheetLink}</div>`:empty;
 }
 const labels={...RESULT_LABELS,...resultLabels};
 direction=direction??getIndicator(months.find(item=>item.result?.indicatorId)?.result.indicatorId)?.direction;
 const references=months.map(item=>{
  const reference=item.benchmark??benchmark??{target:validatedTarget(item.result),originLabel:'Meta institucional validada'};
  return {...reference,target:validRatio(reference.target)?reference.target:null,targetInclusive:reference.targetInclusive!==false};
 });
 const targets=[...new Set(references.map(reference=>`${reference.target}:${reference.targetInclusive}:${reference.exactTarget===true}`))];
 const varying=targets.length>1,target=varying?null:references[0].target;
 const thresholds=references.map(reference=>classifyChartBand(0,reference.target));
 const halfBoundary=varying?null:thresholds[0]?.halfBoundary??null;
 const values=months.map(({result})=>validChartRatio(result?.ratio,{allowOverflow})?result.ratio:null);
 const maximum=Math.max(...values,...thresholds.flatMap(threshold=>threshold?[threshold.target,threshold.halfBoundary]:[]),0)||1;
 const plotWeight=value=>value/maximum/1.15;
 const bandOptions={allowOverflow,higherIsBetter};
 const displayedRates=values.map((value,index)=>chartPercent(value,{direction,target:references[index].target,inclusive:references[index].targetInclusive,...bandOptions}));
 const limitText=reference=>`${reference.exactTarget?'Meta':direction==='higher'?'Limite mínimo':'Limite máximo'}: ${targetLabel(reference.target,direction,reference.targetInclusive,reference.exactTarget)}`;
 const limitLabel=varying?'Limites conforme a competência':target===null?'Limite aceitável: não definido':limitText(references[0]);
 const origins=[...new Set(references.map(reference=>reference.originLabel).filter(Boolean))];
 const notes={...(varying?benchmark:references[0]),originLabel:origins.length===1?origins[0]:varying?'Referências conforme a competência':benchmark?.originLabel};
 const currentReference=!varying&&['ADOPTED_INTERNATIONAL_TARGET','INSTITUTIONAL_TARGET'].includes(notes.origin)&&references.every(reference=>reference.referenceVersion===notes.referenceVersion);
 return `<figure class="qm-annual-chart" aria-label="Evolução mensal">
  <figcaption class="qm-benchmark-caption${sheetLink?' qm-benchmark-with-sheet':''}" data-qm-limit-state="${varying?'varying':target===null?'undefined':'defined'}">
   <div>${escapeQ(limitLabel)}${halfBoundary!==null&&halfBoundary!==target?`<small>50% da meta: ${chartPercent(halfBoundary,{boundary:true})}</small>`:''}${currentReference?`<small data-qm-reference-adopted="${escapeQ(notes.adoptedOn)}">Meta SAHMT · ${escapeQ(notes.shortLabel||'referência adotada')}</small>`:''}</div>
   ${sheetLink}
  </figcaption>
  <ol class="qm-annual-columns">${months.map(({month,result},index)=>{
   const ratio=values[index],label=MONTHS[month-1];
   const state=ratio===null?'missing':ratio===0?'zero':'value';
   const weight=ratio>0?plotWeight(ratio):0;
   const displayedRate=zeroPlaceholder&&ratio===null?'0%':displayedRates[index];
   const reference=references[index],threshold=thresholds[index];
   const appearance=['VALID','PROVISIONAL','INFORMED'].includes(result?.status)?ratePresentation(ratio,reference.target,bandOptions):null;
   const attainment=result?.status==='VALID'&&appearance&&reference.origin==='INSTITUTIONAL_TARGET'
    ? (classifyThreshold(ratio,direction,reference.target,{inclusive:reference.targetInclusive}).band==='red'?' · Meta não atingida':' · Meta atingida') : '';
   const markers=threshold?[
    {kind:'limit',value:threshold.target,label:limitText(reference)},
    ...(threshold.halfBoundary!==threshold.target?[{kind:'half',value:threshold.halfBoundary,label:`50% da meta: ${chartPercent(threshold.halfBoundary,{boundary:true})}`}]:[])
   ].map(marker=>`<span class="qm-annual-limit qm-annual-limit--${marker.kind}" data-qm-threshold="${marker.kind}" style="--qm-threshold-weight:${plotWeight(marker.value)}" title="${escapeQ(marker.label)}" aria-hidden="true"></span>`).join(''):'';
   const detail=ratio===null?labels[result?.status]||'Sem dados':displayedRate+attainment;
   const validation=ratio!==null&&result?.status!=='VALID'?` · ${labels[result?.status]||'Dados não validados'}`:'';
   return `<li data-qm-column="${month}" data-state="${state}"${appearance?.attributes??''} aria-label="${label}: ${escapeQ(detail+validation)}${appearance?` · ${appearance.label}`:''}${varying&&reference.target!==null?` · ${escapeQ(limitText(reference))}`:''}">
    <span class="qm-annual-track">
     ${markers}
     <span class="qm-annual-value"${attainment?` title="${escapeQ(detail)}"`:''}>${displayedRate}</span>
     <i aria-hidden="true" style="--qm-column-weight:${weight}"></i>
    </span>
    <span class="qm-annual-month">${label}</span>
   </li>`;
  }).join('')}</ol>${benchmarkNotes(notes,target,direction,{varying,higherIsBetter,currentReference,resultLabels,unreviewed:months.some(({result})=>validChartRatio(result?.ratio,{allowOverflow})&&result?.status!=='VALID'),months:months.map((item,index)=>({...item,benchmark:references[index]}))})}
 </figure>`;
}
export function monthlyChart(series,{title='Evolução mensal',target=null}={}) {
 const months=MONTHS.map((label,index)=>({label,result:series.find(item=>item.month===index+1)?.result??null}));
 return `<figure class="qm-chart qm-monthly-chart"><figcaption>${escapeQ(title)}</figcaption>${target!==null?`<p class="qm-monthly-target">Meta: ${escapeQ(chartPercent(target))}</p>`:''}<ol class="qm-monthly-bars" aria-label="${escapeQ(title)}: resultados de janeiro a dezembro">${months.map(({label,result})=>{
  const missing=result?.ratio==null;
  const state=RESULT_LABELS[result?.status]||'Sem dados';
  return `<li class="qm-monthly-row qm-monthly-row--${missing?'missing':result.status==='VALID'?'reviewed':'unreviewed'}"><span class="qm-monthly-month">${label}</span><span class="qm-monthly-rail${missing?' qm-monthly-rail--empty':''}" aria-hidden="true">${missing?'':`<span class="qm-monthly-fill" style="width:${result.ratio*100}%"></span>`}${target!==null?`<span class="qm-monthly-target-marker" style="left:${target*100}%"></span>`:''}</span><strong class="qm-monthly-value">${escapeQ(chartPercent(result?.ratio))}</strong><small class="qm-monthly-state">${missing?'Sem resultado · ':''}${escapeQ(state)}</small></li>`;
 }).join('')}</ol><p class="qm-monthly-legend">Verde: calculado com definição aprovada. Âmbar: informado ou provisório. Sem resultado: mês sem barra; não representa 0%.${target!==null?' Traço vertical: meta.':''}</p><details><summary>Valores do gráfico</summary><div class="qm-monthly-table-scroll" tabindex="0" role="region" aria-label="Valores mensais e proveniência"><table><thead><tr><th scope="col">Mês</th><th scope="col">Resultado</th><th scope="col">N / D</th><th scope="col">Estado</th><th scope="col">Fonte</th><th scope="col">Definição</th><th scope="col">Meta</th></tr></thead><tbody>${months.map(({label,result})=>`<tr><th scope="row">${label}</th><td>${escapeQ(chartPercent(result?.ratio))}</td><td>${escapeQ(result?.N??'—')} / ${escapeQ(result?.D??'—')}</td><td>${escapeQ(RESULT_LABELS[result?.status]||'Sem dados')}</td><td>${escapeQ(result?.sourceMode??'—')}</td><td>${escapeQ(result?.definitionVersion??'—')}</td><td>${escapeQ(chartPercent(result?.target))}</td></tr>`).join('')}</tbody></table></div></details></figure>`;
}
export function performanceChart(current,previous) {
 const comparison=compareResults(current,previous);
 const target=current?.status==='VALID'&&current.targetValidated&&current.target!==null?current.target:null;
 if(current?.status!=='VALID'||current.ratio===null||target===null&&!comparison)return '<section class="qm-chart"><h4>Performance</h4><p>Sem comparação válida. São necessários dados revisados e uma meta validada ou período anterior compatível.</p></section>';
 const other=target??previous.ratio;
 return `<figure class="qm-chart"><figcaption>Performance — ${target===null?'comparação histórica':'meta vigente'}</figcaption><svg viewBox="0 0 560 115" role="img" aria-label="Resultado ${chartPercent(current.ratio)}; ${target===null?'anterior':'meta'} ${chartPercent(other)}"><text x="0" y="20">Atual</text><rect x="95" y="5" width="${current.ratio*320}" height="25" fill="#127a80"/><text x="420" y="23">${chartPercent(current.ratio)}</text><text x="0" y="65">${target===null?'Anterior':'Meta'}</text><rect x="95" y="47" width="${other*320}" height="25" fill="#956915"/><text x="420" y="65">${chartPercent(other)}</text></svg><p>Atual: ${current.N}/${current.D}. ${target===null?`Anterior: ${previous.N}/${previous.D}. Variação: ${comparison.points.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})} p.p.`:`Meta: ${chartPercent(target)}; origem ${escapeQ(current.targetSource)}.`}</p></figure>`;
}
export function exportQmentumCsv(months,unitLabel) {
 const rows=[['Unidade','Ano','Mês','Indicador','Numerador','Denominador','Razão','Estado','Fonte','Versão da definição','Versão da entrada','Meta','Meta validada','Legado']];
 for(const month of months)for(const result of Object.values(month.results))rows.push([unitLabel,month.year,month.month,getIndicator(result.indicatorId)?.name??result.indicatorId,result.N,result.D,result.ratio,RESULT_LABELS[result.status],result.sourceMode,result.definitionVersion,month.version,result.target,result.targetValidated,month.inputs.legacyRates[result.indicatorId]?.value??null]);
 const cell=value=>{const raw=String(value??'');return '"'+(/^[=+@-]/.test(raw)?"'"+raw:raw).replaceAll('"','""')+'"';};
 return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
}
