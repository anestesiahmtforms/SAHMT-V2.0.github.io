const fold=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const label=p=>[p.name,p.sigla,p.email].filter(Boolean).join(' · ');

// Only indices go into the form. The version and both original lists are captured
// when the area is selected, so a concurrent edit cannot silently replace them.
export function openAssignmentPicker(host,{areas,store,current,allowed,save,changed,members=false}){
  if(!current()||host.querySelector('.mp-picker'))return;
  const dialog=document.createElement('dialog');
  dialog.className='mp-picker';
  const title=members?'Editar integrantes':'Cadastrar gestores';
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML='<header><h3></h3><button type="button" class="secondary-button" data-close>Fechar</button></header>'+
    '<p role="status" aria-live="polite">Carregando usuários…</p><div class="mp-picker-content" hidden>'+
    '<label>Área de gestão<select></select></label><small data-progress></small>'+
    '<div data-selected></div><label>Buscar por nome ou sigla<input type="search" autocomplete="off" placeholder="Digite parte do nome"></label>'+
    '<div data-choices></div><small>'+(members?'O vínculo de integrante mantém as permissões atuais.':'Ao salvar, cada gestor recebe acesso a esta área. As demais permissões são mantidas.')+'</small></div>'+
    '<footer hidden><button class="primary-button" data-advance type="button">Salvar e avançar</button>'+
    '<button class="secondary-button" data-save type="button">Salvar</button></footer>';
  const get=s=>dialog.querySelector(s);
  get('h3').textContent=title;
  const select=get('select'),search=get('input'),status=get('[role=status]'),list=get('[data-choices]');
  const next=get('[data-advance]'),submit=get('[data-save]'),close=get('[data-close]');
  const key=members?'memberUids':'managerUids';
  let rows=[],groups=[],area,original,chosen,writing=false,savedAny=false;
  const live=()=>dialog.isConnected&&dialog.open&&current();
  const dirty=()=>chosen&&(chosen.size!==original[key].length||original[key].some(id=>!chosen.has(id)));
  const discard=()=>!dirty()||window.confirm('Descartar as alterações ainda não salvas nesta área?');
  const missing=()=>groups.filter(a=>!a.managerUids?.length);
  const pending=p=>members&&!p.ready&&!(p.finance&&area.id==='area-gestao-financeira');
  function update(){
    const selected=rows.filter(p=>chosen.has(p.id));
    get('[data-selected]').textContent=selected.length?'Selecionados ('+selected.length+'): '+selected.map(label).join(', '):'Nenhuma pessoa selecionada';
    const count=selected.filter(p=>!p.previous&&pending(p)).length;
    if(count)get('[data-selected]').textContent+=' · '+count+' com acesso à Gestão pendente';
    submit.disabled=writing||!dirty();
    next.hidden=groups.length===1||!missing().some(a=>a!==area);
    next.disabled=submit.disabled||!chosen.size;
  }
  function filter(){
    const terms=fold(search.value).split(/\s+/);
    list.replaceChildren();
    for(const person of rows){
      const name=label(person);
      if(!terms.every(term=>fold(name).includes(term)))continue;
      const line=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');
      box.type='checkbox';box.checked=chosen.has(person.id);
      text.textContent=name;
      const note=person.previous?'Vínculo anterior · conta fora da lista ativa':pending(person)?'Acesso à Gestão pendente':'';
      if(note){
        const small=document.createElement('small');small.textContent=note;text.append(small);
      }
      box.onchange=()=>{
        if(writing||!live())return;
        if(box.checked)chosen.add(person.id);else chosen.delete(person.id);
        status.textContent='';update();
      };
      line.append(box,text);list.append(line);
    }
    if(!list.childElementCount)list.textContent='Nenhum nome encontrado.';
    list.scrollTop=0;
  }
  let directory;
  function choose(a){
    area=a;
    original={managerUids:[...(a.managerUids||[])],memberUids:[...(a.memberUids||[])],version:a.version||0};
    chosen=new Set(original[key]);
    select.replaceChildren(...groups.map((g,i)=>new Option(g.name+(g!==a&&!g.managerUids?.length?' · Sem gestor':''),String(i))));
    select.value=String(groups.indexOf(a));select.disabled=groups.length===1;
    get('[data-progress]').textContent=(a.name.length>25?a.name+' · ':'')+(groups.length>1?(missing().length?missing().length+' de '+groups.length+' áreas sem gestor':'Todas as áreas têm gestor'):'');
    dialog.scrollTop=0;
    const prior=original[key].filter(id=>!directory.some(p=>p.id===id)).map((id,index)=>{
      const known=a.programNames?.[id];
      return {id,name:known&&known!==id?known:'Vínculo anterior '+(index+1),previous:true};
    });
    rows=[...prior,...directory].sort((a,b)=>Number(chosen.has(b.id))-Number(chosen.has(a.id)));
    search.value='';filter();update();
  }
  async function persist(advance){
    if(writing||!live()||!dirty()||!allowed(area))return;
    if(!chosen.size&&!window.confirm('Remover todos os vínculos desta lista em '+area.name+'?'))return;
    writing=true;status.textContent='Salvando…';
    get('.mp-picker-content').inert=true;close.disabled=true;update();
    try{
      const result=await save(area,{...original,[key]:[...chosen]});
      if(!live())return;
      Object.assign(area,result);
      const saved=area.name;
      choose(advance?(missing()[0]||area):area);
      status.textContent='Vínculos salvos em '+saved+'.';
      savedAny=true;
    }catch(error){
      if(!live())return;
      if(error.message?.includes('outra pessoa')){
        status.textContent='Outra pessoa alterou a área. Confira os vínculos atualizados antes de selecionar novamente.';
        try{
          await store.loadAreas([area],true);
          if(live()&&allowed(area)){choose(area);savedAny=true;}
          else dialog.close();
        }catch{status.textContent='Não foi possível atualizar os vínculos. Reabra Grupos de Gestão.';}
      }else status.textContent='Não foi possível salvar. Confira a conexão e as permissões.';
    }finally{
      writing=false;get('.mp-picker-content').inert=false;close.disabled=false;update();
    }
  }
  select.onchange=()=>{
    if(!discard()){select.value=String(groups.indexOf(area));return;}
    status.textContent='';choose(groups[Number(select.value)]);
  };
  search.oninput=filter;
  close.onclick=()=>{if(!writing&&discard())dialog.close();};
  dialog.oncancel=e=>{e.stopPropagation();if(writing||!discard())e.preventDefault();};
  dialog.onclose=()=>{dialog.remove();if(savedAny&&current())changed?.();};
  submit.onclick=()=>void persist(false);next.onclick=()=>void persist(true);
  host.append(dialog);dialog.showModal();
  async function start(){
    try{
      const [users]=await Promise.all([store.people(),store.loadAreas(areas)]);
      if(!live())return;
      directory=users;
      groups=areas.filter(allowed);
      if(!groups.length){status.textContent='Nenhuma área disponível para edição.';return;}
      choose(missing()[0]||groups[0]);
      status.textContent='';get('.mp-picker-content').hidden=false;get('footer').hidden=false;
    }catch{
      if(live())status.textContent='Não foi possível consultar os usuários. Confira o acesso e reabra o cadastro.';
    }
  }
  void start();
}
