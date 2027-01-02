import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingAlerts} from '../worker-fi-control/training-alerts.js';

test('ANE usa vínculo FB e mantém apenas o treinamento liberado e incompleto',async()=>{
 const email='test@example.invalid',user={email,id:'fb',uid:'fb',active:true,access:true};
 const policy={version:1,disabled:['["ROPs"]'],trainingAlerts:[]};
 let reads=0;
 const attempts=[];
 const db={
  async get(c){reads++;return c==='htmlTrainingSettings'?policy:c==='runtimePolicy'?null:{id:email,email,active:true,groups:['GENERAL']}},
  async list(){return [user]},
  async getMany(keys){
   if(keys[0][0]==='htmlTrainings')return keys.map(([,id])=>({id,version:3,status:'PUBLISHED',title:id,category:'ROPs',maxScore:5,audienceGroup:id==='secret'?'RESTRICTED':'GENERAL'}));
   assert.deepEqual(keys,[['htmlTrainingStates','first_fb']]);
   return [{uid:'fb',trainingId:'first',attempts}];
  }
 };
 const check=async()=> (await trainingAlerts({email,uid:'fa'},db)).items;
 assert.deepEqual(await check(),[]);assert.equal(reads,1);
 policy.trainingAlerts=['first','second','secret'];policy.documentReleases=['first','secret'];
 assert.equal((await check())[0].progress,'red');
 attempts.push({trainingVersion:3,acknowledgedAt:1,completedAt:3,score:3,maxScore:5,suggestion:''});
 assert.equal((await check())[0].progress,'yellow');
 attempts[0].suggestion='Concluído';
 assert.deepEqual(await check(),[]);
 attempts[0].trainingVersion=2;assert.equal((await check()).length,1);
 policy.documentBlocks=['first'];assert.deepEqual(await check(),[]);
 user.active=false;assert.deepEqual(await check(),[]);
});
