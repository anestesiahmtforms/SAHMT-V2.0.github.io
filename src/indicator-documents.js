import {indicators,kind,labelDate,percent,title} from './indicator-calendar.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paragraph=(term,value)=>'<p><strong>'+esc(term)+'</strong> · '+esc(value)+'</p>';
export function archiveButtons(plan){
  const calendar=plan.cycles.some(c=>c.dates),review=!!plan.reviewCount;
  const pair=(type,name,available)=>'<div class="ip-fields">'+['Consultar','Imprimir'].map((verb,i)=>
    '<button type="button" data-document="'+type+'"'+(i?' data-print':'')+(available?'':' disabled')+'>'+verb+' '+name+'</button>').join('')+'</div>';
  return '<h3>Documentos de '+plan.year+'</h3>'+pair('calendar','calendário',calendar)+
    (!calendar?'<small>O histórico deste exercício não contém um calendário de participação.</small>':'')+
    pair('review','parecer',review)+(review?'<small>'+plan.reviewCount+' parecer(es) arquivado(s) com o calendário da revisão.</small>':
    '<small>Ainda não há parecer salvo. Use Revisar com IA para registrar a primeira revisão.</small>');
}
export function documentBody(doc,currentVersion){
  const {review,year,version,cycles,owner}=doc;
  const dated=cycles.filter(c=>c.dates).sort((a,b)=>a.dates.start.localeCompare(b.dates.start));
  const header='<header><small>SAHMT · Planejamento Inteligente de Indicadores</small><h2>'+
    (review?'Parecer da revisão com IA nº '+doc.number:'Calendário anual')+' · '+year+'</h2>'+
    '<p>Versão '+version+' do planejamento'+(currentVersion!==version?' · O plano atual está na versão '+currentVersion:'')+'</p>'+
    (doc.savedAt?'<p>'+(doc.imported?'Parecer anterior arquivado':'Salvo')+' em '+new Date(doc.savedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+'</p>':'')+
    paragraph('Gestor',owner)+'</header>';
  const analysis=review?['Resumo executivo','Equilíbrio do calendário','Prioridades','Pendências e próximos passos'].map((label,i)=>
    '<section><h3>'+label+'</h3><p>'+esc(review[['summary','balance','priorities','attention'][i]])+'</p></section>').join(''):'';
  const calendar=dated.map(({id,target,dates:d})=>{
    const metric=indicators[kind(id)],range=(a,b)=>labelDate(a)+' a '+labelDate(b);
    return '<section><h3>'+esc(title(id))+'</h3>'+paragraph('Meta',metric.metric+' '+(metric.lower?'≤ ':'≥ ')+percent(target))+
      paragraph('Coleta',range(d.start,d.end)+' · Análise em '+labelDate(d.analysis))+
      paragraph('Fase I',range(d.first,d.firstEnd)+' · Consolidar sugestões até '+labelDate(d.review))+
      paragraph('Plano de ação','Aprovar até '+labelDate(d.decide)+' · Executar até '+labelDate(d.execute))+
      paragraph('Reavaliar efetividade',labelDate(d.measure))+paragraph('Fase II prevista',range(d.second,d.secondEnd))+'</section>';
  }).join('');
  return '<article class="ip-paper">'+header+analysis+
    (review&&calendar?'<h2>Calendário analisado · '+year+'</h2>':'')+calendar+
    (calendar?'<p>Revisões de gestão previstas em 31/03, 30/06, 30/09 e 20/12. A abertura das fases depende de liberação pela gestão.</p>':'')+'</article>';
}

// Print only the selected, server-saved document. Keep the application and unsaved fields out of the print tree.
export function printDocument(markup){
  const frame=document.createElement('iframe');
  frame.title='Impressão de indicadores';
  frame.style.cssText='position:fixed;left:-200vw;top:0;width:190mm;height:260mm;border:0';
  document.body.append(frame);
  const win=frame.contentWindow,doc=win.document;
  const style=doc.createElement('style');
  style.textContent='@page{size:A4;margin:13mm}body{font:10pt/1.35 system-ui;color:#123247;margin:0}header{border-bottom:2px solid #0b6d68;margin-bottom:10pt;padding-bottom:6pt}h2{font-size:15pt;margin:6pt 0;break-after:avoid}section{border-left:3px solid #21867c;padding-left:10pt;break-inside:avoid;margin:10pt 0}h3{color:#126060;font-size:11pt;margin:0 0 4pt}p{margin:2pt 0;overflow-wrap:anywhere}';
  doc.head.append(style);
  doc.body.innerHTML=markup;
  doc.title=doc.querySelector('h2').textContent;
  const dispose=()=>frame.remove();
  win.addEventListener('afterprint',dispose,{once:true});
  try{win.focus();win.print();}catch(e){dispose();throw e;}
  return dispose;
}
