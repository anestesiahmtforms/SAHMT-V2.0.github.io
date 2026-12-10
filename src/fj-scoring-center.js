import {escapeNoticeHtml as esc} from './communication-notice-text.js';

import {isValidDateKey as validDay} from './schedule-date.js';
import {formatDisplayDateTime} from './date-format.js';
import {fjRuleForDay} from './fj-scoring-policy.js';
const displayDay=value=>validDay(value)?value.split('-').reverse().join('/'):value;
const debit=value=>value===0?'0':'−'+value;

export function scheduleRuleOn(day,versions,legacy){
  const chronological=[...versions].sort((a,b)=>a.effectiveDay.localeCompare(b.effectiveDay));
  return fjRuleForDay(chronological,day)??legacy;
}

export function scheduleValidation(config,day,versions,publishing){
  if(![config.delayDebit,config.absenceDebit].every(value=>Number.isInteger(value)&&value>=0&&value<=1000))
    return 'Informe valores inteiros de 0 a 1000.';
  if((config.effectiveDay||publishing)&&!validDay(config.effectiveDay))return 'Informe uma data válida de início da vigência.';
  if(publishing&&(config.effectiveDay<=day||versions.some(rule=>rule.effectiveDay>=config.effectiveDay)))
    return 'Escolha uma data futura posterior à última vigência publicada.';
  if((publishing||config.justification)&&config.justification.trim().length<8||config.justification.length>200)
    return 'Informe uma justificativa de 8 a 200 caracteres.';
  return '';
}

export function schedulePreview(day,multiple,versions,legacy,config){
  if(!validDay(day)||!Number.isInteger(multiple)||multiple<1||multiple>6)throw Error('Informe a data da ocorrência e um múltiplo inteiro de 1 a 6.');
  const published=scheduleRuleOn(day,versions,legacy);
  const useDraft=config.effectiveDay&&day>=config.effectiveDay&&(!published.effectiveDay||config.effectiveDay>=published.effectiveDay);
  const rule=useDraft?config:published;
  return {delay:-(rule.delayDebit*multiple)||0,suggestion:-rule.absenceDebit||0,
    source:useDraft?'Rascunho':rule.version?'Versão '+rule.version:'Configuração anterior à primeira publicação'};
}

