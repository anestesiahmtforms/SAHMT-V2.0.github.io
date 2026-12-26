import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {attachYearPicker,currentSahmtYear} from '../src/year-picker.js';
import {renderOperationalFolderDirectory} from '../src/operational-folder-directory.js';
import {renderStrategicOverview,renderStrategicIndicator,strategicIndicatorYear,createStrategicIndicatorController} from '../src/strategic-indicator-ui.js';
import {renderRopOverview,renderRopIndicator,createRopIndicatorController} from '../src/rop-indicator-ui.js';
import {canUseManagementPilot,canUseGovernanceHub} from '../src/management-pilot.js';
import {professionalProgress,vaccinationProgress} from '../src/governance-activity-progress.js';
import {periodKey,periodOptions,quarterlyIndicators,quarterlyDisplayFamily} from '../src/quarterly-catalog.js';
// Use the configured test identity without reproducing a mailbox in this fixture.
const pilotMailbox=canUseManagementPilot.toString().match(/===\s*'([^']+@[^']+)'/)?.[1];
const pilot=()=>({status:'signed-in',user:{uid:'synthetic',email:pilotMailbox,emailVerified:true},profile:{uid:'synthetic',email:pilotMailbox,active:true,access:true,role:'temporario',permissions:{}}});
// Deterministically generate format-valid dummy data solely for the validation test.
const fixtureCpf=()=>{
 const digits=[1,2,3,4,5,6,7,8,9];
 while(digits.length<11)digits.push((digits.reduce((sum,d,i)=>sum+d*(digits.length+1-i),0)*10%11)%10);
 return digits.join('');
};

test('professional progress validates the saved variant, required fields and identity',()=>{
 const record={uid:'synthetic',cycle:'2026',version:1,formVariant:'resident',truth:true,answers:{
  fullName:'Pessoa Sintética', birthDate:'1980-01-01', cpf:fixtureCpf(), crm:String(1), phone:'0'.repeat(11),
  managementAreas:['area-gestao-de-documentos','area-gestao-de-pessoas'],surgicalAreas:['GENERAL']
 }};
 assert.equal(professionalProgress(record,'synthetic'),'complete');
 assert.equal(professionalProgress(record,'different-user'),null);
 assert.equal(professionalProgress({...record,answers:{...record.answers,managementAreas:['area-gestao-de-pessoas']}},'synthetic'),'incomplete');
 assert.equal(professionalProgress(null,'synthetic'),'incomplete');
});

test('vaccination progress requires a valid saved record and makes no receipt request',async()=>{
 const record={uid:'synthetic',year:2026,version:1,truth:true,awareness:true,declaration:'UP_TO_DATE',
  states:{hepatitisB:'UPDATED',tetanus:'UPDATED',mmr:'PENDING',influenza:'UNKNOWN'}};
 const read=value=>vaccinationProgress({
  api:async(action,input)=>{assert.deepEqual([action,input],['BOOTSTRAP',{year:2026}]);return {record:value};}
 },'synthetic',2026);
 assert.equal(await read(null),'incomplete');
 assert.equal(await read({...record,truth:false}),'incomplete');
 assert.equal(await read({...record,uid:'another-person'}),null);
 assert.equal(await read({...record,year:2027}),null);
 assert.equal(await read({...record,declaration:'NO_PROOF'}),'complete');
 assert.equal(await read(record),'complete');
});
test('pilot requires the verified account, matching profile, and active approved session',()=>{
 assert.equal(canUseManagementPilot(pilot()),true);
 for(const change of [s=>s.user.email='other@example.test',s=>s.user.emailVerified=false,s=>s.profile.email='other@example.test',s=>s.profile.uid='other',s=>s.profile.active=false,s=>s.profile.access=false,s=>s.status='auth-limited']){const s=pilot();change(s);assert.equal(canUseManagementPilot(s),false);}
 const admin=pilot();admin.user.email='owner@example.test';admin.profile.role='administrador_app';assert.equal(canUseManagementPilot(admin),true);admin.profile.active=false;assert.equal(canUseManagementPilot(admin),false);
});
import {governanceIcon as icon,governancePanels as panels,governancePanelFolders as panelFolders} from '../src/governance-navigation.js';

