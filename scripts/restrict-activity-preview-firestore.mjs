import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {restoreParticipantWrites} from './lib/activity-preview-firestore-rules.js';

const projects = [
  ['sahmt-17a16','anestesiahmtforms@gmail.com'],
  ['sahmt-gestao-5ae66','anestesiahmtforms2@gmail.com'],
  ['indicadores---sahmt','anestesiahmtforms3@gmail.com'],
  ['rotinas-8a617','anestesiahmtforms4@gmail.com'],
  ['outros-48120','anestesiahmtforms5@gmail.com'],
  ['sahmt-comunicacao-ff','anestesiahmtforms6@gmail.com','/comunicacao'],
  ['sahmt-checklist-fg','sahmtcheck@gmail.com'],
  ['sahmt-etiquetas-fh','etiquetassahmt@gmail.com'],
  ['sahmt-operacional-fi','anestesiahmtforms9@gmail.com'],
  ['sahmt-escala-fj','anestesiahmtforms10@gmail.com'],
  ['sahmt-funcional-fk','anestesiahmtaula@gmail.com']
];

async function request(token,name,method='GET',body) {
  const response = await fetch('https://firebaserules.googleapis.com/v1/'+name,{
    method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)
  });
  if(!response.ok)throw Error(method+' '+name+' HTTP '+response.status);
  return response.json();
}

const apply = process.argv.includes('--apply');
const plans = await Promise.all(projects.map(async ([project,owner,database=''])=>{
  const token = await firebaseCliAccountToken(owner);
  const name = 'projects/'+project+'/releases/cloud.firestore'+database;
  const original = await request(token,name);
  const source = await request(token,original.rulesetName);
  const files = source.source.files.map(({name,content})=>({name,content:restoreParticipantWrites(content)}));
  const changed = files.some((file,index)=>file.content!==source.source.files[index].content);
  const proposed = apply&&changed
    ? (await request(token,'projects/'+project+'/rulesets','POST',{source:{files}})).name
    : original.rulesetName;
  return {project,token,name,original,proposed,changed};
}));

if(apply) {
  console.log(JSON.stringify(plans.filter(p=>p.changed).map(({name,original,proposed})=>({name,previous:original.rulesetName,proposed}))));
  await Promise.all(plans.map(async ({token,name,original})=>{
    const live = await request(token,name);
    if(live.rulesetName!==original.rulesetName||live.updateTime!==original.updateTime)throw Error('Release changed: '+name);
  }));
  for(const {token,name,proposed,changed} of plans) {
    if(!changed)continue;
    await request(token,name,'PATCH',{release:{name,rulesetName:proposed},updateMask:'rulesetName'});
    if((await request(token,name)).rulesetName!==proposed)throw Error('Release verification failed: '+name);
  }
}
console.log(JSON.stringify(plans.map(({project,changed})=>({project,changed,applied:apply&&changed}))));
if(!apply&&plans.some(plan=>plan.changed))process.exitCode=1;
