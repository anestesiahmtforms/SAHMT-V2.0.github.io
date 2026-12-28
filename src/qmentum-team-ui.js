import {escapeQ as e} from './qmentum-charts.js';
import {percent} from './qmentum-engine.js';
import {resolveTeamBallots,TEAM_ITEMS,TEAM_TEMPLATE_PROMPT,validateTeamTemplate} from './qmentum-team-analysis.js';
import {currentAnalysisReference,analysisReferenceTargetLabel} from './qmentum-analysis-reference.js';
import {indicatorAnalysisReading} from './qmentum-analysis-reading.js';

const items={
 problem:'3- Identificação do Problema',
 cause:'4- Identificação das Causas',
 priority:'5- Priorização das Causas',
 action:'6- Plano de ação'
};
const btn=(command,label)=>`<button type="button" class="secondary-button" data-team-command="${command}">${label}</button>`;
const itemSection=(name,content)=>`<section><h4>${name}</h4>${content}</section>`;
const number=(votes)=>`${votes} ${votes===1?'voto':'votos'}`;
const referenceDescription=reference=>`${e(analysisReferenceTargetLabel(reference))}<br><small>${e(reference.shortLabel||reference.originLabel||'Referência registrada')}${reference.adoptedOn?` · adotada em ${e(reference.adoptedOn.split('-').reverse().join('/'))}`:''}${reference.referenceVersion?` · versão ${e(reference.referenceVersion)}`:''}</small>`;
const header=(name,meta)=>{
 const current=currentAnalysisReference(meta.indicatorId),recorded=meta.reference;
 const same=recorded&&current&&['target','targetInclusive','direction','origin','referenceVersion','adoptedOn'].every(key=>recorded[key]===current[key]);
 const historical=recorded?referenceDescription(recorded):meta.target==null?'Sem meta registrada na análise histórica':`${percent(meta.target)} (registro histórico; comparador não registrado)`;
 return `<dl class="qm-team-meta">
 <dt>Indicador</dt><dd>${e(name)}</dd>
 ${current?`<dt>Meta de referência atual${same?' e usada nesta análise':''}</dt><dd>${referenceDescription(current)}</dd>`:''}
 ${same?'':`<dt>Meta registrada nesta análise</dt><dd>${historical}</dd>`}
 <dt>Período analisado</dt><dd>${meta.quarter}º TRIMESTRE ${meta.year}</dd>
 <dt>Equipe de análise</dt><dd>Serviço de anestesiologia Hospital Madre Teresa - SAHMT</dd></dl>`;
};
const paragraphs=analysis=>itemSection('1- Análise do item',`<p>${e(analysis.analysis)}</p>`)+
 itemSection('2- Verificação de eficácia das ações implantadas',`<p>${e(analysis.effectiveness)}</p>`);
// Complement the original, already published analytical text. Do not rewrite it.
const analysisReading=indicatorId=>{
 const reading=indicatorAnalysisReading(indicatorId);
 return reading.length?itemSection('Evidências para a Fase I',
  reading.map(({title,text})=>`<p><strong>${e(title)}:</strong> ${e(text)}</p>`).join('')):'';
};
const actionForm=(action={},phaseTwo=false)=>`<label class="qm-field">Prazo para execução<input type="date" data-team-deadline value="${e(action.deadline||'')}" required></label>
 <label class="qm-field">${phaseTwo?'Resultado e evidência da ação':'Tratativas realizadas'}<textarea maxlength="2000" rows="${phaseTwo?5:4}" data-team-treatments${phaseTwo?' placeholder="Descreva o resultado observado e a evidência que o comprova."':''} required>${e(action.treatments||'')}</textarea></label>`;