function hub(access={},initialPanel='home',syncStatusElement=null,climateEnabled=false,folderAllowed=()=>true){
 const syncHost={append(element){this.child=element;}},handlers={},heading={focus(){},setAttribute(_name,value){this.folderState=value;}},headingIcon={innerHTML:''},body={innerHTML:'',scrollTop:0,querySelector:()=>null,addEventListener:(n,fn)=>handlers[n]=fn},back={addEventListener:(n,fn)=>handlers['back-'+n]=fn},dialog={dataset:{},querySelector:s=>s==='[data-comm-origin]'?null:s==='[data-hub-sync]'?syncHost:s==='[data-hub-body]'?body:s==='[data-hub-back]'?back:s==='#management-hub-title'?heading:s==='[data-hub-heading-icon]'?headingIcon:{},addEventListener(){},showModal(){}},root={ownerDocument:{defaultView:{location:{hash:'#/management-hub'}}},querySelector:()=>dialog};
 const navigations=[],ctx=vm.createContext({icon,panels,panelFolders,attachYearPicker,currentSahmtYear,renderOperationalFolderDirectory,renderStrategicOverview,renderStrategicIndicator,strategicIndicatorYear,createStrategicIndicatorController,renderRopOverview,renderRopIndicator,createRopIndicatorController,operationalContentAllowed:()=>true});vm.runInContext(readFileSync(new URL('../src/management-hub.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/^export /gm,''),ctx);ctx.mountManagementHub(root,{access,initialPanel,communicationAllowed:access.communication===true,syncStatusElement,climateEnabled,folderAllowed,onExit(){navigations.push('home');},onNavigate:route=>navigations.push(route)});return {dialog,body,handlers,navigations,heading,headingIcon,root,back,syncHost};
}
function clickItem(view, index) {
 view.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?{disabled:false,dataset:{hubItem:String(index)}}:null}});
}
function clickRopIndicator(view,id) {
 view.handlers.click({target:{closest:selector=>selector==='[data-indicator-open]'?{disabled:false,dataset:{indicatorOpen:'rop-'+id}}:null}});
}

test('inactive ROP directory retains its existing leaf return focus without rendering charts',()=>{
 const view=hub({records:true},'ropIndicators',null,false,id=>id!=='registros'&&!id.startsWith('registros/'));
 clickItem(view,0);clickItem(view,0);
 assert.equal(view.dialog.dataset.panel,'rop-responsabilizacao-qualidade');
 assert.doesNotMatch(view.body.innerHTML,/data-rop-detail|data-qm-column/);
 let focused=false;
 view.body.querySelector=selector=>selector==='[data-hub-item="0"]'?{focus(){focused=true;}}:null;
 view.handlers['back-click']();
 assert.equal(view.dialog.dataset.panel,'rop-area-cultura');
 assert.equal(focused,true);
});

