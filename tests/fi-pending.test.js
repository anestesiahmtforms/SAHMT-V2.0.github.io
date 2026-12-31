import test from 'node:test';
import assert from 'node:assert/strict';
import {createFiControlWorker} from '../worker-fi-control/worker.js';
import {createCommunicationService} from '../worker-communication/service.js';
import {generateKeyPairSync} from 'node:crypto';
import {initial,applyReceipt} from '../worker-fi-control/receipt-ledger.js';
import {pendingFor} from '../worker-fi-control/pending.js';
import {participationKey} from '../src/activity-eligibility.js';
import {encodeFields} from '../worker-training/firestore.js';
const actor={uid:'member',email:'user@example.org',profile:{},scoredPolicy:{}};
const at=Date.now(),message={id:'activity-one',hasActivity:true,status:'published',title:'Convite',message:'Texto',publishAt:at-5000,dueAt:at+5000,activity:{kind:'SURVEY',id:'climate',cycle:'2027',title:'Pesquisa'}};
const snapshot={messageId:message.id,items:[{uid:'member',status:'PENDING'},{uid:'second',status:'PENDING'}]};
async function fixture(){
 const state={...initial(at-1000),bannerVersion:1,dismissals:[{uid:'second',ids:[message.id]}]};
 await applyReceipt(state,message,snapshot,[]);
 return state;
}
test('FK preserves audience, policy, dismissal, deadline and cancellation without exposing the directory',async()=>{
 const state=await fixture();
 const list=user=>pendingFor(state,{...actor,...user},at);
 assert.equal(list().items[0].dueAt,message.dueAt);
 assert.equal(list().items[0].message,message.message);
 assert.ok(!JSON.stringify(list()).includes('second'));
 assert.deepEqual(list({uid:'second'}).dismissedIds,[message.id]);
 assert.deepEqual(list({uid:'other'}).items,[]);
 assert.equal(list({scoredPolicy:{[participationKey(actor.uid)]:{disabled:true}}}).participationDisabled,true);
 state.pending[0].bannerExcluded=[actor.uid];
 await applyReceipt(state,{...message,dueAt:at+10000},snapshot,[]);
 assert.deepEqual(list().items,[]);
 await applyReceipt(state,{...message,status:'cancelled'},snapshot,[]);
 assert.deepEqual(state.pending,[]);
 assert.throws(()=>pendingFor(initial(at),actor,at));
});
test('FI reads only FK for pending assignments after authentication and rejects a supplied UID',async()=>{
 const state=await fixture(),paths=[];
 const env={FI_CONTROL_ENABLED:'true',FI_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'sahmt-operacional-fi',client_email:'fi-control-worker@sahmt-operacional-fi.iam.gserviceaccount.com',private_key:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'})})};
 const worker=createFiControlWorker({verifyActor:async(r,e,o)=>{assert.ok(o.participant&&o.googleActor);return {...actor};},fetchImpl:async(url,init)=>{
  if(url.startsWith('https://oauth2.'))return Response.json({access_token:'stub',expires_in:3600});
  const [name]=JSON.parse(init.body).documents;
  paths.push(name);
  return Response.json([{found:{name,fields:encodeFields(name.endsWith('/current')?{packed:JSON.stringify(state)}:{members:{}})}}]);
 }});
 const run=(input,action='obligation.list')=>worker.fetch(new Request('https://test/v1/control',{method:'POST',headers:{Origin:'https://anestesiahmtforms.github.io','Content-Type':'application/json'},body:JSON.stringify({action,input})}),env);
 const r=await run({});const data=await r.json();
 assert.equal(r.status,200,JSON.stringify(data));
 assert.equal(data.items[0].id,message.id);
 assert.equal(paths.length,2);
 assert.ok(paths.every(p=>p.startsWith('projects/sahmt-funcional-fk/')));
 assert.equal((await run({uid:'other'})).status,400);
 assert.deepEqual(await (await run({id:'unknown'},'obligation.check')).json(),{id:'unknown',receiptRequired:true});
});
test('FF no longer executes ranking even through the service entry point',async()=>{
 const svc=createCommunicationService({store:{page:()=>assert.fail('no lookup')}});
 for(const action of ['ACTIVITY_SCORECARD','ACTIVITY_RANKING'])await assert.rejects(svc.execute(action,{},{}),{code:'COMM_FORBIDDEN'});
});
