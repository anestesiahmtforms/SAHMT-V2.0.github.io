import {attachYearPicker,yearNotice} from './year-picker.js';
import {formatDisplayDate, formatDisplayDateTime} from './date-format.js';
import {localDateKey} from './schedule-date.js';
import './qmentum-ui.css';
import {QMENTUM_DISPLAY_TITLE,QMENTUM_INDICATORS,FIELD_LABELS,emptyInputs,getIndicator} from './qmentum-catalog.js';
import {calculateMonth,monthlySeries,productionTotals,aggregateResults,periodKey,percent,RESULT_LABELS} from './qmentum-engine.js';
import {createDraftStore} from './qmentum-data.js';
import {escapeQ as e,MONTHS,chartPercent,annualColumnChart,exportQmentumCsv,indicatorRate} from './qmentum-charts.js';
import {dashboardGoal,fastingIndicator} from './qmentum-institutional-targets.js';
import {qmentumTechnicalSheetUrl} from './qmentum-technical-sheets.js';
import {quarterFacts,sameAnalysisFacts} from './qmentum-quarterly.js';
import {mountQmentumPrintInput} from './qmentum-print-ui.js';
import {monthlyPrintSummary,mountMonthlyPrints} from './qmentum-monthly-print-ui.js';
import {resolveTeamBallots,teamAnalysisButtons} from './qmentum-team-analysis.js';
import {bindTeamAnalysis,teamAnalysisView} from './qmentum-team-ui.js';

const clone=x=>structuredClone(x);
const indicatorNamesByCount=new Map(QMENTUM_INDICATORS.map(({numerator,name})=>[numerator,name]));
const PRODUCTION_ENTRY_KEYS=['surgical','anestheticProcedures','diabetes','toxicity'];
const TECHNIQUE_ENTRY_KEYS=['sedation','general','regional','spinal','epidural','local','support'];
const FULL_MONTHS=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const FIRST_INDICATOR_YEAR=2026;
const LAST_INDICATOR_YEAR=2200;
const HIGHER_INDICATOR_IDS=['QM03','QM07','QM11','QM12','QM13','QM14','QM17','QM18'];
const dashboardIndicators=[
 ...QMENTUM_INDICATORS.filter(indicator=>!HIGHER_INDICATOR_IDS.includes(indicator.id)),
 ...HIGHER_INDICATOR_IDS.map(getIndicator)
];
const yearOptions=Array.from({length:LAST_INDICATOR_YEAR-FIRST_INDICATOR_YEAR+1},(_,index)=>{
 const year=FIRST_INDICATOR_YEAR+index;
 return `<option value="${year}">${year}</option>`;
}).join('');
const message=error=>({
 QMENTUM_WRITE_BUSY:'O servidor está concluindo outra operação. Seu rascunho foi preservado; tente salvar novamente.',QMENTUM_WRITE_UNAVAILABLE:'Não foi possível confirmar o salvamento. Seu rascunho está preservado; tente novamente para conferir a mesma solicitação, sem duplicá-la.',QMENTUM_WRITE_DISABLED:'O salvamento dos Indicadores Obrigatórios ainda não está habilitado.',QMENTUM_WRITE_CONFIG_REQUIRED:'O canal de salvamento dos Indicadores Obrigatórios ainda não está configurado.',
 QMENTUM_PERMISSION_DENIED:'Seu acesso aos Indicadores Obrigatórios ou à unidade não está liberado.',QMENTUM_CONFIG_REQUIRED:'A configuração institucional dos Indicadores Obrigatórios ainda não está liberada no FC.',
 QMENTUM_SESSION_CHANGED:'A sessão mudou. Entre novamente antes de salvar.',QMENTUM_VERSION_CONFLICT:'Outra pessoa atualizou esta competência. Seu rascunho foi preservado; recarregue e reconcilie os valores antes de salvar.',
 QMENTUM_MONTH_CLOSED:'Competência fechada. Um gestor precisa reabri-la com justificativa.',QMENTUM_CLOSE_PENDING:'Fechamento bloqueado: revise os indicadores, suas definições, contagens e seguimentos.',
 QMENTUM_REVIEW_DENIED:'A revisão exige perfil autorizado, rascunho salvo e ausência de inconsistências.',QMENTUM_SAVE_BEFORE_REVIEW:'Clique em Voltar para salvar as alterações antes da revisão.',
 QMENTUM_COUNT_INVALID:'Preencha contagens inteiras de 0 a 10 milhões; vazio não equivale a zero.',QMENTUM_DEFINITION_INVALID:'Confira vigência, critérios, metas e justificativa da definição.',
 QMENTUM_IMPORT_CONFLICT:'Importação bloqueada: já existe uma competência neste período.',QMENTUM_IMPORT_NOT_STAGED:'Prepare o lote e preserve sua cópia antes da ativação.',
 QMENTUM_REQUIRED_SHEET_MISSING:'A planilha deve conter ANESTESIAS, TAXA (com espaço final) e OUTROS INDICADORES.',QMENTUM_REBASE_DENIED:'A atualização de definição exige gestor, rascunho salvo e justificativa.',
 QMENTUM_TEAM_PHASE_INVALID:'A etapa mudou. Reabra a análise.',
 QMENTUM_TEAM_RESOLUTION_REQUIRED:'Resolva as pendências da votação.',QMENTUM_TEAM_RESOLUTION_INVALID:'Confira a alternativa e a justificativa.',
 QMENTUM_TEAM_ACTION_RECORD_INVALID:'Informe o prazo e as tratativas realizadas.',
 QMENTUM_TEAM_ALREADY_SUBMITTED:'Sua resposta já foi registrada.',QMENTUM_QUARTER_NOT_ENDED:'O trimestre ainda não foi encerrado.'
}[error?.message]||'Não foi possível concluir. Confira a conexão, o acesso ao FC e os campos. Nenhum erro bruto foi registrado.');
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const button=(id,label)=>`<button type="button" class="secondary-button" data-qm-action="${id}">${label}</button>`;
const quarterTitle=(quarter,year)=>`${quarter}º TRIMESTRE ${year}`;