test('Pesquisas shows climate and stress for authorized participants',()=>{
 const released=hub({institutionalSurveys:true,participantSurveys:true},'enquetes',null,true);
 assert.doesNotMatch(released.body.innerHTML,/href=|uid=|email=|token=/);
 assert.match(released.body.innerHTML,/PESQUISA DE CLIMA ORGANIZACIONAL/);
 assert.match(released.body.innerHTML,/AVALIAÇÃO DE ESTRESSE E FADIGA/);
 for(const panel of ['general','institutional']) {
  const otherProfile=hub({institutionalSurveys:true,surveys:true},panel,null,true);
  assert.doesNotMatch(otherProfile.body.innerHTML,/PESQUISA DE CLIMA|AVALIAÇÃO DE ESTRESSE/);
 }
 assert.doesNotMatch(hub({surveys:true,participantSurveys:true},'institutional',null,false).body.innerHTML,/PESQUISA DE CLIMA|AVALIAÇÃO DE ESTRESSE/);
 assert.doesNotMatch(hub({institutionalSurveys:true,fePerformance:true},'enquetes',null,false).body.innerHTML,/DESEMPENHO FE/);
 const tools=hub({institutionalSurveys:true,vacations2027:true,professional:true},'surveys',null,false);
 assert.deepEqual([...tools.body.innerHTML.matchAll(/class="management-hub-label">([^<]+)/g)].map(match=>match[1]),['PESQUISAS','CONSULTAS DE ESCALAS','FERRAMENTAS - ANESTESIA']);
 clickItem(tools,2);
 assert.match(tools.body.innerHTML,/ANTICOAGULANTES E BLOQUEIOS/);
 assert.match(tools.body.innerHTML,/Classificação de Mallampati/);
 assert.equal(panels.neuroaxis.title,'ANTICOAGULANTES E BLOQUEIOS');
 tools.handlers['back-click']();
 assert.equal(tools.dialog.dataset.panel,'surveys');
});
test('approved users can open Pesquisas before any individual survey is granted',()=>{
 const access={surveyDirectory:true};
 const view=hub(access);
 clickItem(view,0);
 assert.equal(view.dialog.dataset.panel,'surveys');
 assert.match(view.body.innerHTML,/management-hub-label">PESQUISAS</);
 assert.doesNotMatch(view.body.innerHTML,/CONSULTAS DE ESCALAS|FERRAMENTAS - ANESTESIA/);
 clickItem(view,0);
 assert.equal(view.dialog.dataset.panel,'enquetes');
 assert.match(view.body.innerHTML,/Nenhuma pesquisa disponível para o seu perfil/);
 assert.doesNotMatch(view.body.innerHTML,/data-hub-item/);
 assert.equal(hub(access,'enquetes').dialog.dataset.panel,'enquetes');
 assert.equal(hub(access,'climateForm',null,true).dialog.dataset.panel,'home');
 assert.equal(hub({},'enquetes').dialog.dataset.panel,'home');
});
test('inactive folders stay visible while profile gates hide restricted content',()=>{
 const publicAccess={institutionalSurveys:true,fePerformance:true};
 const folderAllowed=id=>!id.startsWith('consultas');
 const view=hub(publicAccess,'enquetes',null,true,folderAllowed);
 assert.match(view.body.innerHTML,/DESEMPENHO FE/);
 assert.doesNotMatch(view.body.innerHTML,/ACESSO RESTRITO|ACESSO GERAL/);
 clickItem(view,panels.enquetes.items.findIndex(item=>item.panel==='fePerformance'));
 assert.equal(view.dialog.dataset.panel,'fePerformance');
 assert.equal(view.heading.folderState,'inactive'); assert.doesNotMatch(view.body.innerHTML,/Pasta inativa|role="status"/);
 assert.doesNotMatch(view.body.innerHTML,/data-fe-performance|iframe/);
 const effective=hub({...publicAccess,participantSurveys:true},'enquetes',null,true,folderAllowed);
 assert.match(effective.body.innerHTML,/data-hub-item="1"/);
 assert.doesNotMatch(effective.body.innerHTML,/data-hub-item="1" disabled/);
 assert.match(effective.body.innerHTML,/PESQUISA DE CLIMA ORGANIZACIONAL/);
 assert.match(effective.body.innerHTML,/AVALIAÇÃO DE ESTRESSE E FADIGA/);
 const direct=hub({...publicAccess,participantSurveys:true},'climateForm',null,true,folderAllowed);
 assert.equal(direct.dialog.dataset.panel,'climateForm');
 assert.equal(direct.heading.folderState,'inactive'); assert.doesNotMatch(direct.body.innerHTML,/Pasta inativa|role="status"/);
 assert.doesNotMatch(direct.body.innerHTML,/iframe/);
 assert.equal(hub(publicAccess,'climateForm',null,true,folderAllowed).dialog.dataset.panel,'home');
});
test('the individual climate policy does not close the stress or registration buttons',()=>{
 const access={participantSurveys:true,professional:true,epidemiological:true};
 const view=hub(access,'enquetes',null,true,id=>id!=='consultas/pesquisas/clima');
 const state=(panel,expected)=>{
  const index=panels.enquetes.items.findIndex(item=>item.panel===panel);
  assert.match(view.body.innerHTML,new RegExp('data-hub-item="'+index+'" data-folder-state="'+expected+'"'));
 };
 state('climateForm','inactive');
 for(const panel of ['stressForm','professional','epidemiological'])state(panel,'active');
 const registrations=hub({professional:true,epidemiological:true},'enquetes',null,true);
 assert.equal((registrations.body.innerHTML.match(/data-hub-item=/g)||[]).length,2);
 assert.doesNotMatch(registrations.body.innerHTML,/PESQUISA DE CLIMA|AVALIAÇÃO DE ESTRESSE|MEU HISTÓRICO VACINAL|DESEMPENHO FE/);
});
test('Pesquisas opens vaccination directly, excludes dosimetry and respects folder blocking',()=>{
 const access={institutionalSurveys:true,biosafety:true};
 const allowed=hub(access,'enquetes');
 assert.match(allowed.body.innerHTML,/MEU HISTÓRICO VACINAL/);
 assert.doesNotMatch(allowed.body.innerHTML,/BIOSSEGURANÇA|DOSIMETRIA|MANUAL/);
 assert.doesNotMatch(hub({institutionalSurveys:true},'institutional').body.innerHTML,/MEU HISTÓRICO VACINAL/);
 assert.equal(hub({institutionalSurveys:true},'dosimetryHistory').dialog.dataset.panel,'home');
 const oldLink=hub(access,'biosafety');assert.equal(oldLink.dialog.dataset.panel,'enquetes');
 const paused=hub(access,'enquetes',null,true,id=>!id.startsWith('consultas'));
 assert.match(paused.body.innerHTML,/data-hub-item="0"[^]*MEU HISTÓRICO VACINAL/);
 assert.doesNotMatch(paused.body.innerHTML,/data-hub-item="0" disabled/);
 paused.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?{dataset:{hubItem:'0'}}:null}});
 assert.equal(paused.dialog.dataset.panel,'vaccinationHistory');
 assert.equal(paused.heading.folderState,'inactive'); assert.doesNotMatch(paused.body.innerHTML,/Pasta inativa|role="status"/);
 allowed.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?{dataset:{hubItem:'0'}}:null}});
 assert.equal(allowed.dialog.dataset.panel,'vaccinationHistory');
 allowed.handlers['back-click']();assert.equal(allowed.dialog.dataset.panel,'enquetes');
});

