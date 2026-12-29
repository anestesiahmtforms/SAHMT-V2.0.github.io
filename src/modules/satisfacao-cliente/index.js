

import {renderReport} from './report.js';
import {recommendImprovement} from './improvement.js';

const points=n=>n.toLocaleString('pt-BR')+(n>0&&n<=1?' ponto':' pontos');
const dateLabel=day=>day.split('-').reverse().join('/');
const indicatorDirectory=family=>['qmentum','strategy','rops','others','people'].includes(family);
const phaseI='FASE I - CIÊNCIA E INTERAÇÃO';
const phaseII='FASE II - PLANO DE AÇÃO E RESULTADOS';
const errors={
  SURVEY_DOCUMENT_INVALID:'Não foi possível confirmar os dados do semestre. Confira o período, a base, o NPS e as respostas por quesito no arquivo.',
  FI_BODY_LIMIT:'Escolha um arquivo de até 5 MB.',
  FI_AI_DISABLED:'A análise está desativada. Confira a configuração da Central.',
  FI_AI_BUDGET:'Limite de análise atingido. Tente novamente mais tarde.',
  FI_AI_UNAVAILABLE:'A análise não foi concluída. Revise os dados e tente novamente.',
  FI_INPUT_INVALID:'Confira os valores e as datas da coleta.',
  SATISFACTION_COMMITMENT:'Descreva em uma frase o que você fará e quando começará.',
  SATISFACTION_DATE:'Confira a data da Fase II. A liberação só pode ocorrer a partir da data definida.',
  QUALITY_ACTION_REQUIRED:'Descreva a ação da gestão e o resultado esperado para o próximo ciclo.',
  SATISFACTION_OUTCOME_REQUIRED:'Registre o resultado final das ações antes de liberar a Fase II.',
  SATISFACTION_ANSWER_REQUIRED:'Conclua as questões da Fase I para registrar sua participação.',
  SATISFACTION_ALREADY_ANSWERED:'Sua primeira resposta já foi registrada. Reabra o indicador para conferir o resultado.',
  SATISFACTION_UNPUBLISHED:'Não há resultado publicado para este semestre. Escolha outro período.',
  SATISFACTION_CHANGED:'Houve uma atualização. Reabra o semestre para conferir os dados.',
  SATISFACTION_MINIMUM:'A nota ficou abaixo do mínimo da Central. Reabra o semestre.',
  SATISFACTION_DUPLICATE:'Este texto já foi registrado nesta etapa.',
  SATISFACTION_LIMIT:'O limite deste semestre foi atingido. Avise a administração.',
  FI_SCORING_UNAVAILABLE:'A Central de Pontuação não confirmou as regras. Tente novamente.',
  FI_ACTION_SELF_REVIEW:'Outra pessoa autorizada deve avaliar sua participação.',
  FI_ACTION_MEMBER_NOT_ELIGIBLE:'Cadastro indisponível. Confira a situação do participante.',
  FI_FORBIDDEN:'Seu perfil não está autorizado para esta operação.',
  FOLDER_DISABLED:'A pasta está temporariamente desativada.'
};

export function mount(panel,context){
  return mountIndicator(panel,context);
}

