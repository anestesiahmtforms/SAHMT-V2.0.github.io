import {sessionEndpoint} from './firebase-config-fg.js';
import {auth} from './firebase-auth.js';

const endpoint=new URL('/v1/science/settle',sessionEndpoint);

async function sendFgScience(user,day,preparation,refresh=false){
  const token=await user.getIdToken(refresh);
  if(auth.currentUser!==user)throw Error('FG_SCIENCE_SESSION_CHANGED');
  return fetch(endpoint,{method:'POST',credentials:'omit',redirect:'error',keepalive:!preparation,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(preparation?{action:'prepare-conference',day}:{day}),signal:AbortSignal.timeout(30000)});
}

export async function prepareFgConference({day,uid}){
  const user=auth?.currentUser;
  if(!user||user.uid!==uid)throw Error('Sua sessão mudou. Entre novamente no app para assinar a conferência.');
  let response;
  try{
    response=await sendFgScience(user,day,true);
    if(response.status===401){
      await response.body?.cancel();
      response=await sendFgScience(user,day,true,true);
    }
  }catch(error){
    if(auth.currentUser!==user||error.code?.startsWith('auth/')&&error.code!=='auth/network-request-failed')
      throw Error('Sua sessão precisa ser renovada. Entre novamente no app para assinar a conferência.');
    throw Error('Não foi possível consultar o serviço de conferência. Verifique sua conexão e tente novamente.');
  }
  if(auth.currentUser!==user){
    await response.body?.cancel();
    throw Error('Sua sessão mudou. Entre novamente no app para assinar a conferência.');
  }
  const result=await response.json().catch(()=>null);
  if(response.status===401)throw Error('O serviço não reconheceu sua sessão. Entre novamente no app e tente assinar.');
  if(result?.code==='FG_SCIENCE_DENIED')
    throw Error('Seu perfil não está autorizado a assinar. Até as 11h, somente o escalado pode assinar. Após as 11h, também pode assinar um efetivo autorizado.');
  if(result?.code==='FG_SCIENCE_ORIGIN')
    throw Error('Abra o Checklist pelo endereço oficial do app para assinar a conferência.');
  if(result?.code==='OUTSIDE_RELEASE')
    throw Error('A conferência só pode ser assinada no dia do checklist, no horário de Brasília.');
  if(!response.ok||!result?.code)
    throw Error('O serviço de conferência não conseguiu verificar a escala ou a autorização agora. Tente novamente.');
  return result.code;
}

export async function dispatchFgScience({day,uid}){
  const user=auth?.currentUser;
  if(!user||user.uid!==uid)return;
  const response=await sendFgScience(user,day,false);
  if(!response.ok){await response.body?.cancel();return;}
  const result=await response.json();
  if(auth.currentUser===user)return result.code;
}
