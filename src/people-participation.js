import {vaccinationDefaultYear} from './vaccination-domain.js';

export const PEOPLE_ACTIVITIES = {
 vaccination:'Meu Histórico Vacinal',
 climate:'Pesquisa de Clima',
 stress:'Pesquisa de Estresse'
};

export async function readPeopleParticipation(activity,{user,isCurrent}) {
 if(activity==='vaccination'){
  const {createVaccinationClient}=await import('./vaccination-client.js');
  const client=await createVaccinationClient(user,{isCurrent});
  try{return await client.api('ADMIN_PARTICIPATION',{year:vaccinationDefaultYear()});}
  finally{client.dispose();}
 }
 const {callInstitutionalSurvey}=await import('./institutional-survey-client.js');
 return callInstitutionalSurvey({uid:user.uid,isCurrent,survey:activity,action:'ADMIN_PARTICIPATION'});
}
