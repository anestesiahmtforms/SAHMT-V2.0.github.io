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
  const cache = new Map();
  let selected = '', currentCode = '';

  async function execute(action, data, success) {
    if (busy || !isCurrent()) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    panel.inert = true;
    notice.textContent = 'Aguarde…';
    try {
      const bank = await request(action, data);
      if (!isCurrent()) return;
      if (action==='quiz.bank' && data.external) {
        cache.set(data.external,bank.questions);
        selected = data.external;
        render(lastBank);
        notice.textContent = '';
        return;
      }
      if (action==='quiz.import' && data.external) selected = '';
      render(bank);
      notice.textContent = success;
    } catch (error) {
      if (!isCurrent()) return;
      const messages = {
        QUIZ_SOURCE_CHANGED: 'O acervo foi alterado. Confira a publicação na Gestão de Documentos.',
        QUIZ_EMPTY: 'Não há questões liberadas na origem escolhida. Selecione outro banco ou libere questões.',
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
    if (file.size > 600000) {
      notice.textContent = 'O arquivo precisa ter até 600 KB. Divida o banco em arquivos menores.';
      return;
    }
    let data;
    try { data = JSON.parse(await file.text()); }
    catch {
      notice.textContent = 'O arquivo não contém JSON válido.';
      return;
    }
    if (Array.isArray(data?.questoes)) {
      if (!lastBank.canSchedule) {
        notice.textContent = 'Somente a administração pode importar bancos externos.';
        return;
      }
      await execute('quiz.import',{revision,external:data},'Banco externo importado. Revise e libere as questões antes do sorteio.');
      return;
    }
    if (file.size>180000 || !data || !Array.isArray(data.questions) || !data.questions.length || data.questions.length > 250) {
      notice.textContent = 'Use o formato externo com metadados e questoes ou o modelo próprio com até 250 perguntas e 180 KB.';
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
    if (item.references) {
      header.prepend(make('strong',item.code));
      article.append(make('small',item.sourceTitle),make('strong','Referências originais'),make('p',item.references));
      for (const note of item.notes) article.append(make('p',note,'quiz-note'));
      const toggle = button(item.active ? 'Retirar do sorteio' : 'Liberar questão para sorteio');
      toggle.disabled = Boolean(lastBank.slot);
      toggle.onclick = () => {
        if (!item.active && !doc.defaultView.confirm('Confirma a revisão científica e a autorização de reprodução desta questão?')) return;
        currentCode = item.code;
        execute('quiz.toggle',{revision,external:selected,id:item.id,active:!item.active,release:!item.active},
          item.active ? 'Questão retirada do sorteio.' : 'Questão liberada para sorteio.');
      };
      article.append(toggle);
    }
    return article;
  }

  function viewer(rows, external = false) {
    const view = make('section', '', 'quiz-viewer');
    const search = make('input');
    search.type = 'search';
    search.placeholder = 'Buscar nas questões';
    search.setAttribute('aria-label', 'Buscar nas questões');
    const select = (label, values) => {
      const field = make('select');
      field.setAttribute('aria-label', label);
      for (const value of values) field.append(make('option', value));
      return field;
    };
    const titles = [...new Set(rows.map(q => q.sourceTitle).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'pt-BR'));
    const source = select('Documento de origem', ['Todos os documentos', ...titles]);
    const group = external ? select('Situação',['Todas as questões','No sorteio','Fora do sorteio']) :
      select('Público', ['Todos os públicos', 'Gerais', 'Somente efetivos']);
    const notes = select('Comentários', ['Com ou sem comentário', 'Com comentário', 'Sem comentário']);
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
    const entries = rows.map(q => ({q, text:fold([q.code,q.sourceTitle,q.question,...q.options,q.comment,q.references].join(' '))}));
    let results, index;
    function show(i) {
      index = i;
      prev.disabled = !i;
      next.disabled = i + 1 >= results.length;
      position.textContent = results.length ? (i + 1) + ' de ' + results.length : '0 questões';
      display.replaceChildren(results.length ? card(results[i].q, !external) : make('p', 'Nenhuma questão encontrada. Altere os filtros ou a busca.'));
    }
    function filter() {
      const term = fold(search.value.trim());
      results = entries.filter(({q, text}) => (!source.selectedIndex || q.sourceTitle === source.value)
        && (!group.selectedIndex || (external ? q.active === (group.selectedIndex === 1) : Boolean(q.restricted) === (group.selectedIndex === 2)))
        && (!notes.selectedIndex || Boolean(q.comment) === (notes.selectedIndex === 1))
        && text.includes(term));
      show(0);
    }
    prev.onclick = () => show(index - 1);
    next.onclick = () => show(index + 1);
    search.oninput = source.onchange = group.onchange = notes.onchange = filter;
    filter();
    if (external && currentCode) {
      show(Math.max(0,results.findIndex(r=>r.q.code===currentCode)));
      currentCode = '';
    }
    return view;
  }

  let lastBank;
  function render(bank) {
    lastBank = bank;
    retry.hidden = true;
    revision = bank.revision;
    const batches = bank.external ?? [];
    const current = batches.find(b=>b.id===selected && b.entries && cache.has(b.id));
    if (!current) selected = '';
    const cards = make('div','','quiz-banks');
    const internal = make('section','','quiz-bank-card');
    const external = make('section','','quiz-bank-card quiz-external');
    const library = bank.library;
    internal.append(make('h3','Gestão de Documentos'),
      make('p',((library?.general??0)+(library?.restricted??0))+' questões · '+(library?.documents??0)+' documentos'));
    if (bank.documents?.length) {
      const choose = button(current ? 'Ver questões' : 'Em consulta');
      choose.disabled = !current;
      choose.onclick = ()=>{selected='';render(bank);};
      internal.append(choose);
    }
    external.append(make('h3','Banco externo'));
    if (!batches.length) external.append(make('p','Nenhum arquivo externo importado.'));
    for (const b of batches) {
      external.append(make('strong',b.title),make('p',b.active+' de '+b.count+' questões liberadas'));
      if (!bank.canSchedule) continue;
      const choose = button(selected===b.id ? 'Em consulta' : 'Consultar banco externo');
      choose.disabled = selected===b.id;
      choose.onclick = ()=>{
        if (cache.has(b.id)) {selected=b.id;render(bank);}
        else execute('quiz.bank',{revision,external:b.id},'');
      };
      external.append(choose);
    }
    cards.append(internal,external);
    const source = make('section', '', 'quiz-source');
    source.append(make('h3', 'Questões da Gestão de Documentos'),
      make('p', library?.documents ? library.documents + ' documentos · ' + library.general + ' questões gerais · ' +
        library.restricted + ' somente para efetivos.' : 'As questões publicadas ainda não foram copiadas para o banco do Quiz.'));
    if (current) {
      source.replaceChildren(make('h3',current.title),
        make('p','Comentários e referências históricos. Confira o texto, a validade científica e a permissão de reprodução ao revisar o banco.'),
        viewer(cache.get(current.id).map((q,i)=>({...q,...current.entries[i]})),true));
    } else if (bank.documents?.length) source.append(viewer(bank.documents));
    else if (library?.documents && !bank.canSchedule) source.append(make('p', 'A consulta aos gabaritos dos documentos é exclusiva da administração.'));
    if (bank.canSchedule && !current) {
      const sync = button('Atualizar questões de Gestão de Documentos');
      sync.disabled = Boolean(bank.slot);
      sync.onclick = () => execute('quiz.sync', {revision}, 'Questões publicadas copiadas para o banco do Quiz.');
      source.append(sync);
    }

    const schedule = make('section', '', 'quiz-release');
    const origins = {documents:'Gestão de Documentos', external:'Banco externo', both:'Ambos os bancos'};
    schedule.append(make('h3', 'Liberação pelo administrador'));
    if (bank.slot) {
      const slot = bank.slot;
      schedule.append(make('strong', 'Sorteio · ' + origins[slot.source ?? 'both']));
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
        const previous = panel.querySelector('.quiz-release form');
        if (previous) {
          const fields = previous.querySelectorAll('input[type=date],input[type=time]');
          [date,start,end].forEach((input,i)=>{ input.value = fields[i].value; });
        }
        const counts = {
          documents:(library?.general ?? 0) + (library?.restricted ?? 0),
          external:batches.reduce((sum,b)=>sum+b.active,0)
        };
        const own = bank.items.filter(q=>q.active).length;
        counts.both = bank.activeCount ?? counts.documents + counts.external + own;
        const options = make('fieldset','','quiz-sources');
        options.append(make('legend','Origem das questões'));
        const preferred = previous?.querySelector('input[name=source]:checked')?.value;
        for (const [key,name] of Object.entries(origins)) {
          const label = make('label');
          const input = make('input');
          input.type = 'radio';
          input.name = 'source';
          input.value = key;
          input.required = true;
          input.disabled = counts[key] === 0;
          input.checked = key === (counts[preferred] ? preferred : 'both') && !input.disabled;
          input.setAttribute('aria-label',name);
          label.append(input,make('span',name),make('strong',String(counts[key])));
          options.append(label);
        }
        release.append(options);
        if (own) release.append(make('p','A opção “Ambos os bancos” inclui também as questões próprias ativas.'));
        if (library?.restricted) release.append(make('p',library.restricted+' questões da Gestão de Documentos são exclusivas dos efetivos.'));
        const activate = button('Ativar neste período', 'primary-button');
        activate.type = 'submit';
        activate.disabled = counts.both === 0;
        release.append(make('p', 'Horário de Brasília. O convite aparece durante o período. Depois de tocar em Vamos começar?, a pessoa tem 30 segundos para responder.'), activate);
        release.onsubmit = event => {
          event.preventDefault();
          if (start.value >= end.value) {
            notice.textContent = 'O fim deve ser posterior ao início no mesmo dia.';
            return;
          }
          const source = options.querySelector('input:checked')?.value;
          if (!counts[source]) return;
          void execute('quiz.schedule', {revision, date: date.value, start: start.value, end: end.value, source},
            'Período ativado. O banner fica disponível durante o intervalo escolhido.');
        };
        schedule.append(release);
      }
    }

    const bankPanel = make('section', '', 'quiz-bank');
    const form = make('form');
    const label = make('label', 'Arquivo JSON. O modelo próprio entra no sorteio. Bancos externos com metadados e questoes entram desativados para revisão.');
    const model = make('a', 'Baixar modelo JSON');
    model.href = (import.meta.env?.BASE_URL ?? '/') + 'quiz-banco-proprio-modelo.json';
    model.download = 'quiz-banco-proprio-modelo.json';
    fileInput = make('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.required = true;
    fileInput.setAttribute('aria-label', 'Arquivo JSON do banco próprio');
    label.append(fileInput);
    const submit = button('Importar arquivo JSON', 'primary-button');
    submit.type = 'submit';
    form.append(label, submit);
    form.onsubmit = importBank;
    form.hidden = Boolean(bank.slot);
    const activeCount = bank.items.filter(item => item.active).length;
    bankPanel.append(make('h3', 'Importar questões'), make('p', 'Modelo próprio até 180 KB ou banco externo até 600 KB. Máximo de 250 questões por arquivo.'));
    if (bank.items.length) bankPanel.append(make('p',activeCount+' de '+bank.items.length+' questões próprias disponíveis.'));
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

    panel.replaceChildren(notice, retry, cards, source, schedule, bankPanel);
  }

  await reload();
}
