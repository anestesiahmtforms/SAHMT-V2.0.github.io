import {STRATEGIC_INDICATORS} from './strategic-indicator-catalog.js';
import {annualColumnChart,escapeQ as e} from './qmentum-charts.js';
import {currentSahmtYear} from './year-picker.js';
import {monthlyRates} from './quarterly-months.js';
import {localDateKey} from './schedule-date.js';

const FIRST_YEAR=2026,LAST_YEAR=2099;
const monthlySeries=(indicator,seriesById)=>{
 const results=new Map((seriesById?.[indicator.id]||[]).map(item=>[item.month,item.result]));
 return Array.from({length:12},(_,index)=>({month:index+1,result:results.get(index+1)??null}));
};
export const strategicIndicatorYear=(year,now=new Date(),firstYear=FIRST_YEAR)=>Number.isInteger(year)&&year>=firstYear&&year<=LAST_YEAR
 ?year:Math.max(firstYear,currentSahmtYear(now));
export const yearControl=(year,canEnterData=false,firstYear=FIRST_YEAR,scope='strategic')=>`<div class="qm-controls strategic-year-controls sat-year"><label>Ano<input type="number" inputmode="numeric" required min="${firstYear}" max="${LAST_YEAR}" step="1" value="${year}" data-strategic-year aria-label="Escolher ano ${scope==='rop'?'dos indicadores das ROPs':'dos indicadores estratégicos'}"></label>${canEnterData?'<button type="button" class="qm-analysis-button strategic-entry-button" data-strategic-entry>ENTRADA DE DADOS</button>':''}</div>`;
const dataNotice=(year,{seriesById,loading=false,error='',readOnly=false}={})=>{
 const hasRows=Object.values(seriesById||{}).some(series=>series.some(item=>item.result));
 const message=error|| (loading?'Carregando os resultados registrados…':hasRows?`Resultados mensais de ${year}. O gráfico mostra 0% em cinza nos meses sem lançamento.`:`Sem dados registrados neste painel para ${year}. O gráfico permanece em 0% até o lançamento.`);
 return `<p class="strategic-indicator-notice" role="status" data-strategic-period>${e(message)}${readOnly?' Acesso somente para consulta.':''}</p>${error?'<button type="button" class="secondary-button" data-strategic-reload>TENTAR NOVAMENTE</button>':''}`;
};
const pendingNotice=indicator=>indicator.benchmark?.target===null
 ?'<p class="strategic-indicator-pending" data-strategic-pending>Meta aguardando proposta do SAHMT</p>':'';
const chart=(indicator,seriesById)=>annualColumnChart(monthlySeries(indicator,seriesById),12,indicator.direction,{zeroPlaceholder:true,benchmark:indicator.benchmark,allowOverflow:indicator.id==='strategic-ocupacao-das-agendas',resultLabels:{PROVISIONAL:'Contagens informadas',NO_BASE:'Sem base de cálculo'}});

// The menu contains only the available choices. The selected result owns
// the chart, measurements and data entry.
export function renderStrategicOverview({year,now,quarterly=false,entryMenu=false,offerEntry=false,indicators=STRATEGIC_INDICATORS,scope='strategic',firstYear=FIRST_YEAR,folderButton=(_key,html)=>html,areas=false}={}) {
 const selected=strategicIndicatorYear(year,now,firstYear);
 const buttons=indicators.map(({id,title},index)=>{
  const key=areas?'rop-area-'+id:scope==='rop'?'rop-'+id:id;
  const action=scope==='rop'&&!areas?'data-indicator-open="'+e(key)+'"':'data-hub-item="'+index+'"';
  return folderButton(key,'<button type="button" class="sat-primary" data-indicator-progress="'+(areas?'area:':'id:')+e(id)+'" '+action+
   (areas?'':' data-'+scope+'-card="'+e(id)+'"')+'><span data-'+scope+'-title>'+e(title)+'</span></button>');
 }).join('');
 const entry=offerEntry&&!entryMenu?'<button class="sat-secondary" type="button" data-monthly-entry>Entrada de dados</button>':'';
 const title=entryMenu?(areas?'Escolha a área para lançar os percentuais':'Escolha o indicador para lançar os percentuais'):(areas?'Áreas das ROPs':'Resultados gerais');
 return '<section class="sat-pick" data-'+scope+'-overview>'+(quarterly?entry:yearControl(selected,false,firstYear,scope))+
  '<h3 id="hub-indicator-label">'+title+'</h3>'+
  '<div role="group" aria-labelledby="hub-indicator-label" class="sat-indicators'+(areas?' rop-area-navigation':'')+'">'+
  (buttons||'<p>Nenhum indicador disponível neste momento.</p>')+'</div></section>';
}

