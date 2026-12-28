import {attachYearPicker,currentSahmtYear} from './year-picker.js';
import {bindSurveySession,surveyDraftScope,SURVEY_FE_ORIGIN} from './survey-session-bridge.js';
import {renderOperationalFolderDirectory} from './operational-folder-directory.js';
import {governanceIcon as icon,governancePanels as panels,governancePanelFolders as panelFolders} from './governance-navigation.js';
import './management-hub.css';
import {renderStrategicOverview,renderStrategicIndicator,strategicIndicatorYear,createStrategicIndicatorController} from './strategic-indicator-ui.js';
import './satisfaction.css';
import './strategic-indicator-ui.css';
import {renderRopOverview,renderRopIndicator,createRopIndicatorController} from './rop-indicator-ui.js';
import './fe-performance.css';
import './client-satisfaction-2026.css';

// These topics open personal forms, never the restricted FK aggregate reports.
export function functionalParticipantForms(options){
 const targets={professionalRegistration:'professional',vaccination:'vaccinationHistory',
  climate:'climateForm',stress:'stressForm',epidemiological:'epidemiological'};
 const access={professional:true,epidemiological:true,biosafety:true,participantSurveys:options.climateEnabled};
 const forms={};
 for(const [key,panel] of Object.entries(targets)){
  const item=panels.enquetes.items.find(entry=>entry.panel===panel);
  if(!item||access[item.access]!==true)continue;
  forms[key]={folder:panelFolders[panel],mount:(host,onFormReturn,current)=>mountManagementHub(host,{
   ...options,...options.services(current),access,initialPanel:panel,onFormReturn,onExit:()=>onFormReturn(false)
  })};
 }
 return forms;
}

