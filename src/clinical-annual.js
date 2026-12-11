export const clinicalPolicy=Object.freeze({id:'clinical-ead-2026',year:2026,limit:12,points:1});
export function participation(raw){
  if(!Number.isSafeInteger(raw)||raw<0)throw Error('CLINICAL_COUNT_INVALID');
  const counted=Math.min(raw,clinicalPolicy.limit);
  return {counted,points:counted*clinicalPolicy.points};
}
export function annualView(record,manage,uid){
  if(!record)return null;
  if(record.id!==clinicalPolicy.id||record.courses.length!==clinicalPolicy.limit)throw Error('CLINICAL_YEAR_INVALID');
  const people=record.people.filter(p=>manage||p.uid===uid).map(p=>{
    const {counted,points}=participation(p.raw);
    return {...(manage?{group:p.group??'unknown'}:{}),name:p.name,raw:p.raw,counted,credited:p.credited===true?points:null};
  });
  return {year:clinicalPolicy.year,courses:record.courses,people,manage};
}
