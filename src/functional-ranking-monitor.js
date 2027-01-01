import {formatDisplayDateTime} from './date-format.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';

const delayLimit=2*60*60_000;
const modules={
  FB:'Gestão e treinamentos',FC:'Ocorrências e Indicadores',FE:'Enquetes e vacinação',
  FG:'Checklist Diário',FJ:'Escala'
};
function instant(value){
  return typeof value==='number'&&Number.isFinite(value)?value:typeof value==='string'?Date.parse(value):NaN;
}
function date(at){
  return Number.isFinite(at)?formatDisplayDateTime(at):'Ainda sem registro';
}
function elapsed(ms){
  const seconds=Math.max(0,Math.round(ms/1000));
  return seconds<60?seconds+' s':Math.floor(seconds/60)+' min '+seconds%60+' s';
}

export function renderRankingMonitor(monitor={},totals=[],now=Date.now()){
  monitor??={};
  const cutoff=instant(monitor.cutoff);
  const publication=instant(monitor.publishedAt);
  const checked=instant(monitor.checkedAt);
  const stale=monitor.fixed?now-cutoff>13*3600000:!Number.isFinite(checked)||checked>now||now-checked>delayLimit;
  const latestDirect=totals.reduce((latest,row)=>Math.max(latest,instant(row.updatedAt)||0),0)||NaN;
  const status=monitor.fixed?(stale?'Última consolidação disponível':'Resultado consolidado'):monitor.stage==='error'?'A última verificação encontrou uma falha.':
    stale?'Verificação sem confirmação recente.':
    monitor.stage==='waiting'?'Verificando lançamentos pendentes.':'Verificação em dia.';
  const lines=Object.entries(modules).map(([key,label])=>{
    const sample=monitor.samples?.[key];
    const pending=instant(monitor.pending?.[key]);
    const committed=sample?.batch===cutoff&&Number.isFinite(publication)?publication:
      instant(sample?.committedAt??sample?.estimatedCommitAt);
    const oldest=instant(sample?.oldestAt);
    const newest=instant(sample?.newestAt);
    const measured=Number.isSafeInteger(sample?.count)&&sample.count>0&&Number.isFinite(committed)&&oldest<=newest&&newest<=committed;
    const delayed=pending>cutoff&&now-pending>=delayLimit;
    const awaiting=pending>cutoff;
    const range=measured?(oldest===newest?elapsed(committed-newest):elapsed(committed-newest)+' a '+elapsed(committed-oldest)):'';
    const approximate=sample?.committedAt==null&&sample?.batch!==cutoff;
    return '<li><strong>'+esc(label)+'</strong><span>'+
      (awaiting?(delayed?'<strong>Atraso detectado</strong>':'Atualização pendente')+' · origem sinalizou mudança há '+esc(elapsed(now-pending))+'<br>':'')+
      (measured?esc((approximate?'≈ ':'')+range+' · '+sample.count+' lançamento(s) · '+date(committed))+
       (committed-oldest>=delayLimit?' · Intervalo até a consulta superior a 2 h':''):'Sem amostra de tempo desde o início da medição')+'</span></li>';
  }).join('');
  return '<details class="functional-ranking-monitor"><summary>Atualização e tempo dos pontos · '+
    esc(Number.isFinite(publication)?date(publication):date(cutoff))+' · '+esc(status)+'</summary>'+
    '<p>Última publicação do ranking consolidado · '+esc(date(publication))+'</p>'+
    (!Number.isFinite(publication)&&Number.isFinite(cutoff)?'<p>Dados consolidados até '+esc(date(cutoff))+'</p>':'')+
    '<p>Última verificação · '+esc(date(checked))+' · '+esc(status)+'</p>'+
    (monitor.fixed?'<p>Próximas consolidações às 00h30, 12h30 e 18h30 (Brasília). As atividades, contribuições e penalidades entram na próxima publicação confirmada.</p><ul>'+lines+'</ul></details>':
    '<p>O tempo vai da gravação na origem à publicação no ranking. Com a classificação visível, o aplicativo confere automaticamente os lançamentos confirmados.</p><ul>'+lines+
    '<li><strong>Contribuições, ações e Educação Continuada</strong><span>Crédito e saldo gravados juntos · último lançamento consultado neste grupo · '+esc(date(latestDirect))+'</span></li>'+
    '<li><strong>Convocações e atividades obrigatórias</strong><span>Consulta direta à Comunicação · última leitura · '+esc(date(now))+'</span></li></ul></details>');
}
