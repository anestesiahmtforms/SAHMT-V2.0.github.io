export function configureClinicalArea(area,detail,form,enabled,api,{institutional=false,educationOnly=false,openQuiz=null}={}){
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
  if(editor&&!educationOnly){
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
        <div class="clinical-institutional" hidden></div>
        <p class="empty-state" hidden>Nenhum conteúdo disponível nesta seção.</p>
      </div>
      <footer class="management-area-dialog__footer"><button type="button" class="secondary-button">VOLTAR</button></footer>
    </dialog>`;
  detail.before(host);
  const dialog=host.querySelector('dialog'),title=dialog.querySelector('h2');
  const options=dialog.querySelector('.clinical-options'),message=dialog.querySelector('p');
  const panel=dialog.querySelector('.clinical-institutional');
  options.firstElementChild.hidden=!institutional;

  const quiz = openQuiz && document.createElement('button');
  if (quiz) {
    quiz.type = 'button';
    quiz.className = 'secondary-button';
    quiz.textContent = 'Quiz de Conhecimentos';
    quiz.onclick = openQuiz;
    options.append(quiz);
  }
  let selected=null,controller=null,generation=0;
  host.firstElementChild.onclick=()=>dialog.showModal();
  const teamOption = options.children[1];
  const courses=[options.firstElementChild,teamOption].filter(b=>!b.hidden);
  for(const course of courses)course.dataset.progressColor='red';
  host.firstElementChild.dataset.progressColor='red';
  for(const button of [options.firstElementChild,teamOption])button.onclick=async()=>{
    if(button.hidden)return;
    selected=button;
    title.textContent=button.textContent;
    options.hidden=true;
    title.focus();
    if(!api){message.hidden=false;return;}
    const current=++generation;
    panel.hidden=false;
    panel.textContent='Carregando…';
    dialog.classList.add('is-institutional');
    try{
      const {mountInstitutionalEducation}=await import('./institutional-education.js');
      if(current===generation&&dialog.isConnected)controller=mountInstitutionalEducation(panel,api,{team:button===teamOption,onProgress:color=>{
        if(current!==generation)return;
        button.dataset.progressColor=color;
        const colors=courses.map(b=>b.dataset.progressColor);
        host.firstElementChild.dataset.progressColor=colors.every(c=>c==='green')?'green':colors.every(c=>c==='red')?'red':'yellow';
      }});
    }catch{
      if(current===generation)panel.textContent='Não foi possível carregar a seção. Reabra para tentar novamente.';
    }
  };
  function back(){
    if(!selected)return dialog.close();
    if(controller?.back())return;
    ++generation;
    controller?.dispose();
    controller=null;
    panel.hidden=true;
    dialog.classList.remove('is-institutional');
    title.textContent='EDUCAÇÃO CONTINUADA';
    message.hidden=true;
    options.hidden=false;
    selected.focus();
    selected=null;
  }
  dialog.querySelector('footer button').onclick=back;
  dialog.oncancel=event=>{event.preventDefault();back();};
}
