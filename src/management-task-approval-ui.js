import {pointLabel} from './functional-activity-ranking.js';
import {managementTaskPoints} from './management-task-points.js';

export function mountManagementTaskApprovals(host, {request, current}) {
  host.innerHTML = '<h3>Tarefas de Gestão</h3><details><summary>Consultar tarefas concluídas</summary><div data-task-cards></div><p role="status"></p><button type="button" class="secondary-button" hidden>Carregar mais</button></details>';
  const panel = host.querySelector('details');
  const cards = panel.querySelector('[data-task-cards]');
  const status = panel.querySelector('[role="status"]');
  const more = panel.querySelector('button');
  const {maximum, step} = managementTaskPoints;

  function renderTask(task) {
    const minimum=task.minimumPoints??managementTaskPoints.minimum;
    const card = host.ownerDocument.createElement('article');
    card.className = 'fi-contribution-card';
    card.dataset.scoredCard='';
    card.dataset.progressColor='yellow';
    card.innerHTML = '<h4></h4><p></p><div></div><p role="status"></p>';
    const [title, context, controls, message] = card.children;
    title.textContent = task.title || 'Tarefa de Gestão';
    context.textContent = [task.area, task.responsibleName].filter(Boolean).join(' · ');
    const showCredit = points => {
      card.dataset.progressColor='green';
      controls.replaceChildren();
      message.textContent = 'Conclusão aprovada · ' + pointLabel(points) + ' no ranking';
    };

    if (task.points !== null) {
      showCredit(task.points);
      return card;
    }
    controls.innerHTML = '<form><label>Pontos pela conclusão<input name="points" type="number" min="'+minimum+'" max="'+maximum+'" step="'+step+'" required></label><button type="submit" class="primary-button">Aprovar conclusão e lançar pontos</button></form>';
    const form = controls.querySelector('form');
    const button = form.querySelector('button');
    const input = form.elements.points;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!current() || button.disabled || !form.reportValidity()) return;
      const points = input.valueAsNumber;
      button.disabled = input.disabled = true;
      message.textContent = 'Registrando aprovação…';
      try {
        const result = await request('managementTask.approve', {activityId: task.activityId, points});
        if (current()) showCredit(result.points);
      } catch (error) {
        if (!current()) return;
        message.textContent = ({
          FI_SCORING_UNAVAILABLE:'A regra de pontuação está indisponível. Nenhum ponto foi lançado.',
          FI_INPUT_INVALID:'Confira o valor e reabra Ações para consultar o mínimo vigente.',
          FI_ACTION_CHANGED: 'A aprovação já foi registrada. Reabra Ações para consultar.',
          FI_FORBIDDEN: 'Sua autorização para revisar esta tarefa não está ativa.',
          FI_ACTION_MEMBER_NOT_ELIGIBLE: 'O responsável precisa ter acesso ativo ao app.',
          FI_TASK_NOT_REVIEWABLE: 'A conclusão registrada não está disponível para aprovação.'
        })[error.code] || 'Não foi possível confirmar o lançamento. Você pode tentar novamente.';
      } finally {
        if (current()) button.disabled = input.disabled = false;
      }
    });
    return card;
  }

  async function load(cursor = null) {
    more.disabled = true;
    status.textContent = 'Carregando tarefas…';
    try {
      const page = await request('managementTask.list', {cursor});
      if (!current()) return;
      for (const task of page.items) cards.append(renderTask(task));
      more.hidden = !page.nextCursor;
      more.textContent = 'Carregar mais';
      more.onclick = () => void load(page.nextCursor);
      status.textContent = cards.childElementCount ? '' : page.nextCursor ? 'Há mais registros para consultar.' : 'Nenhuma tarefa concluída disponível.';
    } catch {
      if (!current()) return;
      status.textContent = 'Não foi possível consultar as tarefas.';
      more.hidden = false;
      more.textContent = 'Tentar novamente';
      more.onclick = () => void load(cursor);
    } finally {
      if (current()) more.disabled = false;
    }
  }

  function loadWhenOpened() {
    if (!panel.open) return;
    panel.removeEventListener('toggle', loadWhenOpened);
    void load();
  }
  panel.addEventListener('toggle', loadWhenOpened);
}
