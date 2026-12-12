import test from 'node:test';
import assert from 'node:assert/strict';
import {createFiContributionReader,createGraContributionReviewer} from '../worker-fi-control/contributions.js';
import {createFiStore,FI_PROJECTS} from '../worker-fi-control/store.js';
import {mountFiContributions,contributionCard,contributionPath} from '../src/fi-contributions-ui.js';
import {renderFiControl} from '../src/fi-control-ui.js';
import {buildActivityRanking} from '../src/functional-activity-ranking.js';

const actor={email:'wx2064@gmail.com'};
test('GRA cards offer fixed approval and preserve earlier scores while other sources retain manual grades',()=>{
 const item={nativePoints:null,title:'Ocorrência A',name:'Ana',text:'Revisar o protocolo',origin:{occurrence:{origin:'app'}}};
 const pending=contributionCard(item,null,'occurrences');
 assert.match(pending,/Aprovar · 1 ponto/);
 assert.match(pending,/Não aprovar/);
 assert.doesNotMatch(pending,/type="number"/);
 const approved=contributionCard(item,{cents:100,policy:'GRA_APPROVAL_V1'},'occurrences');
 assert.match(approved,/Aprovada · 1 ponto/);
 assert.match(approved,/Anular aprovação/);
 const legacy=contributionCard(item,{cents:325},'occurrences');
 assert.match(legacy,/Lançamento anterior · 3,25 pontos/);
 assert.doesNotMatch(legacy,/<form/);
 const hospital=contributionCard({...item,origin:{occurrence:{origin:'hospital'}}},null,'occurrences');
 assert.match(hospital,/type="number" min="0" max="1000"/);
 for(const source of ['indicators','evaluations']){
  const graded=contributionCard(item,{cents:0},source);
  assert.match(graded,/value="0"/);
  assert.match(graded,/Registrada · 0 pontos/);
 }
 assert.doesNotMatch(contributionCard(item,null,'documents'),/type="number"/);
});

test('a designated GRA manager sees only eligible GRA suggestions and their current grades',async()=>{
 const manager={uid:'manager',email:'manager@example.test'};
 const documents=new Map([
  ['users/manager',{...manager,active:true,access:true}],['occurrenceGraGrants/manager',{enabled:true}],
  ['users/member',{uid:'member',displayName:'Integrante'}],
  ['occurrenceFollowups/closed',{origin:'app',title:'GRA concluída'}],
  ['occurrenceFollowups/closed/analysisQuestionnaire/current',{responsesUntil:100}],
  ['occurrenceFollowups/open',{origin:'app'}],['occurrenceFollowups/open/analysisQuestionnaire/current',{responsesUntil:500}],
  ['occurrenceFollowups/gr-2',{origin:'hospital'}]
 ]);
 const FC={page:async()=>['closed','open','gr-2'].map(reference=>({
  path:`occurrenceFollowups/${reference}/ethicalPollResponses/member`,data:{comment:reference,submittedAt:90}
 })),getMany:async keys=>keys.map(key=>documents.get(key.join('/')))};
 const fk={getMany:async keys=>keys.map(()=>({uid:'member',source:'occurrences',cents:100,version:1}))};
 const list=createFiContributionReader({stores:{FC},fk,now:()=>200});
 const result=await list(manager,{source:'occurrences'});
 assert.deepEqual(result.items.map(({text,grade})=>[text,grade]),[['closed',{cents:100,version:1}]]);
 await assert.rejects(list(manager,{source:'indicators'}),{code:'FI_FORBIDDEN'});
 documents.set('occurrenceGraGrants/manager',{enabled:false});
 await assert.rejects(list(manager,{source:'occurrences'}),{code:'FI_FORBIDDEN'});
 const admin={uid:'admin',email:'admin@example.test',profile:{permissions:{admin:true}}};
 assert.deepEqual((await list(admin,{source:'occurrences'})).items.map(item=>item.text),['closed']);
 await assert.rejects(list(admin,{source:'documents'}),{code:'FI_FORBIDDEN'});
});

