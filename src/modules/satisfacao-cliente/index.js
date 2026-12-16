import {renderReport} from './report.js';

const points=n=>n.toLocaleString('pt-BR')+(n===1?' ponto':' pontos');
const errors={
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

export function mount(panel,{signal,isCurrent,request}){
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
  modal.setAttribute('aria-labelledby','sat-title');
  title.id='sat-title';
  const main=make('div','','sat-scroll'),foot=make('footer','','sat-footer');
  const status=make('div','','sat-status');
  status.setAttribute('role','status');
  const score=make('dialog','','sat-score');
  score.setAttribute('aria-labelledby','sat-score-title');
  const scoreStatus=make('div','','sat-status');
  scoreStatus.setAttribute('role','alert');
  let state,period,people,paper,busy=false,screen='choose',returnScroll=0;
  const year=make('input'),semester=make('select');
  Object.assign(year,{type:'number',min:'2000',max:'2099',step:'1',required:true,value:String(new Date().getFullYear())});
  semester.append(option('Escolha o semestre',''),option('Primeiro semestre','1'),option('Segundo semestre','2'));
  semester.required=true;
  const exit=()=>{if(isCurrent())doc.defaultView.location.hash='#/management-hub/results';};
  function back(){
    if(screen==='choose')return exit();
    if(busy)return;
    if(screen==='report')choose();
    else show('report');
  }
  const goBack=button('Voltar',back);
  const close=button('Sair',exit);
  head.append(title,close);
  foot.append(goBack);
  modal.append(head,main,status,foot);
  panel.append(modal,score);
  modal.addEventListener('cancel',e=>{e.preventDefault();back();},{signal});
  score.addEventListener('cancel',e=>{if(busy)e.preventDefault();},{signal});
  async function run(work){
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
      (score.open?scoreStatus:status).textContent=errors[e.code]||'Não foi possível confirmar a operação. Reabra o semestre e confira antes de repetir.';
    }finally{
      busy=false;
      main.inert=false;
      goBack.disabled=false;
    }
  }
  function choose(){
    screen='choose';
    state=paper=people=null;
    returnScroll=0;
    modal.dataset.view=screen;
    status.textContent='';
    semester.value='';
    title.textContent='Pesquisa de Satisfação do Cliente';
    goBack.textContent='Voltar aos indicadores';
    foot.replaceChildren(goBack);
    const form=make('form','','sat-pick');
    const row=make('div','','sat-fields');
    row.append(field('Ano',year),field('Semestre',semester));
    const submit=make('button','Abrir resultado','sat-primary');
    submit.type='submit';
    form.append(make('span','INDICADORES · SAHMT','sat-kicker'),make('h3','Qual período deseja consultar?'),row,submit);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!form.reportValidity())return;
      period=year.value+'-'+semester.value;
      void run(async()=>{
        const result=await request('satisfaction.open',{period});
        if(!isCurrent())return;
        state=result;
        paper=renderReport(doc,state.blocks,period);
        show('report');
      });
    };
    year.oninput=()=>{status.textContent='';semester.value='';};
    semester.onchange=()=>{if(semester.value)form.requestSubmit();};
    main.replaceChildren(form);
  }
  function write(action,input,after=()=>show(screen,true)){
    return run(async()=>{
      const result=await request('satisfaction.'+action,{period,...input});
      if(!isCurrent())return;
      state={...state,...result};
      if(!state.manage)people=null;
      after();
    });
  }
  function acknowledge(stage){
    const done=state[stage+'Points'];
    if(done!=null)return make('p','✓ Ciência registrada · +'+points(done),'sat-confirm');
    const btn=button('Registrar ciência '+(stage==='result'?'do resultado':'das ações'),
      ()=>write('ack',{stage}),'sat-primary sat-unacknowledged');
    return btn;
  }
  function evaluate(kind,item){
    const rule=state.policies[kind],minimum=Math.max(.01,rule.minimumPoints);
    const h=make('h3',item.name);
    h.id='sat-score-title';
    const input=make('input');
    Object.assign(input,{type:'number',min:String(minimum),max:'1000',step:'0.01',required:true,inputMode:'decimal'});
    const form=make('form');
    const save=make('button','Confirmar pontuação','sat-primary');
    save.type='submit';
    const cancel=button('Cancelar',()=>{if(!busy)score.close();});
    form.append(make('span',kind==='action'?'AÇÃO CONCLUÍDA':'INTERAÇÃO','sat-kicker'),h,make('p',item.text),
      field('Pontos · mínimo de '+minimum.toLocaleString('pt-BR'),input),scoreStatus,save,cancel);
    scoreStatus.textContent='';
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!form.reportValidity()||busy)return;
      save.disabled=cancel.disabled=true;
      await write('score',{kind,id:item.id,points:input.valueAsNumber,ruleVersion:rule.ruleVersion},()=>{
        score.close();
        show(screen,true);
        status.textContent='Pontuação registrada para '+item.name+'.';
      });
      save.disabled=cancel.disabled=false;
    };
    score.replaceChildren(form);
    score.showModal();
    input.focus();
  }
  function person(item,kind){
    const box=make('div','','sat-person');
    if(item.canScore&&(kind==='comment'||item.finishedAt)){
      const b=button(item.name,()=>evaluate(kind,item),'sat-name');
      b.setAttribute('aria-label','Pontuar '+item.name);
      box.append(b,make('small','Clique no nome para pontuar'));
    }else box.append(make('strong',item.name));
    if(item.points!=null)box.append(make('span','+'+points(item.points),'sat-badge'));
    else if(state.manage&&item.mine)box.append(make('small','A avaliação cabe a outro gestor ou administrador.'));
    return box;
  }
  function interactions(stage){
    const section=make('section','','sat-box');
    const entries=state.comments.filter(c=>c.stage===stage);
    const form=make('form'),input=area('Escreva sua sugestão ou observação.');
    const send=make('button','Enviar interação','sat-secondary');
    send.type='submit';
    const key=crypto.randomUUID();
    form.append(field('Sua interação',input),make('small','Evite dados de pacientes. O administrador ou gestor avalia cada contribuição.'),send);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!input.value.trim())return input.focus();
      write('comment',{stage,text:input.value,key},()=>{
        show(screen,true);
        status.textContent='Interação registrada para avaliação.';
      });
    };
    section.append(make('h3','Interações da equipe'),form);
    for(const item of entries.slice().reverse()){
      const card=make('article','','sat-row');
      card.append(person(item,'comment'),make('p',item.text));
      section.append(card);
    }
    return section;
  }
  function report(){
    const section=make('section','','sat-box sat-end');
    const actions=button('Ações de melhoria',()=>show('actions'));
    actions.disabled=!state.released;
    const completed=state.actions.length>0&&state.actions.every(item=>item.finishedAt);
    if(state.actionsPoints!=null)actions.classList.add('sat-completed');
    else actions.classList.add(completed?'sat-awaiting-science':'sat-pending');
    if(!state.released)section.append(make('small','As ações ficarão disponíveis após conclusão e liberação pela gestão.'));
    section.append(actions,acknowledge('result'));
    if(state.manage)section.append(button('Gerenciar ações e responsáveis',()=>show('manage')));
    section.append(button('Consultar outro semestre',choose,'sat-link'));
    main.append(paper,interactions('result'),section);
  }
  function selectPeople(){
    const select=make('select');
    select.required=true;
    select.append(option('Selecione uma pessoa',''));
    for(const entry of people)select.append(option(entry.name,entry.uid));
    return select;
  }
  function assignments(){
    const section=make('section','','sat-box');
    if(state.admin)section.append(make('h3','Gestor do semestre'),make('p',state.manager?.name||'A administração gerencia este período.'));
    if(!people){
      if(state.admin||!state.released)section.append(button(state.admin?'Indicar gestor ou incluir ação':'Incluir ação',()=>run(async()=>{
        const result=await request('satisfaction.people',{period});
        if(isCurrent()){people=result.people;show('manage',true);}
      })));
    }else{
      if(state.admin){
        const select=selectPeople();
        select.options[0].textContent='Somente administração';
        select.value=state.manager?.uid||'';
        section.append(field('Gestor indicado',select),button('Salvar gestor',()=>write('manager',{uid:select.value||null,version:state.version})));
      }
      if(!state.released){
        const select=selectPeople(),input=area('Descreva a medida que será executada.');
        const form=make('form'),save=make('button','Incluir ação','sat-primary');
        save.type='submit';
        const key=crypto.randomUUID();
        form.append(make('h3','Nova ação de melhoria'),field('Responsável',select),field('Ação',input),save);
        form.onsubmit=e=>{
          e.preventDefault();
          if(!input.value.trim())return input.focus();
          write('add',{uid:select.value,text:input.value,key});
        };
        section.append(form);
      }
    }
    if(section.childElementCount)main.append(section);
  }
  function actionView(manage){
    if(manage)assignments();
    const section=make('section','','sat-box');
    section.append(make('h3','Ações de melhoria'));
    if(!state.actions.length)section.append(make('p','Nenhuma ação incluída. As propostas do relatório aguardam a definição dos responsáveis.'));
    for(const [i,item] of state.actions.entries()){
      const card=make('article','','sat-row');
      card.append(make('span','AÇÃO '+(i+1)+(item.finishedAt?' · FINALIZADA':' · EM ANDAMENTO'),'sat-kicker'),make('p',item.text),
        make('small','Responsável'),person(item,'action'));
      if(item.finishedAt)card.append(make('h4','Resultado da ação'),make('p',item.outcome));
      else if(manage){
        const input=area('Descreva o que foi realizado.',600);
        card.append(field('Conclusão',input),button('Finalizar ação',()=>{
          if(!input.value.trim())return input.focus();
          write('finish',{id:item.id,outcome:input.value});
        }));
      }
      section.append(card);
    }
    if(manage&&!state.released){
      const release=button('Liberar ações para ciência da equipe',()=>write('release',{version:state.version},()=>show('actions')),'sat-primary');
      release.disabled=!state.actions.length||state.actions.some(a=>!a.finishedAt);
      section.append(make('small','Finalize todas as ações antes de liberar. Após a liberação, a lista fica fechada. A pontuação pode ser atribuída separadamente.'),release);
    }else if(manage)section.append(make('p','Ações liberadas para a equipe.','sat-confirm'));
    else section.append(acknowledge('actions'));
    main.append(section);
    if(!manage)main.append(interactions('actions'));
  }
  function show(next,keep=false){
    if(screen==='report'&&next!=='report')returnScroll=main.scrollTop;
    const top=keep?main.scrollTop:next==='report'?returnScroll:0;
    screen=next;
    status.textContent='';
    modal.dataset.view=screen;
    const label={report:'Resultado',manage:'Gestão',actions:'Ações'}[screen];
    title.textContent=label+' · '+period.slice(-1)+'º semestre de '+period.slice(0,4);
    goBack.textContent=screen==='report'?'Mudar período':'Voltar ao resultado';
    const reload=button('Atualizar',()=>run(async()=>{
      const result=await request('satisfaction.open',{period});
      if(!isCurrent())return;
      state=result;people=null;
      paper=renderReport(doc,state.blocks,period);
      show(screen==='manage'&&!state.manage||screen==='actions'&&!state.released?'report':screen,true);
    }));
    foot.replaceChildren(goBack,reload);
    main.replaceChildren();
    if(next==='report')report();
    else actionView(next==='manage');
    main.scrollTop=top;
  }
  choose();
  modal.showModal();
  const cleanup=()=>{if(score.open)score.close();if(modal.open)modal.close();};
  signal.addEventListener('abort',cleanup,{once:true});
  return cleanup;
}