export function mountIndicator(panel,{signal,isCurrent,request,activityButton,attachYearPicker,uid,customerEntry=false,requiredPhase=null,quarterly=null},indicators=null){
  let indicatorTitle='';
  const doc=panel.ownerDocument;
  const make=(tag,value='',cls='')=>{
    const el=doc.createElement(tag);
    el.textContent=value;
    if(cls)el.className=cls;
    return el;
  };
  const button=(label,click,cls='sat-secondary')=>{
    const el=make('button',label,cls);
    el.type='button';
    el.onclick=click;
    return el;
  };
  const field=(label,control)=>{
    const el=make('label',label);
    control.setAttribute('aria-label',label);
    el.append(control);
    return el;
  };
  const area=(placeholder,max=1000)=>{
    const el=make('textarea');
    el.maxLength=max;
    el.rows=4;
    el.required=true;
    el.placeholder=placeholder;
    return el;
  };
  const option=(title,id)=>Object.assign(make('option',title),{value:id});
  const modal=make('dialog','','sat-dialog'),head=make('header','','sat-head');
  const title=make('h2','Pesquisa de Satisfação do Cliente');
  const heading=make('div','','sat-heading'),edition=make('span');
  modal.setAttribute('aria-labelledby','sat-title');
  title.id='sat-title';
  edition.id='sat-edition';
  modal.setAttribute('aria-describedby',edition.id);
  const main=make('div','','sat-scroll'),foot=make('footer','','sat-footer');
  const status=make('div','','sat-status');
  status.setAttribute('role','status');
  const score=make('dialog','','sat-score');
  score.setAttribute('aria-labelledby','sat-score-title');
  const scoreStatus=make('div','','sat-status');
  scoreStatus.setAttribute('role','alert');
  const perAnswer=()=>points(state.pointsPerCorrect??1)+' por acerto';
  let state,period,people,paper,busy=false,screen='choose',returnScroll=0;
  let draft='',planDraft=null,choice=null,reviewAnswer=false;
  const year=make('input');
  Object.assign(year,{type:'number',inputMode:'numeric',min:'2000',max:'2099',step:'1',required:true});
  year.id='sat-year';
  const yearLabel=make('label','Ano');
  yearLabel.append(year);
  const yearGroup=make('div','','sat-year');
  yearGroup.append(yearLabel);
  attachYearPicker(year,{startCurrent:true});
  const parent=indicators?'#/management-hub/results':'#/management-hub/qualityIndicators';
  const exit=()=>{if(quarterly)return quarterly.close();if(isCurrent())doc.defaultView.location.hash=requiredPhase?(requiredPhase.menu||'#/home'):parent;};
  function back(){
    if(screen==='choose')return exit();
    if(screen==='data')return choose();
    if(screen==='entry'&&!busy)return choose(true);
    if(busy)return;
    if(screen==='report'&&(requiredPhase||quarterly))return exit();
    if(screen==='report')choose();
    else show('report');
  }
  const goBack=button('Voltar',back);
  const close=button('×',exit);
  close.setAttribute('aria-label','Sair');
  close.title='Sair';
  const reload=button('Atualizar',()=>run(async()=>{
    const result=await request('satisfaction.open',{period});
    if(!isCurrent())return;
    state=result;people=null;planDraft=null;
    paper=renderReport(doc,state.blocks,period);
    show(state.manage?'manage':'report',true);
  },{read:true}));
  function navigation(){
    const managing=screen==='manage'&&!state?.cycle?.personalPrompt;
    modal.classList.toggle('sat-compact',!managing&&screen!=='report');
    head.replaceChildren(heading);
    goBack.textContent=managing?'Voltar ao resultado':'Voltar';
    foot.replaceChildren(goBack);
    if(managing){
      head.append(close);
      foot.append(reload);
    }
  }
  heading.append(title,edition);
  modal.append(head,main,status,foot);
  panel.append(modal,score);
  modal.addEventListener('cancel',e=>{e.preventDefault();back();},{signal});
  score.addEventListener('cancel',e=>{if(busy)e.preventDefault();},{signal});
  async function run(work,{read=false}={}){
    if(busy||!isCurrent())return;
    busy=true;
    main.inert=true;
    goBack.disabled=true;
    scoreStatus.textContent='';
    status.textContent='Aguarde…';
    try{
      await work();
      if(isCurrent()&&status.textContent==='Aguarde…')status.textContent='';
    }catch(e){
      if(!isCurrent())return;
      status.textContent='';
      const interrupted=e?.code==='INDICATOR_TIMEOUT'||e?.name==='AbortError';
      const message=errors[e?.code]||(read?
        (interrupted?'A conexão foi interrompida ou demorou para responder. Tente novamente.':'Não foi possível carregar o resultado. Tente novamente.'):
        'Não foi possível confirmar a operação. Reabra o semestre e confira antes de repetir.');
      (score.open?scoreStatus:status).textContent=indicators?message.replace('semestre','indicador'):message;
    }finally{
      busy=false;
      main.inert=false;
      goBack.disabled=false;
    }
  }
  const collection=(period,mode,extra={})=>request('satisfaction.collection',{period,mode,version:0,published:false,uid:null,data:null,...extra});
  function editSemester(key){
    if(busy||!year.reportValidity())return;
    const target=year.value+'-'+key;
    void run(async()=>{
      const info=await collection(target,'read');
      if(!isCurrent())return;
      screen='entry';
      navigation();
      title.textContent='Entrada de dados';
      edition.textContent=key+'º semestre de '+year.value;
      const form=make('form','','sat-entry');
      const stamp={version:info.version,published:info.published};
      let savedManager=info.manager?.uid||'',managerSelect;
      if(info.admin&&!info.locked){
        const select=make('select');
        select.append(option('Sem gestor indicado',''));
        for(const p of info.people)select.append(option(p.name,p.uid));
        if(info.manager&&!info.people.some(p=>p.uid===info.manager.uid))select.append(option(info.manager.name,info.manager.uid));
        select.value=savedManager;
        managerSelect=select;
        form.append(field('Gestor responsável',select),button('Salvar gestor',()=>run(async()=>{
          await collection(target,'assign',{...stamp,uid:select.value||null});
          if(!isCurrent())return;
          stamp.version++;
          savedManager=select.value;
          status.textContent=select.value?'Gestor indicado para este semestre.':'Indicação removida.';
        })));
      }else form.append(make('p','Gestor responsável · '+(info.manager?.name||'Sem indicação')));
      main.replaceChildren(form);
      main.scrollTop=0;
      form.onsubmit=e=>e.preventDefault();
      if(info.published){
        form.append(make('p','Relatório já publicado. Os dados e as participações estão preservados.'));
        return;
      }
      const file=Object.assign(make('input'),{type:'file',required:true,accept:'.pdf,.docx,.xlsx,.csv'});
      form.append(field('Relatório da pesquisa',file),
        make('small','PDF, Word (.docx), Excel (.xlsx) ou CSV · até 5 MB. Envie somente resultados consolidados, sem dados pessoais. Em planilhas, mantenha os totais nas primeiras 1.000 linhas de cada aba.'),
        make('small','Inclua o período da coleta, total de pacientes, promotores, neutros, detratores, manifestações e respostas sobre segurança, recuperação e orientações.'));
      const publish=button('Enviar arquivo e gerar a Fase I',()=>{
        if(!form.reportValidity())return;
        if(managerSelect&&managerSelect.value!==savedManager){status.textContent='Salve a alteração do gestor antes de publicar.';return;}
        const source=file.files[0],ext=source.name.split('.').pop().toLowerCase();
        if(!source.size||source.size>5242880||!['pdf','docx','xlsx','csv'].includes(ext)){
          status.textContent='Escolha um PDF, DOCX, XLSX ou CSV válido de até 5 MB.';return;
        }
        if(!doc.defaultView.confirm('Analisar o documento e publicar a Fase I do '+key+'º semestre de '+year.value+' para os usuários autorizados? Confira se o arquivo está sem dados pessoais.'))return;
        void run(async()=>{
          status.textContent='Lendo o arquivo e preparando gráficos, análise e questões…';
          const content=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result.split(',')[1]);
            reader.onerror=reject;
            reader.readAsDataURL(source);
          });
          if(!isCurrent())return;
          await collection(target,'publish',{...stamp,data:{ext,content}});
          if(!isCurrent())return;
          choose();
          status.textContent='Fase I publicada para o '+key+'º semestre de '+year.value+'.';
        });
      },'sat-primary');
      form.append(publish);
    },{read:true});
  }
  function choose(dataMode=false){
    screen=dataMode?'data':'choose';
    state=paper=people=null;
    draft='';
    choice=null;reviewAnswer=false;
    planDraft=null;
    returnScroll=0;
    modal.dataset.view=screen;
    status.textContent='';
    title.textContent=indicators?'Indicadores da Gestão Administrativa':'Pesquisa de Satisfação do Cliente';
    edition.textContent=indicators?'PAINEL DE INDICADORES · SAHMT':'QUALIDADE ASSISTENCIAL · SAHMT';
    navigation();
    if(dataMode)title.textContent='Entrada de dados';
    const pick=make('section','','sat-pick');
    const label=make('h3',indicators?'Resultados gerais':'Semestre');
    label.id=indicators?'sat-indicators':'sat-semester';
    const choices=make('div','',indicators?'sat-indicators':'sat-semesters');
    choices.setAttribute('role','group');
    choices.setAttribute('aria-labelledby',label.id);
    function openReport(key,caption){
      if(busy||!year.reportValidity())return;
      const cycle=year.valueAsNumber;
      period=quarterly?quarterly.period:indicators?'pessoas-'+cycle+'-'+key:cycle+'-'+key;
      indicatorTitle=caption;
      void run(async()=>{
        const result=await request('satisfaction.open',{period});
        if(!isCurrent())return;
        state=result;
        paper=renderReport(doc,state.blocks,period);
        show('report');
      },{read:true});
    }
    if(quarterly){
      year.value=String(quarterly.year);
      title.textContent=quarterly.title;
      label.textContent=quarterly.label;
      const load=()=>openReport(quarterly.id,quarterly.title);
      choices.append(button('Tentar novamente',load,'sat-primary'));
      pick.append(label,choices);
      main.replaceChildren(pick);
      load();
      return;
    }
    if(requiredPhase?.report){
      const report=requiredPhase.report;
      year.value=report.cycle.slice(0,4);
      attachYearPicker(year);
      const caption=indicators?indicators.find(([key])=>key===report.key)?.[1]:report.label;
      label.textContent=report.label;
      if(!caption){
        choices.append(make('p','Este indicador não está disponível.'));
      }else{
        const retry=()=>openReport(report.key,caption);
        choices.append(button('Tentar novamente',retry,'sat-primary'));
        pick.append(label,choices);
        main.replaceChildren(pick);
        retry();
        return;
      }
      pick.append(label,choices);
      main.replaceChildren(pick);
      return;
    }
    if(requiredPhase){
      title.textContent='Fase I · Ciência obrigatória';
      label.textContent='Ciências obrigatórias';
      pick.append(label,choices);
      main.replaceChildren(pick);
      const loadPhase=()=>void run(async()=>{
        const result=await request('satisfaction.phaseStatus',{id:requiredPhase.id});
        if(!isCurrent())return;
        if(result.unavailable){
          label.textContent=result.reason==='PHASE_CLOSED'?'O período de interação foi encerrado.':'Há uma pesquisa indisponível. Tente novamente mais tarde.';
          return;
        }
        const done=new Set(result.items.filter(item=>item.completed).map(item=>item.id));
        const closed=new Set(result.items.filter(item=>item.closed).map(item=>item.id));
        choices.replaceChildren();
        label.textContent=done.size+' de '+requiredPhase.entries.length+' ciências registradas';
        for(const entry of requiredPhase.entries){
          const complete=done.has(entry.id);
          const btn=button('',()=>{if(isCurrent())doc.defaultView.location.hash=entry.hash;},
            'sat-phase '+(complete?'sat-completed':closed.has(entry.id)?'sat-locked':'sat-pending'));
          btn.dataset.progressColor=complete?'green':result.items.find(i=>i.id===entry.id)?.started?'yellow':'red';
          btn.disabled=closed.has(entry.id)&&!complete;
          btn.append(make('strong',entry.label),make('span',complete?'✓ Ciência registrada':btn.disabled?'Interação encerrada':'Pendente · Ver resultado'));
          choices.append(btn);
        }
      },{read:true});
      choices.append(button('Tentar novamente',loadPhase,'sat-primary'));
      loadPhase();
      return;
    }
    for(const [key,caption] of indicators||[[1,'Primeiro semestre'],[2,'Segundo semestre']]){
      const choice=button(caption,()=>dataMode?editSemester(key):openReport(key,caption),'sat-primary');
      const mark=()=>{
        const y=year.valueAsNumber;
        choice.dataset.progressYear=String(y);
        choice.dataset.indicatorProgress='period:'+(indicators?'pessoas-'+y+'-'+key:y+'-'+key);
      };
      if(dataMode)choice.disabled=true;
      if(!dataMode){mark();year.addEventListener('change',mark,{signal});}
      const entry=indicators&&activityButton?activityButton(key,choice):choice;
      if(entry)choices.append(entry);
    }
    if(!choices.childElementCount)choices.append(make('p','Nenhum indicador disponível neste momento.'));
    year.oninput=()=>{status.textContent='';};
    pick.append(yearGroup,label,choices);
    main.replaceChildren(pick);
    if(customerEntry&&!indicators&&!requiredPhase&&!quarterly){
      const entryButton=button('ENTRADA DE DADOS',()=>choose(true),'sat-data-button');
      let seq=0;
      const refresh=async()=>{
        const token=++seq;
        entryButton.remove();
        if(dataMode)for(const el of choices.children)el.disabled=true;
        if(!year.checkValidity())return;
        const valid=()=>isCurrent()&&token===seq&&main.contains(pick);
        try{
          const access=await collection(year.value+'-1','access');
          if(!valid())return;
          if(dataMode){
            [...choices.children].forEach((b,i)=>{b.disabled=!access.allowed.includes(i+1);});
            if(!access.allowed.length)status.textContent='Nenhum semestre atribuído neste ano.';
          }else if(access.allowed.length)pick.prepend(entryButton);
        }catch{if(valid())status.textContent='Não foi possível verificar o acesso aos dados. Volte e tente novamente.';}
      };
      year.onchange=refresh;
      year.oninput=()=>{status.textContent='';entryButton.remove();seq++;if(dataMode)for(const el of choices.children)el.disabled=true;};
      void refresh();
    }
  }
  function write(action,input,after=()=>show(screen,true)){
    return run(async()=>{
      const result=await request('satisfaction.'+action,{period,...input});
      if(!isCurrent())return;
      state={...state,...result};
      doc.dispatchEvent(new CustomEvent('indicator-updated'));
      if(result.blocks)paper=renderReport(doc,state.blocks,period);
      if(!state.manage){people=null;planDraft=null;}
      after();
    });
  }
  function acknowledgeActions(){
    if(state.actionsPoints!=null){
      const confirmation=make('p','✓ Ciência registrada','sat-confirm');
      confirmation.setAttribute('role','status');
      return confirmation;
    }
    return button('Estou ciente do resultado apresentado',()=>write('ack',{stage:'actions'},()=>{
      returnToPhases('Ciência registrada.');
    }),'sat-primary');
  }
  function returnToPhases(message){
    show('report');
    status.textContent=message;
    const end=main.querySelector('.sat-end');
    main.scrollTop+=end.getBoundingClientRect().top-main.getBoundingClientRect().top-8;
  }
  function evaluate(kind,item){
    const collective=kind==='group';
    const rule=state.policies[collective?'comment':kind],minimum=Math.max(kind==='action'?.01:0,rule.minimumPoints);
    const h=make('h3',item.name);
    h.id='sat-score-title';
    const input=make('input');
    Object.assign(input,{type:'number',min:String(minimum),max:'1000',step:'0.01',required:true,inputMode:'decimal'});
    const form=make('form');
    const save=make('button','Confirmar pontuação','sat-primary');
    save.type='submit';
    const cancel=button('Cancelar',()=>{if(!busy)score.close();});
    form.append(make('span',collective?'FASE I · GRUPO':kind==='action'?'AÇÃO CONCLUÍDA':state.cycle?.personalPrompt?'NOTA EXTRA INDIVIDUAL':'SUGESTÃO DE MELHORIA','sat-kicker'),h,make('p',item.text),
      field('Pontos · mínimo de '+minimum.toLocaleString('pt-BR'),input),scoreStatus,save,cancel);
    scoreStatus.textContent='';
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!form.reportValidity()||busy)return;
      save.disabled=cancel.disabled=true;
      const data={points:input.valueAsNumber,ruleVersion:rule.ruleVersion};
      await write(collective?'groupGrade':'score',collective?{...data,version:state.version}:{...data,kind,id:item.id},()=>{
        score.close();
        show(screen,true);
        status.textContent=collective?'Nota geral aplicada a quem concluiu.':'Pontuação registrada para '+item.name+'.';
        if(collective)clearSheets?.reveal(main.querySelector('.sat-engagement .sat-confirm:last-child'));
      });
      save.disabled=cancel.disabled=false;
    };
    score.replaceChildren(form);
    score.showModal();
    input.focus();
  }
  function person(item,kind){
    const box=make('div','','sat-person');
    if(item.canScore&&(kind==='comment'||screen==='manage'&&item.finishedAt)){
      const b=button(item.name,()=>evaluate(kind,item),'sat-name');
      b.setAttribute('aria-label','Pontuar '+item.name);
      box.append(b,make('small',state.cycle?.personalPrompt?'Clique no nome para dar nota extra':'Clique no nome para pontuar'));
    }else box.append(make('strong',item.name));
    if(item.points!=null)box.append(make('span',(item.points>0?'+':'')+points(item.points),'sat-badge'));
    else if(state.manage&&item.mine&&(kind==='comment'||screen==='manage'))box.append(make('small','A avaliação cabe a outro gestor ou administrador.'));
    return box;
  }
  function feed(){
    if(!state.comments.length)return;
    const section=make('section','','sat-box sat-feed');
    section.append(make('h3',state.cycle?.personalPrompt?'Compromissos pessoais da equipe':'Interações e sugestões da equipe'));
    for(const item of state.comments.slice().reverse()){
      const card=make('article','','sat-row');
      if(item.stage==='actions')card.append(make('small','Histórico das ações de melhoria'));
      card.append(person(item,'comment'),make('p',item.text));
      section.append(card);
    }
    main.append(section);
  }
  function participationManagement(){
    const c=state.cycle;
    if(!state.manage||!c?.personalPrompt)return;
    const s=c.stats,box=make('section','','sat-box sat-engagement');
    main.append(box);
    box.append(make('h3','Gestão da Fase I'),make('p',s.completed+' participações completas · '+(s.started-s.completed)+' em andamento'));
    if(s.total){
      box.append(make('strong','Acertos do grupo · '+s.percent.toLocaleString('pt-BR')+'%'),
        make('small',s.hits+' acertos em '+s.total+(c.closed&&c.qualityClosure?' respostas de quem concluiu a Fase I.':' respostas. Inclui as respostas de quem ainda não concluiu.')));
      const details=make('details','','sat-quiz-review');
      details.append(make('summary','Acertos por pergunta'));
      for(const q of s.questions){
        const line=make('article');
        line.append(make('p',q.prompt),make('strong',q.total?q.hits+' acertos em '+q.total+' respostas · '+q.percent.toLocaleString('pt-BR')+'%':'Sem respostas'));
        details.append(line);
      }
      box.append(details);
    }
    const prompts=make('details','','sat-quiz-review');
    prompts.append(make('summary','Orientações ativas das duas fases'));
    for(const text of c.prompts)prompts.append(make('article',text));
    box.append(prompts);
    if(!c.closed){
      const close=button('Encerrar interação da Fase I',()=>{
        if(!doc.defaultView.confirm('Encerrar a Fase I e gerar a análise da Fase II? As respostas e os compromissos serão fechados. Participações incompletas · '+(s.started-s.completed)+'.'))return;
        write('closePhase',{version:state.version},()=>show('manage'));
      },'sat-primary');
      close.disabled=!s.completed;
      box.append(close,make('small','A nota geral ficará disponível depois do encerramento e da análise das participações.'));
    }else{
      box.append(make('p','Fase I encerrada','sat-confirm'),make('h4','Análise do grupo'),make('p',c.actionOne),make('p',c.synthesis));
      if(c.analysisSource==='local')box.append(make('small','Resumo local disponível. A análise da Central ainda não foi concluída.'),
        button('Tentar análise da Central novamente',()=>write('retryAnalysis',{version:state.version})));
    }
    if(c.grade)box.append(make('strong','Nota geral aplicada · '+points(c.grade.points)+' por participante ('+c.grade.count+')','sat-confirm'));
    else{
      const grade=button('Nota Geral de Participação',()=>evaluate('group',{
        name:'Nota Geral de Participação',text:'Após ler a análise e os compromissos, defina uma nota igual para as '+s.completed+' pessoas que concluíram. Ela será somada aos acertos e às notas extras uma única vez.'}));
      grade.disabled=!c.closed;
      box.append(grade);
    }
  }
  function resultsOfParticipation(manage){
    const c=state.cycle;
    if(!c.closed){
      main.append(make('p','Aguardando o encerramento da Fase I.','sat-box'),button('Abrir Fase I',()=>show('participation')));
      if(manage)assignments();
      return;
    }
    const box=make('section','','sat-box sat-engagement');
    main.append(box);
    const action=make('article','','sat-action-one');
    action.append(make('small',c.qualityClosure?'AÇÃO 1 · EQUIPE':'AÇÃO 1 · PARTICIPAÇÃO CONFIRMADA'),
      make('h3','Conscientização e compromisso pessoal de melhoria'),make('p',c.actionOne),
      make('small','A participação registra a intenção de agir. A melhoria do indicador depende de nova verificação.'));
    box.append(make('h3','Resultados das ações'),action,make('h4','Análise final da equipe'),make('p',c.synthesis));
    if(manage){
      if(c.analysisSource==='local')box.append(make('small','Resumo local. Você pode repetir a análise da Central na Fase I.'));
      box.append(button('Ver contribuições e nota geral na Fase I',()=>show('participation')));
    }
    if(state.released){
      if(c.extra)box.append(make('h4',c.qualityClosure?'AÇÃO II · ADMINISTRADOR OU GESTOR':'Ações extras da gestão'),make('p',c.extra));
      if(c.expected)box.append(make('h4','Resultados esperados para o próximo ciclo'),make('p',c.expected));
      box.append(make('p','Prazo definido · '+dateLabel(c.deadline)));
      if(c.outcome)box.append(make('h4','Resultados e evidências'),make('p',c.outcome));
      box.append(acknowledgeActions());
      return;
    }
    if(!manage)return;
    const form=make('form'),extra=area('O que será feito, por quem, onde, como e com quais recursos? Qual medida será acompanhada?',3000);
    const outcome=area('O que foi realizado? Registre as evidências, a medição e o efeito observado, quando disponíveis.',3000);
    const expected=area('Qual mudança a equipe espera observar na próxima medição? Descreva a meta, o indicador e como será verificado.',3000);
    expected.value=c.expected||'';
    extra.value=c.extra;outcome.value=c.outcome;
    extra.required=outcome.required=false;
    const day=Object.assign(make('input'),{type:'date',min:c.deadline<state.today?c.deadline:state.today,max:'2099-12-31',value:c.deadline,required:true});
    function save(finalize){
      extra.required=expected.required=finalize&&!!c.qualityClosure;
      outcome.required=!c.qualityClosure&&finalize&&!!extra.value.trim();
      if(!form.reportValidity())return;
      if(finalize&&!doc.defaultView.confirm('Finalizar as ações e liberar a Fase II para ciência da equipe? O conteúdo ficará fechado para edição.'))return;
      write(finalize?'finalize':'saveImprovements',{version:state.version,extra:extra.value.trim(),...(c.qualityClosure?{expected:expected.value.trim()}:{}),deadline:day.value,outcome:outcome.value.trim()},()=>{
        show('manage',!finalize);
        status.textContent=finalize?'Resultado liberado para ciência.':'Prazo e ações salvos.';
      });
    }
    if(c.qualityClosure){
      form.append(make('h3','AÇÃO II · ADMINISTRADOR OU GESTOR'));
      if(c.suggestedPlan)form.append(make('p','Proposta de ações para revisão. Você pode editar as ações, os prazos e os resultados esperados antes de salvar.','sat-confirm'));
      if(extra.value||expected.value)extra.rows=expected.rows=7;
      form.append(field('Ações da gestão',extra),field('Resultados esperados para o próximo ciclo',expected));
    }
    else form.append(field('Ações extras da gestão (opcional)',extra));
    form.append(
      field('Prazo para as ações',day),make('small','Prazo inicial de 90 dias a partir do encerramento. Você pode reduzir ou ampliar.'+(c.qualityClosure?' Se alterar o prazo geral, revise também as datas no texto das ações.':'')),
      field(c.qualityClosure?'Resultados e evidências já disponíveis (opcional)':'Resultados e evidências das ações extras',outcome),button('Salvar ações e prazo',()=>save(false)),
      button(c.qualityClosure?'Finalizar Fase II e liberar para ciência':'Finalizar ações de melhoria e liberar para ciência',()=>save(true),'sat-primary'));
    box.append(form);
    assignments();
  }
  function participation(){
    const c=state.cycle,personal=c?.personalPrompt;
    if(personal&&c.closed&&!c.participated){
      main.append(make('p','A interação da Fase I foi encerrada.','sat-box'));
      participationManagement();feed();return;
    }
    const section=make('section','','sat-box sat-participation');
    const quiz=state.phaseI;
    const complete=quiz&&!quiz.next;
    if(quiz&&state.blocks?.some(b=>b.part==='analysis'))section.append(make('h3','3. Perguntas direcionadas','sat-stage'));
    const q=quiz?(reviewAnswer||complete?quiz.feedback.at(-1):quiz.next):state.question;
    if(!q||q.closed){
      section.append(make('p',q?.closed?'Você já participou desta edição.':'A pergunta desta edição ainda não foi publicada.'));
      main.append(section);
      return;
    }
    const answered=Number.isInteger(q.choice);
    const form=make('form'),input=area(personal?'A partir de agora, eu vou… Começarei… Vou acompanhar…':'Conte o que você sugere e por que isso é importante.');
    const send=make('button',answered?(personal?'Registrar meu compromisso':'Enviar sugestão'):quiz?'Confirmar resposta':'Enviar resposta','sat-primary');
    send.type='submit';
    const prompt=make('h3',q.prompt,'sat-question');
    prompt.id='sat-question';
    if(quiz){
      const number=quiz.feedback.length+Number(!answered);
      const progress=make('div','','sat-quiz-progress');
      progress.append(make('strong','Questão '+number+' de '+quiz.total),
        make('span',complete?'Total · '+points(quiz.points):'Até agora · '+points(quiz.points)));
      section.append(progress);
    }
    section.append(prompt);
    function sync(){
      draft=input.value;
      send.disabled=answered?!draft.trim():!Number.isInteger(choice);
    }
    if(!answered){
      section.append(make('small',state.unscored?'Participação sem pontuação · Uma única tentativa.':quiz?perAnswer()+' · Uma única tentativa.':'Escolha uma alternativa. Você tem uma única tentativa.'));
      const choices=make('div','','sat-options');
      choices.setAttribute('role','radiogroup');
      choices.setAttribute('aria-labelledby',prompt.id);
      q.options.forEach((name,i)=>{
        const row=make('label','','sat-option'),radio=make('input');
        Object.assign(radio,{type:'radio',name:'priority',value:String(i),required:true,checked:choice===i});
        radio.onchange=()=>{choice=i;sync();};
        row.append(radio,make('span',(quiz?'ABCD'[i]+') ':'')+name));
        choices.append(row);
      });
      form.append(choices,send);
      section.append(form);
      const review=button('Rever resultados',()=>{
        show('report');
        main.scrollTop=0;
      },'sat-review');
      section.append(review);
    }else{
      const right=q.choice===q.correct;
      const feedback=make('div','',right?'sat-answer sat-right':'sat-answer sat-wrong');
      feedback.setAttribute('role','status');
      feedback.append(make('strong',(right?'Você acertou':quiz?'Você errou':'Você não acertou')+' · '+points(q.earned)));
      if(!right)feedback.append(make('p','Sua escolha foi “'+q.options[q.choice]+'”.'));
      feedback.append(make('p','Resposta correta · '+q.options[q.correct]),make('p',q.explanation));
      if(q.priorCredit)feedback.append(make('small','O crédito anterior desta edição foi preservado.'));
      section.append(feedback);
      if(quiz&&!complete){
        section.append(button('Próxima questão',()=>{
          reviewAnswer=false;choice=null;show('participation');
        },'sat-primary'));
        main.append(section);
        if(personal&&state.manage){participationManagement();feed();}
        return;
      }
      if(complete){
        const review=make('details','','sat-quiz-review');
        const hits=quiz.feedback.filter(a=>a.correct===a.choice).length;
        review.append(make('summary','Rever respostas · '+hits+' de 4 acertos'));
        quiz.feedback.forEach((a,i)=>{
          const item=make('article');
          item.append(make('strong',(i+1)+'. '+a.prompt),
            make('p','Você marcou “'+a.options[a.choice]+'”.'),
            make('p',a.choice===a.correct?'Você acertou.':'Resposta correta · '+a.options[a.correct]),
            make('p',a.explanation));
          review.append(item);
        });
        section.append(review);
      }
      if(personal&&c.participated){
        section.append(make('p','✓ Compromisso registrado. Participação concluída.','sat-confirm'));
        if(c.grade&&!state.unscored)section.append(make('p','Nota geral de participação · '+points(c.grade.points)));
        main.append(section);participationManagement();feed();return;
      }
      if(state.cycle?.closed){
        section.append(make('h3','4. Sua contribuição','sat-stage'),make('p','O período para sugestões foi encerrado.'));
        main.append(section);
        return;
      }
      input.required=!!personal;
      input.rows=personal?5:3;
      input.value=draft;
      input.oninput=sync;
      const description=personal?'Meu compromisso pessoal':'Interação e sugestões';
      const label=make('label'),caption=make('span',description);
      input.setAttribute('aria-label',description);
      caption.append(make('small',personal?' (obrigatório)':' (opcional)'));
      label.append(caption,input);
      const invite=make('p',personal||'Qual ação de melhoria você prioriza para estes resultados dos indicadores?','sat-team-invite');
      invite.id='sat-team-invite';
      input.setAttribute('aria-describedby',invite.id);
      if(quiz)form.append(make('h3','4. Sua contribuição','sat-stage'));
      if(personal&&indicatorDirectory(quarterly?.family)){
        const guidance=make('small','Escolha um resultado do gráfico. Diga o que você fará, quando começará e como vai acompanhar o efeito. Sugira também uma mudança que a equipe possa testar.');
        guidance.id='sat-personal-guidance';
        input.setAttribute('aria-describedby',invite.id+' '+guidance.id);
        input.placeholder='Eu me comprometo a… Vou começar em… Vou conferir… Sugiro que a equipe…';
        form.append(invite,guidance);
      }else form.append(invite);
      form.append(label,make('small',personal?'A equipe verá seu nome e seu compromisso. Evite dados pessoais e não identifique pacientes ou colegas.':'A equipe verá seu nome e sua sugestão. A gestão poderá pontuá-la mesmo em caso de erro. Evite identificar pacientes ou colegas.'),send);
      section.append(form);
    }
    sync();
    const key=crypto.randomUUID();
    form.onsubmit=e=>{
      e.preventDefault();
      if(send.disabled||busy)return;
      if(answered){
        write('comment',{stage:'result',text:input.value.trim(),key},()=>{
          draft='';
          show('participation');
          if(personal){
            doc.defaultView.dispatchEvent(new doc.defaultView.Event('communication:activity-completed'));
            doc.defaultView.dispatchEvent(new doc.defaultView.CustomEvent('sahmt-ane-confirmed',{detail:{period}}));
          }
          status.textContent=personal?'Participação registrada.':'Sugestão publicada.';
        });
      }else{
        write('answer',{questionId:q.id,choice},()=>{
          const result=state.phaseI?.feedback?.at(-1)??state.question;
          draft='';choice=null;reviewAnswer=!!state.phaseI;
          show('participation');
          if(Number.isInteger(result?.choice)&&Number.isInteger(result.correct)){
            const win=doc.defaultView;
            win.dispatchEvent(new win.CustomEvent('sahmt-answer-feedback',{detail:{correct:result.choice===result.correct}}));
          }
          if(!personal&&!state.phaseI?.next){
            doc.defaultView.dispatchEvent(new doc.defaultView.Event('communication:activity-completed'));
            doc.defaultView.dispatchEvent(new doc.defaultView.CustomEvent('sahmt-ane-confirmed',{detail:{period}}));
          }
        });
      }
    };
    main.append(section);
    participationManagement();
    if(answered||personal&&state.manage)feed();
  }
  function questionEditor(){
    const section=make('section','','sat-box');
    const form=make('form');
    form.append(make('h3','Quatro questões para a Fase I'),
      make('p','Escolha os pontos que mais preocupam a equipe. Use os dados da pesquisa para explicar cada resposta.'));
    const fields=Array.from({length:4},(_,i)=>{
      const group=make('fieldset','','sat-question-editor');
      group.append(make('legend','Questão '+(i+1)));
      const prompt=area('O que chamou a atenção nas respostas?',400);
      const explanation=area('Que resultado ajuda a entender a resposta?',800);
      const correct=make('select');
      correct.required=true;
      correct.append(option('Escolha a resposta correta',''));
      group.append(field('Pergunta',prompt));
      const options=Array.from('ABCD',(letter,index)=>{
        const input=make('input');
        input.required=true;
        input.maxLength=180;
        const label='Alternativa '+letter;
        correct.append(option(label,String(index)));
        group.append(field(label,input));
        return input;
      });
      group.append(field('Resposta correta',correct),field('Explicação',explanation));
      form.append(group);
      return ()=>({prompt:prompt.value.trim(),options:options.map(el=>el.value.trim()),
        correct:Number(correct.value),explanation:explanation.value.trim()});
    });
    const personalPrompt=area('Cite o problema do gráfico. O que você fará pessoalmente para melhorá-lo, a partir de quando e como acompanhará a mudança?',500);
    form.append(field('Pergunta aberta sobre o problema prioritário',personalPrompt));
    const save=make('button','Publicar as quatro questões','sat-primary');
    save.type='submit';
    form.append(make('small','Confira antes de publicar. A ordem das perguntas e das alternativas muda para cada pessoa.'),save);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!form.reportValidity()||busy)return;
      const items=fields.map(read=>read());
      const distinct=texts=>new Set(texts.map(t=>t.toLowerCase().replace(/\s+/g,' '))).size===4;
      if(!distinct(items.map(q=>q.prompt))||items.some(q=>!q.prompt||!q.explanation||q.options.some(o=>!o)||!distinct(q.options))){
        status.textContent='Revise as quatro perguntas. Cada uma precisa de quatro opções diferentes e uma explicação.';return;
      }
      write('question',{items,personalPrompt:personalPrompt.value.trim(),version:state.version},()=>{
        show('report');status.textContent='As quatro questões estão disponíveis para a equipe.';
      });
    };
    section.append(form);
    main.append(section);
  }
  function phase(label,target,done,detail,locked=false){
    const btn=button('',()=>show(target),'sat-phase '+(locked?'sat-locked':done?'sat-completed':'sat-pending'));
    const first=label===phaseI;
    const closed=!!state.cycle?.closed||state.released;
    const finished=state.manage?(first?closed:state.released):done;
    const started=state.manage?(first?!!(state.cycle?.stats?.started||state.cycle?.completed||state.phaseI?.feedback?.length||Number.isInteger(state.question?.choice)):closed||state.actions?.length>0):
      first&&(state.phaseI?.feedback?.length>0||Number.isInteger(state.question?.choice));
    btn.dataset.progressColor=finished?'green':started?'yellow':'red';
    btn.setAttribute('aria-description',finished?'Concluído':started?'Em andamento':'Não iniciado');
    if(state.manage&&finished)detail=first?'Interação encerrada':'Ações finalizadas e resultado liberado';
    if(!locked&&!done&&!state.manage&&!state.functionalOnly&&(first?!closed&&state.question?.closed!==true:state.released)){
      btn.dataset.aneKey=period+(first?'|1':'|2');
      btn.dataset.anePending=title.textContent+' · '+(first?'Fase I':'Fase II');
    }
    btn.disabled=locked;
    btn.append(make('strong',label),make('span',detail));
    return btn;
  }
  function reportIndex(){
    const sections=[...paper.querySelectorAll('section')];
    if(sections.length<4)return;
    const nav=make('nav','','sat-report-index');
    nav.setAttribute('aria-label','Índice da pesquisa');
    const jump=make('select');
    jump.setAttribute('aria-label','Ir para uma seção da pesquisa');
    jump.append(option('Ir para uma seção da pesquisa…',''),option('Início do relatório','top'));
    sections.forEach((section,i)=>jump.append(option(section.querySelector('h3').textContent,String(i))));
    if(!state.reviewOnly)jump.append(option('Interação da equipe','phases'));
    jump.onchange=()=>{
      const key=jump.value;
      jump.value='';
      if(key==='')return;
      if(key==='top'){main.scrollTop=0;return;}
      const target=key==='phases'?main.querySelector('.sat-end'):sections[Number(key)];
      if(!target)return;
      const heading=target.querySelector('h3');
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      const inset=parseFloat(doc.defaultView.getComputedStyle(main).paddingTop)||0;
      main.scrollTop+=target.getBoundingClientRect().top-main.getBoundingClientRect().top-nav.offsetHeight-inset-6;
    };
    nav.append(jump);
    main.append(nav);
  }
  function report(){
    if(indicators&&!indicatorDirectory(quarterly?.family))reportIndex();
    if(state.reviewOnly){main.append(paper);status.textContent='Pasta desativada · Somente revisão';return;}
    const section=make('section','','sat-box sat-end');
    const firstDone=state.cycle?.personalPrompt?state.cycle.participated:state.phaseI?!state.phaseI.next:Number.isInteger(state.question?.choice)||state.question?.closed===true;
    const secondDone=state.actionsPoints!=null;
    const firstStatus=firstDone?'✓ Participação registrada':state.cycle?.closed?'Interação encerrada':
      state.cycle?.personalPrompt&&!state.phaseI.next?'Falta registrar seu compromisso pessoal':state.phaseI?
      state.phaseI.feedback.length+' de 4 respondidas'+(state.unscored?' · Sem pontuação':' · '+perAnswer()):
      state.question?'Responda à pergunta sobre os resultados':'Aguardando as questões da equipe';
    const release=state.cycle?.deadline&&!state.released?'Prazo das ações · '+dateLabel(state.cycle.deadline):state.releasedDate?'Liberada em '+dateLabel(state.releasedDate):
      state.releaseDate?'Previsão de liberação em '+dateLabel(state.releaseDate):'Data a definir pela gestão';
    const secondStatus=!state.released?(indicators?'Aguardando o resultado das ações':'Aguarda liberação'):secondDone?'✓ Concluída':'Aguardando sua ciência';
    if(state.functionalOnly){main.append(paper);return;}
    section.append(make('h3','INTERAÇÃO DA EQUIPE'),phase(phaseI,state.manage&&!state.question&&!state.phaseI?'questions':'participation',firstDone,
      state.manage&&!state.question&&!state.phaseI?'Publicar questões da Fase I':firstStatus,!state.manage&&!state.question&&!state.phaseI),
      phase(phaseII,state.manage?'manage':'actions',secondDone,release+' · '+(state.manage&&!state.released?(state.cycle?.personalPrompt?'Acompanhar ações':'Gerenciar ação e responsável'):secondStatus),!state.manage&&!state.released));
    if(state.phaseI){
      const first=section.querySelector('.sat-phase');
      first.append(make('span',firstDone?'Rever respostas e contribuições':'3. Perguntas direcionadas'));
    }
    main.append(paper,section);
    if(!state.phaseI||firstDone||state.manage)feed();
  }
  function selectPeople(){
    const select=make('select');
    select.required=true;
    select.append(option('Selecione uma pessoa',''));
    for(const entry of people)select.append(option(entry.name,entry.uid));
    return select;
  }
  function assignments(){
    if(!state.admin)return;
    const section=make('section','','sat-box');
    section.append(make('h3',indicators?'Gestor do indicador':'Gestor do semestre'),
      make('p',state.manager?.name||'A administração gerencia este período.'));
    if(!state.released&&!state.cycle?.plan){
      if(!people)section.append(button('Indicar gestor',()=>run(async()=>{
        const result=await request('satisfaction.people',{period});
        if(isCurrent()){people=result.people;show('manage',true);}
      },{read:true})));
      else{
        const select=selectPeople();
        select.options[0].textContent='Somente administração';
        select.value=state.manager?.uid||'';
        section.append(field('Gestor indicado',select),button('Salvar gestor',()=>write('manager',{uid:select.value||null,version:state.version})));
      }
      if(state.actions.length)section.append(make('small','O responsável das ações já registradas permanece no histórico.'));
    }
    main.append(section);
  }
  function singlePublication(section,recommendation){
    const item=state.actions[0],owner=state.admin&&state.manager?.uid?state.manager.uid:uid;
    const actionKey=crypto.randomUUID();
    const form=make('form','','sat-publish'),date=make('input'),summary=area('Descreva o resultado alcançado e a evidência que o comprova.',600);
    const stored={releaseDate:state.releaseDate||'',summary:item?.outcome||state.summary||''};
    const plan=planDraft||stored;
    Object.assign(date,{type:'date',required:true,value:plan.releaseDate,max:'2099-12-31'});
    date.min=stored.releaseDate&&stored.releaseDate<state.today?stored.releaseDate:state.today;
    summary.required=false;
    summary.value=plan.summary;
    summary.readOnly=!!item?.finishedAt;
    const save=make('button','Salvar prazo e resultado','sat-secondary');
    save.type='submit';
    const release=button('Liberar para ciência da equipe',()=>{
      if(!release.disabled)write('release',{version:state.version},()=>{planDraft=null;show('manage');});
    },'sat-primary');
    const reason=make('small');
    function sync(){
      const changed=!item||stored.releaseDate!==date.value||stored.summary!==summary.value.trim()||
        (!item?.finishedAt&&!!summary.value.trim())||
        (!!item?.finishedAt&&state.summary!==stored.summary);
      planDraft=changed?{releaseDate:date.value,summary:summary.value}:null;
      save.disabled=!changed||(!item&&!owner);
      reason.textContent=!date.value?'Defina o prazo da ação.':
        !item&&!owner?'Não foi possível identificar o responsável. Reabra o indicador.':
        changed?'Salve o prazo e o resultado antes de liberar.':
        !item?.finishedAt?'Registre o resultado e a evidência da ação.':
        stored.releaseDate>state.today?'A ciência poderá ser liberada a partir de '+dateLabel(stored.releaseDate)+'.':'';
      release.disabled=!!reason.textContent;
    }
    date.oninput=summary.oninput=sync;
    sync();
    form.append(field('Prazo da ação',date),make('small','A liberação é manual, a partir do prazo definido.'),
      field('Resultado e evidência da ação',summary),save);
    form.onsubmit=e=>{
      e.preventDefault();
      if(save.disabled||!form.reportValidity())return;
      const outcome=summary.value.trim(),deadline=date.value;
      void run(async()=>{
        const step=async(action,input)=>{
          const result=await request('satisfaction.'+action,{period,...input});
          if(!isCurrent())throw new DOMException('Acesso interrompido','AbortError');
          state={...state,...result};
          doc.dispatchEvent(new CustomEvent('indicator-updated'));
        };
        if(!state.actions.length)await step('add',{uid:owner,text:recommendation.text,key:actionKey});
        if(state.actions.length!==1)throw Object.assign(Error(),{code:'SATISFACTION_CHANGED'});
        await step('schedule',{version:state.version,releaseDate:deadline,summary:outcome});
        if(outcome&&!state.actions[0].finishedAt)await step('finish',{id:state.actions[0].id,outcome});
        planDraft=null;
        show('manage',true);
        status.textContent='Dados salvos. A Fase II ainda aguarda liberação.';
      });
    };
    section.append(form,reason,release);
  }
  function publication(section){
    const form=make('form','','sat-publish'),date=make('input'),summary=area('Descreva o resultado final do indicador após as ações.',2000);
    const stored={releaseDate:state.releaseDate||'',summary:state.summary||''};
    const plan=planDraft||stored;
    Object.assign(date,{type:'date',required:true,value:plan.releaseDate,max:'2099-12-31'});
    date.min=stored.releaseDate&&stored.releaseDate<state.today?stored.releaseDate:state.today;
    summary.required=false;
    summary.value=plan.summary;
    const save=make('button','Salvar data e resultado','sat-secondary');
    save.type='submit';
    const release=button('Liberar Fase II para a equipe',()=>{
      if(release.disabled)return;
      write('release',{version:state.version},()=>{planDraft=null;show('actions');});
    },'sat-primary');
    const reason=make('small');
    function sync(){
      const changed=stored.releaseDate!==date.value||stored.summary!==summary.value.trim();
      planDraft=changed?{releaseDate:date.value,summary:summary.value}:null;
      save.disabled=!changed;
      reason.textContent=changed?'Salve as alterações antes de liberar.':
        !stored.releaseDate?'Defina a data de liberação.':
        !state.actions.length||state.actions.some(a=>!a.finishedAt)?'Inclua e finalize todas as ações antes de liberar.':
        indicators&&!stored.summary.trim()?'Registre o resultado final das ações antes de liberar a Fase II.':
        stored.releaseDate>state.today?'A liberação manual estará disponível em '+dateLabel(stored.releaseDate)+'. Use Atualizar nessa data.':'';
      release.disabled=!!reason.textContent;
    }
    date.oninput=summary.oninput=sync;
    sync();
    form.append(make('h3','Publicação da Fase II'),field('Data prevista de liberação',date),
      make('small','A equipe verá a data no botão. Os resultados ficam reservados até a liberação manual.'),
      field(indicators?'Resultado final das ações (obrigatório para liberar)': 'Resultado final do indicador (opcional)',summary),save);
    form.onsubmit=e=>{
      e.preventDefault();
      if(save.disabled||!form.reportValidity())return;
      write('schedule',{version:state.version,releaseDate:date.value,summary:summary.value.trim()},()=>{
        planDraft=null;
        show('manage',true);
        status.textContent='Dados salvos. A Fase II ainda aguarda liberação.';
      });
    };
    section.append(form,reason,make('small','A liberação encerra a edição do plano e dos resultados. A pontuação continua disponível.'),release);
  }
  function participatoryPlan(manage){
    const c=state.cycle,plan=c.plan,effect=c.effect;
    if(manage)assignments();
    if(manage&&!plan)feed();
    const box=make('section','','sat-box');
    main.append(box);
    const line=(title,value)=>box.append(make('h4',title),make('p',value));
    const number=()=>Object.assign(make('input'),{type:'number',min:'0',max:quarterly?'100000000':'100',step:quarterly?'any':'0.01',required:true});
    const date=()=>Object.assign(make('input'),{type:'date',min:state.today,max:'2099-12-31',required:true});
    function submit(op,group,entries,label){
      const form=make('form','','sat-publish');
      for(const [caption,control] of Object.values(entries))form.append(field(caption,control));
      const save=make('button',label,'sat-primary');
      save.type='submit';
      form.append(save);
      form.onsubmit=e=>{
        e.preventDefault();
        const data={};
        for(const [key,[,control]] of Object.entries(entries)){
          if(!control.value.trim()){control.focus();return;}
          data[key]=control.type==='number'?control.valueAsNumber:control.value.trim();
        }
        write(op,{version:state.version,...(group?{[group]:data}:data)},()=>show('manage'));
      };
      box.append(form);
    }
    if(!c.closed){
      box.append(make('h3','Escuta da equipe'));
      if(!c.completed){
        box.append(make('p','Aguardando a primeira participação completa na Fase I. A ação será definida depois da discussão dos resultados.'));
        return;
      }
      box.append(make('p',c.completed+' participações completas · '+state.comments.length+' sugestões.'),
        make('small','Ao encerrar as sugestões, a equipe ainda poderá responder às questões. Confira se todos tiveram tempo para contribuir.'));
      submit('consolidate',null,{synthesis:['Síntese das contribuições e prioridades',
        area('Agrupe as ideias parecidas. Destaque frequência, urgência, impacto, viabilidade e custos. Se não houve sugestões, registre isso.',2000)]},'Encerrar sugestões e salvar síntese');
      return;
    }
    line('Síntese da Fase I',c.synthesis);
    const labels={what:'O que será feito?',why:'Qual problema justifica a ação?',where:'Onde?',how:'Como será feito?',cost:'Quais recursos e custos?',metric:'Qual indicador será acompanhado?',proof:'Qual evidência será exigida?',criterion:'Como verificar se funcionou?'};
    if(!plan){
      const idea=state.recommendation||recommendImprovement(state.blocks,period);
      box.append(make('h3','Plano de ação · 5W2H'),make('p','Responsável · '+(state.admin?state.manager?.name||'Administrador que aprovar':'Gestor indicado')));
      const entries={};
      for(const [key,label] of Object.entries(labels))entries[key]=[label,area(label,600)];
      if(idea?.text)box.append(make('p',idea.text),button('Usar sugestão técnica como ponto de partida',()=>{
        entries.what[1].value=idea.text;entries.what[1].focus();
      }));
      const direction=make('select');
      direction.append(option('Aumentar','up'),option('Diminuir','down'));
      Object.assign(entries,{deadline:['Prazo da execução',date()],direction:['Sentido da meta',direction],
        before:['Resultado inicial (%)',number()],goal:['Meta da melhoria (%)',number()]});
      submit('approve','plan',entries,'Aprovar e registrar ação');
      return;
    }
    box.append(make('h3','Plano aprovado'),person(state.actions[0],'action'));
    for(const [key,label] of Object.entries(labels))line(label,plan[key]);
    const pct=value=>value.toLocaleString('pt-BR',{maximumFractionDigits:quarterly?6:2})+'%';
    line('Prazo de execução',dateLabel(plan.deadline));
    line('Resultado inicial e meta',pct(plan.before)+' · Meta '+(plan.direction==='down'?'até ':'de pelo menos ')+pct(plan.goal));
    if(!effect){
      submit('evaluate','effect',{
        done:['O que foi realizado?',area('Descreva a execução.',600)],
        evidence:['Evidência da execução',area('Indique o documento ou registro, sem identificar pacientes.',600)],
        after:['Nova medição (%)',number()],
        assessment:['Conclusão sobre a efetividade',area('O que mudou? É preciso outra intervenção?',600)],
        releaseDate:['Data prevista para a Fase II',date()]
      },'Concluir avaliação e salvar resultado');
      return;
    }
    const down=plan.direction==='down',delta=(effect.after-plan.before)*(down?-1:1);
    line('Execução',effect.done);
    line('Evidência',effect.evidence);
    line('Antes e depois',pct(plan.before)+' → '+pct(effect.after)+' · '+((down?effect.after<=plan.goal:effect.after>=plan.goal)?'Meta atingida':'Meta não atingida'));
    line('Variação no sentido da meta',delta.toLocaleString('pt-BR',{maximumFractionDigits:quarterly?6:2})+' pontos percentuais'+(plan.before>0?' · '+pct(100*delta/plan.before)+' em relação à medição inicial':' · Variação relativa indisponível com base zero'));
    line('Conclusão',effect.assessment);
    if(state.released)box.append(acknowledgeActions());
    else if(state.releaseDate>state.today)box.append(make('p','Liberação manual a partir de '+dateLabel(state.releaseDate)+'.'));
    else box.append(button('Liberar para ciência da equipe',()=>write('release',{version:state.version}),'sat-primary'));
  }
  function actionView(manage){
    if(state.cycle?.personalPrompt)return resultsOfParticipation(manage);
    if(state.cycle)return participatoryPlan(manage);
    if(manage)assignments();
    const section=make('section','',manage?'sat-box':'sat-box sat-results');
    if(state.released){
      if(state.releasedDate)section.append(make('span','Liberada em '+dateLabel(state.releasedDate),'sat-kicker'));
      if(state.summary&&!(state.actions.length===1&&state.actions[0].outcome===state.summary))section.append(make('h3','Resultado final do indicador'),make('p',state.summary,'sat-summary'));
    }
    // Preserve distinct summary/result fields from older plans.
    const legacySummary=state.actions.length===1&&state.summary&&state.actions[0].outcome&&state.summary!==state.actions[0].outcome;
    const single=manage&&!state.released&&state.actions.length<=1&&!legacySummary;
    const recommendation=single&&!state.actions.length?(state.recommendation||recommendImprovement(state.blocks,period)):null;
    section.append(make('h3',state.actions.length>1?'Ações de melhoria registradas':'Ação de melhoria preconizada'));
    if(recommendation){
      section.append(make('p',recommendation.text,'sat-summary'),make('small',recommendation.basis),
        make('p','Responsável: '+(state.admin?state.manager?.name||'Administração':'Gestor indicado')));
    }
    for(const [i,item] of state.actions.entries()){
      const card=make('article','','sat-row');
      const owner=person(item,'action');
      if(!manage)owner.prepend(make('small','Responsável'));
      card.append(make('span','AÇÃO '+(i+1)+(item.finishedAt?' · FINALIZADA':' · EM ANDAMENTO'),'sat-kicker'),make('p',item.text));
      if(manage)card.append(make('small','Responsável'));
      card.append(owner);
      if(item.finishedAt)card.append(make('h4','Resultado da ação'),make('p',item.outcome));
      else if(manage&&!single){
        const input=area('Descreva o que foi realizado.',600);
        card.append(field('Conclusão',input),button('Finalizar ação',()=>{
          if(!input.value.trim())return input.focus();
          write('finish',{id:item.id,outcome:input.value});
        }));
      }
      section.append(card);
    }
    if(single)singlePublication(section,recommendation);
    else if(manage&&!state.released)publication(section);
    else{
      if(manage)section.append(make('p','Ações liberadas para a equipe.','sat-confirm'));
      section.append(acknowledgeActions());
    }
    main.append(section);
  }
  // Keep the actual controls (and their draft values) alive while moving between
  // sheets. Measure rendered text after every change in width, zoom or font size.
  function fixedParticipation(resume){
    const win=doc.defaultView,scope=new AbortController();
    const previous=button('Anterior',()=>go(index-1));
    const next=button('Avançar',()=>go(index+1));
    const position=make('small','','sat-position');
    position.setAttribute('aria-live','polite');
    const quizForm=main.querySelector('.sat-options')?.closest('form');
    const confirm=quizForm?.querySelector('button[type=submit]');
    const review=main.querySelector('.sat-review');
    const docked=confirm&&review&&!state.manage;
    if(docked){
      quizForm.id='sat-answer-form';
      confirm.setAttribute('form',quizForm.id);
      previous.setAttribute('data-away','');
      next.setAttribute('data-away','');
      foot.replaceChildren(review,goBack,confirm,previous,next);
    }else foot.replaceChildren(previous,goBack,next);
    heading.append(position);
    modal.classList.add('sat-fixed');
    const pages=[];
    let index=resume,visible=[],jump=null,pin=null;
    const off=(el,hide)=>el.toggleAttribute('data-away',hide);
    const rootNodes=[...main.children];
    function go(i){
      if(i<0||i>=pages.length)return;
      index=i;
      if(pin&&!pages[index].includes(pin))pin=null;
      for(const el of visible)off(el,true);
      visible=pages[i];
      for(const el of visible)off(el,false);
      position.textContent='Tela '+(i+1)+' de '+pages.length;
      previous.disabled=!i;next.disabled=i===pages.length-1;
      if(docked){
        off(review,i>0);off(previous,i===0);
        off(next,i===pages.length-1);off(confirm,i!==pages.length-1);
        previous.style.gridColumn='1';previous.style.gridRow='1';
        next.style.gridColumn='3';next.style.gridRow='1';
        goBack.style.gridColumn='2';goBack.style.gridRow='1';
        confirm.style.gridColumn='3';confirm.style.gridRow='1';
      }else previous.style.visibility=next.style.visibility=pages.length===1?'hidden':'';
      next.textContent=pages[i+1]?.some(el=>el.classList.contains('sat-engagement'))?'Gestão':
        pages[i+1]?.some(el=>el.classList.contains('sat-feed'))?'Equipe':'Avançar';
      main.scrollTop=0;
    }
    const fits=()=>main.scrollHeight<=main.clientHeight+1&&main.scrollWidth<=main.clientWidth+1;
    main.classList.toggle('sat-quiz-sheet',!!docked);
    function layout(){
      if(!modal.open||scope.signal.aborted)return;
      const anchor=jump||pin||((main.contains(doc.activeElement)&&doc.activeElement)||visible.find(el=>el.matches('p,summary,button,.sat-option,textarea,h3,small,strong')));
      jump=null;
      const prior=index;
      pages.length=0;
      visible=[];
      position.textContent='Tela 1 de 1';
      main.querySelectorAll('[data-fragment]').forEach(el=>el.replaceWith(el.textContent));
      main.querySelectorAll('[data-away]').forEach(el=>off(el,false));
      const units=[];
      function unit(el,parents=[],start=false){
        const chain=[...parents,el];
        if(el.childElementCount&&el.matches('.sat-participation,.sat-engagement,.sat-feed,form,.sat-answer,.sat-row,.sat-options,details,details article')){
          const children=el.matches('details:not([open])')?[el.querySelector('summary')]:[...el.children];
          children.forEach((child,i)=>unit(child,chain,i===0&&start||child.matches('form:has(.sat-team-invite),.sat-row,details article')));
        }else units.push({chain,start});
      }
      for(const el of rootNodes)unit(el,[],true);
      const all=new Set(units.flatMap(u=>u.chain));
      for(const el of all)off(el,true);
      let page=new Set();
      function finish(){
        if(page.size)pages.push([...page]);
        for(const el of page)off(el,true);
        page=new Set();
      }
      function add(chain,start){
        if(start&&page.size)finish();
        const leaf=chain.at(-1);
        for(const el of chain)off(el,false);
        if(!fits()&&page.size){
          for(const el of chain)if(!page.has(el))off(el,true);
          finish();
          for(const el of chain)off(el,false);
        }
        // Split only plain prose that cannot fit on a fresh sheet. Never crop a line.
        if(!fits()&&!leaf.children.length&&leaf.matches('p,article,h3,small,strong')&&leaf.textContent.length>40){
          const words=leaf.textContent.match(/\S{1,64}\s*|\s+/gu)||[];
          leaf.replaceChildren();
          while(words.length){
            const part=make('span');
            part.dataset.fragment='';
            leaf.append(part);
            let lo=1,hi=words.length;
            while(lo<hi){
              const mid=Math.ceil((lo+hi)/2);
              part.textContent=words.slice(0,mid).join('');
              if(fits())lo=mid;else hi=mid-1;
            }
            part.textContent=words.splice(0,lo).join('');
            for(const el of [...chain,part])page.add(el);
            if(words.length){finish();for(const el of chain)off(el,false);}
          }
        }else for(const el of chain)page.add(el);
      }
      for(const u of units)add(u.chain,u.start);
      finish();
      const target=anchor?pages.findIndex(nodes=>nodes.includes(anchor)||nodes.some(n=>n.matches('label')&&n.contains(anchor))):-1;
      go(target>=0?target:Math.min(prior,pages.length-1));
    }
    function schedule(){if(!scope.signal.aborted)layout();}
    const observer=new win.ResizeObserver(schedule);
    observer.observe(main);
    main.addEventListener('toggle',event=>{
      if(event.target.matches('details')){
        jump=event.target.open?event.target.querySelector('article strong,article p,article'):event.target.querySelector('summary');
        schedule();
      }
    },{capture:true,signal:scope.signal});
    doc.fonts?.ready.then(()=>{if(!scope.signal.aborted)schedule();});
    layout();
    const dispose=()=>{
      main.classList.remove('sat-quiz-sheet');
      scope.abort();observer.disconnect();
      goBack.style.removeProperty('grid-column');goBack.style.removeProperty('grid-row');
      modal.classList.remove('sat-fixed');position.remove();foot.replaceChildren(goBack);
    };
    dispose.current=()=>index;
    dispose.reveal=el=>{if(el){pin=el;schedule();}};
    return dispose;
  }
  let clearSheets;
  function show(next,keep=false){
    const resume=keep?clearSheets?.current?.()||0:0;
    clearSheets?.();clearSheets=null;
    if(screen==='report'&&next!=='report')returnScroll=main.scrollTop;
    const top=keep?main.scrollTop:next==='report'?returnScroll:0;
    screen=next;
    status.textContent='';
    modal.dataset.view=screen;
    const label={report:'Resultado',manage:phaseII,actions:phaseII,participation:phaseI,questions:phaseI}[screen];
    const mandatory=indicatorDirectory(quarterly?.family)&&screen==='report';
    title.textContent=mandatory?quarterly.title:label;
    edition.textContent=mandatory?quarterly.label:quarterly?quarterly.title+' · '+quarterly.label:indicators?indicatorTitle+' · '+period.split('-')[1]:period.slice(-1)+'º semestre de '+period.slice(0,4);
    navigation();
    main.replaceChildren();
    if(next==='report')report();
    else if(next==='participation')participation();
    else if(next==='questions')questionEditor();
    else actionView(next==='manage');
    main.scrollTop=top;
    if(screen==='participation'&&state.phaseI)clearSheets=fixedParticipation(resume);
  }
  choose();
  modal.showModal();
  const cleanup=()=>{clearSheets?.();if(score.open)score.close();if(modal.open)modal.close();};
  signal.addEventListener('abort',cleanup,{once:true});
  return cleanup;
}