test('GRA review uses the existing grade id and atomically approves, retries and cancels only the suggestion',async()=>{
 const manager={uid:'manager',email:'manager@example.test'};
 let grant=true;
 const FC={page:async()=>[{path:'occurrenceFollowups/gra-1/ethicalPollResponses/member',data:{comment:'Proposta',submittedAt:90}}],
  getMany:async keys=>keys.map(([collection,id])=>({
   'users/manager':{...manager,active:true,access:true},'occurrenceGraGrants/manager':{enabled:grant},
   'users/member':{uid:'member',displayName:'Integrante'},'occurrenceFollowups/gra-1':{origin:'app'},
   'occurrenceFollowups/gra-1/analysisQuestionnaire/current':{responsesUntil:100},
   'occurrenceFollowups/gra-1/ethicalPollResponses/member':{comment:'Proposta',submittedAt:90}
  })[collection+'/'+id])};
 const totalKey='functionalContributionTotals/member';
 const data=new Map([[totalKey,{uid:'member',cents:-425}]]);
 const fk={async transaction(execute){
  const staged=[];
  const result=await execute({getMany:async keys=>keys.map(key=>data.get(key.join('/'))),
   set:(collection,id,row)=>staged.push([`${collection}/${id}`,row])});
  for(const [key,row] of staged)data.set(key,row);
  return result;
 }};
 const [{id}]=(await createFiContributionReader({stores:{FC},people:{}})(actor,{source:'occurrences'})).items;
 const review=createGraContributionReviewer({fc:FC,fk,now:()=>200});
 const input={reference:'gra-1',uid:'member',points:1,version:0};
 const policy='GRA_APPROVAL_V1';
 assert.deepEqual(await review(manager,input),{cents:100,version:1,policy});
 assert.deepEqual(await review(manager,input),{cents:100,version:1,policy});
 assert.equal(data.get(totalKey).cents,-325);
 assert.equal(data.get(`functionalContributionScores/${id}`).updatedBy,'manager');
 await assert.rejects(review(manager,{...input,points:0}),{code:'CONTRIBUTION_SCORE_CHANGED'});
 for(const points of [-1,1.001,1000.01,1.5,3.25,'1',null])await assert.rejects(review(manager,{...input,points}),{code:'FI_INPUT_INVALID'});
 await assert.rejects(review(manager,{...input,reference:'gr-8'}),{code:'FI_CONTRIBUTION_NOT_FOUND'});
 await assert.rejects(review(manager,{...input,uid:'missing'}),{code:'FI_CONTRIBUTION_NOT_FOUND'});
 assert.deepEqual(await review(manager,{...input,points:0,version:1}),{cents:0,version:2,policy});
 assert.equal(data.get(totalKey).cents,-425);
 const admin={...actor,uid:'admin',profile:{role:'administrador_app'}};
 assert.deepEqual(await review(admin,{...input,version:2}),{cents:100,version:3,policy});
 const scoreKey='functionalContributionScores/'+id;
 const legacy={...data.get(scoreKey),cents:400};
 delete legacy.policy;
 data.set(scoreKey,legacy);
 data.set(totalKey,{uid:'member',cents:-25});
 await assert.rejects(review(admin,{...input,version:3}),{code:'FI_CONTRIBUTION_LEGACY'});
 assert.equal(data.get(scoreKey).cents,400);
 assert.equal(data.get(totalKey).cents,-25);
 grant=false;
 await assert.rejects(review(manager,{...input,version:2}),{code:'FI_FORBIDDEN'});
 assert.equal(data.get(totalKey).cents,-25);
});

test('NSP contributions retain manual scoring through the authorized administrator',async()=>{
 const fc={getMany:async keys=>keys.map(([collection])=>collection==='occurrenceFollowups'?{origin:'hospital'}:
  collection.endsWith('/ethicalPollResponses')?{comment:'Proposta para NSP',submittedAt:100}:null)};
 const writes=[];
 const fk={transaction:async run=>run({getMany:async()=>[null,null],set:(collection,id,row)=>writes.push({collection,id,row})})};
 const review=createGraContributionReviewer({fc,fk,now:()=>200});
 const input={reference:'gr-8',uid:'member',points:3.25,version:0};
 await assert.rejects(review({email:'admin@example.test',uid:'other',profile:{permissions:{admin:true}}},input),{code:'FI_CONTRIBUTION_NOT_FOUND'});
 assert.deepEqual(await review({...actor,uid:'admin',profile:{permissions:{admin:true}}},input),{cents:325,version:1});
 assert.equal(writes[0].row.title,'Ocorrência · gr-8');
 assert.equal(writes[1].row.cents,325);
});

test('GRA reviewers can open Contribuições da Equipe without other administrative controls',()=>{
 const panel=renderFiControl({profile:{displayName:'Gestor'},graReviewer:true});
 assert.match(panel,/data-fi-contributions/);
 assert.doesNotMatch(panel,/data-fi-scoring|data-fi-planning-route|data-fi-nav="people"/);
});

