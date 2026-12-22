import test from 'node:test';
import assert from 'node:assert/strict';
import {
 buildInternalTeamAnalysis, resolveTeamBallots, tallyTeamBallots, teamAnalysisButtons, teamAnalysisPrompt, teamScoreDeltas,
 validateTeamActionRecord, validateTeamAnalysis, validateTeamBallot, validateTeamTemplate, TEAM_TEMPLATE_PROMPT
} from '../src/qmentum-team-analysis.js';
import {teamAnalysisView} from '../src/qmentum-team-ui.js';

const modelResult = () => ({
 analysis: 'Os registros do período indicam oscilação na taxa.',
 effectiveness: 'Eficácia não verificável: não há registro da execução.',
 problem: [
  {text:'Registros incompletos de técnica',kind:'PROBLEM'},
  {text:'Diferença de preenchimento entre meses',kind:'PROBLEM'},
  {text:'Não foi identificado problema com os dados disponíveis',kind:'NO_PROBLEM'}
 ],
 cause: [
  {text:'Campos ausentes no formulário',problemIds:['A']},
  {text:'Fluxo de conferência divergente',problemIds:['B']},
  {text:'Padronização pendente',problemIds:['A','B']}
 ],
 priority: [
  {text:'Priorizar a ausência de campos pela frequência',causeId:'A'},
  {text:'Priorizar a conferência pelo impacto',causeId:'B'},
  {text:'Priorizar a padronização pela recorrência',causeId:'C'}
 ],
 action: [
  {text:'Revisar o formulário e registrar a versão',causeId:'A'},
  {text:'Registrar as divergências da conferência',causeId:'B'},
  {text:'Implantar a versão padronizada e conferir os registros',causeId:'C'}
 ]
});
const fullBallot = (problem, cause, priority, action) => ({problem,cause,priority,action});

test('prompt uses the preceding quarter, preserves zero and excludes unrelated fields', () => {
 const facts = {
  indicatorId:'QM01', year:2027, quarter:1, months:[
   {month:1,result:{N:0,D:24,ratio:0,status:'VALID',targetValidated:true,target:0.01}},
   {month:2,result:null},{month:3,result:null}
  ],
  aggregate:{ratio:null,comment:'private'}, previous:{aggregate:{ratio:0.01,comment:'private'}}, uid:'private'
 };
 const previousFinal = {unitId:'unit-a',indicatorId:'QM01',year:2026,quarter:4,action:'Registrar divergências',completed:true,treatments:'private',uid:'private'};
 const {instruction,data} = teamAnalysisPrompt({unitId:'unit-a',facts,previousFinal});
 assert.match(instruction,/FORM GQL017/);
 assert.equal(data.months[0].rate,0);
 assert.equal(data.months[1].rate,null);
 assert.equal(data.previousFinal.actionRecorded,true);
 assert.equal(Object.hasOwn(data.previousFinal,'action'),false);
 assert.equal(JSON.stringify(data).includes('private'),false);
 assert.equal(teamAnalysisPrompt({unitId:'unit-a',facts,previousFinal:{...previousFinal,quarter:3}}).data.previousFinal,null);
 assert.equal(teamAnalysisPrompt({unitId:'unit-b',facts,previousFinal}).data.previousFinal,null);
});

test('model output must have three distinct alternatives and valid links', () => {
 const generated = modelResult();
 assert.deepEqual(validateTeamAnalysis(generated).cause.map(({id})=>id),['A','B','C']);
 generated.cause[0].problemIds = ['C'];
 assert.throws(()=>validateTeamAnalysis(generated),/CONTENT_INVALID/);
 const duplicate = modelResult();
 duplicate.action[1].text = duplicate.action[0].text.toUpperCase();
 assert.throws(()=>validateTeamAnalysis(duplicate),/CONTENT_INVALID/);
});