const rosterCorrection=(outstanding,counts)=>{
 const caption=({TIE:'Empate',INCOMPATIBLE:'Escolhas incompatíveis',NO_VOTES:'Nenhuma resposta para este item'})[outstanding.reason];
 if(!outstanding.alternatives.length)return itemSection(items[outstanding.item],`<p>${caption}</p>`);
 return itemSection(items[outstanding.item],`<label class="qm-field">${caption}<select data-team-choice required>
 <option value="">Selecione uma alternativa</option>
 ${outstanding.alternatives.map(option=>`<option value="${option.id}">${e(option.text)} · ${number(counts[outstanding.item][option.id])}</option>`).join('')}</select></label>
 <label class="qm-field">Justificativa<textarea data-team-justification maxlength="1000" required></textarea></label>
 ${btn('RESOLVE','CONFIRMAR ESCOLHA')}`);
};
const showChoices=choices=>TEAM_ITEMS.filter(item=>choices[item]).map(item=>{
 const option=choices[item];
 return itemSection(items[item],`<p>${e(option.text)} · ${number(option.votes)}</p>`);
}).join('');
const teamForm=analysis=>TEAM_ITEMS.map((item,index)=>`<fieldset data-team-item="${item}">
 <legend>${items[item]}</legend>
 ${analysis[item].map(option=>`<label><input type="radio" name="${item}" value="${option.id}" ${index===0?'required':''}>${e(option.text)}</label>`).join('')}
 </fieldset>`).join('')+btn('VOTE','ENVIAR');

export function teamAnalysisView({view, name, summary, receipt, management, admin, manager, corrections={}}){
 if(!summary)return view==='team'
  ? (admin?btn('GENERATE','MONTAR ANÁLISE')+`<details class="qm-team-template"><summary>USAR MODELO EXTERNO</summary>
      <label class="qm-field">Prompt com dados fictícios<textarea data-team-prompt rows="7" readonly>${e(TEAM_TEMPLATE_PROMPT)}</textarea></label>
      <button type="button" class="secondary-button" data-team-copy>COPIAR PROMPT</button>
      <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir serviço externo</a>
      <label class="qm-field">Resposta externa em JSON<textarea data-team-template rows="4" required></textarea></label>
      ${btn('IMPORT_TEMPLATE','CARREGAR MODELO')}
      <div data-team-template-preview hidden></div>
      <button type="button" class="secondary-button" data-team-confirm-template hidden>MONTAR COM O MODELO</button>
      </details>`:'<p>Sem análise da equipe para este trimestre.</p>')
  : '<p>Sem resultado final para este trimestre.</p>';
 const {phase,analysis,meta,result}=summary;
 if(view==='team'){
  const initial=header(name,meta)+paragraphs(analysis)+analysisReading(meta.indicatorId);
  if(phase==='VOTING'){
   const ballot=receipt?.voted?'<p>Resposta enviada.</p>':teamForm(analysis);
   return initial+ballot+(admin?btn('CLOSE_VOTE','FINALIZAR ANÁLISE'):'');
  }
  if(phase==='TALLY'&&admin){
   const counts=management?.counts;
   if(!counts)return initial;
   const {choices,pending}=resolveTeamBallots(analysis,counts,corrections);
   const outstanding=pending[0];
   return initial+showChoices(choices)+(outstanding?rosterCorrection(outstanding,counts)+btn('REOPEN_VOTE','REABRIR VOTAÇÃO'):
    (choices.action?actionForm():'')+btn('CONFIRM_TALLY','REGISTRAR RESULTADO'));
  }
  return initial+'<p>Votação encerrada.</p>';
 }
 const output=result||management?.result;
 if(!output)return '<p>A ação prioritária estará disponível após a consolidação da Fase 1.</p>';
 // Present the action already recorded in the consolidated result, without
 // recalculating, replacing or suggesting any alternative.
 const selected=output.choices?.action;
 const details=`<details class="qm-phase2-history"><summary>Consultar análise consolidada da Fase 1</summary>
 ${header(name,meta)}${paragraphs(output)}${showChoices({...output.choices,action:null})}</details>`;
 const focus=selected?`<section class="qm-phase2-action" aria-label="Ação preconizada">
  <h4>Ação preconizada — atenção especial da equipe</h4>
  <p>${e(selected.text)}</p>
  ${Number.isSafeInteger(selected.votes)&&selected.votes>=0?`<small>Prevalência registrada: ${number(selected.votes)}</small>`:''}
 </section>`:itemSection('Ação preconizada','<p>Não há ação preconizada no resultado consolidado da Fase 1.</p>');
 const context=`<div class="qm-phase2-context"><strong>${e(name)}</strong><small>${e(meta.quarter)}º TRIMESTRE ${e(meta.year)}</small></div>`;
 const initial=context+focus+details;
 if(phase==='ACTION_PENDING'&&(admin||manager)){
  return `<div class="qm-phase2-content">${initial}
   ${selected?actionForm(output.action||{},true):''}
   <button type="button" class="primary-button qm-phase2-release" data-team-command="OPEN_ACK">LIBERAR CIÊNCIA PARA A EQUIPE</button></div>`;
 }
 const action=output.action;
 const record=action?`<dl class="qm-team-meta"><dt>Prazo para execução</dt><dd>${e(action.deadline.split('-').reverse().join('/'))}</dd>
 <dt>Resultado e evidência da ação</dt><dd class="qm-phase2-evidence">${e(action.treatments)}</dd></dl>`:'';
 return `<div class="qm-phase2-content">${initial}${record}
  ${receipt?.acknowledged?'<p>Ciência registrada.</p>':phase==='ACK_OPEN'?btn('ACK','DAR CIÊNCIA'):''}
  ${phase==='ACK_OPEN'&&(admin||manager)?btn('CLOSE_ACK','ENCERRAR CIÊNCIA'):''}</div>`;
}

