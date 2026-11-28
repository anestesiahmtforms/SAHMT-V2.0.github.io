import {SURVEY_ACTIVITIES} from '../communication/obligations.js';
import {activityRuleId} from './functional-activity-ranking.js';
import {readScoreRules, saveScoreRule} from './functional-score-rules.js';

export async function mountScoringCenter(body, client, uid, current) {
  const rules = await readScoreRules();
  if (!current()) return;
  const choices = new Map();
  let managementRule, managementLoaded = false;
  const add = (id, module, activity) => choices.set(id, {module, activity});
  add('SURVEY', 'Pesquisas obrigatórias', 'Valor padrão por conclusão');
  add('TRAINING', 'Treinamentos obrigatórios', 'Valor padrão por conclusão');
  for (const [id, title] of Object.entries(SURVEY_ACTIVITIES)) add(activityRuleId({kind:'SURVEY', id}), 'Pesquisas obrigatórias', title);
  add('management', 'Gestão', 'Conclusão de tarefa revisada');
  for (const [id, rule] of rules) add(id, rule.module, rule.activity);

  body.innerHTML = `<form class="functional-scoring-form">
    <label>Regra de pontuação<select name="rule"></select></label>
    <fieldset hidden><legend>Nova regra do ecossistema</legend>
    <label>Módulo<input name="module" maxlength="100"></label>
    <label>Atividade<input name="activity" maxlength="240"></label></fieldset>
    <label>Pontos por conclusão<input name="points" type="number" min="0" max="1000" step="1" required></label>
    <p data-rule-scope></p><button class="secondary-button" type="submit">Salvar pontuação</button>
    <p role="status"></p></form><small data-catalog-status></small>`;
  const form = body.querySelector('form'), fields = form.elements;
  const select = fields.namedItem('rule'), points = fields.namedItem('points'), extra = form.querySelector('fieldset');
  const status = form.querySelector('[role=status]'), scope = form.querySelector('[data-rule-scope]');
  function options(value) {
    select.replaceChildren();
    for (const [id, entry] of choices) select.add(new Option(entry.module + ' · ' + entry.activity, id));
    select.add(new Option('Cadastrar atividade de outro módulo', 'new'));
    select.value = value;
  }
  async function render() {
    const key = select.value, custom = key === 'new', external = custom || key.startsWith('custom-');
    extra.hidden = !custom;
    extra.disabled = !custom;
    fields.namedItem('module').required = fields.namedItem('activity').required = custom;
    points.min = key === 'management' ? '1' : '0';
    form.querySelector('[type=submit]').disabled = false;
    if (key === 'management') {
      scope.textContent = 'O valor vale para novas tarefas da Gestão e segue a revisão de conclusão prevista no módulo.';
      points.value = '';
      status.textContent = 'Carregando regra da Gestão…';
      form.querySelector('[type=submit]').disabled = true;
      try {
        if (!managementLoaded) {
          const {getManagementTaskScoringRule} = await import('./data.js');
          managementRule = await getManagementTaskScoringRule();
          managementLoaded = true;
        }
        if (!current() || select.value !== key) return;
        points.value = managementRule?.points ?? 10;
        status.textContent = managementRule?.active === false ? 'Regra atualmente inativa na Gestão.' : '';
        form.querySelector('[type=submit]').disabled = false;
      } catch {
        if (current() && select.value === key) status.textContent = 'Não foi possível carregar a regra da Gestão.';
      }
      return;
    }
    points.value = custom ? '' : rules.get(key)?.points ?? rules.get(key.split('-')[0])?.points ?? 1;
    scope.textContent = external ? 'Esta regra fica disponível para integração pelo módulo. O crédito automático depende do registro de conclusão na origem.' :
      'Este valor se aplica ao ranking, inclusive às conclusões já confirmadas. A regra da atividade tem prioridade sobre o valor padrão.';
    status.textContent = '';
  }
  options('SURVEY');
  render();
  select.addEventListener('change', render);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!current() || form.dataset.saving) return;
    const value = Number(points.value);
    if (!Number.isInteger(value) || value < 0 || value > 1000 || !form.reportValidity()) return;
    const key = select.value, custom = key === 'new';
    const entry = custom ? {module: fields.namedItem('module').value.trim(), activity: fields.namedItem('activity').value.trim()} : choices.get(key);
    if (!entry.module || !entry.activity) {status.textContent = 'Informe o módulo e a atividade.'; return;}
    form.dataset.saving = 'true';
    for (const control of form.querySelectorAll('input, select, button')) control.disabled = true;
    try {
      if (key === 'management') {
        if (!managementLoaded || !current()) return;
        const {saveManagementTaskScoringRule} = await import('./data.js');
        managementRule = await saveManagementTaskScoringRule({name:managementRule?.name ?? 'Conclusão de tarefa',
          description:managementRule?.description ?? 'Pontos concedidos após revisão da conclusão.',
          active:managementRule?.active ?? true, version:managementRule?.version ?? 0, points:value}, uid);
        if (current()) status.textContent = 'Pontuação salva na Gestão.';
        return;
      }
      let id = key;
      if (custom) {
        const canonical = [entry.module, entry.activity].map(s => s.normalize('NFC').toLocaleLowerCase('pt-BR'));
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(canonical)));
        id = 'custom-' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        if (rules.has(id)) {status.textContent = 'Esta regra já existe. Selecione-a para editar.'; return;}
      }
      if (!current()) return;
      const version = rules.get(id)?.version ?? 0;
      await saveScoreRule(id, {...entry, points:value}, uid, version);
      if (!current()) return;
      rules.set(id, {...entry, points:value, version:version + 1});
      choices.set(id, entry);
      options(id); render();
      status.textContent = 'Pontuação salva.';
    } catch (error) {
      if (current()) status.textContent = error.message === 'RULE_CHANGED' ? 'Esta regra foi alterada. Reabra a central para carregar o valor atual.' : 'Não foi possível salvar a pontuação. Tente novamente.';
    } finally {
      delete form.dataset.saving;
      for (const control of form.querySelectorAll('input, select, button')) control.disabled = false;
    }
  });
  const catalogStatus = body.querySelector('[data-catalog-status]');
  catalogStatus.textContent = 'Carregando treinamentos disponíveis…';
  try {
    const catalog = await client.request('ACTIVITY_CATALOG', {kind:'TRAINING'});
    if (!current()) return;
    for (const item of catalog.items) {
      const id = activityRuleId(item);
      if (!choices.has(id)) {
        add(id, 'Treinamentos obrigatórios', item.title);
        select.add(new Option('Treinamentos obrigatórios · ' + item.title, id), select.options.length - 1);
      }
    }
    catalogStatus.textContent = '';
  } catch {
    if (current()) catalogStatus.textContent = 'O acervo de treinamentos está indisponível. As regras já cadastradas continuam disponíveis.';
  }
}
