import {STRATEGIC_INDICATORS} from './strategic-indicator-catalog.js';
import {annualColumnChart,escapeQ as e} from './qmentum-charts.js';
import {localDateKey} from './schedule-date.js';

const FIRST_YEAR=2026,LAST_YEAR=2099;
const monthlySeries=(indicator,seriesById)=>{
 const results=new Map((seriesById?.[indicator.id]||[]).map(item=>[item.month,item.result]));
 return Array.from({length:12},(_,index)=>({month:index+1,result:results.get(index+1)??null}));
};
export const strategicIndicatorYear=(year,now=new Date(),firstYear=FIRST_YEAR)=>Number.isInteger(year)&&year>=firstYear&&year<=LAST_YEAR
 ?year:Math.max(firstYear,Number(localDateKey(now).slice(0,4)));
const yearControl=(year,canEnterData=false,firstYear=FIRST_YEAR,scope='strategic')=>`<div class="qm-controls strategic-year-controls${canEnterData?' strategic-year-controls--entry':''}"><label class="qm-field qm-year-field">Ano<select data-strategic-year aria-label="Escolher ano ${scope==='rop'?'dos indicadores das ROPs':'dos indicadores estratégicos'}">${Array.from({length:LAST_YEAR-firstYear+1},(_,index)=>{
 const option=firstYear+index;
 return `<option value="${option}"${option===year?' selected':''}>${option}</option>`;
}).join('')}</select></label>${canEnterData?'<button type="button" class="qm-analysis-button strategic-entry-button" data-strategic-entry>ENTRADA DE DADOS</button>':''}</div>`;
const dataNotice=(year,{seriesById,loading=false,error='',readOnly=false}={})=>{
 const hasRows=Object.values(seriesById||{}).some(series=>series.some(item=>item.result));
 const message=error|| (loading?'Carregando os resultados registrados…':hasRows?`Resultados mensais de ${year}. Meses sem resultado permanecem sem barra.`:`Sem dados registrados neste painel para ${year}. Os meses sem resultado não representam zero.`);
 return `<p class="strategic-indicator-notice" role="status" data-strategic-period>${e(message)}${readOnly?' Acesso somente para consulta.':''}</p>${error?'<button type="button" class="secondary-button" data-strategic-reload>TENTAR NOVAMENTE</button>':''}`;
};
const pendingNotice=indicator=>indicator.benchmark?.target===null
 ?'<p class="strategic-indicator-pending" data-strategic-pending>Meta aguardando proposta do SAHMT</p>':'';
const chart=(indicator,seriesById)=>annualColumnChart(monthlySeries(indicator,seriesById),12,indicator.direction,{benchmark:indicator.benchmark,allowOverflow:indicator.id==='strategic-ocupacao-das-agendas',resultLabels:{PROVISIONAL:'Contagens informadas',NO_BASE:'Sem base de cálculo'}});

/** Presentation only: supplied results retain their state and missing months remain empty. */
export function renderStrategicOverview({year=null,now=new Date(),seriesById={},canEnterData=false,loading=false,error='',readOnly=false,indicators=STRATEGIC_INDICATORS,scope='strategic',firstYear=FIRST_YEAR,openPanel=null,indicatorCard=(_id,_title,html)=>html}={}) {
 const selected=strategicIndicatorYear(year,now,firstYear),prefix=scope==='rop'?'rop':'strategic';
 const visibleSeries=Object.fromEntries(indicators.map(indicator=>[indicator.id,seriesById[indicator.id]||[]]));
 return `<section class="strategic-indicators" data-${prefix}-overview aria-label="${prefix==='rop'?'Painel dos indicadores das ROPs':'Painel dos indicadores do planejamento estratégico'}">
  ${yearControl(selected,canEnterData,firstYear,prefix)}${dataNotice(selected,{seriesById:visibleSeries,loading,error,readOnly})}
  <div class="strategic-indicator-grid">${indicators.map((indicator,index)=>indicatorCard(openPanel?openPanel(indicator):indicator.id,e(indicator.title),`<article class="qm-indicator" data-${prefix}-card="${e(indicator.id)}">
   <h3 class="strategic-indicator-title" data-${prefix}-title>${e(indicator.title)}</h3>
   ${pendingNotice(indicator)}${chart(indicator,seriesById)}
   <button type="button" class="qm-analysis-button" ${openPanel?`data-indicator-open="${e(openPanel(indicator))}"`:`data-hub-item="${index}"`} aria-label="Ver indicador: ${e(indicator.title)}">VER INDICADOR</button>
  </article>`)).join('')}</div>
 </section>`;
}