export async function mountScheduleRules(section,uid,rules,current,read,save){
  const panel=document.createElement('div');
  const status=document.createElement('p');
  status.setAttribute('role','status');
  section.append(panel,status);
  const legacy={delayDebit:rules.get('delay-debit')?.points??1,absenceDebit:rules.get('absence-debit')?.points??12};
  async function load(){
    status.textContent='Consultando regras da Escala…';
    try{
      const data=await read(uid);
      if(!current())return;
      draw(data);
      status.textContent='';
    }catch{
      if(!current())return;
      panel.innerHTML='<button class="secondary-button" type="button">Consultar novamente</button>';
      panel.firstElementChild.onclick=load;
      status.textContent='Não foi possível consultar as regras da Escala.';
    }
  }
  function draw(data){
    if(!validDay(data.day)||!Number.isInteger(data.revision)||!Array.isArray(data.versions))throw Error('INVALID_RESPONSE');
    const versions=[...data.versions].sort((a,b)=>b.effectiveDay.localeCompare(a.effectiveDay));
    const active=scheduleRuleOn(data.day,versions,legacy);
    const config=data.draft??{...(versions[0]??legacy),effectiveDay:'',justification:''};
    const title=active.version?'Versão '+active.version+' · desde '+displayDay(active.effectiveDay):'Configuração anterior à primeira publicação';
    const values=r=>'Atraso por múltiplo · '+esc(debit(r.delayDebit))+' ponto(s). Ausência em revisão · sugestão de '+esc(debit(r.absenceDebit))+' ponto(s).';
    const history=versions.map(r=>'<h5>Versão '+esc(r.version)+' · '+esc(displayDay(r.effectiveDay))+' · '+
      (r.effectiveDay>data.day?'Agendada':r===active?'Vigente':'Encerrada')+'</h5><p>'+values(r)+'</p><p>Publicada por '+esc(r.publishedBy)+' · '+esc(formatDisplayDateTime(r.publishedAt))+'</p><p>'+esc(r.justification)+'</p>').join('');
    panel.innerHTML='<h4>Regra vigente em '+esc(displayDay(data.day))+'</h4><p>'+esc(title)+'</p><p>'+values(active)+'</p>'+
      '<p>O atraso admite múltiplos de 1 a 6. Na ausência, a Administração confirma um valor de −1000 a 0 com justificativa. Zero encerra a revisão. As demais ocorrências valem zero.</p>'+
      '<p>O dia da ocorrência em São Paulo determina a versão aplicável. Cancelar a ocorrência estorna o débito. Corrigir a data, o múltiplo ou a pessoa ajusta o lançamento. Editar uma ausência reabre a revisão.</p>'+
      '<details><summary>Histórico de publicações</summary>'+(history||'<p>Nenhuma versão publicada.</p>')+'</details>'+
      '<h4>'+(data.draft?'Editar rascunho salvo':'Preparar nova versão')+'</h4><form class="functional-scoring-form" data-rules>'+
      '<label>Valor do débito por múltiplo de atraso<input name="delayDebit" type="number" min="0" max="1000" step="1" required></label>'+
      '<label>Valor sugerido do débito por ausência<input name="absenceDebit" type="number" min="0" max="1000" step="1" required></label>'+
      '<label>Início da vigência em São Paulo<input name="effectiveDay" type="date"></label>'+
      '<label>Justificativa<textarea name="justification" maxlength="200" rows="3"></textarea></label>'+
      '<div><button class="secondary-button" type="submit" value="draft">Salvar rascunho</button> <button type="submit" value="publish">Publicar versão</button></div></form>'+
      '<h4>Simular ocorrência</h4><form data-preview class="functional-scoring-form"><label>Data da ocorrência<input type="date" name="day" required></label>'+
      '<label>Múltiplo de atraso<input name="multiple" type="number" step="1" min="1" max="6" value="1" required></label>'+
      '<button class="secondary-button" type="submit">Simular pontuação</button><output aria-live="polite"></output></form>';
    const form=panel.querySelector('[data-rules]'),preview=panel.querySelector('[data-preview]');
    for(const key of ['delayDebit','absenceDebit','effectiveDay','justification'])form.elements[key].value=config[key]??'';
    preview.elements.day.value=config.effectiveDay||data.day;
    const result=preview.querySelector('output');
    function settings(){
      const f=form.elements;
      return {delayDebit:f.delayDebit.valueAsNumber,absenceDebit:f.absenceDebit.valueAsNumber,
        effectiveDay:f.effectiveDay.value,justification:f.justification.value.trim()};
    }
    form.oninput=preview.oninput=()=>{result.textContent='';status.textContent='';};
    preview.onsubmit=event=>{
      event.preventDefault();
      if(!current()||!form.reportValidity()||!preview.reportValidity())return;
      const candidate=settings();
      const issue=scheduleValidation({...candidate,justification:''},data.day,versions,false);
      if(issue){result.textContent=issue;return;}
      const projected=schedulePreview(preview.elements.day.value,preview.elements.multiple.valueAsNumber,versions,legacy,candidate);
      result.textContent=projected.source+' · atraso: '+projected.delay+' ponto(s). Ausência: '+projected.suggestion+' ponto(s) sugeridos, sujeitos a revisão.';
    };
    let saving=false;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(saving||!current()||!form.reportValidity())return;
      const action=event.submitter?.value??'draft',candidate=settings();
      const issue=scheduleValidation(candidate,data.day,versions,action==='publish');
      if(issue){status.textContent=issue;return;}
      saving=true;
      const controls=Array.from(form.elements);
      controls.forEach(el=>el.disabled=true);
      status.textContent='Aguardando confirmação da Escala…';
      try{
        const updated=await save(uid,action,data.revision,candidate);
        if(!current())return;
        draw(updated);
        status.textContent=action==='draft'?'Rascunho salvo.':'Publicação confirmada pela Escala.';
      }catch(error){
        if(current()){
          status.textContent=/CONFLICT/.test(error?.code??error?.message)?'A versão mudou. Recarregue antes de editar.':'A Escala não confirmou a operação. Consulte a versão salva.';
          const reload=document.createElement('button');
          reload.type='button';reload.className='secondary-button';reload.textContent='Recarregar versão salva';reload.onclick=load;
          status.append(' ',reload);
        }
      }finally{saving=false;controls.forEach(el=>el.disabled=false);}
    };
  }
  await load();
}
