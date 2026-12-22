let fieldId = 0;
const pickers = new WeakMap();

const calendar = new Intl.DateTimeFormat('en', {year: 'numeric', timeZone: 'America/Sao_Paulo'});
export const currentSahmtYear = (now = new Date()) => Number(calendar.format(now));

export function yearNotice(year, currentYear = currentSahmtYear()) {
  const reference = 'Ano atual ' + currentYear;
  if (year === null) return reference;
  if (year === currentYear) return '';
  return (year < currentYear ? 'Data passada' : 'Data futura') + ' · ' + reference;
}

function adjacentYear(field, direction, currentYear) {
  if (field.matches(':disabled') || field.readOnly) return null;
  if (field.options) {
    // Algumas telas listam os anos do mais recente para o mais antigo, com lacunas.
    const current = Number(field.value);
    let next = null;
    for (const option of field.options) {
      if (option.matches(':disabled') || !/^\d{4}$/.test(option.value)) continue;
      const year = Number(option.value);
      if (direction * (year - current) > 0 && (next === null || direction * (year - next) < 0)) next = year;
    }
    return next;
  }
  const min = Number(field.min || 1000);
  const max = Number(field.max || 9999);
  const current = field.valueAsNumber;
  const base = Number.isFinite(current) ? Math.trunc(current) : currentYear;
  const next = Math.min(max, Math.max(min, base + direction));
  return next === current || direction * (next - current) < 0 ? null : next;
}

// Mantém o campo original, o rótulo e as regras da tela. Chame novamente após
// mudar o valor ou o bloqueio por código, sem disparar outra consulta.
export function attachYearPicker(field, {currentYear = currentSahmtYear(), startCurrent = false} = {}) {
  if (!field) return;
  if (pickers.has(field)) return pickers.get(field)();
  const doc = field.ownerDocument;
  const label = field.closest('label');
  if (startCurrent && !field.readOnly && !field.matches(':disabled')) {
    const allowed = field.options
      ? Array.from(field.options).some(option => !option.matches(':disabled') && Number(option.value) === currentYear)
      : currentYear >= Number(field.min || 1000) && currentYear <= Number(field.max || 9999);
    if (allowed) field.value = String(currentYear);
  }
  const box = doc.createElement('div');
  box.className = 'sahmt-year-field ' + label.className;
  const row = doc.createElement('div');
  row.className = 'sahmt-year';
  if (!field.id) field.id = 'sahmt-year-' + (++fieldId);
  label.htmlFor = field.id;
  label.removeAttribute('class');
  label.replaceWith(box);
  const notice = doc.createElement('div');
  notice.id = field.id + '-notice';
  notice.className = 'sahmt-year-notice';
  notice.setAttribute('aria-live', 'polite');
  notice.setAttribute('aria-atomic', 'true');
  field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), notice.id].filter(Boolean).join(' '));
  box.append(label, notice, row);

  function arrow(direction, name, symbol) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-controls', field.id);
    button.textContent = symbol;
    button.addEventListener('click', () => {
      const year = adjacentYear(field, direction, currentYear);
      if (year === null) return;
      field.value = String(year);
      field.dispatchEvent(new Event('input', {bubbles: true}));
      field.dispatchEvent(new Event('change', {bubbles: true}));
    });
    return button;
  }
  const previous = !field.readOnly && arrow(-1, 'Ano anterior', '‹');
  const next = !field.readOnly && arrow(1, 'Ano seguinte', '›');
  if (field.readOnly) row.append(field);
  else row.append(previous, field, next);

  function sync() {
    const year = /^\d{4}$/.test(field.value) ? Number(field.value) : null;
    const otherYear = year !== null && year !== currentYear;
    box.classList.toggle('sahmt-year-alert', otherYear);
    const message = yearNotice(year, currentYear);
    if (notice.textContent !== message) notice.textContent = message;
    if (previous) previous.disabled = adjacentYear(field, -1, currentYear) === null;
    if (next) next.disabled = adjacentYear(field, 1, currentYear) === null;
  }
  field.addEventListener('input', sync);
  // A mudança de exercício pode ser recusada se houver um rascunho aberto.
  field.addEventListener('change', () => queueMicrotask(sync));
  pickers.set(field, sync);
  sync();
}
