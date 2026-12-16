const percentageFormatter=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function normalizePercentage(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)return null;
 return value===0?0:value;
}

// Reproduz a regra da publicação da FK antes dos ajustes exibidos no extrato.
// O numerador e a maior pontuação devem pertencer à mesma consolidação.
export function activityFromRanking(ranking,group,subjectUid){
 const cutoff=ranking?.rankingMonitor?.cutoff;
 if(!['team','substitute','resident'].includes(group)||ranking?.group!==group||
    !Number.isSafeInteger(cutoff)||cutoff<=0||!Number.isFinite(new Date(cutoff).getTime())||
    !Array.isArray(ranking.rows)||!ranking.rows.length||ranking.rows.length>400)return null;
 const ids=new Set();
 let subject,maximum=0;
 for(const row of ranking.rows){
  if(typeof row?.uid!=='string'||!row.uid||ids.has(row.uid)||row.institutionalGroup!==group||
     row.updatedAt!==cutoff||!Number.isFinite(row.total))return null;
  ids.add(row.uid);
  maximum=Math.max(maximum,row.total);
  if(row.uid===subjectUid)subject=row;
 }
 if(!subject)return null;
 const percentage=maximum>0?Math.max(0,Math.min(100,Math.round(subject.total/maximum*100))):0;
 return {percentage,updatedAt:cutoff};
}

export function buildFunctionalTotalPerformance({activityPercentage,functionalPercentage}={}){
 const activity=normalizePercentage(activityPercentage);
 const functional=normalizePercentage(functionalPercentage);
 const finalPercentage=activity===null||functional===null?null:(activity+functional)/2;
 const tone=finalPercentage===null?'pending':finalPercentage<=40?'low':finalPercentage<=60?'medium':'high';
 return {activityPercentage:activity,functionalPercentage:functional,finalPercentage,tone};
}

export function formatPerformancePercentage(value){
 const percentage=normalizePercentage(value);
 return percentage===null?'—':`${percentageFormatter.format(percentage)}%`;
}

export function renderFunctionalTotalPerformance({activityPercentage,functionalPercentage,activityReference='',activityState='pending',activityGroup='team',subjectName='',canOpenFunctional=true}={}){
 const result=buildFunctionalTotalPerformance({activityPercentage,functionalPercentage});
 const state=typeof activityState==='string'?activityState.toLowerCase():'pending';
 const activityStatus=result.activityPercentage!==null?'ready':state==='loading'?'loading':
  ['unavailable','error'].includes(state)?'unavailable':'pending';
 const activityText=result.activityPercentage!==null?formatPerformancePercentage(result.activityPercentage):
  {loading:'Carregando…',unavailable:'Indisponível',pending:'Aguardando consolidação'}[activityStatus];
 const functionalText=result.functionalPercentage===null?'Aguardando avaliação':formatPerformancePercentage(result.functionalPercentage);
 const waiting=activityStatus==='unavailable'?'Atividades indisponíveis':
  result.activityPercentage===null&&result.functionalPercentage===null?'Aguardando resultados':
  result.functionalPercentage===null?'Aguardando avaliação':'Aguardando consolidação';
 let finalText=result.finalPercentage===null?waiting:formatPerformancePercentage(result.finalPercentage);
 for(const boundary of [40,60])if(result.finalPercentage>boundary&&finalText===`${boundary}%`)finalText=`>${boundary}%`;
 const band={low:'Faixa vermelha',medium:'Faixa amarela',high:'Faixa verde'}[result.tone];
 const name=typeof subjectName==='string'?subjectName.trim():'';
 const reference=typeof activityReference==='string'?activityReference.trim():'';
 const groupLabel=activityGroup==='substitute'?'substitutos':activityGroup==='resident'?'residentes':'efetivos';
 return `<section class="functional-total-performance" data-fk-total-performance aria-label="${escapeHtml(name?'Desempenho de '+name:'Desempenho total')}">
  ${name?`<p class="functional-total-subject">${escapeHtml(name)}</p>`:''}
  <div class="functional-total-actions">
   <button type="button" class="functional-total-link" data-fk-activities aria-busy="${activityStatus==='loading'}">
    <span class="functional-total-link-copy"><strong>DESEMPENHO EM ATIVIDADES</strong><span class="functional-total-link-value" data-state="${activityStatus}">${escapeHtml(activityText)}</span></span>
    <span class="functional-total-chevron" aria-hidden="true">›</span>
   </button>
   ${activityStatus==='unavailable'?'<button type="button" class="secondary-button" data-fk-retry-activity>Tentar novamente</button>':''}
   <button type="button" class="functional-total-link" data-fk-source="functionalAssessment"${canOpenFunctional===false?' disabled':''}>
    <span class="functional-total-link-copy"><strong>DESEMPENHO FUNCIONAL</strong><span class="functional-total-link-value" data-state="${result.functionalPercentage===null?'pending':'ready'}">${escapeHtml(functionalText)}</span></span>
    <span class="functional-total-chevron" aria-hidden="true">›</span>
   </button>
  </div>
  <div class="functional-total-summary">
   <h3>SEU DESEMPENHO FINAL</h3>
   <div class="functional-total-orb" data-fk-final data-tone="${result.tone}" role="status" aria-live="polite" aria-atomic="true">
    <strong class="functional-total-orb-value">${escapeHtml(finalText)}</strong>${band?`<span class="functional-total-orb-band">${band}</span>`:''}
   </div>
   <p class="functional-total-formula">Desempenho final = (desempenho em atividades + desempenho funcional) ÷ 2.</p>
   ${result.finalPercentage===null?'<p class="functional-total-waiting">O resultado aparece quando os dois percentuais estiverem disponíveis.</p>':''}
   <ul class="functional-total-legend" data-fk-final-legend aria-label="Faixas do desempenho final"><li data-tone="low"><span aria-hidden="true"></span>≤ 40%</li><li data-tone="medium"><span aria-hidden="true"></span>&gt; 40% a ≤ 60%</li><li data-tone="high"><span aria-hidden="true"></span>&gt; 60%</li></ul>
   ${reference?`<p class="functional-total-reference">Atividades: percentual em relação à maior pontuação dos ${groupLabel} na consolidação de ${escapeHtml(reference)}.</p>`:''}
  </div>
 </section>`;
}
