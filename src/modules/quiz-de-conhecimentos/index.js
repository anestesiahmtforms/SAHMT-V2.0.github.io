export async function mount(panel, {signal, isCurrent, request}) {
  const doc = panel.ownerDocument;
  const make = (tag, value = '', cls = '') => {
    const element = doc.createElement(tag);
    element.textContent = value;
    element.className = cls;
    return element;
  };
  const button = (label, cls = 'secondary-button') => {
    const b = make('button', label, cls);
    b.type = 'button';
    return b;
  };
  panel.classList.add('quiz-editor');
  const notice = make('p', 'Consultando o banco de questões…');
  notice.setAttribute('role', 'status');
  const form = make('form'), list = make('div'), title = make('h3');
  const question = make('textarea');
  question.required = true;
  question.maxLength = 260;
  question.rows = 3;
  question.placeholder = 'Escreva uma pergunta curta';
  const label = make('label', 'Enunciado');
  label.append(question);
  const choices = make('fieldset');
  choices.append(make('legend', 'Alternativas · marque a correta'));
  const add = button('Adicionar alternativa'), remove = button('Retirar última');
  const save = button('Salvar rascunho', 'primary-button');
  save.type = 'submit';
  const controls = make('div', '', 'quiz-controls');
  controls.append(add, remove);
  const rows = [];
  const update = () => {
    add.hidden = rows.length >= 6;
    remove.hidden = rows.length <= 2;
  };
  function option() {
    if (rows.length >= 6) return;
    const row = make('div', '', 'quiz-choice');
    const letter = String.fromCharCode(65 + rows.length);
    const radio = make('input'), input = make('input');
    radio.type = 'radio';
    radio.name = 'correct';
    radio.setAttribute('aria-label', 'Marcar ' + letter + ' como correta');
    radio.required = true;
    input.type = 'text';
    input.maxLength = 100;
    input.required = true;
    input.placeholder = 'Alternativa ' + letter;
    input.setAttribute('aria-label', input.placeholder);
    row.append(radio, input);
    rows.push({row, radio, input});
    choices.append(row);
    update();
  }
  for (let i = 0; i < 4; i++) option();
  add.addEventListener('click', option, {signal});
  remove.addEventListener('click', () => {
    if (rows.length > 2) rows.pop().row.remove();
    update();
  }, {signal});
  form.append(make('h3', 'Nova questão do banco próprio'), make('p', 'As questões próprias participam do sorteio para todos os grupos.'), label, choices, controls, save);
  const retry = button('Recarregar banco');
  retry.hidden = true;
  panel.replaceChildren(notice, retry);

  let busy = false, revision;
  function render(bank) {
    revision = bank.revision;
    const count = bank.items.filter(item => item.active).length;
    const source = make('section', '', 'quiz-source');
    const lib = bank.library;
    source.append(make('h3', 'Gestão de Documentos'),
      make('p', lib ? lib.documents + ' documentos · ' + lib.general + ' questões gerais · ' +
        lib.restricted + ' somente para efetivos.' : 'O acervo será conferido ao ativar.'),
      make('p', 'O sorteio reúne o acervo publicado e o banco próprio. Cada pessoa recebe perguntas inéditas.'));
    const schedule = make('section', '', 'quiz-release');
    schedule.append(make('h3', 'Liberação pelo administrador'));
    if (bank.slot) {
      const slot = bank.slot;
      schedule.append(make('p', 'Ativado para ' + slot.date.split('-').reverse().join('/') + ', das ' + slot.start +
        ' às ' + slot.end + ' (Brasília). Uma tentativa por pessoa. O encerramento impede novas respostas.'));
      if (bank.canSchedule) {
        const stop = button('Desativar período');
        stop.onclick = () => execute('quiz.stop', {revision}, 'Quiz desativado.');
        schedule.append(stop);
      }
    } else {
      schedule.append(make('p', 'Quiz desativado. Incluir questões no sorteio não exibe o banner.'));
      if (bank.canSchedule) {
        const release = make('form');
        function field(name, type) {
          const label = make('label', name);
          const input = make('input');
          input.type = type;
          input.required = true;
          label.append(input);
          release.append(label);
          return input;
        }
        const date = field('Dia', 'date'), start = field('Início', 'time'), end = field('Fim', 'time');
        date.min = bank.today;
        const activate = button('Ativar neste período', 'primary-button');
        activate.type = 'submit';
        activate.disabled = count === 0 && Boolean(lib) && lib.general + lib.restricted === 0;
        release.append(make('p', 'Horário de Brasília. Quem abrir o app nesse intervalo poderá responder uma questão em 10 segundos.'), activate);
        release.onsubmit = event => {
          event.preventDefault();
          if (start.value >= end.value) {
            notice.textContent = 'O fim deve ser posterior ao início no mesmo dia.';
            return;
          }
          void execute('quiz.schedule', {revision, date: date.value, start: start.value, end: end.value},
            'Período ativado. O banner só aparece durante o intervalo escolhido.');
        };
        schedule.append(release);
      }
    }
    title.textContent = 'Banco próprio · ' + count + ' em sorteio de ' + bank.items.length;
    list.replaceChildren();
    for (const item of [...bank.items].reverse()) {
      const box = make('details'), summary = make('summary', (item.active ? 'No sorteio' : 'Fora do sorteio') + ' · Geral' + ' · ' + item.question);
      const options = make('ol');
      item.options.forEach((value, i) => options.append(make('li', value + (i === item.correct ? ' ✓ Correta' : ''))));
      const toggle = button(item.active ? 'Retirar do sorteio' : 'Incluir no sorteio');
      toggle.disabled = Boolean(bank.slot);
      toggle.onclick = () => execute('quiz.toggle', {id: item.id, active: !item.active, revision},
        item.active ? 'Questão retirada do sorteio.' : 'Questão selecionada. A liberação depende da ativação do administrador.');
      box.append(summary, options, toggle);
      list.append(box);
    }
    if (!bank.items.length) list.append(make('p', 'O banco ainda está vazio.'));
    panel.replaceChildren(source, schedule, notice, retry, form, title, list);
  }

  async function execute(action, data, success) {
    if (busy || !isCurrent()) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    form.inert = list.inert = true;
    const release = panel.querySelector('.quiz-release');
    if (release) release.inert = true;
    retry.hidden = true;
    notice.textContent = 'Aguarde…';
    try {
      const bank = await request(action, data);
      if (!isCurrent()) return;
      render(bank);
      if (action === 'quiz.add') form.reset();
      notice.textContent = success;
    } catch (error) {
      if (!isCurrent()) return;
      const messages = {
        QUIZ_SOURCE_CHANGED: 'O acervo foi alterado. Confira a publicação na Gestão de Documentos.',
        QUIZ_EMPTY: 'Inclua pelo menos uma questão no sorteio.',
        QUIZ_WINDOW_INVALID: 'Escolha um período válido com pelo menos 10 segundos restantes.',
        QUIZ_WINDOW_EXISTS: 'Há um período ativado. Encerre-o antes de alterar o sorteio.',
        QUIZ_DUPLICATE: 'O enunciado já existe no banco.',
        QUIZ_CHANGED: 'O banco mudou. Recarregue antes de continuar.',
        QUIZ_INPUT_INVALID: 'Confira o enunciado e informe alternativas diferentes.',
        QUIZ_BANK_LIMIT: 'O banco atingiu o limite de armazenamento.',
        FI_SCORING_UNAVAILABLE: 'Confira o bônus do Quiz na Central antes de publicar.',
        FI_FORBIDDEN: 'Somente a Administração e a Coordenação Clínica podem gerenciar o Quiz.'
      };
      notice.textContent = messages[error.code] || 'Não foi possível confirmar a operação. Recarregue o banco.';
      retry.hidden = false;
      if (error.code === 'FI_FORBIDDEN') panel.replaceChildren(notice);
    } finally {
      busy = false;
      form.inert = list.inert = false;
      if (release) release.inert = false;
      panel.removeAttribute('aria-busy');
    }
  }
  retry.onclick = () => execute('quiz.bank', {}, '');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const options = rows.map(row => row.input.value.trim());
    if (new Set(options.map(s => s.toLowerCase())).size !== rows.length || options.includes('') || !question.value.trim()) {
      notice.textContent = 'Preencha o enunciado e use alternativas diferentes.';
      return;
    }
    void execute('quiz.add', {revision, question: question.value.trim(), options, correct: rows.findIndex(row => row.radio.checked)},
      'Rascunho salvo. Confira a questão no banco antes de publicar.');
  }, {signal});
  await execute('quiz.bank', {}, '');
}
