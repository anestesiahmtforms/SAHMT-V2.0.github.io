import {formatDisplayDate, formatDisplayDateTime} from './date-format.js';
import './qmentum-ui.css';
import './qmentum-monthly-bars.css';
import {QMENTUM_INDICATORS,COUNT_KEYS,FIELD_LABELS,PRODUCTION,emptyInputs,getIndicator} from './qmentum-catalog.js';
import {calculateMonth,monthlySeries,productionTotals,aggregateResults,periodKey,percent,RESULT_LABELS} from './qmentum-engine.js';
import {createDraftStore} from './qmentum-data.js';
import {escapeQ as e,MONTHS,monthlyChart,performanceChart,resultCard,exportQmentumCsv} from './qmentum-charts.js';
import {analysisFor} from './qmentum-references.js';
import {quarterFacts,sameAnalysisFacts} from './qmentum-quarterly.js';
import {renderMonthlyOverview} from './qmentum-overview.js';
import {mountQmentumPrintInput} from './qmentum-print-ui.js';
import {monthlyPrintSummary,mountMonthlyPrints} from './qmentum-monthly-print-ui.js';

const clone=x=>structuredClone(x);
const FULL_MONTHS=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const FIRST_INDICATOR_YEAR=2026;
const LAST_INDICATOR_YEAR=2200;
const indicatorYears=Array.from({length:LAST_INDICATOR_YEAR-FIRST_INDICATOR_YEAR+1},(_,index)=>FIRST_INDICATOR_YEAR+index);
const message=error=>({
 QMENTUM_WRITE_BUSY:'O servidor está concluindo outra operação. Seu rascunho foi preservado; tente salvar novamente.',QMENTUM_WRITE_UNAVAILABLE:'Não foi possível confirmar o salvamento. Seu rascunho está preservado; tente novamente para conferir a mesma solicitação, sem duplicá-la.',QMENTUM_WRITE_DISABLED:'O salvamento do QMENTUM ainda não está habilitado.',QMENTUM_WRITE_CONFIG_REQUIRED:'O canal de salvamento do QMENTUM ainda não está configurado.',
 QMENTUM_PERMISSION_DENIED:'Seu acesso ao QMENTUM ou à unidade não está liberado.',QMENTUM_CONFIG_REQUIRED:'A configuração institucional do QMENTUM ainda não está liberada no FC.',
 QMENTUM_SESSION_CHANGED:'A sessão mudou. Entre novamente antes de salvar.',QMENTUM_VERSION_CONFLICT:'Outra pessoa atualizou esta competência. Seu rascunho foi preservado; recarregue e reconcilie os valores antes de salvar.',
 QMENTUM_MONTH_CLOSED:'Competência fechada. Um gestor precisa reabri-la com justificativa.',QMENTUM_CLOSE_PENDING:'Fechamento bloqueado: revise os indicadores, suas definições, contagens e seguimentos.',
 QMENTUM_REVIEW_DENIED:'A revisão exige perfil autorizado, rascunho salvo e ausência de inconsistências.',QMENTUM_SAVE_BEFORE_REVIEW:'Salve as alterações antes da revisão.',
 QMENTUM_COUNT_INVALID:'Preencha contagens inteiras de 0 a 10 milhões; vazio não equivale a zero.',QMENTUM_DEFINITION_INVALID:'Confira vigência, critérios, metas e justificativa da definição.',
 QMENTUM_IMPORT_CONFLICT:'Importação bloqueada: já existe uma competência neste período.',QMENTUM_IMPORT_NOT_STAGED:'Prepare o lote e preserve sua cópia antes da ativação.',
 QMENTUM_REQUIRED_SHEET_MISSING:'A planilha deve conter ANESTESIAS, TAXA (com espaço final) e OUTROS INDICADORES.',QMENTUM_REBASE_DENIED:'A atualização de definição exige gestor, rascunho salvo e justificativa.'
}[error?.message]||'Não foi possível concluir. Confira a conexão, o acesso ao FC e os campos. Nenhum erro bruto foi registrado.');
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const button=(id,label)=>`<button type="button" class="secondary-button" data-qm-action="${id}">${label}</button>`;

