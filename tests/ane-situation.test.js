import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exampleSituation,situation} from '../src/ane-situation.js';
const dueAt=Date.parse('2026-12-31T18:00:00-03:00');
const late={dueAt,title:'Pesquisa',remaining:-1,late:true};
const soon={dueAt:dueAt+86400000,title:'Curso',remaining:86400000,late:false};
test('ANE ignora pontuação mesmo se recebida e não usa o Funcional nas prévias',()=>{
 const score={points:1,maximum:100};
 for(const items of [null,[],[late]]){
  const result=situation({score,items});
  assert.deepEqual(result,situation({items}));
  assert.doesNotMatch(result.text,/pontos|desempenho|concessões|%/i);
 }
 assert.equal(situation({items:[]}).tone,'green');
 assert.equal(situation({items:null}).tone,'blue');
 assert.equal(exampleSituation('score'),undefined);
 for(const key of ['pending','done'])assert.ok(!('score' in exampleSituation(key)));
});
test('ANE · pendências por prazo em Brasília, sem simulá-las quando a fonte falha',()=>{
 const result=situation({items:[soon,late]});
 assert.equal(result.tone,'yellow');
 assert.match(result.rows[0].label,/vencido.*18:00/);
 assert.match(result.rows[1].label,/até 48 h/);
 assert.equal(situation({items:[late]}).tone,'yellow');
 assert.doesNotMatch(situation({items:null}).text,/Parabéns/);
});

test('montagem da ANE e consultas de pendências ficam independentes do Funcional',()=>{
 const source=file=>readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8');
 const mount=source('main').split('stop=mountLuna(')[1].split('globalThis.lunaCleanup=')[0];
 assert.match(mount,/institutional-group-reader/);
 for(const code of [mount,...['luna','ane-directory','ane-situation','institutional-group-reader','governance-activity-progress'].map(source)]){
  assert.doesNotMatch(code,/ACTIVITY_(RANKING|SCORECARD)|getFunctionalAccess|ownScore|ane-performance|functional-access|functional-client|functional\/activities/);
 }
});
