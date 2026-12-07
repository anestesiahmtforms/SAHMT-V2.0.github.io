import {escapeHtml as esc} from './html-training-model.js';
import {formatPerformancePercentage,normalizePercentage} from './functional-total-performance.js';

const groups = {team:'Efetivos', substitute:'Substitutos'};
const questions = [
  'Responsabilidade com o trabalho', 'Ética nos relacionamentos', 'Espírito de equipe',
  'Compromisso com a equipe', 'Educação continuada'
];
const scale = ['Sem compromisso', 'Pouco compromisso', 'Compromissado', 'Muito compromissado'];
const maximumPoints = questions.length * scale.length;
const pointsFormat = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const titles = {
  self:'AUTOAVALIAÇÃO',
  individual:'AVALIAÇÃO INDIVIDUAL',
  leadership:'AVALIAÇÃO DOS GESTORES ADMINISTRATIVOS',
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
  return '<ul>' + data.groups.map(({group,total,completed,members}) =>
    '<li><strong>' + esc(groups[group]) + '</strong> · ' + (total ? completed + ' de ' + total + ' avaliações consolidadas' : members + ' integrantes ativos') + '</li>').join('') + '</ul>' +
    (data.reviewers.length !== 3 ? '<p>As três contas dos gestores precisam estar ativas para publicar uma rodada.</p>' :
      !open.length ? '<p>Nenhum grupo está disponível para uma nova rodada.</p>' :
      '<form data-evaluation-publish><label>Grupo<select name="group" required><option value="">Selecione</option>' +
      open.map(({group,members}) => '<option value="' + group + '">' + groups[group] + ' · ' + members + ' integrantes</option>').join('') + '</select></label>' +
      '<button type="submit" class="primary-button">Publicar questionário</button></form>');
}

function questionnaire(people,self) {
  if (!people.length) return '<p>Nenhum questionário pendente.</p>';
  const subject = self ? '<p><strong>' + esc(people[0].name) + '</strong></p>' :
    '<label>Usuário<select name="subject" required><option value="">Selecione</option>' +
    people.map((person,index) => '<option value="' + index + '">' + esc(person.name +
      (groups[person.group] ? ' · ' + groups[person.group] : '')) + '</option>').join('') + '</select></label>';
  return '<form data-evaluation-ballot autocomplete="off">' + subject +
    '<fieldset data-evaluation-questions' + (self ? '' : ' hidden disabled') + '><legend>Perguntas</legend>' +
    questions.map((question,index) => '<label>' + question + '<select name="score' + index + '" required><option value="">Selecione a nota</option>' +
      scale.map((label,score) => '<option value="' + (score + 1) + '">' + (score + 1) + ' · ' + label + '</option>').join('') + '</select></label>').join('') +
    '<button type="submit" class="primary-button">Enviar questionário</button></fieldset></form>';
}

function reportMarkup(members,self) {
  if (!self) {
    if (!members.length) return '<p>Nenhuma rodada publicada para este grupo.</p>';
    return '<table class="functional-evaluation-report"><thead><tr><th scope="col">Integrante</th><th scope="col">Média</th></tr></thead><tbody>' +
      members.map(member => '<tr><th scope="row">' + esc(member.name) + '</th><td>' +
        (normalizePercentage(member.percentage) === null ? 'Aguardando as três avaliações' :
          '<strong>' + formatPerformancePercentage(member.percentage) + '</strong><small>' +
          pointsFormat.format(member.percentage * maximumPoints / 100) + ' de ' + maximumPoints + ' pontos</small>') +
        '</td></tr>').join('') + '</tbody></table>';
  }
  const responses = members.filter(member => member.answers);
  if (!responses.length) return '<p>Nenhuma autoavaliação enviada neste grupo.</p>';
  return '<ul class="functional-self-report">' + responses.map(member =>
    '<li><details><summary>' + esc(member.name) + '</summary><dl>' +
    questions.map((question,index) => '<div><dt>' + question + '</dt><dd>' + esc(member.answers[index]) + ' · ' +
      esc(scale[member.answers[index]-1]) + '</dd></div>').join('') + '</dl></details></li>').join('') + '</ul>';
}

