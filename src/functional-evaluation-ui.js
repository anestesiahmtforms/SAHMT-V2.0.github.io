import {escapeHtml as esc} from './html-training-model.js';

const groups = {team:'Efetivos', substitute:'Substitutos'};
const questions = [
  'Responsabilidade com o trabalho', 'Ética nos relacionamentos', 'Espírito de equipe',
  'Compromisso com a equipe', 'Educação continuada'
];
const scale = ['Sem compromisso', 'Pouco compromisso', 'Compromissado', 'Muito compromissado'];

const scoreLabel = value => value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' de 4';

export function renderFunctionalEvaluationScore(median, unavailable = false) {
  const score = Number.isFinite(median) && median >= 1 && median <= 4 ? scoreLabel(median) : '';
  return '<section class="functional-score-panel" aria-label="Desempenho Funcional">' +
    '<div class="functional-score-band">Desempenho Funcional <strong>' +
    (score || (unavailable ? 'Indisponível' : 'Sem avaliação')) + '</strong></div>' +
    (score ? '' : '<p>' + (unavailable ? 'Reabra o painel para consultar a média.' : 'A mediana será exibida após as três avaliações dos gestores.') + '</p>') + '</section>';
}

function adminForm(data) {
  const open = data.groups.filter(group => group.members > 0 && group.total === group.completed);
  return '<ul>' + data.groups.map(({group,total,completed,members}) => '<li><strong>' + esc(groups[group]) + '</strong> · ' +
    (total ? completed + ' de ' + total + ' medianas calculadas' : members + ' integrantes ativos') + '</li>').join('') + '</ul>' +
    (data.reviewers.length !== 3 ? '<p>As três contas dos gestores precisam estar ativas para publicar uma rodada.</p>' :
    !open.length ? '<p>Nenhum grupo está disponível para uma nova rodada.</p>' :
    '<form data-evaluation-publish><label>Grupo<select name="group" required><option value="">Selecione</option>' +
    open.map(group => '<option value="' + group.group + '">' + groups[group.group] + ' · ' + group.members + ' integrantes</option>').join('') + '</select></label>' +
    '<button type="submit" class="primary-button">Publicar questionário</button></form>');
}

const formTitle = slot => slot === 0 ? 'AUTOAVALIAÇÃO' : slot === 4 ? 'MEDIANA DO GRUPO' : 'AVALIAÇÃO GESTOR ' + slot;

function questionnaire(people,{self=false,preview=false}={}) {
  if (!people.length) return '<p>Nenhum questionário pendente para esta conta.</p>';
  const subject = self ? '<p><strong>' + esc(people[0].name) + '</strong></p>' :
    '<label>Integrante<select name="subject" required><option value="">Selecione</option>' +
    people.map((person,index) => '<option value="' + index + '">' + esc(person.name + ' · ' + groups[person.group]) + '</option>').join('') + '</select></label>';
  return '<form data-evaluation-ballot autocomplete="off">' + subject +
    '<fieldset data-evaluation-questions' + (self ? '' : ' hidden') + (preview ? ' disabled' : '') + '><legend>Perguntas</legend>' +
    (self ? '<p>A autoavaliação é registrada à parte da mediana dos gestores.</p>' : '') +
    questions.map((question,index) => '<label>' + question + '<select name="score' + index + '" required><option value="">Selecione a nota</option>' +
      scale.map((label,score) => '<option value="' + (score + 1) + '">' + (score + 1) + ' · ' + label + '</option>').join('') + '</select></label>').join('') +
    (preview ? '' : '<button type="submit" class="primary-button">Enviar avaliação</button>') + '</fieldset></form>';
}