test('internal assembly handles confirmed zero, clinical direction and a verified preceding action', () => {
 const rate={N:0,D:50,ratio:0,status:'VALID',target:0.01,targetValidated:true};
 const facts={indicatorId:'QM01',quarter:1,year:2027,
  months:[1,2,3].map(month=>({month,result:rate})),aggregate:{...rate,D:150},
  previous:{year:2026,quarter:4,aggregate:{N:3,D:150,ratio:0.02,status:'VALID'}},comparison:-0.02};
 const previousFinal={unitId:'unit-a',indicatorId:'QM01',year:2026,quarter:4,action:'Ação trimestral',completed:true};
 const analysis=buildInternalTeamAnalysis({unitId:'unit-a',facts,previousFinal});
 assert.match(analysis.analysis,/Janeiro 0,00% \(0\/50\)/);
 assert.match(analysis.analysis,/Meta de referência atual: até 1,00% \(atingida\)/);
 assert.match(analysis.effectiveness,/evolução foi favorável/);
 assert.equal(analysis.problem[2].kind,'NO_PROBLEM');
 assert.equal(analysis.action.length,3);
});

const referenceFacts=(indicatorId,ratio,{status='VALID',D=100}={})=>{
 const result={N:ratio===null?0:ratio*D,D,ratio,status,target:.95,targetValidated:true,targetSource:'WORKSHEET'};
 return {indicatorId,year:2026,quarter:3,months:[7,8,9].map(month=>({month,result:{...result}})),
  aggregate:{...result,N:result.N*3,D:D*3},previous:null,comparison:null};
};

test('new team prompts use the current adopted reference, preserving the source facts',()=>{
 const facts=referenceFacts('QM05',.03),before=structuredClone(facts);
 const {data}=teamAnalysisPrompt({facts});
 assert.ok(data.reference,'a referência usada deve acompanhar os dados');
 assert.equal(data.reference.target,.03);
 assert.equal(data.reference.targetInclusive,false);
 assert.equal(data.reference.origin,'ADOPTED_INTERNATIONAL_TARGET');
 assert.equal(data.reference.referenceVersion,'international-targets-2026-12-07');
 assert.equal(data.reference.adoptedOn,'2026-12-07');
 assert.equal(data.reference.comparisonBasis,'CURRENT_ADOPTED_REFERENCE');
 assert.ok(data.reference.sources.some(source=>source.url.includes('DossieValor2025')));
 assert.ok(data.reference.criterion.includes(data.reference.adaptation));
 assert.ok(data.months.every(month=>month.target===.03&&month.targetInclusive===false&&month.targetAttained===false));
 assert.equal(data.aggregate.targetAttained,false);
 assert.deepEqual(facts,before);
});

test('internal analyses apply strict targets without adding markup rejected by validation',()=>{
 const atLimit=buildInternalTeamAnalysis({facts:referenceFacts('QM05',.03)});
 assert.match(atLimit.analysis,/Meta de referência atual: inferior a 3,00% \(não atingida\)/);
 assert.match(atLimit.analysis,/Einstein/);
 assert.match(atLimit.analysis,/07\/12\/2026/);
 assert.doesNotMatch(atLimit.analysis,/[<>]/);
 assert.ok(atLimit.problem.every(option=>option.kind==='PROBLEM'));
 const below=buildInternalTeamAnalysis({facts:referenceFacts('QM05',.029)});
 assert.match(below.analysis,/inferior a 3,00% \(atingida\)/);
 const inclusive=buildInternalTeamAnalysis({facts:referenceFacts('QM17',.90)});
 assert.match(inclusive.analysis,/pelo menos 90,00% \(atingida\)/);
});

test('zero targets assess measured zero but never classify missing or inapplicable results',()=>{
 const zero=buildInternalTeamAnalysis({facts:referenceFacts('QM08',0)});
 assert.match(zero.analysis,/até 0,00% \(atingida\)/);
 const event=buildInternalTeamAnalysis({facts:referenceFacts('QM08',.01)});
 assert.match(event.analysis,/até 0,00% \(não atingida\)/);
 for(const options of [{status:'NOT_APPLICABLE',D:0},{status:'INFORMED',D:100}]){
  const facts=referenceFacts('QM08',options.D===0?null:0,options);
  assert.equal(teamAnalysisPrompt({facts}).data.aggregate.targetAttained,null);
  assert.doesNotMatch(buildInternalTeamAnalysis({facts}).analysis,/\((?:não )?atingida\)/);
 }
});

