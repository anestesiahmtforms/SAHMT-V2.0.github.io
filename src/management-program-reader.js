export function bindPriorityCount(field){
  const limit=Number(field.dataset.limit);
  const counter=document.createElement('small');
  counter.style.display='block';
  field.after(counter);
  function update(){
    const n=field.value.length;
    const warning=n>limit?'Reduza o texto para até 20.000 caracteres.':'';
    field.setCustomValidity(warning);
    counter.textContent=n.toLocaleString('pt-BR')+' de 20.000 caracteres'+(warning?' · '+warning:'');
    counter.style.color=warning?'#a32627':'';
  }
  field.addEventListener('input',update);
  update();
  return update;
}

// A ficha continua sendo a única origem dos dados. A janela trabalha com um rascunho local.
export function bindProgramReader(root,{signal,available,context}){
  let reader=null,size=19;
  const editable=field=>!field.matches(':disabled, [readonly]');
  // O teclado virtual pode reduzir só a parte visível da tela, sem alterar 100dvh.
  const viewport=globalThis.visualViewport;
  function fitEditor(){
    if(!reader?.isConnected){stopFit();return;}
    reader.style.setProperty('--mp-visible',viewport.height+'px');
    reader.style.setProperty('--mp-top',viewport.offsetTop+'px');
    reader.style.setProperty('--mp-bottom',Math.max(0,innerHeight-viewport.height-viewport.offsetTop)+'px');
  }
  function stopFit(){
    viewport?.removeEventListener('resize',fitEditor);
    viewport?.removeEventListener('scroll',fitEditor);
  }
  function open(box){
    const field=box.querySelector('input,textarea');
    if(!available()||reader?.open||(!field.value&&!editable(field)))return;
    const label=box.querySelector('label').firstChild.textContent;
    const trigger=box.querySelector('[data-expand]');
    const dialog=document.createElement('dialog');
    dialog.className='mp-reader';
    dialog.setAttribute('aria-label',label);
    dialog.innerHTML=`
      <div class="mp-reader-head">
        <div><small></small><h3></h3></div>
        <button type="button" data-close aria-label="Fechar" autofocus>×</button>
      </div>
      <div class="mp-reader-copy" tabindex="0"></div>
      <textarea hidden></textarea>
      <div class="mp-reader-tools">
        <button type="button" data-smaller aria-label="Diminuir letra">A−</button>
        <button type="button" data-larger aria-label="Aumentar letra">A+</button>
        <button type="button" data-edit-text>Editar texto</button>
      </div>
      <small class="mp-reader-tip" hidden>Para gravar a alteração, use Salvar na ficha.</small>`;
    const get=sel=>dialog.querySelector(sel);
    const copy=get('.mp-reader-copy'),draft=get('textarea'),edit=get('[data-edit-text]');
    get('small').textContent=context();
    get('h3').textContent=label;
    copy.textContent=field.value;
    draft.setAttribute('aria-label',label);
    let updateCount;
    if(field.dataset.limit){
      draft.dataset.limit=field.dataset.limit;
      updateCount=bindPriorityCount(draft);
      draft.nextElementSibling.style.display='none';
    }
    if(field.maxLength>=0)draft.maxLength=field.maxLength;
    if(field.type==='url'){draft.inputMode='url';draft.spellcheck=false;}
    edit.hidden=!editable(field);
    function zoom(step){
      size=Math.min(29,Math.max(17,size+step));
      dialog.style.setProperty('--mp-font',size+'px');
      get('[data-smaller]').disabled=size===17;
      get('[data-larger]').disabled=size===29;
    }
    function close(){
      if(!draft.hidden&&draft.value!==field.value&&!window.confirm('Descartar as alterações desta janela?'))return;
      dialog.close();
    }
    function begin(){
      draft.value=field.value;
      if(updateCount){draft.nextElementSibling.style.display='block';updateCount();}
      edit.textContent='Aplicar à ficha';
      copy.hidden=true;
      draft.hidden=false;
      get('.mp-reader-tip').hidden=false;
      if(viewport){
        viewport.addEventListener('resize',fitEditor);
        viewport.addEventListener('scroll',fitEditor);
        fitEditor();
      }
      draft.focus();
      draft.setSelectionRange(0,0);
    }
    function apply(){
      if(updateCount&&!draft.reportValidity())return;
      if(!available()||!root.contains(field)||!editable(field))return;
      if(draft.hidden){begin();return;}
      const value=field.tagName==='INPUT'?draft.value.replace(/\r?\n/g,field.type==='url'?'':' '):draft.value;
      if(field.value!==value){
        field.value=value;
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
      dialog.close();
    }
    get('[data-close]').onclick=close;
    get('[data-smaller]').onclick=()=>zoom(-2);
    get('[data-larger]').onclick=()=>zoom(2);
    edit.onclick=apply;
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.addEventListener('close',()=>{
      dialog.remove();
      if(reader===dialog){stopFit();reader=null;}
    },{once:true});
    zoom(0);
    trigger.focus({preventScroll:true});
    reader=dialog;
    root.append(dialog);
    dialog.showModal();
    if(!field.value)begin();
  }
  // Evita abrir o teclado ao tocar em texto preenchido, inclusive no celular.
  root.addEventListener('mousedown',e=>{
    if(e.button===0&&e.target.matches('.mp-text :is(input,textarea)')&&e.target.value)e.preventDefault();
  },{signal});
  root.addEventListener('click',e=>{
    const box=e.target.closest('.mp-text');
    if(!box||(!e.target.closest('[data-expand]')&&!box.querySelector('input,textarea').value))return;
    e.preventDefault();
    open(box);
  },{signal});
  root.addEventListener('keydown',e=>{
    if(e.target.matches('[data-expand]')&&['Enter',' '].includes(e.key)){
      e.preventDefault();
      e.target.click();
    }
  },{signal});
  signal.addEventListener('abort',()=>{stopFit();reader?.remove();reader=null;},{once:true});
  return ()=>{
    if(!reader?.open||!reader.isConnected)return false;
    reader.querySelector('[data-close]').click();
    return true;
  };
}
