import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {callFgScienceWebhook,relayFgScience} from '../worker-checklist-fg/science-relay.js';

const secret='x'.repeat(43);
const url='https://script.google.com/macros/s/fixture-deployment-key-000000/exec';
const day='2026-11-07';
const mac=payload=>createHmac('sha256',secret).update('SAHMT_SHEET_V1\n'+payload).digest('hex');
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const decode=value=>JSON.parse(Buffer.from(value,'base64url').toString());

test('administrative messages bind the verified administrator, command and data to signed request and response',async()=>{
  const rules=await readFile(new URL('../firestore.fk.rules',import.meta.url),'utf8');
  const adminRule=rules.match(/function scoreAdmin\(\)\s*\{([^}]+)\}/)[1];
  const email=adminRule.match(/request\.auth\.token\.email == '([^']+)'/)[1];
  const origin='https://app.example',action='rules-read',data={cursor:'older'};
  const env={ALLOWED_ORIGINS:origin,MODULE_STATION:'FG',MODULE_PROJECT_ID:'sahmt-checklist-fg',MODULE_CUTOVER_ACTIVE:'true',FG_SCIENCE_WEBHOOK_URL:url,FG_SCORING_SHARED_SECRET:secret};
  const send=(body)=>new Request(origin+'/v1/science/settle',{method:'POST',headers:{Origin:origin},body:JSON.stringify(body)});
  const name='Administrador',uid='admin';
  const commands=[];
  let stopped=null;
  let profile={uid,email,active:true,access:true,permissions:{checklistManage:true}};
  const native=vm.createContext({Date,fgNativeOwner_(){},sahmtV2Properties_:()=>({getProperty:()=>secret}),ospJson_:value=>value,
    checklistScienceAssertOperator_(){if(stopped==='FG_NOT_ACTIVE')throw Error(stopped);},
    sahmtRequireFolders_(folders){
      assert.deepEqual(Array.from(folders),['operacao/checklist/desempenho']);
      if(stopped==='CONTROLE_PASTA_DESATIVADA')throw Error(stopped);
    },
    ospMac_:mac,ospEqual_:(a,b)=>a===b,ospReply_:(nonce,code)=>{const payload=encode({v:1,nonce,code}); return {payload,mac:mac(payload)};},
    Utilities:{Charset:{UTF_8:'UTF-8'},base64EncodeWebSafe:value=>Buffer.from(value).toString('base64url'),base64DecodeWebSafe:value=>Buffer.from(value,'base64url'),newBlob:data=>({getDataAsString:()=>data.toString()})},
    evaluationGet_:(collection,id)=>collection==='users'&&id===uid?profile:null,
    evaluationActiveProfile_:(row,id)=>row?.uid===id&&row.active&&row.access,
    fgScoringRulesCommand_:(action,actor,data)=>{commands.push([action,actor,data.cursor]);return {code:'RULES_READ',data:{title:'x'.repeat(4000)}};}
  });
  vm.runInContext(await readFile(new URL('../apps-script-fg/ScienceWebhook.gs',import.meta.url),'utf8'),native);
  const verify=async()=>({uid,name,email,emailVerified:true});
  const relay=input=>callFgScienceWebhook({...input,fetchImpl:async(_url,opts)=>{
    const envelope=JSON.parse(opts.body),message=decode(envelope.payload);
    assert.equal(envelope.mac,mac(envelope.payload));assert.equal(message.uid,uid);assert.equal(message.email,email);assert.equal(message.name,name);
    assert.deepEqual(message.data,data);
    return Response.json(native.fgScienceHttp_({postData:{contents:opts.body}}));
  }});
  const request=()=>send({action,data});
  for(const actor of [{uid,email,emailVerified:false},{uid,email:'other@example.test',emailVerified:true}]){
    assert.equal((await relayFgScience(request(),env,{verify:async()=>actor,relay})).status,403);
  }
  assert.equal((await relayFgScience(send({action,data,uid}),env,{verify,relay})).status,400);
  assert.equal((await relayFgScience(send({action:'unregistered',data}),env,{verify,relay})).status,400);
  const result=await relayFgScience(request(),env,{verify,relay});
  assert.equal(result.status,200);assert.equal((await result.json()).data.title.length,4000);
  for(const [code,status] of [['FG_NOT_ACTIVE',503],['CONTROLE_PASTA_DESATIVADA',403]]){
    stopped=code;
    const blocked=await relayFgScience(request(),env,{verify,relay});
    assert.equal(blocked.status,status);
    assert.equal((await blocked.json()).code,code);
  }
  stopped=null;
  profile={...profile,permissions:{}};
  assert.equal((await relayFgScience(request(),env,{verify,relay})).status,403);
  for(const changes of [{uid:'unrelated'},{email:'other@example.test'},{active:false},{access:false}]){
    profile={uid,email,active:true,access:true,role:'administrador_app',...changes};
    assert.equal((await relayFgScience(request(),env,{verify,relay})).status,403);
  }
  assert.deepEqual(commands,[[action,uid,data.cursor]]);
  const recover='recover-scoring';
  const recoveryRelay=input=>callFgScienceWebhook({...input,fetchImpl:async(_url,opts)=>
    Response.json(native.fgScienceHttp_({postData:{contents:opts.body}}))});
  let runs=0;
  native.fgRecoverOnDemand_=()=>{runs++;return {code:'FG_SCORING_RECOVERY_COMPLETE',retry:0};};
  const attempt=(data={})=>relayFgScience(send({action:recover,data}),env,{verify,relay:recoveryRelay});
  profile={uid,email,active:true,access:true,permissions:{checklistManage:true}};
  assert.equal((await attempt()).status,403);
  profile.role='administrador_app';
  assert.equal((await attempt({uid:'other'})).status,400);
  assert.equal(runs,0);
  assert.deepEqual(await (await attempt()).json(),{code:'FG_SCORING_RECOVERY_COMPLETE',data:{retry:0,more:false}});
  assert.equal(runs,1);
});

