import {attachYearPicker} from './year-picker.js';
import {escapeHtml as esc} from './html-training-model.js';
import {formatPerformancePercentage,normalizePercentage} from './functional-total-performance.js';

const groups = {team:'Efetivos', substitute:'Substitutos'};
const legacyQuestions = [
  'Responsabilidade com o trabalho', 'Ética nos relacionamentos', 'Espírito de equipe',
  'Compromisso com a equipe', 'Educação continuada'
];
const legacyScale = ['Sem compromisso', 'Pouco compromisso', 'Compromissado', 'Muito compromissado'];
const questions = [
  {title:'Responsabilidade com o trabalho', self:'Cumpro as responsabilidades assumidas e aviso com antecedência quando há algum impedimento?', reviewer:'Cumpre as responsabilidades assumidas e avisa com antecedência quando há algum impedimento?'},
  {title:'Ética e respeito', self:'Mantenho uma postura respeitosa e profissional, inclusive em situações de pressão ou divergência?', reviewer:'Mantém uma postura respeitosa e profissional, inclusive em situações de pressão ou divergência?'},
  {title:'Colaboração com a equipe', self:'Compartilho informações importantes e ofereço apoio aos colegas quando necessário?', reviewer:'Compartilha informações importantes e oferece apoio aos colegas quando necessário?'},
  {title:'Iniciativa para melhorar o serviço e a segurança', self:'Sinalizo riscos e contribuo para resolver problemas ou melhorar as rotinas do serviço?', reviewer:'Sinaliza riscos e contribui para resolver problemas ou melhorar as rotinas do serviço?'},
  {title:'Educação continuada', self:'Aplico no trabalho o que aprendo nas capacitações e atualizações profissionais?', reviewer:'Aplica no trabalho o que aprende nas capacitações e atualizações profissionais?'}
];
const scale = ['Raramente', 'Às vezes', 'Na maioria das vezes', 'De forma consistente'];
const unobservedLabel = 'Não tive oportunidade de observar';
const maximumPoints = questions.length * scale.length;
const futureYears = 5;
const localYear = () => Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'America/Sao_Paulo'}).format());
const pointsFormat = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const managers = ['Gestor operacional','Adriano','Leonardo'];
const titles = {
  self:'AUTOAVALIAÇÃO',
  leadership:'AVALIAÇÃO DOS GESTORES ADMINISTRATIVOS E OPERACIONAL',
  averages:'MÉDIA INDIVIDUAL'
};

export function renderFunctionalEvaluationScore(percentage, unavailable = false) {
  const ready = normalizePercentage(percentage) !== null;
  return '<section class="functional-score-panel" aria-label="Desempenho Funcional">' +
    '<div class="functional-score-band">Desempenho Funcional <strong>' +
    (ready ? formatPerformancePercentage(percentage) : unavailable ? 'Indisponível' : 'Sem avaliação') + '</strong></div>' +
    (ready ? '' : '<p>' + (unavailable ? 'Reabra o painel para consultar a média.' : 'A média será exibida após as três avaliações dos gestores.') + '</p>') + '</section>';
}

function adminForm(data) {
  const open = data.groups.filter(group => group.members > 0 && group.total === group.completed);
  const completedLabel = data.autoEvaluationOnly ? 'autoavaliações enviadas' : 'avaliações consolidadas';
  return '<ul>' + data.groups.map(({group,total,completed,members}) =>
    '<li><strong>' + esc(groups[group]) + '</strong> · ' + (total ? completed + ' de ' + total + ' ' + completedLabel : members + ' integrantes ativos') + '</li>').join('') + '</ul>' +
    (data.reviewers.length !== 3 ? '<p>As três contas dos gestores precisam estar ativas para publicar uma rodada.</p>' :
      !open.length ? '<p>Nenhum grupo está disponível para uma nova rodada.</p>' :
      '<form data-evaluation-publish><label>Grupo<select name="group" required><option value="">Selecione</option>' +
      open.map(({group,members}) => '<option value="' + group + '">' + groups[group] + ' · ' + members + ' integrantes</option>').join('') + '</select></label>' +
      '<button type="submit" class="primary-button">Publicar questionário</button></form>');
}

