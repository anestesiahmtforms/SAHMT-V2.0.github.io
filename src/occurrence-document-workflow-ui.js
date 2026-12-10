import {escapeNoticeHtml as escape} from './communication-notice-text.js';
import {getOccurrenceForm,occurrenceProtocol} from './occurrence-schema.js';
import {formatDisplayDate,formatDisplayDateTime} from './date-format.js';
import {downloadOccurrenceFile,importOccurrenceWord,occurrenceFinalTemplate,occurrencePreparationTemplate,
  occurrenceReportSection,occurrenceResponseSection,occurrenceWord} from './occurrence-documents.js';

const suffix=entry=>occurrenceProtocol(entry).replaceAll(' ','-');
const fileName=(stage,entry)=>stage+'-'+suffix(entry)+'.docx';

export function mountGraDocumentDownload(host,{repository,uid,entry,stage,current}) {
  const label=stage==='final'?'Baixar análise final (Word)':'Baixar análise pela equipe (Word)';
  host.innerHTML='<button type="button" class="secondary-button">'+label+'</button><small role="status"></small>';
  const button=host.querySelector('button'),status=host.querySelector('small');
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const bytes=await repository.readGraDocument({uid,id:entry.id,stage});
      if(current())downloadOccurrenceFile(bytes,fileName(stage==='final'?'analise-final':'analise-pela-equipe',entry));
    }catch{if(current())status.textContent='Não foi possível baixar o documento.';}
    finally{if(current())button.disabled=false;}
  };
}