test('FE performance is available only inside FE institutional surveys',()=>{
 assert.equal(panels.fdPerformance,undefined);
 assert.equal(panels.fePerformance.parent,'enquetes');
 assert.equal(panels.sahmtPerformance,undefined);
 assert.equal(panels.home.items.some(item=>['fdPerformance','fePerformance'].includes(item.panel)),false);
 assert.equal(panels.surveys.items.some(item=>item.label==='Desempenho FE'&&item.panel==='fePerformance'),false);
 assert.equal(panels.results.items.some(item=>['fdPerformance','fePerformance'].includes(item.panel)),false);
 assert.doesNotMatch(hub({surveys:true},'surveys').body.innerHTML,/Desempenho FE/);
 assert.doesNotMatch(hub({surveys:true,fePerformance:true},'surveys').body.innerHTML,/Desempenho FE/);
 assert.match(hub({institutionalSurveys:true,fePerformance:true},'enquetes',null,true).body.innerHTML,/DESEMPENHO FE/);
 for(const name of ['fdPerformance','fePerformance'])assert.equal(hub({},name).dialog.dataset.panel,'home');
});

test('common users do not see performance and deep links cannot open paused subpanels',()=>{
 for(const initialPanel of ['home','records','indicators','results','surveys','institutional','climateForm','stressForm','vacations2027']){const h=hub({},initialPanel);assert.equal(h.dialog.dataset.panel,'home');assert.equal((h.body.innerHTML.match(/data-hub-item=/g)||[]).length,2);assert.equal((h.body.innerHTML.match(/ disabled /g)||[]).length,2);}
 const h=hub({groups:true,performance:true,records:true,results:true,surveys:true,qmentum:true});assert.doesNotMatch(h.body.innerHTML,/ disabled /);
});
test('Governança header uses the existing Diamond seal while concentrating performance inside Indicators',()=>{
 const h=hub({groups:true,performance:true,records:true,results:true,surveys:true,qmentum:true});assert.equal(h.heading.textContent,'Governança');assert.ok(h.root.innerHTML.includes('</header><div class="management-hub-content-panel">'));assert.match(h.headingIcon.innerHTML,/img[^>]+selo-qga-accredited-qmentum-diamond\.png[^>]+alt="Diamond Qmentum"/);assert.equal((h.body.innerHTML.match(/data-hub-item=/g)||[]).length,3);
});
test('the same mandatory-indicators entry gives participants access to their team analyses',()=>{
 const folderAllowed=id=>id!=='registros/qmentum';
 const participant=hub({qmentumTeam:true,inactiveFolderNavigation:true},'home',null,false,folderAllowed);
 clickItem(participant,panels.home.items.findIndex(item=>item.panel==='results'));
 assert.equal(participant.dialog.dataset.panel,'results');
 assert.equal((participant.body.innerHTML.match(/Indicadores Obrigatórios/g)||[]).length,1);
 assert.match(participant.body.innerHTML,/data-hub-item="2" data-folder-state="active"/);
 clickItem(participant,2);
 assert.deepEqual(participant.navigations,['qmentum-team']);
 const admin=hub({records:true,qmentum:true,qmentumTeam:true},'records');
 clickItem(admin,2);
 assert.deepEqual(admin.navigations,['qmentum']);
});