export function mountFunctionalEvaluation(host,{request,isCurrent=()=>true}={}) {
  let active = true;
  let data;
  let view = null;
  let formTasks = [];
  let busy = false;
  let revision = 0;
  let reportGroup = 'team';
  let leadershipLoad;
  let adminData;
  const live = () => active && isCurrent();
  const status = host.querySelector('[data-evaluation-status]');
  const panel = host.querySelector('[data-evaluation-panel]');
  const views = () => [
    (data.selfEligible || data.canReadGroup) && 'self',
    data.managerSlot > 0 && 'individual',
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
    target.innerHTML = '<p role="status">Carregando…</p>';
    try {
      const result = await (leadership ? leadershipTasks() : request({operation:self ? 'SELF_REPORT' : 'AVERAGES',group:self?'team':reportGroup}));
      if (!live() || ticket !== revision || !target.isConnected) return;
      if (leadership) {
        formTasks = result.tasks;
        target.innerHTML = questionnaire(formTasks,false);
      } else {
        target.innerHTML = reportMarkup(result.members,self);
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
    if (view === null) {
      const options = views();
      panel.innerHTML = options.length ? '<nav class="functional-evaluation-actions" aria-label="Avaliações">' + options.map(key =>
        '<button type="button" data-evaluation-view="' + key + '">' + titles[key] + '</button>').join('') + '</nav>' +
        (data.canPublish ? '<details data-evaluation-rounds><summary>Rodadas de avaliação</summary><div data-evaluation-admin></div></details>' : '') :
        '<p>Desempenho Funcional indisponível para esta conta.</p>';
      if (focus) panel.querySelector('[data-evaluation-view]')?.focus();
      return;
    }
    const self = view === 'self';
    const report = view === 'averages' || self && data.canReadGroup;
    formTasks = view === 'individual' ? data.tasks.filter(task => task.kind === 'manager') :
      self ? data.tasks.filter(task => task.kind === 'self') : [];
    panel.innerHTML = '<header class="functional-evaluation-form-header"><h2 tabindex="-1" data-evaluation-form-title>' + titles[view] +
      '</h2><button type="button" class="secondary-button" data-evaluation-back>Voltar às avaliações</button></header>' +
      (view === 'individual' || self && data.selfEligible ? questionnaire(formTasks,self) : '') +
      (view === 'leadership' ? '<div data-evaluation-leadership></div>' : '') +
      (report ? '<section class="functional-evaluation-report-panel" aria-label="' + (self ? 'Autoavaliações recebidas' : 'Resultados do grupo') + '">' +
        (self ? '<h3>Autoavaliações dos efetivos</h3>' :
          '<label>Grupo<select data-evaluation-group>' + Object.entries(groups).map(([id,name]) =>
            '<option value="' + id + '"' + (reportGroup === id ? ' selected' : '') + '>' + name + '</option>').join('') + '</select></label>') +
        '<div data-evaluation-report aria-live="polite"></div></section>' : '');
    if (focus) panel.querySelector('[data-evaluation-form-title]')?.focus();
    void loadPanel();
  }

  async function load(message='') {
    try {
      const result = await request({operation:'TASKS'});
      if (!live()) return;
      data = result;
      if (view && !views().includes(view)) view = null;
      render();
      status.textContent = message;
      if (result.canReviewLeadership) void leadershipTasks().catch(() => {});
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
    } else if (event.target.closest('[data-evaluation-back]')) view = null;
    else return;
    status.textContent = '';
    render(true);
  }

  function selectSubject(event) {
    if (event.target.matches('[data-evaluation-group]')) {
      reportGroup = event.target.value;
      void loadPanel();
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
      input = {operation:'SUBMIT',group,campaign,subjectUid,kind,answers:questions.map((_,index) => Number(values.get('score' + index)))};
    }
    busy = true;
    button.disabled = true;
    status.textContent = publishing ? 'Publicando questionário…' : 'Enviando questionário…';
    try {
      await request(input);
      if (!live()) return;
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
      if (live() && button.isConnected) button.disabled = false;
    }
  }

  panel.addEventListener('click',action);
  panel.addEventListener('change',selectSubject);
  panel.addEventListener('toggle',toggleRounds,true);
  panel.addEventListener('submit',submit);
  void load();
  return () => {
    active = false;
    panel.removeEventListener('click',action);
    panel.removeEventListener('change',selectSubject);
    panel.removeEventListener('toggle',toggleRounds,true);
    panel.removeEventListener('submit',submit);
  };
}
