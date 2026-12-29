// Restrict in-screen results to navigation buttons, never submit or management actions.
export function screenLinks(root){
 if(!root?.isConnected)return [];
 const rows=[];
 for(const button of root.querySelectorAll('button[data-hub-item],button[data-followup-form],button[data-fk-source]')){
  if(button.matches(':disabled,[aria-disabled="true"]')||!button.getClientRects().length||
     button.closest('[hidden],[inert],[aria-hidden="true"],[data-folder-state="inactive"],[data-material-inactive]')||
     button.closest('dialog')!==(root.matches('dialog')?root:null))continue;
  const title=(button.title||button.querySelector('.management-hub-label,strong')?.textContent||button.innerText).trim().split('\n')[0];
  if(!title||title.length>180)continue;
  rows.push({key:'local:'+title,title,group:'Nesta tela',dynamic:true,open:()=>button.click()});
 }
 return rows;
}

// Local index of authorized navigation targets. Never index form values or submissions.
const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const tokens=value=>normalize(value).split(' ').filter(t=>t.length>=2&&!['de','da','do','dos','das','em','no','na','para','com','ao'].includes(t));
function near(a,b){
 if(a.length<5||Math.abs(a.length-b.length)>1)return false;
 if(a.length<b.length)[a,b]=[b,a];
 let i=0;while(i<b.length&&a[i]===b[i])i++;
 return a.slice(i+1)===b.slice(i+(a.length===b.length?1:0));
}
export function matchAne(entries,query){
 const words=tokens(query).slice(0,10);
 if(!words.length)return [];
 return entries.flatMap(item=>{
  const label=normalize(item.title),index=tokens([label,item.group,item.terms||''].join(' '));
  let rank=label===normalize(query)?40:0;
  for(const word of words){
   const score=label.split(' ').includes(word)?9:index.includes(word)?6:index.some(s=>s.startsWith(word))?4:
    index.some(s=>near(s,word))?1:0;
   if(!score)return [];
   rank+=score;
  }
  return [{...item,rank}];
 }).sort((a,b)=>b.rank-a.rank||a.title.localeCompare(b.title,'pt-BR'));
}

export function attachSearch({find,search,valid,close,position,start,activities}){
 const box=find('#search-pane'),input=find('#search-input'),list=find('#matches'),message=find('#search-count');
 let generation=0,entries=[];
 function clear(){
  generation++;entries=[];box.hidden=true;box.querySelector(':scope > button')?.remove();input.hidden=false;input.value='';list.replaceChildren();message.textContent='';
 }
 function render(){
  list.replaceChildren();
  const results=matchAne(entries,input.value);
  message.textContent=!input.value.trim()?'Digite um tema ou palavra.':!results.length?'Nenhum resultado disponível.':results.length+(results.length===1?' resultado':' resultados');
  for(const item of results){
   const b=document.createElement('button'),label=document.createElement('span'),group=document.createElement('small');
   b.type='button';label.textContent=item.title;group.textContent=item.group+'  ›';b.append(label,group);
   b.onclick=async()=>{
    if(!valid())return;
    if(item.text){
     const article=document.createElement('article'),back=document.createElement('button');
     back.type='button';back.textContent='Voltar aos resultados';
     message.textContent=item.title;
     article.textContent=item.text;article.tabIndex=0;
     list.replaceChildren(article);list.scrollTop=0;input.hidden=true;
     box.append(back);article.focus();position();
     back.onclick=()=>{back.remove();input.hidden=false;render();input.focus();};
     return;
    }
    const ticket=generation;
    b.disabled=true;
    try{
     const fresh=item.dynamic?activities():await search();
     if(ticket!==generation||!valid())return;
     const target=fresh.find(r=>r.key===item.key);
     if(target){close();target.open();return;}
    }catch{}
    if(ticket===generation){b.remove();message.textContent='Este acesso não está disponível agora.';}
   };
   list.append(b);
  }
  list.scrollTop=0;position();
 }
 input.oninput=render;
 find('#search').onclick=async()=>{
  if(!valid())return;
  start();box.hidden=false;const ticket=++generation;
  message.textContent='Conferindo seus acessos…';position();input.focus();
  try{
   const links=await search();
   if(ticket!==generation||!valid())return;
   entries=[...activities(),...links];render();
  }catch{if(ticket===generation)message.textContent='Não foi possível conferir os acessos. Tente novamente.';}
 };
 return clear;
}