export function openGraWordImport(host,{records,stage,repository,uid,current,onPublished,onComplete}) {
  const final=stage==='final',dialog=document.createElement('dialog');
  dialog.className='occurrence-dialog occurrence-category-dialog';
  dialog.setAttribute('aria-label',final?'Publicar análise final':'Publicar análise pela equipe');
  dialog.innerHTML='<form class="occurrence-dialog__form"><header class="occurrence-dialog__header"><h3>'+
    (final?'Análise final':'Análise pela equipe')+'</h3></header><div class="occurrence-dialog__body">'+
    '<label class="occurrence-field"><span>Arquivo Word (.docx)</span><input name="file" type="file" accept=".docx" required'+(final?'':' multiple')+'></label>'+
    (final?'<label class="occurrence-field"><span>Prazo das ações propostas (opcional)</span><input name="due" type="date"></label>':
      '<label class="occurrence-field"><span>Prazo de resposta (horário de Brasília)</span><input name="due" type="datetime-local" required></label>')+
    '<button class="secondary-button" type="button" data-word-model>BAIXAR MODELO</button>'+
    '<div data-word-review hidden></div><p role="status" aria-live="polite"></p></div>'+
    '<footer class="occurrence-dialog__footer"><button type="button" class="secondary-button" data-word-close>VOLTAR</button>'+
    '<button class="primary-button" type="submit">CONFERIR ARQUIVOS</button></footer></form>';
  host.append(dialog);
  const form=dialog.querySelector('form'),button=form.querySelector('[type=submit]'),review=form.querySelector('[data-word-review]');
  const status=form.querySelector('[role=status]'),{file,due}=form.elements,close=form.querySelector('[data-word-close]');
  let drafts=[],running=false,approved=false;
  const alive=()=>dialog.open&&current();
  function reset(){approved=false;drafts=[];review.hidden=true;button.textContent='CONFERIR ARQUIVOS';}
  file.onchange=due.onchange=reset;
  close.onclick=()=>{if(!running)dialog.close();};
  dialog.addEventListener('cancel',event=>{if(running)event.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  form.querySelector('[data-word-model]').onclick=()=>{
    const title=final?'Modelo de análise final':'Modelos de análise pela equipe';
    downloadOccurrenceFile(occurrenceWord(title,records.map(final?occurrenceFinalTemplate:occurrencePreparationTemplate)),
      final?fileName('modelo-analise-final',records[0]):'modelos-analise-pela-equipe.docx');
    if(!final&&records.length>1)status.textContent='Salve cada GRA em um arquivo Word separado, preservando a linha PROTOCOLO.';
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(running||!alive())return;
    running=true;button.disabled=close.disabled=true;
    try{
      const deadline=final?null:Date.parse(due.value+':00-03:00');
      if(!final&&(!Number.isFinite(deadline)||deadline<=Date.now()))throw Error('Escolha um prazo de resposta futuro.');
      if(!approved){
        if(file.files.length>20)throw Error('Selecione até 20 arquivos por envio.');
        drafts=[];
        for(const document of file.files)drafts.push(await importOccurrenceWord(document,records,stage));
        if(!alive())return;
        if(new Set(drafts.map(d=>d.entry.id)).size!==drafts.length)throw Error('Há mais de um arquivo para o mesmo protocolo.');
        review.innerHTML=drafts.map(({entry,text,questions,actions})=>'<article><h4>'+escape(occurrenceProtocol(entry))+
          '</h4><p class="occurrence-poll-final-text">'+escape(text)+'</p>'+
          questions.map(({prompt,options})=>'<p><strong>'+escape(prompt)+'</strong></p><ul>'+
            options.map(option=>'<li>'+escape(option)+'</li>').join('')+'</ul>').join('')+
          (actions.length?'<h5>Ações propostas</h5><ul>'+actions.map(action=>'<li>'+escape(action)+'</li>').join('')+'</ul>':'')+
          '</article>').join('');
        review.hidden=false;approved=true;button.textContent='PUBLICAR PARA A EQUIPE';
        status.textContent=final?'Confira a análise e as ações antes de publicar.':
          'Confira se o texto pode ser compartilhado e se o questionário está correto.';
        return;
      }
      file.disabled=due.disabled=true;
      const failures=[];
      for(const draft of drafts){
        if(!alive())break;
        const {entry,text,questions,documentBytes,actions}=draft,id=entry.id;
        try {
          if(final)await repository.publishGraFinal({uid,id,documentBytes,text,actions,dueDate:due.value});
          else await repository.publishOccurrenceQuestionnaire({uid,id,documentBytes,description:text,questions,responsesUntil:deadline});
          onPublished(entry);
        } catch {failures.push(draft);}
      }
      if(!alive())return;
      drafts=failures;
      if(!failures.length){dialog.close();onComplete?.();return;}
      status.textContent='Publicação pendente para '+failures.map(d=>occurrenceProtocol(d.entry)).join(', ')+'. Confira a conexão ou reabra a GRA.';
    }catch(error){
      if(alive())status.textContent=error.message.startsWith('OCCURRENCE_')
        ?'Confira as perguntas e alternativas conforme o modelo Word.' :error.message;
    }finally{running=false;if(alive())button.disabled=close.disabled=file.disabled=due.disabled=false;}
  };
  dialog.showModal();
}

const graPrompt=[
  'Prepare rascunhos de análise pela equipe das notificações GRA do documento anexado, para revisão por um gestor.',
  'Entregue um arquivo Word (.docx) por GRA. A primeira linha de cada arquivo deve ser PROTOCOLO: seguida do identificador exato do registro. Depois, em linhas próprias, escreva RELATO, o texto da análise pela equipe e o questionário.',
  'Use quatro perguntas em GRA2 (Dilema Ético) e cinco nos demais grupos. Comece cada pergunta com PERGUNTA: e escreva de duas a cinco opções em linhas separadas, no formato A), B), C). Nos grupos com cinco perguntas, a última deve propor exatamente três ações de melhoria para priorização.',
  'Mantenha as perguntas neutras e as opções distintas. Use apenas os fatos do registro e indique o que permanece a confirmar. Preserve o sentido sem expor nomes, prontuários ou outros dados que identifiquem pacientes ou profissionais.',
  'O relato deve ter até 5.000 caracteres. Cada pergunta pode ter até 300 caracteres e cada opção até 300. Entregue os arquivos para conferência humana, sem publicar.'
].join('\n\n');

export function mountGraGroupDocuments(host,{items,repository,uid,current,onPublished,onComplete}) {
  const pending=items.filter(item=>!item.analysisStarted&&!item.analysisClosed);
  host.innerHTML='<div class="occurrence-result-actions">'+
    '<button type="button" class="secondary-button" data-export-group '+(!items.length?'disabled':'')+'>BAIXAR REGISTROS EM WORD</button>'+
    '<button type="button" class="secondary-button" data-gra-prompt>COPIAR PROMPT PARA IA</button>'+
    '<button type="button" class="primary-button" data-import-group '+(!pending.length?'disabled':'')+'>IMPORTAR ANÁLISES PELA EQUIPE</button></div>'+
    '<p role="status"></p>';
  const status=host.querySelector('[role=status]');
  host.querySelector('[data-gra-prompt]').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(graPrompt);
      if(current())status.textContent='Prompt copiado. Anexe ao chat somente o Word revisado, com as GRAs que deseja preparar.';
    }catch{
      if(current())downloadOccurrenceFile(graPrompt,'prompt-analise-pela-equipe-gra.txt','text/plain;charset=utf-8');
    }
  };
  host.querySelector('[data-export-group]').onclick=async event=>{
    const button=event.currentTarget;button.disabled=true;status.textContent='Preparando documento…';
    try{
      const sections=[];
      for(const item of items){
        const [{entry},context]=await Promise.all([
          repository.readOccurrenceFollowup({uid,id:item.id}),
          repository.readPreparationContext({uid,id:item.id,formId:item.formId})
        ]);
        if(!current())return;
        if(!entry)throw Error('OCCURRENCE_RECORD_NOT_FOUND');
        sections.push(occurrenceReportSection(entry,context));
      }
      downloadOccurrenceFile(occurrenceWord('Registros para preparação das GRAs',sections),'registros-gra.docx');
      status.textContent='';
    }catch{if(current())status.textContent='Não foi possível reunir os registros. Tente novamente.';}
    finally{if(current())button.disabled=false;}
  };
  host.querySelector('[data-import-group]').onclick=()=>{
    if(current())openGraWordImport(host,{records:pending,stage:'preparation',repository,uid,current,onPublished,onComplete});
  };
}

