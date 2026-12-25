import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {progressFor,combinedProgress} from '../src/activity-colors.js';
import {createSatisfaction} from '../worker-fi-control/satisfaction.js';

test('a pasta só fica verde quando todas as etapas publicadas estão concluídas',()=>{
 assert.equal(combinedProgress([]),'red');
 assert.equal(combinedProgress(['green','red']),'yellow');
 assert.equal(combinedProgress(['green','green']),'green');
 assert.equal(combinedProgress(['red','yellow']),'yellow');
});

test('a cor acompanha o compromisso, a ciência e o encerramento do gestor',async()=>{
 const period='2026-1',uid='teste',actor={uid,profile:{uid,active:true,access:true,displayName:'Teste',email:'test@example.test'}};
 const row={enabled:true,period,masterCycle:{personalPrompt:'P'},manager:{uid}};
 const receipt={period,uid};
 const key=createHash('sha256').update(JSON.stringify([period,uid])).digest('hex');
 const fk={get:async()=>null,getMany:async keys=>keys.map(([c,id])=>id===period?row:id===key?receipt:null)};
 const service=createSatisfaction({fk,guard:{assertOpen:async()=>{}}});
 const read=async participantOnly=>(await service({...actor,participantOnly},'satisfaction.quarter.list',{year:2026,progress:true})).progress;
 const color=async participantOnly=>progressFor(await read(participantOnly),'family:quality');
 assert.equal(await color(true),'red');
 assert.equal(await color(false),'red');
 row.masterCycle.started=1;
 assert.equal(await color(false),'yellow');
 assert.equal(await color(true),'red');
 receipt.answers=[{choice:2}];
 assert.equal(await color(true),'yellow');
 receipt.result={at:5};
 assert.equal((await read(true))[0].first,'green');
 assert.equal((await read(true))[0].second,'red');
 assert.equal((await read(false))[0].first,'yellow');
 row.masterCycle.closedAt=6;
 assert.equal((await read(false))[0].first,'green');
 assert.equal(await color(false),'yellow');
 row.releasedAt=7;
 assert.equal(await color(false),'green');
 assert.equal(await color(true),'yellow');
 receipt.actions={at:8};
 assert.equal(await color(true),'green');
 assert.doesNotMatch(JSON.stringify(await read(true)),/choice|teste|uid/);
});

test('quatro indicadores ativos, incluindo um sem publicação, determinam a cor da pasta',()=>{
 const expected=['a','b','c','d'].map(id=>({id,family:'quality'}));
 const rows=expected.slice(0,3).map(item=>({...item,first:'green',second:'green'}));
 const color=()=>progressFor(rows,'family:quality',expected);
 assert.equal(progressFor([],'family:quality',expected),'red');
 assert.equal(color(),'yellow');
 assert.equal(progressFor(rows,'id:d',expected),'red');
 assert.equal(progressFor(rows,'id:a',expected),'green');
 rows.push({...expected[3],first:'yellow',second:'red'});
 assert.equal(color(),'yellow');
 rows[3].first='green';
 assert.equal(color(),'yellow');
 rows[3].second='green';
 assert.equal(color(),'green');
});
