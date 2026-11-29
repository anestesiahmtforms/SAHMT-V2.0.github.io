import {escapeNoticeHtml as esc} from './communication-notice-text.js';
import {pointLabel} from './functional-activity-ranking.js';

export const contributionSources = {
 occurrences:'Registros de ocorrências',
 indicators:'Indicadores – SAHMT',
 documents:'Gestão de Documentos',
 evaluations:'Avaliações de documentos'
};

export function contributionCard(item,grade=null){
 const prior=item.nativePoints;
 const form=prior===null?'<form class="fi-contribution-grade">'+
   '<label>Nota de desempenho (pontos)<input name="points" type="number" min="0" max="1000" step="0.01" required '+
   (grade?'value="'+grade.cents/100+'"':'placeholder="0"')+'></label>'+
   '<button type="submit" class="secondary-button">'+(grade?'Atualizar nota':'Salvar nota')+'</button>'+
   '<span role="status">'+(grade?'Registrada · '+esc(pointLabel(grade.cents/100)):'')+'</span></form>':
   '<p class="fi-contribution-reviewed">Nota registrada no módulo de origem · '+esc(pointLabel(prior))+'</p>';
 return '<article class="fi-contribution-card"><h3>'+esc(item.title)+'</h3>'+
   '<p class="fi-contribution-author">'+esc(item.name)+'</p>'+
   '<blockquote>'+esc(item.text)+'</blockquote>'+form+'</article>';
}

export function mountFiContributions(host,{request,readScores,saveScore,current}){
 host.innerHTML='<nav class="fi-contribution-sources" aria-label="Módulos">'+
  Object.entries(contributionSources).map(([key,label])=>'<button type="button" class="secondary-button" data-source="'+key+'" aria-pressed="false">'+label+'</button>').join('')+
  '</nav><div data-contribution-cards></div><p data-contribution-status role="status"></p>'+
  '<button type="button" class="secondary-button" data-contribution-more hidden>Carregar mais</button>';
 const cards=host.querySelector('[data-contribution-cards]'), status=host.querySelector('[data-contribution-status]');
 const more=host.querySelector('[data-contribution-more]'), sources=[...host.querySelectorAll('[data-source]')];
 const pages=new Map();
 let active='',loading=false,ticket=0;
 function append(item,grade,source){
  cards.insertAdjacentHTML('beforeend',contributionCard(item,grade));
  const form=cards.lastElementChild.querySelector('form');
  if(!form)return;
  const button=form.querySelector('button'), input=form.elements.points, message=form.querySelector('[role="status"]');
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!current()||active!==source||button.disabled||!form.reportValidity())return;
   const points=input.valueAsNumber;
   input.disabled=button.disabled=true;
   try{
    grade=await saveScore(item,source,points,grade?.version??0);
    pages.get(source).grades.set(item.id,grade);
    if(!current())return;
    button.textContent='Atualizar nota';
    message.textContent='Registrada · '+pointLabel(grade.cents/100);
   }catch(error){
    if(current())message.textContent=error.message==='CONTRIBUTION_SCORE_CHANGED'?
     'A nota foi alterada. Reabra o painel antes de editar.':'Não foi possível salvar a nota. Tente novamente.';
   }finally{input.disabled=button.disabled=false;}
  };
 }
 async function load(){
  const source=active,state=pages.get(source),generation=ticket;
  if(loading||!current())return;
  loading=true;
  more.hidden=true;
  status.textContent='Carregando contribuições…';
  try{
   const {items,nextCursor}=await request('contributions.list',{source,cursor:state.cursor});
   if(!current()||generation!==ticket)return;
   const grades=await readScores(items.filter(item=>item.nativePoints===null).map(item=>item.id));
   if(!current()||generation!==ticket)return;
   for(const [id,grade] of grades)state.grades.set(id,grade);
   for(const item of items){
    state.items.push(item);
    append(item,state.grades.get(item.id),source);
   }
   state.cursor=nextCursor;
   state.loaded=true;
   status.textContent=state.items.length?'':nextCursor?'Nenhuma contribuição nesta página.':'Nenhuma contribuição registrada.';
   more.textContent='Carregar mais';
   more.hidden=!nextCursor;
  }catch{
   if(current()&&generation===ticket){
    status.textContent='Não foi possível carregar as contribuições deste módulo.';
    more.textContent='Tentar novamente';
    more.hidden=false;
   }
  }finally{if(generation===ticket)loading=false;}
 }
 function select(source){
  if(!current()||source===active)return;
  active=source;
  ticket++;
  loading=false;
  cards.replaceChildren();
  status.textContent='';
  for(const button of sources)button.setAttribute('aria-pressed',String(button.dataset.source===source));
  const cached=pages.get(source);
  if(!cached?.loaded){
   if(!cached)pages.set(source,{items:[],grades:new Map(),cursor:null});
   void load();
   return;
  }
  for(const item of cached.items)append(item,cached.grades.get(item.id),source);
  more.textContent='Carregar mais';
  more.hidden=!cached.cursor;
  if(!cached.items.length)status.textContent=cached.cursor?'Nenhuma contribuição nesta página.':'Nenhuma contribuição registrada.';
 }
 for(const button of sources)button.onclick=()=>select(button.dataset.source);
 more.onclick=()=>void load();
 select('occurrences');
}