test('Indicadores SAHMT includes all former records and opens each strategic indicator individually',()=>{
 assert.doesNotMatch(hub({records:true}).body.innerHTML,/REGISTROS DE INDICADORES/);
 assert.match(hub({records:true}).body.innerHTML,/PAINEL DE INDICADORES/);
 const h=hub({records:true,qmentum:true,clientSatisfaction:true},'indicators');
 assert.equal(h.dialog.dataset.panel,'results');
 assert.equal(h.heading.textContent,'Painel de Indicadores SAHMT');
 assert.deepEqual([...h.body.innerHTML.matchAll(/class="management-hub-label(?: management-hub-label--detail)?">([^<]+)/g)].map(match=>match[1]),
  ['Qualidade Assistencial','Indicadores Obrigatórios','Indicadores do Planejamento Estratégico',
   'Práticas Organizacionais (ROPs)']);
 clickItem(h,2);
 assert.deepEqual(h.navigations,['qmentum']);
 clickItem(h,3);
 assert.equal(h.dialog.dataset.panel,'strategicIndicators');
 const items=panels.strategicIndicators.items;
 const labels=[...h.body.innerHTML.matchAll(/data-strategic-title>([^<]+)/g)].map(match=>match[1]);
 assert.equal(labels.length,13);
 assert.equal((h.body.innerHTML.match(/data-strategic-card=/g)||[]).length,13);
 assert.doesNotMatch(h.body.innerHTML,/data-monthly-entry/);
 assert.doesNotMatch(h.body.innerHTML,/data-qm-column|data-strategic-entry/);
 assert.match(h.body.innerHTML,/sat-pick/);
 assert.doesNotMatch(h.body.innerHTML,/data-state="zero"|data-qm-rate-band/);
 assert.equal(new Set(items.map(item=>item.panel)).size,13);
 assert.equal(labels[0],'1 – Participação da equipe nas reuniões administrativas');
 assert.equal(labels[1],'3 – Faturamento');
 assert.equal(labels.at(-1),'14 – Cumprimento das recomendações do projeto Qmentum');
 for(const [index,item] of items.entries()){
  clickItem(h,index);
  assert.equal(h.dialog.dataset.panel,item.panel);
  assert.equal(h.heading.textContent,labels[index]);
  assert.equal(panelFolders[item.panel],'registros/estrategicos');
  assert.match(h.body.innerHTML,/data-strategic-detail/);
  assert.match(h.body.innerHTML,/Fórmula de cálculo/);
  assert.equal((h.body.innerHTML.match(/data-state="missing"/g)||[]).length,12);
  h.handlers['back-click']();
  assert.equal(h.dialog.dataset.panel,'strategicIndicators');
 }
 h.handlers['back-click']();
 assert.equal(h.dialog.dataset.panel,'results');
 const restricted=hub({records:true},'records');
 clickItem(restricted,2);
 assert.deepEqual(restricted.navigations,[]);
 clickItem(restricted,3);
 assert.equal(restricted.dialog.dataset.panel,'strategicIndicators');
 assert.equal(hub({records:true},'strategicIndicators').dialog.dataset.panel,'strategicIndicators');
 assert.equal(hub({},'strategicIndicators').dialog.dataset.panel,'home');
 assert.equal(hub({},items[0].panel).dialog.dataset.panel,'home');
 const inactive=hub({records:true,inactiveFolderNavigation:true},'strategicIndicators',null,false,id=>id!=='registros'&&!id.startsWith('registros/'));
 assert.equal((inactive.body.innerHTML.match(/data-hub-item=/g)||[]).length,13);
 assert.doesNotMatch(inactive.body.innerHTML,/data-strategic-card|data-qm-column/);
 clickItem(inactive,0);
 assert.doesNotMatch(inactive.body.innerHTML,/data-strategic-detail|data-qm-column/);
 clickItem(h,4);
 assert.equal(h.dialog.dataset.panel,'ropIndicators');
 assert.doesNotMatch(h.body.innerHTML,/data-rop-card|data-qm-column/);
 const areas=panels.ropIndicators.items;
 assert.equal(areas.length,6);
 assert.deepEqual(areas.map(({panel})=>panels[panel].items.length),[4,7,4,4,2,1]);
 const ids=new Set();
 for(const [areaIndex,{panel}] of areas.entries()){
  clickItem(h,areaIndex);
  assert.equal(h.dialog.dataset.panel,panel);
  assert.equal((h.body.innerHTML.match(/data-rop-card=/g)||[]).length,panels[panel].items.length);
  for(const [itemIndex,item] of panels[panel].items.entries()){
   clickRopIndicator(h,panels[item.panel].ropId);
   assert.equal(h.dialog.dataset.panel,item.panel);
   assert.equal(h.heading.textContent,item.label);
   assert.match(h.body.innerHTML,/data-rop-detail/);
   assert.match(h.body.innerHTML,/Fórmula de cálculo/);
   ids.add(panels[item.panel].ropId);
   h.handlers['back-click']();
   assert.equal(h.dialog.dataset.panel,panel);
  }
  h.handlers['back-click']();
 }
 assert.equal(ids.size,22);
 clickRopIndicator(h,'responsabilizacao-qualidade');
 assert.equal(h.dialog.dataset.panel,'ropIndicators');
});

