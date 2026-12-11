import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {pointLabel} from './functional-activity-ranking.js';
import {OCCURRENCE_FORMS,OCCURRENCE_GROUPS,getOccurrenceForm,occurrenceHospitalNumber,occurrenceProtocol} from './occurrence-schema.js';
import {formatDisplayDateTime} from './date-format.js';

export const contributionSources = {
 occurrences:'Análise pela equipe',
 indicators:'Indicadores – SAHMT',
 documents:'Gestão de Documentos',
 evaluations:'Avaliações de documentos'
};

export function contributionCard(item,grade=null,source){
 const prior=item.nativePoints;
 const occurrence=source==='occurrences';
 const training=item.trainingReview;
 const gra=occurrence&&item.origin?.occurrence?.origin==='app';
 const status='<span role="status">'+esc(gra?graReviewLabel(grade):grade?'Registrada · '+pointLabel(grade.cents/100):
  occurrence?'Aguardando avaliação':'')+'</span>';
 const actions='<label>Nota de desempenho (pontos)<input name="points" type="number" min="0" max="1000" step="0.01" required '+
  (grade?'value="'+grade.cents/100+'"':'placeholder="0"')+'></label>'+
  '<button type="submit" class="secondary-button">'+(grade?'Atualizar nota':'Salvar nota')+'</button>';
 const graActions='<button type="submit" class="primary-button" name="decision" value="1"'+(grade?.cents===100?' disabled':'')+'>Aprovar · 1 ponto</button>'+
  '<button type="submit" class="secondary-button" name="decision" value="0"'+(grade?.cents===0?' disabled':'')+'>'+
  (grade?.cents===100?'Anular aprovação':'Não aprovar')+'</button>';
 const form=training?'<form class="fi-contribution-grade"><label>Pontuação total das sugestões<input name="points" type="number" min="0" max="2" step="0.01" required value="'+esc(prior??0)+'"></label>'+
  '<label>Justificativa<textarea name="note" maxlength="8000">'+esc(training.note)+'</textarea></label>'+
  '<button type="submit" class="secondary-button">'+(prior===null?'Salvar nota':'Atualizar nota')+'</button><span role="status">'+(prior===null?'':'Registrada · '+esc(pointLabel(prior)))+'</span></form>':
  gra&&grade&&grade.policy!=='GRA_APPROVAL_V1'?'<p class="fi-contribution-reviewed">'+status+'</p>':
  item.nativePending||source==='documents'&&prior===null?'<p role="status">Pontuação pendente no módulo de origem.</p>':prior===null?
   '<form class="fi-contribution-grade">'+(gra?graActions:actions)+status+'</form>':
   '<p class="fi-contribution-reviewed">Nota registrada no módulo de origem · '+esc(pointLabel(prior))+'</p>';
 const suggestions=training?item.suggestions.map(({attempt,text})=>'<h4>Tentativa '+esc(attempt)+'</h4><blockquote>'+esc(text)+'</blockquote>').join(''):
  '<blockquote>'+esc(item.text)+'</blockquote>';
 return '<article class="fi-contribution-card"><h3>'+esc(item.title)+'</h3>'+
   '<p class="fi-contribution-author">'+esc(item.name)+'</p>'+
   suggestions+form+'</article>';
}

function graReviewLabel(grade){
 if(!grade)return 'Aguardando aprovação';
 if(grade.policy!=='GRA_APPROVAL_V1')return 'Lançamento anterior · '+pointLabel(grade.cents/100);
 return grade.cents===100?'Aprovada · 1 ponto':'Sem aprovação · 0 pontos';
}

const folderLabel=name=>'<span>'+esc(name)+'</span> <small data-folder-status></small>';

function folderState({control,total,pending},complete){
 const state=pending?'pending':total&&complete?'scored':'neutral';
 control.dataset.contributionState=state;
 control.querySelector('[data-folder-status]').textContent=pending?
  pending+' '+(pending===1?'pendente':'pendentes'):state==='scored'?'Pontuadas':'';
}

const folderPart=(id,label)=>({key:'folder:'+id,label});
const occurrenceBranches={app:'Análise de ocorrências - SAHMT',hospital:'Análise de ocorrências - NSP'};

