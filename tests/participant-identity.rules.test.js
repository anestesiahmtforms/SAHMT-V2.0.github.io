import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc} from 'firebase/firestore';
import {restrictPreviewAccountWrites,restoreParticipantWrites} from '../scripts/lib/activity-preview-firestore-rules.js';

test('as duas contas usam somente as permissões normais, com Google confirmado e UID correspondente',async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
 const source="rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /own/{uid} { allow create: if request.auth.uid == uid; } } }";
 const rules=restrictPreviewAccountWrites(source);
 assert.equal(restoreParticipantWrites(rules),rules);
 const env=await initializeTestEnvironment({projectId:'demo-sahmt-participants',firestore:{rules}});
 try{
  const write=(uid,email,subject=uid,verified=true,provider='google.com')=>{
   const db=env.authenticatedContext(uid,{email,email_verified:verified,firebase:{sign_in_provider:provider}}).firestore();
   return setDoc(doc(db,'own',subject),{test:true});
  };
  for(const [uid,email] of [['dpQQwbRSRwUY9pQCTDgjQhGRO5g2','sahmtbh@gmail.com'],['z5PsXmGoWUR6kgcUasZ6gEV6LZs1','wx2901@gmail.com']]){
   await assertFails(write(uid,email,'other'));
   await assertFails(write(uid,email,uid,false));
   await assertFails(write(uid,email,uid,true,'password'));
   await assertFails(write(uid,'other@example.test'));
   await assertFails(write('wrong',email));
   await assertSucceeds(write(uid,email));
  }
  await assertSucceeds(write('ordinary','ordinary@example.test'));
 }finally{await env.cleanup();}
});