test('team view separates the recorded historical target from the current reference',()=>{
 for(const target of [.05,null]){
  const summary={phase:'CLOSED',analysis:modelResult(),meta:{indicatorId:'QM05',year:2026,quarter:1,target}};
  const before=structuredClone(summary);
  const html=teamAnalysisView({view:'team',name:'Indicador sintético',summary});
  assert.match(html,/Meta de referência atual/);
  assert.match(html,/inferior a 3,00%/);
  assert.match(html,/Meta registrada nesta análise/);
  assert.match(html,target===null?/Sem meta registrada na análise histórica/:/5,00%.*comparador não registrado/);
  assert.doesNotMatch(html,/Meta não cadastrada para o período/);
  assert.deepEqual(summary,before);
 }
});

test('a saved reference remains visible when its version differs from the current reference',()=>{
 const reference={indicatorId:'QM05',target:.04,targetInclusive:true,direction:'lower',origin:'ADOPTED_INTERNATIONAL_TARGET',
  originLabel:'Referência anterior',shortLabel:'Referência anterior',referenceVersion:'previous-reference',adoptedOn:'2026-01-01'};
 const summary={phase:'CLOSED',analysis:modelResult(),meta:{indicatorId:'QM05',year:2026,quarter:1,target:.04,reference}};
 const before=structuredClone(summary);
 const html=teamAnalysisView({view:'team',name:'Indicador sintético',summary});
 assert.match(html,/até 4,00%/);
 assert.match(html,/previous-reference/);
 assert.match(html,/inferior a 3,00%/);
 assert.match(html,/international-targets-2026-12-07/);
 assert.deepEqual(summary,before);
});

test('internal assembly keeps incomplete figures distinct and does not assert an absent comparison', () => {
 const facts={indicatorId:'QM01',year:2026,quarter:1,
  months:[{month:1,result:null},{month:2,result:{N:null,D:null,ratio:0.03,status:'INFORMED'}},
   {month:3,result:{N:0,D:0,ratio:null,status:'NOT_APPLICABLE'}}],
  aggregate:{ratio:null,status:'PENDING'},previous:null,comparison:null};
 const analysis=buildInternalTeamAnalysis({facts});
 assert.match(analysis.analysis,/Janeiro com dados insuficientes/);
 assert.match(analysis.analysis,/fevereiro 3,00% informada/);
 assert.match(analysis.analysis,/março sem casos elegíveis/);
 assert.match(analysis.effectiveness,/Eficácia não verificável/);
 assert.ok(analysis.problem.every(option=>option.kind==='PROBLEM'));
});

test('optional ChatGPT template supplies only generic choices and is validated before use', () => {
 assert.match(TEAM_TEMPLATE_PROMPT,/Exemplo fictício/);
 const template={cause:['Hipótese A','Hipótese B','Hipótese C'],priority:['Critério A','Critério B','Critério C'],
  action:['Conferir os meses','Revisar a contagem','Registrar as tratativas']};
 const facts={indicatorId:'QM01',year:2026,quarter:1,months:[1,2,3].map(month=>({month,result:null})),
  aggregate:{ratio:null,status:'PENDING'},previous:null,comparison:null};
 const internal=buildInternalTeamAnalysis({facts});
 const imported=buildInternalTeamAnalysis({facts,template});
 assert.equal(imported.analysis,internal.analysis);
 assert.equal(imported.effectiveness,internal.effectiveness);
 assert.deepEqual(imported.problem,internal.problem);
 assert.equal(imported.action[1].text,'Revisar a contagem');
 assert.throws(()=>validateTeamTemplate({...template,action:['Orientar a equipe',...template.action.slice(1)]}),/TEMPLATE_INVALID/);
});

test('the no-problem option ends the ballot and the result at item 3', () => {
 const analysis = validateTeamAnalysis(modelResult());
 const ballot = {problem:'C'};
 assert.throws(()=>validateTeamBallot(analysis,fullBallot('C','A','A','A')),/BALLOT_INVALID/);
 const counts = tallyTeamBallots(analysis,[ballot,ballot,fullBallot('A','A','A','A')]);
 const result = resolveTeamBallots(analysis,counts);
 assert.deepEqual(Object.keys(result.choices),['problem']);
 assert.equal(result.choices.problem.votes,2);
 assert.deepEqual(result.pending,[]);
});