export function renderStrategicIndicator({indicatorId,year=null,now=new Date(),seriesById={},canEnterData=false,loading=false,error='',readOnly=false,indicators=STRATEGIC_INDICATORS,scope='strategic',firstYear=FIRST_YEAR}={}) {
 const indicator=indicators.find(item=>item.id===indicatorId);
 if(!indicator)return '';
 const selected=strategicIndicatorYear(year,now,firstYear),definition=indicator.definition||{},prefix=scope==='rop'?'rop':'strategic';
 return `<section class="strategic-indicators strategic-indicator-detail" data-${prefix}-detail="${e(indicator.id)}">
  ${yearControl(selected,canEnterData,firstYear,prefix)}${dataNotice(selected,{seriesById:{[indicator.id]:seriesById[indicator.id]||[]},loading,error,readOnly})}${pendingNotice(indicator)}${chart(indicator,seriesById)}
  <section class="strategic-indicator-definition" aria-label="Definição do indicador">
   <h3>Fórmula de cálculo</h3>
   ${indicator.pendingDefinition?'<p>Definição aguardando proposta do SAHMT.</p>':`<p class="strategic-indicator-formula">Numerador ÷ denominador × 100</p>
   <dl><dt>Numerador</dt><dd>${e(definition.numerator)}</dd><dt>Denominador</dt><dd>${e(definition.denominator)}</dd></dl>`}
   ${definition.note?`<p>${e(definition.note)}</p>`:''}
  </section>
 </section>`;
}

const MONTH_NAMES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const inputMessage=error=>['STRATEGIC_SAVE_UNCONFIRMED','ROP_SAVE_UNCONFIRMED'].includes(error?.message)
 ?'Gravação enviada; não foi possível confirmar. Recarregue o registro antes de tentar novamente. Os valores digitados foram preservados.'
 :String(error?.message||'').includes('CONFLICT')
 ?'Este registro foi atualizado por outra pessoa. Recarregue o registro antes de salvar novamente.'
 :'Não foi possível confirmar o salvamento. Os valores digitados foram preservados; confira o registro antes de reenviar.';
const entryKey=({indicatorId,year,month})=>`${indicatorId}:${year}:${month}`;
const inputDraft=row=>({baseVersion:row?.version||0,mode:row?.input?.mode||'COUNTS',
 numerator:row?.input?.numerator??'',denominator:row?.input?.denominator??'',
 percentage:row?.input?.percentage??'',notes:row?.input?.notes||''});

