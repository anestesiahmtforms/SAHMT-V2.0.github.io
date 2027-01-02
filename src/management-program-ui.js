import {MANAGEMENT_AREA_SEED} from './management-seed.js';
import {attachYearPicker} from './year-picker.js';
import {governanceIcon} from './governance-navigation.js';
import {openAssignmentPicker} from './management-assignment-picker.js';
import {bindProgramReader,bindPriorityCount} from './management-program-reader.js';
import {programSections, programTheme, programAccess, periodKey, deadline, inYear, today, meetingKey, meetingLabel, meetingAreas, dateLabel, statusOf, numberOrNull, combinedRate, rateLabel, safeLink, publicRestricted} from './management-program.js';
import {semesterYear,semiannual,currentHalf,opinionField,annualProgress,sectionProgress,yearPath,deliveryPath,agendaPath,previousDeliveryPath,programYears} from './management-program.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// O atalho continua acessível quando a ficha inteira é desabilitada para consulta.
const expandable=(label,control)=>'<div class="mp-text"><label>'+esc(label)+control+'</label>'+
  '<span role="button" tabindex="0" data-expand aria-haspopup="dialog" aria-label="Ampliar texto" aria-description="'+esc(label)+'" title="Ampliar texto">'+
  '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+
  '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/></svg></span></div>';
