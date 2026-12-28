import {test} from 'node:test';
import assert from 'node:assert/strict';
import {situation} from '../src/ane-situation.js';
const dueAt=Date.parse('2026-12-31T18:00:00-03:00');
const late={dueAt,title:'Pesquisa',remaining:-1,late:true};
const soon={dueAt:dueAt+86400000,title:'Curso',remaining:86400000,late:false};
const score={points:60,maximum:100};
test('ANE · só abaixo de 60%, com referência válida, alerta sobre concessões',()=>{
 assert.equal(situation({score,items:[]}).tone,'green');
 assert.equal(situation({score:{points:3,maximum:5},items:[]}).tone,'green');
 assert.equal(situation({score:{points:59.99,maximum:100},items:[late]}).tone,'red');
 assert.match(situation({score:{points:59.99,maximum:100},items:[]}).text,/0,01 pontos/);
 assert.equal(situation({score:{points:0,maximum:0},items:[]}).tone,'blue');
 assert.equal(situation({score,items:null}).tone,'blue');
 assert.equal(situation({items:[]}).tone,'blue');
});
test('ANE · pendências por prazo em Brasília, sem simulá-las quando a fonte falha',()=>{
 const result=situation({score,items:[soon,late]});
 assert.equal(result.tone,'yellow');
 assert.match(result.rows[0].label,/vencido.*18:00/);
 assert.match(result.rows[1].label,/até 48 h/);
 assert.equal(situation({items:[late]}).tone,'yellow');
 assert.doesNotMatch(situation({items:null}).text,/Parabéns/);
});