/** UI accepts an injected repository for local, synthetic browser checks. Production passes FC only. */
export async function mountQmentumModule(root,{repository:repo,uid,isCurrent=()=>true,showQuarter=null,drafts=createDraftStore(),now=new Date()}={}) {
 let closeQuarter;
 let disposed=false,busy=false,sequence=0,modal=null,opener=null,mode=null,backAction=null,printCleanup=null,inputs=emptyInputs(),dirty=false,rows=[],record=null,defs=null;
 let monthlyPreview=null,needsReload=false;
 let fastingRows=[];
 const context=await repo.open();if(!isCurrent())return ()=>{};
 if(!context.units.length)throw Error('QMENTUM_PERMISSION_DENIED');
 const localToday=localDateKey(now);
 const [todayYear,todayMonth]=localToday.split('-').map(Number);
 let unitId=context.units[0].unitId,year=Math.max(FIRST_INDICATOR_YEAR,todayYear),month=todayMonth,date=localToday;
 const lastChartMonth=selectedYear=>selectedYear<todayYear?12:selectedYear===todayYear?todayMonth:0;
 const manager=context.access.role==='manager',reviewer=['reviewer','manager'].includes(context.access.role);
 const current=()=>!disposed&&isCurrent()&&root.isConnected;
 const scope=()=>({uid,unitId,period:periodKey(year,month)});
 const unitLabel=()=>context.units.find(u=>u.unitId===unitId)?.name||unitId;
 const competenceLabel=()=>`${FULL_MONTHS[month-1]} de ${year}`;
 const notice=text=>{const node=root.querySelector('.qm-module-status');if(node)node.textContent=text;};
 const status=text=>{const node=modal?.querySelector('.qm-status');if(node)node.textContent=text;else notice(text);};
 const remember=()=>{if(dirty&&!monthlyPreview)try{drafts.save(scope(),{inputs,baseVersion:record?.version||0,referenceDate:date});}catch{status('Não foi possível guardar o rascunho local. Mantenha esta janela aberta.');return false;}return true;};
 const run=async task=>{if(busy||!current())return;busy=true;const frozen=[...root.querySelectorAll('input,select,button'),...(modal?.querySelectorAll('input,select,textarea,button')||[])].map(node=>[node,node.disabled]);frozen.forEach(([node])=>node.disabled=true);try{await task();}catch(error){if(current())status(message(error));}finally{busy=false;frozen.forEach(([node,disabled])=>{if(node.isConnected)node.disabled=disabled;});attachYearPicker(yearControl);}};
 const paintCards=()=>{
  if(showQuarter)return;
  const grid=root.querySelector('.qm-grid');
  const scroll=grid.scrollTop;
  const lastMonth=lastChartMonth(year);
  grid.innerHTML=dashboardIndicators.map(indicator=>{
   // Compare the series with the current dashboard goal.
   const series=monthlySeries(rows,indicator.id,year);
   const higherIsBetter=HIGHER_INDICATOR_IDS.includes(indicator.id);
   return `<article class="qm-indicator" data-qm-card="${indicator.id}" data-qm-colors="${higherIsBetter?'higher':'lower'}">
   <h2 class="qm-indicator__name">${e(indicator.name)}</h2>
   ${annualColumnChart(series,lastMonth,indicator.direction,{
    benchmark:dashboardGoal(indicator.id),higherIsBetter,technicalSheetUrl:qmentumTechnicalSheetUrl(indicator.id)
   })}
   <button type="button" class="qm-analysis-button" data-qm-indicator="${indicator.id}" aria-label="ANÁLISE DO INDICADOR: ${e(indicator.name)}">ANÁLISE DO INDICADOR</button>
  </article>`;
  }).join('')+`<article class="qm-indicator" data-qm-card="fasting" data-qm-colors="higher">
   <h2 class="qm-indicator__name">${e(fastingIndicator.name)}</h2>
   ${annualColumnChart(Array.from({length:12},(_,i)=>{
    const value=fastingRows.find(item=>item.month===i+1);
    return {month:i+1,result:value?{ratio:value.assessed?value.withinEightHours/value.assessed:null,status:value.assessed?'VALID':'NOT_APPLICABLE'}:null};
   }),lastMonth,'higher',{
    benchmark:fastingIndicator.benchmark,higherIsBetter:true,technicalSheetUrl:qmentumTechnicalSheetUrl('fasting')
   })}
   ${button('fasting-entry','Dados mensais de jejum')}
  </article>`;
  grid.scrollTop=scroll;
 };
 root.innerHTML=`<section class="qm-module" aria-label="${e(QMENTUM_DISPLAY_TITLE)}">
  <div class="qm-controls">
   <label class="qm-field qm-year-field">Ano<select id="qm-year" aria-label="Escolher ano">${yearOptions}</select></label>
   ${button('entry','ENTRADA DE DADOS')}
   <label class="qm-field"${context.units.length===1?' hidden':''}>Unidade<select id="qm-unit">${context.units.map(unit=>`<option value="${e(unit.unitId)}">${e(unit.name)}</option>`).join('')}</select></label>
  </div>
  <p class="qm-module-status" role="status" aria-live="polite"></p>
  <div class="qm-grid" aria-label="Indicadores" tabindex="0"></div>
 </section>`;
 const yearControl=root.querySelector('#qm-year');
 attachYearPicker(yearControl,{currentYear:todayYear,startCurrent:true});
 const unitControl=root.querySelector('#qm-unit');
 const knownDefinitions=new Map([[context.definitions.version,context.definitions]]);
 const load=async(selection={})=>{
  const nextUnit=selection.unitId??unitId;const nextYear=selection.year??year;
  let nextMonth=selection.month??month;
  const ticket=++sequence;notice('Carregando competência no FC…');
  try {
   const [data,nextFasting]=await Promise.all([repo.year(nextUnit,nextYear),repo.fastingYear?.(nextUnit,nextYear)??[]]);
   if(!current()||ticket!==sequence)return false;
   const versions=new Map(knownDefinitions);
   for(const r of data)if(!versions.has(r.definitionVersion))versions.set(r.definitionVersion,await repo.definition(r.definitionVersion));
   if(!current()||ticket!==sequence)return false;
   const nextRows=data.map(r=>({...r,results:calculateMonth(r.inputs,versions.get(r.definitionVersion),{inputVersion:r.version,calculatedAt:r.updatedAt?.toDate?.().toISOString()||null})}));
   if(selection.latestMonth){
    const lastMonth=lastChartMonth(nextYear);
    nextMonth=Math.max(0,...nextRows.filter(row=>row.month<=lastMonth).map(row=>row.month))||lastMonth||1;
   }
   const nextRecord=nextRows.find(d=>d.month===nextMonth)||null,nextDefs=nextRecord?versions.get(nextRecord.definitionVersion):context.definitions;
   let nextInputs=clone(nextRecord?.inputs||emptyInputs()),nextDirty=false,nextDate=nextRecord?.referenceDate||periodKey(nextYear,nextMonth)+'-01';
   const draft=drafts.read({uid,unitId:nextUnit,period:periodKey(nextYear,nextMonth)});
   let conflict=false;
   if(draft){if(draft.baseVersion===(nextRecord?.version||0)&&nextRecord?.status!=='CLOSED'){nextInputs=draft.inputs;nextDate=draft.referenceDate;nextDirty=true;}else conflict=true;}
   unitId=nextUnit;year=nextYear;month=nextMonth;rows=nextRows;record=nextRecord;defs=nextDefs;inputs=nextInputs;dirty=nextDirty;date=nextDate;
   fastingRows=nextFasting;
   needsReload=false;
   for(const [version,value] of versions)knownDefinitions.set(version,value);
   unitControl.value=unitId;
   yearControl.value=String(year);
   attachYearPicker(yearControl);
   paintCards();
   notice(conflict?'Há um rascunho de outra versão. Abra o Histórico para reconciliá-lo.':dirty?'Há um rascunho local nesta competência.':'');
   return true;
  } catch(error) {
   if(current()&&ticket===sequence){unitControl.value=unitId;yearControl.value=String(year);}
   throw error;
  }
 };

 const dismiss=()=>{
  printCleanup?.();printCleanup=null;modal?.close();modal?.remove();modal=null;mode=null;backAction=null;monthlyPreview=null;
  const target=opener?.isConnected?opener:opener?.dataset.qmIndicator
   ?root.querySelector(`[data-qm-indicator="${opener.dataset.qmIndicator}"]`)
   :root.querySelector('[data-qm-action="entry"]');
  target?.focus({preventScroll:true});
 };
 const close=()=>{
  if(busy||modal?.querySelector('[aria-busy="true"]')){status('Aguarde a conclusão da operação.');return;}
  if(mode==='entry'&&monthlyPreview){
   ({inputs,dirty}=monthlyPreview.before);
   monthlyPreview=null;
  }else if(mode==='entry'&&dirty){
   if(!validEntry())return;
   const back=backAction;
   status('Salvando os valores…');
   return run(()=>persist('SAVE','',back));
  }
  if(remember())(backAction||dismiss)();
 };
 const show=(title,body,{back=null,showPeriod=true,banner=false,iconLabel=null,centerTitle=false,headingDetail=''}={})=>{
  printCleanup?.();printCleanup=null;modal?.close();modal?.remove();modal=document.createElement('dialog');modal.className=banner?'qm-banner':'qm-dialog';modal.setAttribute('aria-labelledby','qm-dialog-title');
  backAction=back||dismiss;
  const warning=yearNotice(year,todayYear);
  const periodText=warning?`<strong class="qm-year-warning">${competenceLabel()} · ${warning}</strong>`:competenceLabel();
  const subtitle=showPeriod?`<small>${e(unitLabel())} · ${periodText} · ${record?.status||'Rascunho'} · Definição v${defs.version}</small>`:'';
  const icon=iconLabel?`<span class="qm-banner__icon" aria-hidden="true">${e(iconLabel)}</span>`:'';
  const closeIcon=banner?'<button type="button" class="qm-banner__close" data-qm-close aria-label="Fechar">×</button>':'';
  const footer=banner?'':'<footer class="qm-dialog__footer"><button type="button" class="secondary-button" data-qm-close>VOLTAR</button></footer>';
  const detail=headingDetail?` <span class="qm-banner__heading-detail">${e(headingDetail)}</span>`:'';
  modal.innerHTML=`<header class="qm-dialog__header${centerTitle?' qm-dialog__header--centered':''}"><h3 id="qm-dialog-title" tabindex="-1">${icon}${e(title)}${detail}</h3>${subtitle}${closeIcon}</header><div class="qm-dialog__body">${body}<p class="qm-status" role="status" aria-live="polite"></p></div>${footer}`;
  document.body.append(modal);modal.querySelector('[data-qm-close]').onclick=close;modal.addEventListener('cancel',ev=>{ev.preventDefault();close();});modal.showModal();modal.querySelector('h3').focus({preventScroll:true});
 };
 const printInput=()=>{
  if(!manager||!repo.prints)return;if(dirty){status('Salve o rascunho atual antes de importar os prints.');return;}
  mode='prints';const selected={unitId,year,month,period:periodKey(year,month)};show('ENTRADA POR PRINTS','<div data-qm-print-host></div>',{back:returnToEntry});
  printCleanup=mountQmentumPrintInput(modal.querySelector('[data-qm-print-host]'),{unitId,period:selected.period,client:repo.prints,isCurrent:()=>current()&&mode==='prints',onSaved:()=>{void run(async()=>{await load({unitId:selected.unitId,year:selected.year,month:selected.month});if(current()){dismiss();notice('Importação conferida e confirmada no FC.');}});}});
 };
 const openTool=action=>{switch(action){case 'prints':return printInput();case 'dashboard':return dashboard();case 'history':return history();case 'config':if(manager)return config();break;case 'import':if(manager)return importer();break;}};
 const returnToEntry=()=>renderEntrySelection(month);
 const renderEntrySelection=(selectedMonth=year===todayYear?todayMonth:month)=>{
  mode='entry-selection';
  show('Entrada de dados',`<div class="qm-entry-period">
   <label class="qm-field">Ano<select data-entry-year aria-label="Ano">${yearOptions}</select></label>
   <label class="qm-field">Mês<select data-entry-month>${FULL_MONTHS.map((label,index)=>`<option value="${index+1}"${selectedMonth===index+1?' selected':''}>${label}</option>`).join('')}</select></label>
  </div><div class="qm-banner__actions">
   ${button('manual-entry','Entrada Manual')}
   ${button('fasting-entry','Jejum pré-operatório')}
   ${button('scan-image','Escanear Imagem')}
  </div><details class="qm-entry-options"><summary>Histórico e outras opções</summary><div class="qm-actions">
   ${button('history','Histórico')}${button('dashboard','Painel e exportação')}
   ${manager?button('import','Importar XLSX')+button('config','Definições e metas'):''}
   ${manager&&repo.prints?button('prints','Importação histórica de imagens'):''}
  </div></details>`,{showPeriod:false,banner:true});
  const yearSelect=modal.querySelector('[data-entry-year]');
  yearSelect.value=String(year);
  attachYearPicker(yearSelect,{currentYear:todayYear});
  const monthSelect=modal.querySelector('[data-entry-month]');
  const scan=modal.querySelector('[data-qm-action="scan-image"]');
  const updateScan=()=>{
   const selectedClosedMonth=Number(yearSelect.value)===year&&rows.some(row=>row.month===Number(monthSelect.value)&&row.status==='CLOSED');
   scan.disabled=!manager||selectedClosedMonth;
  };
  yearSelect.onchange=monthSelect.onchange=updateScan;
  updateScan();
  modal.querySelectorAll('[data-qm-action]').forEach(node=>node.onclick=()=>run(async()=>{
   const selectedYear=Number(yearSelect.value),selectedMonth=Number(monthSelect.value);
   if(!remember())return;
   if(needsReload||selectedYear!==year||selectedMonth!==month){
    if(!await load({year:selectedYear,month:selectedMonth}))return;
    monthlyPreview=null;
   }
   const action=node.dataset.qmAction;
   if(action==='fasting-entry')return renderFasting(selectedMonth);
   if(action==='manual-entry')return renderEntry();
   if(action==='scan-image'){
    if(manager&&record?.status!=='CLOSED')return renderImageScanner();
    status('A leitura de imagens está indisponível nesta competência.');
    return;
   }
   return openTool(action);
  }).finally(()=>{if(yearSelect.isConnected)updateScan();}));
 };
 const renderFasting=selected=>{
  mode='fasting';
  const stored=fastingRows.find(item=>item.month===selected);
  const locked=rows.some(item=>item.month===selected&&['REVIEWED','CLOSED'].includes(item.status));
  show(fastingIndicator.name,`<label class="qm-field">Mês de ${year}<select data-fasting-month>${FULL_MONTHS.map((label,i)=>`<option value="${i+1}"${i+1===selected?' selected':''}>${label}</option>`).join('')}</select></label>
   <form data-fasting-form><fieldset class="qm-form-grid"${locked?' disabled':''}><legend>Contagens do pré-operatório</legend>
    <label class="qm-field">Total de pacientes avaliados<input name="assessed" type="number" min="0" max="10000000" step="1" required value="${stored?.assessed??''}"></label>
    <label class="qm-field">Pacientes com jejum de até 8 horas<input name="withinEightHours" type="number" min="0" max="10000000" step="1" required value="${stored?.withinEightHours??''}"></label>
   </fieldset>${locked?'<p>Competência revisada ou fechada.</p>':'<button class="secondary-button" type="submit">Salvar dados de jejum</button>'}</form>`,{showPeriod:false});
  modal.querySelector('[data-fasting-month]').onchange=ev=>renderFasting(Number(ev.target.value));
  modal.querySelector('[data-fasting-form]').onsubmit=ev=>{
   ev.preventDefault();
   const form=ev.currentTarget;
   const assessed=form.elements.assessed.valueAsNumber,withinEightHours=form.elements.withinEightHours.valueAsNumber;
   if(withinEightHours>assessed){status('A quantidade com jejum de até 8 horas deve ser menor ou igual ao total avaliado.');return;}
   void run(async()=>{
    await repo.saveFasting({unitId,year,month:selected,assessed,withinEightHours,baseVersion:stored?.version??0});
    if(!current())return;
    fastingRows=await repo.fastingYear(unitId,year);
    if(!current())return;
    paintCards();renderFasting(selected);status('Dados de jejum salvos.');
   });
  };
 };
 const renderImageScanner=()=>{
  mode='scan-image';
  const period=periodKey(year,month);
  show('Escanear Imagem','<div id="qm-month-print"></div>',{back:returnToEntry});
  const host=modal.querySelector('#qm-month-print');
  mountMonthlyPrints(host,{period,isCurrent:()=>current()&&mode==='scan-image'&&host.isConnected,
   onRead:preview=>{
    if(preview.period!==periodKey(year,month)||record?.status==='CLOSED')return;
    const source=`Leitura dos prints (${preview.period}): Bloco / Hemodinâmica ${preview.block}; Endoscopia ${preview.endoscopy}.`;
    const prefix=`Leitura dos prints (${preview.period}): `;
    const priorComment=inputs.comment.split('\n').filter(line=>!line.startsWith(prefix)).join('\n').trimEnd();
    const comment=priorComment?`${priorComment}\n${source}`:source;
    if(comment.length>2000)throw Error('O registro não tem espaço para incluir a origem dos novos prints.');
    const before={inputs:clone(inputs),dirty};
    const changed=Object.keys(preview.counts).filter(key=>
     inputs.counts[key]!=null&&inputs.counts[key]!==preview.counts[key]||inputs.notApplicable.includes(key));
    for(const [key,value] of Object.entries(preview.counts)){
     if(inputs.counts[key]!==value||inputs.notApplicable.includes(key))inputs.origins[key]='MANUAL';
     inputs.counts[key]=value;
    }
    inputs.notApplicable=inputs.notApplicable.filter(key=>!Object.hasOwn(preview.counts,key));
    inputs.comment=comment;
    monthlyPreview={...preview,changed,before};
    dirty=true;
    renderEntry();
    status('Confira os valores e confirme a leitura.');
   }});
 };
 const field=key=>{
  const countLabel=FIELD_LABELS[key];
  const indicatorName=indicatorNamesByCount.get(key);
  const description=indicatorName?`title="${e(countLabel)}" aria-description="${e(countLabel)}"`:'';
  const value=inputs.counts[key]??'';
  return `<label class="qm-field">${e(indicatorName||countLabel)}<input type="number" min="0" max="10000000" step="1" inputmode="numeric" data-count="${key}" data-filled="${value!==''}" value="${value}" ${description} ${record?.status==='CLOSED'?'disabled':''}></label>`;
 };
 const entryFields=keys=>`<div class="qm-form-grid qm-entry-values">${keys.map(field).join('')}</div>`;
 const reviewActions=()=>{
  const actions=[
   reviewer&&record?.status==='DRAFT'&&button('review','Revisar'),
   reviewer&&record?.status==='REVIEWED'&&button('close','Fechar competência'),
   manager&&record?.status==='CLOSED'&&button('reopen','Reabrir com motivo'),
   manager&&record?.status==='DRAFT'&&defs.version!==context.definitions.version&&button('rebase','Aplicar definição vigente')
  ].filter(Boolean);
  return actions.length?`<div class="qm-actions">${actions.join('')}</div>`:'';
 };
 const quarterly=async(id,selectedQuarter,selectedYear)=>{
  mode='quarterly';let facts=null,versions=[];
  const data=await repo.year(unitId,selectedYear);
  const prior=await repo.year(unitId,selectedYear-1);
  if(!current())return;
  try{facts=quarterFacts({rows:[...data,...prior],indicatorId:id,year:selectedYear,quarter:selectedQuarter,now});}catch(error){if(error.message!=='QMENTUM_QUARTER_NOT_ENDED')throw error;}
  if(repo.quarterlyAnalyses)versions=await repo.quarterlyAnalyses(unitId,selectedYear,selectedQuarter,id);
  if(!current())return;
  const latest=versions.find(v=>v.status==='GENERATED_PENDING_REVIEW'||v.status==='REVIEWED');
  const stale=latest&&!sameAnalysisFacts(latest.facts,facts);
  const canParticipate=(!showQuarter||selectedYear<2026)&&latest?.reviewed===true&&latest.status==='REVIEWED'&&!stale;
  const canPreAnalyze=(!showQuarter||selectedYear<2026)&&latest?.status==='GENERATED_PENDING_REVIEW'&&!stale;
  const participationRows=(canParticipate||canPreAnalyze)&&repo.participations?await repo.participations(unitId,latest.id):[];
  if(!current())return;
  show('ANÁLISE CRÍTICA TRIMESTRAL E PLANO DE MELHORIA',`<p><strong>${e(getIndicator(id)?.name)}</strong></p><p>${selectedQuarter}º trimestre · ${selectedYear}</p><p>Cobertura: ${facts?.coverage??0}/3 meses · ${!facts?'Trimestre ainda não encerrado':facts.status==='NO_DATA'?'Sem dados':facts.status==='COMPLETE'?'Completa':'Parcial / qualidade dos dados'}.</p><p>${!latest?'Análise aguardando configuração, evidências ou cota gratuita.':stale?'Análise anterior desatualizada; aguardando reprocessamento.':latest.reviewed?'Análise gerada por IA — revisada':'Análise gerada por IA — pendente de revisão'}</p>${latest&&!stale?`<section class="qm-ai-analysis">${latest.paragraphs.slice(0,2).map(p=>`<p>${e(p)}</p>`).join('')}</section>`:''}<details><summary>Histórico de análises (${versions.length})</summary>${versions.map(v=>`<p>${e(v.status)} · ${e(formatDisplayDateTime(v.generatedAt))}${v.signature===latest?.signature?' · versão exibida':''}</p>`).join('')}</details>${reviewer&&latest&&!stale&&!latest.reviewed?button('review-analysis','CONFIRMAR REVISÃO DA ANÁLISE'):''}`,{back:showQuarter?dismiss:()=>renderQuarterActions(id,selectedQuarter,selectedYear),showPeriod:false});
  const reload=()=>quarterly(id,selectedQuarter,selectedYear);
  if(canPreAnalyze&&repo.participate){
   const prior=participationRows.find(p=>p.actorUid===uid&&p.modality==='PRE_ANALYSIS');
   const section=document.createElement('section');
   section.className='qm-participation';
   section.innerHTML=prior?'<p role="status">'+(prior.status==='CONFIRMED'?'Participação na pré-análise confirmada.':'Participação na pré-análise enviada para validação.')+'</p>':
    button('pre-analysis','REGISTRAR PARTICIPAÇÃO NA PRÉ-ANÁLISE');
   modal.querySelector('.qm-status').before(section);
   const action=section.querySelector('button');
   if(action)action.onclick=()=>run(async()=>{
    await repo.participate({unitId,analysisId:latest.id,signature:latest.signature,modality:'PRE_ANALYSIS'});
    await reload();
   });
  }
  if(canParticipate&&repo.participate){
   const own=participationRows.filter(p=>p.actorUid===uid),ack=own.find(p=>p.modality==='ACKNOWLEDGEMENT'),suggestion=own.find(p=>p.modality==='SUGGESTION');
   const suggestionStatus={PENDING:'aguardando validação',AWAITING_APPROVAL:'aguardando aprovação',
    APPROVED:suggestion?.scoreStatus==='PENDING'?'aprovada · pontuação pendente':'aprovada',
    REJECTED:'não aprovada',BLOCKED:'revisão necessária'};
   if(suggestion?.status==='APPROVED'&&suggestion.scoreStatus!=='PENDING'&&suggestion.confirmedPoints>0)
    suggestionStatus.APPROVED+=' · '+suggestion.confirmedPoints+(suggestion.confirmedPoints===1?' ponto':' pontos');
   const section=document.createElement('section');section.className='qm-participation';section.innerHTML=`<h3>CIÊNCIA E PARTICIPAÇÃO</h3><p>A ciência do resultado e a sugestão aprovada valem 1 ponto cada.</p>${ack?`<p>Ciência: ${e(ack.status==='CONFIRMED'?'confirmada · 1 ponto':'aguardando validação')}.</p>`:button('ack-analysis','DAR CIÊNCIA — 1 PONTO')}${suggestion?`<p>Sugestão: ${e(suggestionStatus[suggestion.status]||'aguardando validação')}.</p>`:`<label class="qm-field">Sugestão de melhoria<textarea data-qm-suggestion maxlength="2000" rows="3" placeholder="Descreva sua sugestão (mínimo 8 caracteres)"></textarea></label>${button('suggest-analysis','ENVIAR SUGESTÃO — 1 PONTO SE APROVADA')}`}<div data-qm-suggestion-reviews></div>`;
   modal.querySelector('.qm-status').before(section);
   const send=(modality,suggestion='')=>run(async()=>{await repo.participate({unitId,analysisId:latest.id,signature:latest.signature,modality,suggestion});await reload();status('Participação enviada. A pontuação depende da validação no servidor.');});
   section.querySelector('[data-qm-action="ack-analysis"]')?.addEventListener('click',()=>send('ACKNOWLEDGEMENT'));
   section.querySelector('[data-qm-action="suggest-analysis"]')?.addEventListener('click',()=>send('SUGGESTION',section.querySelector('[data-qm-suggestion]').value));
   if(manager&&repo.reviewSuggestion)for(const p of participationRows.filter(p=>p.modality==='SUGGESTION'&&p.status==='AWAITING_APPROVAL'&&p.actorUid!==uid)){
    const card=document.createElement('article');card.innerHTML=`<h4>Sugestão para avaliação</h4><p>${e(p.suggestion)}</p><label class="qm-field">Parecer<textarea data-review-reason maxlength="1000" rows="2"></textarea></label>${button('approve','APROVAR SUGESTÃO — 1 PONTO')}${button('reject','NÃO APROVAR')}`;
    for(const [action,decision] of [['approve','APPROVE'],['reject','REJECT']])card.querySelector(`[data-qm-action="${action}"]`).onclick=()=>run(async()=>{await repo.reviewSuggestion({unitId,participation:p,decision,reason:card.querySelector('[data-review-reason]').value});await reload();status('Parecer enviado para validação no servidor.');});
    section.querySelector('[data-qm-suggestion-reviews]').append(card);
   }
  }
  modal.querySelector('[data-qm-action="review-analysis"]')?.addEventListener('click',()=>run(async()=>{const reason=window.prompt('Justificativa da revisão (mínimo 8 caracteres):');if(reason===null)return;await repo.requestAnalysisReview({unitId,analysisId:latest.id,signature:latest.signature,reason});status('Revisão enviada para validação no servidor. Ainda não marcada como revisada.');}));
 };
 const renderTeamQuarter=async(id,quarter,selectedYear,view=null,corrections={})=>{
  const key={unitId,year:selectedYear,quarter,indicatorId:id};
  const data=await repo.teamAnalysis(key);
  if(!current())return;
  const {summary,receipt,management}=data||{};
  const admin=context.access.admin===true,name=getIndicator(id).name;
  const title=quarterTitle(quarter,selectedYear);
  const back=()=>renderTeamQuarter(id,quarter,selectedYear);
  if(!view){
   const colors=teamAnalysisButtons({phase:summary?.phase,canCompleteAction:admin||manager,acknowledged:receipt?.acknowledged});
   show(title,`<div class="qm-banner__actions">
    <button type="button" class="secondary-button" data-team-view="team" data-team-tone="${colors.team||''}">ANÁLISE DA EQUIPE</button>
    <button type="button" class="secondary-button" data-team-view="result" data-team-tone="${colors.result||''}">RESULTADO FINAL</button>
   </div>`,{showPeriod:false,banner:true,headingDetail:name,back:()=>renderIndicator(id,selectedYear)});
   modal.querySelectorAll('[data-team-view]').forEach(node=>node.onclick=()=>run(()=>renderTeamQuarter(id,quarter,selectedYear,node.dataset.teamView)));
   return;
  }
  if(view==='result'&&!summary)return quarterly(id,quarter,selectedYear);
  const render=()=>{
   const body=teamAnalysisView({view,name,summary,receipt,management,admin,manager,corrections});
   show(view==='team'?'ANÁLISE DA EQUIPE':'FASE 2 — AÇÃO PRIORITÁRIA',`<div class="qm-team-form">${body}</div>`,
    {showPeriod:false,centerTitle:true,headingDetail:view==='team'?`${title} · ${name}`:'',back:()=>run(back)});
   bindTeamAnalysis({modal,summary,onCommand:(command,payload)=>run(async()=>{
    if(command==='RESOLVE'){
     const {pending}=resolveTeamBallots(summary.analysis,management.counts,corrections);
     const candidate={...corrections,[pending[0].item]:payload};
     resolveTeamBallots(summary.analysis,management.counts,candidate);
     corrections=candidate;
     render();
     return;
    }
    if(command==='CONFIRM_TALLY')payload.corrections=corrections;
    if(summary&&!['VOTE','ACK'].includes(command))payload.version=summary.version;
    await repo.writeTeamAnalysis({...key,command,...payload});
    if(current())await renderTeamQuarter(id,quarter,selectedYear,['ACK','OPEN_ACK','CLOSE_ACK'].includes(command)?'result':view);
   })});
  };
  render();
 };
 const renderQuarterActions=(id,selectedQuarter,selectedYear)=>{
  if(showQuarter&&selectedYear>=2026){
   mode='quarter-actions';
   show(quarterTitle(selectedQuarter,selectedYear),`<div class="qm-banner__actions">
    ${button('new-phases','FASES I E II · ANÁLISE E INTERAÇÃO')}
    ${button('quarter-result','HISTÓRICO DA ANÁLISE')}
   </div>`,{showPeriod:false,banner:true,headingDetail:getIndicator(id).name,back:()=>renderIndicator(id,selectedYear)});
   modal.querySelector('[data-qm-action="new-phases"]').onclick=()=>run(async()=>{
    closeQuarter=await showQuarter({id,year:selectedYear,quarter:selectedQuarter});
   });
   modal.querySelector('[data-qm-action="quarter-result"]').onclick=()=>run(()=>quarterly(id,selectedQuarter,selectedYear));
   return;
  }
  if(context.teamAnalysisEnabled)return run(()=>renderTeamQuarter(id,selectedQuarter,selectedYear));
  mode='quarter-actions';
  show(quarterTitle(selectedQuarter,selectedYear),`<div class="qm-banner__actions">
   <button type="button" class="secondary-button" data-qm-action="quarter-team" disabled>ANÁLISE DA EQUIPE</button>
   ${button('quarter-result','RESULTADO FINAL')}
  </div>`,{showPeriod:false,banner:true,headingDetail:getIndicator(id).name,back:()=>renderIndicator(id,selectedYear)});
  modal.querySelector('[data-qm-action="quarter-result"]').onclick=()=>run(()=>quarterly(id,selectedQuarter,selectedYear));
 };
 const renderIndicator=(id,selectedYear=year)=>{
  mode='quarter-menu';
  show('Análises trimestrais',`<div class="qm-banner__actions">
   ${[1,2,3,4].map(quarter=>`<button type="button" class="secondary-button" data-qm-quarter="${quarter}">${quarterTitle(quarter,selectedYear)}</button>`).join('')}
  </div>`,{showPeriod:false,banner:true,iconLabel:'📊',headingDetail:getIndicator(id).name});
  modal.querySelectorAll('[data-qm-quarter]').forEach(node=>{
   node.onclick=()=>renderQuarterActions(id,Number(node.dataset.qmQuarter),selectedYear);
  });
 };
 const renderEntry=(back=returnToEntry)=>{
  mode='entry';
  const title=`${FULL_MONTHS[month-1].toUpperCase()} - ${year}`;
  const preview=monthlyPreview;
  const note=preview?.changed.length?`<p class="qm-notice">Os prints alteraram no formulário: ${preview.changed.map(key=>e(FIELD_LABELS[key])).join(', ')}.</p>`:'';
  const confirmPrints=`<div class="qm-actions">${button('confirm-prints','Confirmar leitura')}</div>`;
  show(title,`${preview?monthlyPrintSummary(preview)+note+confirmPrints:''}
   ${entryFields(PRODUCTION_ENTRY_KEYS)}
   <section aria-labelledby="qm-technique-title">
    <h4 class="qm-entry-section-title" id="qm-technique-title"><span aria-hidden="true">💉</span> Técnicas anestésicas aplicadas</h4>
    ${entryFields(TECHNIQUE_ENTRY_KEYS)}
   </section>
   <section aria-labelledby="qm-indicator-entry-title">
    <h4 class="qm-entry-section-title" id="qm-indicator-entry-title">Indicadores</h4>
    ${entryFields(QMENTUM_INDICATORS.map(({numerator})=>numerator))}
   </section>
   ${preview?'':reviewActions()}`,{back,showPeriod:false,centerTitle:true});
  bindEditor();
  if(dirty&&!preview)status('Os valores serão salvos ao voltar.');
 };
 const persist=async(action='SAVE',reason='',finish=()=>renderEntry(backAction))=>{
  if(action!=='SAVE'&&dirty)throw Error('QMENTUM_SAVE_BEFORE_REVIEW');
  const saved=await repo.save({unitId,year,month,inputs:clone(inputs),baseVersion:record?.version||0,definitionVersion:defs.version,referenceDate:date,action,reason});
  if(!current())return;
  dirty=false;monthlyPreview=null;drafts.remove(scope());
  try{if(!await load())return;}
  catch{
   if(!current())return;
   needsReload=true;
   const warning=`Competência salva no FC. Versão ${saved.version}. A atualização da tela falhou. Reabra a competência para carregar os valores.`;
   backAction();
   status(warning);
   return;
  }
  if(!current())return;
  finish();
  status(`Competência salva no FC. Versão ${saved.version}.`);
 };
 const validEntry=()=>{
  const invalid=modal.querySelector('[data-count]:invalid');
  if(!invalid)return true;
  status(message(Error('QMENTUM_COUNT_INVALID')));
  invalid.reportValidity();
  return false;
 };
 const bindEditor=()=>{
  modal.addEventListener('input',ev=>{
   const node=ev.target,key=node.dataset.count;
   if(!key||record?.status==='CLOSED')return;
   node.dataset.filled=String(node.value!==''&&node.validity.valid);
   inputs.counts[key]=node.value===''?null:Number(node.value);
   inputs.notApplicable=inputs.notApplicable.filter(k=>k!==key);
   inputs.origins[key]='MANUAL';
   dirty=true;
   if(!monthlyPreview)remember();
   status(monthlyPreview?'Confira os valores e confirme a leitura.':'Os valores serão salvos ao voltar.');
  });
  modal.querySelectorAll('[data-qm-action]').forEach(node=>node.onclick=()=>{
   const action=node.dataset.qmAction;
   if(action==='confirm-prints'&&!validEntry())return;
   return run(async()=>{
    if(action==='confirm-prints')return persist();
    if(['review','close'].includes(action))return persist(action.toUpperCase());
    if(['reopen','rebase'].includes(action)){
     const reason=window.prompt('Justificativa obrigatória (mínimo 8 caracteres):');
     if(reason!==null)await persist(action.toUpperCase(),reason);
    }
   });
  });
 };
 const history=async()=>{mode='history';const versions=await repo.history(unitId,year,month);if(!current())return;const draft=drafts.read(scope());show('Histórico de versões',`<p>Últimas 30 versões imutáveis. Cada gravação mantém entradas, fontes, resultados e definição utilizada.</p>${draft?'<p class="qm-notice">Há rascunho local. Exporte-o antes de descartar ou reconciliar.</p>'+button('draft','Baixar rascunho')+button('discard','Descartar rascunho local'):''}${versions.map(v=>`<details><summary>Versão ${v.version} · ${e(v.status)} · ${e(v.action)}</summary><p>Definição ${v.definitionVersion}; referência ${e(formatDisplayDate(v.referenceDate))}; ${e(v.reason||'Sem motivo adicional')}. ${e(v.inputs.comment)}</p><p>Autor autenticado registrado na auditoria. Importação: ${v.importHash?'sim':'não'}.</p><table><thead><tr><th>Indicador</th><th>N/D</th><th>Recalculado</th><th>Legado</th></tr></thead><tbody>${QMENTUM_INDICATORS.map(d=>`<tr><td>${e(d.name)}</td><td>${v.results[d.id].N??'—'}/${v.results[d.id].D??'—'}</td><td>${indicatorRate(v.results[d.id].ratio,d.direction)}</td><td>${percent(v.inputs.legacyRates[d.id]?.value)}</td></tr>`).join('')}</tbody></table></details>`).join('')||'<p>Nenhum registro nesta competência.</p>'}`,{back:returnToEntry});modal.querySelector('[data-qm-action="draft"]')?.addEventListener('click',()=>download('indicadores-obrigatorios-rascunho.json',JSON.stringify(draft,null,2),'application/json'));modal.querySelector('[data-qm-action="discard"]')?.addEventListener('click',()=>run(async()=>{drafts.remove(scope());dirty=false;await load();await history();}));};
 const dashboard=()=>{mode='dashboard';show('Painel de resultados',`<div class="qm-form-grid"><label class="qm-field">Mês inicial<select data-from>${MONTHS.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('')}</select></label><label class="qm-field">Mês final<select data-to>${MONTHS.map((m,i)=>`<option value="${i+1}" ${i+1===month?'selected':''}>${m}</option>`).join('')}</select></label><label class="qm-field">Indicador<select data-filter><option value="ALL">Todos</option>${QMENTUM_INDICATORS.map(d=>`<option value="${d.id}">${e(d.name)}</option>`).join('')}</select></label></div><div data-summary></div>${button('export','Exportar resultados CSV')}`,{back:returnToEntry});
  const selected=()=>rows.filter(r=>r.month>=Number(modal.querySelector('[data-from]').value)&&r.month<=Number(modal.querySelector('[data-to]').value));
  const paint=()=>{const list=selected(),filter=modal.querySelector('[data-filter]').value,from=Number(modal.querySelector('[data-from]').value),to=Number(modal.querySelector('[data-to]').value),subset=QMENTUM_INDICATORS.filter(d=>filter==='ALL'||filter===d.id);modal.querySelector('[data-summary]').innerHTML=`<p>${list.length} competências presentes em ${Math.max(0,to-from+1)} selecionadas. Completude: ${list.reduce((s,r)=>s+Object.values(r.results).filter(x=>['VALID','NOT_APPLICABLE'].includes(x.status)).length,0)}/${Math.max(0,to-from+1)*18} indicadores calculados ou não aplicáveis.</p><table><thead><tr><th>Indicador</th><th>N / D</th><th>Agregado ponderado</th></tr></thead><tbody>${subset.map(d=>{const a=aggregateResults(Array.from({length:Math.max(0,to-from+1)},(_,i)=>list.find(r=>r.month===from+i)?.results[d.id]||{indicatorId:d.id,status:'PENDING'}));return `<tr><td>${e(d.name)}</td><td>${a.N??'—'} / ${a.D??'—'}</td><td>${indicatorRate(a.ratio,d.direction)} · ${e(RESULT_LABELS[a.status])}</td></tr>`;}).join('')}</tbody></table><h4>Produção anestésica registrada — ${year}</h4>${Array.from({length:12},(_,i)=>{const row=rows.find(r=>r.month===i+1),total=row?productionTotals(row.inputs.counts).anestheticTotal:null,max=Math.max(1,...rows.map(r=>productionTotals(r.inputs.counts).anestheticTotal||0));return `<div class="qm-production-bar"><span>${MONTHS[i]}</span><i style="width:${total===null?0:total/max*100}%"></i><span>${total??'—'}</span></div>`;}).join('')}<p>Total anestésico do relatório quando informado; períodos anteriores preservam o agrupamento histórico. Seguimentos pendentes: 48h ${list.reduce((s,r)=>s+(r.inputs.counts.pending48||0),0)}; 30 dias ${list.reduce((s,r)=>s+(r.inputs.counts.pending30||0),0)}. Campos vazios permanecem não informados.</p>`;};
  modal.querySelectorAll('select').forEach(node=>node.onchange=paint);modal.querySelector('[data-qm-action="export"]').onclick=()=>download('indicadores-obrigatorios-resultados.csv',exportQmentumCsv(selected(),unitLabel()),'text/csv;charset=utf-8');paint();};
 const config=()=>{
  mode='config';const next=clone(context.definitions);next.version++;next.reason='';
  show('Definições e metas institucionais',`<p class="qm-notice">Os gráficos exibem as metas vigentes de cada indicador. As publicações de referência estão disponíveis em Referência e critério. A aprovação da definição confirma como os dados são medidos e não altera a referência de comparação.</p><label class="qm-field">Vigência<input type="month" data-valid value="${periodKey(year,month)}"></label><label class="qm-field">Justificativa da nova versão<textarea data-reason maxlength="1000"></textarea></label>${QMENTUM_INDICATORS.map(d=>{
   const c=next.items[d.id],reference=dashboardGoal(d.id),adopted=Boolean(reference);
   const comparator=adopted?(reference.direction==='higher'?(reference.targetInclusive===false?'>':'≥'):(reference.targetInclusive===false?'<':'≤')):'';
   return `<section class="qm-config-item" data-definition="${d.id}"><h4>${e(d.name)}</h4><p>${e(d.rule)} · ${e(FIELD_LABELS[d.denominator])}. ${e(d.source)}</p>
    ${adopted?`<p class="qm-notice">Meta SAHMT: <strong>${e(comparator)} ${chartPercent(reference.target,{boundary:true})}</strong> · ${e(reference.shortLabel||reference.originLabel)}</p>`:''}
    <label class="qm-field">Critério institucional<textarea data-criterion maxlength="1500">${e(c.criterion)}</textarea></label>
    <label class="qm-checkbox"><input type="checkbox" data-approved ${c.approved?'checked':''}>Definição revisada e aprovada</label>
    ${adopted?'':`<label class="qm-field">Meta (%) — vazio: sem meta<input type="number" min="0" max="100" step="any" data-target value="${c.target===null?'':c.target*100}"></label>
    <label class="qm-field">Origem da meta<select data-target-source><option value="NONE" ${c.targetSource==='NONE'?'selected':''}>Não definida</option><option value="WORKSHEET" ${c.targetSource==='WORKSHEET'?'selected':''}>Planilha</option><option value="INSTITUTION" ${c.targetSource==='INSTITUTION'?'selected':''}>Instituição</option></select></label>
    <label class="qm-checkbox"><input type="checkbox" data-target-valid ${c.targetValidated?'checked':''}>Meta validada</label>`}
   </section>`;
  }).join('')}${button('definitions','Salvar nova versão de definições')}`,{back:returnToEntry});
  modal.querySelector('[data-qm-action="definitions"]').onclick=()=>run(async()=>{
   next.validFrom=modal.querySelector('[data-valid]').value;next.reason=modal.querySelector('[data-reason]').value;
   modal.querySelectorAll('[data-definition]').forEach(node=>{
    const c=next.items[node.dataset.definition];
    c.criterion=node.querySelector('[data-criterion]').value;c.approved=node.querySelector('[data-approved]').checked;
    if(!dashboardGoal(node.dataset.definition)){
     const raw=node.querySelector('[data-target]').value;
     c.target=raw===''?null:Number(raw)/100;c.targetSource=node.querySelector('[data-target-source]').value;c.targetValidated=node.querySelector('[data-target-valid]').checked;
    }
   });
   await repo.publishDefinition(next);if(!current())return;context.definitions=next;knownDefinitions.set(next.version,next);paintCards();status(`Definição v${next.version} salva. Competências anteriores preservam sua versão até atualização explícita em rascunho.`);
  });
 };
 const importer=async()=>{mode='import';const lib=await import('./qmentum-import.js');if(!current())return;let book,bytes,preview,staged=false;show('Importação histórica — prévia sem escrita',`<p class="qm-notice">A fonte original foi confirmada como 2026. Outros arquivos exigem confirmação explícita de ano. Nenhum valor existente será sobrescrito. Julho a dezembro vazios não serão convertidos em zeros.</p><label class="qm-field">Arquivo XLSX<input type="file" accept=".xlsx" data-file></label><label class="qm-field qm-import-period">Ano confirmado do histórico<input type="number" min="1900" max="2200" step="1" data-import-year placeholder="Ano" inputmode="numeric"></label><small>O ano é obrigatório para preparar o lote no FC.</small><p>Unidade selecionada: ${e(unitLabel())}.</p><label class="qm-checkbox"><input type="checkbox" data-backup>Baixei e preservei a cópia original e o mapa de células.</label><div class="qm-actions">${button('preview','Analisar / atualizar prévia')}${button('backup','Baixar cópia e mapa')}${button('stage','Preparar lote no FC')}${button('activate','Ativar meses sem conflito')}</div><div data-preview></div>`,{back:returnToEntry});
  attachYearPicker(modal.querySelector('[data-import-year]'),{currentYear:todayYear});
  const paint=(plan=[])=>{modal.querySelector('[data-preview]').innerHTML=`<p>${preview.months.filter(m=>m.hasInput).length} meses com entradas; ${preview.divergences.length} divergências; ano ${preview.year??'pendente'}. Estado ${staged?'STAGED':preview.status}.</p><table><thead><tr><th>Mês</th><th>Entradas</th><th>Ação</th></tr></thead><tbody>${preview.months.map(m=>`<tr><td>${MONTHS[m.month-1]}</td><td>${m.hasInput?'Presentes':'Ausentes'}</td><td>${e(plan.find(p=>p.month===m.month)?.status||'Sem ativação')}</td></tr>`).join('')}</tbody></table><details><summary>Divergências (${preview.divergences.length})</summary>${preview.divergences.map(d=>`<p>${MONTHS[d.month-1]} ${e(getIndicator(d.indicatorId)?.name||'Indicador')}: legado ${percent(d.legacy)} / recalculado ${percent(d.recalculated)} · ${e(RESULT_LABELS[d.status])}.</p>`).join('')}</details>`;};
  modal.querySelectorAll('[data-qm-action]').forEach(node=>node.onclick=()=>run(async()=>{const action=node.dataset.qmAction;
   if(action==='preview'){const file=modal.querySelector('[data-file]').files[0];if(!file){status('Selecione um XLSX.');return;}if(file.size>5*1024*1024)throw Error('QMENTUM_XLSX_SIZE');bytes=new Uint8Array(await file.arrayBuffer());book=lib.parseQmentumWorkbook(bytes);const raw=modal.querySelector('[data-import-year]').value;preview=lib.prepareQmentumImport(book,{hash:await lib.fileHash(bytes),unitId,year:raw===''?null:Number(raw),definitions:context.definitions});staged=false;if(raw===''&&preview.year)modal.querySelector('[data-import-year]').value=String(preview.year);modal.querySelector('[data-backup]').checked=false;paint();status('Prévia local pronta. Confira ano, unidade e divergências antes de preparar o lote.');return;}
   if(!preview){status('Analise o arquivo primeiro.');return;}
   if(action==='backup'){download(`indicadores-obrigatorios-${preview.hash.slice(0,12)}.xlsx`,bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');download(`indicadores-obrigatorios-${preview.hash.slice(0,12)}-mapa.json`,JSON.stringify(lib.workbookBackup(book,preview.hash),null,2),'application/json');return;}
   if(String(preview.year)!==modal.querySelector('[data-import-year]').value||!preview.year){status('Confirme o ano e atualize a prévia.');return;}
   if(action==='stage'){if(!modal.querySelector('[data-backup]').checked){status('Preserve primeiro a cópia original e o mapa.');return;}await repo.stageImport({preview,backupReference:'LOCAL_BACKUP_CONFIRMED',sourceCells:Object.values(book.sheets).flatMap(s=>Object.values(s.cells))});if(!current())return;staged=true;paint(lib.reconcileImport(preview,await repo.year(unitId,preview.year)));status('Lote preparado no FC; competências ainda não ativadas.');return;}
   if(action==='activate'){if(!staged)throw Error('QMENTUM_IMPORT_NOT_STAGED');const existing=await repo.year(unitId,preview.year),plan=lib.reconcileImport(preview,existing);paint(plan);if(plan.some(p=>p.status==='CONFLICT')){status('Há competências existentes de outra origem. Ativação bloqueada; não houve sobrescrita.');return;}if(!window.confirm(`Ativar ${plan.filter(p=>p.status==='CREATE').length} competências como rascunho no FC, preservando os valores legados e as pendências?`))return;
    let completed=0;for(const item of plan){if(!current())return;if(item.status==='CREATE'){const source=preview.months.find(m=>m.month===item.month);await repo.save({unitId,year:preview.year,month:item.month,inputs:source.inputs,baseVersion:0,definitionVersion:context.definitions.version,referenceDate:`${periodKey(preview.year,item.month)}-01`,action:'IMPORT',importHash:preview.hash});completed++;}}
    paint(lib.reconcileImport(preview,await repo.year(unitId,preview.year)));status(`${completed} competências ativadas como rascunho. Repetir o mesmo lote não duplica registros. Em falha parcial, retome o mesmo arquivo.`);
   }
  }));
 };
 root.addEventListener('click',ev=>{
  const target=ev.target.closest('button');
  if(!target)return;
  opener=target;
  if(target.dataset.qmAction==='entry')void run(()=>renderEntrySelection());
  else if(target.dataset.qmAction==='fasting-entry')void run(()=>renderFasting(month));
  else if(target.dataset.qmIndicator)void run(()=>renderIndicator(target.dataset.qmIndicator));
 });
 yearControl.onchange=()=>run(async()=>{if(remember())await load({year:Number(yearControl.value),latestMonth:true});else yearControl.value=String(year);});
 unitControl.onchange=()=>run(async()=>{if(remember())await load({unitId:unitControl.value,latestMonth:true});else unitControl.value=unitId;});
 if(showQuarter){
  root.querySelector('.qm-module').hidden=true;
  closeQuarter=await showQuarter({records:{units:context.units,sheet:qmentumTechnicalSheetUrl,
   async open(id,selectedYear,quarter,selectedUnit){
    if(busy||!current()||!remember())return;
    opener=null;
    busy=true;
    try{
     if(!await load({year:selectedYear,unitId:selectedUnit,latestMonth:true})||!current())return;
     if(quarter)await quarterly(id,quarter,selectedYear);
     else if(id==='fasting')renderFasting(month);
     else if(id)renderEntrySelection(month);
     else renderEntrySelection();
    }finally{busy=false;}
   }
  }});
  if(!current()){closeQuarter?.();return ()=>{};}
 }else await load({latestMonth:true});
 const unload=ev=>{if(dirty&&mode==='entry'){ev.preventDefault();ev.returnValue='';}};window.addEventListener('beforeunload',unload);
 return ()=>{closeQuarter?.();remember();disposed=true;sequence++;printCleanup?.();printCleanup=null;modal?.close();modal?.remove();window.removeEventListener('beforeunload',unload);};
}