function questionnaire(people,self,grouped=false) {
  if (!people.length) return '<p>Nenhum questionário pendente.</p>';
  const options = people.map((person,index) => ({
    group:person.subjectGroup ?? 'team',
    markup:'<option value="' + index + '">' + esc(person.name +
      (groups[person.group] ? ' · ' + groups[person.group] : '')) + '</option>'
  }));
  const subjectOptions = grouped ? Object.entries(groups).map(([group,label]) => {
    const members = options.filter(option=>option.group===group);
    return members.length ? '<optgroup label="' + label + '" data-subject-group="' + group + '">' +
      members.map(option=>option.markup).join('') + '</optgroup>' : '';
  }).join('') : options.map(option=>option.markup).join('');
  const subject = self ? '<p><strong>' + esc(people[0].name) + '</strong></p>' :
    '<label>Usuário<select name="subject" required><option value="">Selecione</option>' +
    subjectOptions + '</select></label>';
  return '<form data-evaluation-ballot autocomplete="off">' + subject +
    '<fieldset data-evaluation-questions' + (self ? '' : ' hidden disabled') + '><legend>Comportamentos no período avaliado</legend>' +
    (self ? '' : '<p>A média considera os itens observados. Registre pelo menos uma nota.</p>') +
    questions.map((question,index) => '<label class="functional-evaluation-question">' +
      '<span class="functional-evaluation-question__number" aria-hidden="true">' + (index + 1) + '</span>' +
      '<strong>' + question.title + '</strong><span class="functional-evaluation-question__prompt">' + (self ? question.self : question.reviewer) +
      '</span><select aria-label="Pergunta ' + (index + 1) + ' · ' + question.title + '" name="score' + index + '" required><option value="">Selecione a frequência</option>' +
      scale.map((label,score) => '<option value="' + (score + 1) + '">' + (score + 1) + ' · ' + label + '</option>').join('') +
      (self ? '' : '<option value="0">' + unobservedLabel + '</option>') + '</select></label>').join('') +
    '<button type="submit" data-progress-color="red" class="primary-button">Enviar questionário</button></fieldset></form>';
}

function selfReportMarkup(members) {
  const responses = members.filter(member => Array.isArray(member.answers));
  const pending = members.filter(member => !Array.isArray(member.answers));
  const completedMarkup = responses.length
    ? '<ul class="functional-self-report">' + responses.map(member => {
      const revised = member.questionnaireVersion === 2;
      const labels = revised ? questions.map(question=>question.title) : legacyQuestions;
      const responsesScale = revised ? scale : legacyScale;
      return '<li><details><summary>' + esc(member.name) + '</summary><dl>' +
        labels.map((label,index) => '<div><dt>' + label + '</dt><dd>' + esc(member.answers[index]) + ' · ' +
          esc(responsesScale[member.answers[index]-1]) + '</dd></div>').join('') + '</dl></details></li>';
    }).join('') + '</ul>'
    : '<p>Nenhuma autoavaliação enviada neste grupo.</p>';
  const pendingMarkup = pending.length
    ? '<section class="functional-self-pending" aria-label="Autoavaliações pendentes">' +
      '<h4>Pendentes (' + pending.length + ')</h4>' +
      '<ul class="functional-self-pending__list">' + pending.map(member =>
        '<li><strong>' + esc(member.name) + '</strong><span>Pendente</span></li>').join('') +
      '</ul></section>'
    : '';
  return completedMarkup + pendingMarkup;
}