test('client satisfaction appears only under quality indicators',()=>{
 const h=hub({clientSatisfaction:true,satisfactionResults:true},'records');
 assert.equal(h.dialog.dataset.panel,'results');
 assert.equal(panels.otherIndicators,undefined);
 assert.equal(panelFolders.otherIndicators,undefined);
 assert.doesNotMatch(h.body.innerHTML,/OUTROS INDICADORES/);
 assert.equal(hub({clientSatisfaction:true},'otherIndicators').dialog.dataset.panel,'qualityIndicators');
 clickItem(h,0);
 assert.equal(h.dialog.dataset.panel,'qualityIndicators');
 assert.equal(panels.qualityIndicators.items[0].label,'PESQUISA DE SATISFAÇÃO DO CLIENTE - SAHMT');
 assert.deepEqual(panels.qualityIndicators.items.slice(1).map(item=>item.panel),[
  'pesquisa-cultura-qualidade-seguranca','pesquisa-politica-comunicacao',
  'mapa-de-risco','relatorios-trimestrais-de-seguranca','plano-de-seguranca-do-paciente'
 ]);
 for(const [id,prefix,count] of [['mapa-de-risco','ano-2026-',1],['pesquisa-politica-comunicacao','ano-2026-',1],['pesquisa-cultura-qualidade-seguranca','ano-2026-',1],['relatorios-trimestrais-de-seguranca','tri-2026-1-',4],['plano-de-seguranca-do-paciente','ano-2026-',1]]){
  const definition=quarterlyIndicators.find(item=>item.id===id);
  assert.equal(quarterlyDisplayFamily(definition),'quality');
  assert.equal(periodKey(definition,2026,1),prefix+id);
  assert.equal(periodOptions(definition).length,count);
  assert.equal(panelFolders[id],definition.path);
 }
 for(const [index,item] of panels.qualityIndicators.items.slice(1).entries()){
  clickItem(h,index+1);
  assert.equal(h.dialog.dataset.panel,item.panel);
  assert.equal(h.dialog.dataset.indicatorPanel,'detail');
  h.handlers['back-click']();
  assert.equal(h.dialog.dataset.panel,'qualityIndicators');
 }
 assert.equal(hub({},'clientSatisfaction2026').dialog.dataset.panel,'home');
});

test('Governance HOME exits to the main home; a subpanel returns one level first',()=>{
 const h=hub({records:true},'records');assert.equal(h.back.textContent,'VOLTAR');h.handlers['back-click']();
 assert.equal(h.dialog.dataset.panel,'home');assert.equal(h.back.textContent,'HOME');assert.deepEqual(h.navigations,[]);
 h.handlers['back-click']();assert.deepEqual(h.navigations,['home']);
});

test('Governance keeps the live synchronization control visible in its modal header and subpanels',()=>{
 const syncStatusElement={id:'outbox-status',innerHTML:'<button>OFFLINE — OPERANDO LOCALMENTE</button>'};
 const h=hub({records:true},'home',syncStatusElement);
 assert.equal(h.syncHost.child,syncStatusElement);
 assert.match(h.root.innerHTML,/<header[^>]*>.*identity-card__user-row.*data-hub-sync.*<\/header>/);
 h.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?({disabled:false,dataset:{hubItem:String(panels.home.items.findIndex(item=>item.panel==='results'))}}):null}});
 assert.equal(h.dialog.dataset.panel,'results');
 assert.equal(h.syncHost.child,syncStatusElement);
 syncStatusElement.innerHTML='<button class="sync-status-button--synced">✓</button>';
 assert.match(h.syncHost.child.innerHTML,/✓/);
});

