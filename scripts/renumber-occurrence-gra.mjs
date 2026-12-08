import {isDeepStrictEqual} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {firebaseCliAccountToken} from './lib/firebase-cli-account-token.js';
import {sealPrivateJson,openPrivateJson} from './lib/windows-protected-json.js';
import {OCCURRENCE_GRA_CLASSES} from '../src/occurrence-schema.js';
import {decodeFields,encodeFields} from '../worker-training/firestore.js';

const project='indicadores---sahmt';
const database='projects/'+project+'/databases/(default)/documents';
const root='https://firestore.googleapis.com/v1/'+database;
const counterPath='occurrenceSequences/app';
const collections=['occurrenceReports','occurrenceFollowups','occurrenceAnalysisCards'];
const limit=160;
const requireCondition=(ok,code)=>{if(!ok)throw Error('GRA_'+code);};
const positive=value=>Number.isSafeInteger(value)&&value>0;
const apply=process.argv.includes('--apply');

try {
  const token=await firebaseCliAccountToken('anestesiahmtforms3@gmail.com');
  async function request(url,body) {
    const response=await fetch(url,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)
    });
    requireCondition(response.ok,'HTTP_'+response.status);
    return response.json();
  }

  async function list(collection) {
    const result=await request(root+':runQuery',{structuredQuery:{
      from:[{collectionId:collection}],limit:limit+1,
      select:{fields:['id','origin','formId','sequence','categorySequence'].map(fieldPath=>({fieldPath}))},
      ...(collection==='occurrenceFollowups'?{
        where:{fieldFilter:{field:{fieldPath:'origin'},op:'EQUAL',value:{stringValue:'app'}}}
      }:{})
    }});
    requireCondition(Array.isArray(result)&&result.every(row=>!row.error),'INCOMPLETE_LIST');
    const records=result.filter(row=>row.document).map(({document})=>({
      name:document.name,updateTime:document.updateTime,...decodeFields(document.fields??{})
    }));
    requireCondition(records.length<=limit,'BATCH_LIMIT');
    requireCondition(records.every(row=>/^[A-Fa-f0-9-]{36}$/.test(row.id)&&
      row.name===database+'/'+collection+'/'+row.id&&row.updateTime),'UNEXPECTED_DOCUMENT');
    return records;
  }

  const readCounter=()=>request(root+'/'+counterPath);
  const [counter,...data]=await Promise.all([readCounter(),...collections.map(list)]);
  const [reports,followups,cards]=data;
  const numbers=decodeFields(counter.fields);
  const byId=rows=>new Map(rows.map(row=>[row.id,row]));
  const followupById=byId(followups),cardById=byId(cards),categoryLast={};
  const writes=[];
  function patch(name,updateTime,fields) {
    writes.push({
      update:{name,fields:encodeFields(fields)},updateMask:{fieldPaths:Object.keys(fields)},
      currentDocument:{updateTime}
    });
  }
  requireCondition(counter.name===database+'/'+counterPath&&counter.updateTime&&
    numbers.last===reports.length&&reports.length===followups.length&&reports.length===cards.length,
  'INCONSISTENT_INVENTORY');
  const classified=numbers.categoryLast!==undefined;
  reports.sort((a,b)=>a.sequence-b.sequence).forEach((report,index)=>{
    const {id,formId,sequence}=report;
    const matching=[report,followupById.get(id),cardById.get(id)];
    requireCondition(sequence===index+1&&Object.hasOwn(OCCURRENCE_GRA_CLASSES,formId)&&
      matching.every(row=>row?.formId===formId&&row.sequence===sequence)&&
      matching.slice(1).every(row=>row.origin==='app'),'UNMATCHED_HISTORY');
    const categorySequence=(categoryLast[formId]??0)+1;
    categoryLast[formId]=categorySequence;
    if (classified) {
      requireCondition(matching.every(row=>positive(row.categorySequence)&&row.categorySequence===categorySequence),
        'CATEGORY_SEQUENCE_INCONSISTENT');
    } else {
      requireCondition(matching.every(row=>row.categorySequence===undefined),'PARTIAL_RENUMBERING');
      matching.forEach(row=>patch(row.name,row.updateTime,{categorySequence}));
    }
  });
  requireCondition(reports.at(-1)?.id===numbers.reportId,'COUNTER_MISMATCH');
  if (classified) requireCondition(isDeepStrictEqual(numbers.categoryLast,categoryLast),'CATEGORY_COUNTER_MISMATCH');
  const categories=Object.fromEntries(Object.entries(categoryLast).map(([form,n])=>['GRA'+OCCURRENCE_GRA_CLASSES[form],n]));
  const summary={records:reports.length,categories,classified};
  if (apply&&!classified) {
    const controlRoot='https://firebaserules.googleapis.com/v1/';
    const release=await request(controlRoot+'projects/'+project+'/releases/cloud.firestore');
    const rules=await request(controlRoot+release.rulesetName);
    requireCondition(rules.source?.files?.some(file=>file.content.includes('function validOccurrenceCategoryAdvance(')),
      'CATEGORY_RULES_NOT_PUBLISHED');
    const backup={project,counter:{updateTime:counter.updateTime,fields:counter.fields},data};
    const envelope=await sealPrivateJson(backup);
    requireCondition(isDeepStrictEqual(await openPrivateJson(envelope),backup),'BACKUP_MISMATCH');
    const dir=resolve(process.env.LOCALAPPDATA,'SAHMT','gra-renumbering');
    await mkdir(dir,{recursive:true});
    const path=resolve(dir,'before-'+Date.now()+'.dpapi.json');
    await writeFile(path,JSON.stringify(envelope),{flag:'wx',mode:0o600});
    patch(counter.name,counter.updateTime,{categoryLast});
    writes.push({transform:{document:database+'/rankingSignals/current',
      fieldTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}});
    const result=await request(root+':commit',{writes});
    requireCondition(result.writeResults?.length===writes.length,'COMMIT_READBACK_FAILED');
    const verified=await readCounter();
    requireCondition(isDeepStrictEqual(decodeFields(verified.fields).categoryLast,categoryLast),'COUNTER_READBACK_FAILED');
    console.log(JSON.stringify({...summary,code:'GRA_RENUMBERED',commitTime:result.commitTime}));
  } else {
    console.log(JSON.stringify({...summary,code:classified?'GRA_ALREADY_CLASSIFIED':'GRA_PREVIEW'}));
  }
} catch(error) {
  console.error(/^GRA_[A-Z0-9_]+$/.test(error.message)?error.message:'GRA_RENUMBERING_FAILED');
  process.exitCode=1;
}
