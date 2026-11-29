import './anesthetic-porte-ui.css';

const currency = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});

function normalizeCode(value) {
  const code = String(value ?? '').trim();
  return /^[0-9.\s-]+$/.test(code) ? code.replace(/[.\s-]/g, '') : '';
}

export function mountAnestheticPorte(host, rows) {
  const document = host.ownerDocument;
  const index = new Map();
  for (const row of rows) {
    const code = normalizeCode(row.code);
    if (!code) throw Error('ANESTHETIC_PORTE_INVALID_CODE');
    if (!index.has(code)) index.set(code, []);
    index.get(code).push(row);
  }

  host.innerHTML = `<div data-porte-search>
    <form class="porte-toolbar" role="search">
      <label for="porte-procedure-code">DIGITE O CÓDIGO</label>
      <input id="porte-procedure-code" type="search" inputmode="numeric" autocomplete="off" maxlength="32">
      <button type="button" class="secondary-button" data-porte-file>Abrir tabela completa</button>
    </form>
    <div class="porte-results" data-porte-results aria-live="polite"></div>
  </div>
  <section data-porte-file-view hidden>
    <h3 tabindex="-1">Tabela completa</h3>
    <div class="porte-table-scroll" role="region" aria-label="Códigos, portes anestésicos e procedimentos" tabindex="0">
      <table class="porte-table" aria-label="Tabela completa de porte anestésico">
        <colgroup><col class="porte-table-code"><col class="porte-table-level"><col></colgroup>
        <thead><tr><th scope="col">Código</th><th scope="col">Porte</th><th scope="col">Nome do procedimento</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>`;

  const search = host.querySelector('[data-porte-search]');
  const fileView = host.querySelector('[data-porte-file-view]');
  const form = search.querySelector('form');
  const input = form.querySelector('input');
  const openFile = form.querySelector('[data-porte-file]');
  const results = search.querySelector('[data-porte-results]');
  let tableLoaded = false;

  function addText(parent, tag, content) {
    const element = document.createElement(tag);
    element.textContent = content;
    parent.append(element);
    return element;
  }

  function renderResults() {
    results.replaceChildren();
    if (!input.value.trim()) return;
    const code = normalizeCode(input.value);
    if (!code) {
      addText(results, 'p', 'Digite um código numérico.');
      return;
    }
    const matches = index.get(code);
    if (!matches) {
      const partial = [...index.keys()].some(value => value.startsWith(code));
      addText(results, 'p', partial ? 'Complete o código.' : 'Código não encontrado.');
      return;
    }
    for (const row of matches) {
      const result = addText(results, 'article', '');
      result.className = 'porte-result';
      const context = matches.length > 1 ? ' · Página ' + row.page + ' do PDF' : '';
      addText(result, 'p', 'Código ' + row.code + context).className = 'porte-code';
      addText(result, 'h3', row.procedure);
      const details = addText(result, 'dl', '');
      addText(details, 'dt', 'Porte anestésico');
      addText(details, 'dd', row.porte).className = 'porte-value';
      addText(details, 'dt', 'Valor pago');
      addText(details, 'dd', Number.isSafeInteger(row.paidCents) ? currency.format(row.paidCents / 100) : 'Valor não informado');
    }
  }

  function showFile() {
    if (!tableLoaded) {
      const tableRows = document.createDocumentFragment();
      for (const row of rows) {
        const item = document.createElement('tr');
        addText(item, 'td', row.code);
        addText(item, 'td', row.porte);
        addText(item, 'td', row.procedure);
        tableRows.append(item);
      }
      fileView.querySelector('tbody').append(tableRows);
      tableLoaded = true;
    }
    search.hidden = true;
    fileView.hidden = false;
    fileView.querySelector('h3').focus();
  }

  function goBack() {
    if (fileView.hidden) return false;
    fileView.hidden = true;
    search.hidden = false;
    openFile.focus();
    return true;
  }

  function submit(event) {
    event.preventDefault();
    renderResults();
  }

  form.addEventListener('submit', submit);
  input.addEventListener('input', renderResults);
  openFile.addEventListener('click', showFile);

  return Object.assign(() => {
    form.removeEventListener('submit', submit);
    input.removeEventListener('input', renderResults);
    openFile.removeEventListener('click', showFile);
  }, {goBack});
}