test('administrative relay rejects replies with the wrong command, nonce or signature',async()=>{
  const action='incident-read';
  for(const fault of ['command','nonce','signature']){
    const fetchImpl=async(_url,options)=>{
      const message=decode(JSON.parse(options.body).payload);
      const payload=encode({v:1,nonce:fault==='nonce'?'b'.repeat(32):message.nonce,
        action:fault==='command'?'incident-correct':action,code:'INCIDENT_READ',data:{}});
      return Response.json({payload,mac:fault==='signature'?'0'.repeat(64):mac(payload)});
    };
    await assert.rejects(callFgScienceWebhook({url,secret,action,uid:'admin',data:{},fetchImpl}),/FG_SCIENCE_REPLY/);
  }
});

test('signed relay rejects non-Google redirects and accepts a verified response for the same request',async()=>{
  let expected;
  const fetchImpl=async(location,options)=>{
    if(options.method==='POST'){
      const body=JSON.parse(options.body);assert.equal(body.mac,mac(body.payload));
      expected=decode(body.payload);
      assert.equal(expected.action,'settle');assert.equal(expected.uid,'author');
      const redirect=new Response('redirect',{status:302,headers:{Location:'https://script.googleusercontent.com/macros/echo?key=fixture'}});
      redirect.body.cancel=async()=>{throw Error('Redirect body closed');};
      return redirect;
    }
    assert.equal(String(location),'https://script.googleusercontent.com/macros/echo?key=fixture');
    const payload=encode({v:1,code:'VALIDATED',nonce:expected.nonce});return Response.json({payload,mac:mac(payload)});
  };
  assert.equal(await callFgScienceWebhook({url,secret,action:'settle',day,uid:'author',fetchImpl}),'VALIDATED');
  await assert.rejects(callFgScienceWebhook({url,secret,action:'probe',fetchImpl:async()=>new Response(null,{status:302,headers:{Location:'https://example.test/macros/echo'}})}),/FG_SCIENCE_REDIRECT/);
});