export function contributionPath(source,item){
 const origin=item.origin;
 const folders=(origin?.folders??[]).map(({id,label})=>folderPart(id,label));
 let label=origin?.label||item.title;
 const id=origin?.id||item.reference||item.title||item.id;
 const occurrence=origin?.occurrence;
 if(source==='occurrences'&&occurrence){
  const branch=occurrenceBranches[occurrence.origin];
  if(branch)folders.push(folderPart(occurrence.origin,branch));
  const form=getOccurrenceForm(occurrence.formId);
  const group=form&&OCCURRENCE_GROUPS.find(group=>group.id===form.group);
  if(group){
   folders.push(folderPart(group.id,group.title));
   if(OCCURRENCE_FORMS.filter(candidate=>candidate.group===group.id).length>1)
    folders.push(folderPart(form.id,form.title));
  }
  const hospitalNumber=occurrenceHospitalNumber(occurrence.hospitalNumber);
  const protocol=occurrence.origin==='app'||occurrence.origin==='hospital'&&hospitalNumber
   ?occurrenceProtocol({...occurrence,hospitalNumber}):'';
  if(protocol)label=protocol+' · '+label;
 }
 if(source==='indicators'&&folders.length>1&&origin?.label){
  folders.push(folderPart('quarterly','Análises trimestrais'),folderPart('period:'+origin.label,origin.label));
  const analysisDate=formatDisplayDateTime(origin.analysisDate);
  label='Análise crítica trimestral e plano de melhoria · '+(analysisDate||id.split('/').at(-1).slice(0,12));
 }
 if(source==='evaluations')folders.push(folderPart('activities','Atividades e formulários'));
 return [...folders,{key:'item:'+id,label}];
}