function quarterChoices(year,now,series,id){
 if(year<2026)return '<p>As análises trimestrais começam em 2026.</p>';
 const today=localDateKey(now);
 const display=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:6})+'%';
 return '<section class="sat-pick"><div class="sat-indicators">'+
  [1,2,3,4].map(q=>{
   const values=monthlyRates(q,series);
   const ended=today.slice(0,7)>year+'-'+String(3*q).padStart(2,'0');
   const summary=!ended?'Inativo':values[3]===null?'Lançamentos · '+values.slice(0,3).filter(Number.isFinite).length+' de 3':'Média mensal '+display(values[3]);
   return '<button class="sat-primary" type="button" data-open-quarter="'+q+'" data-progress-year="'+year+'" data-indicator-progress="period:tri-'+year+'-'+q+'-'+e(id)+'"'+(!ended?' disabled':'')+'><span>'+q+'º trimestre<br><small>'+summary+'</small></span></button>';
  }).join('')+'</div></section>';
}

export function renderStrategicIndicator({indicatorId,quarterly=false,year=null,now=new Date(),seriesById={},canEnterData=false,loading=false,error='',readOnly=false,indicators=STRATEGIC_INDICATORS,scope='strategic',firstYear=FIRST_YEAR}={}) {
 const indicator=indicators.find(item=>item.id===indicatorId);
 if(!indicator)return '';
 const selected=strategicIndicatorYear(year,now,firstYear),definition=indicator.definition||{},prefix=scope==='rop'?'rop':'strategic';
 const periods=quarterly&&selected>=2026;
 const manage=periods&&canEnterData?[1,2,3,4].filter(q=>localDateKey(now).slice(0,7)>selected+'-'+String(3*q).padStart(2,'0')&&monthlyRates(q,seriesById[indicator.id]||[])[3]!=null):[];
 const publications=manage.length?'<details class="strategic-annual"><summary>Gerenciar publicações</summary><div class="sat-indicators">'+manage.map(q=>'<button type="button" class="sat-secondary" data-manage-quarter="'+q+'">'+q+'º trimestre · Revisar publicação</button>').join('')+'</div></details>':'';
 const tools=canEnterData?'<button type="button" class="sat-secondary" data-strategic-entry>Entrada de dados</button>':'';
 return `<section class="strategic-indicators strategic-indicator-detail" data-${prefix}-detail="${e(indicator.id)}">
  ${yearControl(selected,scope==='strategic'?canEnterData:!periods&&canEnterData,firstYear,prefix)}
  ${periods&&!loading&&!error?quarterChoices(selected,now,seriesById[indicator.id]||[],indicator.id)+(scope==='rop'?tools:'')+publications:''}
  ${periods&&!loading&&!error?'<details class="strategic-annual"><summary>Histórico anual e definição</summary>':''}
  ${dataNotice(selected,{seriesById:{[indicator.id]:seriesById[indicator.id]||[]},loading,error,readOnly})}${pendingNotice(indicator)}${loading||error?'':chart(indicator,seriesById)}
  <section class="strategic-indicator-definition" aria-label="Definição do indicador">
   <h3>Fórmula de cálculo</h3>
   ${indicator.pendingDefinition?'<p>Definição aguardando proposta do SAHMT.</p>':`<p class="strategic-indicator-formula">Numerador ÷ denominador × 100</p>
   <dl><dt>Numerador</dt><dd>${e(definition.numerator)}</dd><dt>Denominador</dt><dd>${e(definition.denominator)}</dd></dl>`}
   ${definition.note?`<p>${e(definition.note)}</p>`:''}
  </section>
  ${periods&&!loading&&!error?'</details>':''}
 </section>`;
}