test('public relay derives the signer only from FA and never scores a forged request',async()=>{
  const origin='https://anestesiahmtforms.github.io';
  const env={ALLOWED_ORIGINS:origin,MODULE_STATION:'FG',MODULE_PROJECT_ID:'sahmt-checklist-fg',MODULE_CUTOVER_ACTIVE:'true',FG_SCIENCE_WEBHOOK_URL:url,FG_SCORING_SHARED_SECRET:secret};
  const send=(body,requestOrigin=origin)=>new Request(origin+'/v1/science/settle',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer central-session'},body:JSON.stringify(body)});
  let calls=0;
  const options={verify:async()=>({uid:'author',emailVerified:true}),relay:async input=>{calls++;assert.equal(input.uid,'author');assert.equal(input.day,day);return 'VALIDATED';}};
  assert.equal((await relayFgScience(send({day,uid:'forged'}),env,options)).status,400);
  assert.equal((await relayFgScience(send({day},'https://example.test'),env,options)).status,403);
  assert.equal((await relayFgScience(send({day}),{...env,MODULE_CUTOVER_ACTIVE:'false'},options)).status,503);
  assert.equal(calls,0);
  assert.equal((await (await relayFgScience(send({day}),env,options)).json()).code,'VALIDATED');
  assert.equal(calls,1);
});

test('native receiver validates only the authenticated signer of the persisted current-day request',async()=>{
  const source=await readFile(new URL('../apps-script-fg/ScienceWebhook.gs',import.meta.url),'utf8');
  const current={id:day,day,signerUid:'author',acknowledgedAt:new Date('2026-11-07T20:00:00Z'),status:'PENDING_VALIDATION'};
  let validations=0;
  const context=vm.createContext({Date,fgNativeOwner_(){},checklistScienceAssertOperator_:()=>({activatedAt:new Date('2026-11-07T10:00:00Z')}),
    checklistSaoPauloDay_:()=>day,sahmtV2Properties_:()=>({getProperty:()=>secret}),isValidDateKey:value=>value===day,
    fgNextDay_:value=>{assert.equal(value,day);return '2026-11-08';},ospJson_:value=>value,ospMac_:mac,ospEqual_:(a,b)=>a===b,ospReply_:(_nonce,code)=>({code}),
    Utilities:{base64DecodeWebSafe:payload=>Buffer.from(payload,'base64url'),newBlob:data=>({getDataAsString:()=>data.toString()}),parseDate:value=>{assert.equal(value,'2026-11-08 00:00:00');return new Date('2026-11-08T03:00:00Z');}},
    evaluationGet_:(collection,id)=>{assert.equal(collection,'checklistSignatureRequests');assert.equal(id,day);return current;},
    fgConferenceWindow_:()=>({signatureCloseBefore:new Date('2026-11-08T03:00:00Z')}),
    fgAcknowledgementOnTime_:request=>request===current,
    validateChecklistSignatureRequest_:(request,options)=>{assert.equal(request,current);assert.equal(options.scienceOnly,true);validations++;return 'VALIDATED';}});
  vm.runInContext(source,context);
  const send=(uid,sign=mac,issuedAt=Date.now())=>{const payload=encode({v:1,aud:'fg-science',action:'settle',day,uid,nonce:'a'.repeat(32),issuedAt});return context.fgScienceHttp_({postData:{contents:JSON.stringify({payload,mac:sign(payload)})}}).code;};
  assert.equal(send('other'),'FG_WEBHOOK_DENIED');
  assert.equal(send('author',()=>''),'FG_WEBHOOK_DENIED');
  assert.equal(send('author',mac,Date.now()-65000),'FG_WEBHOOK_DENIED');
  assert.equal(validations,0);
  assert.equal(send('author'),'VALIDATED');
  assert.equal(validations,1);
});

test('conference preparation resolves the trusted escalado and writes a morning authorization only for that signer',async()=>{
  const source=await readFile(new URL('../apps-script-fg/ScienceWebhook.gs',import.meta.url),'utf8');
  const cutoff=Date.parse(day+'T10:15:00-03:00');
  const close=Date.parse(day+'T20:01:00-03:00');
  let instant=cutoff, writes;
  const TestDate=class extends Date{static now(){return instant;}};
  const stored={signatureOwnUntil:new TestDate(cutoff),signatureCloseBefore:new TestDate(close)};
  const context=vm.createContext({Date:TestDate,
    checklistScienceAssertOperator_(){},sahmtRequireFolders_(){},checklistSaoPauloDay_:()=>day,
    checklistSourceTransaction_:work=>{const result=work('tx');writes=result.writes;return result.result;},
    evaluationGet_:(collection,uid)=>collection==='users'?{uid,active:true,access:true,permissions:{checklistSign:uid!=='unauthorized'}}:stored,
    evaluationActiveProfile_:profile=>profile.active&&profile.access,
    hasChecklistSignPermission_:profile=>profile.permissions.checklistSign,
    fgEffectiveConferenceSigner_:profile=>profile.uid==='alternate',
    readTrustedChecklistSnapshot_:()=>({responsible:{responsibleUid:'scheduled',sigla:'AA',position:1}}),
    evaluationWrite_:(collection,id,data,_prior,timestamps)=>({collection,id,data,timestamps})
  });
  vm.runInContext(source,context);
  assert.equal(context.fgPrepareConference_(day,'unauthorized'),'FG_WEBHOOK_DENIED');
  assert.equal(context.fgPrepareConference_(day,'alternate'),'FG_CONFERENCE_WAIT');
  assert.equal(writes.length,0);
  assert.equal(context.fgPrepareConference_(day,'scheduled'),'FG_CONFERENCE_SCHEDULED');
  assert.equal(writes[0].collection,'checklistResponsibilities');
  assert.equal(writes[0].data.signatureResponsible.uid,'scheduled');
  assert.equal(writes[0].timestamps[0],'signatureCheckedAt');
  instant++;
  writes=null;
  assert.equal(context.fgPrepareConference_(day,'alternate'),'FG_CONFERENCE_ALTERNATE');
  assert.equal(context.fgPrepareConference_(day,'non-effective'),'FG_WEBHOOK_DENIED');
  assert.equal(context.fgPrepareConference_(day,'scheduled'),'FG_CONFERENCE_SCHEDULED');
  assert.equal(writes,null);
  instant=close;
  assert.equal(context.fgPrepareConference_(day,'scheduled'),'OUTSIDE_RELEASE');
});
