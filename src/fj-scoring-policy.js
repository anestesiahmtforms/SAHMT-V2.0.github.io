import {isValidDateKey} from './schedule-date.js';

export const fjScoringConfigId='schedule-events';
export const fjScoringRule='FJ_DAILY_EVENTS_V1';

export function fjRuleForDay(versions,day){
  if(!isValidDateKey(day))return null;
  for(let index=versions.length-1;index>=0;index--){
    if(versions[index].effectiveDay<=day)return versions[index];
  }
  return null;
}

// First published service day in FJ. A missing publication must not restore legacy debits.
export function fjPublishedRule(versions,day){
  if(!isValidDateKey(day)||!Array.isArray(versions)||versions.some((row,index)=>
    row?.version!==index+1||!isValidDateKey(row.effectiveDay)||
    index>0&&row.effectiveDay<=versions[index-1].effectiveDay||
    ![row.delayDebit,row.absenceDebit].every(n=>Number.isInteger(n)&&n>=0&&n<=1000)))
    throw Error('FJ_RULE_INVALID');
  const rule=fjRuleForDay(versions,day);
  if(!rule&&day>='2026-12-10')throw Error('FJ_RULE_UNAVAILABLE');
  return rule;
}
