import {participation} from '../src/activity-eligibility.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActivityRanking,renderActivityRanking,renderRankingActivityDetails,summarizeActivityScore} from '../src/functional-activity-ranking.js';
import {FUNCTIONAL_SELF_EVALUATION_ID,obligationScoreStatus} from '../communication/obligations.js';
import {renderFunctionalPerformanceDetails} from '../src/functional-performance-details.js';
import {scoredActivityCards} from '../src/scoring-activity-links.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const deadline=Date.parse('2026-11-29T22:30:00-03:00');
const row=(activityId,status,overrides={})=>({activityId,kind:'SURVEY',edition:'2026',title:activityId,
  status,deadlineAt:deadline,completedAt:status==='OVERDUE'?null:deadline-1,...overrides});
const person=(uid,name,institutionalGroup,items=[])=>({uid,name,institutionalGroup,items});
const credit={kind:'SURVEY',activityId:'epidemiological',edition:'2026',points:1,earnedAt:deadline-1};

test('activity ranking orders scores descending, breaks ties by name and leaves unconfirmed totals unranked',()=>{
 const rows=[
  {uid:'ana',name:'Ana',group:'EFETIVO',total:null},
  {uid:'zelia',name:'Zélia',group:'EFETIVO',total:999},
  {uid:'bia',name:'Bia',group:'RESIDENTE',total:888},
  {uid:'alvaro',name:'Álvaro',group:'EFETIVO',total:777},
  {uid:'caio',name:'Caio',group:'EFETIVO',total:777},
  {uid:'duda',name:'Duda',group:'EFETIVO',total:-1}
 ];
 const original=structuredClone(rows),html=renderActivityRanking(rows,'EFETIVO','zelia');
 assert.deepEqual([...html.matchAll(/data-fk-activity-person="([^"]+)"/g)].map(match=>match[1]),['zelia']);
 assert.match(html,/Álvaro/);
 assert.doesNotMatch(html,/data-fk-activity-person="alvaro"/);
 assert.match(html,/1º.*Zélia.*functional-ranking-points">999 pontos/);
 assert.match(html,/4º.*Duda.*functional-ranking-points">-1 ponto/);
 assert.match(html,/—.*Ana.*Aguardando consolidação/);
 assert.doesNotMatch(html,/Bia|888/);
 assert.deepEqual(rows,original);
});

test('activity ranking escapes names and identities and reports an empty group',()=>{
 const html=renderActivityRanking([{uid:'a"<&',name:'Ana <script> & "Bia"',group:'RESIDENTE',total:12}],'RESIDENTE','a"<&');
 assert.match(html,/data-fk-activity-person="a&quot;&lt;&amp;"/);
 assert.match(html,/Ana &lt;script&gt; &amp; &quot;Bia&quot;, 12 pontos/);
 assert.match(html,/data-activity-group="RESIDENTE"/);
 assert.doesNotMatch(html,/<script>/);
 assert.equal(renderActivityRanking([],'SUBSTITUTO'),'<p>Nenhum integrante cadastrado neste grupo.</p>');
 assert.equal(renderActivityRanking([{uid:'a',name:'Ana',group:'RESIDENTE'}],'EFETIVO'),'<p>Nenhum integrante cadastrado neste grupo.</p>');
});

test('uma pontuação menor que um centésimo mantém a precisão no ranking',()=>{
 const members=[person('ana','Ana','team'),person('bia','Bia','team')];
 const performance=new Map([['ana',{institutionalGroup:'team',total:0.0075,obligationCredits:[]}],
  ['bia',{institutionalGroup:'team',total:0.008,obligationCredits:[]}]]);
 const ranked=buildActivityRanking(members,performance,new Map(),new Map([['ana',1],['bia',1]]));
 assert.deepEqual(ranked.map(({uid,total})=>[uid,total]),[['bia',1.008],['ana',1.0075]]);
 assert.match(renderActivityRanking(ranked,'EFETIVO'),/1,0075 pontos/);
 const details=renderFunctionalPerformanceDetails({sections:[
  {source:'FC',complete:true,entries:[{label:'Contribuição em indicador',points:0.0075}]}
 ]});
 assert.match(details,/\+0,0075 pontos/);
});

test('monthly occurrence points are shown separately from analysis and hide retired registration credits',()=>{
 const native={source:'FC',complete:true,entries:[
  {label:'Registro de ocorrência',reference:'GRA 003',points:0.5,when:deadline-2},
  {label:'Débito mensal por registros de ocorrências',points:-4,when:deadline-3,occurrenceMonth:'2026-12',occurrenceCount:5},
  {label:'Ganho mensal por registros de ocorrências',points:8,when:deadline,occurrenceMonth:'2026-12',occurrenceCount:5},
  {label:'Análise pela equipe',points:1,when:deadline-1},
  {label:'Ciência da análise final',points:1,when:deadline},
  {label:'Ciência da análise final do indicador',points:2,when:deadline}
 ]};
 const suggestion={title:'Sugestão em GRA · gra-003',points:1,when:deadline+1};
 const personal=renderFunctionalPerformanceDetails({sections:[native]},new Set(),{topicContributions:[{...suggestion,topic:'OCCURRENCE_ANALYSIS'}]});
 const ranking=renderRankingActivityDetails({activities:new Map(),replacedCredits:new Set()},[native,
  {source:'CONTRIBUTION',entries:[{...suggestion,label:suggestion.title},{label:'Sugestão em indicador',points:2}]}]);
 for(const markup of [personal,ranking]){
  assert.equal(markup.match(/Registros de Ocorrências/g)?.length,1);
  assert.match(markup,/Registros de Ocorrências<\/span><strong>4 pontos/);
  assert.match(markup,/VOCÊ REALIZOU: 5 OCORRÊNCIAS · 8 pontos/);
  assert.match(markup,/O SAHMT agradece sua colaboração/);
  assert.match(markup,/Análise de Ocorrências<\/span><strong>3 pontos/);
  assert.equal(markup.match(/Sugestão em GRA · gra-003/g)?.length,1);
  assert.match(markup,/Indicadores<\/span><strong>[24] pontos/);
 }
 assert.doesNotMatch(personal,/GRA 003|\+0,5 pontos/);
 assert.match(ranking,/Indicadores<\/span><strong>4 pontos/);
});

test('action credits and training, research and indicator activities use their respective cards',()=>{
 const subject={activities:new Map(),replacedCredits:new Set()};
 const sections=[
  {source:'CONTRIBUTION',entries:[
   {label:'Execução de ação · GRA4 007',points:3},
   {label:'Ciência final após cumprimento da ação de ocorrência · GRA4 007',points:1},
   {label:'Execução de ação · QM01 · 4º trimestre de 2026',points:2},
   {label:'Ciência final trimestral do indicador · QM01 · 4º trimestre de 2026',points:1}
  ]},
  {source:'FE',entries:[{label:'Meu Histórico Vacinal',points:1}]},
  {source:'FB',entries:[{label:'Avaliação de conteúdo · Treinamento',points:3},{label:'Atividade de Gestão',points:2}]}
 ];
 const markup=renderRankingActivityDetails(subject,sections);
 assert.match(markup,/Análise de Ocorrências<\/span><strong>4 pontos/);
 assert.match(markup,/Indicadores<\/span><strong>3 pontos/);
 assert.match(markup,/Pesquisas - SAHMT<\/span><strong>1 ponto/);
 assert.match(markup,/Treinamentos - SAHMT<\/span><strong>3 pontos/);
 assert.match(markup,/Gestão<\/span><strong>2 pontos/);
});

test('the occurrence card highlights a zero count and the minimum for the credit',()=>{
 const entry={label:'Débito mensal por registros de ocorrências',points:-4,when:deadline,occurrenceMonth:'2026-12',occurrenceCount:0};
 const render=()=>renderFunctionalPerformanceDetails({sections:[{source:'FC',complete:true,entries:[entry]}]});
 const html=render();
 assert.match(html,/fk-occurrence-count"><strong>0<\/strong> ocorrências computadas\./);
 assert.match(html,/fk-occurrence-requirement"><strong>Para recuperar seu crédito, é necessário registrar, no mínimo, duas ocorrências./);
 entry.occurrenceCount=2;
 assert.doesNotMatch(render(),/fk-occurrence-requirement/);
});

test('completed vaccination convocations do not duplicate the vaccination history credit',()=>{
 const items=['2026','2027'].map(edition=>row('vaccination','COMPLETED',{edition}));
 const result=summarizeActivityScore({total:2,obligationCredits:[]},items,new Map());
 assert.equal(result.total,2);
 assert.equal(result.activities.size,0);
});

test('ranking and performance reuse the consolidated total and count each native and mandatory activity only once',()=>{
  const base={total:15,obligationCredits:[credit],occurrencePoints:5};
  const performance=new Map([['e',base]]);
  const items=[row('professional','COMPLETED'),row('epidemiological','COMPLETED'),row('professional','COMPLETED')];
  const rules=new Map([['SURVEY',{points:1}]]);
  const ranked=buildActivityRanking([person('r','Ana','resident',items),person('e','Efetivo','team',items),
    person('s','Bia','substitute'),person('new','Novo','team')],performance,rules);
  assert.deepEqual(ranked.map(({name,total})=>[name,total]),[['Efetivo',16],['Ana',2],['Bia',0],['Novo',null]]);
  const own=summarizeActivityScore(base,items,rules);
  assert.equal(ranked[0].total,own.total);
  assert.equal(own.otherPoints,14);
  assert.equal(own.activities.size,2);
  assert.match(renderActivityRanking(ranked,'EFETIVO'),/16 pontos/);
  assert.doesNotMatch(renderActivityRanking(ranked,'RESIDENTE'),/Efetivo|Bia/);
  const override=new Map([['SURVEY',{points:3}],['SURVEY-professional',{points:5}]]);
  assert.equal(summarizeActivityScore(base,items,override).total,22);
});

test('a autoavaliação pontua uma vez mesmo com regra geral diferente, usando o horário real da entrega',()=>{
  const edition='a'.repeat(32);
  const activity={kind:'SURVEY',id:FUNCTIONAL_SELF_EVALUATION_ID,cycle:edition};
  const message={activity,publishAt:deadline-3600000,dueAt:deadline,status:'published'};
  const evidence={status:'COMPLETED',completedAt:deadline,sourceCompletedAt:deadline};
  assert.equal(obligationScoreStatus(message,evidence,deadline+1000),'COMPLETED');
  assert.equal(obligationScoreStatus(message,{...evidence,sourceCompletedAt:deadline+1},deadline+1000),'LATE');
  const completed=row(activity.id,'COMPLETED',{edition,completedAt:deadline});
  const rules=new Map([['SURVEY',{points:4}],['SURVEY-'+activity.id,{points:5}]]);
  const summary=summarizeActivityScore({total:12,obligationCredits:[]},[completed,completed],rules);
  assert.equal(summary.total,13);
  assert.equal(summary.activities.size,1);
});

test('pending and delivered late cost one point and replace native survey credit once it reaches the consolidation',()=>{
  const rules=new Map();
  const items=[row('professional','OVERDUE'),row('epidemiological','LATE',{completedAt:deadline+1}),
    row('epidemiological','COMPLETED')];
  const base={total:15,obligationCredits:[{...credit,earnedAt:deadline+1}]};
  const summary=summarizeActivityScore(base,items,rules);
  assert.equal(summary.total,12);
  assert.equal(summary.otherPoints,14);
  const rank=buildActivityRanking([person('e','Profissional','team',items)],new Map([['e',base]]),rules);
  assert.equal(rank[0].total,summary.total);
  const details=renderRankingActivityDetails(rank[0]);
  assert.match(details,/Pesquisas - SAHMT/);
  assert.match(details,/29\/11\/2026, 22:30/);
  assert.equal((details.match(/class="functional-entry-points">-1 ponto/g)||[]).length,2);
  assert.match(details,/data-survey-history="professionalRegistration" data-state="unanswered" data-label="Pendente"/);
  assert.match(details,/data-survey-history="epidemiological" data-state="incomplete" data-label="Fora do prazo"/);
  assert.equal(summarizeActivityScore({total:15,obligationCredits:[credit]},[row('epidemiological','OVERDUE')],rules).total,15);
  assert.equal(summarizeActivityScore({total:14,obligationCredits:[]},[row('epidemiological','LATE')],rules).total,13);
});

test('um desconto mensal adicional é contado para cada mês mesmo após a atividade ser concluída',()=>{
 const prior=row('monthly-pending-activities','MONTHLY_PENDING',{kind:'MONTHLY',edition:'2027-01',completedAt:null,pendingCount:3});
 const next={...prior,edition:'2027-02',pendingCount:1};
 const summary=summarizeActivityScore({total:12,obligationCredits:[]},[prior,prior,next,row('treino','COMPLETED',{kind:'TRAINING',edition:1})],new Map());
 assert.equal(summary.total,9);
 assert.equal(summary.activities.size,3);
});

test('consolidated native points and communication credits are combined for residents and substitutes',()=>{
  const people=[person('r','Residente','resident',[row('epidemiological','COMPLETED')]),
    person('s','Substituto','substitute'),person('m','Transferido','substitute')];
  const scores=new Map([['r',{total:6,occurrencePoints:5,institutionalGroup:'resident',updatedAt:deadline,obligationCredits:[credit]}],
    ['s',{total:3,occurrencePoints:2,institutionalGroup:'substitute',updatedAt:deadline,obligationCredits:[]}],
    ['m',{total:12,institutionalGroup:'resident',obligationCredits:[]}]]);
  const ranking=buildActivityRanking(people,scores,new Map(),new Map([['s',2]]));
  assert.deepEqual(ranking.map(row=>[row.name,row.total]),[['Residente',6],['Substituto',5],['Transferido',0]]);
  assert.match(renderActivityRanking(ranking,'RESIDENTE'),/6 pontos/);
  assert.match(renderActivityRanking(ranking,'SUBSTITUTO'),/5 pontos/);
});

test('training retains the quiz and suggestions while the same native acknowledgement is deducted only once',()=>{
  const training={kind:'TRAINING',activityId:'treino',points:1};
  const base={total:8,obligationCredits:[training]};
  const items=[row('treino','COMPLETED',{kind:'TRAINING',edition:1}),row('treino','LATE',{kind:'TRAINING',edition:2})];
  const result=summarizeActivityScore(base,items,new Map());
  assert.equal(result.total,7);
  assert.equal(result.otherPoints,7);
  assert.equal(result.activities.size,2);
});

test('the functional breakdown lists counted activities and avoids duplicate mandatory credit',()=>{
  const summary=summarizeActivityScore({total:4,obligationCredits:[credit]},[row('epidemiological','COMPLETED')],new Map());
  const markup=renderFunctionalPerformanceDetails({sections:[
    {source:'FC',complete:true,entries:[{label:'Análise pela equipe',points:3,reference:'GRA 002',when:'2026-11-24'}]},
    {source:'FE',complete:true,entries:[{label:'Cadastro Epidemiológico SAHMT',points:1,credit}]}
  ]},summary.replacedCredits);
  assert.match(markup,/Atividades pontuadas[\s\S]*Análise pela equipe[\s\S]*\+3 pontos[\s\S]*GRA 002[\s\S]*24\/11\/2026/);
  assert.doesNotMatch(markup,/Cadastro Epidemiológico/);
});

test('each scoring topic renders a separate pastel card without changing activity points',()=>{
 const subject={activities:new Map(),replacedCredits:new Set()};
 const html=renderRankingActivityDetails(subject,[
  {source:'FC',entries:[{label:'Registro conferido',when:'2026-12-01',points:3}]},
  {source:'FG',entries:[{label:'Checklist realizado',when:'2026-12-02',points:1}]},
  {source:'FE',entries:[{label:'Pesquisa respondida',when:'2026-12-03',points:2}]}
 ]);
 const cards=[...html.matchAll(/<button type="button" class="fk-topic-button" aria-expanded="false"><span>([^<]+)<\/span>/g)].map(match=>match[1]);
 assert.equal(new Set(cards).size,cards.length);
 for(const name of ['Registros de Ocorrências','Análise de Ocorrências','Atividades obrigatórias',
   'Treinamentos - SAHMT','Gestão','Educação Continuada','Ajuste Administrativo','Indicadores',
   'Pesquisas - SAHMT','Checklist Diário','Escala','Contribuições da Equipe'])assert.ok(cards.includes(name),name);
 assert.match(html,/<span>Treinamentos - SAHMT<\/span><strong>0 pontos<\/strong>/);
 const pending=renderRankingActivityDetails(subject,[],{available:false});
 assert.match(pending,/<span>Treinamentos - SAHMT<\/span><strong>Aguardando dados<\/strong>/);
 assert.match(html,/Registro conferido[\s\S]*3 pontos/);
 assert.match(html,/Checklist realizado[\s\S]*1 ponto/);
 assert.match(html,/Pesquisa respondida[\s\S]*2 pontos/);
});

test('cada tema tem seu próprio cartão expansível e os lançamentos antigos permanecem legíveis',()=>{
 const sections=[
  {source:'FC',entries:[
    {label:'Débito mensal por registros de ocorrências',points:-5,occurrenceMonth:'2026-12',occurrenceCount:0},
    {label:'Análise pela equipe',points:1},{label:'Análise crítica de indicador',points:1}]},
  {source:'FB',entries:[{label:'Atividade de Gestão',points:1},{label:'Avaliação de conteúdo',points:1}]},
  {source:'FE',entries:[{label:'Pesquisa de Clima Organizacional',points:1},{label:'Pesquisa antiga <turma>',points:1}]},
  ...['FG','FJ','CONTRIBUTION','ADMINISTRATIVE_ADJUSTMENT','QUIZ','CLINICAL_EDUCATION'].map(source=>({
    source,entries:[{label:'Atividade '+source,points:source==='FJ'?-1:1}]
  }))
 ];
 const activities=new Map([['self',{...row('functional-self-evaluation','COMPLETED'),points:1}]]);
 const original=structuredClone(sections);
 const html=renderRankingActivityDetails({activities,replacedCredits:new Set()},sections);
 const cards=html.split('<section').slice(1);
 assert.equal(cards.length,scoredActivityCards.length);
 for(const title of scoredActivityCards){
  const card=cards.find(html=>html.includes('<span>'+title+'</span>'));
  assert.ok(card?.includes('<details class="fk-activity-receipt" data-activity-receipt'),title);
  assert.ok(card.includes('<summary>')&&card.includes('data-receipt-summary'),title);
 }
 assert.match(html,/data-survey-history="climate"/);
 assert.match(html,/Pesquisa antiga &lt;turma&gt;/);
 assert.doesNotMatch(html,/<turma>/);
 assert.deepEqual(sections,original);
});

test('individual scores read the parent rule only when there is no exact rule',async()=>{
  const source=readFileSync(new URL('../src/functional-score-rules.js',import.meta.url),'utf8')
    .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
  const reads=[],stored=new Map([['SURVEY-professional',{points:4}],['SURVEY',{points:2}]]);
  const context=vm.createContext({creditActivityRuleIds,
    getFunctionalFirestore:()=>({}),doc:(_db,_collection,id)=>id,
    getDocFromServer:async id=>{reads.push(id);return {data:()=>stored.get(id)};}
  });
  vm.runInContext(source,context);
  const rules=new Map();
  await context.loadOwnActivityRules([{kind:'SURVEY',id:'professional'}],rules);
  assert.deepEqual(reads,['SURVEY-professional']);
  await context.loadOwnActivityRules([{kind:'SURVEY',id:'epidemiological'}],rules);
  assert.deepEqual(reads,['SURVEY-professional','SURVEY-epidemiological','SURVEY']);
  await context.loadOwnActivityRules([{kind:'SURVEY',id:'epidemiological'},{kind:'SURVEY',id:'professional'}],rules);
  assert.equal(reads.length,3);
  assert.equal(rules.get('SURVEY').points,2);
});

test('contribution history skips the list without a total but shows explicitly saved zero grades',async()=>{
  const source=readFileSync(new URL('../src/functional-contribution-scores.js',import.meta.url),'utf8')
    .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
  let known=false,lists=0;
  const score={id:'a',cents:0,version:1,title:'Exemplo',source:'documents'};
  const context=vm.createContext({participation,getFunctionalFirestore:()=>({}),doc:()=>({}),
    getDocFromServer:async()=>({exists:()=>known,data:()=>({cents:0})}),
    query(){},collection(){},where(){},orderBy(){},documentId(){},limit(){},
    getDocsFromServer:async()=>{lists++;return {docs:[{id:'a',data:()=>score}]};}
  });
  vm.runInContext(source,context);
  assert.equal((await context.readContributionHistory('uid')).rows.length,0);
  assert.equal(lists,0);
  known=true;
  const result=await context.readContributionHistory('uid');
  assert.equal(result.total,0);
  assert.equal(result.rows[0].points,0);
  assert.equal(lists,1);
  Object.assign(score,{source:'checklist-adjustment',cents:-300});
  assert.equal((await context.readContributionHistory('uid')).rows[0].points,-3);
});

test('the ranking lists all positions while activity details remain in the separate banner',()=>{
 const people=Array.from({length:7},(_,i)=>person('member-'+i,'Pessoa '+i,'resident',[row('Pesquisa '+i,'COMPLETED')]));
 const ranked=buildActivityRanking(people,new Map(),new Map(),new Map(people.map((p,i)=>[p.uid,i])));
 const cards=renderActivityRanking(ranked,'RESIDENTE');
 assert.equal((cards.match(/class="functional-ranking-position"/g)||[]).length,7);
 assert.ok(cards.indexOf('Pessoa 6')<cards.indexOf('Pessoa 0'));
 assert.doesNotMatch(cards,/Pesquisa 6/);
 assert.match(renderRankingActivityDetails(ranked[0]),/Atividades obrigatórias[\s\S]*Pesquisa 6[\s\S]*29\/11\/2026/);
});

test('preserva o valor antigo, a herança anterior à exceção e o instante da entrega',()=>{
  for(const kind of ['SURVEY','TRAINING']){
    const rules=new Map([[kind,{points:4,updatedAt:200,revisions:[{baseline:true,points:2,updatedAt:100}]}],
      [kind+'-abc',{points:0,updatedAt:new Date(400).toISOString(),revisions:[{points:5,updatedAt:{toMillis:()=>300}}]}]]);
    for(const [completedAt,expected] of [[50,2],[199,2],[200,4],[300,5],[400,0]]){
      assert.equal(summarizeActivityScore(null,[row('abc','COMPLETED',{kind,completedAt})],rules).total,expected);
    }
    assert.equal(summarizeActivityScore(null,[row('abc','LATE',{kind})],rules).total,-1);
  }
});

import {bindScoringActivity,creditActivityRuleIds} from '../src/scoring-activity-links.js';

test('the producer edition bound in the Central controls only future completions of that exact edition',()=>{
  const activity={kind:'TRAINING',id:'treino:+',version:2};
  const link=bindScoringActivity(activity);
  assert.equal(link.id,'TRAINING-treino%3A%2B~2');
  const date=1000;
  const rules=new Map([[link.family,{points:3}],[link.id,{points:5,updatedAt:date,revisions:[]}]]);
  const rows=[1,2,3].map(edition=>({kind:activity.kind,activityId:activity.id,edition,title:'Treinamento vinculado',
    status:'COMPLETED',completedAt:edition===3?date+1:date,deadlineAt:date+1000}));
  assert.deepEqual([...summarizeActivityScore(null,rows,rules).activities.values()].map(row=>row.points),[3,5,3]);
  assert.equal(summarizeActivityScore(null,[{...rows[1],completedAt:date-1}],rules).total,3);
  assert.equal(summarizeActivityScore(null,[{...rows[1],status:'LATE',completedAt:date+1}],rules).total,-1);
  assert.equal(bindScoringActivity({kind:'TRAINING',id:'bad/route',version:2}),null);
  const survey=bindScoringActivity({kind:'SURVEY',id:'vaccination',cycle:'2026'});
  assert.equal(survey.id,'SURVEY-vaccination~2026');
  assert.equal(survey.producer,'Histórico Vacinal');
});

test('os dois extratos exibem a versão da Central e o zero confirmado sem ressuscitar a ciência substituída',()=>{
 const sections=[{source:'FB',complete:true,entries:[
  {label:'Ciência de material',points:3,when:deadline,ruleId:'document-read',ruleVersion:2,credit:{kind:'TRAINING',activityId:'course'}},
  {label:'Avaliação de conteúdo',points:0,when:deadline,ruleId:'document-exam',ruleVersion:4}
 ]}];
 const replacedCredits=new Set([JSON.stringify(['TRAINING','course',null])]);
 for(const html of [renderFunctionalPerformanceDetails({sections},replacedCredits),
    renderRankingActivityDetails({replacedCredits,activities:new Map()},sections)]){
  assert.match(html,/Avaliação de conteúdo[\s\S]*Central · versão 4[\s\S]*0 pontos/);
  assert.doesNotMatch(html,/Ciência de material|Central · versão 2/);
 }
});

test('extratos FC mantêm regras da Central com zero sem expor identificadores internos',()=>{
 const sections=[{source:'FC',complete:true,entries:[{label:'Análise crítica de indicador',ruleId:'indicator-analysis',points:0,ruleVersion:7,when:deadline}]}];
 for(const html of [renderFunctionalPerformanceDetails({sections}),renderRankingActivityDetails({activities:new Map(),replacedCredits:new Set()},sections)]){
  assert.match(html,/Análise crítica de indicador[\s\S]*Central · versão 7/);
  assert.doesNotMatch(html,/indicator-analysis/);
 }
});

test('extratos distinguem os créditos de pesquisa, histórico e comprovantes antes e depois da convocação',()=>{
 const credit={kind:'SURVEY',activityId:'stress',edition:'2026'};
 const sections=[{source:'FE',complete:true,entries:[
  {label:'Estresse e Fadiga',ruleId:'participation-stress',points:0,ruleVersion:4,when:deadline,credit},
  {label:'Meu Histórico Vacinal',ruleId:'vaccination-history',points:2,ruleVersion:5,when:deadline},
  {label:'Comprovante do Histórico Vacinal',ruleId:'vaccination-proof',points:3,ruleVersion:6,when:deadline}
 ]},{source:'FC',complete:true,entries:[
  {label:'Comprovante do Cadastro Profissional',ruleId:'professional-proof',points:8,ruleVersion:7,when:deadline}
 ]}];
 for(const replacedCredits of [new Set(),new Set([JSON.stringify(['SURVEY','stress','2026'])])]){
  for(const html of [renderFunctionalPerformanceDetails({sections},replacedCredits),renderRankingActivityDetails({activities:new Map(),replacedCredits},sections)]){
   for(const version of [5,6,7])assert.ok(html.includes('Central · versão '+version));
   assert.equal(html.includes('Central · versão 4'),!replacedCredits.size);
   assert.doesNotMatch(html,/participation-stress|vaccination-proof|professional-proof/);
  }
 }
});

test('a reabertura de dezembro inclui as 18h e substitui o recibo da edição apenas uma vez',()=>{
 const due=Date.parse('2026-12-07T18:00:00-03:00');
 const rules=new Map([['SURVEY',{points:1}],['SURVEY-epidemiological~2026',{points:6}]]);
 const pending=row('epidemiological','OVERDUE',{deadlineAt:due});
 for(const [offset,net] of [[-1,6],[0,6],[1,-1]]){
  const result=summarizeActivityScore({total:4,obligationCredits:[{...credit,points:4,earnedAt:due+offset}]},
   [pending,pending],rules);
  assert.equal(result.total,net);
  assert.equal(result.replacedCredits.size,1);
 }
});

test('Central FF aplica vencimento, mês e autoavaliação pela data correta e exibe a versão',()=>{
 const from=deadline-100,base={centralScoringFrom:from,total:0,obligationCredits:[]};
 const rules=new Map([
  ['obligation-late',{points:7,version:2,updatedAt:deadline+1,revisions:[{points:3,version:1,updatedAt:from}]}],
  ['obligation-monthly',{points:4,version:1,updatedAt:from,revisions:[]}],
  ['obligation-self',{points:0,version:1,updatedAt:from,revisions:[]}]
 ]);
 const late=row('professional','LATE',{completedAt:deadline+20});
 const items=[late,late,row('professional','OVERDUE'),row(FUNCTIONAL_SELF_EVALUATION_ID,'COMPLETED',{edition:'a'.repeat(32)}),
  row('monthly-pending-activities','MONTHLY_PENDING',{kind:'MONTHLY',edition:'2027-01',completedAt:null,deadlineAt:deadline+30,pendingCount:2})];
 const summary=summarizeActivityScore(base,items,rules);
 assert.equal(summary.total,-11);
 assert.deepEqual([...summary.activities.values()].map(r=>[r.points,r.ruleVersion]),[[-3,1],[0,1],[-8,1]]);
 const [group]=buildActivityRanking([person('r','Ana','resident',items)],new Map(),rules,new Map(),from);
 assert.equal(group.total,summary.total);
 assert.match(renderRankingActivityDetails(group),/Central · versão 1/);
 assert.match(renderFunctionalPerformanceDetails({sections:[]},new Set(),{obligations:[summary.activities.values().next().value]}),/Central · versão 1/);
 assert.equal(summarizeActivityScore(base,[{...late,deadlineAt:from-1}],rules).total,-1);
 assert.equal(summarizeActivityScore(base,[{...late,deadlineAt:deadline+1}],rules).total,-7);
});

test('Central FF escolhe edição, atividade e padrão sem inventar pontos ou duplicar a participação',()=>{
 const from=deadline-100,base={centralScoringFrom:from,total:4,obligationCredits:[{...credit,points:4}]};
 const rules=new Map([['SURVEY',{points:2,version:3,updatedAt:from-10}],
  ['SURVEY-epidemiological',{points:3,version:2,updatedAt:from+40,revisions:[]}],
  ['SURVEY-epidemiological~2026',{points:0,version:1,updatedAt:from+80,revisions:[]}]]);
 for(const [offset,expected,version] of [[0,2,3],[40,3,2],[80,0,1]]){
  const item=row('epidemiological','COMPLETED',{completedAt:from+offset});
  const result=summarizeActivityScore(base,[item,item],rules);
  assert.equal(result.total,expected);assert.equal(result.replacedCredits.size,1);
  assert.equal([...result.activities.values()][0].ruleVersion,version);
 }
 assert.equal(summarizeActivityScore(base,[row('vaccination','COMPLETED')],rules).total,4);
 assert.throws(()=>summarizeActivityScore(base,[row('professional','OVERDUE')],rules),/RULE_REQUIRED/);
 assert.throws(()=>summarizeActivityScore(base,[row('professional','COMPLETED',{completedAt:null})],rules),/EVIDENCE_REQUIRED/);
 assert.throws(()=>summarizeActivityScore(base,[row('professional','COMPLETED')],new Map()),/RULE_REQUIRED/);
 rules.set('obligation-late',{points:3,version:4,updatedAt:deadline,revisions:[{points:1,version:1,updatedAt:from}]});
 assert.throws(()=>summarizeActivityScore(base,[row('professional','OVERDUE')],rules),/RULE_INVALID/);
});

test('FF não concede bônus por antecipação e ignora cancelamento sem exigir regra de débito',()=>{
 const from=deadline-100,base={centralScoringFrom:from,total:0,obligationCredits:[]};
 const rules=new Map([['SURVEY',{points:2,version:1,updatedAt:from,revisions:[]}]]);
 const early=row('professional','COMPLETED',{completedAt:from});
 const cancelled=row('climate','CANCELLED',{completedAt:null});
 assert.equal(summarizeActivityScore(base,[cancelled],rules).total,0);
 assert.equal(summarizeActivityScore(base,[early,early,cancelled],rules).total,2);
 assert.equal(summarizeActivityScore(base,[row('professional','COMPLETED')],rules).total,2);
});

test('a prorrogação da FF respeita o prazo vigente na data comprovada pela origem',()=>{
 const dueAt=Date.parse('2026-12-07T18:00:00-03:00'),from=dueAt+3600000;
 const message={activity:{kind:'SURVEY',id:'climate',cycle:'2026'},
  activityDeadlineHistory:[{from:dueAt-864000000,dueAt:dueAt-86400000},{from,dueAt:from+3600000}]};
 const status=sourceCompletedAt=>obligationScoreStatus(message,{status:'COMPLETED',completedAt:from+7200000,sourceCompletedAt},from+7200000);
 assert.equal(status(dueAt),'COMPLETED');
 assert.equal(status(from-1),'LATE');
 assert.equal(status(from),'COMPLETED');
 assert.equal(status(from+3600000),'COMPLETED');
 assert.equal(status(from+3600001),'LATE');
});

test('saldo mensal V5 e adicional aparecem tanto no perfil quanto na classificação',()=>{
 for(const [count,points,balance] of [[0,0,'-5'],[1,10,'5'],[2,10.2,'5,2'],[3,10.4,'5,4'],[6,11,'6']]){
  const base={occurrenceMonth:'2026-12',occurrenceCount:count,when:deadline};
  const entries=[{...base,label:'Débito mensal por registros de ocorrências',points:-5}];
  if(count)entries.push({...base,label:'Ganho mensal por registros de ocorrências',points});
  const section={source:'FC',complete:true,entries};
  for(const html of [renderFunctionalPerformanceDetails({sections:[section]}),renderRankingActivityDetails({activities:new Map(),replacedCredits:new Set()},[section])]){
   assert.ok(html.includes('Registros de Ocorrências</span><strong>'+balance+' pontos'));
   assert.match(html,/data-activity-receipt data-state="unanswered"><summary><span>Débito mensal para NÃO registro de ocorrência<small>dezembro de 2026<\/small>[\s\S]*-5 pontos/);
   assert.doesNotMatch(html,/Débito mensal por registros de ocorrências/);
   if(!count)assert.match(html,/primeiro registro identificado do mês vale \+10/i);
   if(count)assert.match(html,/Primeiro registro do mês · \+10 pontos/);
   if(count>1)assert.match(html,/× 0,2/);
   assert.doesNotMatch(html,/duas ocorrências|0,19999|0,39999/);
  }
 }
});

test('Apenas o administrador altera participação e uma reativação não resgata a nota anterior',async()=>{
 const {changeParticipation}=await import('../worker-fi-control/participation.js');
 const {functionalOnly}=await import('../src/activity-eligibility.js');
 const actor={uid:'admin',profile:{permissions:{admin:true}}};
 const people={get:async()=>({uid:'member'})};
 const rows=[{uid:'member',total:12},{uid:'other',total:4}];
 const data=new Map([
  ['functionalPerformance/member',{uid:'member',institutionalGroup:'team',total:12,updatedAt:1}],
  ['functionalPerformance/other',rows[1]],
  ['functionalPerformanceRuntime/current',{updatedAt:1,teamRows:JSON.stringify(rows),rankingView:JSON.stringify({totals:[{uid:'member',cents:50}]})}],
  ['functionalActivityDetails/member',{sections:[{entries:[{points:1}]}]}],
  ['functionalContributionTotals/member',{uid:'member',cents:50}]
 ]);
 const db={transaction:fn=>fn({getMany:keys=>keys.map(k=>data.get(k.join('/'))),set:(c,k,v)=>data.set(c+'/'+k,v)})};
 const input={uid:'member',disabled:true,version:0};
 for(const invalid of [{uid:'manager',profile:{permissions:{usersManage:true}}},{...actor,participantOnly:true}])
   await assert.rejects(changeParticipation(db,people,invalid,input),/FI_FORBIDDEN/);
 await assert.rejects(changeParticipation(db,people,actor,{...input,uid:'admin'}),/FI_INPUT_INVALID/);
 const saved=await changeParticipation(db,people,actor,input,()=>100);
 assert.equal(functionalOnly('member',saved.members),true);
 assert.equal(data.get('functionalPerformance/member').total,0);
 assert.equal(data.get('functionalContributionTotals/member').cents,0);
 assert.equal(data.get('functionalActivityDetails/member').sections[0].entries.length,0);
 const runtime=()=>data.get('functionalPerformanceRuntime/current');
 assert.deepEqual(JSON.parse(runtime().teamRows),[rows[1]]);
 assert.deepEqual(JSON.parse(runtime().rankingView).totals,[]);
 await assert.rejects(changeParticipation(db,people,actor,input),/FI_PARTICIPATION_CHANGED/);
 const restored=await changeParticipation(db,people,actor,{uid:'member',disabled:false,version:1},()=>200);
 assert.equal(functionalOnly('member',restored.members),false);
 assert.equal(participation('member',restored.members).since,200);
 assert.equal(JSON.parse(runtime().teamRows)[1].total,0);
 assert.equal(data.get('functionalPerformance/other').total,4);
});

test('Cadastro de escala sem login exige vínculo confirmado na Central para mudar apenas a participação',async()=>{
 const {changeParticipation}=await import('../worker-fi-control/participation.js');
 const actor={uid:'administrator',profile:{role:'administrador_app'}};
 const input={uid:'member',disabled:true,version:0};
 const people={get:async()=>null};
 const changed=[];
 const db={transaction:fn=>fn({getMany:async()=>[],set:(c,id)=>changed.push(c+'/'+id)})};
 const directory=email=>({getMany:async()=>[{uid:'member',email:'sample@example.test'},{faUid:'member',active:true,email}]});
 await assert.rejects(changeParticipation(db,people,actor,input,Date.now,directory('other@example.test')),/FI_USER_MISSING/);
 await changeParticipation(db,people,actor,input,Date.now,directory('sample@example.test'));
 assert.deepEqual(changed,['runtimePolicy/scoredParticipation']);
});

test('pontuação privada mantém participação normal e acesso exclusivo ao próprio resultado',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {participationKey}=await import('../src/activity-eligibility.js');
 const source=await readFile(new URL('../src/activity-eligibility.js',import.meta.url),'utf8');
 const api=await import('data:text/javascript,'+encodeURIComponent(source.replace('p3623178b_5cfc44f1',participationKey('demo'))));
 api.setParticipationPolicy({[participationKey('blocked')]:{disabled:true},[participationKey('demo')]:{disabled:false}});
 for(const [uid,blocked,excluded] of [['demo',false,false],['regular',false,false],['blocked',true,true]]){
   assert.equal(api.participationBlocked(uid),blocked);
   assert.equal(api.functionalOnly(uid),excluded);
   assert.equal(api.unscoredParticipant(uid),false);
   assert.equal(api.canSeeActivityScore(uid,'demo'),true);
   assert.equal(api.canSeeActivityScore(uid,'regular'),uid!=='demo');
 }
});

test('participação voluntária preserva respostas sem classificação ou avaliação',async()=>{
 const source=await (await import('node:fs/promises')).readFile(new URL('../src/activity-eligibility.js',import.meta.url),'utf8');
 const {participationKey}=await import('../src/activity-eligibility.js');
 const api=await import('data:text/javascript,'+encodeURIComponent(source.replace(/voluntaryProfiles=new Set\(.*\)/,'voluntaryProfiles=new Set(["'+participationKey('voluntary')+'"])')));
 for(const policy of [{},{[participationKey('voluntary')]:{disabled:true,version:1}}]){
  assert.equal(api.participationBlocked('voluntary',policy),false);
  assert.equal(api.functionalOnly('voluntary',policy),true);
  assert.equal(api.unscoredParticipant('voluntary',policy),true);
  assert.equal(api.participation('voluntary',policy).evaluationInactive,true);
 }
});