test('central fetches only one source page, resolves themes and authors in one batch, and omits empty comments',async()=>{
 const calls=[];
 const FC={
  async page(collection,criteria){
   calls.push([collection,criteria]);
   return [
    {path:'occurrenceFollowups/case/ethicalPollResponses/ana',data:{comment:'Revisar o protocolo',submittedAt:23}},
    {path:'occurrenceFollowups/case/ethicalPollResponses/bia',data:{comment:'  '}}
   ];
  },
  async getMany(keys){calls.push(keys);return [{title:'Protocolo de confirmação',origin:'app',formId:'F03',sequence:12},{uid:'ana',displayName:'Ana'}];}
 };
 const read=createFiContributionReader({stores:{FC},people:{}});
 await assert.rejects(read({email:'outro@gmail.com'},{source:'occurrences'}),{code:'FI_FORBIDDEN'});
 assert.equal(calls.length,0);
 const result=await read(actor,{source:'occurrences'});
 assert.deepEqual(contributionPath('occurrences',result.items[0]).map(part=>part.label),[
  'Análise de ocorrências - SAHMT','Notificação de Incidente Assistencial',
  'Notificação de Incidentes Assistenciais','GRA 012 · Protocolo de confirmação'
 ]);
 assert.deepEqual(calls[1],[['occurrenceFollowups','case'],['users','ana']]);
 assert.equal(calls[0][1].limit,16);
 assert.deepEqual(calls[0][1].fields,['comment','submittedAt']);
 assert.equal(result.nextCursor,null);
 assert.deepEqual(result.items.map(({id,...item})=>[id.length,item]),[[64,{
  uid:'ana',title:'Protocolo de confirmação',name:'Ana',text:'Revisar o protocolo',nativePoints:null,at:23,reference:'case',
  origin:{id:'occurrenceFollowups/case',label:'Protocolo de confirmação',folders:[],occurrence:{origin:'app',formId:'F03',sequence:12,hospitalNumber:''}}
 }]]);
});

test('both training attempts share one suggestion card, native score and optimistic version',async()=>{
 const FB={
  async page(){return [{path:'htmlTrainingStates/training_ana',data:{trainingId:'training',uid:'ana',version:4,
   attempts:[{suggestion:'Primeira',completedAt:10},{suggestion:'Segunda',completedAt:30}],suggestionDecision:{points:2,decidedAt:20}}}];},
  async getMany(){return [{title:'Documento A',folderPath:['Protocolos','Protocolos do SAHMT','Especialidade']},null];}
 };
 const read=createFiContributionReader({stores:{FB},people:{getMany:async()=>[{uid:'ana',displayName:'Ana'}]}});
 const result=await read(actor,{source:'documents'});
 assert.equal(result.items.length,1);
 assert.deepEqual(result.items.map(({origin})=>origin),[{
  id:'htmlTrainings/training',label:'Documento A',
  folders:['Protocolos','Protocolos do SAHMT','Especialidade'].map(label=>({id:label,label}))
 }]);
 const [item]=result.items;
 assert.equal(item.nativePoints,2);
 assert.equal(item.trainingReview.version,4);
 assert.deepEqual(item.suggestions,[{attempt:1,text:'Primeira'},{attempt:2,text:'Segunda'}]);
 const markup=contributionCard(item,null,'documents');
 assert.match(markup,/Tentativa 1/);
 assert.match(markup,/Tentativa 2/);
 assert.equal((markup.match(/name="points"/g)||[]).length,1);
 assert.match(markup,/min="0" max="2"/);
});

test('indicator contributions resolve the unit and indicator before the analysis item',async()=>{
 const FC={
  async page(){return [{path:'qmentumParticipations/p1',data:{unitId:'u1',analysisId:'a1',
   actorUid:'ana',suggestion:'Ajustar coleta',createdAt:100,status:'REJECTED'}}];},
  async getMany(keys){
   assert.deepEqual(keys,[['qmentumUnits/u1/quarterlyAnalyses','a1'],['users','ana'],['qmentumUnits','u1']]);
   return [{title:'Revisão',indicatorId:'QM18',quarter:2,year:2026},{uid:'ana',name:'Ana'},{name:'Unidade A'}];
  }
 };
 const {items}=await createFiContributionReader({stores:{FC},people:{}})(actor,{source:'indicators'});
 assert.equal(items[0].nativePoints,0);
 assert.deepEqual(items[0].origin,{id:'qmentumUnits/u1/quarterlyAnalyses/a1',label:'2º trimestre de 2026',analysisDate:null,
  folders:[{id:'u1',label:'Unidade A'},{id:'QM18',label:'Efetividade do Protocolo de Cirurgia Segura'}]});
 assert.deepEqual(contributionPath('indicators',items[0]).map(part=>part.label),[
  'Unidade A','Efetividade do Protocolo de Cirurgia Segura','Análises trimestrais','2º trimestre de 2026',
  'Análise crítica trimestral e plano de melhoria · a1'
 ]);
});