// Surveys reuse the authenticated app session; only broad affiliation goes to FE.
export function mountManagementHub(root,{readActivityProgress=null,access={},onFormReturn=null,initialPanel='home',requiredRegistrationPanel=null,requiredActivityPanel=null,communicationAllowed=false,openCommunication=null,surveySelection=null,fbPerformanceReleased=false,performanceUid,assetBase='./',displayName='',climateEnabled=false,surveyBase=null,onYearEndConfirmed=()=>{},connectYearEndAccess=null,performVacations=async()=>{throw Error('VACATIONS_UNAVAILABLE');},createYearEndRepository=async()=>{throw Error('YEAR_END_AUTH_REQUIRED');},openOccupationalHistory=null,openClientSatisfaction=null,performRegistration=async()=>{throw Error('REGISTRY_UNAVAILABLE');},performSurvey=async()=>{throw Error('REGISTRY_UNAVAILABLE');},isSurveySessionCurrent=()=>false,syncStatusElement=null,onNavigate,onExit,onPanelChange=()=>{},folderControls=null,folderAllowed=()=>true,folderState=id=>id?(folderAllowed(id)?'active':'inactive'):null,activityAvailability=()=>null,setActivityAvailability=null,now=new Date(),openStrategicRepository=null,openRopRepository=null,showQuarters=null}={}){
 access={...access,professional:access.professional??access.surveys,communication:communicationAllowed,
  participantSurveys:climateEnabled&&access.participantSurveys===true,fePerformance:climateEnabled&&access.institutionalSurveys===true&&access.fePerformance===true};
 if(['institutional','general','biosafety','dosimetryHistory'].includes(initialPanel))initialPanel='enquetes';
 // Old deep links open the consolidated Indicators menu.
 if(['records','indicators'].includes(initialPanel))initialPanel='results';
 if(initialPanel==='otherIndicators')initialPanel='qualityIndicators';
 const toolsAllowed=()=>access.institutionalSurveys===true;
const indicatorGroups={
 qualityIndicators:'EXPERIÊNCIA · RESULTADOS · MELHORIA',
 strategicIndicators:'METAS · RESULTADOS · EVOLUÇÃO INSTITUCIONAL',
 ropIndicators:'SEGURANÇA · PRÁTICAS · CONFORMIDADE',
 clientSatisfaction:'PESQUISA · QUALIDADE ASSISTENCIAL'
};
const indicatorHeading=(name,spec,indicatorView)=>{
 if(name==='results')return {kind:'portfolio',label:'QUALIDADE, ESTRATÉGIA E RESULTADOS'};
 if(indicatorView){
  if(spec.parent==='strategicIndicators')return {kind:'indicator',label:'PLANEJAMENTO · METAS · RESULTADOS'};
  if(spec.ropId)return {kind:'indicator',label:'PRÁTICAS ORGANIZACIONAIS · ROPs'};
 }
 if(name.startsWith('rop-area-'))return {kind:'group',label:'PRÁTICAS ORGANIZACIONAIS · ÁREA ROP'};
 if(spec.periodicity)return {kind:'indicator',label:'QUALIDADE ASSISTENCIAL · INDICADOR'};
 if(indicatorGroups[name])return {kind:'group',label:indicatorGroups[name]};
 return null;
};
 const participantSurveyPanels=['climateForm','stressForm'];
 const restrictedPanels=new Set(['professional','epidemiological','climateForm','stressForm','yearEnd','vacations2027','vaccinationHistory','fePerformance','enquetes','consultations','tools','neuroaxis','frail','anestheticPorte','mallampati','managementGroups','peopleManagement']);
 const surveyForPanel=name=>surveySelection?.surveyForPanel(name);
 const pollsAllowed=()=>access.surveyDirectory===true||panels.enquetes.items.some(itemAllowed);
 const consultationsAllowed=()=>panels.consultations.items.some(item=>access[item.access]===true);
 const peopleManagementAllowed=()=>access.peopleManagement===true&&folderAllowed('gestao/area-gestao-de-pessoas');
 const recordsMenuAccess=()=>access.records===true||access.clientSatisfaction===true||access.qmentumTeam===true;
 const resultMenuState=()=>{
  const states=[access.results===true?folderState('indicadores'):null,recordsMenuAccess()?folderState('registros'):null];
  return states.includes('active')?'active':states.includes('inactive')?'inactive':null;
 };
 const menuAccess={
  managementGroups:peopleManagementAllowed,
  peopleManagement:peopleManagementAllowed,
  results:()=>access.results===true||recordsMenuAccess(),
  qualityIndicators:()=>panels.qualityIndicators.items.some(item=>access[item.access]===true&&folderAllowed(panelFolders[item.panel||item.route])),
  surveys:()=>pollsAllowed()||consultationsAllowed()||toolsAllowed(),
  enquetes:pollsAllowed,
  consultations:consultationsAllowed,
  tools:toolsAllowed,
  neuroaxis:toolsAllowed,
  frail:toolsAllowed,
  anestheticPorte:toolsAllowed,
  mallampati:toolsAllowed
 };
 const resolveItem=item=>{
  if(item?.access==='groups'&&access.groups!==true&&access.peopleManagement===true)
   return {...item,route:undefined,panel:'managementGroups',access:'peopleManagement'};
  return item?.participantRoute&&access.qmentumTeam===true&&access[item.access]!==true
   ?{...item,route:item.participantRoute,access:'qmentumTeam'}:item;
 };
 const teamQuarter=name=>access.quarterParticipant===true&&showQuarters&&access.results===true&&folderAllowed('indicadores')&&
  (name==='ropIndicators'?'rops':name==='strategicIndicators'?'strategy':'');
 const itemAllowed=item=>teamQuarter(item.panel)|| (Object.hasOwn(menuAccess,item.panel)?menuAccess[item.panel]():Boolean(surveyForPanel(item.panel))||!item.access||access[item.access]===true);
 const biosafetyPanels=['vaccinationHistory'];
 // Navigation joins both existing roots, without changing either source policy.
 const panelFolderAllowed=name=>name==='results'?(access.results===true&&folderAllowed('indicadores')||recordsMenuAccess()&&folderAllowed('registros')):!folderControls&&name===requiredActivityPanel&&(['professional','epidemiological','vaccinationHistory',...participantSurveyPanels].includes(name))|| (name!=='fePerformance'||folderAllowed('consultas/enquetes'))&&
  (!biosafetyPanels.includes(name)||folderAllowed('consultas'))&&
  (!panels[name]?.periodicity||folderAllowed(panelFolders.qualityIndicators))&&(!Object.hasOwn(panelFolders,name)||folderAllowed(panelFolders[name]));
 const folderButton=(name,html)=>folderControls?(name==='results'&&!folderControls.admin()?resultMenuState()==='active'?html:'':folderControls.admin()&&panels[name]?.parent==='strategicIndicators'?html:folderControls.card(panelFolders[name],html)):html;
 const panelFolderState=name=>{
  const state=name==='results'?resultMenuState():folderState(panelFolders[name]);
  if(name!=='fePerformance')return state;
  const surveysState=folderState('consultas/enquetes');
  if(state==='inactive'||surveysState==='inactive')return 'inactive';
  return state==='active'&&surveysState==='active'?'active':null;
 };
 const navigationOnly=['surveys','enquetes','consultations','results','strategicIndicators'];
 const panelAllowed=name=>profilePanelAllowed(name)||Boolean(surveyForPanel(name))||(access.inactiveFolderNavigation===true&&!restrictedPanels.has(name)&&Object.hasOwn(panelFolders,name)&&!folderAllowed(panelFolders[name]));
 const itemNavigable=item=>item.access==='groups'?access.groups===true:itemAllowed(item)||(access.inactiveFolderNavigation===true&&!restrictedPanels.has(item.panel||item.route)&&Object.hasOwn(panelFolders,item.panel||item.route)&&!panelFolderAllowed(item.panel||item.route));
 const profilePanelAllowed=name=>Object.hasOwn(menuAccess,name)?menuAccess[name]():biosafetyPanels.includes(name)?access.biosafety===true:participantSurveyPanels.includes(name)?access.participantSurveys:name==='home'||access[panels[name]?.access??(name==='yearEnd'?'yearEndSchedule':name)]===true;
 const invitedRegistration=name=>['professional','epidemiological'].includes(name)&&name===requiredRegistrationPanel;
 let cleanupYearEnd=()=>{},cleanupSurvey=()=>{},cleanupRegistration=()=>{},cleanupIndicators=()=>{},renderId=0,disposed=false,panel=Object.hasOwn(panels,initialPanel)&&(panelAllowed(initialPanel)||invitedRegistration(initialPanel))?initialPanel:'home';
 root.innerHTML='<dialog class="management-hub-dialog" aria-labelledby="management-hub-title"><header class="management-hub-header"><div data-hub-heading-icon></div><div class="management-hub-user-row identity-card__user-row"><div class="management-hub-user" data-hub-user></div><div data-hub-sync></div></div><div data-indicator-heading></div><div data-hub-activity-actions></div></header><div class="management-hub-content-panel"><section class="management-hub-body" data-hub-body></section><footer class="management-hub-footer"><button class="secondary-button" type="button" data-hub-back></button></footer></div></dialog>';
 const dialog=root.querySelector('dialog'),body=dialog.querySelector('[data-hub-body]'),back=dialog.querySelector('[data-hub-back]');
 let monthlyEntryMenu=false;
 let strategicYear=null,strategicQuarter=null,strategicController=null,ropYear=null,ropController=null;
 const isRopPanel=name=>name==='ropIndicators'||Boolean(panels[name]?.ropAreaId)||Boolean(panels[name]?.ropId);
 const activityStatus=new Map();
 const appWindow=root.ownerDocument.defaultView;
 let surveyHash;
 let activityRequest;
 const progressKey=destination=>panels.enquetes.items.find(item=>item.panel===destination)?.progress;
 function refreshActivityProgress(ticket) {
  if(!readActivityProgress||surveySelection||!isSurveySessionCurrent())return;
  const controller=new AbortController();
  activityRequest=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
  const current=()=>!disposed&&ticket===renderId&&!signal.aborted&&isSurveySessionCurrent();
  const parent=panel==='surveys'?body.querySelector('[data-hub-item="0"]'):null;
  const children=panels.enquetes.items.filter(item=>item.progress&&itemNavigable(item)&&panelFolderAllowed(item.panel)&&
    (!folderControls||folderControls.automatic(panelFolders[item.panel])));
  const values=new Map();
  const visible=panels.enquetes.items.filter(item=>item.progress&&(folderControls?.admin()||itemNavigable(item)&&panelFolderAllowed(item.panel)));
  for(const item of visible)values.set(item.progress,activityStatus.get(item.progress)?.value||'unanswered');
  const targets=parent?children.map(item=>[parent,item]):Array.from(body.querySelectorAll('[data-hub-item]'),
    button=>[button,panels.enquetes.items[Number(button.dataset.hubItem)]]);
  for(const [button,item] of targets){
   const label=button.querySelector('[data-hub-completion]');
   if(!item?.progress||(!parent&&!label)||button.disabled||!panelFolderAllowed(item.panel)||folderControls&&!folderControls.automatic(panelFolders[item.panel]))continue;
   const show=(value,open)=>{
    if(parent){
     values.set(item.progress,value);
     if(values.size){
      const states=[...values.values()];
      parent.dataset.progressColor=states.every(v=>v==='complete')?'green':states.every(v=>v==='unanswered')?'red':'yellow';
     }
     return;
    }
    button.dataset.activityCompletion=value;
    button.dataset.aneKey=item.progress;
    if(value==='complete'||open!==true)delete button.dataset.anePending;
    else button.dataset.anePending=item.label;
    label.textContent=value==='complete'?'Concluído':value==='unanswered'?'Não iniciado':'Incompleto';
    label.classList.toggle('sr-only',value==='complete');
    label.hidden=false;
   };
   const cached=activityStatus.get(item.progress);
   if(cached&&Date.now()-cached.checkedAt<60_000){show(cached.value,cached.open);continue;}
   let open=true;
   void Promise.resolve().then(()=>current()&&readActivityProgress(item.progress,{isCurrent:current,signal,onAvailability:value=>{open=value;}})).then(value=>{
    if(current()&&panelFolderAllowed(item.panel)&&['complete','incomplete','unanswered'].includes(value)){
     activityStatus.set(item.progress,{value,open,checkedAt:Date.now()});
     show(value,open);
    }
   }).catch(()=>{});
  }
 }
 const useSurvey=surveySelection?root.ownerDocument.createElement('button'):null;
 if(useSurvey){
  useSurvey.type='button';
  useSurvey.className='secondary-button';
  useSurvey.dataset.hubSelectSurvey='';
  useSurvey.textContent='USAR NESTA CONVOCAÇÃO';
  useSurvey.addEventListener('click',()=>{
   const id=surveyForPanel(panel);
   if(id&&isSurveySessionCurrent()&&panelFolderAllowed(panel)&&(!folderControls||folderControls.automatic(panelFolders[panel])))surveySelection.select(id,panels[panel].title);
  });
  back.before(useSurvey);
 }
 dialog.querySelector('[data-hub-user]').textContent=displayName;
 if(syncStatusElement)dialog.querySelector('[data-hub-sync]').append(syncStatusElement);
 let selectedRecord='',closeQuarters;
 async function openQuarters(button,group,id,options,ticket){
  const current=()=>!disposed&&ticket===renderId&&button.isConnected&&isSurveySessionCurrent();
  if(!current()||button.disabled)return;
  button.disabled=true;
  try{
   const close=await showQuarters(root,current,group,id,options);
   if(current())closeQuarters=close;else close?.();
  }catch{
   if(current())button.title='Não foi possível abrir as análises. Tente novamente.';
   if(current()){
    const notice=root.ownerDocument.createElement('p');
    notice.setAttribute('role','alert');notice.textContent=button.title;
    button.after(notice);
   }
  }finally{button.disabled=false;}
 }
 const render=()=>{
  closeQuarters?.();closeQuarters=null;
  activityRequest?.abort();
  cleanupYearEnd();cleanupYearEnd=()=>{};cleanupSurvey();cleanupSurvey=()=>{};cleanupRegistration();cleanupRegistration=()=>{};cleanupIndicators();cleanupIndicators=()=>{};const ticket=++renderId;
  if(folderControls)while(panel!=='home'&&!panelFolderAllowed(panel))panel=panels[panel].parent||'home';
  const spec=panels[panel];dialog.dataset.panel=panel;delete dialog.dataset.surveyView;
  if(['home','surveys','enquetes','consultations','tools','managementGroups','peopleManagement','results','qualityIndicators'].includes(panel)||spec.periodicity)dialog.dataset.compactMenu='';
  else delete dialog.dataset.compactMenu;
  const strategicView=(panel==='strategicIndicators'||spec.parent==='strategicIndicators')&&profilePanelAllowed(panel)&&panelFolderAllowed(panel);
  const ropView=isRopPanel(panel)&&profilePanelAllowed(panel)&&panelFolderAllowed(panel);
  const indicatorView=strategicView||ropView;
  const titleContext=indicatorHeading(panel,spec,indicatorView);
  const pick=indicatorView&&Boolean(spec.items);
  dialog.className=indicatorView?'management-hub-dialog sat-dialog sat-compact':'management-hub-dialog';
  if(indicatorView)dialog.dataset.view=pick||showQuarters&&!(ropView?ropController:strategicController)?.entryOpen?'choose':'report';else delete dialog.dataset.view;
  dialog.querySelector('header').className=indicatorView?'sat-head':'management-hub-header';
  const headingCard=dialog.querySelector('[data-indicator-heading]');
  headingCard.className=indicatorView?'sat-heading':'';
  headingCard.innerHTML=(titleContext?'<span></span>':'')+'<h2 id="management-hub-title" tabindex="-1"></h2>';
  if(titleContext){
   dialog.dataset.headingKind=titleContext.kind;
   dialog.querySelector('[data-indicator-heading]>span').textContent=titleContext.label;
  }else delete dialog.dataset.headingKind;
  body.className=indicatorView?'management-hub-body sat-scroll':'management-hub-body';
  dialog.querySelector('footer').className=indicatorView?'management-hub-footer sat-footer':'management-hub-footer';
  back.className=indicatorView?'sat-secondary':'secondary-button';
  const record=indicatorView&&!pick?panel:'';
  if(selectedRecord!==record){
   strategicController?.dispose();ropController?.dispose();
   if(record&&showQuarters){
    if(ropView)ropYear=null;else{strategicYear=null;strategicQuarter=null;}
   }
   selectedRecord=record;
   strategicController=record&&strategicView?makeController(record,false):null;
   ropController=record&&ropView?makeController(spec.ropId,true):null;
  }
  if(strategicView||panel==='ropIndicators'||panel.startsWith('rop-area-')||spec.ropId||spec.periodicity||
     ['clientSatisfaction','clientSatisfaction2026'].includes(panel)){
   dialog.dataset.indicatorPanel=spec.items?'menu':'detail';
  }else delete dialog.dataset.indicatorPanel;
  if(useSurvey){
   useSurvey.hidden=!surveyForPanel(panel)||!panelFolderAllowed(panel)||Boolean(folderControls&&!folderControls.automatic(panelFolders[panel]));
   dialog.toggleAttribute('data-survey-selection',!useSurvey.hidden);
  }
  dialog.querySelector('[data-hub-user]').textContent=['climateForm','stressForm','epidemiological'].includes(panel)?'Participação por grupo':displayName;
  dialog.querySelector('#management-hub-title').textContent=spec.title;
  const folder=panelFolders[panel],activityActions=dialog.querySelector('[data-hub-activity-actions]');
  dialog.querySelector('#management-hub-title').setAttribute('data-folder-state',indicatorView&&panelFolderState(panel)==='active'?'':panelFolderState(panel)||'');
  activityActions.innerHTML='';
  if(!folderControls&&setActivityAvailability&&[...participantSurveyPanels,'professional','epidemiological'].includes(panel)){
   let enabled=activityAvailability(folder);
   if(typeof enabled==='boolean'){
    const toggle=root.ownerDocument.createElement('button'),message=root.ownerDocument.createElement('span');
    toggle.type='button';
    toggle.className='secondary-button';
    toggle.textContent=enabled?'DESATIVAR ATIVIDADE':'ATIVAR ATIVIDADE';
    message.setAttribute('role','status');
    const current=()=>!disposed&&ticket===renderId&&isSurveySessionCurrent();
    toggle.onclick=async()=>{
     if(toggle.disabled||!current())return;
     toggle.disabled=true;message.textContent=' Atualizando…';
     try{
      const next=!enabled,result=await setActivityAvailability(folder,next,current);
      if(!current())return;
      message.textContent=result.pending?' Confirmação pendente em Governança.':' Alteração confirmada.';
      if(!result.pending){
       enabled=next;
       toggle.textContent=enabled?'DESATIVAR ATIVIDADE':'ATIVAR ATIVIDADE';
       toggle.disabled=false;
      }
     }catch{
      if(current()){message.textContent=' Não foi possível alterar. Confira a pasta em Governança e tente novamente.';toggle.disabled=false;}
     }
    };
    activityActions.append(toggle,message);
   }
  }
  dialog.querySelector('[data-hub-heading-icon]').innerHTML=panel==='home'?'<img class="management-hub-diamond" src="'+assetBase+'assets/selo-qga-accredited-qmentum-diamond.png" alt="Diamond Qmentum" width="88" height="88" decoding="async">':icon(spec.icon);
  body.innerHTML=spec.items?'<div class="management-hub-grid">'+spec.items.map((entry,index)=>{
   const item=resolveItem(entry);
   if(['results','qualityIndicators'].includes(panel)&&!folderControls?.admin()&&
      (!itemAllowed(item)||!panelFolderAllowed(item.panel||item.route)))return '';
   if(item.access==='functional'&&access.functional!==true&&!folderControls?.admin())return '';
   if(item.access==='assignedGroups'&&access.assignedGroups!==true)return '';
   if(['groups','peopleManagement'].includes(item.access)&&!itemNavigable(item))return '';
   if(item.access==='communication'&&!communicationAllowed)return '';
   if(item.access==='fiControl'&&access.fiControl!==true)return '';
   if(['surveys','enquetes','consultations','tools'].includes(panel)&&!itemNavigable(item)&&!folderControls?.admin())return '';
   if(['performance','fcPerformance'].includes(item.access)&&access[item.access]!==true)return '';
   const state=panelFolderState(item.panel||item.route);
   const allowed=itemNavigable(item);
   const progress=panel==='results'?({qualityIndicators:'quality',strategicIndicators:'strategy',ropIndicators:'rops',
     'modulo/indicadores-pessoas':'people',qmentum:'qmentum','qmentum-team':'qmentum'})[item.panel||item.route]:null;
   const tracker=item.panel==='results'&&access.results&&folderAllowed('indicadores')?'all:*':progress?'family:'+progress:panel==='qualityIndicators'?'id:'+(item.panel||'satisfaction'):'';
   const surveyItems=['surveys','enquetes'].includes(item.panel)?panels.enquetes.items.filter(child=>child.progress&&(folderControls?.admin()||itemNavigable(child)&&panelFolderAllowed(child.panel))):[];
   const known=surveyItems.map(child=>activityStatus.get(child.progress)?.value||'unanswered');
   const surveyColor=known.length?known.every(v=>v==='complete')?'green':known.every(v=>v==='unanswered')?'red':'yellow':'';
   const buttonLabel=item.route==='training'&&fbPerformanceReleased?'Desempenho FB':item.label;
   const labelClass=item.subtitle?'management-hub-label management-hub-label--detail':'management-hub-label';
   const description=item.subtitle?' aria-describedby="hub-description-'+index+'"':'';
   const subtitle=item.subtitle?'<small id="hub-description-'+index+'" aria-hidden="true">'+item.subtitle+'</small>':'';
   return folderButton(item.panel||item.route,'<button type="button" class="management-hub-button '+(item.className||'')+'" data-hub-item="'+index+'" data-folder-state="'+(state||'')+'"'+description+(item.panel==='enquetes'?' data-progress-source="surveys"':item.panel==='surveys'?' data-progress-summary="surveys"':item.route==='functional'?' data-progress-summary="functional"':'')+(item.progress&&!surveySelection?' data-activity-completion="'+(activityStatus.get(item.progress)?.value||'unanswered')+'"':'')+(surveyColor?' data-progress-color="'+surveyColor+'"':'')+(tracker&&allowed?' data-indicator-progress="'+tracker+'"':'')+(item.access==='communication'?' data-comm-hub':'')+(allowed?'':' disabled aria-disabled="true" title="Acesso não liberado para este perfil"')+'><span class="management-hub-medallion">'+icon(item.icon)+'</span><span class="'+labelClass+'">'+buttonLabel+subtitle+'</span>'+(item.progress&&!surveySelection&&readActivityProgress?'<small class="management-hub-completion" data-hub-completion hidden></small>':'')+'<span class="management-hub-arrow" aria-hidden="true">›</span></button>');
  }).join('')+'</div>':'<div class="management-hub-empty">'+icon(spec.icon)+'<p>'+spec.message+'</p></div>';
  if(panel==='home'&&folderControls?.admin()){
   body.insertAdjacentHTML('beforeend',folderControls.otherFolders([
    'operacao','operacao/eventos','operacao/pessoas','operacao/escala/ferias','operacao/checklist/desempenho',
    'registros','registros/analises-indicadores',
    'desempenho','desempenho/fb','desempenho/fc','desempenho/fe',
    'consultas/pesquisas','consultas/biosseguranca','funcional/pesquisas-institucionais',
    'funcional/biosseguranca','funcional/biosseguranca/manual','gestao/area-gestao-de-pessoas/avaliacao',
    ...['documentacao','documentacao/cadastral','documentacao/certificados','documentacao/profissional',
     'biosseguranca','biosseguranca/manual'].map(id=>'gestao/area-gestao-de-pessoas/'+id)
   ]));
  }
  if(panel==='surveys'&&pollsAllowed())refreshActivityProgress(ticket);
  if(panel==='enquetes'){
   if(panels.enquetes.items.some(itemNavigable))refreshActivityProgress(ticket);
   else body.innerHTML='<p class="management-hub-empty" role="status">Nenhuma pesquisa disponível para o seu perfil.</p>';
  }
  if(['results','qualityIndicators'].includes(panel)&&!folderControls?.admin()&&
     (!panelFolderAllowed(panel)||!spec.items.map(resolveItem).some(item=>itemAllowed(item)&&panelFolderAllowed(item.panel||item.route)))) {
   body.innerHTML='<p class="management-hub-empty" role="status">Não há resultados disponíveis para este acesso.</p>';
  }
  if(!panelFolderAllowed(panel)&&!navigationOnly.includes(panel)&&!spec.items){
   const folder=panelFolders[panel];
   body.innerHTML=folder&&typeof renderOperationalFolderDirectory==='function'?renderOperationalFolderDirectory(folder,{folderState,heading:false}):'';
   back.textContent=spec.parent?'VOLTAR':'HOME';body.scrollTop=0;onPanelChange(panel);
   dialog.querySelector('#management-hub-title').focus({preventScroll:true});
   return;
  }
  if(strategicView||ropView){
   const controller=ropView?ropController:strategicController,firstYear=ropView?2000:2026;
   const year=strategicIndicatorYear(ropView?ropYear:strategicYear,now,firstYear);
   const offerEntry=pick&&ropView&&access.records===true&&!access.quarterParticipant&&Boolean(openRopRepository);
   const options={year,now,...controller?.props(year),folderButton,offerEntry,entryMenu:monthlyEntryMenu,quarterly:!!showQuarters&&panelFolderAllowed('results')&&folderAllowed('indicadores')};
   body.innerHTML=controller?.entryOpen?controller.renderEntry():ropView
    ?spec.ropId?renderRopIndicator({...options,indicatorId:spec.ropId}):renderRopOverview({...options,areaId:spec.ropAreaId||null})
    :panel==='strategicIndicators'?renderStrategicOverview(options):renderStrategicIndicator({...options,indicatorId:panel});
   if(controller?.entryOpen)dialog.querySelector('#management-hub-title').textContent=ropView?'Entrada de dados — indicadores das ROPs':spec.title||'Entrada de dados — planejamento estratégico';
   const startEntry=body.querySelector('[data-monthly-entry]');
   if(startEntry)startEntry.onclick=()=>{monthlyEntryMenu=true;render();};
   const yearSelect=body.querySelector('[data-strategic-year]');
   const yearField=yearSelect||body.querySelector('[data-strategic-entry-form] input[readonly]');
   if(yearField)attachYearPicker(yearField,{currentYear:currentSahmtYear(now)});
   if(yearSelect)yearSelect.onchange=()=>{
    if(ticket!==renderId)return;
    const year=Number(yearSelect.value);
    if(!yearSelect.reportValidity()||!Number.isInteger(year)||year<firstYear||year>2099){
     yearSelect.value=String(options.year);attachYearPicker(yearSelect);return;
    }
    if(ropView)ropYear=year;else{strategicYear=year;strategicQuarter=null;}
    // Keep the menu buttons in place when a typed year is committed on blur.
    if(pick){options.year=year;return;}
    yearSelect.onchange=null;
    render();body.querySelector('[data-strategic-year]')?.focus({preventScroll:true});
   };
   if(options.quarterly&&!pick&&!controller?.entryOpen){
    const id=spec.ropId||panel;
    for(const button of body.querySelectorAll('[data-open-quarter],[data-manage-quarter]')){
     const quarter=Number(button.dataset.openQuarter||button.dataset.manageQuarter);
     button.onclick=()=>{if(!ropView)strategicQuarter=quarter;return openQuarters(button,ropView?'rops':'strategy',id,
      {year,quarter,direct:true,...(button.dataset.manageQuarter?{managePublication:true}:{}),source:controller?.quarter(year,quarter,id)},ticket);
     };
    }
   }
   controller?.bind(body,{year,indicatorId:spec.ropId||panel,getQuarter:()=>strategicQuarter});
   if(monthlyEntryMenu&&!pick&&!options.loading&&ticket===renderId){
    monthlyEntryMenu=false;
    if(options.canEnterData)body.querySelector('[data-strategic-entry]')?.click();
   }
  }
  if(showQuarters&&spec.periodicity&&panelFolderAllowed('results')&&panelFolderAllowed(panel)&&folderAllowed('indicadores')){
   const button=document.createElement('button');
   button.className='indicator-analysis-link';
   button.type='button';
   button.textContent='Análises por período · Fases I e II';
   button.onclick=()=>openQuarters(button,'quality',panel,{},ticket);
   body.append(button);
  }
  if(panel==='communication'&&communicationAllowed&&panelFolderAllowed('communication')&&openCommunication){
   body.innerHTML='<div data-comm-host></div>';
   const host=body.querySelector('[data-comm-host]'),current=()=>!disposed&&ticket===renderId&&panel==='communication'&&isSurveySessionCurrent();
   void openCommunication(host,current).then(cleanup=>{if(current())cleanupIndicators=cleanup;else cleanup?.();}).catch(()=>{if(current())host.textContent='Não foi possível abrir a Central.';});
  }
  if(panel==='vacations2027'&&access.vacations2027===true){
   body.innerHTML='<p role="status">Carregando escala de férias…</p>';
   const current=()=>!disposed&&ticket===renderId&&panel==='vacations2027'&&isSurveySessionCurrent();
   void import('./vacations-2027-ui.js').then(({mountVacations2027})=>{if(current())cleanupRegistration=mountVacations2027(body,{request:performVacations,isCurrent:current});}).catch(()=>{if(current())body.innerHTML='<p role="alert">Não foi possível abrir a escala. Volte e tente novamente.</p>';});
  }
  if(panel==='vaccinationHistory'&&openOccupationalHistory){
   const activePanel=panel;
   const current=()=>!disposed&&ticket===renderId&&panel===activePanel&&isSurveySessionCurrent()&&panelFolderAllowed(activePanel);
   body.innerHTML='<div data-occupational-history><p role="status">Preparando seu histórico…</p></div>';
   const host=body.querySelector('[data-occupational-history]');
   void openOccupationalHistory(host,activePanel,current,goBack).then(cleanup=>{
    if(current())cleanupRegistration=cleanup;
    else cleanup?.();
   }).catch(()=>{if(current())host.innerHTML='<p role="alert">Não foi possível preparar o histórico. Volte e tente novamente.</p>';});
  }
  if(panel==='yearEnd'&&access.yearEndSchedule===true){
   body.innerHTML='<p role="status">Preparando a escala…</p>';
   const current=()=>!disposed&&ticket===renderId&&panel==='yearEnd'&&isSurveySessionCurrent();
   void import('./year-end-schedule-ui.js').then(({mountYearEndSchedule})=>{if(!current())return;cleanupYearEnd=mountYearEndSchedule(body,{isCurrent:current,onConfirmed:onYearEndConfirmed,connectAccess:connectYearEndAccess,createRepository:current=>createYearEndRepository(current)});}).catch(()=>{if(current())body.innerHTML='<p role="alert">Não foi possível abrir a escala. Volte e tente novamente.</p>';});
  }
  if(panel==='mallampati'){
   const image=root.ownerDocument.createElement('img');
   image.className='mallampati-image';
   image.alt='Classificação de Mallampati em quatro ilustrações, das classes I a IV.';
   image.width=507;
   image.height=317;
   image.decoding='async';
   image.src=assetBase+'assets/classificacao-mallampati.png';
   body.replaceChildren(image);
  }
  if(panel==='clientSatisfaction2026'&&openClientSatisfaction){
   body.innerHTML='<p role="status">Carregando resultado…</p>';
   const current=()=>!disposed&&ticket===renderId&&isSurveySessionCurrent()&&panelFolderAllowed('clientSatisfaction2026');
   void import('./client-satisfaction-2026.js').then(({mountClientSatisfaction})=>{
    if(current())return mountClientSatisfaction(body,{openRepository:openClientSatisfaction,current});
   }).catch(()=>{if(current())body.textContent='Resultado indisponível. Volte e tente novamente.';});
  }
  if(panel==='anestheticPorte'&&toolsAllowed()){
   body.innerHTML='<p role="status">Carregando tabela…</p>';
   const current=()=>!disposed&&ticket===renderId&&isSurveySessionCurrent();
   void Promise.all([import('./anesthetic-porte-ui.js'),import('./anesthetic-porte-data.js')]).then(async ([ui,data])=>{
    if(!current())return;
    const rows=await data.loadAnestheticPorteCatalog();
    if(current())cleanupRegistration=ui.mountAnestheticPorte(body,rows);
   }).catch(error=>{
    if(!current())return;
    body.textContent=error.code==='permission-denied'?'Acesso à tabela indisponível para este perfil.':'Tabela indisponível. Volte e tente novamente.';
   });
  }
  if(panel==='frail'&&toolsAllowed()){
   body.innerHTML='<p role="status">Carregando escala…</p>';
   void import('./frail-ui.js').then(({mountFrailScale})=>{
    if(!disposed&&ticket===renderId&&isSurveySessionCurrent())mountFrailScale(body);
   }).catch(()=>{if(!disposed&&ticket===renderId)body.textContent='Escala indisponível. Volte e tente novamente.';});
  }
  if(panel==='neuroaxis'&&toolsAllowed()){
   body.innerHTML='<p role="status">Carregando buscador…</p>';
   void Promise.all([import('./neuraxial-interruption-ui.js'),import('./neuraxial-interruption-reference.js'),import('./neuraxial-interruption-ui.css')]).then(([ui,reference])=>{
    if(!disposed&&ticket===renderId&&isSurveySessionCurrent())ui.mountNeuraxialInterruption(body,reference.neuraxialMedications);
   }).catch(()=>{if(!disposed&&ticket===renderId)body.textContent='Buscador indisponível. Volte e tente novamente.';});
  }
  if(participantSurveyPanels.includes(panel)&&access.participantSurveys){
   body.innerHTML='<iframe class="management-survey-frame" title="'+spec.title+'" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"></iframe>';
   const frame=body.querySelector('iframe');
   const survey=panel==='climateForm'?'climate':'stress';
   const formPanel=panel;
   cleanupSurvey=bindSurveySession(frame,{
    perform:async(action,response)=>{
     const result=await performSurvey(survey,action,response);
     if(action!=='BOOTSTRAP'||!surveyBase||!performanceUid)return result;
     const draftScope=await surveyDraftScope(performanceUid).catch(()=>null);
     return {...result,draftScope};
    },
    feOrigin:surveyBase?appWindow.location.origin:SURVEY_FE_ORIGIN,
    isCurrent:()=>!disposed&&panel===formPanel&&isSurveySessionCurrent(),
    onView:view=>{
     if(view==='complete')finishSurvey();
     else dialog.dataset.surveyView=view;
    }
   });
   frame.src=(surveyBase||SURVEY_FE_ORIGIN+'/')+(survey==='stress'?'stress.html':'');
  }
  if(panel==='fePerformance'){
   const current=()=>!disposed&&ticket===renderId&&panel==='fePerformance'&&isSurveySessionCurrent();
   body.innerHTML='<div data-fe-performance><p role="status">Carregando desempenho…</p></div>';
   const host=body.querySelector('[data-fe-performance]');
   void Promise.all([import('./fe-performance-data.js'),import('./fe-performance-ui.js')]).then(([data,ui])=>{
    if(!current())return;
    const repository=data.createFePerformanceRepository({uid:performanceUid,isCurrent:current,request:()=>performSurvey(undefined,'GET_PERFORMANCE')});
    cleanupIndicators=ui.mountFePerformanceModule(host,{repository,isCurrent:current});
   }).catch(()=>{if(current())host.textContent='Não foi possível confirmar o Desempenho FE.';});
  }
  if(panel==='epidemiological'&&(access.epidemiological===true||invitedRegistration(panel))){
   const current=()=>!disposed&&ticket===renderId&&panel==='epidemiological'&&isSurveySessionCurrent();
   dialog.dataset.surveyView='intro';
   body.innerHTML='<div data-epidemiological></div>';
   const host=body.querySelector('[data-epidemiological]');
   void import('./epidemiological-ui.js').then(({mountEpidemiologicalSurvey})=>{
    if(current())cleanupRegistration=mountEpidemiologicalSurvey(host,{
     request:(action,input,signal)=>performRegistration('epidemiological',action,input,signal),
     onComplete:()=>{if(current())finishSurvey();}
    });
   }).catch(()=>{if(current())host.textContent='Não foi possível preparar o cadastro. Volte e tente novamente.';});
  }
  if(panel==='professional'&&surveyForPanel(panel)){
   body.innerHTML='<p role="status">Toque em <strong>Usar nesta convocação</strong> para incluir o link do Cadastro Profissional.</p>';
  }else if(panel==='professional'&&(profilePanelAllowed(panel)||invitedRegistration(panel))){
   body.innerHTML='<p role="status">Preparando cadastro…</p>';const activePanel=panel;
   void import('./registration-ui.js').then(({mountInstitutionalRegistration})=>{if(disposed||ticket!==renderId||panel!==activePanel)return;cleanupRegistration=mountInstitutionalRegistration(body,{request:performRegistration,isCurrent:()=>!disposed&&ticket===renderId&&panel===activePanel&&isSurveySessionCurrent()});}).catch(()=>{if(!disposed&&ticket===renderId)body.innerHTML='<p role="alert">Não foi possível preparar o cadastro. Volte e tente novamente.</p>';});
  }
  if(panel!=='professional'&&surveyForPanel(panel)&&!profilePanelAllowed(panel))body.replaceChildren();
  back.textContent=(isRopPanel(panel)?ropController:strategicController)?.entryOpen?'VOLTAR AO PAINEL':selectionEntry()? 'VOLTAR À CONVOCAÇÃO':spec.parent?'VOLTAR':'HOME';body.scrollTop=0;onPanelChange(panel);
  surveyHash=appWindow.location.hash;
  dialog.querySelector('#management-hub-title').focus({preventScroll:true});
 };
 const makeController=(selected,rop)=>{
  const connect=rop?openRopRepository:openStrategicRepository;
  const create=rop?createRopIndicatorController:createStrategicIndicatorController;
  const name=rop?'rop-'+selected:selected;
  const allowed=id=>id===selected&&panelFolderAllowed(name);
  return connect&&create({
   indicatorAllowed:allowed,openRepository:current=>connect(current,allowed),now,
   onChange:()=>{
    const restoreYear=root.ownerDocument.activeElement?.hasAttribute?.('data-strategic-year');
    render();if(restoreYear)body.querySelector('[data-strategic-year]')?.focus({preventScroll:true});
   },
   isCurrent:()=>!disposed&&isSurveySessionCurrent()&&panel===name&&profilePanelAllowed(name)&&panelFolderAllowed(name)
  });
 };
 const finishSurvey=()=>{
  const activity=progressKey(panel);
  if(activity)activityStatus.set(activity,{value:'complete',checkedAt:Date.now()});
  if(onFormReturn){onFormReturn(true);return;}
  panel='enquetes';render();
  const notice=document.createElement('p');
  notice.className='management-survey-confirmation';notice.setAttribute('role','status');
  notice.textContent='Sua participação foi registrada.';
  body.prepend(notice);
 };
 const selectionEntry=()=>surveySelection&&['enquetes','surveys'].includes(panel);
 const goBack=()=>{
  if(monthlyEntryMenu){
   monthlyEntryMenu=false;
   if(panel==='ropIndicators'||panel==='strategicIndicators'){render();return;}
  }
  const controller=isRopPanel(panel)?ropController:strategicController;
  if(controller?.entryOpen){if(controller.closeEntry()){render();body.querySelector('[data-strategic-entry]')?.focus({preventScroll:true});}return;}
  if(selectionEntry()&&isSurveySessionCurrent()){surveySelection.cancel();return;}
  const activity=progressKey(panel);
  if(activity)activityStatus.delete(activity);
  if(onFormReturn){onFormReturn(false);return;}
  const fromRop=Boolean(panels[panel].ropId),parent=panels[panel].parent;
  if(parent){
   const previous=panel;
   panel=parent;
   render();
   const indicatorButton=fromRop?body.querySelector('[data-indicator-open="'+previous+'"]'):null;
   if(indicatorButton)indicatorButton.focus();
   else if(parent==='qualityIndicators'||parent==='strategicIndicators'||parent==='ropIndicators'||parent.startsWith('rop-area-')){
    const index=panels[parent].items.findIndex(item=>item.panel===previous);
    body.querySelector('[data-hub-item="'+index+'"]')?.focus();
   }
  }else onExit();
 };
 const click=event=>{
  const indicatorButton=event.target.closest('[data-indicator-open]');
  if(indicatorButton&&!indicatorButton.disabled){
   const destination=indicatorButton.dataset.indicatorOpen;
   if(!panels[panel].ropAreaId||panels[destination]?.parent!==panel||!panels[destination]?.ropId||!profilePanelAllowed(destination)||!panelFolderAllowed(destination))return;
   panel=destination;render();return;
  }
  const button=event.target.closest('[data-hub-item]');if(!button||button.disabled)return;
  const items=panels[panel].items;
  const item=resolveItem(items?.[Number(button.dataset.hubItem)]);
  if(!item||!itemNavigable(item)||folderControls&&!panelFolderAllowed(item.panel||item.route))return;
  if(panel==='results'&&['strategicIndicators','ropIndicators'].includes(item.panel)&&showQuarters&&panelFolderAllowed(item.panel)&&panelFolderAllowed('results')&&folderAllowed('indicadores')){
   void openQuarters(button,item.panel==='ropIndicators'?'rops':'strategy','',{},renderId);
   return;
  }
  if(panel==='qualityIndicators'&&panels[item.panel]?.periodicity&&showQuarters&&panelFolderAllowed('results')&&panelFolderAllowed(item.panel)&&folderAllowed('indicadores')){
   void openQuarters(button,'quality',item.panel,{},renderId);
   return;
  }
  if(teamQuarter(item.panel)){
   if(panelFolderAllowed(item.panel))void openQuarters(button,teamQuarter(item.panel),'',{},renderId);
   return;
  }
  if(item.panel){panel=item.panel;render();}
  else if(item.route)onNavigate(item.route);
 };
 const backClick=()=>{if(!cleanupRegistration.goBack?.(goBack))goBack();};
 const cancel=event=>{
  // File and camera inputs also emit a bubbling cancel event.
  if(event.target!==dialog)return;
  event.preventDefault();
  if(dialog.dataset.surveyView!=='questions')backClick();
 };
 const close=()=>{if(!disposed)onExit();};
 body.addEventListener('click',click);back.addEventListener('click',backClick);dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',close);
 render();if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
 const cleanup=()=>{disposed=true;closeQuarters?.();strategicController?.dispose();ropController?.dispose();activityRequest?.abort();renderId++;cleanupYearEnd();cleanupRegistration();cleanupIndicators();cleanupSurvey();body.removeEventListener('click',click);back.removeEventListener('click',backClick);dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',close);if(dialog.open&&typeof dialog.close==='function')dialog.close();root.replaceChildren();};
 cleanup.enableAssignedGroups=()=>{
  if(disposed||access.groups||access.assignedGroups)return;
  // Keep the personal evaluation route for staff who already use this panel.
  if(peopleManagementAllowed()){
   access.assignedGroups=true;
   if(panel==='managementGroups')render();
  }else{
   access.groups=true;
   if(panel==='home')render();
  }
 };
 cleanup.canPreserveSurveyView=()=>!disposed&&dialog.open&&dialog.dataset.surveyView==='questions'&&
  participantSurveyPanels.includes(panel)&&appWindow.location.hash===surveyHash&&isSurveySessionCurrent()&&
  (panelFolderAllowed(panel)||!folderControls&&folderState(panelFolders[panel])===null);
 return cleanup;
}
