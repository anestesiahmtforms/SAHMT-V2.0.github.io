import {mountParticipantGate} from './survey-participant-gate.js';
import {INSTITUTIONAL_SURVEYS_URL, notifySurveyHost} from './survey-session-bridge.js';
import './governance-palette.css';
import './survey-flow.css';

export function mountSurveyFlow(app, {title, questions, identify, privacy, draftId, onGroup, readResponse, submit, onComplete}) {
  const inApp = typeof onComplete === 'function';
  const embedded = !inApp && window.parent !== window;
  if (embedded) {
    document.documentElement.classList.add('survey-embedded');
    notifySurveyHost('intro');
  }
  app.classList.add('survey-app');
  app.innerHTML = `
    <section class="survey-banner" aria-labelledby="survey-title">
      <h1 id="survey-title">${title}</h1>
      <div id="participant-gate"></div>
      <div data-consent hidden>
        <label class="consent"><input type="checkbox" name="consent"> Li as informações e concordo em participar voluntariamente.</label>
        <button class="primary" type="button" data-start disabled>Iniciar Pesquisa</button>
      </div>
      ${embedded || inApp ? '' : `<footer class="survey-footer"><a href="${INSTITUTIONAL_SURVEYS_URL}">Voltar</a></footer>`}
    </section>
    <dialog class="survey-questions" aria-labelledby="questions-title">
      <form>
        <header><h2 id="questions-title" tabindex="-1">${title}</h2></header>
        <div class="survey-question-body">${questions}</div>
        <footer class="survey-footer">
          <p data-status role="status"></p>
          <div class="survey-actions">
            <button type="button" data-close>Voltar</button>
            <button type="submit" class="primary">Enviar resposta</button>
          </div>
        </footer>
      </form>
    </dialog>`;
  const gate = app.querySelector('#participant-gate');
  const consentPanel = app.querySelector('[data-consent]');
  const consent = app.querySelector('[name=consent]');
  const start = app.querySelector('[data-start]');
  const dialog = app.querySelector('dialog');
  const form = dialog.querySelector('form');
  const status = form.querySelector('[data-status]');
  const close = form.querySelector('[data-close]');
  const send = form.querySelector('[type=submit]');
  let pendingResponse, sending = false, completed = false;
  let draft;

  mountParticipantGate(gate, consentPanel, group => {
    onGroup?.(group, form);
    if (draft?.restore(form, group)) {
      consent.checked = true;
      start.disabled = false;
      start.textContent = 'Continuar pesquisa';
    }
    if (draft) {
      const save = () => {
        if (!sending && !completed) {
          const saved = draft.save(form, group);
          start.textContent = saved === true ? 'Continuar pesquisa' : 'Iniciar Pesquisa';
          if (saved === null) status.textContent = 'O navegador não conseguiu salvar o rascunho neste aparelho.';
        }
      };
      form.addEventListener('input', save);
      form.addEventListener('change', save);
    }
  }, {
    identify, privacy,
    onState(state) {
      if (!draftId || !/^[a-f0-9]{64}$/.test(state.draftScope)) return;
      draft = createSurveyDraft('sahmt:survey-draft:' + draftId + ':' + state.draftScope);
      if (state.alreadyResponded) draft.clear();
    }
  });

  consent.addEventListener('change', () => { start.disabled = !consent.checked; });
  start.addEventListener('click', () => {
    if (!consent.checked || completed) return;
    dialog.showModal();
    notifySurveyHost('questions');
    dialog.querySelector('h2').focus();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (draftId || sending) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (completed) return;
    notifySurveyHost('intro');
    start.focus();
  });
  form.addEventListener('invalid', () => {
    status.textContent = 'Responda a todas as perguntas antes de enviar.';
  }, true);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!consent.checked || sending || completed) return;
    if (!pendingResponse) {
      const blank = [...form.querySelectorAll('textarea[required]')].find(field => !field.value.trim());
      if (blank) {
        status.textContent = 'Preencha o campo em destaque antes de enviar.';
        blank.focus();
        return;
      }
      try {
        pendingResponse = readResponse(new FormData(form),form);
      } catch (error) {
        status.textContent = error.message;
        return;
      }
      form.querySelectorAll('input, select, textarea').forEach(field => { field.disabled = true; });
    }
    sending = send.disabled = close.disabled = true;
    status.textContent = 'Enviando…';
    try {
      const receipt = await submit(pendingResponse, AbortSignal.timeout(25000));
      if (receipt?.accepted !== true) throw Error('NOT_ACCEPTED');
      completed = true;
      draft?.clear();
      status.textContent = receipt.alreadyResponded ? 'Sua participação já estava registrada.' : 'Resposta recebida. Obrigado pela participação!';
      if (inApp) onComplete();
      else if (embedded) notifySurveyHost('complete');
      else window.location.replace(INSTITUTIONAL_SURVEYS_URL);
    } catch (error) {
      const rejected = error.message === 'NOT_ACCEPTED';
      status.textContent = rejected ? 'O envio não foi aceito. Volte às pesquisas e tente novamente.' : 'Ainda não foi possível confirmar o envio. Tente reenviar as mesmas respostas.';
      send.disabled = rejected;
      send.textContent = 'Tentar reenviar';
    } finally {
      close.disabled = false;
      sending = false;
    }
  });
}

function createSurveyDraft(key) {
  return {
    restore(form, group) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(key));
        if (saved?.group !== group || !saved.fields) return false;
        let restored = false;
        for (const field of form.querySelectorAll('input[type=radio][name], select[name], textarea[name]')) {
          const value = saved.fields[field.name];
          if (typeof value !== 'string') continue;
          if (field.type === 'radio') {
            if (field.value !== value) continue;
            field.checked = true;
          } else if (field.type === 'select-one') {
            if (![...field.options].some(option => option.value === value)) continue;
            field.value = value;
          } else {
            field.value = value.slice(0, field.maxLength);
          }
          restored = true;
        }
        return restored;
      } catch {
        return false;
      }
    },
    save(form, group) {
      try {
        const fields = Object.fromEntries([...new FormData(form)].filter(([,value]) => value !== ''));
        if (Object.keys(fields).length) {
          window.localStorage.setItem(key, JSON.stringify({group, fields}));
          return true;
        }
        window.localStorage.removeItem(key);
        return false;
      } catch {
        return null;
      }
    },
    clear() {
      try { window.localStorage.removeItem(key); } catch {}
    }
  };
}

export function surveyResponseId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join('');
}