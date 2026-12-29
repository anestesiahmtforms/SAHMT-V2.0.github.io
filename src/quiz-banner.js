// One availability check per signed-in visit. No polling, local answers or timers at rest.
export function createQuizBanner(send, {now = () => performance.now()} = {}) {
  let owner, view, model, pending, controller, nextCheck = 0;
  const quietPeriod = 2 * 60 * 60 * 1000;
  function hide() {
    if (!view) return;
    clearTimeout(view.timer);
    view.dialog.close();
    view.dialog.remove();
    view = null;
  }
  function reset() {
    hide();
    controller?.abort();
    controller = owner = model = pending = null;
    nextCheck = 0;
  }
  function refresh(action, input = {}) {
    if (pending || !view?.current()) return;
    const request = new AbortController();
    controller = request;
    pending = action;
    paint();
    void send(action, input, owner, {signal: request.signal}).then(data => {
      if (controller !== request) return;
      if (action === 'quiz.offer') {
        // An explicit re-entry can reach a newly scheduled start, without a timer.
        const delay = Number.isFinite(data.checkAfterMs) && data.checkAfterMs > 0 ? data.checkAfterMs : quietPeriod;
        nextCheck = now() + Math.min(delay, quietPeriod);
      }
      model = action === 'quiz.answer' && data.state === 'empty' ? {state:'waiting', attempt:input.attempt, remainingMs:0} :
        data.state === 'waiting' ? {...data, attempt:input.attempt} :
        action === 'quiz.start' && data.state === 'done' ? {state:'late'} :
        data.state === 'question' ? {...data, until: now() + data.remainingMs} :
        data.state === 'available' ? {...data, until: now() + data.availableMs} : data;
    }).catch(error => {
      if (controller !== request) return;
      if (action === 'quiz.offer' || error.code === 'FI_FORBIDDEN') { model = {state: 'empty'}; nextCheck = now() + quietPeriod; }
      else model = {state: 'retry', action, input};
    }).finally(() => {
      if (controller !== request) return;
      pending = null;
      if (model?.state === 'empty' && action !== 'quiz.offer') model = {state: 'closed'};
      paint();
      if(action==='quiz.answer'&&view?.current()&&view.dialog.open&&['correct','incorrect'].includes(model?.state)){
        const win=view.doc.defaultView;
        win?.dispatchEvent(new win.CustomEvent('sahmt-answer-feedback',{detail:{correct:model.state==='correct'}}));
      }
    });
  }

  function paint() {
    if (!view?.current()) return;
    const {dialog, doc} = view;
    const el = (tag, text, cls = '') => {
      const node = doc.createElement(tag);
      node.className = cls;
      node.textContent = text;
      return node;
    };
    const button = (name, onClick, cls = 'secondary-button') => {
      const node = el('button', name, cls);
      node.type = 'button';
      if(name==='Vamos começar?'&&model.state==='available'&&!model.unscored)node.dataset.anePending='Quiz de Conhecimentos';
      node.onclick = onClick;
      return node;
    };
    clearTimeout(view.timer);
    if (pending === 'quiz.offer') return;
    if (!model || ['done', 'empty', 'dismissed', 'later'].includes(model.state)) return hide();
    const dismiss = () => {
      if (!pending) model = model?.state === 'available' ? {...model, state: 'later'} : {state: 'dismissed'};
      hide();
    };
    const head = el('div', 'EDUCAÇÃO CONTINUADA', 'quiz-kicker');
    const title = el('h2', 'Quiz de Conhecimentos');
    title.id = 'quiz-banner-title';
    dialog.replaceChildren(head, title);
    dialog.oncancel = event => {event.preventDefault(); dismiss();};
    if (pending) {
      dialog.append(el('p', pending === 'quiz.feedback' ? 'Consultando o gabarito…' :
        pending === 'quiz.answer' ? 'Conferindo sua resposta…' : 'Sorteando a questão…'));
    } else if (model.state === 'waiting') {
      dialog.append(el('p','Aguardando o encerramento do tempo…'));
      view.timer = setTimeout(()=>refresh('quiz.feedback',{attempt:model.attempt}),model.remainingMs+40);
    } else if (model.state === 'available') {
      const remaining = model.until - now();
      if (!Number.isFinite(remaining) || remaining <= 0) return hide();
      view.timer = setTimeout(() => {model = {state: 'empty'}; hide();}, remaining);
      dialog.append(el('p', model.unscored?'Responda ao quiz e confira a explicação. Participação sem pontuação.':'Responda ao quiz, acerte a pergunta e ganhe pontos na sua Avaliação de Desempenho!'),
        button('Vamos começar?', () => {
          if (now() < model.until) refresh('quiz.start', {slot: model.slot});
          else hide();
        }, 'primary-button'));
    } else if (model.state === 'question') {
      const attempt = model;
      const countdown = el('span', '', 'quiz-time');
      countdown.setAttribute('role', 'timer');
      head.append(countdown);
      dialog.append(el('p', attempt.points===0?'Você tem 30 segundos para responder. Participação sem pontuação.':'Você tem 30 segundos para responder. Acerto no prazo vale ' + attempt.points +
        (attempt.points === 1 ? ' ponto.' : ' pontos.')));
      const options = el('div', '', 'quiz-options');
      attempt.options.forEach((option, i) => {
        const select = button(String.fromCharCode(65 + i) + ' · ' + option, () => {
          if (model !== attempt || pending || now() >= attempt.until) return;
          refresh('quiz.answer', {attempt: attempt.attempt, choice: i});
        });
        options.append(select);
      });
      dialog.append(el('h3', attempt.question), options);
      const tick = () => {
        if (model !== attempt || pending || !view?.current()) return;
        const left = attempt.until - now();
        if (left <= 0) {
          refresh('quiz.feedback',{attempt:attempt.attempt});
          return;
        }
        countdown.textContent = Math.ceil(left / 1000) + ' s';
        view.timer = setTimeout(tick, Math.min(250, left));
      };
      tick();
      if (model !== attempt) return;
    } else if (model.state === 'retry') {
      dialog.append(el('p', 'A conexão foi interrompida. A tentativa mantém o prazo original.'),
        button('Tentar novamente', () => refresh(model.action, model.input)), button('Fechar', dismiss));
    } else {
      const result = model.state === 'late' ? 'O período continua aberto, mas não restam 30 segundos para iniciar e responder a uma nova questão.' :
        model.state === 'closed' ? 'Este período do Quiz já foi encerrado.' :
        model.state === 'correct' && model.points===0 ? 'Acertou! Participação sem pontuação.' : model.state === 'correct' ? 'Acertou! +' + model.points +
        (model.points === 1 ? ' ponto' : ' pontos') + ' em Funcional › Desempenho em Atividades.' :
        model.state === 'incorrect' ? 'Resposta incorreta. Sem desconto de pontos.' : 'Tempo esgotado. Sem desconto de pontos.';
      dialog.append(el('p', result));
      if (model.feedback?.answer) {
        const f = model.feedback;
        dialog.append(el('strong', 'Gabarito · ' + String.fromCharCode(65+f.choice) + ' · ' + f.answer,'quiz-key'));
        if (f.originalLetter) dialog.append(el('small','Na prova original, a resposta era a alternativa ' + f.originalLetter + '.'));
      }
      if (model.feedback?.comment) {
        dialog.append(el('p', 'Comentário: ' + model.feedback.comment));
        const source = [model.feedback.sourceTitle, model.feedback.sourceSection,
          model.feedback.sourceVersion ? 'versão ' + model.feedback.sourceVersion : ''].filter(Boolean).join(' · ');
        if (source) dialog.append(el('small', 'Fonte: ' + source));
        if (model.feedback.references) dialog.append(el('small','Referências originais: ' + model.feedback.references));
      }
      dialog.append(button('Fechar', dismiss, 'primary-button'));
    }
    const color=model?.state==='available'?'red':['question','waiting','retry'].includes(model?.state)?'yellow':
      ['correct','incorrect','timeout','expired'].includes(model?.state)?'green':null;
    if(color){
      title.setAttribute('data-scored-card','');
      title.setAttribute('data-progress-color',color);
    }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function show(root, uid, current, reopening = false) {
    if (uid !== owner) reset();
    else hide();
    if (reopening && !pending) {
      if (model?.state === 'later' && model.until > now()) model = {...model, state: 'available'};
      if (['available','later'].includes(model?.state) && model.until <= now()) model = {state: 'empty'};
      if (['empty','done','dismissed'].includes(model?.state) && now() >= nextCheck) model = null;
    }
    owner = uid;
    const doc = root.ownerDocument;
    const dialog = doc.createElement('dialog');
    dialog.className = 'quiz-banner';
    dialog.setAttribute('aria-labelledby', 'quiz-banner-title');
    root.append(dialog);
    view = {dialog, doc, current: () => root.isConnected && current() && owner === uid};
    if (!model && !pending) refresh('quiz.offer');
    else if (pending !== 'quiz.offer') paint();
  }
  return {show, hide, reset};
}
