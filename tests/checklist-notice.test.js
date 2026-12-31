import test from 'node:test';
import assert from 'node:assert/strict';
import {createChecklistJob} from '../worker-checklist-fg/notice.js';
import {createCommunicationWorker} from '../worker-communication/worker.js';
import {responsibleToday} from '../worker-fj-escala/checklist.js';

const day='2026-12-14',event={scheduledTime:Date.parse(day+'T11:15Z')};
const env={MODULE_STATION:'FG',MODULE_PROJECT_ID:'sahmt-checklist-fg',MODULE_CUTOVER_ACTIVE:'true',
 CHECKLIST_NOTICE_KEY:'a'.repeat(43),FG_ROTATION_KEY:'b'.repeat(43)};
test('FG checks the calendar, retries a failed rotation and sends only the chosen recipient to FF',async()=>{
 let calls=0,sends=0,notify=false;
 const ff=createCommunicationWorker({buildService:()=>({sendChecklistConference:async(d,s)=>{
  assert.equal(d,day);assert.equal(s,'AA');sends++;return {sent:true};
 }})});
 const delivery={COMMUNICATION_ENABLED:'true',WORKERS_FREE_CONFIRMED:'true',CHECKLIST_NOTICE_KEY:env.CHECKLIST_NOTICE_KEY};
 const job=createChecklistJob({calendar:()=>Response.json({day,notify}),fetchImpl:async(url,init)=>{
  if(url.includes('sahmt-fj-')){
   assert.equal(init.headers.Authorization,'Bearer '+env.FG_ROTATION_KEY);
   if(++calls===1)return new Response('',{status:503});
   return Response.json({day,sigla:'AA',ignored:true});
  }
  assert.deepEqual(JSON.parse(init.body),{day,sigla:'AA'});
  return ff.fetch(new Request(url,init),delivery);
 }});
 await job(event,env);assert.equal(calls,0);
 notify=true;
 await assert.rejects(job(event,env),/ROTATION_FAILED/);assert.equal(sends,0);
 await job(event,env);await job(event,env);
 assert.equal(calls,2);assert.equal(sends,1);
 const denied=await ff.fetch(new Request('https://example.org/internal/v1/checklist-send',{method:'POST'}),delivery);
 assert.equal(denied.status,403);
});
test('FJ denies anonymous access and never selects a recipient when vacation data fails',async()=>{
 const fj={...env,MODULE_STATION:'FJ',MODULE_PROJECT_ID:'sahmt-escala-fj',MODULE_SERVICE_ACCOUNT_JSON:'{}'};
 const url='https://example.org/internal/v1/checklist-responsible';
 assert.equal((await responsibleToday(new Request(url),fj)).status,403);
 let calls=0;
 const r=await responsibleToday(new Request(url,{headers:{Authorization:'Bearer '+env.FG_ROTATION_KEY}}),fj,{
  now:()=>new Date(event.scheduledTime),createService:()=>({accessToken:async()=>'stub'}),
  fetchImpl:async()=>++calls===1?Response.json({name:'x/scheduleDays/'+day,fields:{}}):new Response('',{status:403})
 });
 assert.equal(calls,2);assert.equal(r.status,503);
});