export function mountFiContributions(host,{request,readScores,saveScore,current,graOnly=false}){
 const sources=Object.entries(contributionSources).filter(([key])=>!graOnly||key==='occurrences');
 host.innerHTML='<nav class="fi-contribution-sources" aria-label="Pastas de contribuições">'+
  sources.map(([key,label])=>'<button type="button" class="fi-contribution-folder-button" data-source="'+key+
    '" aria-pressed="false" aria-controls="fi-contribution-'+key+'">'+folderLabel(label)+'</button>').join('')+
  '</nav>'+sources.map(([key,label])=>'<section id="fi-contribution-'+key+'" aria-label="'+esc(label)+'" hidden>'+
    '<nav class="fi-contribution-address" aria-label="Caminho da atividade"></nav>'+
    '<h2 class="fi-contribution-level" tabindex="-1"></h2><div class="fi-contribution-tree"></div>'+
    '<p data-contribution-status role="status"></p>'+
    '<button type="button" class="secondary-button fi-contribution-more" hidden>Carregar mais</button></section>').join('');
 const doc=host.ownerDocument;
 let selected;
 const roots=new Map(sources.map(([key])=>{
  const control=host.querySelector('[data-source="'+key+'"]');
  const panel=host.querySelector('#fi-contribution-'+key);
  return [key,{control,panel,label:contributionSources[key],container:panel.querySelector('.fi-contribution-tree'),
   address:panel.querySelector('.fi-contribution-address'),heading:panel.querySelector('.fi-contribution-level'),
   status:panel.querySelector('[role="status"]'),more:panel.querySelector('.fi-contribution-more'),
   children:new Map(),nodes:[],seen:new Set(),total:0,pending:0,cursor:null,complete:false,loading:false}];
 }));
 function openLevel(root,node,focus=true){
  if(root.active)root.active.container.hidden=true;
  root.active=node;
  node.container.hidden=false;
  root.heading.textContent=node.label;
  const chain=[];
  for(let level=node;level;level=level.parent)chain.unshift(level);
  const links=doc.createElement('ol');
  for(const level of chain){
   const li=doc.createElement('li');
   if(level===node){
    li.textContent=level.label;
    li.setAttribute('aria-current','location');
   }else{
    const button=doc.createElement('button');
    button.type='button';
    button.textContent=level.label;
    button.onclick=()=>openLevel(root,level);
    li.append(button);
   }
   links.append(li);
  }
  root.address.replaceChildren(links);
  if(focus)root.heading.focus();
 }
 function folder(parent,{key,label},root){
  const existing=parent.children.get(key);
  if(existing)return existing;
  const control=doc.createElement('button');
  control.className='fi-contribution-folder-button';
  control.type='button';
  control.innerHTML=folderLabel(label);
  const container=doc.createElement('div');
  container.className='fi-contribution-tree';
  container.hidden=true;
  const node={control,container,label,parent,children:new Map(),total:0,pending:0};
  control.onclick=()=>openLevel(root,node);
  parent.container.append(control);
  root.status.before(container);
  parent.children.set(key,node);
  root.nodes.push(node);
  return node;
 }
 function append(item,grade,source,root){
  const chain=[root];
  for(const part of contributionPath(source,item))chain.push(folder(chain.at(-1),part,root));
  for(const node of chain){
   node.total++;
   if(item.nativePoints===null&&!grade)node.pending++;
  }
  const container=chain.at(-1).container;
  container.insertAdjacentHTML('beforeend',contributionCard(item,grade,source));
  const form=container.lastElementChild.querySelector('form');
  if(!form)return;
  const buttons=[...form.querySelectorAll('button')];
  const input=form.querySelector('input[name="points"]');
  const gra=source==='occurrences'&&item.origin?.occurrence?.origin==='app';
  let saving=false;
  const note=form.elements.note;
  const message=form.querySelector('[role="status"]');
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!current()||root.panel.hidden||saving||!form.reportValidity())return;
   const decision=event.submitter?.value;
   if(gra&&decision!=='0'&&decision!=='1')return;
   const points=gra?Number(decision):input?.valueAsNumber;
   if(!Number.isFinite(points))return;
   saving=true;
   buttons.forEach(button=>{button.disabled=true;});
   if(input)input.disabled=true;
   if(note)note.disabled=true;
   try{
    const hadGrade=Boolean(grade)||item.nativePoints!==null;
    grade=await saveScore(item,source,points,grade?.version??item.trainingReview?.version??0,note?.value);
    if(!current())return;
    if(!hadGrade){
     for(const node of chain){
      node.pending--;
      folderState(node,root.complete);
     }
    }
    if(input)buttons[0].textContent='Atualizar nota';
    message.textContent=gra?graReviewLabel(grade):'Registrada · '+pointLabel(grade.cents/100);
   }catch(error){
    if(current())message.textContent=error.message==='CONTRIBUTION_SCORE_CHANGED'||error.code==='VERSION_CONFLICT'?
     'O registro mudou. Reabra o painel antes de editar.':error.message==='FI_CONTRIBUTION_LEGACY'?
     'A pontuação registrada pela regra anterior foi preservada.':error.message==='FI_CONTRIBUTION_NOT_FOUND'?
     'A sugestão não está disponível para avaliação. Confira se o prazo da análise terminou.':error.code==='SELF_REVIEW'?
     'Outro avaliador autorizado deve avaliar suas sugestões.':error.message==='FB_SESSION_REQUIRED'?
     'Conecte sua conta de Gestão de Documentos para salvar.':error.message==='FI_FORBIDDEN'?
     'Sua autorização para avaliar sugestões de GRA foi removida.':'Não foi possível salvar a nota. Tente novamente.';
   }finally{
    saving=false;
    for(const button of buttons){
     button.disabled=Boolean(gra&&grade&&Number(button.value)*100===grade.cents);
     if(gra&&button.value==='0')button.textContent=grade?.cents===100?'Anular aprovação':'Não aprovar';
    }
    if(input)input.disabled=false;
    if(note)note.disabled=false;
   }
  };
 }
 async function load(source){
  const root=roots.get(source);
  if(root.loading||root.complete||!current())return;
  root.loading=true;
  root.more.hidden=true;
  root.status.textContent='Carregando contribuições…';
  try{
   const {items,nextCursor}=await request('contributions.list',{source,cursor:root.cursor});
   if(!current())return;
   if(nextCursor&&nextCursor===root.cursor)throw Error('CONTRIBUTION_CURSOR_INVALID');
   const page=items.filter(item=>!root.seen.has(item.id));
   const ids=page.filter(item=>source!=='documents'&&item.nativePoints===null).map(item=>item.id);
   const grades=!graOnly&&ids.length?await readScores(ids):new Map();
   if(!current())return;
   for(const item of page){
    if(root.seen.has(item.id))continue;
    root.seen.add(item.id);
    append(item,graOnly?item.grade:grades.get(item.id),source,root);
   }
   root.cursor=nextCursor;
   root.complete=!nextCursor;
   for(const node of [root,...root.nodes])folderState(node,root.complete);
   root.status.textContent=nextCursor?'Há mais registros para consultar.':root.total?'':'Nenhuma contribuição registrada.';
   root.more.textContent='Carregar mais';
   root.more.hidden=root.complete;
   if(nextCursor&&selected===source)queueMicrotask(()=>{if(selected===source)void load(source);});
  }catch{
   if(current()){
    root.status.textContent='Não foi possível carregar as contribuições deste módulo.';
    root.more.textContent='Tentar novamente';
    root.more.hidden=false;
   }
  }finally{root.loading=false;}
 }
 function select(source){
  if(!current())return;
  selected=source;
  for(const [key,{control,panel}] of roots){
   control.setAttribute('aria-pressed',String(key===source));
   panel.hidden=key!==source;
  }
  const root=roots.get(source);
  openLevel(root,root);
  void load(source);
 }
 for(const [source,{control,more}] of roots){
  control.onclick=()=>select(source);
  more.onclick=()=>void load(source);
  if(!graOnly)void load(source);
 }
 if(graOnly)select('occurrences');
}
