import {mountFgScoringIncident} from './fg-scoring-incident.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';

const amounts=['ownCredit','substituteCredit','debit'];
const labels={ownCredit:'Crédito do escalado',substituteCredit:'Crédito do substituto efetivo',debit:'Débito único do escalado'};
const dateValid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const dateLabel=value=>dateValid(value)?value.split('-').reverse().join('/'):value;

export function checklistRulesModel({day,versions,draft},legacy){
  if(!dateValid(day)||!Array.isArray(versions))throw Error('INVALID_RESPONSE');
  const ordered=[...versions].sort((a,b)=>b.effectiveDay.localeCompare(a.effectiveDay)||b.version-a.version);
  const initial={ownCredit:legacy.get('check-credit')?.points??1,substituteCredit:legacy.get('check-credit')?.points??1,
    debit:legacy.get('check-debit')?.points??1,ownCutoff:'11:00:00',closeTime:'23:59',exemptWeekends:true,exemptNational:true,extraHolidays:['08-15','12-08']};
  const active=ordered.find(rule=>rule.effectiveDay<=day)??initial;
  const editor=draft??{...(ordered[0]??active),effectiveDay:'',justification:''};
  return {active,editor,ordered};
}

export function validateChecklistConfig(config,day,publishing){
  if(amounts.some(key=>!Number.isInteger(config[key])||config[key]<0||config[key]>1000))return 'Informe valores inteiros de 0 a 1000.';
  if(!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(config.ownCutoff)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.closeTime)||config.ownCutoff>=config.closeTime+':59')return 'Confira os horários. O limite do escalado deve ser anterior ao fechamento.';
  if(config.extraHolidays.length>40||config.extraHolidays.some(v=>!dateValid('2000-'+v))||new Set(config.extraHolidays).size!==config.extraHolidays.length)return 'Informe até 40 datas locais válidas no formato MM-DD, sem repetições.';
  if((publishing||config.effectiveDay)&&(!dateValid(config.effectiveDay)||(publishing&&config.effectiveDay<=day)))return 'Escolha uma data futura para iniciar a vigência em São Paulo.';
  if((publishing||config.justification)&&config.justification.trim().length<8||config.justification.length>200)return 'Informe uma justificativa de 8 a 200 caracteres.';
  return '';
}

function ruleDetails(rule){
  const holidays=rule.extraHolidays.map(value=>value.split('-').reverse().join('/'));
  const exemptions=[...(rule.exemptWeekends?['fins de semana']:[]),...(rule.exemptNational?['feriados nacionais']:[]),...holidays];
  return '<ul><li>Escalado até '+esc(rule.ownCutoff)+' inclusive · +'+esc(rule.ownCredit)+'</li><li>Substituto efetivo autorizado · +'+esc(rule.substituteCredit)+
    '</li><li>Débito único do escalado por substituição, atraso ou ausência confirmados · −'+esc(rule.debit)+'</li><li>Fechamento · até o fim do minuto '+esc(rule.closeTime)+
    '</li><li>Dias isentos · '+esc(exemptions.join(', ')||'nenhum')+'</li></ul>';
}

const ruleErrors={
  FG_RULE_CONFLICT:'A versão salva mudou. Recarregue as regras antes de editar.',
  FG_RULE_INVALID:'A configuração foi recusada. Confira os valores, horários, calendário e justificativa.',
  FG_RULE_DATE:'A data de vigência deve ser futura e posterior à última versão publicada.',
  FG_RULE_UNAVAILABLE:'O serviço de Checklist está indisponível.',
  FG_NOT_ACTIVE:'O serviço de pontuação do Checklist está desativado.',
  CONTROLE_PASTA_DESATIVADA:'A pasta Desempenho do Checklist está desativada.'
};