function scoreCards(members,showManagerScores=false) {
  if (!members.length) return showManagerScores
    ? '<p>Nenhum integrante ativo disponível para avaliação.</p>'
    : '<p>Nenhuma rodada publicada para este ano.</p>';
  function card(member) {
    const percentage = normalizePercentage(showManagerScores ? member.total : member.percentage);
    const total = percentage === null ? 'Pendente' : formatPerformancePercentage(percentage);
    const details = showManagerScores
      ? '<dl class="functional-score-card__grades">' + managers.map((name,index) => {
        const score = normalizePercentage(member.percentages?.[index]);
        const value = member.ownSlot === index ? 'Não se aplica' : score === null ? 'Pendente' : formatPerformancePercentage(score);
        return '<div><dt>Nota ' + (index + 1) + '<small>' + name + '</small></dt><dd>' + value + '</dd></div>';
      }).join('') + '</dl>'
      : '<p class="functional-score-card__points">' + (percentage === null ? 'Aguardando as três avaliações' :
        pointsFormat.format(percentage * maximumPoints / 100) + ' de ' + maximumPoints + ' pontos') + '</p>';
    return '<li class="functional-score-card"><div class="functional-score-card__header"><h4>' + esc(member.name) + '</h4>' +
      '<dl class="functional-score-card__mean" data-score-state="' + (percentage === null ? 'pending' : 'ready') + '"><dt>' +
      (showManagerScores ? 'Total · Média' : 'Média') + '</dt><dd>' + total + '</dd></dl></div>' + details + '</li>';
  }
  return Object.entries(groups).map(([group,label]) => {
    const people = members.filter(member => (member.subjectGroup ?? 'team') === group);
    return people.length ? '<section class="functional-score-group" data-score-group="' + group + '"><h3>' + label +
      '</h3><ul class="functional-score-cards">' + people.map(card).join('') + '</ul></section>' : '';
  }).join('');
}

