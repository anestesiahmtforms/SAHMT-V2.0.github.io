import {SURVEY_ACTIVITIES} from '../communication/obligations.js';
import {activityRuleId} from './functional-activity-ranking.js';
import {readScoreRules, saveScoreRule} from './functional-score-rules.js';
import {scoringSections} from './scoring-sections.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {absenceScoreRoute} from './operational-session-route.js';
import {mountChecklistRules} from './fg-scoring-center.js';
import {requestFgScoring} from './fg-scoring-client.js';
import {mountScheduleRules} from './fj-scoring-center.js';
import {readFjScoring,saveFjScoring} from './fj-scoring-config.js';

export async function mountScoringCenter(body, client, uid, current) {
  const rules = await readScoreRules();
  if (!current()) return;
  body.innerHTML='<nav class="score-menu" aria-label="Temas de pontuação"></nav>'+
    '<dialog class="score-theme-dialog" aria-labelledby="score-theme-title">'+
    '<div class="score-sections"></div><footer><button type="button" class="secondary-button">Voltar à Central de Pontuação</button></footer></dialog>';
  const menu=body.querySelector('.score-menu'),dialog=body.querySelector('.score-theme-dialog');
  const container=dialog.querySelector('.score-sections');
  const rendered = new Set(), inherited = new Map();
  let opener;
  dialog.querySelector('footer button').onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    container.replaceChildren();
    if(current())opener?.focus({preventScroll:true});
  });
  function addSection(title, note) {
    const section = document.createElement('section');
    section.innerHTML = '<h3 id="score-theme-title" tabindex="-1">'+esc(title)+'</h3>'+(note?'<p>'+esc(note)+'</p>':'');
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-haspopup','dialog');
    button.className='score-menu-button';
    button.textContent=title;
    button.onclick=()=>{
      if(!current()||dialog.open)return;
      opener=button;
      container.replaceChildren(section);
      dialog.showModal();
      container.scrollTop=0;
      section.firstElementChild.focus({preventScroll:true});
    };
    menu.append(button);
    return section;
  }
  function row(section,id,module,activity,initial,{parent,save}={}) {
    if (rendered.has(id)) return;
    rendered.add(id);
    const debit = initial < 0;
    const saved = rules.get(id);
    const form = document.createElement('form');
    form.className = 'score-rule-row';
    form.innerHTML = '<label>'+esc(activity)+'<input type="number" step="1" required></label><button class="secondary-button">Salvar</button><small role="status"></small>';
    const input=form.querySelector('input'), button=form.querySelector('button'), status=form.querySelector('small');
    input.min=debit?-1000:id==='management'?1:0;
    input.max=debit?0:1000;
    input.value=(debit?-1:1)*(saved?.points ?? rules.get(parent)?.points ?? Math.abs(initial));
    if(parent&&!saved) inherited.set(id,{parent,input});
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!current()||button.disabled||!form.reportValidity())return;
      input.disabled=button.disabled=true;
      const points=Math.abs(input.valueAsNumber), version=rules.get(id)?.version??0;
      try {
        if(save)await save(points);
        else {
          const data={module:saved?.module??module,activity:saved?.activity??activity,points};
          await saveScoreRule(id,data,uid,version);
          rules.set(id,{...data,version:version+1});
          inherited.delete(id);
          for(const child of inherited.values())if(child.parent===id&&child.input.value===child.input.defaultValue){
            child.input.value=child.input.defaultValue=String(points);
          }
        }
        input.defaultValue=input.value;
        status.textContent='Salvo.';
      } catch(error) {status.textContent=error.message==='RULE_CHANGED'?'A regra mudou. Reabra a central antes de editar.':'Não foi possível salvar.';}
      finally{input.disabled=button.disabled=false;}
    };
    if(/^(TRAINING|SURVEY)(-|$)/.test(id)){
      form.querySelector('label').append(' Valor válido para entregas a partir do salvamento. As anteriores mantêm a pontuação.');
    }
    input.defaultValue=input.value;
    input.oninput=()=>status.textContent='';
    section.append(form);
  }
  const sections=scoringSections.map(({title,note,items,fixedItems,settingsTitle},i)=>{
    const section=addSection((i+1)+'. '+title,i===1?'':note);
    if(i<2){
      for(const [id] of items)rendered.add(id);
      return section;
    }
    if(fixedItems){
      section.insertAdjacentHTML('beforeend','<dl class="score-fixed-rules">'+fixedItems.map(([label,value])=>
        '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>');
    }
    const settings=settingsTitle?document.createElement('details'):section;
    if(settingsTitle){
      settings.className='score-rule-settings';
      settings.innerHTML='<summary>'+esc(settingsTitle)+'</summary>';
      section.append(settings);
    }
    for(const [id,label,value] of items)row(settings,id,title,label,value);
    return section;
  });
  const reviewButton=document.createElement('button');
  reviewButton.type='button';
  reviewButton.className='secondary-button';
  reviewButton.textContent='Revisar ausências da Escala';
  sections[1].append(reviewButton);
  reviewButton.onclick=()=>{if(current())location.hash=absenceScoreRoute;};
  for(const [id,title] of Object.entries(SURVEY_ACTIVITIES))row(sections[3], activityRuleId({kind:'SURVEY',id}), 'Pesquisas obrigatórias', title,1,{parent:'SURVEY'});
  const training=(id,title)=>row(sections[6],id,'Treinamentos obrigatórios',title,1,{parent:'TRAINING'});
  for(const [id,rule] of rules)if(id.startsWith('TRAINING-'))training(id,rule.activity);
  const extra=addSection('Outras regras cadastradas','');
  for(const [id,rule] of rules)if(!rendered.has(id))row(extra,id,rule.module,rule.activity,rule.points);
  extra.insertAdjacentHTML('beforeend','<form class="functional-scoring-form"><label>Módulo<input name="module" required maxlength="100"></label><label>Nova atividade<input name="activity" required maxlength="240"></label><label>Pontos<input name="points" type="number" min="0" max="1000" step="1" required></label><button class="secondary-button">Cadastrar regra</button><small role="status"></small></form>');
  const create=extra.lastElementChild;
  create.onsubmit=async e=>{
    e.preventDefault();
    const b=create.querySelector('button'),msg=create.querySelector('small');
    if(!current()||b.disabled||!create.reportValidity())return;
    const module=create.elements.module.value.trim(),activity=create.elements.activity.value.trim(),points=create.elements.points.valueAsNumber;
    if(!module||!activity)return;
    b.disabled=true;
    try{
      const key=[module,activity].map(v=>v.normalize('NFC').toLocaleLowerCase('pt-BR'));
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(key)));
      const id='custom-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      if(!current())return;
      await saveScoreRule(id,{module,activity,points},uid,0);
      rules.set(id,{module,activity,points,version:1});row(extra,id,module,activity,points);
      create.reset();msg.textContent='Regra cadastrada.';
    }catch{msg.textContent='Confira se a regra já existe e tente novamente.';}finally{b.disabled=false;}
  };
  const feedback=(section,message)=>{const p=document.createElement('p');p.textContent=message;section.append(p);};
  await Promise.all([
    mountChecklistRules(sections[0],uid,rules,current,requestFgScoring),
    mountScheduleRules(sections[1],uid,rules,current,readFjScoring,saveFjScoring),
    (async()=>{try{const catalog=await client.request('ACTIVITY_CATALOG',{kind:'TRAINING'});
      if(current())for(const item of catalog.items)training(activityRuleId(item),item.title);
    }catch{if(current())feedback(sections[6],'Acervo de treinamentos indisponível.');}})()
  ]);
}