export async function mountChecklistRules(section,uid,legacy,current,request){
  const panel=document.createElement('div');
  section.append(panel);
  const status=document.createElement('p');
  status.setAttribute('role','status');
  section.append(status);
  async function previousPage(data){
    const cursor=data.nextBefore;
    const reply=await request(uid,'rules-read',{before:cursor});
    const page=reply.data;
    if(!Array.isArray(page?.versions)||page.revision!==data.revision||page.nextBefore&&page.nextBefore>=cursor)throw Error('FG_RULE_CONFLICT');
    return {...data,versions:[...data.versions,...page.versions],nextBefore:page.nextBefore};
  }
  async function show(response){
    let data=response.data;
    while(current()&&data.nextBefore&&!data.versions.some(r=>r.effectiveDay<=data.day))data=await previousPage(data);
    if(current())draw(data);
  }
  async function load(){
    status.textContent='Consultando as regras do Checklist…';
    try{
      const response=await request(uid,'rules-read',{});
      if(!current())return;
      await show(response);
      status.textContent='';
    }catch{
      if(!current())return;
      status.textContent='Não foi possível consultar as regras do Checklist.';
      panel.innerHTML='<button type="button" class="secondary-button">Tentar novamente</button>';
      panel.firstElementChild.onclick=load;
    }
  }
  let incidentDate;
  function draw(data){
    if(!incidentDate){
      const controls=document.createElement('div');
      controls.innerHTML='<h4>Ausência ou atraso do Checklist</h4><label>Data do Checklist<input type="date" required></label><div data-incident-controls></div>';
      section.append(controls);
      incidentDate=controls.querySelector('input');
      incidentDate.value=data.day;
      const host=controls.querySelector('[data-incident-controls]');
      let revision=0;
      function selectDay(){
        const selection=++revision;
        host.replaceChildren();
        if(!incidentDate.validity.valid)return;
        mountFgScoringIncident(host,uid,incidentDate.value,request,()=>current()&&selection===revision,data.demandPeriods);
      }
      incidentDate.max=data.day;
      incidentDate.addEventListener('input',selectDay);
      selectDay();
    }
    const {active,ordered,editor}=checklistRulesModel(data,legacy);
    const field=(key,label,type,attrs='')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" '+attrs+'></label>';
    const historyItem=r=>'<h5>Versão '+esc(r.version)+' · '+esc(dateLabel(r.effectiveDay))+' · '+(r.effectiveDay>data.day?'Agendada':r.version===active.version?'Vigente':'Encerrada')+'</h5>'+ruleDetails(r)+'<p>Publicada por '+esc(r.publishedBy)+' · '+esc(r.publishedAt)+'</p><p>'+esc(r.justification)+'</p>';
    panel.innerHTML='<h4>Regras vigentes em '+esc(dateLabel(data.day))+'</h4><p>'+esc(active.version?'Versão '+active.version+' · desde '+dateLabel(active.effectiveDay):'Configuração anterior à primeira vigência publicada')+'</p>'+
      ruleDetails(active)+'<p>A primeira conferência válida do dia determina a apuração. O escalado que confere após seu limite e até o fechamento recebe de volta o débito por atraso já lançado. Sem esse débito, a conferência tardia vale zero. Assinatura por outro grupo autorizado vale zero. Pendências de identidade ou escala exigem revisão.</p>'+
      '<details><summary>Histórico de publicações</summary><div data-history>'+ordered.map(historyItem).join('')+'</div>'+(data.nextBefore?'<button type="button" class="secondary-button" data-previous>Carregar versões anteriores</button>':'')+'</details>'+
      '<h4>'+(data.draft?'Editar rascunho salvo':'Preparar nova versão')+'</h4><form class="functional-scoring-form">'+
      amounts.map(k=>field(k,labels[k],'number','min="0" max="1000" step="1" required')).join('')+
      field('ownCutoff','Horário limite do escalado (São Paulo)','time','step="1" required')+
      field('closeTime','Último minuto para conferência (São Paulo)','time','required')+
      '<fieldset><legend>Isenções do calendário</legend>'+field('exemptWeekends','Fins de semana','checkbox')+field('exemptNational','Feriados nacionais','checkbox')+
      field('extraHolidays','Datas locais (MM-DD, separadas por vírgulas)','text')+'</fieldset>'+
      field('effectiveDay','Início da vigência em São Paulo','date')+'<label>Justificativa<textarea name="justification" maxlength="200" rows="3"></textarea></label>'+
      '<div><button type="submit" name="action" value="rules-draft" class="secondary-button">Salvar rascunho</button> <button type="submit" name="action" value="rules-preview" class="secondary-button">Simular regras</button> <button type="submit" name="action" value="rules-publish">Publicar versão</button></div></form><div data-examples aria-live="polite"></div>';
    const form=panel.querySelector('form'),fields=form.elements;
    const previous=panel.querySelector('[data-previous]');
    if(previous)previous.onclick=async()=>{
      if(previous.disabled||!current())return;
      previous.disabled=true;
      try{
        const count=data.versions.length;
        const next=await previousPage(data);
        if(!current()||!panel.contains(previous))return;
        data=next;
        panel.querySelector('[data-history]').insertAdjacentHTML('beforeend',data.versions.slice(count).map(historyItem).join(''));
        if(!data.nextBefore)previous.remove();
      }catch{if(current())status.textContent='Não foi possível carregar as versões anteriores. Reabra a Central para atualizar o histórico.';}
      finally{previous.disabled=false;}
    };
    for(const k of [...amounts,'ownCutoff','closeTime','effectiveDay','justification'])fields[k].value=editor[k];
    for(const k of ['exemptWeekends','exemptNational'])fields[k].checked=editor[k];
    fields.extraHolidays.value=editor.extraHolidays.join(', ');
    const examples=panel.querySelector('[data-examples]');
    form.oninput=()=>{examples.replaceChildren();status.textContent='';};
    let busy=false;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!current()||busy||!form.reportValidity())return;
      const action=event.submitter?.value??'rules-draft';
      const config=Object.fromEntries(amounts.map(k=>[k,fields[k].valueAsNumber]));
      Object.assign(config,{ownCutoff:fields.ownCutoff.value,closeTime:fields.closeTime.value,
        effectiveDay:fields.effectiveDay.value,justification:fields.justification.value.trim(),
        exemptWeekends:fields.exemptWeekends.checked,exemptNational:fields.exemptNational.checked,
        extraHolidays:fields.extraHolidays.value.trim()?fields.extraHolidays.value.split(',').map(v=>v.trim()):[]});
      if(config.ownCutoff.length===5)config.ownCutoff+=':00';
      const issue=validateChecklistConfig(config,data.day,action==='rules-publish');
      if(issue){status.textContent=issue;return;}
      busy=true;
      const controls=Array.from(form.elements).filter(el=>el.tagName!=='FIELDSET');
      controls.forEach(el=>el.disabled=true);
      status.textContent='Aguardando confirmação do serviço de Checklist…';
      try{
        const payload=action==='rules-preview'?config:{revision:data.revision,...config};
        const response=await request(uid,action,payload);
        if(!current())return;
        if(action==='rules-preview'){
          if(!Array.isArray(response.data?.examples))throw Error('INVALID_RESPONSE');
          examples.innerHTML='<h5>Simulação</h5><ul>'+response.data.examples.map(e=>'<li>'+esc(e.label)+' · '+esc(e.points)+' ponto(s)</li>').join('')+'</ul>';
          status.textContent='Simulação concluída.';
        }else{
          await show(response);
          status.textContent=action==='rules-draft'?'Rascunho salvo.':'Publicação confirmada pelo serviço de Checklist.';
        }
      }catch(error){
        if(current()){
          status.textContent=ruleErrors[error.code]??ruleErrors[error.message]??'O serviço de Checklist não confirmou a operação. Confira suas permissões, a vigência e a versão atual.';
          const refresh=document.createElement('button');
          refresh.type='button';refresh.className='secondary-button';refresh.textContent='Recarregar versão salva';refresh.onclick=load;
          status.append(' ',refresh);
        }
      }finally{busy=false;controls.forEach(el=>el.disabled=false);}
    };
  }
  await load();
}
