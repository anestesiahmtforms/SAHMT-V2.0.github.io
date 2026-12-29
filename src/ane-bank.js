import {topics,participantTip,extraTips} from './luna-topics.js';

import {teamTips} from './ane-repertoire.js';

export function openBank(parent,request,current){
 const dialog=document.createElement('dialog');
 dialog.className='sahmt-banner ane-bank';
 dialog.setAttribute('aria-labelledby','ane-bank-title');
 dialog.innerHTML=`
  <h2 id="ane-bank-title">Banco de dicas</h2>
  <div class="sahmt-banner-body">
   <label class="sahmt-banner-controls">Área<select></select></label>
   <button type="button" class="sahmt-menu-button" data-add hidden>+ Cadastrar dica</button>
   <form hidden>
    <label class="sahmt-banner-controls">Dica<textarea required maxlength="280" rows="5"></textarea></label>
    <small>Até 280 caracteres. Oriente a equipe sem dados pessoais, links ou instruções administrativas.</small>
    <div><button type="submit">Salvar dica</button><button type="button" class="secondary-button">Cancelar</button></div>
   </form>
   <p role="status" aria-live="polite"></p>
   <button type="button" hidden data-reload>Recarregar área</button>
   <section class="sahmt-banner-controls" aria-label="Dicas sem vencimento"></section>
  </div>
  <footer><button type="button" class="secondary-button">Voltar</button></footer>`;
 const find=s=>dialog.querySelector(s);
 const area=find('select'),form=find('form'),field=find('textarea'),add=find('[data-add]');
 const status=find('[role=status]'),list=find('section'),reload=find('[data-reload]');
 for(const [id,[title]] of Object.entries(topics).sort((a,b)=>a[1][0].localeCompare(b[1][0],'pt-BR'))){
  area.add(new Option(title,id));
 }
 area.value='home';
 let revision,index,job;
 const live=()=>dialog.open&&parent.open&&current();
 function editor(i,text){
  index=i;
  form.hidden=text===undefined;
  area.disabled=list.hidden=!form.hidden;
  add.hidden=!form.hidden||!revision;
  field.value=text||'';
  if(!form.hidden){
   status.textContent='';
   find('[type=submit]').textContent=i===undefined?'Salvar dica':'Salvar alterações';
   find('.sahmt-banner-body').scrollTop=0;
   field.focus();
  }
 }
 function render(items){
  list.replaceChildren();
  items.forEach((tip,i)=>{
   const card=document.createElement('article');
   card.innerHTML='<p></p><div><button type="button">Editar</button><button type="button" class="secondary-button">Excluir</button></div>';
   card.querySelector('p').textContent=tip;
   const [edit,remove]=card.querySelectorAll('button');
   edit.onclick=()=>editor(i,tip);
   remove.onclick=()=>{
    if(confirm('Excluir esta dica de '+topics[area.value][0]+'?\n\n'+tip))void run({op:'delete',index:i,revision});
   };
   list.append(card);
  });
  status.textContent=items.length===0?'Nenhuma dica cadastrada.':items.length===1?'1 dica sem vencimento':items.length+' dicas sem vencimento';
 }
 async function run(input){
  if(!live()||job)return;
  job=new AbortController();
  const loading=input.op==='list';
  if(loading){revision=null;editor();list.replaceChildren();}
  status.textContent=loading?'Consultando…':'Salvando…';
  reload.hidden=true;
  area.disabled=field.disabled=add.disabled=list.inert=form.inert=true;
  try{
   const data=await request('advisor.bank',{topic:area.value,...input},job.signal);
   if(!live())return;
   if(!Number.isSafeInteger(data?.revision)||data.revision<1||!Array.isArray(data.items))throw Error('ANE_BANK_INVALID');
   revision=data.revision;
   editor();render(data.items);
   find('.sahmt-banner-body').scrollTop=0;
  }catch(error){
   if(!live())return;
   if(loading&&['FI_ADMIN_ACTION_UNKNOWN','FI_ADMIN_CUTOVER_PENDING'].includes(error.code)){
    const topic=area.value;
    render([...(teamTips[topic]||[]),topics[topic][1],...extraTips[topic]]);
    list.querySelectorAll('article > div').forEach(actions=>actions.remove());
    status.textContent+=' · Somente consulta. Cadastro e edição aguardam a atualização da Central.';
    reload.hidden=false;
    return;
   }
   const conflict=error.code==='FI_STORE_CONFLICT';
   status.textContent=conflict?'A lista mudou. Copie sua dica e recarregue a área.':
    error.code==='ANE_DUPLICATE'?'Esta dica já existe na área.':'Não foi possível concluir. Tente novamente.';
   reload.hidden=!loading&&!conflict;
  }finally{
   job=null;
   area.disabled=!form.hidden;
   add.disabled=!revision;
   add.hidden=!form.hidden||!revision;
   field.disabled=list.inert=form.inert=false;
  }
 }
 area.onchange=reload.onclick=()=>run({op:'list'});
 add.onclick=()=>editor(undefined,'');
 form.querySelector('[type=button]').onclick=()=>{editor();status.textContent='';add.focus();};
 form.onsubmit=e=>{
  e.preventDefault();
  const tip=field.value.trim();
  if(!tip||participantTip(tip,area.value)!==tip){
   status.textContent='Revise a dica. Use uma orientação para a equipe, sem links ou ações administrativas.';
   field.focus();return;
  }
  void run(index===undefined?{op:'add',revision,tip}:{op:'edit',index,revision,tip});
 };
 find('footer button').onclick=()=>dialog.close();
 const close=()=>dialog.close();
 dialog.onclose=()=>{job?.abort();parent.removeEventListener('close',close);dialog.remove();};
 parent.addEventListener('close',close,{once:true});
 parent.after(dialog);dialog.showModal();void run({op:'list'});
}