export function mountFunctionalEvaluation(host,{request,isCurrent=()=>true,requiredCampaign='',participantOnly=false,onSelfSubmitted=()=>{}}={}) {
  let active = true;
  let data;
  let view = requiredCampaign ? 'self' : null;
  let formTasks = [];
  let busy = false;
  let revision = 0;
  let selectedYear;
  let leadershipLoad;
  let adminData;
  const live = () => active && isCurrent();
  const status = host.querySelector('[data-evaluation-status]');
  const panel = host.querySelector('[data-evaluation-panel]');
  const back = host.querySelector('[data-evaluation-back]');
  const exit = host.querySelector('footer a');
  const sent=new Set();
  const views = () => [
    (data.selfEligible || data.canReadGroup) && 'self',
    data.canReviewLeadership && 'leadership',
    data.canReadGroup && 'averages'
  ].filter(Boolean);

  function errorMessage(error) {
    if (error?.message === 'FK_EVALUATION_MANAGERS_NOT_CONFIGURED') return 'A configuração dos gestores ou da coordenação está incompleta.';
    if (error?.message === 'FK_EVALUATION_CONFLICT') return 'A rodada mudou ou ainda está em andamento. Atualize a tela antes de tentar novamente.';
    if (['FK_AUTH_DENIED','FK_FOLDER_DISABLED'].includes(error?.message)) return 'Desempenho Funcional indisponível para esta conta.';
    return 'Não foi possível acessar o Desempenho Funcional. Tente novamente.';
  }

  function leadershipTasks() {
    if (leadershipLoad && Date.now() - leadershipLoad.at < 30000) return leadershipLoad.promise;
    const load = {at:Date.now()};
    load.promise = request({operation:'LEADERSHIP'}).catch(error => {
      if (leadershipLoad === load) leadershipLoad = null;
      throw error;
    });
    leadershipLoad = load;
    return load.promise;
  }

  async function loadAdmin(details) {
    if (!live() || !details?.open || !details.matches('[data-evaluation-rounds]')) return;
    const target = details.querySelector('[data-evaluation-admin]');
    if (target.getAttribute('aria-busy') === 'true') return;
    target.setAttribute('aria-busy','true');
    target.innerHTML = '<p role="status">Carregando rodadas…</p>';
    try {
      const result = await request({operation:'ADMIN'});
      if (!live() || !target.isConnected) return;
      adminData = result;
      target.innerHTML = adminForm(result);
    } catch (error) {
      if (live() && target.isConnected) target.textContent = errorMessage(error);
    } finally {
      target.removeAttribute('aria-busy');
    }
  }

  async function loadPanel() {
    const target = panel.querySelector('[data-evaluation-report],[data-evaluation-leadership]');
    if (!target) return;
    const ticket = ++revision;
    const selectedView = view;
    const leadership = selectedView === 'leadership';
    const self = selectedView === 'self';
    const own = self && !data.canReadGroup;
    target.innerHTML = '<p role="status">Carregando…</p>';
    try {
      const year = selectedYear;
      const result = await (leadership ? leadershipTasks() :
        self ? request({operation:'SELF_REPORT',year,...(own ? {own:true} : {group:'team'})}) :
          Promise.all(Object.keys(groups).map(group=>request({operation:'AVERAGES',year,group}))).then(([team,substitutes])=>({
            ...team,
            members:[...team.members,...substitutes.members.map(member=>({...member,subjectGroup:'substitute'}))]
          })));
      if (!live() || ticket !== revision || !target.isConnected) return;
      if (leadership) {
        formTasks = result.tasks;
        target.innerHTML = questionnaire(formTasks,false,true);
      } else if (!self && data.canPublish && Array.isArray(result.leadershipMembers)) {
        target.innerHTML = scoreCards(result.leadershipMembers,true) +
          (result.leadershipMembers.length ? '<p class="functional-evaluation-score-note">O total usa as três notas dos gestores. Para um gestor avaliado, usa as duas notas dos colegas.</p>' : '') +
          (result.members.length ? '<details class="functional-evaluation-round-scores"><summary>Histórico das rodadas anteriores</summary>' + scoreCards(result.members) + '</details>' : '');
      } else {
        target.innerHTML = self ? selfReportMarkup(result.members) : scoreCards(result.members);
      }
    } catch (error) {
      if (live() && ticket === revision && target.isConnected) {
        target.textContent = errorMessage(error);
        if (leadership) target.insertAdjacentHTML('beforeend',' <button type="button" class="secondary-button" data-evaluation-retry>Tentar novamente</button>');
      }
    }
  }

  function render(focus=false) {
    revision++;
    back.hidden = view === null || Boolean(requiredCampaign);
    exit.hidden = !back.hidden;
    if (view === null) {
      const options = views();
      panel.innerHTML = options.length ? '<nav class="functional-evaluation-actions" aria-label="Avaliações">' + options.map(key =>
        '<button type="button" data-evaluation-view="' + key + '">' + titles[key] + '</button>').join('') + '</nav>' +
        (data.canPublish ? '<details data-evaluation-rounds><summary>Rodadas de autoavaliação</summary><div data-evaluation-admin></div></details>' : '') :
        '<p>Desempenho Funcional indisponível para esta conta.</p>';
      for(const button of panel.querySelectorAll('[data-evaluation-view]')){
        const key=button.dataset.evaluationView;
        if(key==='self'&&data.selfEligible){
          const pending=data.tasks.some(task=>task.kind==='self');
          if(pending){button.dataset.aneKey='functional-self-evaluation';button.dataset.anePending='Autoavaliação funcional';}
          if(pending||sent.has(key))button.dataset.progressColor=pending?(sent.has(key)?'yellow':'red'):'green';
        }
      }
      if (focus) panel.querySelector('[data-evaluation-view]')?.focus();
      return;
    }
    const self = view === 'self';
    const acceptsResponses = Boolean(requiredCampaign) || selectedYear === data.year;
    const future = selectedYear > data.year;
    const report = !requiredCampaign && !future && (view === 'averages' || self && (data.canReadGroup || !acceptsResponses && data.selfEligible));
    const reportTitle = self ? (data.canReadGroup ? 'Autoavaliações dos efetivos' : 'Minha autoavaliação') : 'Resultados das avaliações';
    const lastYear = Math.min(data.year + futureYears,2099);
    const years = requiredCampaign ? [selectedYear] :
      Array.from({length:lastYear-data.firstYear+1},(_,index)=>data.firstYear+index);
    formTasks = self ? data.tasks.filter(task => task.kind === 'self' && (!requiredCampaign || task.campaign === requiredCampaign)) : [];
    const ballot = acceptsResponses && self && data.selfEligible ? questionnaire(formTasks,true) : '';
    const selfReport = self && report
      ? '<div class="functional-evaluation-self-report"><h3 id="evaluation-responses-title">' + reportTitle + '</h3>' +
        '<div class="functional-evaluation-responses" role="region" aria-labelledby="evaluation-responses-title" tabindex="0" data-evaluation-report aria-live="polite"></div></div>'
      : '';
    panel.innerHTML = '<header class="functional-evaluation-form-header"><h2 tabindex="-1" data-evaluation-form-title>' + titles[view] +
      '</h2>' +
      '<label><span id="evaluation-year-label">Ano</span><select aria-labelledby="evaluation-year-label" data-evaluation-year' + (requiredCampaign || busy ? ' disabled' : '') + '>' +
        years.map(year=>'<option value="' + year + '"' + (year === selectedYear ? ' selected' : '') + '>' + year + '</option>').join('') +
      '</select></label></header>' +
      selfReport +
      (selfReport && ballot
        ? '<section class="functional-evaluation-own"><h3>Minha autoavaliação</h3>' + ballot + '</section>'
        : ballot) +
      (acceptsResponses && view === 'leadership' ? '<div data-evaluation-leadership></div>' : '') +
      (future ? '<p role="status">As avaliações de ' + selectedYear + ' estarão disponíveis quando esse ano começar.</p>' :
        !acceptsResponses && view !== 'averages' ? '<p>O envio de questionários está disponível para o ano atual.</p>' : '') +
      (report && !self ? '<section class="functional-evaluation-report-panel" aria-label="' + reportTitle + '">' +
        '<div data-evaluation-report aria-live="polite"></div></section>' : '');
    attachYearPicker(panel.querySelector('[data-evaluation-year]'), {currentYear: data.year});
    const ballotForm=panel.querySelector('[data-evaluation-ballot]');
    if(ballotForm)ballotForm.addEventListener('change',()=>{
      const started=Array.from(ballotForm.querySelectorAll('[name^="score"]')).some(field=>field.value!=='');
      ballotForm.querySelector('[type=submit]').dataset.progressColor=started?'yellow':'red';
    });
    if (focus) panel.querySelector('[data-evaluation-form-title]')?.focus();
    void loadPanel();
  }

  async function load(message='') {
    try {
      const result = await request({operation:'TASKS',...(requiredCampaign ? {campaign:requiredCampaign} : {}),...(participantOnly ? {participantOnly:true} : {})});
      if (!live()) return;
      data = {...result,year:result.year??localYear(),firstYear:result.firstYear??2026};
      selectedYear = requiredCampaign ? data.campaignYear??data.year : selectedYear??data.year;
      if (view && !views().includes(view)) view = null;
      render();
      status.textContent = message;
      if (!requiredCampaign && result.canReviewLeadership) void leadershipTasks().catch(() => {});
    } catch (error) {
      if (!live()) return;
      status.textContent = [message,errorMessage(error)].filter(Boolean).join(' ');
      panel.innerHTML = '<button type="button" class="secondary-button" data-evaluation-refresh>Atualizar</button>';
    }
  }

  function action(event) {
    if (!live() || busy) return;
    if (event.target.closest('[data-evaluation-refresh]')) { void load(); return; }
    if (event.target.closest('[data-evaluation-retry]')) { void loadPanel(); return; }
    const button = event.target.closest('[data-evaluation-view]');
    if (button && data && views().includes(button.dataset.evaluationView)) {
      view = button.dataset.evaluationView;
      selectedYear = data.year;
    } else return;
    status.textContent = '';
    render(true);
  }

  function returnToList() {
    if (!live() || busy) return;
    const previousView = view;
    view = null;
    status.textContent = '';
    render();
    panel.querySelector('[data-evaluation-view="' + previousView + '"]')?.focus();
  }

  function selectSubject(event) {
    if (event.target.matches('[data-evaluation-year]')) {
      if (!busy && !requiredCampaign) {
        selectedYear = Number(event.target.value);
        status.textContent = '';
        render();
        panel.querySelector('[data-evaluation-year]')?.focus();
      }
      return;
    }
    if (!event.target.matches('[name="subject"]')) return;
    const fieldset = event.target.form.querySelector('[data-evaluation-questions]');
    for (const field of fieldset.querySelectorAll('select')) field.value = '';
    fieldset.disabled = fieldset.hidden = event.target.value === '';
  }

  function toggleRounds(event) {
    void loadAdmin(event.target);
  }

  async function submit(event) {
    event.preventDefault();
    if (!live() || busy) return;
    const form = event.target;
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    if (!button || button.disabled) return;
    const publishing = form.matches('[data-evaluation-publish]');
    let input;
    if (publishing) {
      if (!adminData) return;
      input = {operation:'PUBLISH',group:values.get('group'),reviewers:adminData.reviewers.map(person => person.uid)};
    } else {
      const subject = values.get('subject');
      const task = view === 'self' ? formTasks[0] : subject ? formTasks[Number(subject)] : null;
      if (!task) return;
      const {group,campaign,subjectUid,kind} = task;
      const answers = questions.map((_,index) => Number(values.get('score' + index)));
      if (!answers.some(score=>score>0)) {
        status.textContent = 'Registre pelo menos uma nota para enviar a avaliação.';
        return;
      }
      input = {operation:'SUBMIT',group,campaign,subjectUid,kind,answers,questionnaireVersion:2};
    }
    busy = true;
    button.disabled = true;
    back.disabled = true;
    const yearField = panel.querySelector('[data-evaluation-year]');
    if (yearField) {
      yearField.disabled = true;
      attachYearPicker(yearField);
    }
    status.textContent = publishing ? 'Publicando questionário…' : 'Enviando questionário…';
    try {
      await request(input);
      if (!live()) return;
      if (input.kind === 'self') {sent.add('self');onSelfSubmitted();}
      if (publishing) {
        adminData = null;
        await load('Questionário publicado.');
      } else if (input.kind === 'leadership') {
        leadershipLoad = {at:Date.now(),promise:Promise.resolve({tasks:formTasks.filter(task => task.subjectUid !== input.subjectUid)})};
        render();
        status.textContent = 'Questionário enviado.';
      } else {
        await load('Questionário enviado.');
      }
    } catch (error) {
      if (live()) status.textContent = errorMessage(error);
    } finally {
      busy = false;
      back.disabled = false;
      if (live() && button.isConnected) button.disabled = false;
      const currentYearField = panel.querySelector('[data-evaluation-year]');
      if (live() && currentYearField && !requiredCampaign) {
        currentYearField.disabled = false;
        attachYearPicker(currentYearField);
      }
    }
  }

  back.addEventListener('click',returnToList);
  panel.addEventListener('click',action);
  panel.addEventListener('change',selectSubject);
  panel.addEventListener('toggle',toggleRounds,true);
  panel.addEventListener('submit',submit);
  void load();
  return () => {
    active = false;
    back.removeEventListener('click',returnToList);
    panel.removeEventListener('click',action);
    panel.removeEventListener('change',selectSubject);
    panel.removeEventListener('toggle',toggleRounds,true);
    panel.removeEventListener('submit',submit);
  };
}
