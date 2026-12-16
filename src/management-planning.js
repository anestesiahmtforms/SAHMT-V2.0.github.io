import {isValidDateKey} from './schedule-date.js';

export const managementPeriods=Object.freeze({
 ONCE:'Única',DAILY:'Diária',WEEKLY:'Semanal',FORTNIGHTLY:'Quinzenal',
 MONTHLY:'Mensal',QUARTERLY:'Trimestral',SEMIANNUAL:'Semestral',YEARLY:'Anual'
});

const cadenceDays={DAILY:1,WEEKLY:7,FORTNIGHTLY:14};
const cadenceMonths={MONTHLY:1,QUARTERLY:3,SEMIANNUAL:6,YEARLY:12};

export function plannedDeadlines(first,periodicity){
 if(!isValidDateKey(first)||!Object.hasOwn(managementPeriods,periodicity))return [];
 if(periodicity==='ONCE')return [first];
 const [year,month,day]=first.split('-').map(Number);
 const semesterEnd=periodicity==='SEMIANNUAL'&&day===new Date(Date.UTC(year,month,0)).getUTCDate();
 return [0,1,2].map(step=>{
  const target=new Date(first+'T00:00:00Z');
  if(cadenceDays[periodicity])target.setUTCDate(day+cadenceDays[periodicity]*step);
  else{
   const targetMonth=month-1+cadenceMonths[periodicity]*step;
   target.setUTCFullYear(year,targetMonth+1,0);
   const lastDay=target.getUTCDate();
   target.setUTCFullYear(year,targetMonth,semesterEnd?lastDay:Math.min(day,lastDay));
  }
  return target.getUTCFullYear()<=9999?target.toISOString().slice(0,10):'';
 }).filter(value=>isValidDateKey(value)&&(periodicity!=='SEMIANNUAL'||value.startsWith(first.slice(0,4))));
}

export function isDelegatedManagementRecord(row,{action=false}={}){
 return (action?row?.status==='OPEN':row?.active===true&&['OPEN','IN_PROGRESS'].includes(row.status))&&
  Array.isArray(row.responsibleUids)&&row.responsibleUids.some(uid=>uid!==row.createdByUid);
}
