export const OCCURRENCE_SHARED_SCORE_THEMES=Object.freeze({
  ATRASOS:'Atrasos de profissionais ou procedimentos',
  DOCUMENTACAO:'Falta de documentos'
});

export function occurrenceScoreTheme(formId,selection) {
  if(!selection||selection===formId)return formId;
  if(Object.hasOwn(OCCURRENCE_SHARED_SCORE_THEMES,selection))return selection;
  throw Error('OCCURRENCE_SCORE_THEME_INVALID');
}

export function occurrenceWindowEnd(firstRegistration) {
  const brasiliaOffset=3*60*60*1000;
  const start=new Date(firstRegistration-brasiliaOffset);
  const year=start.getUTCFullYear(),month=start.getUTCMonth()+3;
  const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const day=Math.min(start.getUTCDate(),lastDay);
  return Date.UTC(year,month,day,start.getUTCHours(),start.getUTCMinutes(),start.getUTCSeconds(),
    start.getUTCMilliseconds())+brasiliaOffset;
}

export function occurrenceSettlementDay(firstRegistration) {
  const offset=3*60*60*1000;
  return Math.floor((occurrenceWindowEnd(firstRegistration)-offset)/86400000)*86400000+offset;
}
