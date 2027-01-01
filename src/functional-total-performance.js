import {canSeeActivityScore} from './activity-eligibility.js';

const percentageFormatter=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function normalizePercentage(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)return null;
 return value===0?0:value;
}

// A publicação individual não inclui todas as contribuições e obrigações.
// Calcule os dois lados da razão com os mesmos totais da lista do grupo.
export function activityFromRanking(ranking,group,subjectUid,rows){
 if(ranking?.code==='FK_FIXED')return ranking.group===group?ranking.fixed.find(row=>row.uid===subjectUid)?.score??null:null;
 const cutoff=ranking?.rankingMonitor?.cutoff;
 const category={team:'EFETIVO',resident:'RESIDENTE',substitute:'SUBSTITUTO'}[group];
 if(!category||ranking?.group!==group||!Array.isArray(rows)||
    !Number.isSafeInteger(cutoff)||cutoff<=0||!Number.isFinite(new Date(cutoff).getTime())||
    !Array.isArray(ranking.rows)||!ranking.rows.length||ranking.rows.length>400)return null;
 const ids=new Set();
 for(const row of ranking.rows){
  if(typeof row?.uid!=='string'||!row.uid||ids.has(row.uid)||row.institutionalGroup!==group||
     row.updatedAt!==cutoff||!Number.isFinite(row.total))return null;
  ids.add(row.uid);
 }
 const seen=new Set();
 let points,maximum=-Infinity;
 for(const row of rows){
  if(!row?.uid||row.group!==category||seen.has(row.uid))return null;
  seen.add(row.uid);
  if(row.total===null)continue;
  if(!Number.isFinite(row.total))return null;
  if(ids.has(row.uid)?row.performanceUpdatedAt!==cutoff:group==='team')return null;
  // An administrator may be looking at someone else's final performance.
  if(canSeeActivityScore(row.uid,subjectUid))maximum=Math.max(maximum,row.total);
  if(row.uid===subjectUid&&ids.has(subjectUid))points=row.total;
 }
 if(points===undefined)return null;
 const percentage=maximum>0?Math.max(0,Math.min(100,points/maximum*100)):0;
 return {percentage,points,maximum,updatedAt:cutoff};
}

export function buildFunctionalTotalPerformance({activityPercentage,functionalPercentage}={}){
 const activity=normalizePercentage(activityPercentage);
 const functional=normalizePercentage(functionalPercentage);
 const tone=activity===null?'pending':activity<=40?'low':activity<=60?'medium':'high';
 return {activityPercentage:activity,functionalPercentage:functional,tone};
}

export function formatPerformancePercentage(value){
 const percentage=normalizePercentage(value);
 return percentage===null?'—':`${percentageFormatter.format(percentage)}%`;
}

export function renderFunctionalTotalPerformance({functionalOnly=false,activityPercentage,functionalPercentage,activityReference='',activityPoints,activityMaximum,activityState='pending',activityGroup='team',subjectName='',canOpenFunctional=true}={}){
 const result=buildFunctionalTotalPerformance({activityPercentage,functionalPercentage});
 const state=typeof activityState==='string'?activityState.toLowerCase():'pending';
 const activityStatus=result.activityPercentage!==null?'ready':state==='loading'?'loading':
  ['unavailable','error'].includes(state)?'unavailable':'pending';
 let activityText=result.activityPercentage!==null?formatPerformancePercentage(result.activityPercentage):
  {loading:'Carregando…',unavailable:'Indisponível',pending:'Aguardando consolidação'}[activityStatus];
 const functionalText=result.functionalPercentage===null?'Aguardando avaliação':formatPerformancePercentage(result.functionalPercentage);
 for(const boundary of [40,60])if(result.activityPercentage>boundary&&activityText===`${boundary}%`)activityText=`>${boundary}%`;
 const band={low:'Faixa vermelha',medium:'Faixa amarela',high:'Faixa verde'}[result.tone];
 const name=typeof subjectName==='string'?subjectName.trim():'';
 const reference=typeof activityReference==='string'?activityReference.trim():'';
 const score=Number.isFinite(activityPoints)&&Number.isFinite(activityMaximum)&&activityStatus==='ready'
  ? '<small>'+activityPoints.toLocaleString('pt-BR',{maximumFractionDigits:6})+(Math.abs(activityPoints)===1?' ponto':' pontos')+' · Maior pontuação do grupo: '+activityMaximum.toLocaleString('pt-BR',{maximumFractionDigits:6})+'</small>':'';
 const groupLabel=activityGroup==='substitute'?'substitutos':activityGroup==='resident'?'residentes':'efetivos';
 return `<section class="functional-total-performance" data-fk-total-performance aria-label="${escapeHtml(name?'Desempenho de '+name:'Desempenho')}">
  ${name?`<p class="functional-total-subject">${escapeHtml(name)}</p>`:''}
  <div class="functional-total-actions">
${functionalOnly?'':`   <button type="button" class="functional-total-link" data-fk-activities aria-busy="${activityStatus==='loading'}">
    <strong>DESEMPENHO EM ATIVIDADES</strong>
    <span class="functional-total-orb" data-fk-activity-score data-tone="${result.tone}" role="status" aria-live="polite" aria-atomic="true">
     <span class="functional-total-orb-value" data-state="${activityStatus}">${escapeHtml(activityText)}</span>
     ${band?`<span class="functional-total-orb-band">${band}</span>`:''}
    </span>
    <span class="functional-concessions">Referência para a manutenção das concessões</span>
    ${score}
    <span class="functional-activity-detail">Ver atividades ›</span>
   </button>
   ${activityStatus==='unavailable'?'<button type="button" class="secondary-button" data-fk-retry-activity>Tentar novamente</button>':''}
   <ul class="functional-total-legend" data-fk-activity-legend aria-label="Faixas do desempenho em atividades"><li data-tone="low"><span aria-hidden="true"></span>≤ 40%</li><li data-tone="medium"><span aria-hidden="true"></span>&gt; 40% a ≤ 60%</li><li data-tone="high"><span aria-hidden="true"></span>&gt; 60%</li></ul>
   ${reference?`<p class="functional-total-reference">A maior pontuação dos ${groupLabel} corresponde a 100%.<br>Consolidação de ${escapeHtml(reference)}.</p>`:''}
`}   <button type="button" class="functional-total-link" data-fk-source="functionalAssessment"${canOpenFunctional===false?' disabled':''}>
    <span class="functional-total-link-copy"><strong>DESEMPENHO FUNCIONAL</strong><span class="functional-total-link-value" data-state="${result.functionalPercentage===null?'pending':'ready'}">${escapeHtml(functionalText)}</span></span>
    <span class="functional-total-chevron" aria-hidden="true">›</span>
   </button>
  </div>
 </section>`;
}