function reportMarkup(members,self) {
  if (!members.length) return '<p>Nenhuma rodada publicada para este grupo.</p>';
  if (!self) return '<table class="functional-evaluation-report"><thead><tr><th scope="col">Integrante</th><th scope="col">Mediana</th></tr></thead><tbody>' +
    members.map(member => '<tr><th scope="row">' + esc(member.name) + '</th><td>' +
      (Number.isFinite(member.median) ? scoreLabel(member.median) : 'Aguardando gestores') + '</td></tr>').join('') + '</tbody></table>';
  return '<ul class="functional-self-report">' + members.map(member => {
    if (!member.answers) return '<li><strong>' + esc(member.name) + '</strong> · Pendente</li>';
    const score = scoreLabel(member.answers.reduce((total,answer) => total + answer, 0) / questions.length);
    return '<li><details><summary>' + esc(member.name) + ' · ' + score + '</summary><dl>' +
      questions.map((question,index) => '<div><dt>' + question + '</dt><dd>' + esc(member.answers[index]) + ' · ' +
        esc(scale[member.answers[index]-1]) + '</dd></div>').join('') + '</dl></details></li>';
  }).join('') + '</ul>';
}

export function mountFunctionalEvaluation(host,{admin=false,displayName='',request,isCurrent=()=>true}={}) {
  let active = true;
  let data;
  let view = null;
  let formTasks = [];
  let busy = false;
  let reportRevision = 0;
  let reportGroup = 'team';
  const live = () => active && isCurrent();
  const status = host.querySelector('[data-evaluation-status]');
  const panel = host.querySelector('[data-evaluation-panel]');
  function errorMessage(error) {
    if (error?.message === 'FK_EVALUATION_MANAGERS_NOT_CONFIGURED') return 'As contas dos gestores precisam ser configuradas antes da publicação.';
    if (error?.message === 'FK_EVALUATION_CONFLICT') return 'A rodada mudou ou ainda está em andamento. Atualize a tela antes de tentar novamente.';
    if (['FK_AUTH_DENIED','FK_FOLDER_DISABLED'].includes(error?.message)) return 'Desempenho Funcional indisponível para esta conta.';
    return 'Não foi possível acessar o Desempenho Funcional. Tente novamente.';
  }
  const canOpen = slot => slot === 0 ? data.selfEligible || data.canReadGroup : slot === 4 ? data.canReadGroup :
    admin || data.managerSlot === slot || data.tasks.some(task => task.managerSlot === slot);
  async function loadReport() {
    const target = panel.querySelector('[data-evaluation-report]');
    if (!target) return;
    const revision = ++reportRevision;
    const self = view === 0;
    target.innerHTML = '<p role="status">Carregando resultados…</p>';
    try {
      const result = await request(self ? {operation:'SELF_REPORT'} : {operation:'MEDIANS',group:reportGroup});
      if (live() && revision === reportRevision && target.isConnected)
        target.innerHTML = reportMarkup(result.members,self);
    } catch (error) {
      if (live() && revision === reportRevision && target.isConnected) target.textContent = errorMessage(error);
    }
  }
  function render(focus=false) {
    reportRevision++;
    if (view === null) {
      panel.innerHTML = '<nav class="functional-evaluation-actions" aria-label="Questionários">' + [0,1,2,3,4].map(slot =>
        '<button type="button" class="secondary-button" data-evaluation-view="' + slot + '"' + (canOpen(slot) ? '' : ' disabled') + '>' +
        formTitle(slot) + '</button>').join('') + '</nav>' + (admin ? adminForm(data) : '');
      if (focus) panel.querySelector('[data-evaluation-view]:enabled')?.focus();
      return;
    }
    const self = view === 0;
    const medians = view === 4;
    formTasks = data.tasks.filter(task => self ? task.kind === 'self' : task.kind === 'manager' && task.managerSlot === view);
    const preview = admin && !self && !medians && !formTasks.length;
    const waitingSelf = self && data.selfEligible && !formTasks.length;
    const ownForm = waitingSelf ? '<p>Nenhuma autoavaliação pendente.</p>' + questionnaire([{name:displayName}],{self:true,preview:true}) :
      questionnaire(preview ? data.previewMembers : formTasks,{self,preview});
    panel.innerHTML = '<header class="functional-evaluation-form-header"><h2 tabindex="-1" data-evaluation-form-title>' + formTitle(view) +
      '</h2><button type="button" class="secondary-button" data-evaluation-back>Voltar aos questionários</button></header>' +
      (medians ? '<label for="evaluation-report-group">Grupo</label><select id="evaluation-report-group" data-evaluation-group>' + Object.entries(groups).map(([id,name]) =>
        '<option value="' + id + '"' + (reportGroup===id ? ' selected' : '') + '>' + name + '</option>').join('') + '</select></label>' :
        (preview ? '<p>Visualização da administração.</p>' : '') + (self&&!data.selfEligible ? '' : ownForm)) +
      (medians || self&&data.canReadGroup ? '<section class="functional-evaluation-report-panel" aria-label="Resultados do grupo">' +
        (self ? '<h3>Autoavaliações dos Efetivos</h3>' : '') + '<div data-evaluation-report aria-live="polite"></div></section>' : '');
    if (focus) panel.querySelector('[data-evaluation-form-title]')?.focus();
    void loadReport();
  }
  async function load(message='') {
    try {
      const result = await request({operation:admin ? 'ADMIN' : 'TASKS'});
      if (!live()) return;
      data = {...result,tasks:result.tasks||[],previewMembers:result.previewMembers||[]};
      render();
      status.textContent = message;
    } catch (error) {
      if (!live()) return;
      status.textContent = [message,errorMessage(error)].filter(Boolean).join(' ');
      panel.innerHTML = '<button type="button" class="secondary-button" data-evaluation-refresh>Atualizar</button>';
    }
  }
  function action(event) {
    if (!live() || busy) return;
    if (event.target.closest('[data-evaluation-refresh]')) { void load(); return; }
    const button = event.target.closest('[data-evaluation-view]');
    if (button && !button.disabled && data && canOpen(Number(button.dataset.evaluationView))) {
      view = Number(button.dataset.evaluationView);
    } else if (event.target.closest('[data-evaluation-back]')) view = null;
    else return;
    status.textContent = '';
    render(true);
  }
  function selectSubject(event) {
    if (event.target.matches('[data-evaluation-group]')) {
      reportGroup = event.target.value;
      void loadReport();
      return;
    }
    if (!event.target.matches('[name="subject"]')) return;
    for (const field of panel.querySelectorAll('select[name^="score"]')) field.value = '';
    panel.querySelector('[data-evaluation-questions]').hidden = event.target.value === '';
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
      input = {operation:'PUBLISH',group:values.get('group'),reviewers:data.reviewers.map(person => person.uid)};
    } else {
      const subject = values.get('subject');
      const task = view === 0 ? formTasks[0] : subject ? formTasks[Number(subject)] : null;
      if (!task) return;
      const {group,campaign,subjectUid,kind} = task;
      input = {operation:'SUBMIT',group,campaign,subjectUid,kind,answers:questions.map((_,index) => Number(values.get('score' + index)))};
    }
    busy = true;
    button.disabled = true;
    status.textContent = publishing ? 'Publicando questionário…' : 'Enviando avaliação…';
    try {
      await request(input);
      if (live()) await load(publishing ? 'Questionário publicado para as contas autorizadas.' : 'Avaliação recebida.');
    } catch (error) {
      if (live()) status.textContent = errorMessage(error);
    } finally {
      busy = false;
      if (live() && button.isConnected) button.disabled = false;
    }
  }
  panel.addEventListener('click',action);
  panel.addEventListener('change',selectSubject);
  panel.addEventListener('submit',submit);
  void load();
  return () => {
    active = false;
    panel.removeEventListener('click',action);
    panel.removeEventListener('change',selectSubject);
    panel.removeEventListener('submit',submit);
  };
}