/** Repository access is supplied by the authenticated hub. Drafts live only in this view. */
export function createStrategicIndicatorController({openRepository,isCurrent,onChange,now=new Date(),indicators=STRATEGIC_INDICATORS,indicatorAllowed=()=>true}) {
 indicators=indicators.filter(item=>indicatorAllowed(item.id));
 const getIndicator=id=>indicators.find(indicator=>indicator.id===id);
 const years=new Map(),loading=new Set(),errors=new Map(),drafts=new Map();
 let repository=null,opening=null,canWrite=false,disposed=false,entry=null,lastSelection=null,busy=false,entryError='',lastHost=null;
 const current=()=>!disposed&&isCurrent();
 const redraw=()=>{if(current())onChange();};
 const open=async()=>{
  if(repository)return repository;
  if(!opening)opening=(async()=>{
   const repo=await openRepository(current),access=await repo.open();
   if(!current())throw Error('STRATEGIC_SESSION_CHANGED');
   repository=repo;canWrite=access?.canWrite===true;return repo;
  })().finally(()=>{opening=null;});
  return opening;
 };
 const load=async(year,force=false)=>{
  if(!indicators.length||!current()||loading.has(year)||(!force&&(years.has(year)||errors.has(year))))return;
  loading.add(year);errors.delete(year);redraw();
  try{
   const repo=await open(),rows=await repo.year(year);
   if(current())years.set(year,rows);
  }catch{
   if(current())errors.set(year,'Não foi possível carregar os registros deste ano. Confira a conexão e tente novamente.');
  }finally{loading.delete(year);redraw();}
 };
 const rowFor=selection=>(years.get(selection.year)||[]).find(row=>row.indicatorId===selection.indicatorId&&row.month===selection.month);
 const draftFor=selection=>{
  const key=entryKey(selection);
  if(!drafts.has(key))drafts.set(key,inputDraft(rowFor(selection)));
  return drafts.get(key);
 };
 const capture=host=>{
  if(!entry)return;
  const draft=draftFor(entry);
  for(const field of ['numerator','denominator','percentage','notes']){
   const input=host.querySelector(`[data-strategic-input="${field}"]`);
   if(input)draft[field]=input.value;
  }
 };
 const payload=()=>{
  const indicator=getIndicator(entry.indicatorId),draft=draftFor(entry),overflow=indicator.id==='strategic-ocupacao-das-agendas';
  if(indicator.pendingDefinition)throw Error('Este indicador aguarda a definição do SAHMT.');
  if(draft.notes.length>2000)throw Error('As observações devem ter até 2.000 caracteres.');
  const input={mode:draft.mode,numerator:null,denominator:null,percentage:null,notes:draft.notes.trim()};
  if(draft.mode==='COUNTS'){
   const rawN=String(draft.numerator).trim(),rawD=String(draft.denominator).trim();
   const numerator=rawN===''?null:Number(rawN),denominator=rawD===''?null:Number(rawD);
   if(!(overflow?Number.isFinite(numerator):Number.isSafeInteger(numerator))||!(overflow?Number.isFinite(denominator):Number.isSafeInteger(denominator))||numerator<0||denominator<0)throw Error(overflow?'Informe numerador e denominador válidos, iguais ou maiores que zero.':'Informe numerador e denominador como contagens inteiras iguais ou maiores que zero.');
   if((!overflow&&numerator>denominator)||(denominator===0&&numerator>0))throw Error('Confira o numerador e o denominador. Não é possível calcular essa proporção com as contagens informadas.');
   return {...input,numerator,denominator};
  }
  const rawPercentage=String(draft.percentage).trim();
  const percentage=rawPercentage===''?null:Number(rawPercentage.replace(',','.'));
  if(!Number.isFinite(percentage)||percentage<0||(!overflow&&percentage>100))throw Error(overflow?'Informe um percentual válido igual ou maior que zero.':'Informe um percentual entre 0 e 100.');
  return {...input,percentage};
 };
 const save=async host=>{
  if(busy||!entry||!canWrite||!current())return;
  capture(host);let input;
  try{input=payload();}catch(error){entryError=error.message;redraw();return;}
  const selection={...entry},draft=draftFor(selection);
  busy=true;entryError='';redraw();
  try{
   const saved=await repository.save({...selection,input,baseVersion:draft.baseVersion});
   if(!current())return;
   if(saved?.indicatorId!==selection.indicatorId||saved.year!==selection.year||saved.month!==selection.month||!Number.isSafeInteger(saved.version)||saved.version<=draft.baseVersion)throw Error('STRATEGIC_SAVE_UNCONFIRMED');
   const rows=years.get(selection.year)||[];
   years.set(selection.year,[...rows.filter(row=>row.indicatorId!==selection.indicatorId||row.month!==selection.month),saved]);
   drafts.delete(entryKey(selection));lastSelection=selection;entry=null;
  }catch(error){if(current())entryError=inputMessage(error);}
  finally{busy=false;redraw();if(current()&&!entry)lastHost?.querySelector('[data-strategic-entry]')?.focus({preventScroll:true});}
 };
 return {
  get entryOpen(){return Boolean(entry);},get busy(){return busy;},
  props(year){
   const rows=years.get(year)||[],seriesById=Object.fromEntries(indicators.map(indicator=>[indicator.id,
    rows.filter(row=>row.indicatorId===indicator.id).map(row=>({month:row.month,result:row.result}))]));
   return {seriesById,loading:loading.has(year)||(!years.has(year)&&!errors.has(year)),error:errors.get(year)||'',readOnly:repository!==null&&!canWrite,canEnterData:canWrite&&years.has(year)&&!loading.has(year)&&!errors.has(year)};
  },
  renderEntry(){
   const indicator=getIndicator(entry.indicatorId),draft=draftFor(entry),pending=indicator.pendingDefinition,step=indicator.id==='strategic-ocupacao-das-agendas'?'any':'1';
   return `<section class="strategic-entry" data-strategic-data-entry>
    <p class="strategic-indicator-notice">Registre um indicador por vez. Os demais registros do mês são preservados.</p>
    <form data-strategic-entry-form>
     <div class="qm-form-grid"><label class="qm-field">Ano<input value="${entry.year}" readonly aria-label="Ano do registro"></label>
     <label class="qm-field">Mês<select data-strategic-month${busy?' disabled':''}>${MONTH_NAMES.map((label,index)=>`<option value="${index+1}"${entry.month===index+1?' selected':''}>${label}</option>`).join('')}</select></label></div>
     <label class="qm-field">Indicador<select data-strategic-indicator${busy?' disabled':''}>${indicators.map(item=>`<option value="${e(item.id)}"${item.id===indicator.id?' selected':''}>${e(item.title)}${item.pendingDefinition?' — definição pendente':''}</option>`).join('')}</select></label>
     ${pending?pendingNotice(indicator):`<section class="strategic-indicator-definition"><p><strong>Numerador:</strong> ${e(indicator.definition.numerator)}</p><p><strong>Denominador:</strong> ${e(indicator.definition.denominator)}</p><p>${e(indicator.definition.note)}</p></section>
     <label class="qm-field">Forma de registro<select data-strategic-mode${busy?' disabled':''}><option value="COUNTS"${draft.mode==='COUNTS'?' selected':''}>Numerador e denominador</option><option value="RATE"${draft.mode==='RATE'?' selected':''}>Percentual informado, sem contagens</option></select></label>
     ${draft.mode==='COUNTS'?`<div class="qm-form-grid"><label class="qm-field">Numerador<input type="number" min="0" step="${step}" data-strategic-input="numerator" value="${e(draft.numerator)}"${busy?' disabled':''}></label><label class="qm-field">Denominador<input type="number" min="0" step="${step}" data-strategic-input="denominator" value="${e(draft.denominator)}"${busy?' disabled':''}></label></div>`:`<label class="qm-field">Percentual (%)<input type="text" inputmode="decimal" data-strategic-input="percentage" value="${e(draft.percentage)}"${busy?' disabled':''}></label><p class="strategic-indicator-notice">A origem será identificada como taxa informada, sem numerador e denominador.</p>`}
     <label class="qm-field">Observações<textarea data-strategic-input="notes" maxlength="2000" rows="3"${busy?' disabled':''}>${e(draft.notes)}</textarea></label>`}
     <p role="status" class="strategic-entry-status" data-strategic-entry-status>${busy?'Salvando e aguardando confirmação…':e(entryError)}</p>
     ${entryError?'<button type="button" class="secondary-button" data-strategic-entry-reload>RECARREGAR REGISTRO SEM SALVAR ALTERAÇÕES</button>':''}
     <button type="submit" class="secondary-button strategic-entry-save" data-strategic-save${pending||busy?' disabled':''}>SALVAR E VOLTAR</button>
    </form>
   </section>`;
  },
  bind(host,{year,indicatorId=null}){
   lastHost=host;
   if(!entry){
    const button=host.querySelector('[data-strategic-entry]');
    if(button)button.onclick=()=>{
     if(!indicators.length||!canWrite||!current())return;
     if(!getIndicator(indicatorId))indicatorId=null;
     entry={year,month:lastSelection?.year===year?lastSelection.month:Number(localDateKey(now).slice(5,7)),indicatorId:indicatorId||lastSelection?.indicatorId||indicators[0].id};
     entryError='';redraw();lastHost?.querySelector('[data-strategic-month]')?.focus();
    };
    const retry=host.querySelector('[data-strategic-reload]');if(retry)retry.onclick=()=>{void load(year,true);};
    void load(year);return;
   }
   const form=host.querySelector('[data-strategic-entry-form]');
   form.oninput=()=>capture(host);
   form.onsubmit=event=>{event.preventDefault();void save(host);};
   for(const [selector,key] of [['[data-strategic-month]','month'],['[data-strategic-indicator]','indicatorId']]){
    host.querySelector(selector).onchange=event=>{
     capture(host);entry={...entry,[key]:key==='month'?Number(event.target.value):event.target.value};entryError='';redraw();lastHost?.querySelector(selector)?.focus();
    };
   }
   const mode=host.querySelector('[data-strategic-mode]');
   if(mode)mode.onchange=()=>{capture(host);draftFor(entry).mode=mode.value;entryError='';redraw();lastHost?.querySelector('[data-strategic-mode]')?.focus();};
   const retry=host.querySelector('[data-strategic-entry-reload]');
   if(retry)retry.onclick=async()=>{
    if(busy||!current())return;
    const selection={...entry};entryError='';busy=true;redraw();
    await load(selection.year,true);busy=false;
    if(errors.has(selection.year))entryError='Não foi possível recarregar o registro. Tente novamente antes de salvar.';
    else drafts.delete(entryKey(selection));
    redraw();
   };
  },
  closeEntry(){if(busy)return false;lastSelection=entry;entry=null;entryError='';return true;},
  dispose(){disposed=true;drafts.clear();years.clear();}
 };
}
