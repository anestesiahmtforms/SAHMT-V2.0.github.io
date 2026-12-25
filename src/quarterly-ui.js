import {quarterFigures} from './quarterly-figures.js';
import {renderReport} from './modules/satisfacao-cliente/report.js';
import {openIndicatorDirectory} from './mandatory-indicators.js';
import {usesMonthlyMean,monthlyLabels,monthlyMean} from './quarterly-months.js';
import {localDateKey} from './schedule-date.js';
import {quarterEnded,quarterlyIndicators,families,periodKey,periodOptions,cycleMonthRange,cycleValueLabels,quarterFor,quarterLabels,monthLabels,goal,rate,quarterlyDisplayFamily,quarterlyAccessPath} from './quarterly-catalog.js';
import {attachYearPicker,currentSahmtYear} from './year-picker.js';
import {mountIndicator} from './modules/satisfacao-cliente/index.js';
import './satisfaction.css';
import './indicator-planning.css';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(entries,selected)=>entries.map(([id,label])=>'<option value="'+esc(id)+'"'+(selected===id?' selected':'')+'>'+esc(label)+'</option>').join('');
const btn=(name,label,props='')=>'<button type="button" data-action="'+name+'" '+props+'>'+esc(label)+'</button>';

function monthlySource(item,history){
  const range=cycleMonthRange(item),current=range.map(index=>history[index]??null);
  const previousRange=item.q>1?Array.from({length:range.length},(_,index)=>range[0]-range.length+index):[];
  const previous=previousRange.length&&previousRange[0]>=0?previousRange.map(index=>history[index]??null):[];
  return {history,values:[...current,monthlyMean(current),previous.length?monthlyMean(previous):null],provisional:false};
}

function preview(item,draft){
  const labels=usesMonthlyMean(item.family)?cycleValueLabels(item):quarterLabels(item.q);
  return '<section class="ip-stack"><h3>'+esc(item.title)+'</h3><p>'+item.label+' · '+goal(item)+'</p>'+
    (draft.provisional?'<p class="ip-alert">Resultados provisórios · Conferir a base antes de concluir sobre a meta.</p>':'')+
    '<div class="ip-metrics">'+draft.values.map((n,i)=>'<span>'+labels[i]+'<b>'+rate(n)+'</b></span>').join('')+'</div>'+
    '<h3>O que merece atenção da equipe</h3><p>'+esc(draft.diagnosis)+'</p>'+
    '<h3>Fase I · Conferência administrativa</h3>'+draft.items.map((q,i)=>'<details><summary>'+(i+1)+'. '+esc(q.prompt)+'</summary><div>'+
      '<ol type="A">'+q.options.map((label,j)=>'<li>'+esc(label)+(q.correct===j?' ✓':'')+'</li>').join('')+'</ol><p>'+esc(q.explanation)+'</p></div></details>').join('')+
    (draft.personalPrompt?'<h3>Compromisso pessoal</h3><p>'+esc(draft.personalPrompt)+'</p>':'')+
    '<p>Fase II · Encerre a interação, confira a análise, registre as ações extras e finalize para liberar a ciência.</p></section>';
}

