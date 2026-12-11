import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {scoringModuleLinks} from './scoring-activity-links.js';

const groups={team:'Efetivos',resident:'Residentes',substitute:'Substitutos'};

export function mountAdministrativeAdjustment(host,{loadPeople,save,actorUid,isCurrent}){
  host.innerHTML='<form class="functional-scoring-form"><label>Integrante<select name="member" required disabled>'+
    '<option value="">Selecione um integrante</option></select></label>'+
    '<label>Tema pontuado<select name="theme" required><option value="">Selecione o tema</option>'+
    Object.keys(scoringModuleLinks).map(theme=>'<option>'+esc(theme)+'</option>').join('')+'</select></label>'+
    '<label>Ajuste em pontos<input name="points" type="number" min="-1000" max="1000" step="0.01" required></label>'+
    '<small>Informe um valor positivo para crédito ou negativo para débito.</small>'+
    '<label>Justificativa que aparecerá no extrato<textarea name="reason" minlength="8" maxlength="140" required></textarea></label>'+
    '<button type="submit" class="primary-button" disabled>Lançar ajuste</button><p role="status">Carregando integrantes…</p></form>';
  const form=host.querySelector('form'),status=form.querySelector('[role="status"]');
  const {member,theme,points,reason}=form.elements;
  const submit=form.querySelector('button');
  let loaded=false,loading=false,pending=null;
  async function load(){
    if(loaded||loading)return;
    loading=true;
    status.textContent='Carregando integrantes…';
    try{
      const roster=await loadPeople();
      if(!isCurrent())return;
      for(const [group,label] of Object.entries(groups)){
        const people=roster.filter(person=>person.group===group)
          .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
        if(!people.length)continue;
        const options=host.ownerDocument.createElement('optgroup');
        options.label=label;
        for(const person of people)options.append(new Option(person.name,person.uid));
        member.append(options);
      }
      loaded=true;
      member.disabled=submit.disabled=member.options.length<=1;
      status.textContent=member.disabled?'Nenhum integrante com vínculo ativo disponível.':'';
    }catch{
      if(isCurrent())status.textContent='Não foi possível carregar os integrantes. Feche e reabra o cartão para tentar novamente.';
    }finally{loading=false;}
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!isCurrent()||submit.disabled||!form.reportValidity())return;
    const payload={uid:member.value,theme:theme.value,points:points.valueAsNumber,reason:reason.value.trim()};
    if(!payload.points||payload.reason.length<8){
      status.textContent='Informe um valor diferente de zero e uma justificativa com pelo menos 8 caracteres.';
      return;
    }
    if(pending&&pending.payload!==JSON.stringify(payload)){
      status.textContent='Confira o lançamento anterior antes de alterar os dados. Tente novamente com os dados originais.';
      return;
    }
    pending??={payload:JSON.stringify(payload),id:crypto.randomUUID()};
    const controls=[member,theme,points,reason,submit];
    for(const control of controls)control.disabled=true;
    status.textContent='Registrando ajuste…';
    try{
      await save({...payload,actorUid,requestId:pending.id},isCurrent);
      pending=null;
      if(!isCurrent())return;
      form.reset();
      status.textContent='Ajuste lançado. O saldo do ranking foi atualizado e o registro está em Atividades Pontuadas.';
    }catch(error){
      if(error.code==='permission-denied'||error.message==='FK_ADJUSTMENT_INVALID')pending=null;
      if(isCurrent())status.textContent=error.code==='permission-denied'
        ?'O ajuste não foi autorizado. Verifique sua sessão administrativa e a presença do integrante no ranking.'
        :'Não foi possível confirmar o lançamento. Tente novamente com os mesmos dados.';
    }finally{
      if(isCurrent())for(const control of controls)control.disabled=false;
    }
  };
  return load;
}
