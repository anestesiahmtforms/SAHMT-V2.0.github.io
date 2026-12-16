import {governanceIcon} from './governance-navigation.js';
import {openAssignmentPicker} from './management-assignment-picker.js';
import {programSections, programTheme, programAccess, periodKey, deadline, inYear, today, meetingKey, meetingLabel, meetingAreas, dateLabel, statusOf, numberOrNull, combinedRate, rateLabel, safeLink, publicRestricted} from './management-program.js';
import {yearPath,deliveryPath,agendaPath,indicatorForPeriod} from './management-program.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const field=(name,label,value='',type='text',attr='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attr+'></label>';
const memo=(name,label,value='',attr='')=>'<label>'+label+'<textarea name="'+name+'" '+attr+'>'+esc(value)+'</textarea></label>';
const button=(action,label)=>'<button type="button" class="secondary-button" data-program="'+action+'">'+label+'</button>';
const suggestion=(action,text,label)=>'<div class="mp-suggestion"><p>'+esc(text)+'</p>'+button(action,label)+button('dismiss','Dispensar sugestão')+'</div>';
const form=(key,inner,enabled)=>'<form data-edit="'+key+'"><fieldset '+(enabled?'':'disabled')+'>'+inner+(enabled?'<button class="primary-button">Salvar</button>':'')+'</fieldset></form>';
const line=(name,value)=>'<p><b>'+esc(name)+'</b> '+esc(value||'—')+'</p>';
const selectPeriod=({year,half})=>'<div class="mp-period">'+field('year','Exercício',year,'number','min="2027" max="9999" required')+'<label>Semestre<select name="half"><option value="1" '+(half===1?'selected':'')+'>1º · Janeiro a junho</option><option value="2" '+(half===2?'selected':'')+'>2º · Julho a dezembro</option></select></label></div>';
const nameFor=(uid,user)=>uid===user.uid?(user.displayName||uid):uid;
const personName=(area,uid,user)=>uid===user.uid?user.displayName:area.programNames?.[uid]!==uid?area.programNames?.[uid]:'';
const managers=(area,user)=>(area.managerUids||[]).map(uid=>personName(area,uid,user)||'Gestor vinculado').join(', ')||'Sem gestor vinculado';
const statusTag=row=>{
  const state=statusOf(row);
  const color=state==='Em atraso'?'late':state==='Concluída'?'done':row.title?'started':'empty';
  return '<span class="mp-status mp-status--'+color+'">'+esc(state)+'</span>';
};
const cohortLabel=rows=>rows.map(a=>esc(a.name)).join(' · ');
function publishedSummary(area,row,annual,half) {
  const restricted=publicRestricted(area.id);
  const allowed=row.share===true&&!restricted;
  return line('Situação',statusOf(row))+
    line('Ação',allowed?row.title:row.publicTitle|| (row.title?'Ação registrada na ficha restrita':'Sem planejamento'))+
    line('Resultado',allowed?row.result:row.publicResult|| (row.result?'Resultado registrado na ficha restrita':'Sem resultado registrado'))+
    (allowed&&indicatorForPeriod(annual,half,row)?line(annual.indicator,rateLabel(combinedRate([row],annual.indicator))):'')+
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
  frame.srcdoc='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório de Gestão</title><style>@page{size:A4;margin:16mm}body{margin:0;font:12pt system-ui;color:#193447}article{break-inside:avoid}p{white-space:pre-line;overflow-wrap:anywhere}</style><body>'+html+'</body></html>';
  document.body.append(frame);
}
export function mountProgram(root,{area,profile,user,store,period,current,can,openLegacy,onPeriod,saveAssignments}) {
  let section='',epoch=0,closed=false,busy=false,legacyAvailable=false,legacyStatus='';
  let annual={},row={},meeting={},other={},reportAnnual=false,message='';
  const access=()=>programAccess(area,profile,user.uid);
  const theme=programTheme(area.id);
  const active=()=>!closed&&current()&&root.isConnected;
  const valid=n=>active()&&epoch===n;
  const year=()=>yearPath(area.id,period.year);
  const delivery=(half=period.half)=>deliveryPath(area.id,periodKey(period.year,half));
  const agenda=()=>agendaPath(meetingKey(area.id,period.year,period.half));
  const dateBounds=()=> 'min="'+period.year+'-01-01" max="'+period.year+'-12-31"';
  const ownerDefault=()=>area.managerUids?.length?personName(area,area.managerUids.includes(user.uid)?user.uid:area.managerUids[0],user)||'':'';
  const sectionTitle=()=>programSections.find(s=>s[0]===section)?.[1];
  const annualRows=()=>period.half===1?[row,other]:[other,row];
  const safeReport=()=>{
    const rows=reportAnnual?annualRows():[row];
    return '<h2>'+esc(area.name)+'</h2><p>'+period.year+(reportAnnual?' · Encerramento anual':' · '+period.half+'º semestre')+'</p>'+rows.map((r,i)=>'<article><h3>'+(reportAnnual?i+1:period.half)+'º semestre</h3>'+(r.status==='Concluída'?'':'<p>Parcial até '+dateLabel(today())+'</p>')+publishedSummary(area,r,annual,reportAnnual?i+1:period.half)+'</article>').join('')+
      (reportAnnual&&annual.indicator&&!publicRestricted(area.id)&&rows.every(r=>!r.title||r.share===true)?line('Taxa consolidada · '+annual.indicator,rateLabel(combinedRate(rows,annual.indicator))):'');
  };
  function actionForm() {
    const complete=row.status==='Concluída',indicator=indicatorForPeriod(annual,period.half,row);
    const base=line('Periodicidade',row.actionException?'Trimestral · exceção autorizada':'Semestral')+field('title','O que vamos melhorar?',row.title,'text','maxlength="240" required')+
      (!row.title&&access().write?suggestion('suggest',theme[1],'Usar sugestão da área')+(period.half===2&&other.title?button('continue','Continuar a ação do 1º semestre'):''):'')+
      field('owner','Quem responde?',row.owner||ownerDefault(),'text','maxlength="160" required')+
      field('due','Até quando?',row.due||deadline(period.year,period.half),'date',dateBounds()+' required')+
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
    return '<h4>Atualização de '+(period.half===1?'março':'setembro')+'</h4>'+form('quarter',(row.actionException?memo('quarterResult','Resultado parcial da ação',row.quarterResult,'maxlength="1200"'):'')+
      (row.indicatorException&&annual.indicator?measurement(annual.indicator,row.quarterFor===annual.indicator?row.quarterNum:null,row.quarterFor===annual.indicator?row.quarterDen:null):''),access().write&&row.status!=='Concluída')+
      '<p>A entrega de '+(period.half===1?'junho':'dezembro')+' já vale como a segunda atualização.</p>';
  }
  function body(){
    const write=access().write,coord=access().coord;
    switch(section){
      case 'identity':return line('Finalidade',area.description||theme[0])+line('Gestor',managers(area,user))+line('Integrantes',(area.memberUids||[]).map(id=>personName(area,id,user)||'Integrante vinculado').join(', ')||'Sem integrantes vinculados')+
        (can('managementManage')&&can('usersManage')?button('managers','Cadastrar gestores')+button('members','Editar integrantes'):
        can('managementManage')?'<details><summary>Editar vínculos da área</summary>'+form('assign',memo('managerUids','UIDs dos gestores',(area.managerUids||[]).join('\n'))+memo('memberUids','UIDs dos integrantes',(area.memberUids||[]).join('\n')),true)+'</details>':'');
      case 'annual':return form('annual',memo('priority','Prioridade do ano',annual.priority,'maxlength="500"'),write)+annualRows().map((r,i)=>line((i+1)+'º semestre',r.title? r.title+' · '+statusOf(r):'Sem planejamento')).join('');
      case 'action':return (!row.title&&write?'<p class="mp-tip">Defina a melhoria, o responsável e o prazo. Para concluir, selecione “Concluída” e registre o resultado.</p>':'')+actionForm()+exceptions()+quarter();
      case 'routine':return line('Entrega semestral',dateLabel(row.due||deadline(period.year,period.half)))+
        (row.actionException||row.indicatorException?line('Atualização trimestral',dateLabel(period.year+(period.half===1?'-03-31':'-09-30'))):'')+
        line('Reunião conjunta',meetingLabel(area.id,period.year,period.half,meeting))+
        (legacyAvailable?button('legacy','Atividades e conteúdo preexistente'):can('admin')?
          (legacyStatus==='empty'?'<p>Nenhuma atividade anterior encontrada.</p>':
          legacyStatus==='loading'?'<p>Consultando atividades…</p>':button('checkLegacy',legacyStatus==='failed'?'Falha ao consultar. Tentar novamente':'Consultar atividades anteriores')):'');
      case 'indicator':return form('indicator',field('indicator','Indicador anual opcional',annual.indicator,'text','maxlength="160"')+(!annual.indicator&&write?suggestion('suggestIndicator',theme[2],'Usar sugestão de indicador'):'')+
        '<label>Atualização do indicador<select name="frequency"><option value="SEMIANNUAL">Semestral</option><option value="YEARLY" '+(annual.frequency==='YEARLY'?'selected':'')+'>Anual · dezembro</option></select></label>'+
        field('target','Meta validada (opcional)',annual.target,'text','maxlength="120"')+field('source','Link da fonte autorizada (opcional)',annual.source,'url','maxlength="800"'),write)+
        (annual.source?'<a href="'+esc(safeLink(annual.source))+'" target="_blank" rel="noopener noreferrer">Consultar fonte autorizada</a>':'')+
        (indicatorForPeriod(annual,period.half,row)?line('Resultado do período',rateLabel(combinedRate([row],annual.indicator)))+button('action','Abrir ficha para registrar o resultado'):annual.indicator?'<p>Atualização anual na entrega de dezembro.</p>':'');
      case 'risk':return !row.title&&write?'<p>Planeje a ação do semestre para registrar riscos e melhorias.</p>'+button('action','Planejar ação'):
        form('risk',memo('risk','Observação vinculada à ação',row.risk,'maxlength="1000"'),write&&!!row.title&&row.status!=='Concluída');
      case 'documents':return row.evidence?'<a href="'+esc(safeLink(row.evidence))+'" target="_blank" rel="noopener noreferrer">Abrir evidência registrada</a>':
        '<p>Nenhuma evidência vinculada à ficha.</p>'+(write&&row.status!=='Concluída'?button('evidence','Adicionar link na ficha'):'');
      case 'meeting':return line('Encontro conjunto',meetingLabel(area.id,period.year,period.half,meeting))+'<p>'+cohortLabel(meetingAreas(area.id,period.half))+'</p><p>60 minutos · 10 por área e 20 para discussão e decisões.</p>'+
        (coord?form('agenda',field('date','Data do encontro conjunto',meeting.date,'date',dateBounds()+' required'),true):'')+
        form('minutes',field('minuteDate','Data da ata',row.minuteDate,'date',dateBounds())+memo('minuteDecision','Decisão',row.minuteDecision,'maxlength="800"')+field('minuteOwner','Responsável pela decisão',row.minuteOwner,'text','maxlength="160"'),write);
      case 'report':return button('toggleReport',reportAnnual?'Ver semestre':'Ver encerramento anual')+'<div class="mp-report">'+safeReport()+'</div>'+button('present','APRESENTAR')+button('print','IMPRIMIR / PDF');
      case 'present':return '<div class="mp-report mp-slide">'+safeReport()+'</div>';
      case 'assessment':return form('assessment',memo('opinion','Parecer anual da Coordenação (opcional)',annual.opinion,'maxlength="1500"'),coord);
      default:return '<nav class="mp-grid">'+programSections.map(([id,title,bg,ink,icon])=>'<button type="button" data-program="'+id+'" style="--mp-bg:'+bg+';--mp-ink:'+ink+'">'+governanceIcon(icon)+'<span>'+title+'</span></button>').join('')+'</nav>'+
        (legacyAvailable?button('legacy','CONTEÚDO PREEXISTENTE'):'');
    }
  }
  function overview(){
    const done=row.status==='Concluída',write=access().write;
    const title=done?'Entrega concluída':!row.title?'Ação do semestre':statusOf(row)==='Em atraso'?'Prazo vencido':'Entrega do semestre';
    const action=!write?'Consultar ficha':row.title?'Atualizar ação':'Planejar ação';
    return '<section class="mp-overview"><div><strong>'+title+'</strong>'+statusTag(row)+'</div>'+
      '<p>'+esc(managers(area,user))+'</p><p>'+(done?'':(row.due?'Prazo':'Prazo sugerido')+' · '+dateLabel(row.due||deadline(period.year,period.half))+'<br>')+
      'Apresentação · '+esc(meetingLabel(area.id,period.year,period.half,meeting))+'</p>'+
      '<div class="mp-next">'+(!done?button('start',action):'')+(row.title?button('summary','Ver apresentação'):'')+'</div></section>';
  }
  function render(){
    if(!active())return;
    const presenting=section==='present';
    root.innerHTML='<div class="mp">'+(!presenting?selectPeriod(period)+
      (!section?overview():'<p class="mp-meta">'+esc(managers(area,user))+' · '+statusTag(row)+'</p>'):'')+
      (sectionTitle()?'<h3>'+sectionTitle()+'</h3>':'')+body()+'<p data-notice role="status">'+esc(message)+'</p>'+(!presenting?button('refresh','Atualizar'):'')+'</div>';
  }
  async function load(refresh=false){
    const n=++epoch; message='';
    root.innerHTML='<p role="status">Carregando ficha…</p>';
    try{
      const includeYear=['annual','indicator','action','assessment','report','present'].includes(section);
      const includeOther=section==='annual'||(section==='action'&&period.half===2)||(reportAnnual&&['report','present'].includes(section));
      const paths=[includeYear&&year(),delivery(),agenda(),includeOther&&delivery(3-period.half)];
      if(refresh){
        await store.loadAreas([area],true);
        if(!valid(n))return;
        if(!area.active||!access().read)throw Error('Acesso indisponível para esta área.');
        store.refresh(paths.filter(Boolean));
      }
      const rows=await Promise.all([...paths.map(path=>path?store.read(path):{}),
        store.resolveNames?.([...(area.managerUids||[]),...(section==='identity'?area.memberUids||[]:[])],can('usersManage'))]);
      if(!valid(n))return;
      [annual,row,meeting,other]=rows;area.programNames=rows[4];render();
    }catch(e){if(valid(n))root.innerHTML='<p role="status">Não foi possível abrir a ficha. '+esc(e.message)+'</p>'+button('refresh','Tentar novamente')+(legacyAvailable?button('legacy','CONTEÚDO PREEXISTENTE'):'');}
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
  function back(){
    if(busy)return true;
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
    if(cmd==='refresh'){void load(true);return;}
    if(cmd==='print'){showPrint(safeReport());return;}
    if(cmd==='toggleReport'){reportAnnual=!reportAnnual;void load();return;}
    if(['suggest','continue','suggestIndicator'].includes(cmd)){
      const f=e.target.closest('form').elements;
      if(cmd==='suggestIndicator')f.indicator.value=theme[2];
      else {f.title.value=cmd==='continue'?other.title:theme[1];if(cmd==='continue')f.owner.value=other.owner;}
      e.target.closest('form').querySelector('.mp-suggestion')?.remove();
      return;
    }
    previousSection=section;section=({start:'action',summary:'present',evidence:'action'})[cmd]||cmd;reportAnnual=cmd==='present'&&reportAnnual;
    void load().then(()=>{
      if(!active()||section!=='action'||cmd!=='evidence')return;
      const link=root.querySelector('[name="evidence"]');
      if(link){link.closest('details').open=true;link.focus();}
    });
  }
  function change(e){
    if(!active()||busy)return;
    if(e.target.name==='status'){e.target.form.elements.result.required=e.target.value==='Concluída';return;}
    if(!e.target.closest('.mp-period')||!e.target.checkValidity())return;
    const next=Number(e.target.value);
    if(e.target.name==='year')period.year=next;else period.half=next;
    onPeriod(period);void load();
  }
  async function submit(e){
    const formEl=e.target.closest('form[data-edit]');if(!formEl)return;
    e.preventDefault();if(!active()||busy)return;
    const n=epoch,values=Object.fromEntries(new FormData(formEl));
    for(const key of Object.keys(values))values[key]=values[key].trim();
    const kind=formEl.dataset.edit;let path=delivery(),before=row,changes=values;
    try{
      if(kind==='action'){
        if(!values.title||!values.owner||!inYear(values.due,period.year)||(values.status==='Concluída'&&!values.result))throw Error('Confira a ação, o responsável, o prazo e o resultado da conclusão.');
        changes={...values,evidence:safeLink(values.evidence),share:values.share==='on'&&!publicRestricted(area.id)};
        if(indicatorForPeriod(annual,period.half,row))Object.assign(changes,{measuredFor:annual.indicator,num:numberOrNull(values.num),den:numberOrNull(values.den)});
      }else if(kind==='quarter'){
        changes={};
        if(row.actionException)changes.quarterResult=values.quarterResult;
        if(row.indicatorException&&annual.indicator)Object.assign(changes,{quarterFor:annual.indicator,quarterNum:numberOrNull(values.num),quarterDen:numberOrNull(values.den)});
      }else if(['annual','indicator','assessment'].includes(kind)){
        path=year();before=annual;
        if(kind==='indicator'){
          changes.source=safeLink(values.source);
          if(!values.indicator&&(values.target||values.source))throw Error('Informe o indicador para vincular a meta ou a fonte.');
          if(!values.indicator)delete changes.frequency;
        }
      }else if(kind==='agenda'){
        if(!inYear(values.date,period.year)||(values.date.slice(5,7)<='06'?1:2)!==period.half)throw Error('Escolha uma data do semestre.');
        path=agenda();before=meeting;
      }else if(kind==='minutes'&&(!inYear(values.minuteDate,period.year)||!values.minuteDecision||!values.minuteOwner))throw Error('Informe data, decisão e responsável pela ata.');
      busy=true;formEl.querySelector('fieldset').disabled=true;
      if(kind==='assign')Object.assign(area,await saveAssignments(values));else await store.save(path,before,changes);
      if(valid(n)){await load();if(active()&&root.querySelector('[data-notice]'))root.querySelector('[data-notice]').textContent='Salvo.';}
    }catch(e){if(valid(n)){formEl.querySelector('fieldset').disabled=false;root.querySelector('[data-notice]').textContent=e.message;}}
    finally{busy=false;}
  }
  const listeners=new AbortController(),opts={signal:listeners.signal};
  root.addEventListener('click',click,opts);root.addEventListener('change',change,opts);root.addEventListener('submit',submit,opts);
  legacyAvailable=area.id==='area-gestao-de-pessoas'||(can('admin')&&['area-gestao-de-documentos','area-coordenacao-clinica','area-gestao-de-equipamentos'].includes(area.id));
  void load();
  return Object.assign(()=>{closed=true;epoch++;listeners.abort();},{goBack:back});
}

export function mountProgramBoard(host,{areas,readable,user,store,open,period,current,mayConsultNames,saveAssignments}) {
  let epoch=0,filter='all';
  const filters={all:'Todas',unassigned:'Sem gestor',unplanned:'Sem plano',late:'Em atraso',decision:'Decisão pendente',done:'Concluídas'};
  host.innerHTML='<details class="mp-board"><summary>Painel geral de Governança</summary>'+selectPeriod(period)+'<div data-board></div></details>';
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
    const {year,half}=period;out.textContent='Carregando entregas…';
    try{
      await store.loadAreas(areas,refresh===true);
      if(n!==epoch||!current()||!panel.open)return;
      if(refresh===true)store.refresh(areas.flatMap(a=>[deliveryPath(a.id,periodKey(year,half)),agendaPath(meetingKey(a.id,year,half))]));
    }catch{
      if(n===epoch&&current()&&panel.open)out.innerHTML='<p>Consulta indisponível.</p>'+button('refresh','Atualizar painel');
      return;
    }
    const rows=await Promise.all(areas.map(async a=>{
      if(!readable(a))return '<tr><th>'+esc(a.name)+'</th><td colspan="4">Acesso restrito</td></tr>';
      try{
        const [r,m,names]=await Promise.all([store.read(deliveryPath(a.id,periodKey(year,half))),store.read(agendaPath(meetingKey(a.id,year,half))),store.resolveNames?.(a.managerUids,mayConsultNames)]);
        a.programNames=names;
        const tags=[!a.managerUids?.length&&'unassigned',!r.title&&'unplanned',statusOf(r)==='Em atraso'&&'late',r.decision&&'decision',r.status==='Concluída'&&'done'].filter(Boolean);
        return '<tr data-tags="'+tags.join(' ')+'"><th>'+button(a.id,esc(a.name))+'</th><td data-label="Gestor">'+esc(managers(a,user))+'</td><td data-label="Entrega">'+statusTag(r)+'</td><td data-label="Apresentação">'+esc(meetingLabel(a.id,year,half,m))+'</td><td data-label="Decisão pendente">'+(r.decision?'Sim':'—')+'</td></tr>';
      }catch{return '<tr><th>'+esc(a.name)+'</th><td colspan="4">Consulta indisponível</td></tr>';}
    }));
    if(n!==epoch||!current()||!panel.open)return;
    out.innerHTML='<div class="mp-filters" aria-label="Filtrar áreas"></div><table><thead><tr><th>Área</th><th>Gestor</th><th>Entrega</th><th>Apresentação</th><th>Decisão pendente</th></tr></thead><tbody>'+rows.join('')+'</tbody></table><p data-empty hidden>Nenhuma área neste filtro.</p>'+button('refresh','Atualizar painel');
    out.querySelector('.mp-filters').innerHTML=Object.entries(filters).map(([key,label])=>{
      const count=key==='all'?areas.length:out.querySelectorAll('tr[data-tags~="'+key+'"]').length;
      return '<button type="button" data-filter="'+key+'">'+label+' · '+count+'</button>';
    }).join('');
    filterRows();
  }
  panel.addEventListener('toggle',show);
  panel.addEventListener('change',e=>{if(e.target.checkValidity()){period[e.target.name]=Number(e.target.value);void show();}});
  out.addEventListener('click',e=>{
    const target=e.target.closest('button');
    if(target?.dataset.filter){filter=target.dataset.filter;filterRows();return;}
    const cmd=target?.dataset.program;
    if(cmd==='refresh'){void show(true);}else if(cmd)open(cmd,period);
  });
  return show;
}