test('ties and incompatible winners require a justified compatible choice with votes', () => {
 const analysis = validateTeamAnalysis(modelResult());
 const tally = ballots=>tallyTeamBallots(analysis,ballots);
 const tie = tally([fullBallot('A','A','A','A'),fullBallot('B','B','B','B')]);
 assert.equal(resolveTeamBallots(analysis,tie).pending[0].reason,'TIE');
 assert.throws(()=>resolveTeamBallots(analysis,tie,{problem:{id:'C',justification:'Justificativa'}}),/RESOLUTION_INVALID/);
 const conflicting = tally([fullBallot('A','B','A','A'),fullBallot('A','B','A','A'),fullBallot('B','A','A','A')]);
 const blocked = resolveTeamBallots(analysis,conflicting);
 assert.equal(blocked.pending[0].reason,'INCOMPATIBLE');
 assert.deepEqual(blocked.pending[0].alternatives.map(({id})=>id),['A']);
 const corrected = resolveTeamBallots(analysis,conflicting,{cause:{id:'A',justification:'O vínculo com o problema A foi confirmado.'}});
 assert.deepEqual(corrected.pending,[]);
 assert.equal(corrected.choices.cause.votes,1);
 assert.equal(corrected.choices.action.id,'A');
});

test('each scoring round calculates one credit or debit per eligible UID', () => {
 assert.deepEqual(teamScoreDeltas(['u1','u2','u1'],['u1','outsider']),[
  {uid:'u1',points:1},{uid:'u2',points:-1}
 ]);
});

test('result color follows the action phase and each member’s acknowledgement', () => {
 assert.deepEqual(teamAnalysisButtons({phase:'VOTING'}),{team:'RED',result:null});
 assert.equal(teamAnalysisButtons({phase:'ACTION_PENDING',canCompleteAction:true}).result,'RED');
 assert.equal(teamAnalysisButtons({phase:'ACTION_PENDING',canCompleteAction:false}).result,null);
 assert.equal(teamAnalysisButtons({phase:'ACK_OPEN',acknowledged:false}).result,'YELLOW');
 assert.equal(teamAnalysisButtons({phase:'ACK_OPEN',acknowledged:true}).result,'GREEN');
 assert.equal(teamAnalysisButtons({phase:'CLOSED',acknowledged:true}).result,'GREEN');
});

test('action registration requires a real deadline and documented treatments when applicable', () => {
 assert.equal(validateTeamActionRecord(null,{actionRequired:false,completion:true}),null);
 assert.throws(()=>validateTeamActionRecord({deadline:'2026-02-30',treatments:'Reunião realizada'},{actionRequired:true}),/ACTION_RECORD_INVALID/);
 assert.throws(()=>validateTeamActionRecord({deadline:'2026-12-15',treatments:' '},{actionRequired:true}),/ACTION_RECORD_INVALID/);
 assert.deepEqual(validateTeamActionRecord({deadline:'2026-12-15',treatments:' Versão revisada '},{actionRequired:true,completion:true}),{
  deadline:'2026-12-15',treatments:'Versão revisada',completed:true
 });
});

test('the analysis text gives each of the 18 indicators a specific factual reading for all four questions',async()=>{
 const {QMENTUM_INDICATORS}=await import('../src/qmentum-catalog.js');
 const {indicatorAnalysisReading}=await import('../src/qmentum-analysis-reading.js');
 const causes=new Set();
 for(const indicator of QMENTUM_INDICATORS){
  const entries=indicatorAnalysisReading(indicator.id);
  assert.deepEqual(entries.map(row=>row.title),[
   'Identificação do problema','Identificação das causas','Priorização das causas','Plano de ação'
  ]);
  assert.ok(entries[0].text.includes(indicator.numeratorLabel.toLocaleLowerCase('pt-BR')));
  assert.match(entries[0].text,indicator.rule==='complement'?/complemento da proporção/:/O resultado é a proporção/);
  assert.match(entries[0].text,indicator.direction==='higher'?/Taxas mais altas/:/Taxas mais baixas/);
  assert.match(entries[1].text,/não comprova suas causas/);
  assert.match(entries[1].text,/hipótese a investigar/);
  assert.match(entries[2].text,/não é possível estabelecer sua prioridade/);
  assert.match(entries[3].text,/responsável, prazo, registro da execução e nova medição comparável/);
  causes.add(entries[1].text);
 }
 assert.equal(causes.size,18);
 assert.deepEqual(indicatorAnalysisReading('unknown'),[]);
 assert.match(indicatorAnalysisReading('QM03')[0].text,/sem casos de intoxicação não pode ser interpretado/);
 assert.match(indicatorAnalysisReading('QM11')[0].text,/não comprova, por si só, eficácia causal/);
 assert.match(indicatorAnalysisReading('QM14')[0].text,/Vários episódios em um procedimento/);
 assert.match(indicatorAnalysisReading('QM16')[1].text,/30 dias/);
});

