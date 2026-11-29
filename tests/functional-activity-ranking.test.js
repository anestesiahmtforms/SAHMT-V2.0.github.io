import test from 'node:test';
import assert from 'node:assert/strict';
import {loadActivityRanking, renderActivityRanking} from '../src/functional-activity-ranking.js';

test('ranks confirmed activities per person and edition across resends and archive pages', async () => {
  const survey = {id:'professional',kind:'SURVEY',cycle:'2026',title:'Cadastro'};
  const training = {id:'t',kind:'TRAINING',version:1,title:'Treinamento'};
  const messages = [survey, survey, training];
  const people = [
    {uid:'a',displayName:'Ana',memberCategories:['RESIDENTE_1']},
    {uid:'b',displayName:'Bia',institutionalGroup:'substitute'},
    {uid:'c',displayName:'Caio',institutionalGroup:'team'}
  ];
  const request = async (action,input) => {
    if(action==='DIRECTORY') return {items:people};
    if(action==='SENT_MESSAGES') {
      const ids=input.cursor?[1,2]:[0];
      return {items:ids.map(i=>({id:String(i),activity:messages[i]})),cursor:input.cursor?null:'archive:5'};
    }
    assert.equal(action,'SENT_DETAIL');
    return {message:{activity:messages[input.id]},recipients:[
      {uid:'a',status:'COMPLETED',completedAt:1},{uid:'b',status:'PENDING',readAt:1},{uid:'c',status:'COMPLETED',completedAt:1}
    ]};
  };
  const rows=await loadActivityRanking(request,()=>true);
  assert.deepEqual(rows.map(p=>[p.name,p.activities.size]),[['Ana',2],['Caio',2],['Bia',0]]);
  const weighted = await loadActivityRanking(request,()=>true,new Map([['SURVEY',{points:3}],['SURVEY-professional',{points:5}],['TRAINING',{points:0}]]));
  assert.deepEqual(weighted.map(row=>row.total),[5,5,0]);
  const residents = renderActivityRanking(weighted,'RESIDENTE');
  assert.match(residents,/1º · Ana/);
  assert.doesNotMatch(residents,/Caio|Bia/);
  assert.match(renderActivityRanking(rows,'EFETIVO'),/2 pontos/);
});

test('overdue assignments score -1 at the cutoff and late completions remain -1 across resends',async()=>{
  const activity={id:'epidemiological',kind:'SURVEY',cycle:'2026',title:'Cadastro Epidemiológico'};
  const deadline=Date.parse('2026-11-29T22:30:00-03:00');
  const people=[{uid:'timely',displayName:'Ana',institutionalGroup:'team'},
    {uid:'pending',displayName:'Bia',institutionalGroup:'team'},{uid:'late',displayName:'Caio',institutionalGroup:'team'}];
  const request=async(action,input)=>{
    if(action==='DIRECTORY')return {items:people};
    if(action==='SENT_MESSAGES')return {items:['older','resend'].map(id=>({id,activity}))};
    const serverNow=deadline+3600000;
    return {serverNow,message:{activity,status:'published',publishAt:deadline-3600000,dueAt:deadline},recipients:[
      {uid:'timely',status:'PENDING'},
      {uid:'pending',status:'PENDING'},
      {uid:'late',status:'COMPLETED',completedAt:deadline,...(input.id==='older'?{sourceCompletedAt:deadline}:{})}
    ]};
  };
  const rows=await loadActivityRanking(request,()=>true,new Map(),[{uid:'timely',activity}]);
  assert.deepEqual(rows.map(row=>[row.name,row.total]),[['Ana',1],['Bia',-1],['Caio',-1]]);
  const output=renderActivityRanking(rows,'EFETIVO');
  assert.match(output,/Pendente após o prazo · -1 ponto/);
  assert.match(output,/Entregue após o prazo · -1 ponto/);
});
