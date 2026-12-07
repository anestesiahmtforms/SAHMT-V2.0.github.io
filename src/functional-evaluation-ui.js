import {escapeHtml as esc} from './html-training-model.js';

const groups = {team:'Efetivos', substitute:'Substitutos'};
const roles = ['Gestor operacional', 'Gestão administrativa 1', 'Gestão administrativa 2'];
const questions = [
  'Responsabilidade com o trabalho', 'Ética nos relacionamentos', 'Espírito de equipe',
  'Compromisso com a equipe', 'Educação continuada'
];
const scale = ['Sem compromisso', 'Pouco compromisso', 'Compromissado', 'Muito compromissado'];

export function renderFunctionalEvaluationScore(average, unavailable = false) {
  const score = Number.isFinite(average) && average >= 1 && average <= 4
    ? average.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' de 4' : '';
  return '<section class="functional-score-panel" aria-label="Desempenho Funcional">' +
    '<div class="functional-score-band">Desempenho Funcional <strong>' +
    (score || (unavailable ? 'Indisponível' : 'Sem avaliação')) + '</strong></div>' +
    (score ? '' : '<p>' + (unavailable ? 'Reabra o painel para consultar a média.' : 'A média será exibida após a avaliação da equipe.') + '</p>') + '</section>';
}

function adminForm(data) {
  const options = data.reviewers.map(person =>
    '<option value="' + esc(person.uid) + '" data-manager="' + esc(person.manager) + '">' + esc(person.name + ' · ' + person.email) + '</option>').join('');
  const ready = new Set(data.reviewers.map(person => person.manager)).size >= 3;
  const open = data.groups.filter(group => group.members > 0 && group.total === group.completed);
  return '<ul>' + data.groups.map(({group,total,completed,members}) => '<li><strong>' + esc(groups[group]) + '</strong> · ' +
    (total ? completed + ' de ' + total + ' médias calculadas' : members + ' integrantes ativos') + '</li>').join('') + '</ul>' +
    (!ready ? '<p>São necessárias três contas dos gestores autorizados no cadastro de Pessoas.</p>' :
    !open.length ? '<p>Nenhum grupo está disponível para uma nova rodada.</p>' :
    '<form data-evaluation-publish><label>Grupo<select name="group" required><option value="">Selecione</option>' +
    open.map(group => '<option value="' + group.group + '">' + groups[group.group] + ' · ' + group.members + ' integrantes</option>').join('') + '</select></label>' +
    roles.map((role,index) => '<label>' + role + '<select name="reviewer' + index + '" required><option value="">Selecione a conta</option>' + options + '</select></label>').join('') +
    '<p>Confira as contas. Os avaliadores e os Efetivos com autoavaliação receberão o questionário na tela inicial do SAHMT.</p>' +
    '<button type="submit" class="primary-button">Publicar questionário</button></form>');
}

function questionnaire(tasks) {
  if (!tasks.length) return '<p>Nenhum questionário pendente para esta conta.</p>';
  return '<form data-evaluation-ballot autocomplete="off"><label>Integrante<select name="subject" required><option value="">Selecione</option>' +
    tasks.map((task,index) => '<option value="' + index + '">' + esc(task.name + ' · ' + groups[task.group] + (task.kind === 'self' ? ' · Autoavaliação' : ' · Avaliação de gestor')) + '</option>').join('') +
    '</select></label><div data-evaluation-questions hidden>' +
    '<p>O Desempenho Funcional mostra a média das três avaliações dos gestores. A autoavaliação é registrada à parte.</p>' +
    questions.map((question,index) => '<label>' + question + '<select name="score' + index + '" required><option value="">Selecione a nota</option>' +
      scale.map((label,score) => '<option value="' + (score + 1) + '">' + (score + 1) + ' · ' + label + '</option>').join('') + '</select></label>').join('') +
    '<button type="submit" class="primary-button">Enviar avaliação</button></div></form>';
}

export function mountFunctionalEvaluation(host,{admin=false,request,isCurrent=()=>true}={}) {
  let active = true;
  let tasks = [];
  const live = () => active && isCurrent();
  const status = host.querySelector('[data-evaluation-status]');
  const panel = host.querySelector('[data-evaluation-panel]');
  function errorMessage(error) {
    if (error?.message === 'FK_EVALUATION_MANAGERS_NOT_CONFIGURED') return 'As contas institucionais dos gestores precisam ser configuradas no Funcional antes da publicação.';
    if (error?.message === 'FK_EVALUATION_CONFLICT') return 'A rodada mudou ou ainda está em andamento. Atualize a tela antes de tentar novamente.';
    if (['FK_AUTH_DENIED','FK_FOLDER_DISABLED'].includes(error?.message)) return 'Avaliação Funcional indisponível para esta conta.';
    return 'Não foi possível acessar a Avaliação Funcional. Tente novamente.';
  }
  async function load(message='') {
    try {
      const data = await request({operation:admin ? 'ADMIN' : 'TASKS'});
      if (!live()) return;
      tasks = data.tasks || [];
      panel.innerHTML = admin ? adminForm(data) : questionnaire(tasks);
      panel.querySelector('[name="subject"]')?.addEventListener('change',event => {
        for (const field of panel.querySelectorAll('select[name^="score"]')) field.value = '';
        panel.querySelector('[data-evaluation-questions]').hidden = !event.target.value;
      });
      status.textContent = message;
    } catch (error) {
      if (!live()) return;
      status.textContent = [message,errorMessage(error)].filter(Boolean).join(' ');
      panel.innerHTML = '<button type="button" class="secondary-button">Atualizar</button>';
      panel.querySelector('button').onclick = () => void load();
    }
  }
  async function submit(event) {
    event.preventDefault();
    if (!live()) return;
    const form = event.target;
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    if (!button || button.disabled) return;
    let input;
    if (admin) {
      const choices = roles.map((_,index) => form.elements.namedItem('reviewer' + index).selectedOptions[0]);
      if (new Set(choices.map(choice => choice.dataset.manager)).size !== 3) {
        status.textContent = 'Selecione três gestores distintos.'; return;
      }
      input = {operation:'PUBLISH',group:values.get('group'),reviewers:choices.map(choice => choice.value)};
    } else {
      const task = values.get('subject') === '' ? null : tasks[Number(values.get('subject'))];
      if (!task) return;
      const {group,campaign,subjectUid,kind} = task;
      input = {operation:'SUBMIT',group,campaign,subjectUid,kind,answers:questions.map((_,index) => Number(values.get('score' + index)))};
    }
    button.disabled = true;
    status.textContent = admin ? 'Publicando questionário…' : 'Enviando avaliação…';
    try {
      await request(input);
      if (live()) await load(admin ? 'Questionário publicado para as contas autorizadas.' : 'Avaliação recebida.');
    } catch (error) {
      if (live()) status.textContent = errorMessage(error);
    } finally {
      if (live() && button.isConnected) button.disabled = false;
    }
  }
  panel.addEventListener('submit',submit);
  void load();
  return () => { active = false; panel.removeEventListener('submit',submit); };
}