export function mountGraFinalDocumentTools(host,{entry,repository,uid,current,readResponses,onPublished,onComplete}) {
  host.innerHTML='<div class="occurrence-result-actions"><button type="button" class="secondary-button" data-export-responses>'+
    'BAIXAR RESPOSTAS EM WORD</button><button type="button" class="primary-button" data-import-result>'+
    'IMPORTAR ANÁLISE FINAL</button></div><p role="status"></p>';
  host.querySelector('[data-export-responses]').onclick=async event=>{
    const button=event.currentTarget,status=host.querySelector('[role=status]');
    button.disabled=true;
    try{
      const responses=await readResponses();
      if(current())downloadOccurrenceFile(occurrenceWord('Respostas da equipe',[occurrenceResponseSection(entry,responses)]),fileName('respostas',entry));
    }catch{if(current())status.textContent='Não foi possível baixar as respostas.';}
    finally{if(current())button.disabled=false;}
  };
  host.querySelector('[data-import-result]').onclick=()=>openGraWordImport(host,{
    records:[entry],stage:'final',repository,uid,current,onPublished,onComplete
  });
}

export function mountGraActions(host,{repository,uid,current}) {
  host.innerHTML='<h3>Ações propostas nas GRAs</h3><div data-gra-actions></div><p role="status"></p>'+
    '<button type="button" class="secondary-button" hidden>CARREGAR MAIS AÇÕES</button>';
  const list=host.querySelector('[data-gra-actions]'),status=host.querySelector('[role=status]'),more=host.querySelector('button');
  let next=null;
  async function load(){
    more.disabled=true;
    try{
      const page=await repository.listGraActions({uid,after:next});
      if(!current())return;
      next=page.next;
      list.insertAdjacentHTML('beforeend',page.entries.map(entry=>'<article><h4>'+escape(occurrenceProtocol(entry))+
        ' — '+escape(getOccurrenceForm(entry.formId)?.title||'')+'</h4>'+
        (entry.dueDate?'<p>Prazo '+escape(formatDisplayDate(entry.dueDate))+'</p>':'')+
        '<ol>'+entry.actions.map(action=>'<li>'+escape(action)+'</li>').join('')+'</ol></article>').join(''));
      more.hidden=!next;
      status.textContent=list.childElementCount?'':'Nenhuma ação publicada em GRAs.';
    }catch{if(current())status.textContent='Não foi possível consultar as ações das GRAs.';}
    finally{if(current())more.disabled=false;}
  }
  more.onclick=load;
  void load();
}

