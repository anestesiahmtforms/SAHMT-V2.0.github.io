import {createHash} from 'node:crypto';
import {fiError} from './store.js';

// A published question belongs to one revision of the protected report.
const validText=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\x00-\x08\x0b-\x1f]/.test(s);
export function validateQuestion(value,revision){
 if(!value||typeof value!=='object')throw fiError('FI_INPUT_INVALID',400);
 if(!Object.hasOwn(value,'items'))return single(value,revision,5);
 if(!Array.isArray(value.items)||value.items.length!==4)throw fiError('FI_INPUT_INVALID',400);
 const items=value.items.map(q=>single(q,revision,4));
 if(new Set(items.map(q=>q.prompt.toLocaleLowerCase('pt-BR').replace(/\s+/g,' '))).size!==4)throw fiError('FI_INPUT_INVALID',400);
 return {revision,items};
}

function single(value,revision,size){
 const {prompt,options,correct,explanation}=value||{};
 if(!validText(prompt,400)||!Array.isArray(options)||options.length!==size||!options.every(o=>validText(o,180))||
    new Set(options.map(o=>o.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR'))).size!==size||
    !Number.isInteger(correct)||correct<0||correct>=size||!validText(explanation,800))throw fiError('FI_INPUT_INVALID',400);
 return {revision,prompt:prompt.trim(),options:options.map(o=>o.trim()),correct,explanation:explanation.trim()};
}

export function questionFor(row){
 const q=row.phaseQuestion;
 if(!q||q.revision!==row.revision)return null;
 const clean=validateQuestion(q,row.revision);
 if(clean.items)return clean;
 const id=createHash('sha256').update(JSON.stringify([row.period,row.revision,clean.prompt,clean.options])).digest('hex');
 return {...clean,id};
}

export function questionView(row,receipt){
 const q=questionFor(row);
 if(!q||q.items)return null;
 const {id,prompt,options}=q,answer=receipt?.answer;
 if(!answer)return {id,prompt,options,priorCredit:!!receipt?.result};
 if(answer.questionId!==id)return {closed:true};
 return {id,prompt,options,choice:answer.choice,correct:q.correct,explanation:q.explanation,
  earned:answer.earned,priorCredit:answer.priorCredit};
}

// Each member sees a stable permutation across devices, retries and refreshes.
// Both the question and its displayed choices are bound to the same receipt.
function digest(parts){
 return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function shuffled(items,seed){
 const out=items.slice();
 for(let i=out.length-1;i>0;i--){
  const j=parseInt(digest([seed,i]).slice(0,8),16)%(i+1);
  [out[i],out[j]]=[out[j],out[i]];
 }
 return out;
}
export function assessmentFor(row,uid){
 const set=questionFor(row);
 if(!set?.items)return null;
 const seed=digest([row.period,set.revision,uid,set.items,...(row.assessmentGeneration?[row.assessmentGeneration]:[])]);
 return shuffled(set.items,seed).map(item=>{
  const id=digest([seed,item.prompt]);
  const order=shuffled([0,1,2,3],id);
  return {id,prompt:item.prompt,options:order.map(i=>item.options[i]),
   correct:order.indexOf(item.correct),explanation:item.explanation};
 });
}

export function assessmentView(row,uid,receipt){
 if(!row.phaseQuestion?.items)return null;
 const items=assessmentFor(row,uid);
 if(!items)return null;
 const answers=receipt?.answers||[];
 if(answers.length>items.length||answers.some((a,i)=>a.questionId!==items[i].id))
  throw fiError('SATISFACTION_CHANGED',409);
 const feedback=answers.map(({choice,earned},i)=>({...items[i],choice,earned}));
 const pending=items[answers.length];
 return {total:items.length,feedback,points:feedback.reduce((n,f)=>n+f.earned,0),
  next:pending?{id:pending.id,prompt:pending.prompt,options:pending.options}:null};
}