export function openQuarterly(host,optionsForView){
  if(optionsForView.restrictFamily&&!optionsForView.direct&&(!optionsForView.id||optionsForView.family==='quality')&&!optionsForView.areaId&&
    (optionsForView.family==='qmentum'||usesMonthlyMean(optionsForView.family)||optionsForView.family==='others'||optionsForView.family==='quality')){
    return openIndicatorDirectory(host,optionsForView,(item,onReturn)=>openQuarterly(host,{
      ...optionsForView,year:item.year,quarter:item.q,id:item.id,direct:true,managePublication:true,onReturn
    }));
  }
  return openQuarterSelection(host,optionsForView);
}
function openQuarterSelection(host,{uid,onReturn,admin=false,enabled=true,current,request,year=currentSahmtYear(),family='',id='',areaId='',quarter=1,direct=false,managePublication=false,source=null,allowed=()=>true,restrictFamily=false}){
  const dialog=document.createElement('dialog'),controller=new AbortController();
  dialog.className='sahmt-banner ip';
  dialog.setAttribute('aria-labelledby','quarter-title');
  dialog.innerHTML='<h2 id="quarter-title">Análises por período</h2><div class="sahmt-banner-body">'+
    '<div class="ip-stack" data-catalog></div><p role="status"></p><div class="ip-stack" data-analysis></div></div>'+
    '<footer><button class="secondary-button" type="button" data-return>Voltar</button></footer>';
  host.append(dialog);
  const find=s=>dialog.querySelector(s),catalog=find('[data-catalog]'),analysis=find('[data-analysis]'),status=find('[role=status]');
  const alive=()=>dialog.isConnected&&!controller.signal.aborted&&current();
  let selectedArea=areaId,q=quarter,available=[],item=null,draft=null,paused=false,busy=false,closeReport=null;
  const send=(op,input)=>request('satisfaction.quarter.'+op,input,controller.signal);
  function close(){controller.abort();closeReport?.();dialog.close();dialog.remove();}
  function back(){
    if(direct){close();onReturn?.();return;}
    if(item&&!busy){source=null;item=null;draft=null;analysis.replaceChildren();status.textContent='';catalog.hidden=false;render();return;}
    if(restrictFamily&&selectedArea&&!areaId&&!id){selectedArea='';render();return;}
    close();
  }
  find('[data-return]').onclick=back;
  dialog.oncancel=e=>{e.preventDefault();back();};
  function notify(message){
    status.textContent=message;
    body.scrollTop=0;
  }
  async function run(task){
    if(busy||!alive())return;
    busy=true;catalog.inert=analysis.inert=true;notify('Aguarde…');
    try{await task();if(alive()&&status.textContent==='Aguarde…')status.textContent='';}
    catch(e){
      if(!alive())return;
      const errors={FI_AI_BUDGET:'Limite da IA atingido. Tente mais tarde.',FI_AI_DISABLED:'A IA está desativada.',
        FI_AI_UNAVAILABLE:'A IA não retornou uma análise válida. O rascunho anterior foi preservado.',
        FI_INPUT_INVALID:'Confira os números e selecione um período já encerrado.',
        SATISFACTION_CHANGED:'Os dados mudaram. Volte e consulte o indicador novamente.',
        FOLDER_DISABLED:'Uma das pastas está desativada. Confira o planejamento e a pasta de origem.',
        FC_SOURCE:'Não foi possível carregar a série. Confira o acesso ao banco de indicadores e os dados da unidade.'};
      notify(errors[e.code]||'Não foi possível concluir. Confira a conexão e tente novamente.');
      if(!item)render();
    }finally{busy=false;catalog.inert=analysis.inert=false;}
  }
  const heading=find('#quarter-title'),body=find('.sahmt-banner-body'),foot=find('footer');
  const head=document.createElement('header');
  head.className='sat-head';
  head.innerHTML='<div class="sat-heading"><span>SAHMT · ANÁLISE POR PERÍODO</span></div>';
  function setPickerLayout(pick){
    dialog.className=pick?'sat-dialog sat-compact ip':'sahmt-banner ip';
    if(pick){
      dialog.dataset.view='choose';
      heading.textContent=(id&&quarterlyDisplayFamily({id,family})==='quality'?families.quality:families[family])+' · Análises por período';
      head.firstElementChild.append(heading);
      dialog.prepend(head);
    }else{
      delete dialog.dataset.view;
      heading.textContent='Análises por período';
      if(head.parentNode)head.replaceWith(heading);
    }
    body.className=pick?'sat-scroll':'sahmt-banner-body';
    foot.className=pick?'sat-footer':'';
    catalog.className=pick?'ip-stack sat-pick':'ip-stack';
    body.scrollTop=0;
  }
  function render(){
    if(id){const selected=quarterlyIndicators.find(i=>i.id===id);if(selected)family=quarterlyDisplayFamily(selected);}
    const selectedDefinition=id?quarterlyIndicators.find(i=>i.id===id):null;
    const list=quarterlyIndicators.filter(i=>(!areaId||i.areaId===areaId)&&(!restrictFamily||quarterlyDisplayFamily(i)===family||id===i.id&&i.family===family)&&
      (id||i.family!=='others')&&(admin||available.some(p=>quarterFor(p)?.id===i.id))&&(!id||id===i.id));
    const groups=Object.entries(families).filter(([group])=>list.some(i=>quarterlyDisplayFamily(i)===group));
    if(!admin&&!list.some(i=>quarterlyDisplayFamily(i)===family&&available.includes(periodKey(i,year,q)))&&!restrictFamily&&!id){
      const first=list.find(i=>available.includes(periodKey(i,year,q)));
      if(first)family=first.family;
    }
    if(!restrictFamily&&!groups.some(([g])=>g===family))family=groups[0]?.[0]||'';
    const cycle=selectedDefinition?.periodicity||'quarterly',cycleOptions=periodOptions(selectedDefinition||{periodicity:'quarterly'});
    if(!cycleOptions.some(entry=>entry.index===q))q=cycleOptions[0]?.index||1;
    const cycleChoice=cycleOptions.find(entry=>entry.index===q),periodState={year,q,cadence:cycle};
    const ended=quarterEnded(periodState,localDateKey());
    const rows=list.filter(i=>quarterlyDisplayFamily(i)===family&&(admin||available.includes(periodKey(i,year,q))));
    const areas=new Map(rows.filter(i=>i.areaId).map(i=>[i.areaId,i.areaTitle]));
    const folders=restrictFamily&&family==='rops'&&!id&&!areaId;
    if(areas.size&&!areas.has(selectedArea))selectedArea=folders?'':areas.keys().next().value;
    const inFolder=rows.filter(i=>!i.areaId||i.areaId===selectedArea);
    const pick=family==='rops'||family==='strategy'||family==='quality';
    setPickerLayout(pick);
    const choices=inFolder.map(i=>btn('choose',i.title,'data-id="'+i.id+'" data-progress-year="'+year+'" data-indicator-progress="period:'+periodKey(i,year,q)+'"'+(pick?' class="sat-primary"':''))).join('');
    const results=folders&&areas.size&&!selectedArea?'<h3>Áreas das ROPs</h3><div class="sat-indicators">'+
      [...areas].map(([key,title])=>btn('area',title,'class="sat-primary" data-indicator-progress="area:'+esc(key)+'" data-progress-year="'+year+'" data-folder="'+esc(key)+'"')).join('')+'</div>':pick&&choices?'<h3>Resultados gerais</h3><div class="sat-indicators">'+choices+'</div>':choices;
    catalog.innerHTML='<div class="sat-year"><label>Ano<input type="number" inputmode="numeric" required min="2026" max="'+Math.max(2027,currentSahmtYear()+1,year)+'" value="'+year+'" data-yr></label></div>'+
      '<label>'+ (cycle==='semiannual'?'Semestre':cycle==='annual'?'Periodicidade':'Trimestre') +'<select data-q>'+options(cycleOptions.map(entry=>[entry.index,entry.label]),q)+'</select></label>'+
      (groups.length&&!restrictFamily?'<label>Pasta<select data-family>'+options(groups,family)+'</select></label>':'')+
      (areas.size&&!areaId&&!id&&!folders?'<label>Área das ROPs<select data-area>'+options([...areas],selectedArea)+'</select></label>':'')+
      (!ended?'<p class="ip-alert">'+esc(cycleChoice?.label||q+'º trimestre')+' de '+year+' inativo. Após o encerramento do período, a gestão poderá inserir os resultados e ativar cada análise.</p>':admin?'<p>Escolha um indicador para conferir os resultados e preparar as duas fases. A ativação é individual por período.</p>':'')+
      (ended?(results||'<p>Nenhuma análise publicada neste período.</p>'):'');
    attachYearPicker(find('[data-yr]'));
    find('[data-yr]').onchange=e=>{
      if(!e.target.reportValidity()){e.target.value=String(year);attachYearPicker(e.target);return;}
      e.target.onchange=null;
      const next=Number(e.target.value);
      if(admin){year=next;render();}else run(()=>load(next));
    };
    find('[data-q]').onchange=e=>{q=Number(e.target.value);render();};
    if(find('[data-area]'))find('[data-area]').onchange=e=>{selectedArea=e.target.value;render();};
    if(find('[data-family]'))find('[data-family]').onchange=e=>{family=e.target.value;const first=available.map(quarterFor).find(p=>p&&quarterlyDisplayFamily(p)===family);if(first&&!available.some(k=>{const p=quarterFor(k);return p&&quarterlyDisplayFamily(p)===family&&p.q===q;}))q=first.q;render();};
  }
  async function load(next){
    const result=await send('list',{year:next});
    if(!alive())return;
    available=result.available;year=next;
    const visible=available.map(quarterFor).filter(i=>i&&(!areaId||i.areaId===areaId)&&(!id||i.id===id)&&(!restrictFamily||quarterlyDisplayFamily(i)===family||id===i.id&&i.family===family));
    if(visible.length&&!visible.some(i=>i.q===q))q=visible[0].q;
    render();
  }
  function participate(selected,returnToPeriod=false){
    const child=new AbortController(),panel=document.createElement('div');
    host.append(panel);
    closeReport=()=>{child.abort();panel.remove();closeReport=null;};
    const live=()=>alive()&&!child.signal.aborted;
    mountIndicator(panel,{uid,signal:child.signal,isCurrent:live,attachYearPicker,
      request:(action,input)=>request(action,input,child.signal),quarterly:{...selected,close:returnToPeriod?back:closeReport}},[[selected.id,selected.title]]);
  }
  const fields=()=>Array.from(analysis.querySelectorAll('input[type=number]'));
  function otherMonthlyEntry(){
    const selected=item;
    const details=document.createElement('details'),summary=document.createElement('summary');
    const form=document.createElement('div'),periodYear=document.createElement('input'),month=document.createElement('select'),
     percentage=document.createElement('input'),notes=document.createElement('textarea'),save=document.createElement('button'),
     message=document.createElement('p');
    details.className='ip-stack';summary.textContent='Entrada de dados';details.append(summary);
    periodYear.type='number';periodYear.min='2026';periodYear.max='2099';periodYear.value=String(year);
    periodYear.inputMode='numeric';periodYear.setAttribute('aria-label','Ano do registro');
    const yearLabel=document.createElement('label');yearLabel.append('Ano',periodYear);
    const allowedMonths=cycleMonthRange(item);
    for(const index of allowedMonths){const option=document.createElement('option');option.value=String(index+1);option.textContent=monthLabels[index];month.append(option);}
    const currentMonth=Number(localDateKey(new Date()).slice(5,7))-1;
    month.value=String(allowedMonths.includes(currentMonth)?currentMonth+1:allowedMonths[0]+1);
    month.setAttribute('aria-label','Mês do registro');
    percentage.type='text';percentage.inputMode='decimal';percentage.placeholder='Ex.: 87,5';percentage.setAttribute('aria-label','Percentual do mês');
    notes.rows=2;notes.maxLength=2000;notes.setAttribute('aria-label','Observações do lançamento');
    save.type='button';save.className='sat-secondary';save.textContent='Salvar percentual';
    message.setAttribute('role','status');
    const field=(caption,node)=>{const label=document.createElement('label');label.append(caption,node);return label;};
    form.className='ip-fields';form.append(yearLabel,field('Mês',month),field('Percentual (%)',percentage),field('Observações',notes),save,message);
    details.append(form);attachYearPicker(periodYear);
    let rows=Array(12).fill(null),loadedYear=null,busyEntry=false;
    const fill=()=>{const row=rows[Number(month.value)-1];percentage.value=row?.percentage??'';notes.value=row?.notes||'';save.dataset.version=String(row?.version||0);};
    const load=async()=>{
      if(!periodYear.reportValidity())return;
      const selectedYear=Number(periodYear.value);
      if(selectedYear<2026||selectedYear>2099){message.textContent='Escolha um ano entre 2026 e 2099.';return;}
      busyEntry=true;save.disabled=true;message.textContent='Consultando lançamentos…';
      try{const result=await send('monthly.list',{id:selected.id,year:selectedYear});if(!alive())return;
       rows=(result.rows||[]).map(row=>row&&Number.isFinite(row.percentage)?row:null);loadedYear=selectedYear;
       fill();message.textContent='Percentuais mensais de '+selectedYear+'.';
      }catch(error){message.textContent=error.code==='FOLDER_DISABLED'?'A pasta está desativada.':'Não foi possível consultar os lançamentos.';}
      finally{busyEntry=false;save.disabled=false;}
    };
    periodYear.onchange=()=>{attachYearPicker(periodYear);loadedYear=null;if(details.open)void load();};
    month.onchange=fill;
    details.ontoggle=()=>{if(details.open&&loadedYear!==Number(periodYear.value))void load();};
    save.onclick=async()=>{
      if(busyEntry||loadedYear!==Number(periodYear.value))return;
      const raw=percentage.value.trim(),value=raw===''?null:/^\d+(?:[.,]\d{1,6})?$/.test(raw)?Number(raw.replace(',','.')):NaN;
      if(value!==null&&(!Number.isFinite(value)||value<0||value>100)){message.textContent='Informe um percentual entre 0 e 100.';return;}
      const m=Number(month.value),savedYear=loadedYear;busyEntry=true;save.disabled=true;message.textContent='Salvando…';
      try{const result=await send('monthly.save',{id:selected.id,year:loadedYear,month:m,percentage:value,notes:notes.value,version:Number(save.dataset.version||0)});
       if(!alive()||item!==selected||savedYear!==loadedYear)return;
       rows[m-1]=result.row;fill();message.textContent='Percentual salvo.';
       if(savedYear===item.year){
        source=monthlySource(item,rows.map(row=>row?.percentage??null));
        draw();notify('Percentual salvo.');
       }
      }catch(error){message.textContent=error.code==='SATISFACTION_CHANGED'?'O registro mudou. Consulte novamente antes de salvar.':'Não foi possível salvar o percentual.';}
      finally{busyEntry=false;save.disabled=false;}
    };
    return details;
  }
  function monthlyControls(){
    const labels=cycleValueLabels(item),range=cycleMonthRange(item),ready=source&&monthlyMean(source.values.slice(0,range.length))!==null,ended=quarterEnded(item,localDateKey());
    return '<section class="ip-stack"><h3>Percentuais mensais</h3>'+
      (source?'<div class="ip-metrics">'+source.values.map((n,i)=>'<span>'+labels[i]+'<b>'+rate(n)+'</b></span>').join('')+'</div>':'')+
      (source?.provisional?'<p>Há registros provisórios. Confira os resultados antes de publicar.</p>':'')+
      (item.family==='others'||!direct?btn('source',item.family==='others'?'Carregar percentuais mensais':'Buscar resultados no SAHMT'):'')+
      (ready&&ended?'<p>Cada mês tem o mesmo peso na média do período. Confira os valores mensais antes de preparar a análise.</p>'+
        btn('draft',draft?'Gerar novo rascunho com IA':'Preparar análise e questões com IA'):!ended?'<p>O período está em andamento. Registre os meses e prepare a análise após o encerramento.</p>':
        '<p>Para preparar a análise, registre os percentuais mensais do período em Entrada de dados neste indicador.</p>')+
      '<small>Somente a administração vê o rascunho. A equipe participa depois da ativação da Fase I.</small></section>';
  }
  function draw(){
    const monthly=usesMonthlyMean(item);
    const outdated=monthly&&draft&&!draft.published&&(!source||draft.values.some((v,i)=>v!==source.values[i])||draft.provisional!==source.provisional);
    setPickerLayout(monthly);
    catalog.hidden=true;
    if(monthly){heading.textContent=item.title+' · '+item.label;dialog.dataset.view='report';}
    const writable=!paused&&enabled&&allowed(quarterlyAccessPath(item))&&(item.family!=='qmentum'||allowed('registros/analises-indicadores'))&&allowed('indicadores');
    const active=!!draft?.enabled;
    analysis.innerHTML=(outdated?'<p class="ip-alert">Confira os lançamentos mensais e atualize o rascunho antes de publicar.</p>':'')+(draft?preview(item,draft):'<h3>'+esc(item.title)+'</h3><p>'+item.label+' · '+goal(item)+'</p>')+
      (draft?btn('toggle',active?'Ativo · Desativar':draft.published?'Desativado · Reativar':'Ativar e publicar a Fase I',
        'class="ip-switch" aria-pressed="'+active+'"'+(outdated||!enabled||!active&&!writable?' disabled':'')):'')+
      (active?btn('open','Abrir resultados e fases'):'')+
      (!writable?'<p>Somente consulta. Para liberar a edição, ative o planejamento e a pasta do indicador. Nos Indicadores Obrigatórios, confira também Análises de Indicadores.</p>':draft?.published?'':monthly?monthlyControls():
      '<section class="ip-stack"><h3>Resultados agregados (%)</h3><p>Use apenas valores conferidos. Deixe em branco o que não foi medido. Registre o consolidado com a fórmula do indicador.</p>'+
      (item.family==='others'||item.manual?'':btn('source','Buscar resultados no SAHMT'))+
      '<div class="ip-fields">'+quarterLabels(q).map((label,i)=>'<label>'+label+' (%)<input type="number" inputmode="decimal" min="0" max="100000000" step="any" value="'+(draft?.values[i]??'')+'"></label>').join('')+'</div>'+
      '<label><input type="checkbox" data-provisional'+(draft?.provisional?' checked':'')+'> Resultados provisórios</label>'+
      btn('draft',draft?'Gerar novo rascunho com IA':'Preparar análise e questões com IA')+
      '<small>O rascunho é exclusivo da administração até a publicação. Depois da ativação, as perguntas ficam preservadas.</small></section>');
    if(monthly&&item.family==='others'&&admin&&writable)analysis.append(otherMonthlyEntry());
    if(monthly&&(source||draft)){
      // Short previews use the same figures as the released report. Only published
      // editions expose the questions, personal contributions and scored actions.
      const current=draft?.published?draft:source||draft;
      const end=item.cadence==='semiannual'?item.q*6:item.cadence==='annual'?12:item.q*3;
      const values=Array.from({length:end},(_,i)=>source?.history?.[i]??null);
      if(!source?.history){const range=cycleMonthRange(item);range.forEach((month,index)=>{values[month]=current.values[index]??null;});}
      analysis.prepend(renderReport(dialog.ownerDocument,quarterFigures(item,values),item.period));
      if(!active){
        const phases=document.createElement('section');
        phases.className='sat-box sat-end';
        phases.innerHTML='<h3>INTERAÇÃO DA EQUIPE</h3><button type="button" class="sat-phase sat-locked" disabled>FASE I - CIÊNCIA E INTERAÇÃO<small>Aguardando publicação</small></button><button type="button" class="sat-phase sat-locked" disabled>FASE II - PLANO DE AÇÃO E RESULTADOS<small>Aguardando liberação</small></button>';
        analysis.append(phases);
      }
    }
  }
  analysis.oninput=()=>{
    const activate=find('[data-action=toggle]');
    if(activate&&!draft?.published){
      activate.disabled=true;
      notify('Os valores mudaram. Gere o rascunho novamente antes de ativar.');
    }
  };
  function select(selected){
    if(!selected||!quarterEnded(selected,localDateKey())&&!(admin&&selected.family==='others'))return;
    if(!admin)return participate(selected);
    return run(async()=>{
      const result=await send('inspect',{period:selected.period});
      if(!alive())return;
      item=selected;draft=result.draft;paused=result.paused===true;
      if(item.family==='others'&&!paused){
        const measurements=await send('monthly.list',{id:item.id,year:item.year});
        if(!alive())return;
        const history=(measurements.rows||[]).map(row=>row&&Number.isFinite(row.percentage)?row.percentage:null);
        source=monthlySource(item,history);
      }
      if(direct&&usesMonthlyMean(item)&&draft?.enabled&&!paused&&!managePublication){
        participate(item,true);
      }else draw();
    });
  }
  dialog.onclick=event=>{
    const button=event.target.closest('[data-action]');
    if(!button||busy)return;
    const op=button.dataset.action;
    if(op==='open')return participate(item);
    if(op==='area'){selectedArea=button.dataset.folder;render();return;}
    if(op==='choose'){
      const definition=quarterlyIndicators.find(i=>i.id===button.dataset.id);
      return select(quarterFor(periodKey(definition,year,q)));
    }
    if(!item||!admin)return;
    if(op==='source')return run(async()=>{
      try{
        if(item.family==='others'){
          const result=await send('monthly.list',{id:item.id,year:item.year});
          if(!alive())return;
          const history=(result.rows||[]).map(row=>row&&Number.isFinite(row.percentage)?row.percentage:null);
          source=monthlySource(item,history);
          draw();return;
        }
        const {readQuarter}=await import('./quarterly-source.js');
        if(!alive())return;
        const {values,provisional,history}=await readQuarter(item,uid,alive);
        if(!alive())return;
        if(usesMonthlyMean(item)){source={values,provisional,history};draw();return;}
        if(!values.slice(0,4).some(Number.isFinite)){notify('Não há medições válidas neste trimestre. Confira a pasta de origem.');return;}
        find('[data-provisional]').checked=provisional;analysis.oninput();
        fields().forEach((el,i)=>{el.value=values[i]??'';});
        notify(provisional?'Há resultados provisórios na origem. Confira as medições antes de concluir sobre a meta.':'Confira os valores importados. O total só é preenchido quando a base permite consolidar o trimestre.');
      }catch(error){if(error.code==='FOLDER_DISABLED')throw error;throw {code:'FC_SOURCE'};}
    });
    const payload={period:item.period,version:draft?.version||0};
    if(op==='draft'){
      if(usesMonthlyMean(item)){
        const months=cycleMonthRange(item);
        if(!source||monthlyMean(source.values.slice(0,months.length))===null)return notify('Registre todos os meses do período antes da análise.');
        payload.values=source.values;payload.provisional=source.provisional;
      }else{
        if(!fields().every(el=>el.reportValidity()))return;
        payload.provisional=find('[data-provisional]').checked;
        payload.values=fields().map(el=>el.value===''?null:el.valueAsNumber);
      }
      if(!payload.values.some(Number.isFinite))return notify('Informe pelo menos um resultado do período.');
      if(draft&&!confirm('Substituir o rascunho deste período por uma nova análise?'))return;
    }else if(op==='toggle'){
      payload.enabled=!draft.enabled;
      if(payload.enabled&&!confirm('Confirma os resultados, a análise e as questões para publicar esta edição à equipe?'))return;
    }else return;
    run(async()=>{
      const result=await send(op,payload);
      if(!alive())return;
      draft=result.draft;draw();
        notify(op==='draft'?'Rascunho salvo. Confira a análise e as respostas antes de ativar.':draft.enabled?'Fase I disponível.':'Atividade desativada. Pontos preservados.');
    });
  };
  dialog.showModal();
  if(admin&&direct&&id&&family==='quality')void select(quarterFor(periodKey(quarterlyIndicators.find(i=>i.id===id),year,q)));
  else if(admin&&direct&&id&&(family==='qmentum'||usesMonthlyMean(family))&&quarterEnded({year,q,cadence:quarterlyIndicators.find(i=>i.id===id)?.periodicity||'quarterly'},localDateKey()))void select(quarterFor(periodKey(quarterlyIndicators.find(i=>i.id===id),year,q)));
  else if(admin)render();else void run(()=>load(year));
  return close;
}

