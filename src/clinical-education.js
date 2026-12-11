export function configureClinicalArea(area,detail,form,enabled){
  const editor=form?.closest('details');
  const footer=area.querySelector(':scope > footer');
  area.querySelector('[data-clinical-education]')?.remove();
  footer.querySelector('[data-clinical-new]')?.remove();
  area.classList.toggle('clinical-area',enabled);
  if(editor){
    editor.hidden=enabled||form.hidden;
    editor.open=!enabled;
    if(enabled)detail.after(editor);
    else detail.before(editor);
  }
  if(!enabled)return;
  if(editor){
    const create=document.createElement('button');
    create.type='button';
    create.className='primary-button';
    create.dataset.clinicalNew='';
    create.textContent='Nova atividade';
    create.setAttribute('aria-expanded','false');
    create.onclick=()=>{
      editor.hidden=!editor.hidden;
      editor.open=!editor.hidden;
      create.setAttribute('aria-expanded',String(editor.open));
      if(editor.open){
        form.querySelector('#activity-area').value='area-coordenacao-clinica';
        editor.scrollIntoView({block:'start'});
        form.querySelector('[name="title"]')?.focus({preventScroll:true});
      }
    };
    footer.prepend(create);
  }
  const host=document.createElement('div');
  host.dataset.clinicalEducation='';
  host.innerHTML=`<button type="button" class="primary-button" aria-haspopup="dialog">Educação Continuada</button>
    <dialog class="management-area-dialog clinical-education" aria-labelledby="clinical-education-title">
      <header class="management-area-dialog__header"><h2 id="clinical-education-title" tabindex="-1">EDUCAÇÃO CONTINUADA</h2></header>
      <div class="management-area-dialog__body">
        <div class="clinical-options">
          <button type="button" class="secondary-button">EDUCAÇÃO CONTINUADA INSTITUCIONAL</button>
          <button type="button" class="secondary-button">EDUCAÇÃO CONTINUADA EQUIPE</button>
        </div>
        <p class="empty-state" hidden>Nenhum conteúdo disponível nesta seção.</p>
      </div>
      <footer class="management-area-dialog__footer"><button type="button" class="secondary-button">VOLTAR</button></footer>
    </dialog>`;
  detail.before(host);
  const dialog=host.querySelector('dialog'),title=dialog.querySelector('h2');
  const options=dialog.querySelector('.clinical-options'),message=dialog.querySelector('p');
  let selected=null;
  host.firstElementChild.onclick=()=>dialog.showModal();
  for(const button of options.children)button.onclick=()=>{
    selected=button;
    title.textContent=button.textContent;
    options.hidden=true;
    message.hidden=false;
    title.focus();
  };
  function back(){
    if(!selected)return dialog.close();
    title.textContent='EDUCAÇÃO CONTINUADA';
    message.hidden=true;
    options.hidden=false;
    selected.focus();
    selected=null;
  }
  dialog.querySelector('footer button').onclick=back;
  dialog.oncancel=event=>{event.preventDefault();back();};
}
