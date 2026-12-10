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
