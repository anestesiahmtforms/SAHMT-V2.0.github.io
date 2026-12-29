import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {build} from 'esbuild';
import {participationKey} from '../src/activity-eligibility.js';
import {rankGroup} from '../src/functional-activity-ranking.js';
import {activityFromRanking} from '../src/functional-total-performance.js';

const privateKey='p3623178b_5cfc44f1';
const localSource=path=>readFileSync(path,'utf8').replace(privateKey,participationKey('owner'));
const base=['owner','top','member'].map((uid,i)=>({uid,institutionalGroup:'team',total:[95,50,30][i],updatedAt:1000}));
const totals=[{uid:'owner',cents:500}];
const all={rows:base,totals,rules:[],group:'team',rankingMonitor:{cutoff:1000}};
function check(data,viewer){
 const people=data.rows.map(row=>({...row,name:row.uid,items:[]}));
 const list=rankGroup(data,{people},'team');
 assert.deepEqual(Array.from(list,r=>r.uid),viewer==='owner'?['owner','top','member']:['top','member']);
 const own=activityFromRanking(data,'team',viewer,list);
 if(viewer==='owner'){
  assert.equal(own.points,100);
  assert.equal(own.percentage,100);
 }else{
  assert.equal(data.totals.length,0);
  assert.equal(own.maximum,50);
  assert.equal(own.percentage,60);
  assert.equal(JSON.stringify(data).includes('"owner"'),false);
 }
}
test('FK · a posição privada não muda o máximo ou os 60% de outro usuário nem modifica o cache',()=>{
 const scope={};
 vm.runInNewContext(localSource('apps-script-functional/Gateway.gs'),scope);
 assert.equal(scope.fkParticipation_('owner',{}).disabled,false);
 for(const viewer of ['member','owner','member'])check(scope.fkVisibleRanking_(all,viewer),viewer);
 assert.equal(all.rows.length,3);
 assert.equal(all.totals.length,1);
});
async function withTestOwner(entry){
 const output=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',
  plugins:[{name:'test-user',setup(build){
   build.onLoad({filter:/activity-eligibility\.js$/},args=>({contents:localSource(args.path)}));
  }}]});
 return import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'));
}
test('O administrador vê sua posição privada sem renumerar a equipe ou alterar o percentual do colega consultado',async()=>{
 const ui=await withTestOwner("export * from './src/functional-activity-ranking.js'; export * from './src/functional-total-performance.js';");
 const people=base.map(row=>({...row,name:row.uid,items:[]}));
 const rows=ui.rankGroup(all,{people},'team');
 const view=ui.renderActivityRanking(rows,'EFETIVO','owner',true);
 assert.equal(ui.activityFromRanking(all,'team','member',rows).percentage,60);
 assert.equal(ui.activityFromRanking(all,'team','owner',rows).percentage,100);
 assert.match(view,/1º lugar, owner, 100 pontos.*Posição privada/);
 assert.match(view,/1º lugar, top, 50 pontos/);
 assert.match(view,/2º lugar, member, 30 pontos/);
 assert.doesNotMatch(ui.renderActivityRanking(rows,'EFETIVO','member'),/owner|privada/);
 const shuffled=rows.map(row=>row.uid==='owner'?{...row,total:40}:row);
 const second=ui.renderActivityRanking(shuffled,'EFETIVO','owner',true);
 assert.match(second,/2º lugar, owner, 40 pontos/);
 assert.match(second,/2º lugar, member, 30 pontos/);
 assert.equal(ui.activityFromRanking(all,'team','owner',shuffled).percentage,80);
});
test('FI · a origem ao vivo também filtra lançamentos e o extrato privativo',async()=>{
 const {readActivity}=await withTestOwner("export * from './worker-fi-control/activity-reading.js';");
 const db={documents:async()=>[{updatedAt:1000,teamRows:JSON.stringify(base),rankingView:JSON.stringify({...all,at:Date.now()})}],
  liveTotals:async()=>totals};
 const read=(uid,input={})=>{
  const email=uid+'@example.org';
  const people={get:async()=>({uid,email,identityStatus:'LINKED',schemaVersion:1,memberCategories:['EFETIVO']})};
  return readActivity({uid,email,profile:{active:true,access:true}},{group:'team',...input},people,db);
 };
 for(const viewer of ['member','owner','member'])check(await read(viewer),viewer);
 await assert.rejects(read('member',{subjectUid:'owner'}),e=>e.code==='FK_AUTH_DENIED');
});
