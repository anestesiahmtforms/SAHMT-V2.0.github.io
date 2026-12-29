import test from 'node:test';import assert from 'node:assert/strict';
import {GRA_001_QUESTIONS,GRA_001_RECORD_ID,OCCURRENCE_IMPROVEMENT_QUESTION} from '../src/occurrence-questionnaire.js';
import {getOccurrenceForm,occurrenceOrderedInputFields,OCCURRENCE_CATALOG_SPECS} from '../src/occurrence-schema.js';
import {localDateKey,shiftDateKey} from '../src/schedule-date.js';
import {createServer} from 'vite';import {chromium,webkit} from 'playwright';
for(const engine of ['edge','webkit'])test(`${engine}: all ten occurrence buttons open; stalled direct categories remain cancellable`,{timeout:70000},async()=>{
 const catalogs=Object.fromEntries(Object.entries(OCCURRENCE_CATALOG_SPECS)
  .map(([key,{count}])=>[key,Array.from({length:count},(_,index)=>`Opção ${index+1}`)]));
 catalogs.TIPOS_INCIDENTES[15]='Evento anestésico';
 const stubs={
  'occurrence-data.js':`export function createOccurrenceRepository(){return {clear(){},list:async()=>{window.recentReads++;return [{formTitle:'Dilema Ético'}];},listAudit:async()=>{window.auditReads++;return [{formId:'F08',reportId:'synthetic',anonymous:false}];},loadCatalog:async()=>{window.calls++;if(window.hang)return new Promise(resolve=>window.release=()=>resolve({catalogs:{}}));return {catalogs:${JSON.stringify(catalogs)}};},
   save:async input=>{window.savedOccurrence=input;return {status:'saved',protocol:'GRA 004'};},
   listFollowups:async({after,origin})=>after?{entries:origin==='app'?[
      {id:'49de5878-28c7-40b5-81e6-f416d58b2433',formId:'F08',origin:'app',sequence:1,title:'Enquete de teste',
      preparedDescription:'Relato com questionário',classification:{},details:{},analysisStarted:true,responsesClosedAt:window.closedReplies?.['49de5878-28c7-40b5-81e6-f416d58b2433'],analysisClosed:!!window.pollResult,acknowledged:!!window.acknowledgement},
      {id:'ethical-finalized',formId:'F08',origin:'app',sequence:3,title:'Ocorrência finalizada',
      preparedDescription:'Relato finalizado',classification:{},details:{},analysisClosed:true,acknowledged:true}
    ]:[],next:null}:{entries:origin==='app'?
    [{id:'ethical-test',formId:'F08',origin:'app',sequence:2,title:'Dilema de teste',
      preparedDescription:window.preparations?.['ethical-test'],classification:{},details:{},analysisStarted:!!window.questionnaires?.['ethical-test'],
      analysisClosed:!!window.closedOther,acknowledged:!!window.closedOther},
     {id:'flow-case',formId:'F10',origin:'app',sequence:4,title:'Evento de teste',
      preparedDescription:window.preparations?.['flow-case'],analysisStarted:!!window.questionnaires?.['flow-case'],
      responsesClosedAt:window.closedReplies?.['flow-case'],analysisClosed:window.pollResult?.id==='flow-case'}]
    :origin==='hospital'&&window.followupPublished?
    [{id:'gr-1',formId:'F03',origin:'hospital',hospitalNumber:'1',title:'Evento externo',
      occurredOn:'2026-11-20',description:'Relato completo aqui',preparedDescription:window.preparations?.['gr-1'],classification:{},details:{},analysisStarted:!!window.questionnaires?.['gr-1'],responsesClosedAt:window.closedReplies?.['gr-1']}]
    :[],next:'next'},
   readAnalysis:async()=>null,listAnalyses:async({id})=>({entries:id==='gr-1'?
     [{analysis:{problem:'Linha um.\\nLinha dois.',cause:'Causa',review:'Revisão',correction:'Correção',plan:'Plano'}}]:[],next:null}),
   graAccess:async()=>false,descriptionAccess:async()=>window.canEditDescription===true,saveDescription:async(input)=>{window.descriptionEdit=input;return input.description;},
   readOccurrenceFollowup:async({id})=>({entry:{id,formId:id==='flow-case'?'F10':'F08',origin:'app',title:'Registro administrativo',
     description:'Relato original privado',createdAt:{toMillis:()=>Date.parse('2026-12-02T12:00:00Z')},details:{},classification:{}}}),
   readRegistrationReview:async({id})=>window.reviewLog?.[id]??null,
   reviewRegistration:async input=>{(window.reviewLog??={})[input.id]=input;},
   readPreparationContext:async({includeClinical})=>includeClinical?{age:'Oito meses'}:{},
   readAnalysisAttendance:async()=> '7319',
   readOccurrenceQuestionnaire:async({id})=>id===${JSON.stringify(GRA_001_RECORD_ID)}?
    {questions:${JSON.stringify(GRA_001_QUESTIONS)},revision:2}:
    window.questionnaires?.[id]?{questions:window.questionnaires[id],revision:window.questionnaireRevision??0,canReviseQuestions:true}:null,
   publishOccurrenceQuestionnaire:async({id,description,questions})=>{
     (window.preparations??={})[id]=description;(window.questionnaires??={})[id]=questions;return questions;
   },
   updateOccurrenceInteraction:async({id,description,questions})=>{
     window.preparations[id]=description;
     if(questions){window.questionnaires[id]=questions;window.questionnaireRevision=(window.questionnaireRevision??0)+1;}
     return {questions:window.questionnaires[id],revision:window.questionnaireRevision??0,canReviseQuestions:true};
   },
   closeOccurrenceResponses:async({id})=>{(window.closedReplies??={})[id]=true;},
   readOccurrenceResponse:async({id})=>!!window.responses?.[id],
   submitOccurrenceResponse:async input=>{(window.responses??={})[input.id]=input;return 'submitted';},
   readOccurrenceResult:async({id})=>window.pollResult?.id===id?{...window.pollResult,updatedAt:window.resultGeneration}:null,
   readOccurrenceResultDraft:async({id})=>window.preparedResult?.id===id?window.preparedResult:null,
   saveOccurrenceResultDraft:async input=>{window.preparedResult=input;return input.text;},
   releaseOccurrenceResult:async({uid,id})=>{const {text,dueDate}=window.preparedResult;
     window.pollResult={uid,id,text,...(dueDate?{dueDate}:{})};window.resultGeneration=1;},
   readOccurrenceAcknowledgement:async({id,resultAt})=>window.acknowledgement?.id===id&&window.acknowledgement.resultAt===resultAt,
   acknowledgeOccurrence:async input=>{window.acknowledgement=input;},
   finalizeOccurrence:async input=>{window.finalized=input;window.eventClosed=true;},
   saveOccurrenceResult:async input=>{window.pollResult=input;window.resultGeneration=(window.resultGeneration??0)+1;return input.text;},
   listOccurrenceResponses:async({id,after})=>after?
     {entries:[{answers:[1,2,3,4],comment:'Segunda resposta.\\nComentário em duas linhas.'}],next:null}:
     {entries:window.responses?.[id]?[window.responses[id]]:[],next:window.exportPollPages?'next':null}};}`,
  'outbox.js':`export async function enqueueOccurrenceSubmission(){throw Error('No writes in this fixture');}export async function listUnsettledOperations(){return [];}`
 };
 const fixture=`import {mountOccurrenceModule} from '/src/occurrences-ui.js';window.calls=0;window.recentReads=0;window.auditReads=0;window.hang=false;const uid='synthetic';window.dispose=mountOccurrenceModule(document.querySelector('#root'),{uid,displayName:'Teste',auth:{currentUser:{uid}},db:{},permissions:{occurrencesRead:true,occurrencesWrite:true,occurrencesAuditRead:true},isCurrent:()=>true,followupAllowed:true,isAdministrator:()=>window.isOccurrenceAdmin===true});`;
 const fixtureMarkup='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<link rel="stylesheet" href="/src/styles.css"><div class="app-shell app-shell--occurrences"><header class="topbar">'+
  '<div class="identity-card"><button class="brand">SAHMT</button><div class="identity-card__user-row"><div class="identity-card__user">Pessoa de teste</div></div>'+
  '<h2 class="events-header-operational occurrences-title">REGISTROS E ANÁLISES DE OCORRÊNCIAS</h2></div></header>'+
  '<main class="main-content"><section class="module-view panel module-view--occurrences"><div id="root" class="module-content"></div></section></main>'+
  '<footer class="app-footer"><button type="button" class="secondary-button occurrences-home-button">VOLTAR</button><span>SAHMT</span></footer>'+
  '</div><script type="module" src="/fixture.js"></script>';
 const server=await createServer({configFile:false,base:'/',cacheDir:'.local-preview/vite-occurrence-buttons-'+engine,
  plugins:[{name:'isolated-occurrence-buttons',enforce:'pre',load(id){const m=id.replaceAll('\\','/').match(/\/src\/([^/?]+\.js)$/);if(m&&stubs[m[1]])return stubs[m[1]];},configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');return res.end(fixture);}if(req.url!=='/fixture')return next();res.setHeader('Content-Type','text/html');res.end(fixtureMarkup);});}}],server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.local-preview/**']}}});
 let browser;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await(engine==='edge'?chromium.launch(process.env.SAHMT_CHROMIUM?{executablePath:process.env.SAHMT_CHROMIUM}:{channel:'msedge'}):webkit.launch({headless:true}));
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(isWebKit=>{
   if(isWebKit)Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'});
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    writeText:async text=>{window.shortcutOutput=text;window.copiedPoll=text;},
    readText:async()=>window.shortcutOutput
   }});
  },engine==='webkit');
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await page.goto(origin+'/fixture');
  const importedWord=await page.evaluate(async()=>{
   const {occurrenceWord,importOccurrenceWord}=await import('/src/occurrence-documents.js');
   const record={id:'word-fixture',origin:'app',formId:'F08',sequence:1,categorySequence:1};
   const questions=Array.from({length:4},(_,index)=>['PERGUNTA: O que você sugere no item '+(index+1)+'?',
    'A) Revisar a orientação','B) Manter a orientação']).flat();
   const bytes=occurrenceWord('Pré-análise',[{heading:'PROTOCOLO: GRA2 001',lines:['RELATO','Relato sintético.',...questions]}]);
   const draft=await importOccurrenceWord(new File([bytes],'GRA2-001.docx'),[record],'preparation');
   if(!draft.documentBytes.length)throw Error('Word de publicação ausente');
   return {text:draft.text,count:draft.questions.length,options:draft.questions[0].options};
  });
  assert.deepEqual(importedWord,{text:'Relato sintético.',count:4,options:['Revisar a orientação','Manter a orientação']});
  const registrationTitle='REGISTRO DE OCORRÊNCIAS EXCLUSIVO DA ANESTESIOLOGIA';
  const recordsMenu=page.getByRole('button',{name:registrationTitle,exact:true});
  const analysesMenu=page.getByRole('button',{name:'ANÁLISES DE OCORRÊNCIAS',exact:true});
  const menuBack=page.locator('.occurrences-home-button');
  await recordsMenu.waitFor();
  await analysesMenu.locator('xpath=self::*[@data-gra-stage="new"]').waitFor();
  assert.equal(await page.getByText(/Auditoria restrita|Registro autenticado/).count(),0);
  assert.equal(await page.evaluate(()=>window.auditReads),0);
  for(const viewport of [{width:320,height:300},{width:320,height:440},{width:390,height:844},
    {width:568,height:320},{width:1440,height:900}]){
   await page.setViewportSize(viewport);
   const layout=await page.evaluate(()=>{
    const banner=document.querySelector('.app-shell--occurrences');
    const {left,right,top,bottom,width}=banner.getBoundingClientRect();
    const buttons=[...banner.querySelectorAll('[data-occurrence-open]')];
    return {left,right,top,bottom,width,backgrounds:buttons.map(el=>getComputedStyle(el).backgroundImage),
      icons:buttons.map(el=>Boolean(el.querySelector('svg'))),
      buttonsVisible:buttons.every(el=>{const rect=el.getBoundingClientRect();
        return rect.height>=44&&el.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));})};
   });
   const hint=JSON.stringify({viewport,layout});
   assert.ok(Math.abs((layout.left+layout.right)/2-viewport.width/2)<=1,hint);
   assert.ok(Math.abs((layout.top+layout.bottom)/2-viewport.height/2)<=1,hint);
   assert.ok(layout.width<=672&&layout.buttonsVisible,hint);
   assert.deepEqual(layout.icons,[true,true],hint);
   assert.match(layout.backgrounds[0],/rgb\(245, 212, 124\)/,hint);
   assert.match(layout.backgrounds[1],/rgb\(244, 185, 180\)/,hint);
   await analysesMenu.click();
   assert.equal(await page.locator('.occurrence-analysis-menu button:visible').count(),2);
   assert.equal(await page.locator('.occurrence-groups button:visible').count(),0);
   await menuBack.click();
   assert.ok(await recordsMenu.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),hint);
   await recordsMenu.click();
   const header=page.locator('.occurrences-title');
   assert.equal(await header.textContent(),registrationTitle);
   assert.ok(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),hint);
   assert.equal(await page.locator('.occurrence-groups button:visible').count(),4);
   assert.equal(await page.locator('.occurrence-analysis-menu button:visible').count(),0);
   const registrationColors=await page.locator('.occurrence-groups button').evaluateAll(
    buttons=>buttons.map(button=>getComputedStyle(button).backgroundColor));
   assert.deepEqual([...new Set(registrationColors)],['rgb(215, 237, 249)'],hint);
   await menuBack.click();
   assert.equal(await recordsMenu.evaluate(element=>element===document.activeElement),true);
  }
  await page.setViewportSize({width:390,height:844});
  await recordsMenu.click();
  for(let i=1;i<=10;i++){
   const group=i<=7?'A':i===8?'B':i===9?'C':'D',id='F'+String(i).padStart(2,'0');
   await page.locator(`.occurrence-groups [data-occurrence-group="${group}"]`).click();
   if(group==='A')await page.locator(`[data-occurrence-form="${id}"]`).click();
   const formDialog=page.locator('[data-occurrence-dialog-host] dialog[open]');
   await formDialog.waitFor();
   const formBounds=await formDialog.boundingBox();
   assert.ok(Math.abs(formBounds.x+formBounds.width/2-195)<=1, id);
   assert.ok(Math.abs(formBounds.y+formBounds.height/2-422)<=1, id);
   const maximumHeight=await formDialog.evaluate(element=>parseFloat(getComputedStyle(element).maxHeight));
   assert.ok(formBounds.height<=Math.min(844,maximumHeight)+1, JSON.stringify({id,formBounds,maximumHeight}));
   const controls=formDialog.locator('input[name]:not([name=anonymous]),select,textarea');
   assert.ok(await controls.count());
   assert.equal(await controls.locator('xpath=self::*[not(@required)]').count(),0,id);
   const names=await controls.evaluateAll(elements=>elements.map(element=>element.name));
   assert.deepEqual(names,occurrenceOrderedInputFields(getOccurrenceForm(id)).map(item=>item.id),id);
   const scoring=formDialog.getByText(/Cada mês começa com −5 pontos.*10 pontos.*0,2 ponto/);
   assert.equal(await scoring.count(),group==='A'?0:1,id);
   assert.equal(await formDialog.getByText(/No texto do relato, evite nomes/).count(),1,id);
   const eventClassification=formDialog.getByLabel(/Classificação do evento/);
   assert.deepEqual(await eventClassification.locator('option:not([value=""])').allTextContents(),[
    'Circunstância de Risco','Evento Adverso Grave','Evento Adverso Leve','Evento Adverso Moderado',
    'Evento sem Dano','Near Miss (Erro)','Never Events','Óbito'
   ],id);
   assert.equal(names.indexOf('eventClassification'),id==='F10'?0:names.indexOf('occurrence')-1,id);
   const attendanceIndex=names.indexOf(id==='F10'?'patientOrAttendance':'attendance');
   assert.ok(attendanceIndex>=0,id);
   assert.deepEqual(names.slice(attendanceIndex+1,attendanceIndex+4),['sex','age','diagnosisOrTreatment'],id);
   assert.deepEqual(await formDialog.locator('select[name=sex] option:not([value=""])').allTextContents(),
    ['Masculino','Feminino','Outro'],id);
   assert.equal(await formDialog.locator('textarea[name=diagnosisOrTreatment]').count(),1,id);
   const participants=formDialog.getByLabel(/Pessoas envolvidas na análise do evento/);
   assert.equal(await participants.count(),id==='F08'?0:1,id);
   if(id!=='F08'){
    assert.equal(await participants.inputValue(),'Serviço de Anestesiologia',id);
    assert.equal(await participants.isEditable(),false,id);
   }
   if(['F01','F02','F03','F04','F05','F06','F07','F10'].includes(id)){
    const actionIndex=names.indexOf('immediateAction');
    assert.ok(actionIndex>=0,id);
    assert.deepEqual(names.slice(actionIndex+1),['analysisParticipants','patientFactors','taskFactors',
     'individualFactors','teamFactors','workEnvironmentFactors',
     ...(names.includes('eventPeriod')?['eventPeriod']:[]),'chartDisclosure'],id);
    const finalControls=await formDialog.locator('input[name],select,textarea').evaluateAll(elements=>elements.map(element=>element.name));
    assert.deepEqual(finalControls.slice(-2),['chartDisclosure','anonymous'],id);
    assert.equal(await formDialog.getByLabel(/Descreva sintomas observados e suas ações para o cuidado/).count(),1,id);
    const disclosure=formDialog.getByLabel(/Disclosure com registro em prontuário/);
    assert.deepEqual(await disclosure.locator('option:not([value=""])').allTextContents(),
     ['Sim','Não','Não se aplica (Evento sem envolver o paciente)'],id);
    const factors=formDialog.getByRole('group',{name:'FATORES CONTRIBUINTES'});
    assert.equal(await factors.locator('select[required]').count(),5,id);
    assert.deepEqual(await factors.locator('select').evaluateAll(elements=>elements.map(select=>select.options.length-1)),
     [4,4,4,7,7],id);
   }
   const technology=formDialog.getByLabel(/Fatores de TI e sistemas eletrônicos/);
   assert.equal(await technology.count(),id==='F09'?1:0,id);
   if(id==='F09'){
    assert.equal(names.indexOf('analysisParticipants')+1,names.indexOf('informationTechnologyFactors'));
    assert.equal(await formDialog.getByRole('group',{name:'FATORES CONTRIBUINTES'}).locator('select[required]').count(),1);
    assert.deepEqual(await technology.locator('option:not([value=""])').allTextContents(),[
     'Nenhuma','Hardware (incluindo design e manutenção)','Software (incluindo design e manutenção)',
     'Conteúdo técnico e suporte à decisão clínica','Interface pessoa-dispositivo','Integração no fluxo de trabalho','Proteção de dados'
    ]);
   }
   assert.equal(await page.getByText('A identidade é mantida para auditoria restrita.').count(),0);
   if(id==='F03'){
    const picker=formDialog.getByRole('combobox',{name:/Tipo de Evento/});
    assert.equal(await formDialog.locator('select[name=incidentType]').count(),0);
    assert.equal(await picker.getAttribute('aria-expanded'),'false');
    await picker.click();
    const options=formDialog.getByRole('listbox',{name:'Tipo de Evento'}).getByRole('option');
    assert.equal(await options.first().textContent(),'Evento anestésico');
    await options.first().click();
    assert.equal(await picker.inputValue(),'Evento anestésico');
    assert.equal(await picker.getAttribute('aria-expanded'),'false');
    await picker.click();
    await picker.fill('evento anestesico');
    assert.equal(await options.count(),1);
    await picker.press('ArrowDown');
    await picker.press('Enter');
    assert.equal(await picker.inputValue(),'Evento anestésico');
    page.once('dialog',dialog=>dialog.accept());
   }
   if(id==='F10'){
    assert.equal(await page.getByRole('heading',{name:'NÃO CONFORMIDADE DE PROCESSO',exact:true}).count(),1);
    const attendance=formDialog.getByRole('textbox',{name:/^Atendimento/});
    assert.ok((await attendance.getAttribute('aria-describedby')).endsWith('-hint'));
    await formDialog.getByRole('button',{name:'SALVAR'}).click();
    assert.equal(await attendance.getAttribute('aria-invalid'),'true');
    assert.equal(await formDialog.locator('[name=immediateAction]').getAttribute('aria-invalid'),'true');
   }
   await page.locator('[data-occurrence-cancel]').click();
   if(group==='A')await page.locator('[data-occurrence-group-cancel]').click();
  }
  await page.evaluate(()=>window.hang=true);await page.locator('[data-occurrence-group="B"]').click();
  await page.getByText('Carregando opções do formulário…',{exact:true}).waitFor();
  await page.locator('[data-occurrence-group-cancel]').click({timeout:1500});assert.equal(await page.locator('dialog[open]').count(),0);
  await page.evaluate(()=>window.hang=false);await page.locator('[data-occurrence-group="C"]').click();await page.locator('[data-occurrence-dialog-host] dialog[open]').waitFor();
  await page.evaluate(()=>window.release());assert.equal(await page.locator('[data-occurrence-dialog-host] dialog[open]').count(),1);
  await page.locator('[data-occurrence-cancel]').click();
  await page.evaluate(()=>window.hang=true);await page.locator('[data-occurrence-group="D"]').click();
  await page.getByText(/O catálogo não respondeu no prazo/).waitFor({timeout:12000});
  await page.evaluate(()=>window.hang=false);await page.locator('[data-occurrence-form="F10"]').click();await page.locator('[data-occurrence-dialog-host] dialog[open]').waitFor();
  await page.locator('[data-occurrence-cancel]').click();await page.locator('[data-occurrence-group-cancel]').click();
  assert.equal(await page.getByRole('heading',{name:'Registros recentes'}).count(),0);
  assert.equal(await page.evaluate(()=>window.recentReads),0);
  await page.locator('.occurrence-groups [data-occurrence-group="D"]').click();
  const registration=page.locator('[data-occurrence-dialog-host] dialog[open]');
  await registration.locator('form').evaluate((form,values)=>{
   for(const [name,value] of Object.entries(values))form.elements.namedItem(name).value=value;
  },{eventClassification:'Near Miss (Erro)',sourceSector:catalogs.SETORES_55[0],destinationSector:catalogs.SETORES_55[1],patientOrAttendance:'7319',
   sex:'Outro',age:'31',diagnosisOrTreatment:'Tratamento sintético',immediateAction:'Ação de teste',
   chartDisclosure:'Sim',patientFactors:'Nenhum',taskFactors:'Nenhum',individualFactors:'Nenhum',
   teamFactors:'Nenhuma',workEnvironmentFactors:'Nenhuma'});
  await registration.getByRole('button',{name:'SALVAR'}).click();
  await page.getByRole('dialog',{name:'REGISTRO SALVO'}).getByRole('button',{name:'OK'}).click();
  assert.equal(await page.evaluate(()=>window.savedOccurrence.formId),'F10');
  assert.equal(await page.evaluate(()=>window.savedOccurrence.values.eventClassification),'Near Miss (Erro)');
  assert.equal(await page.locator('.occurrence-groups button:visible').count(),4);
  await menuBack.click();
  await analysesMenu.click();
  const appLaunch=page.getByRole('button',{name:'ANÁLISE DE OCORRÊNCIAS - SAHMT'});
  const hospitalLaunch=page.getByRole('button',{name:'ANÁLISE DE OCORRÊNCIAS - NSP'});
  await appLaunch.locator('xpath=self::*[@data-gra-stage="new"]').waitFor();
  await appLaunch.click();
  const followup=page.getByRole('dialog',{name:'OCORRÊNCIAS - SAHMT'});
  const hospitalFollowup=page.getByRole('dialog',{name:'OCORRÊNCIAS - NÚCLEO DE SEGURANÇA'});
  await followup.waitFor();
  const followupBanner=page.locator('.occurrence-followup[open]');
  const back=followupBanner.locator('[data-followup-back]');
  async function checkFollowupBanner({compact=false}={}) {
   const viewport=page.viewportSize(),frame=await followupBanner.boundingBox(),footer=await back.boundingBox();
   const hint=JSON.stringify({viewport,frame,footer});
   assert.ok(frame.width<=672&&Math.abs(frame.x+frame.width/2-viewport.width/2)<=1,hint);
   assert.ok(Math.abs(frame.y+frame.height/2-viewport.height/2)<=1,hint);
   if(compact)assert.ok(frame.height<viewport.height*.9,hint);
   assert.ok(footer.height>=44&&footer.y+footer.height<=frame.y+frame.height,hint);
  }
  for (const viewport of [{width:320,height:568},{width:568,height:320},{width:1440,height:900}]) {
   await page.setViewportSize(viewport);
   await checkFollowupBanner();
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await followup.locator('[data-occurrence-group]').count(),4);
  assert.equal(await followup.getByRole('button',{name:'OCORRÊNCIAS - NÚCLEO DE SEGURANÇA'}).count(),0);
  const appEthics=followup.locator('[data-occurrence-group="B"]');
  await appEthics.locator('xpath=self::*[@data-gra-stage="new"]').waitFor();
  for(const group of ['A','C','D']){
   await followup.locator('[data-occurrence-group="'+group+'"]').click();
   await checkFollowupBanner();
   if(group==='A'){
    await followupBanner.locator('[data-followup-form="F01"]').click();
    await page.getByText('Nenhuma ocorrência registrada neste tema.').waitFor();
    await checkFollowupBanner({compact:true});
    await back.click();
   }
   await back.click();
   await followup.waitFor();
  }
  await back.click();
  await hospitalLaunch.click();
  await hospitalFollowup.waitFor();
  await checkFollowupBanner({compact:true});
  assert.equal(await hospitalFollowup.locator('[data-occurrence-group]').count(),4);
  assert.equal(await hospitalFollowup.getByRole('button',{name:'NOVO RELATO DO NÚCLEO'}).count(),0);
  const hospitalCare=hospitalFollowup.locator('[data-occurrence-group="A"]');
  await hospitalCare.locator('xpath=self::*[@data-analysis-state="clear"]').waitFor();
  await hospitalCare.click();
  await followupBanner.locator('[data-followup-form="F03"]').click();
  await page.getByText('Nenhuma ocorrência registrada neste tema.').waitFor();
  await page.evaluate(()=>window.followupPublished=true);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click({timeout:2000});
  const grRecord=page.getByRole('button',{name:'GR 001 · Evento externo'});
  await grRecord.locator('xpath=self::*[@data-analysis-state="preparing"][@disabled]').waitFor();
  await page.evaluate(()=>window.canEditDescription=true);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await grRecord.click();
  await page.getByText('Relato completo aqui').waitFor();
  await checkFollowupBanner();
  const hospitalTitle=page.locator('.occurrence-followup-report .occurrence-hospital-title');
  assert.equal(await hospitalTitle.textContent(),'Evento externo');
  assert.equal(await hospitalTitle.evaluate(element=>getComputedStyle(element).color),'rgb(7, 83, 161)');
  const actionFooter=followupBanner.locator('footer');
  await actionFooter.getByRole('button',{name:'PREPARAR OCORRÊNCIA'}).click();
  const prep=followupBanner.locator('.occurrence-ai-pane:visible');
  await prep.getByText('Revise o texto antes de copiar.',{exact:true}).waitFor();
  const prepText=await prep.getByRole('textbox',{name:'Instruções de análise'}).inputValue();
  assert.match(prepText,/"protocolo": "GR 001"[\s\S]*"relato": "Relato completo aqui"/);
  const draft={protocolo:'GR 999',descricao:'Texto revisado',perguntas:Array.from({length:5},(_,index)=>({
   prompt:index===4?OCCURRENCE_IMPROVEMENT_QUESTION:'Pergunta do Núcleo '+(index+1),options:['Resposta 1','Resposta 2']
  }))};
  const aiResponse=prep.getByRole('textbox',{name:'Resposta da análise em JSON'});
  await aiResponse.fill(JSON.stringify(draft));
  await prep.getByRole('button',{name:'CARREGAR RASCUNHO'}).click();
  await prep.getByText('O protocolo do rascunho deve ser GR 001.',{exact:true}).waitFor();
  const preparedJson=JSON.stringify({...draft,protocolo:'GR 001'});
  const execute=prep.getByRole('button',{name:'EXECUTAR NO ATALHO'});
  await execute.waitFor();
  if(engine==='webkit'){
   await execute.click();
   const importResponse=prep.getByRole('button',{name:'IMPORTAR RESPOSTA DO IPHONE'});
   await importResponse.waitFor();
   assert.equal(await page.evaluate(()=>window.shortcutOutput),prepText);
   assert.equal(await prep.locator('[data-ai-shortcut]').getAttribute('href'),'shortcuts://run-shortcut?name=SAHMT%20Ocorr%C3%AAncias&input=clipboard');
   await importResponse.click();
   await prep.getByText(/A resposta ainda não chegou/).waitFor();
   await page.evaluate(text=>{window.shortcutOutput=text;},preparedJson);
   await importResponse.click();
  } else {
   await aiResponse.fill(preparedJson);
   await prep.getByRole('button',{name:'CARREGAR RASCUNHO'}).click();
  }
  await prep.getByText(/Rascunho carregado/).waitFor();
  assert.equal(await page.evaluate(()=>window.descriptionEdit),undefined);
  const editor=followupBanner.getByRole('textbox',{name:'Descrição para análise da equipe'});
  assert.equal(await editor.inputValue(),'Texto revisado');
  assert.equal(await followupBanner.locator('[data-occurrence-description]').textContent(),'Relato completo aqui');
  assert.equal(await page.evaluate(()=>window.preparations),undefined);
  const analyzeButton=actionFooter.getByRole('button',{name:'ANALISAR RESPOSTAS'});
  await analyzeButton.click();
  const analysis=followupBanner.locator('.occurrence-ai-pane:visible');
  await analysis.getByText('Publique a preparação para abrir as respostas da equipe.',{exact:true}).waitFor();
  assert.equal(await followupBanner.getByRole('button',{name:'ENCERRAR INTERAÇÃO'}).isVisible(),false);
  await analyzeButton.click();
  const config=followupBanner.locator('[data-questionnaire-editor]');
  const scroll=await followupBanner.evaluate(dialog=>{
   const body=dialog.querySelector('[data-followup-body]'),back=dialog.querySelector('[data-followup-back]');
   const before=back.getBoundingClientRect().top;
   body.scrollTop=body.scrollHeight;
   const after=back.getBoundingClientRect().top;
   return {before,after,scrolled:body.scrollTop,outer:dialog.scrollTop};
  });
  assert.ok(scroll.scrolled>0&&scroll.outer===0&&scroll.after===scroll.before,JSON.stringify(scroll));
  for(let index=0;index<draft.perguntas.length;index++){
   assert.equal(await config.locator('[name=prompt-'+index+']').inputValue(),draft.perguntas[index].prompt);
   for(let option=0;option<2;option++){
    assert.equal(await config.locator('[name=option-'+index+'-'+option+']').inputValue(),'Resposta '+(option+1));
   }
  }
  assert.equal(await config.locator('[name=option-4-3]').count(),0);
  assert.equal(await config.getByText('PERGUNTA 5 DE 5',{exact:true}).count(),1);
  await editor.fill('Texto ajustado pelo administrador');
  await config.locator('[name=prompt-4]').fill('Qual medida merece prioridade?');
  await config.locator('[name=option-4-1]').fill('Revisar o fluxo');
  await config.getByRole('button',{name:'PUBLICAR OCORRÊNCIA E QUESTIONÁRIO'}).click();
  await followupBanner.getByText('Pergunta do Núcleo 1',{exact:true}).waitFor();
  assert.equal(await followupBanner.getByText('PERGUNTA 1 DE 5',{exact:true}).count(),1);
  assert.equal(await followupBanner.getByRole('radio').count(),2);
  assert.equal(await followupBanner.locator('[data-occurrence-description]').textContent(),'Texto ajustado pelo administrador');
  assert.equal(await page.evaluate(()=>window.preparations['gr-1']),'Texto ajustado pelo administrador');
  assert.deepEqual(await page.evaluate(()=>window.questionnaires['gr-1'].at(-1)),
   {prompt:'Qual medida merece prioridade?',options:['Resposta 1','Revisar o fluxo']});
  await followupBanner.getByRole('button',{name:'EDITAR PÁGINA DE INTERAÇÃO'}).click();
  await config.locator('[name=prompt-0]').fill('Pergunta revisada na página');
  await config.getByRole('button',{name:'SALVAR ALTERAÇÕES'}).click();
  await followupBanner.getByText('Pergunta revisada na página',{exact:true}).waitFor();
  await analyzeButton.click();
  const closeReplies=followupBanner.getByRole('button',{name:'ENCERRAR INTERAÇÃO'});
  await closeReplies.waitFor();
  assert.equal(await analysis.getByRole('textbox',{name:'Instruções de análise'}).count(),0);
  await closeReplies.click();
  await followupBanner.getByText('Respostas da equipe encerradas.',{exact:true}).waitFor();
  await analyzeButton.click();
  await analysis.getByText('Revise o texto antes de copiar.',{exact:true}).waitFor();
  const archivePrompt=await analysis.getByRole('textbox',{name:'Instruções de análise'}).inputValue();
  assert.match(archivePrompt,/GR 001[\s\S]*"relato": "Relato completo aqui"[\s\S]*"preparacaoPublicada": "Texto ajustado pelo administrador"[\s\S]*ANÁLISE ANTERIOR 1[\s\S]*Linha um\.\nLinha dois\./);
  await analysis.getByRole('textbox',{name:'Resposta da análise em JSON'}).fill(JSON.stringify({
   protocolo:'GR 001',resultado:'3. Número do atendimento — [[NUMERO_DO_ATENDIMENTO]]',prazoSugerido:'2026-11-30'
  }));
  await analysis.getByRole('button',{name:'CARREGAR RASCUNHO'}).click();
  const dueDate=followupBanner.getByLabel('Prazo da ação de melhoria');
  assert.equal(await dueDate.inputValue(),'2026-11-30');
  await dueDate.fill('2026-12-02');
  assert.equal(await dueDate.inputValue(),'2026-12-02');
  const finalAnalysis=followupBanner.getByRole('textbox',{name:'Resultado final'});
  assert.equal(await finalAnalysis.inputValue(),'3. Número do atendimento — A confirmar no registro');
  await finalAnalysis.fill('Análise editada');
  await back.click();
  await page.evaluate(()=>window.canEditDescription=false);
  await page.getByRole('button',{name:'GR 001 · Evento externo'}).click();
  await followupBanner.getByText('Texto ajustado pelo administrador',{exact:true}).waitFor();
  await followupBanner.getByText('Respostas da equipe encerradas.',{exact:true}).waitFor();
  assert.equal(await followupBanner.getByRole('radio').count(),0);
  await back.click();
  await back.click();
  await back.click();
  await hospitalCare.locator('xpath=self::*[@data-analysis-state="pending"]').waitFor();
  await back.click();
  await appLaunch.click();
  await appEthics.click();
  await followupBanner.getByRole('button',{name:'GRA 002 · Dilema de teste'})
    .locator('xpath=self::*[@data-analysis-state="preparing"][@disabled]').waitFor();
  const pollRecord=followupBanner.getByRole('button',{name:'GRA 001 · Enquete de teste'});
  await pollRecord.locator('xpath=self::*[@data-analysis-state="pre-analysis"][@data-gra-stage="in-progress"]').waitFor();
  assert.deepEqual(await followupBanner.locator('[data-followup-record] strong').allTextContents(),
   ['GRA 003','GRA 002','GRA 001']);
  assert.match(await pollRecord.evaluate(element=>getComputedStyle(element).backgroundImage),/249, 218, 134/);
  await pollRecord.click();
  const poll=followupBanner.locator('[data-ethical-poll]');
  for(const [index,count] of [5,5,4,4].entries()){
   await poll.getByText('PERGUNTA '+(index+1)+' DE 4',{exact:true}).waitFor();
   assert.equal(await poll.getByRole('radio').count(),count);
   if(index===0){
    await poll.getByRole('button',{name:'PRÓXIMA'}).click();
    assert.equal(await poll.getByText('PERGUNTA 1 DE 4',{exact:true}).count(),1);
   }
   await poll.getByRole('radio').last().check();
   if(index<3)await poll.getByRole('button',{name:'PRÓXIMA'}).click();
   else {
    await poll.getByRole('textbox',{name:'Opiniões e propostas (opcional)'}).fill('Comentário de teste.');
    await poll.getByRole('button',{name:'ENVIAR RESPOSTA'}).click();
   }
  }
  await poll.getByText('Sua resposta foi registrada.').waitFor();
  const resultButton=followupBanner.getByRole('button',{name:'RESULTADO DA ANÁLISE PELO SERVIÇO'});
  assert.equal(await resultButton.count(),0);
  assert.deepEqual(await page.evaluate(id=>window.responses[id],GRA_001_RECORD_ID),
   {uid:'synthetic',id:GRA_001_RECORD_ID,answers:[5,5,4,4],comment:'Comentário de teste.',questionnaireRevision:2});
  assert.equal(await followupBanner.getByText('RESPOSTAS DA ABORDAGEM').count(),0);
  await back.click();
  await page.evaluate(()=>window.isOccurrenceAdmin=true);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await pollRecord.click();
  await poll.getByText('Sua resposta foi registrada.').waitFor();
  assert.equal(await followupBanner.getByText('RESPOSTAS DA ABORDAGEM',{exact:true}).count(),0);
  assert.equal(await resultButton.count(),0);
  await page.evaluate(()=>window.exportPollPages=true);
  const sahmtAnalysisButton=actionFooter.getByRole('button',{name:'ANÁLISE FINAL',exact:true});
  assert.equal(await sahmtAnalysisButton.isEnabled(),false);
  await actionFooter.getByRole('button',{name:'FINALIZAR ANÁLISE PELA EQUIPE'}).click();
  await followupBanner.getByText('Respostas da equipe encerradas.',{exact:true}).waitFor();
  await sahmtAnalysisButton.click();
  const finalLauncher=page.getByRole('dialog',{name:'Análise final',exact:true});
  assert.deepEqual(await finalLauncher.getByRole('button').allTextContents(),['EXECUTAR NO ATALHO']);
  assert.equal(await finalLauncher.getByRole('textbox').count(),0);
  assert.equal(await page.evaluate(id=>window.closedReplies[id],GRA_001_RECORD_ID),true);
  await finalLauncher.getByRole('button',{name:'EXECUTAR NO ATALHO'}).click();
  const analysisPrompt=await page.evaluate(()=>window.shortcutOutput);
  assert.match(analysisPrompt,/"protocolo": "GRA 001"[\s\S]*CONTAGEM POR ALTERNATIVA[\s\S]*Comentário de teste/);
  assert.match(analysisPrompt,/Total de respostas: 2/);
  assert.match(analysisPrompt,/Fase 4 — Ação[\s\S]*Comunicação da decisão[\s\S]*Implementação do plano de ação/);
  assert.match(analysisPrompt,/RESPOSTA 1[\s\S]*Ponderação conjunta desses princípios[\s\S]*Comentário de teste\./);
  assert.match(analysisPrompt,/RESPOSTA 2[\s\S]*Motivo da reserva prévia e o que mudou desde o planejamento\.[\s\S]*Segunda resposta\.\nComentário em duas linhas\./);
  assert.doesNotMatch(analysisPrompt,/synthetic/);
  await page.evaluate(text=>{window.shortcutOutput=text;},JSON.stringify({
   protocolo:'GRA 001',resultado:'Primeiro parágrafo.\nSegundo parágrafo.'
  }));
  await finalLauncher.getByRole('button',{name:'IMPORTAR RESPOSTA DO IPHONE'}).click();
  await followupBanner.getByRole('heading',{name:'ANÁLISE FINAL · RASCUNHO'}).waitFor();
  assert.equal(await page.evaluate(()=>window.pollResult),undefined);
  await back.click();
  await pollRecord.click();
  await actionFooter.getByRole('button',{name:'EDITAR',exact:true}).click();
  assert.equal(await followupBanner.getByRole('textbox',{name:'Resultado final'}).inputValue(),'Primeiro parágrafo.\nSegundo parágrafo.');
  await followupBanner.getByRole('textbox',{name:'Resultado final'}).fill('Resultado revisado.');
  await followupBanner.getByRole('button',{name:'SALVAR ALTERAÇÕES'}).click();
  await actionFooter.getByRole('button',{name:'LIBERAR',exact:true}).click();
  await followupBanner.getByText('Análise liberada. A equipe já pode registrar ciência.',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.pollResult),
   {uid:'synthetic',id:GRA_001_RECORD_ID,text:'Resultado revisado.'});
  await back.click();
  await page.evaluate(()=>window.isOccurrenceAdmin=false);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await pollRecord.locator('xpath=self::*[@data-analysis-state="awaiting-acknowledgement"][@data-gra-stage="complete"]').waitFor();
  assert.match(await pollRecord.evaluate(element=>getComputedStyle(element).backgroundImage),/183, 221, 198/);
  await pollRecord.click();
  await followupBanner.locator('.occurrence-poll-final-text').waitFor();
  assert.equal(await resultButton.count(),0);
  assert.equal(await followupBanner.locator('.occurrence-poll-final-text').textContent(),'Resultado revisado.');
  const ack=actionFooter.getByRole('button',{name:'DAR CIÊNCIA',exact:true});
  await ack.click();
  const aware=page.getByRole('dialog',{name:'VOCÊ ESTÁ CIENTE!'});
  await aware.getByRole('button',{name:'OK'}).click();
  await followupBanner.getByRole('button',{name:'CIÊNCIA REGISTRADA',exact:true}).locator('xpath=self::*[@disabled]').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.acknowledgement),{uid:'synthetic',id:GRA_001_RECORD_ID,resultAt:1});
  assert.equal(await followupBanner.getByRole('button',{name:'FINALIZAR ANÁLISE'}).count(),0);
  assert.equal(await followupBanner.getByRole('button',{name:'EDITAR ANÁLISE FINAL'}).count(),0);
  assert.equal(await followupBanner.getByRole('button',{name:'PUBLICAR RESULTADO'}).count(),0);
  await back.click();
  await pollRecord.locator('xpath=self::*[@data-analysis-state="acknowledged"]').waitFor();
  await back.click();
  await followup.waitFor();
  await appEthics.locator('xpath=self::*[@data-analysis-state="awaiting-preparation"]').waitFor();
  await appEthics.click();
  const pendingRecord=followupBanner.getByRole('button',{name:'GRA 002 · Dilema de teste'});
  await pendingRecord.locator('xpath=self::*[@disabled]').waitFor();
  await page.evaluate(()=>window.isOccurrenceAdmin=true);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await pendingRecord.click();
  await followupBanner.getByText('Relato original privado',{exact:true}).waitFor();
  await followupBanner.getByText('Registro identificado conta automaticamente para a meta mensal.',{exact:true}).waitFor();
  await followupBanner.getByLabel('Motivo para anular').fill('Duplicidade. Protocolo original GRA 001.');
  await followupBanner.getByRole('button',{name:'Anular registro para pontuação',exact:true}).click();
  await followupBanner.getByText(/Registro anulado para a pontuação/).waitFor();
  assert.equal(await page.evaluate(()=>window.reviewLog['ethical-test'].status),'ANNULLED');
  await actionFooter.getByRole('button',{name:'PREPARAR OCORRÊNCIA'}).click();
  const preparationLauncher=page.getByRole('dialog',{name:'Preparar ocorrência',exact:true});
  assert.deepEqual(await preparationLauncher.getByRole('button').allTextContents(),['EXECUTAR NO ATALHO']);
  assert.equal(await preparationLauncher.getByRole('textbox').count(),0);
  await preparationLauncher.getByRole('button',{name:'EXECUTAR NO ATALHO'}).click();
  assert.match(await page.evaluate(()=>window.shortcutOutput),/"protocolo": "GRA 002"/);
  const bringResponse=preparationLauncher.getByRole('button',{name:'IMPORTAR RESPOSTA DO IPHONE'});
  await bringResponse.click();
  await preparationLauncher.getByText(/A resposta ainda não chegou/).waitFor({timeout:4000});
  await page.evaluate(text=>{window.shortcutOutput=text;},JSON.stringify({
   protocolo:'GRA 002',descricao:'Pré-análise gerada',perguntas:GRA_001_QUESTIONS
  }));
  await bringResponse.click();
  const preview=page.getByRole('dialog',{name:'Análise pela equipe',exact:true});
  await preview.getByText('Pré-análise gerada',{exact:true}).waitFor();
  assert.deepEqual(await preview.getByRole('button').allTextContents(),['EDITAR','PUBLICAR']);
  assert.equal(await preview.getByRole('textbox').count(),0);
  assert.equal(await page.evaluate(()=>window.preparations?.['ethical-test']),undefined);
  await page.setViewportSize({width:320,height:470});
  const reviewFooter=await preview.locator('footer').boundingBox();
  assert.ok(reviewFooter.y+reviewFooter.height<=470);
  await preview.getByRole('button',{name:'EDITAR',exact:true}).click();
  await preview.getByRole('textbox',{name:'Descrição para análise da equipe'}).fill('Pré-análise revisada pela administração');
  await preview.getByRole('button',{name:'VER ANÁLISE PELA EQUIPE',exact:true}).click();
  await preview.getByText('Pré-análise revisada pela administração',{exact:true}).waitFor();
  await preview.getByRole('button',{name:'PUBLICAR'}).click();
  await preview.waitFor({state:'hidden'});
  await page.setViewportSize({width:390,height:844});
  await followupBanner.getByText('Pré-análise revisada pela administração',{exact:true}).waitFor();
  await back.click();
  await page.evaluate(()=>window.isOccurrenceAdmin=false);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await pendingRecord.locator('xpath=self::*[@data-analysis-state="pre-analysis"]').click();
  await followupBanner.getByText('Pré-análise revisada pela administração',{exact:true}).waitFor();
  assert.equal(await followupBanner.getByText('Relato original privado',{exact:true}).count(),0);
  assert.equal(await actionFooter.getByRole('button',{name:'FINALIZAR ANÁLISE PELA EQUIPE'}).count(),0);
  await back.click();
  await page.evaluate(()=>window.closedOther=true);
  await page.getByRole('button',{name:'ATUALIZAR REGISTROS'}).click();
  await followupBanner.getByRole('button',{name:'GRA 002 · Dilema de teste'})
    .locator('xpath=self::*[@data-analysis-state="acknowledged"]').waitFor();
  await back.click();
  await appEthics.locator('xpath=self::*[@data-analysis-state="clear"]').waitFor();
  await back.click();
  await followup.waitFor({state:'hidden'});
  await page.evaluate(()=>window.isOccurrenceAdmin=true);
  await appLaunch.click();
  await followup.locator('[data-occurrence-group="D"]').click();
  await followupBanner.getByRole('button',{name:'GRA 004 · Evento de teste'}).click();
  await actionFooter.getByRole('button',{name:'PREPARAR OCORRÊNCIA'}).click();
  await preparationLauncher.getByRole('button',{name:'EXECUTAR NO ATALHO'}).click();
  assert.match(await page.evaluate(()=>window.shortcutOutput),/"itensDoRegistro"[\s\S]*"valor": "Oito meses"/);
  const otherQuestions=Array.from({length:4},(_,index)=>({prompt:'Pergunta '+(index+1),options:['A','B']}));
  const vote={prompt:OCCURRENCE_IMPROVEMENT_QUESTION,options:['Rever a checagem','Revisar o fluxo']};
  const copyDraft=questions=>page.evaluate(text=>{window.shortcutOutput=text;},JSON.stringify({
   protocolo:'GRA 004',descricao:'1. Classificação do evento — A confirmar.',perguntas:questions
  }));
  await copyDraft([...otherQuestions,vote]);
  await bringResponse.click();
  await preparationLauncher.getByText('Use três ações distintas na última pergunta.',{exact:true}).waitFor();
  await copyDraft([...otherQuestions,{...vote,options:[...vote.options,'Verificar os registros']}]);
  await bringResponse.click();
  await preview.getByText(/AÇÕES DE MELHORIA/).waitFor();
  await preview.getByRole('button',{name:'EDITAR',exact:true}).click();
  const thirdAction=preview.locator('[name="option-4-2"]');
  assert.notEqual(await thirdAction.getAttribute('required'),null);
  await thirdAction.fill('Conferir as barreiras de segurança');
  await preview.getByRole('button',{name:'VER ANÁLISE PELA EQUIPE'}).click();
  await preview.getByRole('button',{name:'PUBLICAR'}).click();
  await preview.waitFor({state:'hidden'});
  const publishedActions=await page.evaluate(()=>({
   description:window.preparations['flow-case'],
   options:window.questionnaires['flow-case'].at(-1).options
  }));
  assert.match(publishedActions.description,/3\. Conferir as barreiras de segurança$/);
  assert.deepEqual(publishedActions.options,['Rever a checagem','Revisar o fluxo','Conferir as barreiras de segurança']);
  await page.evaluate(()=>{
   window.exportPollPages=false;
   window.responses['flow-case']={answers:[1,1,1,1,3],comment:'Comentário sobre o contexto'};
  });
  await actionFooter.getByRole('button',{name:'FINALIZAR ANÁLISE PELA EQUIPE'}).click();
  await sahmtAnalysisButton.click();
  assert.deepEqual(await finalLauncher.getByRole('button').allTextContents(),['EXECUTAR NO ATALHO']);
  assert.equal(await finalLauncher.getByRole('textbox').count(),0);
  await finalLauncher.getByRole('button',{name:'EXECUTAR NO ATALHO'}).click();
  const finalPrompt=await page.evaluate(()=>window.shortcutOutput);
  assert.doesNotMatch(finalPrompt,/Rever a checagem|Revisar o fluxo|7319/);
  assert.match(finalPrompt,/Comentário sobre o contexto/);
  const input=JSON.parse(finalPrompt.split('\n\nDADOS DA OCORRÊNCIA\n')[1].split('\n\nCONTAGEM POR ALTERNATIVA')[0]);
  await page.evaluate(text=>{window.shortcutOutput=text;},JSON.stringify({
   protocolo:'GRA 004',itens:input.itensDoRegistro.map(({numero})=>({numero,analise:'Síntese '+numero})),
   fundamentacaoAcao:'Fundamentação da ação priorizada.'
  }));
  await finalLauncher.getByRole('button',{name:'IMPORTAR RESPOSTA DO IPHONE'}).click();
  await finalLauncher.waitFor({state:'hidden'});
  await followupBanner.getByRole('heading',{name:'ANÁLISE FINAL · RASCUNHO'}).waitFor();
  assert.equal(await followupBanner.locator('[data-occurrence-questionnaire]').getByRole('textbox').count(),0);
  assert.equal(await followupBanner.getByText('Respostas da equipe encerradas.',{exact:true}).isVisible(),false);
  const finalText=await followupBanner.locator('.occurrence-poll-final-text').textContent();
  assert.match(finalText,/Atendimento — 7319/);
  assert.match(finalText,/AÇÕES DE MELHORIA\n1\. Conferir as barreiras de segurança/);
  assert.doesNotMatch(finalText,/Rever a checagem|Revisar o fluxo/);
  await actionFooter.getByRole('button',{name:'EDITAR',exact:true}).click();
  const editableDeadline=followupBanner.getByLabel('Prazo da ação de melhoria');
  assert.equal(await editableDeadline.inputValue(),shiftDateKey(localDateKey(),7));
  await editableDeadline.fill('2026-12-15');
  await followupBanner.getByRole('button',{name:'SALVAR ALTERAÇÕES'}).click();
  await actionFooter.getByRole('button',{name:'LIBERAR',exact:true}).click();
  await followupBanner.getByText('Análise liberada. A equipe já pode registrar ciência.').waitFor();
  assert.equal(await followupBanner.locator('time').textContent(),'15/12/2026');
  await back.click();
  await back.click();
  await back.click();
  await hospitalLaunch.click();
  await hospitalCare.locator('xpath=self::*[@data-analysis-state="pending"]').waitFor();
  await back.click();
  await hospitalFollowup.waitFor({state:'hidden'});
  await page.addStyleTag({url:origin+'/src/folder-switches.css?direct'});
  await page.evaluate(async()=>{
    const {mountOccurrenceModule}=await import('/src/occurrences-ui.js');
    const {createFolderSwitches}=await import('/src/folder-switches.js');
    const user={uid:'synthetic',email:'test@example.test',emailVerified:true};
    const session={status:'signed-in',user,profile:{...user,active:true,access:true,role:'administrador_app'}};
    const controls=createFolderSwitches({session:()=>session,state:()=> 'inactive',policy:()=>({revision:3}),
      publish:async input=>{window.change=input.data;},notify:()=>{}});
    window.remount=team=>{
      window.dispose();
      session.accountMode=team?'team':'admin';
      window.dispose=mountOccurrenceModule(document.querySelector('#root'),{
        uid:user.uid,auth:{currentUser:user},db:{},permissions:{occurrencesWrite:true},isCurrent:()=>true,
        followupAllowed:true,isAdministrator:()=>!team,folderControls:controls});
    };
    document.addEventListener('click',controls.click,true);
    window.remount(false);
  });
  const control=page.getByRole('switch',{name:'Ativar Análises de Ocorrências'});
  await control.click();
  assert.deepEqual(await page.evaluate(()=>window.change),{id:'registros/ocorrencias/analises',enabled:true,revision:3});
  assert.equal(await recordsMenu.isVisible(),true);
  await analysesMenu.click();
  assert.equal(await page.locator('[data-occurrence-followup="app"]').isVisible(),true);
  await page.evaluate(()=>window.remount(true));
  assert.equal(await control.count(),0);
  assert.equal(await analysesMenu.count(),0);
  assert.equal(await page.locator('[data-occurrence-followup]').count(),0);
  assert.equal(await recordsMenu.isVisible(),true);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
