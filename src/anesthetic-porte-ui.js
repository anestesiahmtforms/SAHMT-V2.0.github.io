import './anesthetic-porte-ui.css';

const currency = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});

function normalizeCode(value) {
  const code = String(value ?? '');
  return /^[0-9.\s-]+$/.test(code) ? code.replace(/[.\s-]/g, '') : '';
}

export function mountAnestheticPorte(host, rows) {
  const document = host.ownerDocument;
  host.innerHTML = `<form class="porte-toolbar" role="search">
    <label for="porte-procedure-code">DIGITE O CÓDIGO</label>
    <input id="porte-procedure-code" type="search" inputmode="numeric" autocomplete="off" maxlength="32" aria-controls="porte-catalog">
  </form>
  <div class="porte-status" data-porte-status aria-live="polite"></div>
  <div class="porte-table-scroll" role="region" aria-label="Códigos, portes anestésicos e procedimentos" tabindex="0">
    <table id="porte-catalog" class="porte-table" aria-label="Tabela completa de porte anestésico">
      <colgroup><col class="porte-table-code"><col class="porte-table-level"><col></colgroup>
      <thead><tr><th scope="col">Código</th><th scope="col">Porte</th><th scope="col">Nome do procedimento</th></tr></thead>
      <tbody></tbody>
    </table>
  </div>`;

  const form = host.querySelector('form');
  const input = form.querySelector('input');
  const status = host.querySelector('[data-porte-status]');
  const scroll = host.querySelector('.porte-table-scroll');
  const tableBody = scroll.querySelector('tbody');
  const entries = rows.map(row => {
    const element = document.createElement('tr');
    for (const value of [row.code, row.porte, row.procedure]) {
      element.insertCell().textContent = value;
    }
    return {element, code: normalizeCode(row.code), row};
  });

  function update() {
    const query = input.value.trim();
    const prefix = normalizeCode(query);
    const visible = query ? entries.filter(entry => prefix && entry.code.startsWith(prefix)) : entries;
    const exact = prefix ? visible.filter(entry => entry.code === prefix) : [];
    tableBody.replaceChildren(...visible.map(entry => entry.element));
    tableBody.toggleAttribute('data-porte-match', exact.length > 0);
    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
    status.replaceChildren();

    if (!query) return;
    if (!prefix || !visible.length) {
      status.textContent = prefix ? 'Código não encontrado.' : 'Digite um código numérico.';
      return;
    }
    if (!exact.length) {
      status.textContent = visible.length === 1 ? '1 registro encontrado' : visible.length + ' registros encontrados';
      return;
    }
    for (const {row} of exact) {
      const amount = Number.isSafeInteger(row.paidCents) ? currency.format(row.paidCents / 100) : 'Valor não informado';
      const line = document.createElement('p');
      const value = document.createElement('strong');
      value.textContent = amount;
      const source = exact.length > 1 ? ' · Página ' + row.page + ' do PDF' : '';
      line.append('Valor pago ', value, source);
      status.append(line);
    }
  }

  function submit(event) {
    event.preventDefault();
    update();
  }

  update();
  form.addEventListener('submit', submit);
  input.addEventListener('input', update);

  return () => {
    form.removeEventListener('submit', submit);
    input.removeEventListener('input', update);
  };
}