// The invitation contains a frozen set of periods. Only FI can confirm completion.
export function openRequiredQuarter(host,{uid,current,link,request,exit}){
  const dialog=document.createElement('dialog'),controller=new AbortController();
  dialog.className='sahmt-banner ip';
  dialog.classList.add('ip-required');
  dialog.setAttribute('aria-labelledby','required-quarter-title');
  dialog.innerHTML='<h2 id="required-quarter-title"></h2><div class="sahmt-banner-body ip-stack"></div>'+
    '<footer><button class="secondary-button" type="button">Voltar</button></footer>';
  const {activity,reports}=link.group;
  dialog.querySelector('h2').textContent=activity.title;
  const list=dialog.querySelector('.sahmt-banner-body');
  const alive=()=>!controller.signal.aborted&&current()&&dialog.isConnected;
  let closeChild=null,offset=0,lastProgress=null;
  const previousOffsets=[];
  const pageSize=4;
  function close(){
    controller.abort();closeChild?.();dialog.close();dialog.remove();
  }
  function back(){if(alive()&&!closeChild){close();exit();}}
  dialog.querySelector('footer button').onclick=back;
  dialog.oncancel=e=>{e.preventDefault();back();};
  function open(item){
    if(!alive()||closeChild)return;
    const child=new AbortController(),panel=document.createElement('div');
    host.append(panel);
    closeChild=()=>{child.abort();panel.remove();closeChild=null;};
    mountIndicator(panel,{uid,signal:child.signal,isCurrent:()=>alive()&&!child.signal.aborted,attachYearPicker,
      request:(action,input)=>request(action,input,child.signal),
      quarterly:{...item,close:()=>{closeChild?.();if(alive())void refresh();}}},[[item.id,item.title]]);
  }
  function draw(progress){
    if(!alive())return;
    lastProgress=progress;
    const done=progress.filter(row=>row.completed).length;
    list.innerHTML='<p role="status">'+done+' de '+reports.length+' indicadores concluídos</p>';
    for(const r of reports.slice(offset,offset+pageSize)){
      const item=quarterFor(r.period),state=progress.find(row=>row.id===r.id);
      if(!item||!state)continue;
      const button=document.createElement('button');
      button.className='sat-phase '+(state.completed?'sat-completed':state.closed?'sat-locked':'sat-pending');
      button.textContent=(state.completed?'✓ Concluído':state.closed?'Encerrado':'Pendente')+' · '+item.title;
      button.dataset.progressColor=state.completed?'green':state.started?'yellow':'red';
      button.disabled=!!state.closed&&!state.completed;
      button.onclick=()=>open(item);
      list.append(button);
    }
    // Use the actual label heights. Short screens may fit fewer entries.
    if(offset||reports.length>pageSize||list.scrollHeight>list.clientHeight+1){
      const nav=document.createElement('div');
      nav.className='sahmt-banner-controls';
      const before=document.createElement('button'),after=document.createElement('button');
      before.className=after.className='secondary-button';
      before.textContent='Anteriores';after.textContent='Próximos';
      nav.append(before,after);
      list.append(nav);
      const entries=[...list.querySelectorAll('.sat-phase')];
      while(entries.length>1&&list.scrollHeight>list.clientHeight+1)entries.pop().remove();
      before.disabled=!offset;
      after.disabled=offset+entries.length>=reports.length;
      before.onclick=()=>{offset=previousOffsets.pop()??0;draw(progress);};
      after.onclick=()=>{previousOffsets.push(offset);offset+=entries.length;draw(progress);};
    }
    list.scrollTop=0;
  }
  async function refresh(){
    lastProgress=null;
    list.textContent='Conferindo sua participação…';
    try{
      const result=await request('satisfaction.phaseStatus',{id:link.id},controller.signal);
      if(!alive())return;
      if(result.unavailable){
        list.textContent=result.reason==='PHASE_CLOSED'?'O período de interação foi encerrado.':'Há indicadores indisponíveis neste trimestre.';
        return;
      }
      if(result.items?.length!==reports.length||reports.some(r=>!result.items.find(v=>v.id===r.id)))throw Error();
      draw(result.items);
    }catch{
      if(!alive())return;
      list.innerHTML='<p>Não foi possível conferir as participações.</p><button class="secondary-button">Tentar novamente</button>';
      list.querySelector('button').onclick=refresh;
    }
  }
  const resize=()=>{if(lastProgress&&alive())draw(lastProgress);};
  window.addEventListener('resize',resize,{signal:controller.signal});
  document.fonts?.ready.then(resize);
  host.append(dialog);dialog.showModal();void refresh();
  return close;
}