/** UI accepts an injected repository for local, synthetic browser checks. Production passes FC only. */
export async function mountQmentumModule(root,{repository:repo,uid,isCurrent=()=>true,drafts=createDraftStore(),openCalendarOnMount=false}={}) {
 let disposed=false,busy=false,sequence=0,modal=null,opener=null,listScroll=0,indicatorOpener=null,mode=null,backAction=null,printCleanup=null,calendarSelected=false,inputs=emptyInputs(),dirty=false,rows=[],record=null,defs=null;
 let calendarFlow=false,calendarAction=null,monthlyPreview=null;
 const context=await repo.open();if(!isCurrent())return ()=>{};
 if(!context.units.length)throw Error('QMENTUM_PERMISSION_DENIED');
 const today=new Date(),localToday=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
 let unitId=context.units[0].unitId,year=today.getFullYear(),month=today.getMonth()+1,date=localToday;
 const manager=context.access.role==='manager',reviewer=['reviewer','manager'].includes(context.access.role);
 const current=()=>!disposed&&isCurrent()&&root.isConnected;
 const scope=()=>({uid,unitId,period:periodKey(year,month)});
 const unitLabel=()=>context.units.find(u=>u.unitId===unitId)?.name||unitId;
 const competenceLabel=()=>`${FULL_MONTHS[month-1]} de ${year}`;
 const notice=text=>{const node=root.querySelector('.qm-module-status');if(node)node.textContent=text;};
 const status=text=>{const node=modal?.querySelector('.qm-status');if(node)node.textContent=text;else notice(text);};
 const remember=()=>{if(dirty)try{drafts.save(scope(),{inputs,baseVersion:record?.version||0,referenceDate:date});}catch{status('Não foi possível guardar o rascunho local. Mantenha esta janela aberta e salve no FC.');return false;}return true;};
 const selectDate=value=>{date=value;if(record?.status!=='CLOSED'&&value!==(record?.referenceDate||null)){dirty=true;remember();}};
 const run=async task=>{if(busy||!current())return;busy=true;const frozen=[...root.querySelectorAll('input,select,button'),...(modal?.querySelectorAll('input,select,textarea,button')||[])].map(node=>[node,node.disabled]);frozen.forEach(([node])=>node.disabled=true);try{await task();}catch(error){if(current())status(message(error));}finally{busy=false;frozen.forEach(([node,disabled])=>{if(node.isConnected)node.disabled=disabled;});}};
 const result=()=>calculateMonth(inputs,defs,{inputVersion:record?.version||0,calculatedAt:record?.updatedAt?.toDate?.().toISOString()||null});
 const paintCards=()=>{
  const grid=modal?.querySelector('.qm-grid');if(!grid)return;
  const scroll=grid.scrollTop;
  const previousMonths=MONTHS.slice(0,month-1).map((label,index)=>({label,results:rows.find(row=>row.month===index+1)?.results}));
  grid.innerHTML=QMENTUM_INDICATORS.map(d=>{
   const history=previousMonths.length?`<span class="qm-indicator__history"><span class="qm-indicator__history-label">Meses anteriores</span>
    <span class="qm-indicator__history-values">${previousMonths.map(({label,results})=>{
     const ratio=results?.[d.id]?.ratio;
     return `<span class="qm-indicator__history-month"><span>${label}</span><b${ratio==null?' aria-label="Sem resultado"':''}>${percent(ratio)}</b></span>`;
    }).join('')}</span></span>`:'';
   return `<button class="qm-indicator" data-qm-indicator="${d.id}" type="button"><span class="qm-indicator__code">${d.id}</span><span class="qm-indicator__name">${e(d.name)}</span><span class="qm-indicator__result">${resultCard(record?.results?.[d.id])}</span>${history}</button>`;
  }).join('');
  grid.scrollTop=scroll;
 };
 const paintOverview=()=>{root.querySelector('[data-qm-home-overview]').innerHTML=renderMonthlyOverview(dirty?{...record,inputs}:record,{year,month});root.querySelector('[data-qm-draft]').hidden=!dirty;};
 const tools=()=>`<nav class="qm-tools" aria-label="Ferramentas QMENTUM"><select class="qm-tools-menu" aria-label="Ações do módulo"><option value="">Entrada, painel e ferramentas…</option><option value="entry">Entrada mensal</option><option value="dashboard">Painel / exportar</option><option value="history">Histórico</option>${manager?'<option value="import">Importar XLSX</option><option value="config">Definições / metas</option>':''}</select>${button('entry','Entrada mensal')}${button('dashboard','Painel / exportar')}${button('history','Histórico')}${manager?button('import','Importar XLSX')+button('config','Definições / metas'):''}</nav>`;
 root.innerHTML=`<section class="qm-module" aria-label="Registro e análise de indicadores"><div class="qm-controls"><label>Unidade<select id="qm-unit">${context.units.map(u=>`<option value="${e(u.unitId)}">${e(u.name)}</option>`).join('')}</select></label><label>MÊS<input id="qm-date" type="month" min="1900-01" max="2200-12" value="${periodKey(year,month)}"></label></div><p class="qm-module-status" role="status" aria-live="polite"></p><div class="qm-overview-scroll"><p class="qm-notice" data-qm-draft hidden>Rascunho nesta janela. Salve no FC para confirmar as alterações.</p><div data-qm-home-overview></div></div><div class="qm-home-actions">${manager?'<div class="qm-entry-actions">'+button('entry','Entrada manual')+(repo.prints?button('prints','Entrada por prints'):'')+'</div>':''}${button('indicators','INDICADORES OBRIGATÓRIOS QMENTUM')}</div></section>`;
 const knownDefinitions=new Map([[context.definitions.version,context.definitions]]);
 const load=async(selection={})=>{
  const nextUnit=selection.unitId??unitId;let nextYear=selection.year??year,nextMonth=selection.month??month;
  const ticket=++sequence;notice('Carregando competência no FC…');
  try {
   if(selection.latest&&repo.latest){const latest=await repo.latest(nextUnit);if(!current()||ticket!==sequence)return false;nextYear=latest?.year??today.getFullYear();nextMonth=latest?.month??today.getMonth()+1;}
   const data=await repo.year(nextUnit,nextYear);if(!current()||ticket!==sequence)return false;
   const versions=new Map(knownDefinitions);
   for(const r of data)if(!versions.has(r.definitionVersion))versions.set(r.definitionVersion,await repo.definition(r.definitionVersion));
   if(!current()||ticket!==sequence)return false;
   const nextRows=data.map(r=>({...r,results:calculateMonth(r.inputs,versions.get(r.definitionVersion),{inputVersion:r.version,calculatedAt:r.updatedAt?.toDate?.().toISOString()||null})}));
   const nextRecord=nextRows.find(d=>d.month===nextMonth)||null,nextDefs=nextRecord?versions.get(nextRecord.definitionVersion):context.definitions;
   let nextInputs=clone(nextRecord?.inputs||emptyInputs()),nextDirty=false,nextDate=nextRecord?.referenceDate||periodKey(nextYear,nextMonth)+'-01';
   const draft=drafts.read({uid,unitId:nextUnit,period:periodKey(nextYear,nextMonth)});
   let conflict=false;
   if(draft){if(draft.baseVersion===(nextRecord?.version||0)&&nextRecord?.status!=='CLOSED'){nextInputs=draft.inputs;nextDate=draft.referenceDate;nextDirty=true;}else conflict=true;}
   unitId=nextUnit;year=nextYear;month=nextMonth;rows=nextRows;record=nextRecord;defs=nextDefs;inputs=nextInputs;dirty=nextDirty;date=nextDate;
   for(const [version,value] of versions)knownDefinitions.set(version,value);
   root.querySelector('#qm-unit').value=unitId;root.querySelector('#qm-date').value=periodKey(year,month);paintOverview();paintCards();
   notice(conflict?'Existe rascunho de outra versão. Consulte Histórico para reconciliá-lo; ele não substituiu os dados atuais.':unitLabel()+' · '+competenceLabel()+' · '+(record?.status||'Sem registro')+' · '+(dirty?'Rascunho local recuperado; ainda não salvo no FC.':'Dados do FC carregados.'));
   return true;
  } catch(error) {
   if(current()&&ticket===sequence){root.querySelector('#qm-unit').value=unitId;root.querySelector('#qm-date').value=periodKey(year,month);const control=modal?.querySelector('[data-date]');if(control)control.value=date;}
   throw error;
  }
 };

 const dismiss=()=>{printCleanup?.();printCleanup=null;modal?.close();modal?.remove();modal=null;mode=null;backAction=null;calendarFlow=false;monthlyPreview=null;paintOverview();const target=opener?.isConnected?opener:root.querySelector('[data-qm-action="indicators"]');target?.focus({preventScroll:true});};
 const close=()=>{if(busy||modal?.querySelector('[data-print-root][aria-busy="true"]')){status('Aguarde a conclusão da operação.');return;}if(!remember())return;(backAction||dismiss)();};
 const show=(title,body,{back=null,selection=false,showPeriod=true,calendarYear=null}={})=>{
  printCleanup?.();printCleanup=null;modal?.close();modal?.remove();modal=document.createElement('dialog');modal.className='qm-dialog'+(selection?' qm-dialog--selection':'')+(calendarYear===null?'':' qm-dialog--calendar');modal.setAttribute('aria-labelledby','qm-dialog-title');
  backAction=back||(mode==='entry'||mode==='indicators'?dismiss:()=>renderIndicators(true));
  const subtitle=showPeriod?`${e(unitLabel())} · ${competenceLabel()} · ${record?.status||'Rascunho'} · Definição v${defs.version}`:e(unitLabel());
  const yearControl=calendarYear===null?'':`<select class="qm-year-select" aria-label="Ano dos indicadores QMENTUM" data-qm-year>${indicatorYears.map(option=>
   `<option value="${option}"${option===calendarYear?' selected':''}>${option}</option>`).join('')}</select>`;
  modal.innerHTML=`<header class="qm-dialog__header"><h3 id="qm-dialog-title" tabindex="-1">${e(title)}</h3>${yearControl}<small>${subtitle}</small></header><div class="qm-dialog__body">${body}<p class="qm-status" role="status" aria-live="polite"></p></div><footer class="qm-dialog__footer"><button type="button" class="secondary-button" data-qm-close>VOLTAR</button></footer>`;
  document.body.append(modal);modal.querySelector('[data-qm-close]').onclick=close;modal.addEventListener('cancel',ev=>{ev.preventDefault();close();});modal.showModal();modal.querySelector('h3').focus();
 };
 const printInput=()=>{
  if(!manager||!repo.prints)return;if(dirty){notice('Salve o rascunho atual antes de importar os prints.');return;}
  mode='prints';const selected={unitId,year,month,period:periodKey(year,month)};show('ENTRADA POR PRINTS','<div data-qm-print-host></div>',{back:dismiss});
  printCleanup=mountQmentumPrintInput(modal.querySelector('[data-qm-print-host]'),{unitId,period:selected.period,client:repo.prints,isCurrent:()=>current()&&mode==='prints',onSaved:()=>{void run(async()=>{await load({unitId:selected.unitId,year:selected.year,month:selected.month});if(current()){dismiss();notice('Importação conferida e confirmada no FC.');}});}});
 };
 const openTool=action=>{switch(action){case 'entry':return renderEntry();case 'prints':return printInput();case 'dashboard':return dashboard();case 'history':return history();case 'config':if(manager)return config();break;case 'import':if(manager)return importer();break;}};
 const calendarBack=()=>renderCalendar(true);
 const renderCalendar=(restore=false)=>{
  calendarFlow=true;
  mode='calendar';
  const initialYear=Math.max(FIRST_INDICATOR_YEAR,year);
  show('Ano dos indicadores QMENTUM',`<div class="qm-calendar" role="group" aria-label="Meses de ${initialYear}">${FULL_MONTHS.map((name,index)=>{
   const quarterEnd=(index+1)%3===0;
   return `<div class="qm-month-card${quarterEnd?' qm-month-card--quarter':''}" data-qm-month="${index+1}"><h4>${name}</h4>
    <button type="button" class="qm-month-action qm-month-action--data" data-qm-month-action="data" aria-label="Dados de ${name}">Dados</button>
    <button type="button" class="qm-month-action qm-month-action--indicators" data-qm-month-action="indicators" aria-label="Indicadores de ${name}">Indicadores</button>
    ${quarterEnd?`<button type="button" class="qm-month-action qm-month-action--analysis" data-qm-month-action="analysis" aria-label="Análise de ${name}">Análise</button>`:''}
   </div>`;
  }).join('')}</div>`,
   {back:dismiss,showPeriod:false,calendarYear:initialYear});
  const yearPicker=modal.querySelector('[data-qm-year]');
  const calendar=modal.querySelector('.qm-calendar');
  yearPicker.onchange=()=>calendar.setAttribute('aria-label',`Meses de ${yearPicker.value}`);
  calendar.onclick=ev=>{
   const target=ev.target.closest('[data-qm-month-action]');
   if(!target)return;
   run(async()=>{
    const selectedYear=Number(yearPicker.value),selectedMonth=Number(target.closest('[data-qm-month]').dataset.qmMonth);
    if(year!==selectedYear||month!==selectedMonth){
     if(!remember()||!await load({year:selectedYear,month:selectedMonth}))return;
     monthlyPreview=null;
    }
    calendarSelected=true;
    calendarAction=target.dataset.qmMonthAction;
    if(calendarAction==='data')renderMonthlyData();
    else if(calendarAction==='analysis')renderQuarterAnalyses();
    else renderIndicators();
   });
  };
  if(restore&&year===initialYear&&calendarAction){
   calendar.querySelector(`[data-qm-month="${month}"] [data-qm-month-action="${calendarAction}"]`)?.focus();
  }
 };
 const renderQuarterAnalyses=(selectedId='')=>{
  mode='quarter-list';
  const selectedYear=year,selectedQuarter=month/3;
  const options=QMENTUM_INDICATORS.map(({id,name})=>
   `<option value="${id}"${id===selectedId?' selected':''}>${id} · ${e(name)}</option>`).join('');
  show(`Análise · ${selectedQuarter}º trimestre de ${selectedYear}`,`
   <label class="qm-field">Indicador<select data-quarter-indicator><option value="">Selecione um indicador</option>${options}</select></label>
   <div class="qm-actions"><button type="button" class="secondary-button" data-open-quarter${selectedId?'':' disabled'}>Abrir análise</button></div>`,
   {back:calendarBack,showPeriod:false});
  const indicator=modal.querySelector('[data-quarter-indicator]');
  const open=modal.querySelector('[data-open-quarter]');
  indicator.onchange=()=>{open.disabled=!indicator.value;};
  open.onclick=()=>{
   const id=indicator.value;
   if(getIndicator(id))run(()=>quarterly(id,selectedQuarter,selectedYear,()=>renderQuarterAnalyses(id)));
  };
  if(selectedId)indicator.focus({preventScroll:true});
 };
 const renderMonthlyData=()=>{
  mode='month-data';
  const canReadPrints=manager&&record?.status!=='CLOSED';
  show(`Dados · ${competenceLabel()}`,`<div class="qm-monthly-data-actions">${button('entry','Manual')}
   <button type="button" class="secondary-button" data-qm-action="read-month" aria-expanded="false" aria-controls="qm-month-print" ${canReadPrints?'':'disabled'}>Print</button>
   </div><div id="qm-month-print" hidden></div>`,{back:calendarBack});
  const host=modal.querySelector('#qm-month-print');
  modal.querySelector('[data-qm-action="entry"]').onclick=()=>{
   if(!host.querySelector('[aria-busy="true"]'))run(()=>renderEntry(renderMonthlyData));
  };
  const print=modal.querySelector('[data-qm-action="read-month"]');
  if(!canReadPrints)return;
  print.onclick=()=>{
   if(host.querySelector('[aria-busy="true"]'))return;
   host.hidden=!host.hidden;
   print.setAttribute('aria-expanded',String(!host.hidden));
   if(host.hidden)return;
   if(!host.firstElementChild)mountMonthlyPrints(host,{period:periodKey(year,month),isCurrent:()=>current()&&mode==='month-data'&&host.isConnected,
    onRead:preview=>{
     if(preview.period!==periodKey(year,month)||record?.status==='CLOSED')return;
     const source=`Leitura dos prints (${preview.period}): Bloco / Hemodinâmica ${preview.block}; Endoscopia ${preview.endoscopy}.`;
     const prefix=`Leitura dos prints (${preview.period}): `;
     const priorComment=inputs.comment.split('\n').filter(line=>!line.startsWith(prefix)).join('\n').trimEnd();
     const comment=priorComment?`${priorComment}\n${source}`:source;
     if(comment.length>2000)throw Error('Reduza o texto de Fonte, justificativa ou exceções antes de preencher pelos prints.');
     const changed=Object.keys(preview.counts).filter(key=>
      inputs.counts[key]!=null&&inputs.counts[key]!==preview.counts[key]||inputs.notApplicable.includes(key));
     for(const [key,value] of Object.entries(preview.counts)){
      if(inputs.counts[key]!==value||inputs.notApplicable.includes(key))inputs.origins[key]='MANUAL';
      inputs.counts[key]=value;
     }
     inputs.notApplicable=inputs.notApplicable.filter(key=>!Object.hasOwn(preview.counts,key));
     inputs.comment=comment;
     monthlyPreview={...preview,changed};
     dirty=true;
     remember();
     renderEntry(renderMonthlyData);
     status('Campos preenchidos. Confira a prévia e salve no FC para confirmar.');
    }});
   host.querySelector('input')?.focus();
  };
 };
 const renderIndicators=(restore=false)=>{
  mode='indicators';show('INDICADORES OBRIGATÓRIOS QMENTUM',`${tools()}<div class="qm-grid" aria-label="18 indicadores"></div>`,{selection:true,back:calendarFlow?calendarBack:null});paintCards();
  modal.querySelector('.qm-grid').scrollTop=listScroll;
  modal.addEventListener('click',ev=>{const target=ev.target.closest('button');if(!target)return;if(target.dataset.qmIndicator){indicatorOpener=target.dataset.qmIndicator;listScroll=modal.querySelector('.qm-grid').scrollTop;run(()=>renderIndicator(indicatorOpener));}else if(target.dataset.qmAction)run(()=>openTool(target.dataset.qmAction));});
  modal.querySelector('.qm-tools-menu').onchange=ev=>{const action=ev.target.value;ev.target.value='';run(()=>openTool(action));};
  if(restore&&indicatorOpener)modal.querySelector(`[data-qm-indicator="${indicatorOpener}"]`)?.focus({preventScroll:true});
 };
 const field=key=>`<label class="qm-field">${e(FIELD_LABELS[key])}<select data-state="${key}" ${record?.status==='CLOSED'?'disabled':''} aria-label="Estado de ${e(FIELD_LABELS[key])}"><option value="VALUE" ${inputs.counts[key]!=null?'selected':''}>Informado (inclusive zero)</option><option value="MISSING" ${inputs.counts[key]==null&&!inputs.notApplicable.includes(key)?'selected':''}>Não informado</option><option value="NA" ${inputs.notApplicable.includes(key)?'selected':''}>Não aplicável</option></select><input type="number" min="0" max="10000000" step="1" inputmode="numeric" data-count="${key}" value="${inputs.counts[key]??''}" ${record?.status==='CLOSED'||inputs.notApplicable.includes(key)?'disabled':''}><small>Origem: ${e(inputs.origins[key]||'UNINFORMED')}</small></label>`;
 const check=(key,label)=>`<label class="qm-checkbox"><input type="checkbox" data-confirm="${key}" ${inputs[key]?'checked':''} ${record?.status==='CLOSED'?'disabled':''}>${label}</label>`;
 const editing=(keys,{fixedPeriod=false}={})=>`<label class="qm-field">DATA / COMPETÊNCIA<input type="date" data-date value="${date}" min="1900-01-01" max="2200-12-31" ${fixedPeriod||record?.status==='CLOSED'?'disabled':''}></label><p class="qm-notice">Um registro por unidade e mês. Alterar um denominador compartilhado recalcula os indicadores que o utilizam, sem somar um segundo lançamento.</p><div class="qm-form-grid">${[...new Set(keys)].map(field).join('')}</div><label class="qm-field">Fonte, justificativa ou exceções<textarea data-comment maxlength="2000" ${record?.status==='CLOSED'?'disabled':''}>${e(inputs.comment)}</textarea></label>`;
 const saveActions=()=>`<div class="qm-actions">${record?.status!=='CLOSED'?button('save','Salvar rascunho no FC'):''}${reviewer&&record?.status==='DRAFT'?button('review','Revisar'):''}${reviewer&&record?.status==='REVIEWED'?button('close','Fechar competência'):''}${manager&&record?.status==='CLOSED'?button('reopen','Reabrir com motivo'):''}${manager&&record?.status==='DRAFT'&&defs.version!==context.definitions.version?button('rebase','Aplicar definição vigente'):''}</div>`;
 const quarterly=async(id,selectedQuarter=Math.ceil(month/3),selectedYear=year,returnTo=null)=>{
  mode='quarterly';let facts=null,versions=[];
  const data=await repo.year(unitId,selectedYear);
  const prior=await repo.year(unitId,selectedYear-1);
  if(!current())return;
  try{facts=quarterFacts({rows:[...data,...prior],indicatorId:id,year:selectedYear,quarter:selectedQuarter});}catch(error){if(error.message!=='QMENTUM_QUARTER_NOT_ENDED')throw error;}
  if(repo.quarterlyAnalyses)versions=await repo.quarterlyAnalyses(unitId,selectedYear,selectedQuarter,id);
  if(!current())return;
  const latest=versions.find(v=>v.status==='GENERATED_PENDING_REVIEW'||v.status==='REVIEWED');
  const stale=latest&&!sameAnalysisFacts(latest.facts,facts);
  const canParticipate=latest?.reviewed===true&&latest.status==='REVIEWED'&&!stale;
  const canPreAnalyze=latest?.status==='GENERATED_PENDING_REVIEW'&&!stale;
  const participationRows=(canParticipate||canPreAnalyze)&&repo.participations?await repo.participations(unitId,latest.id):[];
  if(!current())return;
  const locked=returnTo?' disabled':'';
  show(`${id} · ANÁLISE CRÍTICA TRIMESTRAL E PLANO DE MELHORIA`,`<div class="qm-form-grid"><label class="qm-field">Ano<input data-quarter-year type="number" min="1900" max="2200" value="${selectedYear}"${locked}></label><label class="qm-field">Trimestre<select data-quarter${locked}>${[1,2,3,4].map(q=>`<option ${q===selectedQuarter?'selected':''} value="${q}">${q}º trimestre</option>`).join('')}</select></label></div><p>Cobertura: ${facts?.coverage??0}/3 meses · ${!facts?'Trimestre ainda não encerrado':facts.status==='NO_DATA'?'Sem dados':facts.status==='COMPLETE'?'Completa':'Parcial / qualidade dos dados'}.</p><p>${!latest?'Análise aguardando configuração, evidências ou cota gratuita.':stale?'Análise anterior desatualizada; aguardando reprocessamento.':latest.reviewed?'Análise gerada por IA — revisada':'Análise gerada por IA — pendente de revisão'}</p>${latest&&!stale?`<section class="qm-ai-analysis">${latest.paragraphs.slice(0,2).map(p=>`<p>${e(p)}</p>`).join('')}</section>`:''}<details><summary>Histórico de análises (${versions.length})</summary>${versions.map(v=>`<p>${e(v.status)} · ${e(formatDisplayDateTime(v.generatedAt))}${v.signature===latest?.signature?' · versão exibida':''}</p>`).join('')}</details>${reviewer&&latest&&!stale&&!latest.reviewed?button('review-analysis','CONFIRMAR REVISÃO DA ANÁLISE'):''}${button('back-indicator',returnTo?'VOLTAR À LISTA':'VOLTAR AO INDICADOR')}`,{back:returnTo||(()=>renderIndicator(id))});
  const reload=()=>quarterly(id,selectedQuarter,selectedYear,returnTo);
  const update=()=>run(()=>quarterly(id,Number(modal.querySelector('[data-quarter]').value),Number(modal.querySelector('[data-quarter-year]').value),returnTo));
  if(canPreAnalyze&&repo.participate){
   const prior=participationRows.find(p=>p.actorUid===uid&&p.modality==='PRE_ANALYSIS');
   const section=document.createElement('section');
   section.className='qm-participation';
   section.innerHTML=prior?'<p role="status">'+(prior.status==='CONFIRMED'?'Participação na pré-análise confirmada.':'Participação na pré-análise enviada para validação.')+'</p>':
    button('pre-analysis','REGISTRAR PARTICIPAÇÃO NA PRÉ-ANÁLISE');
   modal.querySelector('[data-qm-action="back-indicator"]').before(section);
   const action=section.querySelector('button');
   if(action)action.onclick=()=>run(async()=>{
    await repo.participate({unitId,analysisId:latest.id,signature:latest.signature,modality:'PRE_ANALYSIS'});
    await reload();
   });
  }
  if(canParticipate&&repo.participate){
   const own=participationRows.filter(p=>p.actorUid===uid),ack=own.find(p=>p.modality==='ACKNOWLEDGEMENT'),suggestion=own.find(p=>p.modality==='SUGGESTION');
   const section=document.createElement('section');section.className='qm-participation';section.innerHTML=`<h3>CIÊNCIA E PARTICIPAÇÃO</h3><p>Ciência: 1 ponto. Sugestão aprovada: mais 2 pontos. Total acumulável: 3 pontos por análise. Sem pontuação duplicada.</p>${ack?`<p>Ciência: ${e(ack.status==='CONFIRMED'?'confirmada · 1 ponto':'aguardando validação')}.</p>`:button('ack-analysis','DAR CIÊNCIA — 1 PONTO')}${suggestion?`<p>Sugestão: ${e(({PENDING:'aguardando validação',AWAITING_APPROVAL:'aguardando aprovação',APPROVED:'aprovada · 2 pontos',REJECTED:'não aprovada',BLOCKED:'revisão necessária'})[suggestion.status]||'aguardando validação')}.</p>`:`<label class="qm-field">Sugestão de melhoria<textarea data-qm-suggestion maxlength="2000" rows="3" placeholder="Descreva sua sugestão (mínimo 8 caracteres)"></textarea></label>${button('suggest-analysis','ENVIAR SUGESTÃO — 2 PONTOS SE APROVADA')}`}<div data-qm-suggestion-reviews></div>`;
   modal.querySelector('[data-qm-action="back-indicator"]').before(section);
   const send=(modality,suggestion='')=>run(async()=>{await repo.participate({unitId,analysisId:latest.id,signature:latest.signature,modality,suggestion});await reload();status('Participação enviada. A pontuação depende da validação no servidor.');});
   section.querySelector('[data-qm-action="ack-analysis"]')?.addEventListener('click',()=>send('ACKNOWLEDGEMENT'));
   section.querySelector('[data-qm-action="suggest-analysis"]')?.addEventListener('click',()=>send('SUGGESTION',section.querySelector('[data-qm-suggestion]').value));
   if(manager&&repo.reviewSuggestion)for(const p of participationRows.filter(p=>p.modality==='SUGGESTION'&&p.status==='AWAITING_APPROVAL'&&p.actorUid!==uid)){
    const card=document.createElement('article');card.innerHTML=`<h4>Sugestão para avaliação</h4><p>${e(p.suggestion)}</p><label class="qm-field">Parecer<textarea data-review-reason maxlength="1000" rows="2"></textarea></label>${button('approve','APROVAR SUGESTÃO — 2 PONTOS')}${button('reject','NÃO APROVAR')}`;
    for(const [action,decision] of [['approve','APPROVE'],['reject','REJECT']])card.querySelector(`[data-qm-action="${action}"]`).onclick=()=>run(async()=>{await repo.reviewSuggestion({unitId,participation:p,decision,reason:card.querySelector('[data-review-reason]').value});await reload();status('Parecer enviado para validação no servidor.');});
    section.querySelector('[data-qm-suggestion-reviews]').append(card);
   }
  }
  modal.querySelector('[data-qm-action="review-analysis"]')?.addEventListener('click',()=>run(async()=>{const reason=window.prompt('Justificativa da revisão (mínimo 8 caracteres):');if(reason===null)return;await repo.requestAnalysisReview({unitId,analysisId:latest.id,signature:latest.signature,reason});status('Revisão enviada para validação no servidor. Ainda não marcada como revisada.');}));
  modal.querySelector('[data-quarter]').onchange=update;modal.querySelector('[data-quarter-year]').onchange=update;
  modal.querySelector('[data-qm-action="back-indicator"]').onclick=close;
 };
 const renderIndicator=id=>{
  mode=id;const d=getIndicator(id),r=result()[id],series=monthlySeries(rows,id,year),previous=rows.find(x=>x.month===month-1)?.results[id],analysis=analysisFor(r,previous);
  const keys=[d.numerator,d.denominator,...(['QM15','QM16'].includes(id)?[id==='QM15'?'followed48':'followed30',id==='QM15'?'pending48':'pending30']:[])];
  show(`${id} · ${d.name}`,`<div class="qm-result">${resultCard(r)}</div>${monthlyChart(series,{target:r.targetValidated?r.target:null})}${performanceChart(r,previous)}<section class="qm-analysis" aria-label="Análise automática">${analysis.paragraphs.map(p=>`<p>${e(p)}</p>`).join('')}</section>${button('quarterly','ANÁLISE CRÍTICA TRIMESTRAL E PLANO DE MELHORIA')}${editing(keys)}${id==='QM14'?check('uniqueEventProceduresConfirmed','Confirmei que o numerador conta procedimentos únicos, não episódios de eventos.'):''}${['QM15','QM16'].includes(id)?check(id==='QM15'?'attribution48':'attribution30','Atribuição à anestesia validada e coorte identificada pela competência do procedimento.'):''}${saveActions()}<details><summary>Memória de cálculo e legado</summary><p>${e(d.numeratorLabel)} / ${e(FIELD_LABELS[d.denominator])}. Regra: ${e(d.rule==='complement'?'1 − N/D':'N/D')}. ${e(d.source)}</p><p>Legado: ${percent(inputs.legacyRates[id]?.value)}. Recalculado: ${percent(r.ratio)}. Estado: ${e(RESULT_LABELS[r.status])}.</p><p>Critério: ${e(defs.items[id].criterion||'Validação institucional pendente')}.</p></details>`);bindEditor();modal.querySelector('[data-qm-action="quarterly"]').onclick=()=>run(()=>quarterly(id));
 };
 const renderEntry=(back=calendarFlow?calendarBack:null)=>{
  mode='entry';
  const totals=productionTotals(inputs.counts);
  const fromCalendar=calendarFlow;
  const title=fromCalendar?`${FULL_MONTHS[month-1].toUpperCase()} - ${year}`:'Entrada mensal e fechamento';
  const preview=fromCalendar&&monthlyPreview?.period===periodKey(year,month)?monthlyPreview:null;
  const note=preview?.changed.length?`<p class="qm-notice">Os prints alteraram no formulário: ${preview.changed.map(key=>e(FIELD_LABELS[key])).join(', ')}.</p>`:'';
  show(title,`${preview?monthlyPrintSummary(preview)+note+saveActions():''}${editing(COUNT_KEYS,{fixedPeriod:fromCalendar})}${
   check('techniqueUniverseConfirmed','Universo das categorias anestésicas conferido (técnicas podem se sobrepor).')}${
   check('uniqueEventProceduresConfirmed','Eventos: procedimentos únicos confirmados.')}${
   check('attribution48','Coorte de 48h e atribuição validadas.')}${
   check('attribution30','Coorte de 30 dias e atribuição validadas.')}<p>Procedimentos anestésicos: ${totals.anestheticTotal??'pendente'}; bloqueios legados (sem raquianestesia): ${totals.legacyBlocks??'pendente'}. Procedimentos anestésicos e cirúrgicos são totais independentes. Na ausência do total explícito, os registros anteriores mantêm seu agrupamento histórico.</p>${preview?'':saveActions()}<details><summary>Condições para fechamento</summary><p>Todos os 18 indicadores precisam estar calculados com definição aprovada ou não aplicáveis. Taxas apenas informadas, inconsistências e seguimento pendente bloqueiam o fechamento. Dados ficam imutáveis até reabertura por gestor com motivo.</p></details>`,{back});
  bindEditor();
 };
 const refreshModal=()=>{if(getIndicator(mode))renderIndicator(mode);else if(mode==='entry')renderEntry(backAction);};
 const persist=async(action='SAVE',reason='')=>{
  if(action!=='SAVE'&&dirty)throw Error('QMENTUM_SAVE_BEFORE_REVIEW');
  const saved=await repo.save({unitId,year,month,inputs:clone(inputs),baseVersion:record?.version||0,definitionVersion:defs.version,referenceDate:date,action,reason});if(!current())return;
  dirty=false;drafts.remove(scope());
  try{await load();}
  catch{if(current())status(`Competência salva no FC. Versão ${saved.version}. A atualização da tela falhou; recarregue antes de editar novamente.`);return;}
  if(!current())return;refreshModal();status(`Competência salva no FC. Versão ${saved.version}.`);
 };
 const bindEditor=()=>{
  modal.addEventListener('input',ev=>{const node=ev.target;if(record?.status==='CLOSED'&&!node.matches('[data-date]'))return;
   if(node.dataset.count){const key=node.dataset.count;inputs.counts[key]=node.value===''?null:Number(node.value);inputs.notApplicable=inputs.notApplicable.filter(k=>k!==key);inputs.origins[key]='MANUAL';modal.querySelector(`[data-state="${key}"]`).value=node.value===''?'MISSING':'VALUE';}
   else if(node.dataset.state){const key=node.dataset.state;inputs.notApplicable=inputs.notApplicable.filter(k=>k!==key);if(node.value==='NA')inputs.notApplicable.push(key);if(node.value!=='VALUE')inputs.counts[key]=null;const count=modal.querySelector(`[data-count="${key}"]`);count.value=inputs.counts[key]??'';count.disabled=node.value==='NA';inputs.origins[key]='MANUAL';}
   else if(node.dataset.confirm)inputs[node.dataset.confirm]=node.checked;else if(node.matches('[data-comment]'))inputs.comment=node.value;else return;
   dirty=true;remember();status('Rascunho local. Salve no FC para atualizar gráficos e histórico.');
  });
  modal.querySelector('[data-date]').onchange=ev=>run(async()=>{const value=ev.target.value;if(!value)return;if(!remember())return;const [y,m]=value.split('-').map(Number);periodKey(y,m);if(y===year&&m===month){calendarSelected=true;selectDate(value);return;}if(await load({year:y,month:m})){calendarSelected=true;selectDate(value);refreshModal();}});
  modal.querySelectorAll('[data-qm-action]').forEach(node=>node.onclick=()=>run(async()=>{const action=node.dataset.qmAction;if(action==='save')return persist();if(['review','close'].includes(action))return persist(action.toUpperCase());if(['reopen','rebase'].includes(action)){const reason=window.prompt('Justificativa obrigatória (mínimo 8 caracteres):');if(reason!==null)await persist(action.toUpperCase(),reason);}}));
 };
 const history=async()=>{mode='history';const versions=await repo.history(unitId,year,month);if(!current())return;const draft=drafts.read(scope());show('Histórico de versões',`<p>Últimas 30 versões imutáveis. Cada gravação mantém entradas, fontes, resultados e definição utilizada.</p>${draft?'<p class="qm-notice">Há rascunho local. Exporte-o antes de descartar ou reconciliar.</p>'+button('draft','Baixar rascunho')+button('discard','Descartar rascunho local'):''}${versions.map(v=>`<details><summary>Versão ${v.version} · ${e(v.status)} · ${e(v.action)}</summary><p>Definição ${v.definitionVersion}; referência ${e(formatDisplayDate(v.referenceDate))}; ${e(v.reason||'Sem motivo adicional')}. ${e(v.inputs.comment)}</p><p>Autor autenticado registrado na auditoria. Importação: ${v.importHash?'sim':'não'}.</p><table><thead><tr><th>Indicador</th><th>N/D</th><th>Recalculado</th><th>Legado</th></tr></thead><tbody>${QMENTUM_INDICATORS.map(d=>`<tr><td>${d.id}</td><td>${v.results[d.id].N??'—'}/${v.results[d.id].D??'—'}</td><td>${percent(v.results[d.id].ratio)}</td><td>${percent(v.inputs.legacyRates[d.id]?.value)}</td></tr>`).join('')}</tbody></table></details>`).join('')||'<p>Nenhum registro nesta competência.</p>'}`);modal.querySelector('[data-qm-action="draft"]')?.addEventListener('click',()=>download('qmentum-rascunho.json',JSON.stringify(draft,null,2),'application/json'));modal.querySelector('[data-qm-action="discard"]')?.addEventListener('click',()=>run(async()=>{drafts.remove(scope());dirty=false;await load();await history();}));};
 const dashboard=()=>{mode='dashboard';show('Painel de resultados',`<div class="qm-form-grid"><label class="qm-field">Mês inicial<select data-from>${MONTHS.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('')}</select></label><label class="qm-field">Mês final<select data-to>${MONTHS.map((m,i)=>`<option value="${i+1}" ${i+1===month?'selected':''}>${m}</option>`).join('')}</select></label><label class="qm-field">Indicador<select data-filter><option value="ALL">Todos</option>${QMENTUM_INDICATORS.map(d=>`<option value="${d.id}">${d.id} · ${e(d.name)}</option>`).join('')}</select></label></div><div data-summary></div>${button('export','Exportar resultados CSV')}`);
  const selected=()=>rows.filter(r=>r.month>=Number(modal.querySelector('[data-from]').value)&&r.month<=Number(modal.querySelector('[data-to]').value));
  const paint=()=>{const list=selected(),filter=modal.querySelector('[data-filter]').value,from=Number(modal.querySelector('[data-from]').value),to=Number(modal.querySelector('[data-to]').value),subset=QMENTUM_INDICATORS.filter(d=>filter==='ALL'||filter===d.id);modal.querySelector('[data-summary]').innerHTML=`<p>${list.length} competências presentes em ${Math.max(0,to-from+1)} selecionadas. Completude: ${list.reduce((s,r)=>s+Object.values(r.results).filter(x=>['VALID','NOT_APPLICABLE'].includes(x.status)).length,0)}/${Math.max(0,to-from+1)*18} indicadores calculados ou não aplicáveis.</p><table><thead><tr><th>ID</th><th>N / D</th><th>Agregado ponderado</th></tr></thead><tbody>${subset.map(d=>{const a=aggregateResults(Array.from({length:Math.max(0,to-from+1)},(_,i)=>list.find(r=>r.month===from+i)?.results[d.id]||{indicatorId:d.id,status:'PENDING'}));return `<tr><td>${d.id}</td><td>${a.N??'—'} / ${a.D??'—'}</td><td>${percent(a.ratio)} · ${e(RESULT_LABELS[a.status])}</td></tr>`;}).join('')}</tbody></table><h4>Produção anestésica registrada — ${year}</h4>${Array.from({length:12},(_,i)=>{const row=rows.find(r=>r.month===i+1),total=row?productionTotals(row.inputs.counts).anestheticTotal:null,max=Math.max(1,...rows.map(r=>productionTotals(r.inputs.counts).anestheticTotal||0));return `<div class="qm-production-bar"><span>${MONTHS[i]}</span><i style="width:${total===null?0:total/max*100}%"></i><span>${total??'—'}</span></div>`;}).join('')}<p>Total anestésico do relatório quando informado; períodos anteriores preservam o agrupamento histórico. Seguimentos pendentes: 48h ${list.reduce((s,r)=>s+(r.inputs.counts.pending48||0),0)}; 30 dias ${list.reduce((s,r)=>s+(r.inputs.counts.pending30||0),0)}. Campos vazios permanecem não informados.</p>`;};
  modal.querySelectorAll('select').forEach(node=>node.onchange=paint);modal.querySelector('[data-qm-action="export"]').onclick=()=>download('qmentum-resultados.csv',exportQmentumCsv(selected(),unitLabel()),'text/csv;charset=utf-8');paint();};
 const config=()=>{mode='config';const next=clone(context.definitions);next.version++;next.reason='';show('Definições e metas institucionais',`<p class="qm-notice">Aprovação de definições não comprova acreditação. Metas da planilha 95%/98% continuam pendentes até revisão institucional. Perfis coletor/revisor/gestor e unidades são concedidos no servidor; esta tela não concede acesso.</p><label class="qm-field">Vigência<input type="month" data-valid value="${periodKey(year,month)}"></label><label class="qm-field">Justificativa da nova versão<textarea data-reason maxlength="1000"></textarea></label>${QMENTUM_INDICATORS.map(d=>{const c=next.items[d.id];return `<section class="qm-config-item" data-definition="${d.id}"><h4>${d.id} · ${e(d.name)}</h4><p>${e(d.rule)} · ${e(FIELD_LABELS[d.denominator])}. ${e(d.source)}</p><label class="qm-field">Critério institucional<textarea data-criterion maxlength="1500">${e(c.criterion)}</textarea></label><label class="qm-checkbox"><input type="checkbox" data-approved ${c.approved?'checked':''}>Definição revisada e aprovada</label><label class="qm-field">Meta (%) — vazio: sem meta<input type="number" min="0" max="100" step="any" data-target value="${c.target===null?'':c.target*100}"></label><label class="qm-field">Origem da meta<select data-target-source><option value="NONE" ${c.targetSource==='NONE'?'selected':''}>Não definida</option><option value="WORKSHEET" ${c.targetSource==='WORKSHEET'?'selected':''}>Planilha</option><option value="INSTITUTION" ${c.targetSource==='INSTITUTION'?'selected':''}>Instituição</option></select></label><label class="qm-checkbox"><input type="checkbox" data-target-valid ${c.targetValidated?'checked':''}>Meta validada</label></section>`;}).join('')}${button('definitions','Salvar nova versão de definições')}`);modal.querySelector('[data-qm-action="definitions"]').onclick=()=>run(async()=>{next.validFrom=modal.querySelector('[data-valid]').value;next.reason=modal.querySelector('[data-reason]').value;modal.querySelectorAll('[data-definition]').forEach(node=>{const c=next.items[node.dataset.definition],raw=node.querySelector('[data-target]').value;c.criterion=node.querySelector('[data-criterion]').value;c.approved=node.querySelector('[data-approved]').checked;c.target=raw===''?null:Number(raw)/100;c.targetSource=node.querySelector('[data-target-source]').value;c.targetValidated=node.querySelector('[data-target-valid]').checked;});await repo.publishDefinition(next);if(!current())return;context.definitions=next;status(`Definição v${next.version} salva. Competências anteriores preservam sua versão até atualização explícita em rascunho.`);});};
 const importer=async()=>{mode='import';const lib=await import('./qmentum-import.js');if(!current())return;let book,bytes,preview,staged=false;show('Importação histórica — prévia sem escrita',`<p class="qm-notice">A fonte original foi confirmada como 2026. Outros arquivos exigem confirmação explícita de ano. Nenhum valor existente será sobrescrito. Julho a dezembro vazios não serão convertidos em zeros.</p><label class="qm-field">Arquivo XLSX<input type="file" accept=".xlsx" data-file></label><label class="qm-field">Ano confirmado do histórico<input type="number" min="1900" max="2200" step="1" data-import-year placeholder="Obrigatório para preparar no FC"></label><p>Unidade selecionada: ${e(unitLabel())}.</p><label class="qm-checkbox"><input type="checkbox" data-backup>Baixei e preservei a cópia original e o mapa de células.</label><div class="qm-actions">${button('preview','Analisar / atualizar prévia')}${button('backup','Baixar cópia e mapa')}${button('stage','Preparar lote no FC')}${button('activate','Ativar meses sem conflito')}</div><div data-preview></div>`);
  const paint=(plan=[])=>{modal.querySelector('[data-preview]').innerHTML=`<p>${preview.months.filter(m=>m.hasInput).length} meses com entradas; ${preview.divergences.length} divergências; ano ${preview.year??'pendente'}. Estado ${staged?'STAGED':preview.status}.</p><table><thead><tr><th>Mês</th><th>Entradas</th><th>Ação</th></tr></thead><tbody>${preview.months.map(m=>`<tr><td>${MONTHS[m.month-1]}</td><td>${m.hasInput?'Presentes':'Ausentes'}</td><td>${e(plan.find(p=>p.month===m.month)?.status||'Sem ativação')}</td></tr>`).join('')}</tbody></table><details><summary>Divergências (${preview.divergences.length})</summary>${preview.divergences.map(d=>`<p>${MONTHS[d.month-1]} ${d.indicatorId}: legado ${percent(d.legacy)} / recalculado ${percent(d.recalculated)} · ${e(RESULT_LABELS[d.status])}.</p>`).join('')}</details>`;};
  modal.querySelectorAll('[data-qm-action]').forEach(node=>node.onclick=()=>run(async()=>{const action=node.dataset.qmAction;
   if(action==='preview'){const file=modal.querySelector('[data-file]').files[0];if(!file){status('Selecione um XLSX.');return;}if(file.size>5*1024*1024)throw Error('QMENTUM_XLSX_SIZE');bytes=new Uint8Array(await file.arrayBuffer());book=lib.parseQmentumWorkbook(bytes);const raw=modal.querySelector('[data-import-year]').value;preview=lib.prepareQmentumImport(book,{hash:await lib.fileHash(bytes),unitId,year:raw===''?null:Number(raw),definitions:context.definitions});staged=false;if(raw===''&&preview.year)modal.querySelector('[data-import-year]').value=String(preview.year);modal.querySelector('[data-backup]').checked=false;paint();status('Prévia local pronta. Confira ano, unidade e divergências antes de preparar o lote.');return;}
   if(!preview){status('Analise o arquivo primeiro.');return;}
   if(action==='backup'){download(`qmentum-${preview.hash.slice(0,12)}.xlsx`,bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');download(`qmentum-${preview.hash.slice(0,12)}-mapa.json`,JSON.stringify(lib.workbookBackup(book,preview.hash),null,2),'application/json');return;}
   if(String(preview.year)!==modal.querySelector('[data-import-year]').value||!preview.year){status('Confirme o ano e atualize a prévia.');return;}
   if(action==='stage'){if(!modal.querySelector('[data-backup]').checked){status('Preserve primeiro a cópia original e o mapa.');return;}await repo.stageImport({preview,backupReference:'LOCAL_BACKUP_CONFIRMED',sourceCells:Object.values(book.sheets).flatMap(s=>Object.values(s.cells))});if(!current())return;staged=true;paint(lib.reconcileImport(preview,await repo.year(unitId,preview.year)));status('Lote preparado no FC; competências ainda não ativadas.');return;}
   if(action==='activate'){if(!staged)throw Error('QMENTUM_IMPORT_NOT_STAGED');const existing=await repo.year(unitId,preview.year),plan=lib.reconcileImport(preview,existing);paint(plan);if(plan.some(p=>p.status==='CONFLICT')){status('Há competências existentes de outra origem. Ativação bloqueada; não houve sobrescrita.');return;}if(!window.confirm(`Ativar ${plan.filter(p=>p.status==='CREATE').length} competências como rascunho no FC, preservando os valores legados e as pendências?`))return;
    let completed=0;for(const item of plan){if(!current())return;if(item.status==='CREATE'){const source=preview.months.find(m=>m.month===item.month);await repo.save({unitId,year:preview.year,month:item.month,inputs:source.inputs,baseVersion:0,definitionVersion:context.definitions.version,referenceDate:`${periodKey(preview.year,item.month)}-01`,action:'IMPORT',importHash:preview.hash});completed++;}}
    paint(lib.reconcileImport(preview,await repo.year(unitId,preview.year)));status(`${completed} competências ativadas como rascunho. Repetir o mesmo lote não duplica registros. Em falha parcial, retome o mesmo arquivo.`);
   }
  }));
 };
 root.addEventListener('click',ev=>{const target=ev.target.closest('button');if(!target)return;opener=target;run(()=>{if(target.dataset.qmAction==='indicators')return renderCalendar();if(target.dataset.qmAction==='entry'&&manager)return renderEntry();if(target.dataset.qmAction==='prints'&&manager)return printInput();});});
 root.querySelector('#qm-date').onchange=ev=>run(async()=>{const value=ev.target.value;if(!value||!remember())return;const [y,m]=value.split('-').map(Number);periodKey(y,m);if(y===year&&m===month){calendarSelected=true;return;}if(await load({year:y,month:m}))calendarSelected=true;});
 root.querySelector('#qm-unit').onchange=ev=>run(async()=>{if(!remember())return;await load({unitId:ev.target.value,latest:!calendarSelected});});
 await load({latest:true});
 if(openCalendarOnMount&&current())renderCalendar();
 const unload=ev=>{if(dirty&&!remember()){ev.preventDefault();ev.returnValue='';}};window.addEventListener('beforeunload',unload);
 return ()=>{remember();disposed=true;sequence++;printCleanup?.();printCleanup=null;modal?.close();modal?.remove();window.removeEventListener('beforeunload',unload);};
}