test('the supplementary reading uses the published analytical text without rewriting historical records',()=>{
 const analysis=validateTeamAnalysis(modelResult());
 const summary={phase:'CLOSED',analysis,meta:{indicatorId:'QM05',year:2026,quarter:1,target:.04}};
 const before=structuredClone(summary);
 const html=teamAnalysisView({view:'team',name:'Náuseas e vômitos',summary});
 const original=html.indexOf(analysis.analysis),effect=html.indexOf(analysis.effectiveness);
 const reading=html.indexOf('Evidências para a Fase I');
 assert.ok(original>=0&&effect>original&&reading>effect);
 assert.match(html,/janela do intraoperatório à alta anestésica/);
 assert.match(html,/causa permanece uma hipótese/);
 assert.deepEqual(summary,before);
});

test('Phase 2 displays the one recorded action and its deadline and evidence fields',()=>{
 const analysis=validateTeamAnalysis(modelResult());
 const meta={indicatorId:'QM05',year:2026,quarter:1,target:.04};
 const choice={id:'B',text:'Conferir os registros mensais.',votes:12};
 const result={analysis:analysis.analysis,effectiveness:analysis.effectiveness,choices:{
  problem:{text:'Problema registrado',votes:12},cause:{text:'Causa investigada',votes:12},
  priority:{text:'Critério documentado',votes:12},action:choice
 },action:{deadline:'2026-12-31',treatments:'Registro anterior'}};
 const summary={phase:'ACTION_PENDING',meta,analysis};
 const before=structuredClone(result);
 for(const role of [{admin:true},{manager:true}]){
  const html=teamAnalysisView({view:'result',name:'Indicador',summary,management:{result},...role});
  assert.match(html,/Ação preconizada — atenção especial da equipe/);
  assert.equal(html.split(choice.text).length-1,1);
  assert.match(html,/Prevalência registrada: 12 votos/);
  assert.match(html,/Prazo para execução<input type="date"[^>]+value="2026-12-31" required/);
  assert.match(html,/Resultado e evidência da ação/);
  assert.match(html,/Registro anterior<\/textarea>/);
  assert.match(html,/LIBERAR CIÊNCIA PARA A EQUIPE/);
  assert.ok(html.indexOf('LIBERAR CIÊNCIA PARA A EQUIPE')>html.indexOf('</textarea>'));
  assert.doesNotMatch(html,/6- Plano de ação/);
 }
 assert.deepEqual(result,before);
});

test('Phase 2 reads the recorded evidence after release and leaves the absence of an action explicit',()=>{
 const analysis=validateTeamAnalysis(modelResult());
 const meta={indicatorId:'QM05',year:2026,quarter:1,target:.04};
 const result={analysis:analysis.analysis,effectiveness:analysis.effectiveness,choices:{
  action:{text:'Conferir os registros mensais.',votes:12}
 },action:{deadline:'2026-12-31',treatments:'Resultado registrado & comprovado'}};
 const summary={phase:'ACK_OPEN',meta,analysis,result};
 const html=teamAnalysisView({view:'result',name:'Indicador',summary,receipt:{acknowledged:false}});
 assert.match(html,/31\/12\/2026/);
 assert.match(html,/Resultado e evidência da ação/);
 assert.match(html,/Resultado registrado &amp; comprovado/);
 assert.doesNotMatch(html,/data-team-deadline|data-team-treatments/);
 assert.match(html,/DAR CIÊNCIA/);
 const noAction=teamAnalysisView({view:'result',name:'Indicador',summary:{phase:'ACTION_PENDING',meta,analysis},
  management:{result:{...result,choices:{},action:null}},admin:true});
 assert.match(noAction,/Não há ação preconizada/);
 assert.doesNotMatch(noAction,/data-team-deadline|data-team-treatments/);
});