function field(name,label,value='',type='text',attr=''){
  const input='<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attr+'>';
  return ['text','url'].includes(type)?expandable(label,input):'<label>'+esc(label)+input+'</label>';
}
const memo=(name,label,value='',attr='')=>expandable(label,'<textarea name="'+name+'" '+attr+'>'+esc(value)+'</textarea>');
const button=(action,label)=>'<button type="button" class="secondary-button" data-program="'+action+'">'+label+'</button>';
const suggestion=(action,text,label)=>'<div class="mp-suggestion"><p>'+esc(text)+'</p>'+button(action,label)+button('dismiss','Dispensar sugestão')+'</div>';
const priorityField=(value,i)=>memo(i?'extraPriorities':'priority','Prioridade '+(i+1),value,'rows="5" data-limit="20000"');
function priorityFields(annual,write){
  const items=[annual.priority||'',...(annual.extraPriorities||[])];
  return '<h4>Prioridades da gestão</h4><div data-priorities>'+items.map(priorityField).join('')+'</div>'+
    (write?'<button type="button" data-add-priority>Adicionar Prioridade '+(items.length+1)+'</button>'+
    '<small>Para retirar uma prioridade, apague o texto e salve. Os itens serão renumerados.</small>':'');
}
const form=(key,inner,enabled)=>'<form data-edit="'+key+'"><fieldset '+(enabled?'':'disabled')+'>'+inner+(enabled?'<button class="primary-button">Salvar</button>':'')+'</fieldset></form>';
const line=(name,value)=>'<p><b>'+esc(name)+'</b> '+esc(value||'—')+'</p>';
function selectPeriod({year},half) {
  const options=programYears().map(y=>'<option value="'+y+'"'+(year===y?' selected':'')+'>'+y+'</option>').join('');
  return '<div class="mp-period"><label>Exercício<select name="year">'+options+'</select></label>'+
    (half?'<label>Semestre<select name="half"><option value="1" '+(half===1?'selected':'')+'>1º · Janeiro a junho</option><option value="2" '+(half===2?'selected':'')+'>2º · Julho a dezembro</option></select></label>':'<span>Ciclo anual · Janeiro a dezembro</span>')+'</div>';
}
const nameFor=(uid,user)=>uid===user.uid?(user.displayName||uid):uid;
const personName=(area,uid,user)=>uid===user.uid?user.displayName:area.programNames?.[uid]!==uid?area.programNames?.[uid]:'';
const managers=(area,user)=>(area.managerUids||[]).map(uid=>personName(area,uid,user)||'Gestor vinculado').join(', ')||'Sem gestor vinculado';
const statusTag=state=>{
  const color=state==='Em atraso'?'late':state==='Em andamento'?'running':
    state==='Planejado'?'planned':/^(Sem |Não iniciado|Data proposta)/.test(state)?'empty':
    ['Em planejamento','Parcial','Agendada'].includes(state)?'started':'done';
  return '<small class="mp-status mp-status--'+color+'">'+esc(state)+'</small>';
};
const cohortLabel=rows=>rows.map(a=>esc(a.name)).join(' · ');
function indicatorChart(annual,row,internal=false) {
  const rate=combinedRate([row],annual.indicator);
  if(!Number.isFinite(rate))return line(annual.indicator,'Sem dados');
  const label=rateLabel(rate);
  const low=Math.min(0,Math.floor(rate/10)*10);
  const high=Math.max(100,Math.ceil(rate/10)*10);
  const position=value=>100*(value-low)/(high-low);
  const zero=position(0);
  const end=position(rate);
  const target=internal?annual.target?.trim():'';
  const match=target?.match(/^(?:[≥≤<>]=?\s*)?(\d+(?:[.,]\d+)?)\s*%$/);
  const goal=match?Number(match[1].replace(',','.')):null;
  const marker=goal!==null&&goal<=high?
    '<span class="mp-chart-goal" style="left:'+position(goal)+'%"></span>':'';
  return '<figure class="mp-chart"><figcaption><strong>'+esc(annual.indicator)+'</strong><b>'+esc(label)+'</b></figcaption>'+
    '<div class="mp-chart-axis" aria-hidden="true"><div class="mp-chart-fill" style="left:'+Math.min(zero,end)+'%;width:'+Math.abs(end-zero)+'%"></div>'+marker+'</div>'+
    '<div class="mp-chart-scale"><span>'+rateLabel(low)+'</span>'+
    (target?'<span>Meta '+esc(target)+'</span>':'')+'<span>'+rateLabel(high)+'</span></div></figure>';
}
function publishedSummary(area,row,annual) {
  const restricted=publicRestricted(area.id);
  const allowed=row.share===true&&!restricted;
  return line('Situação',annualProgress(annual,row))+
    line('Ação',allowed?row.title:row.publicTitle|| (row.title?'Ação registrada na ficha restrita':'Ação ainda não cadastrada'))+
    line('Resultado',allowed?row.result:row.publicResult|| (row.result?'Resultado registrado na ficha restrita':'Sem resultado registrado'))+
    (allowed&&annual.indicator?indicatorChart(annual,row):'')+
    (row.decision?line('Decisão necessária',allowed?row.decision:(row.publicDecision||'Aguardando decisão da Coordenação')):'');
}
function showPrint(html){
  const frame=document.createElement('iframe');
  frame.className='mp-print-frame';frame.title='Impressão do relatório de gestão';
  frame.onload=()=>{
    const win=frame.contentWindow,body=win.document.body;
    const pageHeight=980;
    if(body.scrollHeight>pageHeight)body.style.zoom=String(pageHeight/body.scrollHeight);
    win.addEventListener('afterprint',()=>frame.remove(),{once:true});
    win.focus();win.print();
  };
  const chartStyles=`
    .mp-chart{margin:12pt 0;print-color-adjust:exact}
    .mp-chart figcaption,.mp-chart-scale{display:flex;justify-content:space-between;gap:10pt}
    .mp-chart-axis{position:relative;margin:5pt 0;background:#dce7ee;height:10pt}
    .mp-chart-fill{position:absolute;height:100%;background:#167361}
    .mp-chart-scale{font-size:10pt}
  `;
  frame.srcdoc='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório de Gestão</title><style>@page{size:A4;margin:16mm}body{margin:0;font:12pt system-ui;color:#193447}article{break-inside:avoid}p{white-space:pre-line;overflow-wrap:anywhere}'+chartStyles+'</style><body>'+html+'</body></html>';
  document.body.append(frame);
}
export function mountProgram(root,{area,profile,user,store,period,current,can,openLegacy,onPeriod,saveAssignments,assignedOnly=false}) {
  let section='',epoch=0,closed=false,busy=false,legacyAvailable=false,legacyStatus='';
  let annual={},row={},meeting={},previous={},message='';
  const access=()=>programAccess(area,profile,user.uid,assignedOnly);
  const theme=programTheme(area.id);
  const active=()=>!closed&&current()&&root.isConnected;
  const valid=n=>active()&&epoch===n;
  const reviewer=()=>area.id==='area-gestao-da-qualidade'&&area.active===true&&area.managerUids?.includes(user.uid);
  let subject=area.id;
  const assessing=()=>section==='assessment'&&reviewer();
  const assessedName=()=>assessing()?MANAGEMENT_AREA_SEED.find(a=>a.id===subject)?.name:area.name;
  const year=()=>yearPath(assessing()?subject:area.id,period.year);
  let half=period.half||currentHalf(),evaluator='';
  const targetId=()=>assessing()?subject:area.id;
  const twice=()=>semiannual(targetId(),period.year);
  const fieldKey=()=>opinionField(targetId(),period.year,half);
  const first=()=>twice()&&half===1;
  const due=()=>deadline(period.year,half);
  const delivery=()=>deliveryPath(area.id,periodKey(period.year,half));
  const reviewLabel=()=> 'Responsável pelo parecer: Gestor da Qualidade'+(evaluator?' · '+evaluator:'');
  async function evaluatorName(){
    if(section!=='assessment')return '';
    try{
      const own=area.id==='area-gestao-da-qualidade';
      if(!own&&!can('usersManage'))return '';
      const info=own?area:await store.read('managementAreas/area-gestao-da-qualidade');
      if(!info.active)return '';
      const ids=info.managerUids||[],programNames=await store.resolveNames?.(ids,can('usersManage'));
      return ids.map(id=>personName({programNames},id,user)).filter(Boolean).join(', ');
    }catch{return '';}
  }
  const agenda=()=>agendaPath(meetingKey(area.id,period.year));
  const dateBounds=(start='01-01')=> 'min="'+period.year+'-'+start+'" max="'+period.year+'-12-31"';
  const ownerDefault=()=>area.managerUids?.length?personName(area,area.managerUids.includes(user.uid)?user.uid:area.managerUids[0],user)||'':'';
  const documents=area.id==='area-gestao-de-documentos';
  const label=(id,title)=>documents&&id==='routine'?'ATIVIDADES':title;
  const sectionTitle=()=>label(section,programSections.find(s=>s[0]===section)?.[1]);
  const safeReport=()=>'<h2>'+esc(area.name)+'</h2><p>Relatório '+(twice()?half+'º semestre':'anual')+' · '+period.year+'</p><article>'+
    (row.status==='Concluída'?'':'<p>Parcial até '+dateLabel(today())+'</p>')+publishedSummary(area,row,annual)+'</article>';
  function previousRecord(){
    if(!Object.keys(previous).length)return '';
    const fields=[['Ação',previous.title],['Responsável',previous.owner],['Prazo',dateLabel(previous.due)],
      ['Situação',previous.status],['Resultado',previous.result],['Decisão',previous.decision],['Risco',previous.risk],
      ['Evidência',previous.evidence],['Indicador',previous.measuredFor],['Numerador',previous.num],['Denominador',previous.den],
      ['Exceção da ação',previous.actionException],['Exceção do indicador',previous.indicatorException],
      ['Parcial',previous.quarterResult],['Indicador parcial',previous.quarterFor],['Numerador parcial',previous.quarterNum],
      ['Denominador parcial',previous.quarterDen],['Ata',dateLabel(previous.minuteDate)],['Decisão da ata',previous.minuteDecision],
      ['Responsável pela decisão',previous.minuteOwner]];
    return '<details><summary>Ficha anterior de janeiro a junho · Somente leitura</summary>'+
      fields.filter(([,v])=>v||v===0).map(([label,v])=>line(label,String(v))).join('')+'</details>';
  }
  function actionForm() {
    const complete=row.status==='Concluída',indicator=annual.indicator;
    const base=line('Periodicidade',twice()?'Semestral':'Anual')+field('title','O que vamos melhorar?',row.title,'text','maxlength="240" required')+
      (!row.title&&access().write?suggestion('suggest',theme[1],'Usar sugestão da área'):'')+
      field('owner','Quem responde?',row.owner||ownerDefault(),'text','maxlength="160" required')+
      field('due','Até quando?',row.due||due(),'date','min="'+period.year+(twice()&&!first()?'-07-01':'-01-01')+'" max="'+due()+'" required')+
      '<label>Situação<select name="status">'+['Planejada','Em andamento','Concluída'].map(s=>'<option '+(s===row.status?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      memo('result','Qual foi o resultado?',row.result,'maxlength="1800" '+(complete?'required':''))+
      '<details '+(row.decision||row.evidence?'open':'')+'><summary>Decisão e evidência (opcionais)</summary>'+
      memo('decision','Há alguma decisão necessária?',row.decision,'maxlength="600"')+
      field('evidence','Link da evidência',row.evidence,'url','maxlength="800"')+'</details>'+
      (indicator?measurement(indicator,row.measuredFor===indicator?row.num:null,row.measuredFor===indicator?row.den:null):'')+
      (!publicRestricted(area.id)?'<label class="mp-check"><input type="checkbox" name="share" '+(row.share?'checked':'')+'>Revisei a ação, o resultado, a decisão e o indicador para apresentação geral, sem informações restritas.</label>':
        '<details><summary>Resumo autorizado para apresentação geral</summary><p>Use apenas informações agregadas que podem ser divulgadas. Os campos internos e valores financeiros ficam restritos.</p>'+
        field('publicTitle','Ação para apresentação',row.publicTitle,'text','maxlength="240"')+
        memo('publicResult','Resultado para apresentação',row.publicResult,'maxlength="700"')+
        field('publicDecision','Decisão para apresentação',row.publicDecision,'text','maxlength="240"')+'</details>');
    return form('action',base,access().write&&!complete)+(complete?line('Concluída por',nameFor(row.completedBy,user))+
      line('Data de conclusão',dateLabel((row.completedAt?.toDate?.()||row.completedAt)?.toLocaleDateString?.('sv-SE',{timeZone:'America/Sao_Paulo'}))):'');
  }
  function measurement(indicator,num,den) {
    return '<div><b>'+esc(indicator)+'</b>'+field('num','Numerador',num,'number','step="any"')+field('den','Denominador',den,'number','step="any" min="0"')+'</div>';
  }
  function exceptions(){
    const edit=access().coord && row.status!=='Concluída';
    if(!edit&&!row.actionException&&!row.indicatorException)return '';
    return '<details><summary>Exceção trimestral</summary>'+form('exception',memo('actionException','Justificativa da Coordenação para a ação',row.actionException,'maxlength="400"')+
      (annual.indicator?memo('indicatorException','Justificativa da Coordenação para o indicador',row.indicatorException,'maxlength="400"'):''),edit)+'</details>';
  }
  function quarter(){
    if(!row.actionException&&!(annual.indicator&&row.indicatorException))return '';
    return '<h4>Acompanhamento trimestral autorizado</h4>'+form('quarter',(row.actionException?memo('quarterResult','Resultado parcial da ação',row.quarterResult,'maxlength="1200"'):'')+
      (row.indicatorException&&annual.indicator?measurement(annual.indicator,row.quarterFor===annual.indicator?row.quarterNum:null,row.quarterFor===annual.indicator?row.quarterDen:null):''),access().write&&row.status!=='Concluída')+
      '<p>Atualize a parcial a cada trimestre. Registre o resultado do período na ficha da ação.</p>';
  }
  const sectionTag=id=>statusTag(sectionProgress(id,area,id==='assessment'?{...annual,opinion:annual[fieldKey()]}:annual,row,meeting));
  function body(){
    const write=access().write,coord=access().coord;
    switch(section){
      case 'identity':return (can('admin')?
        form('purpose',memo('description','Finalidades da gestão',area.description||theme[0],'rows="14" data-limit="20000" required'),true):
        '<h4>Finalidades da gestão</h4><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(area.description||theme[0])+'</p>')+line('Gestor',managers(area,user))+line('Integrantes',(area.memberUids||[]).map(id=>personName(area,id,user)||'Integrante vinculado').join(', ')||'Sem integrantes vinculados')+
        (can('managementManage')&&can('usersManage')?button('managers','Cadastrar gestores')+button('members','Editar integrantes'):
        can('managementManage')?'<details><summary>Editar vínculos da área</summary>'+form('assign',memo('managerUids','UIDs dos gestores',(area.managerUids||[]).join('\n'))+memo('memberUids','UIDs dos integrantes',(area.memberUids||[]).join('\n')),true)+'</details>':'');
      case 'annual':return form('annual',priorityFields(annual,write),write)+
        '<p data-notice role="status"></p>'+
        line(twice()?'Resumo semestral':'Resumo anual',annualProgress(annual,row))+line(twice()?'Ação semestral':'Ação anual',row.title?row.title+' · '+statusOf(row):'Ação ainda não cadastrada')+previousRecord();
      case 'action':return (area.id==='area-gestao-operacional'&&area.managerUids?.includes(user.uid)?
        '<details class="mp-month"><summary>Painel semestral · Atrasos da Anestesia e gráficos da Enfermagem</summary><div data-monthly></div></details>':'')+(!row.title&&write?'<p class="mp-tip">Defina a melhoria, o responsável e o prazo. Para concluir, selecione “Concluída” e registre o resultado.</p>':'')+actionForm()+exceptions()+quarter();
      case 'routine':return line(twice()?'Entrega semestral':'Entrega anual',dateLabel(row.due||due()))+
        (row.actionException||row.indicatorException?line('Acompanhamento trimestral',twice()?(first()?'Março e junho.':'Setembro e dezembro.'):'Março, junho e setembro. Encerramento em dezembro.'):'')+
        line('Reunião conjunta',meetingLabel(area.id,period.year,meeting))+
        (legacyAvailable?button('legacy',documents?'DOCUMENTOS E TREINAMENTOS':'Atividades e conteúdo preexistente'):can('admin')?
          (legacyStatus==='empty'?'<p>Nenhuma atividade anterior encontrada.</p>':
          legacyStatus==='loading'?'<p>Consultando atividades…</p>':button('checkLegacy',legacyStatus==='failed'?'Falha ao consultar. Tentar novamente':'Consultar atividades anteriores')):'');
      case 'indicator':return form('indicator',field('indicator','Indicador anual opcional',annual.indicator,'text','maxlength="160"')+(!annual.indicator&&write?suggestion('suggestIndicator',theme[2],'Usar sugestão de indicador'):'')+
        line('Atualização do indicador','Anual · dezembro')+
        field('target','Meta validada (opcional)',annual.target,'text','maxlength="120"')+field('source','Link da fonte autorizada (opcional)',annual.source,'url','maxlength="800"'),write)+
        (annual.source?'<a href="'+esc(safeLink(annual.source))+'" target="_blank" rel="noopener noreferrer">Consultar fonte autorizada</a>':'')+
        (annual.indicator?indicatorChart(annual,row,true)+button('action','Abrir ficha para registrar o resultado') :'');
      case 'risk':return !row.title&&write?'<p>Planeje a ação do período para registrar riscos e melhorias.</p>'+button('action','Planejar ação'):
        form('risk',memo('risk','Observação vinculada à ação',row.risk,'maxlength="1000"'),write&&!!row.title&&row.status!=='Concluída');
      case 'documents':return row.evidence?'<a href="'+esc(safeLink(row.evidence))+'" target="_blank" rel="noopener noreferrer">Abrir evidência registrada</a>':
        '<p>Nenhuma evidência vinculada à ficha.</p>'+(write&&row.status!=='Concluída'?button('evidence','Adicionar link na ficha'):'');
      case 'meeting':return line('Encontro conjunto',meetingLabel(area.id,period.year,meeting))+'<p>'+cohortLabel(meetingAreas(area.id))+'</p><p>60 minutos · 10 por área e 20 para discussão e decisões.</p>'+
        (coord?form('agenda',field('date','Data do encontro anual (julho a dezembro)',meeting.date,'date',dateBounds('07-01')+' required'),true):'')+
        form('minutes',field('minuteDate','Data da ata',row.minuteDate,'date',dateBounds())+memo('minuteDecision','Decisão',row.minuteDecision,'maxlength="800"')+field('minuteOwner','Responsável pela decisão',row.minuteOwner,'text','maxlength="160"'),write);
      case 'report':return '<div class="mp-report">'+safeReport()+'</div>'+button('present','APRESENTAR')+button('print','IMPRIMIR / PDF');
      case 'present':return '<div class="mp-report mp-slide">'+safeReport()+'</div>';
      case 'assessment':{
        const selector=reviewer()?'<label>Grupo avaliado<select name="assessmentArea">'+MANAGEMENT_AREA_SEED.map(a=>
          '<option value="'+esc(a.id)+'" '+(a.id===subject?'selected':'')+'>'+esc(a.name)+'</option>').join('')+'</select></label>':
          '<p>O gestor da Qualidade registra este parecer em Gestão da Qualidade → Avaliação da Gestão.</p>';
        return selector+(assessing()&&subject==='area-gestao-operacional'?'<details class="mp-month"><summary>Escala e parecer operacional do período</summary><div data-monthly></div></details>':'')+form('assessment',memo('opinion',twice()?'Parecer do '+half+'º semestre · '+period.year:'Parecer anual do gestor da Qualidade',annual[fieldKey()],'maxlength="1500"'),reviewer());
      }
      default:return '<nav class="mp-grid">'+programSections.map(([id,title,bg,ink,icon])=>'<button type="button" data-program="'+id+'" style="--mp-bg:'+bg+';--mp-ink:'+ink+'">'+governanceIcon(icon)+'<span>'+label(id,title)+sectionTag(id)+'</span></button>').join('')+'</nav>'+
        (legacyAvailable?button('legacy',documents?'DOCUMENTOS E TREINAMENTOS':'CONTEÚDO PREEXISTENTE'):'');
    }
  }
  function overview(){
    const done=row.status==='Concluída',write=access().write;
    const title=done?'Entrega concluída':!row.title?(twice()?'Ação do semestre':'Ação do ano'):statusOf(row)==='Em atraso'?'Prazo vencido':twice()?'Entrega semestral':'Entrega anual';
    const action=!write?'Consultar ficha':row.title?'Atualizar ação':'Planejar ação';
    return '<section class="mp-overview"><div><strong>'+title+'</strong>'+statusTag(annualProgress(annual,row))+'</div>'+
      '<p>'+esc(managers(area,user))+'</p><p>'+(done?'':(row.due?'Prazo':'Prazo sugerido')+' · '+dateLabel(row.due||due())+'<br>')+
      'Apresentação · '+esc(meetingLabel(area.id,period.year,meeting))+'</p>'+
      '<div class="mp-next">'+(!done?button('start',action):'')+(row.title?button('summary','Ver apresentação'):'')+'</div></section>';
  }
  function render(){
    if(!active())return;
    if(documents&&section==='routine'){
      root.innerHTML='<div class="mp mp-activities"><section aria-labelledby="mp-activities-title"><h3 id="mp-activities-title">ATIVIDADES</h3>'+body()+'</section></div>';
      return;
    }
    const presenting=section==='present';
    root.innerHTML='<div class="mp">'+(!presenting?selectPeriod(period,twice()?half:null)+
      (!section?'<details class="mp-summary"><summary>'+(twice()?'Resumo semestral':'Resumo anual')+' · '+statusTag(annualProgress(annual,row))+'</summary>'+overview()+'</details>':'<p class="mp-meta">'+esc(section==='assessment'?reviewLabel():managers(area,user))+' · '+sectionTag(section)+'</p>'):'')+
      (sectionTitle()?'<h3>'+sectionTitle()+'</h3>':'')+body()+(section==='annual'?'':'<p data-notice role="status">'+esc(message)+'</p>')+(!presenting?button('refresh','Atualizar'):'')+'</div>';
    attachYearPicker(root.querySelector('.mp-period select[name="year"]'));
    root.querySelectorAll('textarea[data-limit]').forEach(bindPriorityCount);
    const add=root.querySelector('[data-add-priority]');
    if(add)add.onclick=()=>{
      const list=root.querySelector('[data-priorities]');
      const fields=[...list.querySelectorAll('textarea')];
      const blank=fields.find(f=>!f.value.trim());
      if(blank){blank.focus();root.querySelector('[data-notice]').textContent='Preencha a prioridade em branco antes de adicionar outra.';return;}
      if(fields.length>=1001)return;
      list.insertAdjacentHTML('beforeend',priorityField('',fields.length));
      const field=list.lastElementChild.querySelector('textarea');
      bindPriorityCount(field);
      add.textContent='Adicionar Prioridade '+(fields.length+2);
      field.focus();
    };
    const monthly=root.querySelector('.mp-month');
    if(monthly)monthly.addEventListener('toggle',async()=>{
      if(!monthly.open||monthly.dataset.ready)return;
      const host=monthly.querySelector('[data-monthly]');
      monthly.dataset.ready='true';
      const here=()=>active()&&host.isConnected&&area.managerUids?.includes(user.uid);
      try{
        const {mountOperationalMonth}=await import('./operational-month-ui.js');
        if(here())mountOperationalMonth(host,{store,user,current:here,signal:listeners.signal,lazy:true,reviewPeriod:assessing()?period.year+'-S'+(twice()?half:2):null});
      }catch{if(here()){delete monthly.dataset.ready;host.textContent='Feche e reabra para tentar novamente.';}}
    });
  }
  async function load(refresh=false){
    const n=++epoch; message='';
    root.innerHTML='<p role="status">Carregando ficha…</p>';
    try{
      const includeYear=['','annual','indicator','action','assessment','report','present'].includes(section);
      if(assessing()){
        if(refresh){
          await store.loadAreas([area],true);
          if(!valid(n))return;
          if(!reviewer())throw Error('Acesso indisponível.');
          store.refresh([year()]);
        }
        const [result,name]=await Promise.all([store.read(year()),evaluatorName()]);
        if(!valid(n))return;
        annual=result;evaluator=name;render();return;
      }
      const paths=[includeYear&&year(),delivery(),agenda(),section==='annual'&&!twice()&&previousDeliveryPath(area.id,period.year)];
      if(refresh){
        await store.loadAreas([area],true);
        if(!valid(n))return;
        if(!area.active||!access().read)throw Error('Acesso indisponível para esta área.');
        store.refresh(paths.filter(Boolean));
      }
      const rows=await Promise.all([...paths.map(path=>path?store.read(path):{}),
        store.resolveNames?.([...(area.managerUids||[]),...(section==='identity'?area.memberUids||[]:[])],can('usersManage')),evaluatorName()]);
      if(!valid(n))return;
      [annual,row,meeting,previous]=rows;area.programNames=rows[4];evaluator=rows[5];render();
    }catch(e){
      if(valid(n)&&assessing()&&subject!==area.id){
        subject=area.id;await load();
        const notice=active()&&assessing()&&root.querySelector('[data-notice]');
        if(notice)notice.textContent='Grupo indisponível. Voltamos à Gestão da Qualidade.';
        return;
      }
      if(valid(n))root.innerHTML='<p role="status">Não foi possível abrir a ficha. '+esc(e.message)+'</p>'+button('refresh','Tentar novamente')+(legacyAvailable?button('legacy',documents?'DOCUMENTOS E TREINAMENTOS':'CONTEÚDO PREEXISTENTE'):'');}
  }
  async function checkLegacy() {
    if(section!=='routine'||!can('admin')||legacyStatus==='loading')return;
    legacyStatus='loading';render();
    const visible=()=>active()&&section==='routine';
    try{
      const available=await store.hasActivities(area,can,visible);
      legacyAvailable=available;legacyStatus=visible()&&!available?'empty':'';
    }catch{legacyStatus='failed';}
    if(active()&&(!section||section==='routine')&&root.querySelector('.mp'))render();
  }
  let previousSection='';
  function priorityChanged(){
    return section==='annual'&&[...root.querySelectorAll('[data-priorities] textarea')].some(f=>f.value!==f.defaultValue);
  }
  function mayLeavePriority(){
    const purpose=root.querySelector('[data-edit="purpose"] textarea');
    if(purpose&&purpose.value!==purpose.defaultValue)return window.confirm('Descartar as alterações das finalidades da gestão?');
    const opinion=section==='assessment'?root.querySelector('textarea[name="opinion"]'):root.querySelector('[data-semester] textarea');
    if(opinion&&opinion.value!==opinion.defaultValue)return window.confirm('Descartar as alterações do parecer?');
    return !priorityChanged()||window.confirm('A prioridade de '+period.year+' tem alterações não salvas. Descartar essas alterações?');
  }
  function back(){
    if(closeReader()||busy||!mayLeavePriority())return true;
    const summary=root.querySelector('.mp-summary[open]');
    if(!section&&summary){summary.open=false;return true;}
    if(!section)return false;
    section=previousSection;previousSection='';message='';void load();return true;
  }
  function click(e){
    const cmd=e.target.closest('[data-program]')?.dataset.program;
    if(!active()||busy||!cmd)return;
    if(cmd==='managers'||cmd==='members'){
      const current=()=>active()&&section==='identity'&&can('managementManage')&&can('usersManage');
      if(current())openAssignmentPicker(root,{areas:[area],store,current,members:cmd==='members',
        allowed:a=>a.active&&access().read,save:(_,values)=>saveAssignments(values),changed:()=>void load()});
      return;
    }
    if(cmd==='legacy'&&legacyAvailable){openLegacy();return;}
    if(cmd==='dismiss'){e.target.closest('.mp-suggestion')?.remove();return;}
    if(cmd==='checkLegacy'){void checkLegacy();return;}
    if(cmd==='refresh'){if(mayLeavePriority())void load(true);return;}
    if(cmd==='print'){showPrint(safeReport());return;}
    if(['suggest','suggestIndicator'].includes(cmd)){
      const f=e.target.closest('form').elements;
      if(cmd==='suggestIndicator')f.indicator.value=theme[2];
      else f.title.value=theme[1];
      e.target.closest('form').querySelector('.mp-suggestion')?.remove();
      return;
    }
    if(cmd==='assessment')subject=area.id;
    previousSection=section;section=({start:'action',summary:'present',evidence:'action'})[cmd]||cmd;
    void load().then(()=>{
      if(!active()||section!=='action'||cmd!=='evidence')return;
      const link=root.querySelector('[name="evidence"]');
      if(link){link.closest('details').open=true;link.focus();}
    });
  }
  function change(e){
    if(!active())return;
    if(busy){
      if(e.target.name==='half')e.target.value=String(half);
      if(e.target.name==='assessmentArea')e.target.value=subject;
      if(e.target.name==='year')e.target.value=String(period.year);
      return;
    }
    if(e.target.name==='half'&&twice()){
      const dirty=[...root.querySelectorAll('form[data-edit] input,form[data-edit] textarea')].some(f=>f.type==='checkbox'?f.checked!==f.defaultChecked:f.value!==f.defaultValue);
      if(dirty&&!window.confirm('Descartar as alterações deste semestre?')){e.target.value=String(half);return;}
      half=e.target.value==='1'?1:2;period.half=half;onPeriod(period);void load();return;
    }
    if(e.target.name==='assessmentArea'&&assessing()){
      if(!mayLeavePriority()||!MANAGEMENT_AREA_SEED.some(a=>a.id===e.target.value)){e.target.value=subject;return;}
      subject=e.target.value;void load();return;
    }
    if(e.target.name==='status'){e.target.form.elements.result.required=e.target.value==='Concluída';return;}
    if(e.target.name!=='year'||!e.target.closest('.mp-period')||!programYears().includes(Number(e.target.value)))return;
    if(!mayLeavePriority()){e.target.value=String(period.year);return;}
    period.year=Number(e.target.value);
    onPeriod(period);void load();
  }
  async function submit(e){
    const formEl=e.target.closest('form[data-edit]');if(!formEl)return;
    e.preventDefault();if(!active()||busy)return;
    const n=epoch,values=Object.fromEntries(new FormData(formEl));
    for(const key of Object.keys(values))values[key]=values[key].trim();
    const kind=formEl.dataset.edit;let path=delivery(),before=row,changes=values;
    try{
      if(kind==='purpose'){
        if(section!=='identity'||!can('admin'))throw Error('Edição restrita ao administrador.');
        if(!values.description||values.description.length>20000)throw Error('Informe as finalidades em até 20.000 caracteres.');
        path='managementAreas/'+area.id;before=area;changes={description:values.description};
      }else if(kind==='action'){
        if(twice()&&(values.due>due()||!first()&&values.due<period.year+'-07-01'))throw Error('Escolha um prazo dentro do semestre selecionado.');
        if(!values.title||!values.owner||!inYear(values.due,period.year)||(values.status==='Concluída'&&!values.result))throw Error('Confira a ação, o responsável, o prazo e o resultado da conclusão.');
        changes={...values,evidence:safeLink(values.evidence),share:values.share==='on'&&!publicRestricted(area.id)};
        if(annual.indicator)Object.assign(changes,{measuredFor:annual.indicator,num:numberOrNull(values.num),den:numberOrNull(values.den)});
      }else if(kind==='quarter'){
        changes={};
        if(row.actionException)changes.quarterResult=values.quarterResult;
        if(row.indicatorException&&annual.indicator)Object.assign(changes,{quarterFor:annual.indicator,quarterNum:numberOrNull(values.num),quarterDen:numberOrNull(values.den)});
      }else if(['annual','indicator','assessment'].includes(kind)){
        if(kind==='assessment'){
          if(!assessing())return;
          changes={[fieldKey()]:values.opinion};
        }
        path=year();before=annual;
        if(kind==='annual'){
          const fields=[...formEl.querySelectorAll('[data-priorities] textarea')];
          const items=fields.map(f=>f.value.trim()).filter(Boolean);
          if(items.some(v=>v.length>20000))throw Error('Reduza cada prioridade para até 20.000 caracteres.');
          const [priority='',...extraPriorities]=items;
          if(extraPriorities.join('').length>250000)throw Error('As prioridades adicionais excedem 250.000 caracteres.');
          changes={priority};
          if(JSON.stringify(extraPriorities)!==JSON.stringify(annual.extraPriorities||[]))changes.extraPriorities=extraPriorities;
          if(priority===(annual.priority||'')&&!changes.extraPriorities){
            fields.forEach(f=>{f.value=f.defaultValue;f.dispatchEvent(new Event('input'));});
            root.querySelector('[data-notice]').textContent='Nenhuma alteração para salvar.';
            return;
          }
          root.querySelector('[data-notice]').textContent='Salvando prioridade de '+period.year+'…';
        }
        if(kind==='indicator'){
          changes.source=safeLink(values.source);
          if(!values.indicator&&(values.target||values.source))throw Error('Informe o indicador para vincular a meta ou a fonte.');
          if(values.indicator)changes.frequency='YEARLY';
        }
      }else if(kind==='agenda'){
        if(!inYear(values.date,period.year)||values.date<period.year+'-07-01')throw Error('Escolha uma data entre julho e dezembro do exercício.');
        path=agenda();before=meeting;
      }else if(kind==='minutes'&&(!inYear(values.minuteDate,period.year)||!values.minuteDecision||!values.minuteOwner))throw Error('Informe data, decisão e responsável pela ata.');
      busy=true;formEl.querySelector('fieldset').disabled=true;
      if(kind==='assign')Object.assign(area,await saveAssignments(values));
      else if(kind==='purpose')Object.assign(area,await store.save(path,before,changes));
      else await store.save(path,before,changes);
      if(valid(n)){
        await load();
        if(active()&&root.querySelector('[data-notice]'))root.querySelector('[data-notice]').textContent=
          kind==='annual'?'Prioridade de '+period.year+' salva.':'Salvo.';
      }
    }catch(e){
      if(valid(n)){
        formEl.querySelector('fieldset').disabled=false;
        const reason=e.code==='permission-denied'?'Confira se você tem permissão para editar esta área.':
          e.code==='unavailable'?'Confira a conexão e tente novamente.':e.message;
        root.querySelector('[data-notice]').textContent=(kind==='annual'?'Prioridade não salva. O texto continua no campo. ':'')+reason;
      }
    }
    finally{busy=false;}
  }
  const listeners=new AbortController(),opts={signal:listeners.signal};
  const closeReader=bindProgramReader(root,{...opts,available:()=>active()&&!busy,context:()=>assessedName()+' · '+period.year+(twice()?' · '+half+'º semestre':'')});
  root.addEventListener('input',e=>{
    if(active()&&e.target.matches('[data-priorities] textarea'))root.querySelector('[data-notice]').textContent=priorityChanged()?'Alterações ainda não salvas.':'';
  },opts);
  root.addEventListener('click',click,opts);root.addEventListener('change',change,opts);root.addEventListener('submit',submit,opts);
  legacyAvailable=documents||area.id==='area-gestao-de-pessoas'||(can('admin')&&['area-coordenacao-clinica','area-gestao-de-equipamentos'].includes(area.id));
  void load();
  return Object.assign(()=>{closed=true;epoch++;listeners.abort();},{goBack:back});
}

export function mountProgramBoard(host,{areas,readable,user,store,open,period,current,mayConsultNames,saveAssignments}) {
  let epoch=0,filter='all';
  period.half??=currentHalf();
  const controls=()=>selectPeriod(period,semesterYear(period.year)?period.half:null);
  const filters={all:'Todas',unassigned:'Sem gestor',unplanned:'Não iniciado',planning:'Em planejamento',planned:'Planejado',running:'Em andamento',late:'Em atraso',decision:'Decisão pendente',done:'Concluído'};
  host.innerHTML='<details class="mp-board"><summary>Painel geral de Governança</summary>'+controls()+'<div data-board></div></details>';
  attachYearPicker(host.querySelector('.mp-period select[name="year"]'));
  const panel=host.firstElementChild,out=host.querySelector('[data-board]');
  function filterRows(){
    for(const option of out.querySelectorAll('[data-filter]'))option.setAttribute('aria-pressed',String(option.dataset.filter===filter));
    let visible=0;
    for(const row of out.querySelectorAll('tbody tr')){
      row.hidden=filter!=='all'&&!row.dataset.tags?.split(' ').includes(filter);
      if(!row.hidden)visible++;
    }
    out.querySelector('[data-empty]').hidden=visible!==0;
  }
  if(saveAssignments&&mayConsultNames){
    const launch=document.createElement('button');
    launch.className='secondary-button mp-assign-launch';launch.type='button';launch.textContent='Cadastrar gestores';
    launch.onclick=()=>openAssignmentPicker(host,{areas,store,current,allowed:readable,save:saveAssignments,changed:()=>void show()});
    host.prepend(launch);
  }
  async function show(refresh=false){
    const n=++epoch;
    if(!panel.open||!current())return;
    const {year,half}=period;
    const keyForArea=periodKey(year,half);
    const summaryTitle=semesterYear(year)?'Resumo do '+half+'º semestre':'Resumo anual';
    out.textContent='Carregando entregas…';
    try{
      await store.loadAreas(areas,refresh===true);
      if(n!==epoch||!current()||!panel.open)return;
      if(refresh===true)store.refresh(areas.flatMap(a=>[yearPath(a.id,year),deliveryPath(a.id,keyForArea),agendaPath(meetingKey(a.id,year))]));
    }catch{
      if(n===epoch&&current()&&panel.open)out.innerHTML='<p>Consulta indisponível.</p>'+button('refresh','Atualizar painel');
      return;
    }
    const rows=await Promise.all(areas.map(async a=>{
      if(!readable(a))return '<tr><th>'+esc(a.name)+'</th><td colspan="4">Acesso restrito</td></tr>';
      try{
        const [plan,r,m,names]=await Promise.all([store.read(yearPath(a.id,year)),store.read(deliveryPath(a.id,keyForArea)),store.read(agendaPath(meetingKey(a.id,year))),store.resolveNames?.(a.managerUids,mayConsultNames)]);
        a.programNames=names;
        const progress=annualProgress(plan,r);
        const summary=statusTag(progress);
        const key={'Não iniciado':'unplanned','Em planejamento':'planning','Planejado':'planned','Em andamento':'running','Em atraso':'late','Concluído':'done'}[progress];
        const tags=[!a.managerUids?.length&&'unassigned',key,r.decision&&'decision'].filter(Boolean);
        return '<tr data-tags="'+tags.join(' ')+'"><th>'+button(a.id,esc(a.name))+'</th><td data-label="Gestor">'+esc(managers(a,user))+'</td><td data-label="'+summaryTitle+'">'+summary+'</td><td data-label="Apresentação">'+esc(meetingLabel(a.id,year,m))+'</td><td data-label="Decisão pendente">'+(r.decision?'Sim':'—')+'</td></tr>';
      }catch{return '<tr><th>'+esc(a.name)+'</th><td colspan="4">Consulta indisponível</td></tr>';}
    }));
    if(n!==epoch||!current()||!panel.open)return;
    out.innerHTML='<div class="mp-filters" aria-label="Filtrar áreas"></div><table><thead><tr><th>Área</th><th>Gestor</th><th>'+summaryTitle+'</th><th>Apresentação</th><th>Decisão pendente</th></tr></thead><tbody>'+rows.join('')+'</tbody></table><p data-empty hidden>Nenhuma área neste filtro.</p>'+button('refresh','Atualizar painel');
    out.querySelector('.mp-filters').innerHTML=Object.entries(filters).map(([key,label])=>{
      const count=key==='all'?areas.length:out.querySelectorAll('tr[data-tags~="'+key+'"]').length;
      return '<button type="button" data-filter="'+key+'">'+label+' · '+count+'</button>';
    }).join('');
    filterRows();
  }
  panel.addEventListener('toggle',show);
  panel.addEventListener('change',e=>{
    if(e.target.name==='half'&&semesterYear(period.year)){
      period.half=e.target.value==='1'?1:2;
    }else if(e.target.name==='year'&&programYears().includes(Number(e.target.value))){
      period.year=Number(e.target.value);
      panel.querySelector('.mp-period').outerHTML=controls();
      attachYearPicker(panel.querySelector('.mp-period select[name="year"]'));
    }else return;
    void show();
  });
  out.addEventListener('click',e=>{
    const target=e.target.closest('button');
    if(target?.dataset.filter){filter=target.dataset.filter;filterRows();return;}
    const cmd=target?.dataset.program;
    if(cmd==='refresh'){void show(true);}else if(cmd)open(cmd,period);
  });
  return show;
}
