import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {checklistDemandPeriod} from './checklist-calendar.js';

const outcomes={
 DEBIT_RECORDED:'Débito lançado.',ZERO:'Registro confirmado com valor zero.',EXEMPT:'Registro confirmado em dia isento.',
 CORRECTED:'Registro corrigido.',PENDING_REVIEW:'Pontuação pendente de revisão.',ALREADY_SETTLED:'Conferência já validada. Registro sem débito.'
};
const reviewReasons={SIGNATURE_PENDING:'Há uma conferência aguardando validação.',SCHEDULE_UNAVAILABLE:'A escala ainda não identifica um único responsável.',
 SCHEDULE_CHANGED:'O responsável da escala diverge do registro anterior.',EXISTING_DEBIT:'Já existe um débito que requer conferência.'};
const kinds={LATE:'Atraso',ABSENCE:'Ausência'};
const feedback={FG_INCIDENT_ALREADY_SIGNED:'Já existe uma conferência validada para este dia.',
 FG_INCIDENT_OUTSIDE_WINDOW:'O horário do registro mudou. Atualize a situação do dia.',
 FG_INCIDENT_ALREADY_EXISTS:'Já existe um registro para este dia. Atualize para consultá-lo.',
 FG_INCIDENT_LEDGER_REVIEW:'O lançamento original exige revisão antes da correção.',
 FG_INCIDENT_RULE_UNAVAILABLE:'A regra vigente ainda não pôde ser confirmada.'};

export function incidentFormHtml({available,allowedKinds=[],incident,name,alreadySigned}){
 if(!available&&!incident)return '<p>A regra da Central ainda não vigora nesta data.</p>';
 const html=['<p>Escalado: <strong>'+esc(incident?.name||name||'Aguardando identificação')+'</strong></p>'];
 if(incident){
  html.push('<p>'+esc(kinds[incident.kind])+' · '+esc(outcomes[incident.outcome]||'Aguardando apuração.')+'</p>',
   '<p>Justificativa: '+esc(incident.reason)+'</p>');
  if(incident.reviewReason)html.push('<p>'+esc(reviewReasons[incident.reviewReason]||'Verificação administrativa necessária.')+'</p>');
  if(incident.status==='CORRECTED')return html.join('')+'<p>Motivo da correção: '+esc(incident.correctionReason)+'</p>';
 }else if(!allowedKinds.length)return html.join('')+(alreadySigned?'<p>A conferência deste dia já foi validada.</p>':'<p>O prazo do escalado ainda está aberto.</p>');
 html.push('<form><div class="form-grid">');
 if(!incident)html.push('<label>Tipo de registro<select name="kind">'+allowedKinds.filter(k=>kinds[k]).map(k=>'<option value="'+k+'">'+kinds[k]+'</option>').join('')+'</select></label>');
 html.push('<label>'+ (incident?'Justificativa da correção':'Justificativa do registro')+
  '<textarea name="reason" required minlength="8" maxlength="500"></textarea></label></div><button class="primary-button" type="submit">'+
  (incident?'Confirmar correção':'Confirmar registro')+'</button></form>');
 return html.join('');
}

export function mountFgScoringIncident(host,uid,day,request,current,periods=[]){
 if(checklistDemandPeriod(day,periods)){
  host.textContent='Checklist por demanda · Dia sem pontuação ou penalidade por atraso ou ausência.';
  return;
 }
 host.innerHTML='<button type="button" class="secondary-button" data-incident-open>Registrar ausência ou atraso</button>'+
  '<div data-incident-content></div><p role="status" data-incident-status></p>';
 const open=host.querySelector('[data-incident-open]'),body=host.querySelector('[data-incident-content]'),status=host.querySelector('[data-incident-status]');
 let busy=false;
 async function run(action,data){
  if(busy||!current())return;
  busy=true;open.disabled=true;
  const submit=body.querySelector('button[type="submit"]');
  if(submit)submit.disabled=true;
  status.textContent=action==='incident-read'?'Consultando o registro…':'Validando o registro…';
  try{
   const {data:result}=await request(uid,action,{day,...data});
   if(!current())return;
   if(result.onDemand){host.textContent='Checklist por demanda · Dia sem pontuação ou penalidade por atraso ou ausência.';return;}
   body.innerHTML=incidentFormHtml(result);
   status.textContent='';
   open.textContent='Atualizar registro de ausência ou atraso';
   const form=body.querySelector('form');
   form?.addEventListener('submit',event=>{
    event.preventDefault();
    const reason=form.elements.reason.value.trim();
    if(reason.length<8){status.textContent='Informe uma justificativa com pelo menos oito caracteres.';return;}
    if(result.incident)void run('incident-correct',{reason});
    else void run('incident-record',{kind:form.elements.kind.value,reason});
   });
  }catch(error){
   if(current())status.textContent=error.status===403?'Acesso administrativo indisponível.':
    feedback[error.code]||'Não foi possível confirmar a operação. Atualize o registro para consultar a situação do dia.';
  }finally{
   busy=false;
   if(current()){open.disabled=false;if(submit)submit.disabled=false;}
  }
 }
 open.onclick=()=>void run('incident-read',{});
}
