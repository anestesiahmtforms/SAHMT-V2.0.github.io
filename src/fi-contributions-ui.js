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

const folderLabel=name=>'<span>'+esc(name)+'</span><small data-folder-status></small>';

function folderState({control,total,pending},complete){
 const state=pending?'pending':total&&complete?'scored':'neutral';
 control.dataset.contributionState=state;
 control.querySelector('[data-folder-status]').textContent=pending?
  pending+' '+(pending===1?'pendente':'pendentes'):state==='scored'?'Pontuadas':'';
}

function contributionPath(item){
 const origin=item.origin;
 const folders=Array.isArray(origin?.folders)?origin.folders:[];
 return [
  ...folders.map(({id,label})=>({key:'folder:'+id,label})),
  {key:'item:'+(origin?.id||item.reference||item.title||item.id),label:origin?.label||item.title}
 ];
}

export function mountFiContributions(host,{request,readScores,saveScore,current}){
 const sources=Object.entries(contributionSources);
 host.innerHTML='<nav class="fi-contribution-sources" aria-label="Pastas de contribuições">'+
  sources.map(([key,label])=>'<button type="button" class="secondary-button fi-contribution-folder-button" data-source="'+key+
    '" aria-pressed="false" aria-controls="fi-contribution-'+key+'">'+folderLabel(label)+'</button>').join('')+
  '</nav>'+sources.map(([key,label])=>'<section id="fi-contribution-'+key+'" aria-label="'+esc(label)+'" hidden>'+
    '<div class="fi-contribution-tree"></div><p data-contribution-status role="status"></p>'+
    '<button type="button" class="secondary-button fi-contribution-more" hidden>Carregar mais</button></section>').join('');
 const doc=host.ownerDocument;
 let selected;
 const roots=new Map(sources.map(([key])=>{
  const control=host.querySelector('[data-source="'+key+'"]');
  const panel=host.querySelector('#fi-contribution-'+key);
  return [key,{control,panel,container:panel.querySelector('.fi-contribution-tree'),
   status:panel.querySelector('[role="status"]'),more:panel.querySelector('.fi-contribution-more'),
   children:new Map(),nodes:[],seen:new Set(),total:0,pending:0,cursor:null,complete:false,loading:false}];
 }));
 function folder(parent,{key,label},root){
  const existing=parent.children.get(key);
  if(existing)return existing;
  const details=doc.createElement('details');
  details.className='fi-contribution-folder';
  details.innerHTML='<summary class="fi-contribution-folder-button">'+folderLabel(label)+'</summary>'+
   '<div class="fi-contribution-tree"></div>';
  const node={control:details.firstElementChild,container:details.lastElementChild,children:new Map(),total:0,pending:0};
  parent.container.append(details);
  parent.children.set(key,node);
  root.nodes.push(node);
  return node;
 }
 function append(item,grade,source,root){
  const chain=[root];
  for(const part of contributionPath(item))chain.push(folder(chain.at(-1),part,root));
  for(const node of chain){
   node.total++;
   if(item.nativePoints===null&&!grade)node.pending++;
  }
  const container=chain.at(-1).container;
  container.insertAdjacentHTML('beforeend',contributionCard(item,grade));
  const form=container.lastElementChild.querySelector('form');
  if(!form)return;
  const button=form.querySelector('button'), input=form.elements.points, message=form.querySelector('[role="status"]');
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!current()||root.panel.hidden||button.disabled||!form.reportValidity())return;
   const points=input.valueAsNumber;
   input.disabled=button.disabled=true;
   try{
    const hadGrade=Boolean(grade);
    grade=await saveScore(item,source,points,grade?.version??0);
    if(!current())return;
    if(!hadGrade){
     for(const node of chain){
      node.pending--;
      folderState(node,root.complete);
     }
    }
    button.textContent='Atualizar nota';
    message.textContent='Registrada · '+pointLabel(grade.cents/100);
   }catch(error){
    if(current())message.textContent=error.message==='CONTRIBUTION_SCORE_CHANGED'?
     'A nota foi alterada. Reabra o painel antes de editar.':'Não foi possível salvar a nota. Tente novamente.';
   }finally{input.disabled=button.disabled=false;}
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
   const ids=page.filter(item=>item.nativePoints===null).map(item=>item.id);
   const grades=ids.length?await readScores(ids):new Map();
   if(!current())return;
   for(const item of page){
    if(root.seen.has(item.id))continue;
    root.seen.add(item.id);
    append(item,grades.get(item.id),source,root);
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
  void load(source);
 }
 select('occurrences');
 for(const [source,{control,more}] of roots){
  control.onclick=()=>select(source);
  more.onclick=()=>void load(source);
  void load(source);
 }
}