test('Pesquisas opens directly from the parent menu and old links resolve to the same list',()=>{
 const access={institutionalSurveys:true,professional:true,epidemiological:true};
 const h=hub(access,'surveys',null,true);
 clickItem(h,0);
 assert.equal(h.dialog.dataset.panel,'enquetes');
 assert.match(h.body.innerHTML,/CADASTRO PROFISSIONAL/);
 assert.match(h.body.innerHTML,/CADASTRO EPIDEMIOLÓGICO/);
 assert.doesNotMatch(h.body.innerHTML,/ACESSO RESTRITO|ACESSO GERAL|href=|PESQUISA DE CLIMA|AVALIAÇÃO DE ESTRESSE/);
 for(const alias of ['institutional','general']) {
  const old=hub(access,alias,null,true);
  assert.equal(old.dialog.dataset.panel,'enquetes');
  assert.equal(old.body.innerHTML,h.body.innerHTML);
 }
 h.handlers['back-click']();
 assert.equal(h.dialog.dataset.panel,'surveys');
});

test('Governance opens for every approved identity without granting protected destinations',()=>{
 for(const role of ['gestor','coordenador','anestesiologista','temporario']){const common=pilot();common.profile.role=role;common.user.email='common@example.invalid';common.profile.email=common.user.email;assert.equal(canUseGovernanceHub(common),true);assert.equal(canUseManagementPilot(common),false);}
 assert.equal(canUseGovernanceHub(pilot()),true);
 for(const change of [s=>s.user.emailVerified=false,s=>s.profile.email='other@example.invalid',s=>s.profile.uid='other',s=>s.profile.access=false]){const current=pilot();change(current);assert.equal(canUseGovernanceHub(current),false);}
 for(const permissions of [{admin:true},{}]){const admin=pilot();admin.user.email='owner@example.invalid';admin.profile.email=admin.user.email;admin.profile.role=permissions.admin?'anestesiologista':'administrador_app';admin.profile.permissions=permissions;assert.equal(canUseGovernanceHub(admin),true);admin.profile.active=false;assert.equal(canUseGovernanceHub(admin),false);}
});

test('schedule access opens its menu while other survey panels retain their previous gate',()=>{
 const h=hub({yearEndSchedule:true},'home');
 assert.equal((h.body.innerHTML.match(/ disabled /g)||[]).length,1);
 h.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?({disabled:false,dataset:{hubItem:String(panels.home.items.findIndex(item=>item.panel==='surveys'))}}):null}});
 assert.equal(h.dialog.dataset.panel,'surveys');assert.match(h.body.innerHTML,/CONSULTAS/);assert.doesNotMatch(h.body.innerHTML,/PESQUISAS|FERRAMENTAS/);
 assert.equal((h.body.innerHTML.match(/data-hub-item=/g)||[]).length,1);
 h.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?({disabled:false,dataset:{hubItem:'1'}}):null}});
 assert.equal(h.dialog.dataset.panel,'consultations');assert.match(h.body.innerHTML,/ESCALA DE FINAL DE ANO/);assert.match(h.body.innerHTML,/management-hub-button--festive/);
});

