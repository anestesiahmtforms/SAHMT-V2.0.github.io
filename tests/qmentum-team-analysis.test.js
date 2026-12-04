import test from 'node:test';
import assert from 'node:assert/strict';
import {
 buildInternalTeamAnalysis, resolveTeamBallots, tallyTeamBallots, teamAnalysisButtons, teamAnalysisPrompt, teamScoreDeltas,
 validateTeamActionRecord, validateTeamAnalysis, validateTeamBallot, validateTeamTemplate, TEAM_TEMPLATE_PROMPT
} from '../src/qmentum-team-analysis.js';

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
 assert.match(analysis.analysis,/Meta: 1,00% \(atingida\)/);
 assert.match(analysis.effectiveness,/evolução foi favorável/);
 assert.equal(analysis.problem[2].kind,'NO_PROBLEM');
 assert.equal(analysis.action.length,3);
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
