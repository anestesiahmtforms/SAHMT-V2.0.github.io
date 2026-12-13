export async function mount(panel, {signal, isCurrent, request}) {
  const doc = panel.ownerDocument;
  const make = (tag, value = '', cls = '') => {
    const element = doc.createElement(tag);
    element.textContent = value;
    element.className = cls;
    return element;
  };
  const button = (label, cls = 'secondary-button') => {
    const element = make('button', label, cls);
    element.type = 'button';
    return element;
  };
  panel.classList.add('quiz-editor');
  const notice = make('p', 'Consultando o banco de questões…');
  notice.setAttribute('role', 'status');
  const retry = button('Recarregar banco');
  retry.hidden = true;
  let busy = false, revision, fileInput;

  async function execute(action, data, success) {
    if (busy || !isCurrent()) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    panel.inert = true;
    notice.textContent = 'Aguarde…';
    try {
      const bank = await request(action, data);
      if (!isCurrent()) return;
      render(bank);
      notice.textContent = success;
    } catch (error) {
      if (!isCurrent()) return;
      const messages = {
        QUIZ_SOURCE_CHANGED: 'O acervo foi alterado. Confira a publicação na Gestão de Documentos.',
        QUIZ_EMPTY: 'Inclua questões no banco próprio ou publique documentos com questões.',
        QUIZ_WINDOW_INVALID: 'Escolha um período válido com pelo menos 30 segundos restantes.',
        QUIZ_WINDOW_EXISTS: 'Há um período ativado. Encerre-o antes de alterar o banco.',
        QUIZ_DUPLICATE: 'Há uma pergunta repetida no banco próprio ou no acervo publicado.',
        QUIZ_CHANGED: 'O banco mudou. Recarregue antes de continuar.',
        QUIZ_INPUT_INVALID: 'Confira o arquivo JSON, o enunciado, as alternativas e o índice da resposta correta.',
        QUIZ_BANK_LIMIT: 'O banco atingiu o limite de armazenamento.',
        FI_SCORING_UNAVAILABLE: 'Confira o bônus do Quiz na Central antes de publicar.',
        FI_FORBIDDEN: 'Somente a Administração e a Coordenação Clínica podem gerenciar o Quiz.'
      };
      notice.textContent = messages[error.code] || 'Não foi possível confirmar a operação. Recarregue o banco.';
      retry.hidden = false;
      if (error.code === 'FI_FORBIDDEN') panel.replaceChildren(notice);
    } finally {
      busy = false;
      panel.inert = false;
      panel.removeAttribute('aria-busy');
    }
  }

  async function importBank(event) {
    event.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) {
      notice.textContent = 'Escolha o arquivo JSON do banco preparado previamente.';
      return;
    }
    if (file.size > 180000) {
      notice.textContent = 'O arquivo precisa ter até 180 KB. Divida o banco em arquivos menores.';
      return;
    }
    let data;
    try { data = JSON.parse(await file.text()); }
    catch {
      notice.textContent = 'O arquivo não contém JSON válido.';
      return;
    }
    if (!data || !Array.isArray(data.questions) || !data.questions.length || data.questions.length > 250) {
      notice.textContent = 'O arquivo deve conter de 1 a 250 perguntas no campo questions.';
      return;
    }
    await execute('quiz.import', {revision, questions:data.questions}, 'Banco próprio importado e incluído no sorteio.');
    fileInput.value = '';
  }

  const reload = () => execute('quiz.bank', {review:true}, '');
  retry.onclick = reload;

  function card(item, original) {
    const article = make('article', '', 'quiz-question');
    const header = make('header');
    header.append(make('span', item.restricted ? 'Somente efetivos' : 'Geral', 'quiz-audience'));
    if (original) {
      header.append(make('span', [item.sourceTitle, item.sourceVersion && 'v' + item.sourceVersion]
        .filter(Boolean).join(' · '), 'quiz-origin'));
    } else header.append(make('span', item.active ? 'No sorteio' : 'Fora do sorteio'));
    const options = make('ol');
    const letter = index => String.fromCharCode(65 + index);
    const labelled = item.options.every((value, i) => new RegExp('^' + letter(i) + '[.)]\\s+', 'i').test(value));
    item.options.forEach((value, index) => {
      const correct = index === item.correct;
      const row = make('li', '', correct ? 'quiz-correct' : '');
      row.append(make('strong', letter(index)), make('span', labelled ? value.replace(/^[a-z][.)]\s+/i, '') : value));
      if (correct) row.append(make('b', '✓ Correta'));
      options.append(row);
    });
    const feedback = make('div', '', 'quiz-comment');
    feedback.append(make('strong', 'Comentário'), make('p', item.comment ||
      (original ? 'Sem comentário no documento original.' : 'Sem comentário cadastrado.')));
    article.append(header, make('h4', item.question), options, feedback);
    return article;
  }

  function viewer(rows) {
    const view = make('section', '', 'quiz-viewer');
    const search = make('input');
    search.type = 'search';
    search.placeholder = 'Buscar por enunciado, alternativa ou comentário';
    search.setAttribute('aria-label', 'Buscar nas questões');
    const select = (label, values) => {
      const field = make('select');
      field.setAttribute('aria-label', label);
      for (const value of values) field.append(make('option', value));
      return field;
    };
    const titles = [...new Set(rows.map(q => q.sourceTitle).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'pt-BR'));
    const source = select('Documento de origem', ['Todos os documentos', ...titles]);
    const group = select('Público', ['Todos os públicos', 'Gerais', 'Somente efetivos']);
    const notes = select('Comentários', ['Todos os itens', 'Com comentário', 'Sem comentário']);
    const filters = make('div', '', 'quiz-filters');
    filters.append(search, source, group, notes);
    const nav = make('div', '', 'quiz-nav');
    const prev = button('Anterior'), next = button('Próxima');
    const position = make('span');
    position.setAttribute('aria-live', 'polite');
    nav.append(prev, position, next);
    const display = make('div');
    view.append(filters, nav, display);
    const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const entries = rows.map(q => ({q, text:fold([q.sourceTitle, q.question, ...q.options, q.comment].join(' '))}));
    let results, index;
    function show(i) {
      index = i;
      prev.disabled = !i;
      next.disabled = i + 1 >= results.length;
      position.textContent = results.length ? (i + 1) + ' de ' + results.length : '0 questões';
      display.replaceChildren(results.length ? card(results[i].q, true) : make('p', 'Nenhuma questão encontrada. Altere os filtros ou a busca.'));
    }
    function filter() {
      const term = fold(search.value.trim());
      results = entries.filter(({q, text}) => (!source.selectedIndex || q.sourceTitle === source.value)
        && (!group.selectedIndex || Boolean(q.restricted) === (group.selectedIndex === 2))
        && (!notes.selectedIndex || Boolean(q.comment) === (notes.selectedIndex === 1))
        && text.includes(term));
      show(0);
    }
    prev.onclick = () => show(index - 1);
    next.onclick = () => show(index + 1);
    search.oninput = source.onchange = group.onchange = notes.onchange = filter;
    filter();
    return view;
  }

  function render(bank) {
    revision = bank.revision;
    const source = make('section', '', 'quiz-source');
    const library = bank.library;
    source.append(make('h3', 'Questões da Gestão de Documentos'),
      make('p', library?.documents ? library.documents + ' documentos · ' + library.general + ' questões gerais · ' +
        library.restricted + ' somente para efetivos.' : 'As questões publicadas ainda não foram copiadas para o banco do Quiz.'));
    if (bank.documents?.length) source.append(viewer(bank.documents));
    else if (library?.documents && !bank.canSchedule) source.append(make('p', 'A consulta aos gabaritos dos documentos é exclusiva da administração.'));
    if (bank.canSchedule) {
      const sync = button('Atualizar questões de Gestão de Documentos');
      sync.disabled = Boolean(bank.slot);
      sync.onclick = () => execute('quiz.sync', {revision}, 'Questões publicadas copiadas para o banco do Quiz.');
      source.append(sync);
    }

    const schedule = make('section', '', 'quiz-release');
    schedule.append(make('h3', 'Liberação pelo administrador'));
    if (bank.slot) {
      const slot = bank.slot;
      schedule.append(make('p', 'Ativado para ' + slot.date.split('-').reverse().join('/') + ', das ' + slot.start +
        ' às ' + slot.end + ' (Brasília). O convite permanece disponível durante todo esse período.'));
      if (bank.canSchedule) {
        const stop = button('Desativar período');
        stop.onclick = () => execute('quiz.stop', {revision}, 'Quiz desativado.');
        schedule.append(stop);
      }
    } else {
      schedule.append(make('p', 'Quiz desativado. Importar o banco não exibe o banner.'));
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
        activate.disabled = !bank.items.some(item => item.active) && Boolean(library) &&
          library.general + library.restricted === 0;
        release.append(make('p', 'Horário de Brasília. O convite aparece durante o período. Depois de tocar em Vamos começar?, a pessoa tem 30 segundos para responder.'), activate);
        release.onsubmit = event => {
          event.preventDefault();
          if (start.value >= end.value) {
            notice.textContent = 'O fim deve ser posterior ao início no mesmo dia.';
            return;
          }
          void execute('quiz.schedule', {revision, date: date.value, start: start.value, end: end.value},
            'Período ativado. O banner fica disponível durante o intervalo escolhido.');
        };
        schedule.append(release);
      }
    }

    const bankPanel = make('section', '', 'quiz-bank');
    const form = make('form');
    const label = make('label', 'Importar arquivo JSON com enunciado, alternativas, índice da correta começando em zero e comentário opcional.');
    const model = make('a', 'Baixar modelo JSON');
    model.href = (import.meta.env?.BASE_URL ?? '/') + 'quiz-banco-proprio-modelo.json';
    model.download = 'quiz-banco-proprio-modelo.json';
    fileInput = make('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.required = true;
    fileInput.setAttribute('aria-label', 'Arquivo JSON do banco próprio');
    label.append(fileInput);
    const submit = button('Importar banco próprio', 'primary-button');
    submit.type = 'submit';
    form.append(label, submit);
    form.onsubmit = importBank;
    form.hidden = Boolean(bank.slot);
    const activeCount = bank.items.filter(item => item.active).length;
    bankPanel.append(make('h3', 'Banco próprio'), make('p', activeCount + ' perguntas disponíveis de ' + bank.items.length + '.'));
    bankPanel.append(model, form);
    for (const item of [...bank.items].reverse()) {
      const row = card(item, false);
      const toggle = button(item.active ? 'Retirar do sorteio' : 'Incluir no sorteio');
      toggle.disabled = Boolean(bank.slot);
      toggle.onclick = () => execute('quiz.toggle', {id:item.id, active:!item.active, revision},
        item.active ? 'Questão retirada do sorteio.' : 'Questão incluída no sorteio.');
      row.append(toggle);
      bankPanel.append(row);
    }

    panel.replaceChildren(notice, retry, source, schedule, bankPanel);
  }

  await reload();
}