export function graDeadlineLabel(ms){return formatDisplayDateTime(new Date(ms));}

export function mountGraManagerAccess(host,{repository,uid,current}) {
  host.innerHTML='<button class="secondary-button" type="button">ACESSO DE GESTORES ÀS GRAs</button>'+
    '<div data-access-form></div><p role="status"></p>';
  const open=host.querySelector('button'),box=host.querySelector('[data-access-form]'),status=host.querySelector('[role=status]');
  open.onclick=async()=>{
    open.disabled=true;
    status.textContent='Carregando usuários…';
    try{
      const {listUserProfiles}=await import('./fi-admin-data.js');
      const users=(await listUserProfiles()).filter(user=>user.uid!==uid&&user.active===true&&user.access===true);
      if(!current())return;
      box.innerHTML='<form><label class="occurrence-field"><span>Usuário a autorizar como gestor de GRA</span>'+
        '<select name="subject" required><option value="">Selecionar usuário</option>'+
        users.sort((a,b)=>(a.displayName||a.email||'').localeCompare(b.displayName||b.email||'','pt-BR')).map(user=>
          '<option value="'+escape(user.uid)+'">'+escape(user.displayName||user.email||user.uid)+'</option>').join('')+'</select></label>'+
        '<div class="occurrence-result-actions"><button type="button" class="primary-button" data-enable disabled>AUTORIZAR</button>'+
        '<button type="button" class="secondary-button" data-disable disabled>REMOVER AUTORIZAÇÃO</button></div></form>';
      const select=box.querySelector('select'),enable=box.querySelector('[data-enable]'),disable=box.querySelector('[data-disable]');
      const lock=()=>{enable.disabled=disable.disabled=true;};
      status.textContent='';
      select.onchange=async()=>{
        lock();status.textContent='';
        const subjectUid=select.value;
        if(!subjectUid)return;
        try{
          const allowed=await repository.getGrant({uid,subjectUid,kind:'gra'});
          if(!current()||select.value!==subjectUid)return;
          enable.disabled=allowed;disable.disabled=!allowed;
          status.textContent=allowed?'Gestor autorizado.':'Sem autorização para gerir GRAs.';
        }catch{if(current())status.textContent='Não foi possível consultar a autorização.';}
      };
      async function save(enabled) {
        const subjectUid=select.value;
        if(!current()||!subjectUid)return;
        lock();select.disabled=true;
        try{
          await repository.saveGrant({uid,subjectUid,kind:'gra',enabled});
          if(current())status.textContent=enabled?'Autorização registrada.':'Autorização removida.';
        }catch{if(current())status.textContent='Não foi possível salvar a autorização.';}
        finally{
          if(current()){
            select.disabled=false;
            await select.onchange();
          }
        }
      }
      enable.onclick=()=>void save(true);
      disable.onclick=()=>void save(false);
    }catch{if(current())status.textContent='Não foi possível abrir a lista de usuários.';}
    finally{if(current())open.disabled=false;}
  };
}
