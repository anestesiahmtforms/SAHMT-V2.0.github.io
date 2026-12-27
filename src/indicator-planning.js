import {archiveButtons,documentBody,printDocument} from './indicator-documents.js';
import {attachYearPicker,currentSahmtYear} from './year-picker.js';
import {indicators,kind,labelDate,milestones,monitor,percent,title} from './indicator-calendar.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const info=(heading,text)=>'<p><strong>'+esc(heading)+'</strong> · '+esc(text)+'</p>';
const panel=(heading,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+esc(heading)+'</summary><div class="ip-stack">'+body+'</div></details>';
const monthNames='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const annualReviews=['03-31','06-30','09-30','12-20'];
const criteria=(a,b,lower)=>lower?a<=b:a>=b;
const visibleMeasure=(c,s)=>s.published&&s.revision===c.measuredRevision?c.measurement:null;

export function followUp(c,s,today){
  if(s.blocked)return ['Pasta desativada. Acompanhamento suspenso.'];
  if(!s.published)return [c.dates?.analysis<today?'Verifique a coleta e publique a análise pendente.':'Aguardando coleta e publicação.'];
  const notes=[],d=c.dates;
  if(c.measurement!=null&&c.measuredRevision!==s.revision)notes.push('O relatório mudou. Confira a referência antes de usá-la.');
  if(c.dates&&visibleMeasure(c,s)==null)notes.push('Conferir a medição no relatório publicado.');
  if(!s.approved)notes.push(s.completed?'Consolidar as sugestões e avaliar o plano.':'Aguardando participação da equipe.');
  if(d?.decide<today&&!s.approved)notes.push('Definição do plano em atraso.');
  if(s.approved&&!s.evidence)notes.push('Falta evidência da execução.');
  if(s.approved&&!s.evaluated)notes.push('Efetividade por avaliar.');
  if(s.approved&&!s.evaluated&&(s.deadline||d?.execute)<today)notes.push('Prazo de execução vencido.');
  if(s.evaluated&&!s.released)notes.push('Fase II aguarda liberação manual.');
  if(s.released)notes.push('Fase II liberada para ciência.');
  if(c.expected&&s.completed!=null)notes.push(Math.max(0,c.expected-s.completed)+' participações pendentes na Fase I.');
  if(c.expected&&s.seen!=null&&s.released)notes.push(Math.max(0,c.expected-s.seen)+' ciências pendentes na Fase II.');
  return notes;
}

function calendar({months,alerts},year){
  return panel('Calendário mensal e equilíbrio',alerts.map(a=>'<p class="ip-alert">'+esc(a)+'</p>').join('')+
    (!alerts.length?'<p>As janelas de participação da equipe estão separadas. Nenhuma etapa tem mais de duas aberturas no mesmo mês.</p>':'')+
    '<p>Confira feriados, férias e escalas antes de comunicar as datas. A coleta de Satisfação é dirigida aos pacientes.</p>'+
    months.map((m,i)=>{
      const review=annualReviews.find(x=>Number(x.slice(0,2))===i+1);
      const events=m.events.map(x=>({date:x.date,text:x.label+' · '+title(x.id)}));
      if(review)events.push({date:year+'-'+review,text:i===11?'Revisão trimestral e balanço anual':'Revisão trimestral com a gestão'});
      const label=monthNames[i]+' · '+m.counts[0]+' coleta(s) · '+m.counts[1]+' Fase I · '+m.counts[2]+' Fase II';
      return panel(label,events.sort((a,b)=>a.date.localeCompare(b.date)).map(e=>info(labelDate(e.date),e.text)).join('')||'<p>Revisar pendências com os responsáveis.</p>');
    }).join(''));
}

function cycleCard(c,s,data,i){
  const {plan,today,enabled}=data;
  const metric=indicators[kind(c.id)],measured=visibleMeasure(c,s);
  const label=title(c.id),year=c.source.match(/20\d\d/)[0];
  const source=kind(c.id)==='customer'?c.source.slice(-1)+'º semestre de '+year:year;
  const comparison=Number.isFinite(measured)&&!plan.historical?criteria(measured,c.target,metric.lower)?'Meta atingida':'Fora da meta':'';
  const live=followUp(c,s,today);
  const target=(metric.lower?'≤ ':'≥ ')+percent(c.target);
  const edit=!!c.dates&&enabled;
  const dates=c.dates?'<div class="ip-fields">'+Object.entries(milestones).map(([k,v])=>
    edit?'<label>'+v+'<input type="date" required name="'+k+'" min="'+plan.year+'-01-01" max="'+plan.year+'-12-31" value="'+esc(c.dates[k])+'"></label>':info(v,labelDate(c.dates[k]))).join('')+'</div>':'';
  const form=!edit?dates:'<form class="ip-stack" data-cycle="'+i+'">'+dates+
    '<div class="ip-fields"><label>Meta (%)<input type="number" min="0" max="100" step="0.01" required name="target" value="'+esc(c.target)+'"></label>'+
    '<label>Participantes previstos<input type="number" min="1" max="10000" name="expected" placeholder="A confirmar" value="'+esc(c.expected)+'"></label>'+
    (s.published?'<label>Medição da pesquisa publicada (%)<input type="number" min="0" max="100" step="0.01" name="measurement" '+(c.measurement!=null?'required ':'')+'value="'+esc(measured)+'"></label>':'')+'</div>'+
    '<button type="submit">Salvar planejamento</button></form>';
  return panel(label+' · '+(comparison||(!c.dates?'Referência':s.published?'Em acompanhamento':'Planejado')),
    '<span class="ip-tag">'+(kind(c.id)==='customer'?'Qualidade · Semestral':'Administrativos · Gestão de Pessoas · Anual')+'</span>'+
    '<h3>'+esc(metric.metric)+'</h3>'+info('Finalidade',metric.purpose)+info('Fonte',metric.source)+
    info('Cálculo',metric.formula)+info('Gestor',s.manager||plan.owner)+info('Apoio proposto',metric.support)+
    '<div class="ip-metrics"><span>'+esc(source)+'<b>'+percent(c.baseline)+'</b></span><span>Meta proposta'+(plan.historical?' para 2027':'')+'<b>'+target+'</b></span>'+
    (c.dates?'<span>Medição '+plan.year+'<b>'+percent(measured)+'</b></span>':'')+'</div>'+
    info('Evidências da referência',c.finding)+info('Prioridade '+c.priority,c.reason)+
    (c.watch?info('Acompanhar',c.watch):'')+
    (s.completed!=null?info('Interação',s.completed+' conclusões na Fase I · '+s.suggestions+' sugestões · '+s.seen+' ciências na Fase II'):'')+
    (s.measured!=null?info('Após a ação',percent(s.measured)):'')+
    info('Acompanhamento',live.join(' '))+form);
}

export function report(data){
  const {plan,live,enabled}=data;
  const {cycles,year,historical}=plan;
  const balance=monitor(cycles);
  const groups=['Efetivos','Residentes','Substitutos'];
  const counts={yes:0,no:0,missing:0};
  cycles.forEach((c,i)=>{
    const n=visibleMeasure(c,live[i]);
    counts[n==null?'missing':criteria(n,c.target,indicators[kind(c.id)].lower)?'yes':'no']++;
  });
  const metrics=historical?'<p>Quatro indicadores publicados. Satisfação do Cliente tem apenas o primeiro semestre disponível.</p>':
    '<div class="ip-metrics"><span>Na meta<b>'+counts.yes+'</b></span><span>Fora da meta<b>'+counts.no+'</b></span><span>A medir<b>'+counts.missing+'</b></span></div>';
  return '<section class="ip-stack"><h3>'+(historical?'Resultados de ':'Plano anual de ')+year+'</h3>'+
    metrics+'<p>'+esc(plan.summary)+'</p>'+info('Gestor geral',plan.owner)+'</section>'+
    '<section class="ip-stack" data-archive>'+archiveButtons(plan)+'</section>'+
    '<button type="button" data-op="quarters">Indicadores trimestrais · Fases I e II</button>'+
    (historical?'':calendar(balance,year))+
    panel('Prioridades e acompanhamento',cycles.slice().sort((a,b)=>a.priority.localeCompare(b.priority,'pt-BR')).map(c=>
      info(c.priority+' · '+title(c.id),c.reason)).join('')+
      info('A cada trimestre','Verificar pendências, participação por grupo, prazos, evidências, metas e necessidade de ajuste. Comparar o mesmo indicador em períodos equivalentes.')+
      info('Evidências','Relatório agregado, memória das sugestões, aprovação, registro da execução e nova medição com a mesma fórmula.'))+
    panel('Participação e pontuação',groups.map(group=>info(group,cycles.reduce((sum,c)=>sum+(kind(c.id)==='customer'?5:2),0)+' pontos automáticos possíveis por participante elegível.')).join('')+
     '<p>Na Qualidade Assistencial, cada acerto vale 1 ponto (até 4 por edição). Nos demais grupos, vale 0,25 ponto (até 1 por edição). A ciência da Fase II vale 1 ponto. A gestão avalia as sugestões separadamente. O calendário não dispara avisos ou créditos. Use a Central de Comunicação para decidir sobre a obrigatoriedade.</p>')+
    '<h3>Fichas dos indicadores</h3>'+cycles.map((c,i)=>cycleCard(c,live[i],data,i)).join('')+
    '<section class="ip-stack"><h3>Revisão do planejamento</h3>'+
    '<p>A IA recebe apenas datas, metas e indicadores agregados. A revisão fica para conferência do gestor.</p>'+
    (enabled?'<button type="button" data-op="review">Revisar com IA</button>':'')+
    '<div data-review></div>'+
    panel('Consultar o Prompt Mestre','<pre>'+esc(data.prompt)+'</pre><button type="button" data-op="copy">Copiar prompt</button>')+'</section>';
}

export function mountIndicatorPlanning(host,{request,current,exit,uid,allowed}){
  const now=currentSahmtYear();
  let year=now,disposed=false,busy=false,data=null,dirty=false;
  const controller=new AbortController();
  const active=()=>!disposed&&current()&&host.isConnected;
  const send=(op,input={})=>request('satisfaction.plan.'+op,input,controller.signal);
  host.innerHTML='<dialog class="sahmt-banner ip" aria-labelledby="ip-title"><h2 id="ip-title">Planejamento Inteligente de Indicadores</h2>'+
    '<div class="sahmt-banner-body"><div class="ip-stack" data-selection></div><p role="status"></p><div data-result class="ip-stack"></div></div>'+
    '<footer><button type="button" class="secondary-button" data-back>Voltar</button></footer></dialog>';
  const find=s=>host.querySelector(s),dialog=find('dialog'),body=find('.sahmt-banner-body');
  const controls=find('[data-selection]'),status=find('[role=status]'),container=find('[data-result]');
  const viewer=document.createElement('div');
  viewer.className='ip-stack';
  viewer.hidden=true;
  body.append(viewer);
  let restore=0,removePrint,closeQuarterly;
  const leave=()=>!dirty||confirm('Sair sem salvar as alterações deste planejamento?');
  const notify=message=>{status.textContent=message;body.scrollTop=0;};
  function draw(openIndex){
    controls.innerHTML='<button type="button" class="ip-switch" data-op="toggle" aria-pressed="'+data.enabled+'">'+
      (data.enabled?'Ativo · Desativar planejamento':'Desativado · Ativar planejamento')+'</button>'+
      '<label>Exercício<select data-year>'+Array.from({length:Math.max(2027,now+1)-2025},(_,i)=>'<option '+(year===i+2026?'selected':'')+'>'+(i+2026)+'</option>').join('')+'</select></label>'+
      (year===2026?'<button type="button" data-op="next">Ver planejamento de 2027</button>':'')+
      (!data.enabled?'<small>Revisão administrativa disponível. A ativação permite editar e consultar a IA. As pesquisas mantêm seus próprios controles.</small>':'');
    attachYearPicker(find('[data-year]'));
    if(data.plan)container.innerHTML=report(data);
    else if(data.plan===null)container.innerHTML='<p>Ainda não há um plano para este exercício.</p>'+
      (data.enabled&&year>2026?'<button type="button" data-op="prepare">Preparar com o exercício anterior</button>':'');
    else container.innerHTML='<button type="button" data-op="read">Consultar exercício em modo de revisão</button>';
    if(openIndex!=null)find('[data-cycle="'+openIndex+'"]')?.closest('details')?.setAttribute('open','');
    dirty=false;
  }
  async function run(task){
    if(busy||!active())return;
    busy=true;
    controls.inert=container.inert=true;
    status.textContent='Consultando o planejamento…';
    try{await task();if(active()&&status.textContent==='Consultando o planejamento…')status.textContent='';}
    catch(e){
      if(!active())return;
      const messages={FI_AI_BUDGET:'Limite de IA atingido ou sem orçamento disponível. O calendário e as verificações locais continuam disponíveis.',
        FI_AI_DISABLED:'A IA está desativada. O planejamento segue disponível.',
        FI_AI_UNAVAILABLE:'A IA não concluiu a revisão. O planejamento foi preservado.',
        FI_INPUT_INVALID:'Confira a sequência das datas, o exercício e os percentuais.',
        SATISFACTION_CHANGED:'O plano ou o relatório mudou. Reabra a tela para conferir a versão atual.',
        FOLDER_DISABLED:'A pasta foi desativada. Reabra para consultar em modo de revisão.'};
      notify(messages[e.code]||'Não foi possível concluir a operação. Confira a conexão e reabra o planejamento.');
      if(data&&find('[data-year]')){const field=find('[data-year]');field.value=String(year);attachYearPicker(field);}
    }finally{busy=false;controls.inert=container.inert=false;}
  }
  async function read(value){
    const next=await send('read',{year:value});
    if(!active())return;
    data=next;year=value;draw();body.scrollTop=0;
  }
  controls.onchange=e=>{
    const field=e.target;
    if(!field.matches('[data-year]'))return;
    if(!leave()){field.value=String(year);attachYearPicker(field);return;}
    run(()=>read(Number(field.value)));
  };
  container.oninput=e=>{
    const form=e.target.closest('form');
    if(!form)return;
    dirty=true;
    for(const other of container.querySelectorAll('form'))if(other!==form)other.inert=true;
  };
  container.onsubmit=e=>{
    e.preventDefault();
    const index=Number(e.target.dataset.cycle),c=data.plan.cycles[index];
    const values=new FormData(e.target),dates=Object.fromEntries(Object.keys(milestones).map(k=>[k,values.get(k)]));
    const measured=values.get('measurement');
    const input={year,id:c.id,version:data.plan.version,dates,target:Number(values.get('target')),
      expected:values.get('expected')?Number(values.get('expected')):null,
      measurement:measured?Number(measured):c.measurement,revision:measured?data.live[index].revision:null};
    run(async()=>{
      const updated=await send('update',input);
      if(!active())return;
      data=updated;draw(index);
      const alerts=monitor(data.plan.cycles).alerts;
      notify(alerts.length?'Salvo. Confira os alertas de equilíbrio no calendário.':'Planejamento salvo.');
    });
  };
  async function openDocument(type,print,number=data.plan.reviewCount){
    const plan=data.plan;
    const doc=type==='calendar'?plan:await send('document',{year,number});
    if(!active())return;
    const markup=documentBody(doc,plan.version);
    if(print){removePrint?.();removePrint=printDocument(markup);return;}
    if(viewer.hidden)restore=body.scrollTop;
    controls.hidden=container.hidden=true;
    viewer.hidden=false;
    viewer.innerHTML='<button type="button" data-paper-print>Imprimir '+(doc.review?'parecer':'calendário')+'</button>'+
      (doc.review&&plan.reviewCount>1?'<div class="ip-fields">'+
        (number>1?'<button type="button" data-number="'+(number-1)+'">Parecer anterior</button>':'')+
        (number<plan.reviewCount?'<button type="button" data-number="'+(number+1)+'">Parecer seguinte</button>':'')+'</div>':'')+markup;
    find('[data-paper-print]').onclick=()=>{removePrint?.();removePrint=printDocument(markup);};
    body.scrollTop=0;
  }
  dialog.onclick=event=>{
    const button=event.target.closest('button');
    if(button?.dataset.document||button?.dataset.number){
      if(dirty){notify('Salve as alterações antes de consultar ou imprimir o plano.');return;}
      return run(()=>openDocument(button.dataset.document||'review',button.hasAttribute('data-print'),Number(button.dataset.number)||undefined));
    }
    const op=event.target.closest('button')?.dataset.op;
    if(!op||busy)return;
    if(op==='quarters'){
      return run(async()=>{
        const {openQuarterly}=await import('./quarterly-ui.js');
        if(active())closeQuarterly=openQuarterly(host,{uid,request,allowed,year,admin:true,enabled:data.enabled,current:active});
      });
    }
    if(op==='copy'){
      navigator.clipboard.writeText(data.prompt).then(()=>{if(active())notify('Prompt copiado.');},()=>{if(active())notify('Selecione e copie o texto do prompt.');});return;
    }
    if(op==='review'&&dirty){notify('Salve as alterações antes de solicitar a revisão.');return;}
    if(!leave())return;
    run(async()=>{
      if(op==='next')return read(2027);
      if(op==='read')return read(year);
      if(op==='toggle'){
        const result=await send('toggle',{enabled:!data.enabled,version:data.version});
        if(!active())return;
        data=result;draw();
        if(data.enabled)await read(year);
      }
      if(op==='prepare'){
        const result=await send('prepare',{year});
        if(active()){data=result;draw();notify('Proposta preparada. Revise as referências, as metas e o calendário.');}
      }
      if(op==='review'){
        const result=await send('review',{year,version:data.plan.version});
        if(!active())return;
        if(result.number){
          data.plan.reviewCount=result.number;
          find('[data-archive]').innerHTML=archiveButtons(data.plan);
          status.textContent='Parecer nº '+result.number+' salvo no exercício de '+year+'.';
        }
        find('[data-review]').innerHTML=info('Resumo executivo',result.summary)+info('Equilíbrio',result.balance)+
          info('Prioridades',result.priorities)+info('Pendências',result.attention);
        find('[data-review]').scrollIntoView({block:'nearest'});
      }
    });
  };
  function back(){
    if(!viewer.hidden){
      if(busy)return;
      viewer.hidden=true;viewer.replaceChildren();status.textContent='';
      controls.hidden=container.hidden=false;body.scrollTop=restore;return;
    }
    if(leave())exit();
  }
  dialog.oncancel=e=>{e.preventDefault();back();};
  find('[data-back]').onclick=back;
  dialog.showModal();
  run(async()=>{
    const result=await send('status');
    if(!active())return;
    data=result;draw();
    if(data.enabled)await read(year);
  });
  return ()=>{disposed=true;controller.abort();removePrint?.();closeQuarterly?.();dialog.close();dialog.remove();};
}
