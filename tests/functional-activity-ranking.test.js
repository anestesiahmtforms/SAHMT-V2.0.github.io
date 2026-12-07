import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActivityRanking,renderActivityDirectory,renderActivityRanking,renderRankingActivityDetails,summarizeActivityScore} from '../src/functional-activity-ranking.js';
import {renderFunctionalPerformanceDetails} from '../src/functional-performance-details.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const deadline=Date.parse('2026-11-29T22:30:00-03:00');
const row=(activityId,status,overrides={})=>({activityId,kind:'SURVEY',edition:'2026',title:activityId,
  status,deadlineAt:deadline,completedAt:status==='OVERDUE'?null:deadline-1,...overrides});
const person=(uid,name,institutionalGroup,items=[])=>({uid,name,institutionalGroup,items});
const credit={kind:'SURVEY',activityId:'epidemiological',edition:'2026',points:1,earnedAt:deadline-1};

test('activity directory lists the selected group alphabetically without totals or ranking emphasis',()=>{
 const rows=[
  {uid:'zelia',name:'Zélia',group:'EFETIVO',total:999},
  {uid:'ana',name:'Ana',group:'EFETIVO',total:null},
  {uid:'bia',name:'Bia',group:'RESIDENTE',total:888},
  {uid:'alvaro',name:'Álvaro',group:'EFETIVO',total:777}
 ];
 const original=structuredClone(rows),html=renderActivityDirectory(rows,'EFETIVO');
 assert.deepEqual([...html.matchAll(/data-fk-activity-person="([^"]+)"/g)].map(match=>match[1]),['alvaro','ana','zelia']);
 assert.equal((html.match(/class="functional-activity-person-name"/g)||[]).length,3);
 assert.match(html,/aria-label="Consultar atividades pontuadas de Ana"/);
 assert.doesNotMatch(html,/Bia|999|888|777|pontos|Aguardando consolidação|functional-activity-featured|<ol/);
 assert.match(html,/data-activity-group="EFETIVO"/);
 assert.match(html,/background-color:#eaf4ff/);
 assert.match(html,/<h4 class="functional-group-card-title">Efetivos<\/h4>/);
 assert.deepEqual(rows,original);
});

test('activity directory escapes names and identities and reports an empty group',()=>{
 const html=renderActivityDirectory([{uid:'a"<&',name:'Ana <script> & "Bia"',group:'RESIDENTE',total:12}],'RESIDENTE');
 assert.match(html,/data-fk-activity-person="a&quot;&lt;&amp;"/);
 assert.match(html,/aria-label="Consultar atividades pontuadas de Ana &lt;script&gt; &amp; &quot;Bia&quot;"/);
 assert.match(html,/>Ana &lt;script&gt; &amp; &quot;Bia&quot;<\/button>/);
 assert.doesNotMatch(html,/<script>|12 pontos/);
 assert.equal(renderActivityDirectory([],'SUBSTITUTO'),'<p>Nenhum integrante cadastrado neste grupo.</p>');
 assert.equal(renderActivityDirectory([{uid:'a',name:'Ana',group:'RESIDENTE'}],'EFETIVO'),'<p>Nenhum integrante cadastrado neste grupo.</p>');
 assert.match(html,/data-activity-group="RESIDENTE"/);
 assert.match(html,/background-color:#eaf8ef/);
 const substitutes=renderActivityDirectory([{uid:'s',name:'Substituto',group:'SUBSTITUTO'}],'SUBSTITUTO');
 assert.match(substitutes,/data-activity-group="SUBSTITUTO"/);
 assert.match(substitutes,/background-color:#fff7d9/);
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
  assert.match(details,/Pesquisas/);
  assert.match(details,/29\/11\/2026, 22:30/);
  assert.equal((details.match(/-1 ponto/g)||[]).length,2);
  assert.equal(summarizeActivityScore({total:15,obligationCredits:[credit]},[row('epidemiological','OVERDUE')],rules).total,15);
  assert.equal(summarizeActivityScore({total:14,obligationCredits:[]},[row('epidemiological','LATE')],rules).total,13);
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
    {source:'FC',complete:true,entries:[{label:'Registro de ocorrência',points:3,reference:'GRA 002',when:'2026-11-24'}]},
    {source:'FE',complete:true,entries:[{label:'Cadastro Epidemiológico SAHMT',points:1,credit}]}
  ]},summary.replacedCredits);
  assert.match(markup,/Atividades pontuadas[\s\S]*Registro de ocorrência[\s\S]*GRA 002[\s\S]*24\/11\/2026[\s\S]*\+3 pontos/);
  assert.doesNotMatch(markup,/Cadastro Epidemiológico/);
});

test('each scoring topic renders a separate pastel card without changing activity points',()=>{
 const subject={activities:new Map(),replacedCredits:new Set()};
 const html=renderRankingActivityDetails(subject,[
  {source:'FC',entries:[{label:'Registro conferido',when:'2026-12-01',points:3}]},
  {source:'FG',entries:[{label:'Checklist realizado',when:'2026-12-02',points:1}]},
  {source:'FE',entries:[{label:'Pesquisa respondida',when:'2026-12-03',points:2}]}
 ]);
 assert.equal((html.match(/class="functional-performance-entries functional-score-topic-card"/g)||[]).length,3);
 assert.deepEqual([...html.matchAll(/data-score-card-color="(\d+)"/g)].map(match=>match[1]),['0','1','2']);
 assert.match(html,/Registro conferido[\s\S]*3 pontos/);
 assert.match(html,/Checklist realizado[\s\S]*1 ponto/);
 assert.match(html,/Pesquisa respondida[\s\S]*2 pontos/);
});

test('individual scores read the parent rule only when there is no exact rule',async()=>{
  const source=readFileSync(new URL('../src/functional-score-rules.js',import.meta.url),'utf8')
    .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
  const reads=[],stored=new Map([['SURVEY-professional',{points:4}],['SURVEY',{points:2}]]);
  const context=vm.createContext({activityRuleId:activity=>activity.kind+'-'+activity.id,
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
  const context=vm.createContext({getFunctionalFirestore:()=>({}),doc:()=>({}),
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
});

test('cards highlight only the first five and move activity details into the banner',()=>{
 const people=Array.from({length:7},(_,i)=>person('member-'+i,'Pessoa '+i,'resident',[row('Pesquisa '+i,'COMPLETED')]));
 const ranked=buildActivityRanking(people,new Map(),new Map(),new Map(people.map((p,i)=>[p.uid,i])));
 const cards=renderActivityRanking(ranked,'RESIDENTE');
 assert.equal((cards.match(/functional-activity-featured/g)||[]).length,5);
 assert.ok(cards.indexOf('Pessoa 6')<cards.indexOf('Pessoa 0'));
 assert.doesNotMatch(cards,/Pesquisa 6/);
 assert.match(renderRankingActivityDetails(ranked[0]),/Pesquisas[\s\S]*Pesquisa 6[\s\S]*29\/11\/2026/);
});
