import {mountAdministrativeAdjustment} from './functional-adjustment-form.js';
import {SURVEY_ACTIVITIES} from '../communication/obligations.js';
import {activityRuleId,bindScoringActivity,scoreActivityCard,scoringModuleLinks} from './scoring-activity-links.js';
import {readScoreRules, saveScoreRule} from './functional-score-rules.js';
import {scoringSections} from './scoring-sections.js';
import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {absenceScoreRoute} from './operational-session-route.js';
import {mountChecklistRules} from './fg-scoring-center.js';
import {requestFgScoring} from './fg-scoring-client.js';
import {mountScheduleRules} from './fj-scoring-center.js';
import {readFjScoring,saveFjScoring} from './fj-scoring-config.js';

export async function mountScoringCenter(body, client, uid, current, {adjustment,openAdjustment=false}={}) {
  const rules = await readScoreRules(uid);
  if (!current()) return;
  body.innerHTML='<nav class="score-menu" aria-label="Temas de pontuação"></nav>'+
    '<dialog class="score-theme-dialog" aria-labelledby="score-theme-title">'+
    '<div class="score-sections"></div><footer><button type="button" class="secondary-button">Voltar à Central de Pontuação</button></footer></dialog>';
  const menu=body.querySelector('.score-menu'),dialog=body.querySelector('.score-theme-dialog');
  const container=dialog.querySelector('.score-sections');
  const rendered = new Set(), inherited = new Map();
  // Reuse the single rules snapshot. FG and FJ have independent versioned stores.
  const coverage=document.createElement('details');
  coverage.className='score-coverage';
  menu.before(coverage);
  const savedHere=new Set();
  function updateCoverage(){
    const required=scoringSections.flatMap(({items,title},index)=>items
      .filter(([, ,initial])=>initial===null)
      .map(([id,label])=>({id,label,theme:(index+1)+'. '+title})));
    const pending=[];
    for(const {id,label,theme} of required){
      const rule=rules.get(id);
      const valid=Number.isInteger(rule?.points)&&rule.points>=(id.startsWith('fi-')||id.startsWith('satisfaction-')&&id.endsWith('-ack')?1:0)&&rule.points<=1000&&
        Number.isSafeInteger(rule.version)&&rule.version>0&&
        (savedHere.has(id)||Array.isArray(rule.revisions)||(['TRAINING','SURVEY'].includes(id)&&rule.revisions===undefined));
      if(!valid)pending.push('<li><strong>'+esc(theme)+'</strong> · '+esc(label)+(rule?' — revisar cadastro':' — falta cadastrar')+'</li>');
    }
    coverage.innerHTML='<summary>Regras da FK · '+(required.length-pending.length)+' de '+required.length+' cadastradas</summary>'+
      '<p>A contagem inclui as regras gerais de convocação. Checklist e Escala têm controle próprio. O cadastro não ativa a migração.</p>'+
      (pending.length?'<ul>'+pending.join('')+'</ul>':'<p>Confira as versões, a vigência e os saldos antes da ativação.</p>');
  }
  updateCoverage();
  let opener;
  dialog.querySelector('footer button').onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    container.replaceChildren();
    if(current())opener?.focus({preventScroll:true});
  });
  function addSection(title, note, onOpen) {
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
      onOpen?.();
    };
    menu.append(button);
    return section;
  }
  function row(section,id,module,activity,initial,{parent,save,binding}={}) {
    if (rendered.has(id)) return;
    rendered.add(id);
    const debit = initial < 0 || id==='obligation-late' || id==='obligation-monthly';
    const saved = rules.get(id);
    const form = document.createElement('form');
    form.className = 'score-rule-row';
    form.innerHTML = '<label>'+esc(activity)+'<input type="number" step="1" required></label><button class="secondary-button">Salvar</button><small role="status"></small>';
    const input=form.querySelector('input'), button=form.querySelector('button'), status=form.querySelector('small');
    input.min=debit?-1000:['satisfaction-result-ack','satisfaction-actions-ack','fi-quiz-bonus','fi-action-minimum','fi-task-minimum','fi-occurrence-ack','fi-indicator-ack'].includes(id)?1:0;
    input.max=debit?0:id==='satisfaction-result-ack'?1:1000;
    const value=saved?.points ?? rules.get(parent)?.points ?? initial;
    input.value=value==null?'':(debit?-1:1)*Math.abs(value);
    const versionNote=initial===null?document.createElement('small'):null;
    if(versionNote){
      const at=saved?.updatedAt?.toDate?.()??new Date(saved?.updatedAt);
      const time=Number.isFinite(at.getTime())?at.toLocaleString('pt-BR',{
        timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'
      }):null;
      versionNote.textContent=!saved?'Sem regra publicada. Defina o valor para o ranking.':
        !Array.isArray(saved.revisions)?'Registro anterior sem histórico de vigência. Confira o valor antes de salvar.':
        'Versão '+saved.version+(time?' · '+time+' (São Paulo)':'');
      form.append(versionNote);
      let guidance=' A alteração vale a partir do salvamento. O histórico será preservado.';
      if(id==='satisfaction-result-ack')guidance=' Na Fase I de todos os indicadores, cada acerto vale 1 ponto (até 4 por edição). O erro vale zero.';
      else if(id==='satisfaction-interaction-minimum')guidance=' Cada sugestão pode ser pontuada pelo administrador ou gestor indicado, independentemente do acerto.';
      else if(id==='fi-quiz-bonus')guidance=' O valor fica registrado no início de cada tentativa.';
      else if(id.startsWith('fi-'))guidance=id.endsWith('-ack')
        ?' Até a ativação conjunta, a ciência vale 1 ponto. Depois, vale a regra vigente na confirmação.'
        :' Até a ativação conjunta, o mínimo é 2. Após a ativação, vale o mínimo vigente na aprovação.';
      form.querySelector('label').append(guidance);
    }
    if(parent&&!saved) inherited.set(id,{parent,input});
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!current()||button.disabled||!form.reportValidity())return;
      input.disabled=button.disabled=true;
      const points=Math.abs(input.valueAsNumber), version=rules.get(id)?.version??0;
      try {
        if(save)await save(points);
        else {
          const data={module:saved?.module??module,activity:saved?.activity??activity.slice(0,240),points};
          await saveScoreRule(id,data,uid,version);
          rules.set(id,{...data,version:version+1});
          if(versionNote)versionNote.textContent='Versão '+(version+1)+' salva. Reabra a Central para consultar o horário do servidor.';
          savedHere.add(id);
          updateCoverage();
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
    if(!versionNote&&/^(TRAINING|SURVEY)(-|$)/.test(id)){
      form.querySelector('label').append(' Valor válido para entregas a partir do salvamento. As anteriores mantêm a pontuação.');
    }
    input.defaultValue=input.value;
    input.oninput=()=>status.textContent='';
    if(binding){
      const details=document.createElement('small');
      details.textContent='Origem: '+binding.producer+' · Ranking: '+binding.target;
      form.append(details);
    }
    section.append(form);
  }
  const started=new Set();
  function onDemand(key,load){
    if(started.has(key)||!current())return;
    started.add(key);
    void load().catch(()=>{started.delete(key);});
  }
  const sections=scoringSections.map(({title,note,items,fixedItems,settingsTitle,link=scoringModuleLinks[title]},i)=>{
    const section=addSection((i+1)+'. '+title,i===1?'':note,()=>{
      if(i===0)onDemand('checklist',()=>mountChecklistRules(section,uid,rules,current,requestFgScoring));
      if(i===1)onDemand('schedule',()=>mountScheduleRules(section,uid,rules,current,readFjScoring,saveFjScoring));
      if(section===deadlines)onDemand('catalog',loadCatalogues);
    });
    if(link) section.insertAdjacentHTML('beforeend','<aside class="score-source"><small>Origem: '+esc(link.producer)+
      ' · Ranking: '+esc(link.sources.map(scoreActivityCard).join(', '))+'</small></aside>');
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
  const deadlines=sections[scoringSections.findIndex(({items})=>items.some(([id])=>id==='SURVEY'))];
  for(const [id,title] of Object.entries(SURVEY_ACTIVITIES))if(id!=='vaccination')row(deadlines, activityRuleId({kind:'SURVEY',id}), 'Pesquisas obrigatórias', title,undefined,{parent:'SURVEY'});
  deadlines.insertAdjacentHTML('beforeend','<p>Os créditos do Meu Histórico Vacinal ficam no cartão Comprovantes profissionais e vacinais.</p>');
  const catalogue=addSection('Atividades vinculadas',
    'Novas atividades aparecem aqui quando o módulo de origem as disponibiliza para pontuação. As regras por edição valem para novas conclusões.',()=>onDemand('catalog',loadCatalogues));
  let loadAdjustment;
  const adjustments=addSection('Ajuste Administrativo',
    'Selecione o integrante e o tema para corrigir a pontuação.',()=>void loadAdjustment?.());
  adjustments.insertAdjacentHTML('beforeend','<dl class="score-fixed-rules">'+
    '<div><dt>Origem</dt><dd>Somente o administrador define o valor de cada ajuste. O valor pode variar de um lançamento para outro, como crédito ou débito.</dd></div>'+
    '<div><dt>Extrato e ranking</dt><dd>O lançamento fica no cartão Ajuste Administrativo em Atividades Pontuadas. O saldo do ranking considera o valor registrado uma única vez.</dd></div>'+
    '<div><dt>Data e hora</dt><dd>O extrato mostra a data e hora da atividade quando informadas. Caso contrário, mostra o horário do lançamento.</dd></div></dl>');
  if(adjustment){
    const formHost=document.createElement('div');
    adjustments.append(formHost);
    loadAdjustment=mountAdministrativeAdjustment(formHost,{...adjustment,actorUid:uid,isCurrent:current});
  }
  if(openAdjustment)menu.lastElementChild.click();
  const catalogStatus=document.createElement('p');
  catalogStatus.setAttribute('role','status');
  catalogStatus.textContent='Consultando os catálogos de origem…';
  catalogue.append(catalogStatus);
  const list=document.createElement('ul');
  catalogue.append(list);
  const historical=document.createElement('details');
  historical.innerHTML='<summary>Regras anteriores e atividades fora do catálogo atual</summary>';
  catalogue.append(historical);
  const catalogTypes={SURVEY:{section:deadlines,module:'Enquetes e atividades obrigatórias',edition:'Ciclo'},
    TRAINING:{section:deadlines,module:'Grupos de gestão',edition:'Versão'}};
  function registerCatalogue(kind,items){
    const group=catalogTypes[kind];
    for(const item of items){
      if(kind==='SURVEY'&&item.id==='vaccination')continue;
      const link=bindScoringActivity(item);
      if(link?.kind!==kind||typeof item.title!=='string'||!item.title.trim()||rendered.has(link.id))continue;
      const label=item.title+' · '+group.edition+' '+link.edition;
      const summary=document.createElement('li');
      summary.textContent=label+' · '+link.producer+' → '+link.target;
      list.append(summary);
      if(!link.editable){
        rendered.add(link.id);
        summary.append(' · Regra de autoavaliação no prazo');
        continue;
      }
      const family=rules.get(link.family);
      if(family&&!rendered.has(link.family))
        row(group.section,link.family,group.module,item.title+' · Regra anterior por atividade',undefined,{parent:kind,binding:link});
      row(group.section,link.id,group.module,label,undefined,{parent:rules.has(link.family)?link.family:kind,binding:link});
    }
  }
  async function loadCatalogues(){
    const kinds=Object.keys(catalogTypes);
    const results=await Promise.allSettled(kinds.map(kind=>client.catalog(kind)));
    if(!current())return;
    const unavailable=[];
    results.forEach((result,index)=>{
      const kind=kinds[index];
      if(result.status==='rejected'||!Array.isArray(result.value?.items)){
        unavailable.push(catalogTypes[kind].module);
        feedback(catalogTypes[kind].section,'Catálogo de origem indisponível.');
        return;
      }
      registerCatalogue(kind,result.value.items);
      if(result.value.unavailableSources?.length)unavailable.push('parte das atividades de '+catalogTypes[kind].module);
    });
    catalogStatus.textContent=unavailable.length?'Catálogo indisponível para '+unavailable.join(', ')+'.':
      list.childElementCount?'':'Nenhuma atividade disponível nos catálogos consultados.';
    const previous=[...rules].filter(([id])=>!rendered.has(id)&&!/^SURVEY-vaccination(?:~|$)/.test(id));
    if(previous.length){
      const historyList=document.createElement('ul');
      for(const [id,rule] of previous){
        const item=document.createElement('li');
        item.textContent=rule.activity+' · '+rule.points+' ponto(s) · '+
          (id.startsWith('custom-')?'Regra anterior sem vínculo com a origem':'Regra preservada. Atividade fora do catálogo atual.');
        historyList.append(item);
      }
      historical.append(historyList);
    }else historical.hidden=true;
  }
  const feedback=(section,message)=>{const p=document.createElement('p');p.textContent=message;section.append(p);};

}
