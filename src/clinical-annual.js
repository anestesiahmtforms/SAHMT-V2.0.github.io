export const clinicalPolicy=Object.freeze({id:'clinical-ead-2026',year:2026,limit:25,points:1});
export function participation(raw){
  if(!Number.isSafeInteger(raw)||raw<0)throw Error('CLINICAL_COUNT_INVALID');
  const counted=Math.min(raw,12);
  return {counted,points:counted*clinicalPolicy.points};
}
export function annualView(record,manage,uid){
  if(!record)return null;
  if(record.id!==clinicalPolicy.id||record.courses.length!==12)throw Error('CLINICAL_YEAR_INVALID');
  const additional=record.additionalCourses??[];
  if(!Array.isArray(additional)||additional.length&&additional.length+12!==clinicalPolicy.limit||
    new Set(additional).size!==additional.length)throw Error('CLINICAL_COURSES_INVALID');
  const people=record.people.filter(p=>manage||p.uid===uid).map(p=>{
    const {counted,points}=participation(p.raw);
    const attended=p.additionalAttendance??[];
    if(!Array.isArray(attended)||new Set(attended).size!==attended.length||
      attended.some(i=>!Number.isInteger(i)||i<0||i>=additional.length))throw Error('CLINICAL_ATTENDANCE_INVALID');
    const extra=attended.length;
    return {...(extra?{additionalCount:extra}:{}),...(manage?{group:p.group??'unknown'}:{}),name:p.name,raw:p.raw,counted:counted+extra,credited:p.credited===true&&(!extra||p.additionalCredited===true)?points+extra*clinicalPolicy.points:null};
  });
  return {year:clinicalPolicy.year,courses:record.courses,...(additional.length?{additional}:{}),people,manage};
}