test('performance buttons are absent when their administrator access is denied',()=>{
 assert.doesNotMatch(hub({groups:true,records:true,surveys:true}).body.innerHTML,/management-hub-label">Desempenho/);
 assert.doesNotMatch(hub({records:true},'records').body.innerHTML,/Desempenho FC/);
 assert.doesNotMatch(hub({records:true,fcPerformance:true},'records').body.innerHTML,/Desempenho FC/);
 assert.doesNotMatch(hub({performance:true}).body.innerHTML,/management-hub-label">Desempenho/);
});

test('vacation-only access opens FE without allowing survey forms or performance',()=>{
 const h=hub({vacations2027:true},'surveys');assert.equal(h.dialog.dataset.panel,'surveys');assert.match(h.body.innerHTML,/CONSULTAS/);assert.match(hub({vacations2027:true},'consultations').body.innerHTML,/ESCALA DE FÉRIAS/);assert.equal((h.body.innerHTML.match(/data-hub-item=/g)||[]).length,1);assert.doesNotMatch(h.body.innerHTML,/Desempenho FE/);
 for(const panel of ['enquetes','institutional','tools','professional','epidemiological','climateForm','general','results','records'])assert.equal(hub({vacations2027:true},panel).dialog.dataset.panel,'home');
});

test('FE separates surveys and schedules according to profile permissions',()=>{
 const publicAccess={institutionalSurveys:true};
 const common=hub(publicAccess,'surveys');
 assert.equal((common.body.innerHTML.match(/data-hub-item=/g)||[]).length,1);
 assert.match(common.body.innerHTML,/FERRAMENTAS/);
 assert.doesNotMatch(common.body.innerHTML,/>PESQUISAS</);
 for(const panel of ['professional','epidemiological','yearEnd','vacations2027'])assert.equal(hub(publicAccess,panel).dialog.dataset.panel,'home');
 const team=hub({...publicAccess,surveys:true,epidemiological:true,yearEndSchedule:true,vacations2027:true},'surveys');
 assert.equal((team.body.innerHTML.match(/data-hub-item=/g)||[]).length,3);
 const restricted=hub({...publicAccess,surveys:true,epidemiological:true,yearEndSchedule:true,vacations2027:true},'institutional');
 assert.equal((restricted.body.innerHTML.match(/data-hub-item=/g)||[]).length,2);
 assert.doesNotMatch(restricted.body.innerHTML,/ESCALA/);
 assert.doesNotMatch(restricted.body.innerHTML,/PESQUISA DE CLIMA/);
});

test('Governança orders the modules and hides Grupos de Gestão even when an ordinary member can browse inactive folders',()=>{
 const permissions={institutionalSurveys:true,records:true,functional:true,results:true,inactiveFolderNavigation:true};
 const admin=hub({...permissions,groups:true,communication:true,fiControl:true});
 const common=hub(permissions,'home',null,false,id=>id!=='gestao');
 const labels=view=>[...view.body.innerHTML.matchAll(/class="management-hub-label">([^<]+)/g)].map(match=>match[1]);
 const first=['ATIVIDADES E FERRAMENTAS','FUNCIONAL','PAINEL DE INDICADORES'];
 assert.deepEqual(labels(admin),[...first,'Grupos de Gestão','CENTRAL DE COMUNICAÇÃO','CENTRAL ADMINISTRATIVA E IA']);
 assert.deepEqual(labels(common),first);
 const group=String(panels.home.items.findIndex(item=>item.route==='management'));
 common.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?{dataset:{hubItem:group}}:null}});
 admin.handlers.click({target:{closest:selector=>selector==='[data-hub-item]'?{dataset:{hubItem:group}}:null}});
 assert.deepEqual(common.navigations,[]);
 assert.deepEqual(admin.navigations,['management']);
});

test('Consolidated indicators preserve each legacy root, profile access and return path',()=>{
 const all={results:true,records:true,qmentum:true,clientSatisfaction:true,satisfactionResults:true,peopleIndicators:true};
 const full=hub(all,'results');
 assert.equal((full.body.innerHTML.match(/data-hub-item=/g)||[]).length,5);
 const allowedOnlyRecords=hub(all,'records',null,false,id=>!id.startsWith('indicadores'));
 assert.match(allowedOnlyRecords.body.innerHTML,/Indicadores do Planejamento Estratégico/);
 assert.doesNotMatch(allowedOnlyRecords.body.innerHTML,/Qualidade Assistencial|Gestão Administrativa/);
 const allowedOnlyResults=hub(all,'results',null,false,id=>!id.startsWith('registros'));
 assert.match(allowedOnlyResults.body.innerHTML,/Qualidade Assistencial|Gestão Administrativa/);
 assert.doesNotMatch(allowedOnlyResults.body.innerHTML,/Indicadores do Planejamento Estratégico|Práticas Organizacionais|OUTROS INDICADORES/);
 const ordinary=hub({results:true,satisfactionResults:true,peopleIndicators:true},'results');
 assert.equal((ordinary.body.innerHTML.match(/data-hub-item=/g)||[]).length,2);
 assert.doesNotMatch(ordinary.body.innerHTML,/Indicadores Obrigatórios|Práticas Organizacionais/);
 for(const panel of ['strategicIndicators','ropIndicators','qualityIndicators']){
  assert.equal(panels[panel].parent,'results');
  assert.match(panelFolders[panel],panel==='qualityIndicators'?/^indicadores\//:/^registros\//);
  const h=hub(all,panel);h.handlers['back-click']();assert.equal(h.dialog.dataset.panel,'results');
 }
});