export function bindTeamAnalysis({modal,summary,onCommand}){
 const input=selector=>modal.querySelector(selector);
 const ballot=()=>Object.fromEntries([...modal.querySelectorAll('fieldset:not([hidden]) input:checked')]
  .map(node=>[node.name,node.value]));
 const update=()=>{
  const selected=summary?.analysis.problem.find(option=>option.id===input('input[name="problem"]:checked')?.value);
  for(const item of TEAM_ITEMS.slice(1)){
   const group=input(`[data-team-item="${item}"]`);
   if(!group)continue;
   group.hidden=selected?.kind==='NO_PROBLEM';
   group.querySelector('input').required=!group.hidden;
  }
 };
 modal.querySelectorAll('input[name="problem"]').forEach(node=>node.addEventListener('change',update));
 const copy=input('[data-team-copy]');
 if(copy)copy.onclick=async()=>{
  const field=input('[data-team-prompt]');
  try{await navigator.clipboard.writeText(field.value);copy.textContent='PROMPT COPIADO';}
  catch{field.focus();field.select();}
 };
 const templateField=input('[data-team-template]');
 const preview=input('[data-team-template-preview]');
 const confirm=input('[data-team-confirm-template]');
 if(templateField)templateField.oninput=()=>{
  templateField.setCustomValidity('');
  preview.hidden=true;
  confirm.hidden=true;
 };
 modal.querySelectorAll('[data-team-command]').forEach(node=>node.onclick=()=>{
  const command=node.dataset.teamCommand;
  if(command==='IMPORT_TEMPLATE'){
   const field=input('[data-team-template]');
   try{
    const value=field.value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1');
    const template=validateTeamTemplate(JSON.parse(value));
    preview.innerHTML=['cause','priority','action'].map(item=>itemSection(items[item],
     `<ol>${template[item].map(text=>`<li>${e(text)}</li>`).join('')}</ol>`)).join('');
    preview.hidden=false;
    confirm.hidden=false;
    confirm.onclick=()=>onCommand('GENERATE',{template});
    confirm.focus();
   }catch(_){field.setCustomValidity('Cole uma resposta JSON no formato do prompt.');field.reportValidity();}
   return;
  }
  const fields=command==='VOTE'?'fieldset:not([hidden]) input':
   command==='RESOLVE'?'[data-team-choice],[data-team-justification]':
   ['CONFIRM_TALLY','OPEN_ACK'].includes(command)?'[data-team-deadline],[data-team-treatments]':null;
  if(fields&&[...modal.querySelectorAll(fields)].some(field=>!field.reportValidity()))return;
  const payload={};
  if(command==='VOTE')payload.ballot=ballot();
  if(command==='RESOLVE')Object.assign(payload,{id:input('[data-team-choice]').value,justification:input('[data-team-justification]').value});
  if(['CONFIRM_TALLY','OPEN_ACK'].includes(command)){
   payload.action=input('[data-team-deadline]')?{deadline:input('[data-team-deadline]').value,
    treatments:input('[data-team-treatments]').value}:null;
  }
  onCommand(command,payload);
 });
 update();
}