test('a paginated collection-group query projects fields and never accepts a cursor outside its source',async()=>{
 const requests=[];
 const store=createFiStore({projectId:FI_PROJECTS.FC,allowedCollections:['ethicalPollResponses'],getAccessToken:async()=>'fixture',
  readOnly:true,fetchImpl:async(_url,init)=>{requests.push(JSON.parse(init.body));return Response.json([]);}});
 const options={fields:['comment'],groupParent:'occurrenceFollowups',limit:16};
 await assert.rejects(store.page('ethicalPollResponses',{...options,cursor:'users/actor'}),{code:'FI_INPUT_INVALID'});
 assert.equal(requests.length,0);
 await store.page('ethicalPollResponses',{...options,cursor:'occurrenceFollowups/ref/ethicalPollResponses/author'});
 const q=requests[0].structuredQuery;
 assert.deepEqual(q.select,{fields:[{fieldPath:'comment'}]});
 assert.equal(q.startAt.before,false);
 assert.match(q.startAt.values[0].referenceValue,/\/documents\/occurrenceFollowups\/ref\/ethicalPollResponses\/author$/);
});

test('the evaluations tab selects only indexed suggestion statuses before reading Firestore participations',async()=>{
 const requests=[];
 const FB=createFiStore({projectId:FI_PROJECTS.FB,allowedCollections:['evaluationParticipations'],getAccessToken:async()=>'fixture',
  readOnly:true,fetchImpl:async(_url,init)=>{requests.push(JSON.parse(init.body));return Response.json([]);}});
 const read=createFiContributionReader({stores:{FB},people:{}});
 assert.deepEqual(await read(actor,{source:'evaluations'}),{items:[],nextCursor:null});
 assert.equal(requests.length,1);
 assert.deepEqual(requests[0].structuredQuery.where,{fieldFilter:{
  field:{fieldPath:'suggestion.status'},op:'IN',value:{arrayValue:{values:[
   {stringValue:'PENDING'},{stringValue:'APPROVED'},{stringValue:'REJECTED'}
  ]}}
 }});
});

test('the button is scoped to the scoring administrator and cards escape contributions and include saved scores',()=>{
 const profile={permissions:{admin:true}};
 assert.match(renderFiControl({profile,scoreAdministrator:true}),/Contribuições da Equipe/);
 assert.doesNotMatch(renderFiControl({profile}),/Contribuições da Equipe/);
 assert.doesNotMatch(renderFiControl({profile:{},scoreAdministrator:true}),/Contribuições da Equipe/);
 const item={title:'Tema A',name:'Ana',text:'<img src=x onerror=alert(1)>',nativePoints:null};
 assert.match(contributionCard(item,{cents:125,version:1}),/Tema A[\s\S]*Ana[\s\S]*&lt;img[\s\S]*value="1.25"[\s\S]*Atualizar nota/);
 assert.doesNotMatch(contributionCard({...item,nativePoints:2}),/<form/);
});

test('manual reviews count toward all institutional groups without modifying automatic activity totals',()=>{
 const people=[{uid:'ana',name:'Ana',institutionalGroup:'team',items:[]},{uid:'bia',name:'Bia',institutionalGroup:'resident',items:[]}];
 const rows=buildActivityRanking(people,new Map([['ana',{total:6,obligationCredits:[]}]]),new Map(),new Map([['ana',2.25],['bia',1.5]]));
 assert.deepEqual(rows.map(row=>[row.group,row.total,row.contributionPoints]),[['EFETIVO',8.25,2.25],['RESIDENTE',1.5,1.5]]);
});

test('FI opens only the selected contribution folder and waits for explicit pagination',async()=>{
 const calls=[],nodes=new Map();
 function element(){
   const children=new Map();
   return {dataset:{},setAttribute(){},append(){},replaceChildren(){},focus(){},querySelector(k){
     if(!children.has(k))children.set(k,element());
     return children.get(k);
   }};
 }
 const host={ownerDocument:{createElement:element},querySelector(k){
   if(!nodes.has(k))nodes.set(k,element());
   return nodes.get(k);
 }};
 mountFiContributions(host,{current:()=>true,request:async(_,input)=>{
   calls.push(input);
   return {items:[],nextCursor:input.cursor?null:'next'};
 },readScores:()=>assert.fail('No grades needed for an empty page')});
 assert.deepEqual(calls,[]);
 const show=host.querySelector('[data-source="indicators"]');
 show.onclick();await new Promise(resolve=>setImmediate(resolve));
 show.onclick();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[{source:'indicators',cursor:null}]);
 const more=host.querySelector('#fi-contribution-indicators').querySelector('.fi-contribution-more');
 assert.equal(more.hidden,false);
 more.onclick();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(more.hidden,true);
 assert.deepEqual(calls[1],{source:'indicators',cursor:'next'});
});