const MONTH_NAMES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const inputMessage=error=>['STRATEGIC_SAVE_UNCONFIRMED','ROP_SAVE_UNCONFIRMED'].includes(error?.message)
 ?'Gravação enviada; não foi possível confirmar. Recarregue o registro antes de tentar novamente. Os valores digitados foram preservados.'
 :String(error?.message||'').includes('CONFLICT')
 ?'Este registro foi atualizado por outra pessoa. Recarregue o registro antes de salvar novamente.'
 :'Não foi possível confirmar o salvamento. Os valores digitados foram preservados; confira o registro antes de reenviar.';
const entryKey=({indicatorId,year,month})=>`${indicatorId}:${year}:${month}`;
const inputDraft=row=>({baseVersion:row?.version||0,mode:row?.input?.mode||'RATE',
 numerator:row?.input?.numerator??'',denominator:row?.input?.denominator??'',
 percentage:row?.input?.percentage??'',notes:row?.input?.notes||''});

/** Repository access is supplied by the authenticated hub. Drafts live only in this view. */
export function createStrategicIndicatorController({openRepository,isCurrent,onChange,now=new Date(),indicators=STRATEGIC_INDICATORS,indicatorAllowed=()=>true,entryScope='strategic'}) {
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
  if(!drafts.has(key)){
   const row=rowFor(selection),draft=inputDraft(row);
   if(entryScope==='strategic'){
    draft.mode='RATE';
    if(row?.input?.mode==='COUNTS'&&Number.isFinite(row.result?.ratio))draft.percentage=String(Number((row.result.ratio*100).toFixed(6)));
   }
   drafts.set(key,draft);
  }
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
  if(draft.notes.length>2000)throw Error('As observações devem ter até 2.000 caracteres.');
  const input={mode:entryScope==='strategic'?'RATE':draft.mode,numerator:null,denominator:null,percentage:null,notes:entryScope==='strategic'?'':draft.notes.trim()};
  if(entryScope!=='strategic'&&draft.mode==='COUNTS'){
   const rawN=String(draft.numerator).trim(),rawD=String(draft.denominator).trim();
   const numerator=rawN===''?null:Number(rawN),denominator=rawD===''?null:Number(rawD);
   if(!(overflow?Number.isFinite(numerator):Number.isSafeInteger(numerator))||!(overflow?Number.isFinite(denominator):Number.isSafeInteger(denominator))||numerator<0||denominator<0)throw Error(overflow?'Informe numerador e denominador válidos, iguais ou maiores que zero.':'Informe numerador e denominador como contagens inteiras iguais ou maiores que zero.');
   if((!overflow&&numerator>denominator)||(denominator===0&&numerator>0))throw Error('Confira o numerador e o denominador. Não é possível calcular essa proporção com as contagens informadas.');
   return {...input,numerator,denominator};
  }
  const rawPercentage=String(draft.percentage).trim();
  const percentage=/^\d+(?:[.,]\d{1,6})?$/.test(rawPercentage)?Number(rawPercentage.replace(',','.')):null;
  if(!Number.isFinite(percentage)||percentage<0||percentage>(overflow?1e8:100))throw Error(overflow?'Informe um percentual válido igual ou maior que zero.':'Informe um percentual entre 0 e 100, com até seis casas decimais.');
  return {...input,percentage};
 };
 const save=async host=>{
  if(busy||!entry||!canWrite||!current())return;
  capture(host);let input;
  try{input=payload();}catch(error){entryError=error.message;redraw();return;}
  const selection={indicatorId:entry.indicatorId,year:entry.year,month:entry.month},quarter=entry.quarter,draft=draftFor(selection);
  busy=true;entryError='';redraw();
  try{
   const saved=await repository.save({...selection,input,baseVersion:draft.baseVersion});
   if(!current())return;
   if(saved?.indicatorId!==selection.indicatorId||saved.year!==selection.year||saved.month!==selection.month||!Number.isSafeInteger(saved.version)||saved.version<=draft.baseVersion)throw Error('STRATEGIC_SAVE_UNCONFIRMED');
   const rows=years.get(selection.year)||[];
   years.set(selection.year,[...rows.filter(row=>row.indicatorId!==selection.indicatorId||row.month!==selection.month),saved]);
   drafts.delete(entryKey(selection));lastSelection={...selection,...(quarter?{quarter}:{})};entry=null;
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
  quarter(year,q,id){
   const series=this.props(year).seriesById[id]||[];
   const provisional=series.some(row=>Math.ceil(row.month/3)===q&&row.result?.status==='PROVISIONAL');
   const history=Array.from({length:q},(_,i)=>monthlyRates(i+1,series).slice(0,3)).flat();
   return {values:monthlyRates(q,series),provisional,history};
  },
  renderEntry(){
   const indicator=getIndicator(entry.indicatorId),draft=draftFor(entry),legacy=rowFor(entry)?.input?.mode==='COUNTS',step=indicator.id==='strategic-ocupacao-das-agendas'?'any':'1';
   if(entryScope==='strategic'){
    const firstMonth=(entry.quarter-1)*3+1,months=MONTH_NAMES.slice(firstMonth-1,firstMonth+2);
    return `<section class="strategic-entry" data-strategic-data-entry>
     <form data-strategic-entry-form>
      <label class="qm-field">Ano<input value="${entry.year}" readonly aria-label="Ano do registro"></label>
      <label class="qm-field">Mês<select data-strategic-month${busy?' disabled':''}>${months.map((label,index)=>`<option value="${firstMonth+index}"${entry.month===firstMonth+index?' selected':''}>${label}</option>`).join('')}</select></label>
      <label class="qm-field">Valor (%)<input type="text" inputmode="decimal" data-strategic-input="percentage" value="${e(draft.percentage)}"${busy?' disabled':''}></label>
      ${busy||entryError?`<p role="status" class="strategic-entry-status" data-strategic-entry-status>${busy?'Salvando e aguardando confirmação…':e(entryError)}</p>`:''}
      ${entryError?'<button type="button" class="secondary-button" data-strategic-entry-reload>RECARREGAR REGISTRO SEM SALVAR ALTERAÇÕES</button>':''}
      <button type="submit" class="secondary-button strategic-entry-save" data-strategic-save${busy?' disabled':''}>SALVAR E VOLTAR</button>
     </form>
    </section>`;
   }
   return `<section class="strategic-entry" data-strategic-data-entry>
    <p class="strategic-indicator-notice">Informe o percentual de cada mês. O trimestre terá a média mensal dos três percentuais.</p>
    <form data-strategic-entry-form>
     <div class="qm-form-grid"><label class="qm-field">Ano<input value="${entry.year}" readonly aria-label="Ano do registro"></label>
     <label class="qm-field">Mês<select data-strategic-month${busy?' disabled':''}>${MONTH_NAMES.map((label,index)=>`<option value="${index+1}"${entry.month===index+1?' selected':''}>${label}</option>`).join('')}</select></label></div>
     <label class="qm-field">Indicador<select data-strategic-indicator${busy?' disabled':''}>${indicators.map(item=>`<option value="${e(item.id)}"${item.id===indicator.id?' selected':''}>${e(item.title)}${item.pendingDefinition?' — meta a definir':''}</option>`).join('')}</select></label>
     ${pendingNotice(indicator)}
     ${legacy?`<label class="qm-field">Forma de registro<select data-strategic-mode${busy?' disabled':''}><option value="COUNTS"${draft.mode==='COUNTS'?' selected':''}>Contagens registradas</option><option value="RATE"${draft.mode==='RATE'?' selected':''}>Percentual informado</option></select></label>`:''}
     ${draft.mode==='COUNTS'?`<div class="qm-form-grid"><label class="qm-field">Numerador<input type="number" min="0" step="${step}" data-strategic-input="numerator" value="${e(draft.numerator)}"${busy?' disabled':''}></label><label class="qm-field">Denominador<input type="number" min="0" step="${step}" data-strategic-input="denominator" value="${e(draft.denominator)}"${busy?' disabled':''}></label></div>`:`<label class="qm-field">Percentual do mês (%)<input type="text" inputmode="decimal" data-strategic-input="percentage" value="${e(draft.percentage)}"${busy?' disabled':''}></label><p class="strategic-indicator-notice">Exemplo de preenchimento: 87,5. Informe zero somente se o resultado foi 0%.</p>`}
     <label class="qm-field">Observações<textarea data-strategic-input="notes" maxlength="2000" rows="3"${busy?' disabled':''}>${e(draft.notes)}</textarea></label>
     <p role="status" class="strategic-entry-status" data-strategic-entry-status>${busy?'Salvando e aguardando confirmação…':e(entryError)}</p>
     ${entryError?'<button type="button" class="secondary-button" data-strategic-entry-reload>RECARREGAR REGISTRO SEM SALVAR ALTERAÇÕES</button>':''}
     <button type="submit" class="secondary-button strategic-entry-save" data-strategic-save${busy?' disabled':''}>SALVAR E VOLTAR</button>
    </form>
   </section>`;
  },
  bind(host,{year,indicatorId=null,quarter:initialQuarter=null,getQuarter=()=>initialQuarter}){
   lastHost=host;
   if(!entry){
    const button=host.querySelector('[data-strategic-entry]');
    if(button)button.onclick=()=>{
     if(!indicators.length||!canWrite||!current())return;
     if(!getIndicator(indicatorId))indicatorId=null;
     const quarter=getQuarter();
     const selectedQuarter=entryScope==='strategic'?(Number.isInteger(quarter)&&quarter>=1&&quarter<=4?quarter:Math.ceil(Number(localDateKey(now).slice(5,7))/3)):null;
     const firstMonth=selectedQuarter?(selectedQuarter-1)*3+1:1,lastMonth=selectedQuarter?firstMonth+2:12;
     const currentMonth=Number(localDateKey(now).slice(5,7));
     const previousMonth=lastSelection?.year===year&&(entryScope!=='strategic'||lastSelection?.quarter===selectedQuarter)?lastSelection.month:null;
     const month=previousMonth&&previousMonth>=firstMonth&&previousMonth<=lastMonth?previousMonth:currentMonth>=firstMonth&&currentMonth<=lastMonth?currentMonth:firstMonth;
     entry={year,month,indicatorId:indicatorId||lastSelection?.indicatorId||indicators[0].id,...(selectedQuarter?{quarter:selectedQuarter}:{})};
     entryError='';redraw();lastHost?.querySelector('[data-strategic-month]')?.focus();
    };
    const retry=host.querySelector('[data-strategic-reload]');if(retry)retry.onclick=()=>{void load(year,true);};
    void load(year);return;
   }
   const form=host.querySelector('[data-strategic-entry-form]');
   form.oninput=()=>capture(host);
   form.onsubmit=event=>{event.preventDefault();void save(host);};
   const fields=[['[data-strategic-month]','month'],...(entryScope==='rop'?[['[data-strategic-indicator]','indicatorId']]:[])];
   for(const [selector,key] of fields){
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
