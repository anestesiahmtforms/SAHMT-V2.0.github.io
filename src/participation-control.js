import {unscoredParticipant,participation,setParticipationPolicy,functionalOnly,voluntaryParticipant,exemptFromObligations} from './activity-eligibility.js';
import {fiControlRequest} from './fi-control-client.js';

let sequence=0;
async function sync(uid,change){
  const ticket=++sequence;
  const {members}=await fiControlRequest(change?'participation.change':'participation.read',change??{},uid,{signal:AbortSignal.timeout(16000)});
  if(!members||ticket!==sequence)throw Error('STALE');
  setParticipationPolicy(members);
  return members;
}
export function installParticipationControl(getSession,admin,onUpdate){
  let viewer='',last=0;
  async function refresh(){
    const session=getSession();
    const uid=session.status==='signed-in'&&session.profile?.access&&session.profile.active?session.user?.uid:'';
    if(!uid){viewer='';last=0;return;}
    if(uid===viewer&&Date.now()-last<60000)return;
    viewer=uid;last=Date.now();
    const was=functionalOnly(uid);
    try{
      const members=await sync(uid);
      if(exemptFromObligations(uid,members)){
        try{
          window.localStorage.removeItem('sahmt:activity-obligations:v1:'+uid);
          window.localStorage.removeItem('sahmt:professional-obligation:2026:'+uid);
        }catch{/* Storage may be unavailable. */}
      }
      if(getSession().user?.uid===uid&&was!==functionalOnly(uid))onUpdate(uid);
    }catch{last=0;}
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
  window.addEventListener('focus',refresh);
  window.addEventListener('online',refresh);
  document.addEventListener('toggle',async event=>{
    const row=event.target;
    if(!row.open||!row.matches?.('[data-admin-user-row]')||!admin())return;
    const button=row.querySelector('[data-scored-participation]');
    const note=row.querySelector('[data-scored-status]');
    const uid=row.dataset.adminUserRow,actor=getSession().user?.uid;
    if(button&&voluntaryParticipant(uid)){
      button.hidden=true;
      if(note)note.textContent=unscoredParticipant(uid)?'Participação opcional · Sem pontuação nem avaliação funcional':
        'Participação opcional · Pontuação privada, sem penalidades nem avaliação funcional';
      return;
    }
    if(!button||!actor||actor===uid)return;
    const current=()=>button.isConnected&&getSession().user?.uid===actor&&admin();
    async function run(change){
      button.disabled=true;
      note.textContent=change?'Salvando…':'Consultando…';
      try{
        const members=await sync(actor,change);
        if(!current())return;
        const {disabled,version}=participation(uid,members);
        button.textContent=disabled?'Ativar participação em atividades pontuadas':'Desativar participação em atividades pontuadas';
        button.dataset.enabled=String(!disabled);
        button.setAttribute('aria-pressed',String(!disabled));
        note.textContent=disabled?'Desativada · Somente desempenho funcional':'Ativada · Participa da pontuação de atividades';
        button.onclick=()=>{
          if(!current()||button.disabled)return;
          const name=button.dataset.scoredParticipation;
          const message=disabled?'Ativar a participação de '+name+'? A pontuação começará do zero a partir de agora.':
            'Desativar a participação de '+name+'? Os pontos, débitos e registros dos extratos de atividades serão zerados. O nome sairá da classificação. O acesso ao app e a avaliação funcional serão preservados. A reativação não recupera os pontos.';
          if(window.confirm(message))void run({uid,disabled:!disabled,version});
        };
      }catch{
        if(!current())return;
        note.textContent='Confira o estado atual antes de alterar a participação.';
        button.textContent='Consultar novamente';
        delete button.dataset.enabled;
        button.onclick=()=>run();
      }finally{if(current())button.disabled=false;}
    }
    await run();
  },true);
  return refresh;
}
