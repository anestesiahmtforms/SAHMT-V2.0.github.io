import {createHash} from 'node:crypto';
import {fiError} from './store.js';

// A published question belongs to one revision of the protected report.
const validText=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\x00-\x08\x0b-\x1f]/.test(s);
export function validateQuestion({prompt,options,correct,explanation},revision){
 if(!validText(prompt,400)||!Array.isArray(options)||options.length!==5||!options.every(o=>validText(o,180))||
    new Set(options.map(o=>o.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR'))).size!==5||
    !Number.isInteger(correct)||correct<0||correct>4||!validText(explanation,800))throw fiError('FI_INPUT_INVALID',400);
 return {revision,prompt:prompt.trim(),options:options.map(o=>o.trim()),correct,explanation:explanation.trim()};
}

export function questionFor(row){
 const q=row.phaseQuestion;
 if(!q||q.revision!==row.revision)return null;
 const clean=validateQuestion(q,row.revision);
 const id=createHash('sha256').update(JSON.stringify([row.period,row.revision,clean.prompt,clean.options])).digest('hex');
 return {...clean,id};
}

export function questionView(row,receipt){
 const q=questionFor(row);
 if(!q)return null;
 const {id,prompt,options}=q,answer=receipt?.answer;
 if(!answer)return {id,prompt,options,priorCredit:!!receipt?.result};
 if(answer.questionId!==id)return {closed:true};
 return {id,prompt,options,choice:answer.choice,correct:q.correct,explanation:q.explanation,
  earned:answer.earned,priorCredit:answer.priorCredit};
}
