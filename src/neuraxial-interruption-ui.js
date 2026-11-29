const normalizeName = name => name
  .normalize('NFD')
  .replace(/[®™]|\p{Diacritic}/gu, '')
  .trim()
  .toLocaleLowerCase('pt-BR');

export function mountNeuraxialInterruption(host, medications) {
  host.innerHTML = `<form class="neuraxial-search" role="search">
    <label for="neuraxial-medication">Medicação</label>
    <div class="neuraxial-search__query">
      <input type="search" id="neuraxial-medication" placeholder="Princípio ativo ou nome comercial" autocomplete="off" maxlength="100">
      <button type="submit" class="secondary-button">Buscar</button>
    </div>
  </form>
  <p class="neuraxial-scope">Consulta de referência para a punção. Confirme a dose, a indicação, a função renal, o uso de outros antitrombóticos e o protocolo institucional.</p>
  <section class="neuraxial-result" aria-labelledby="neuraxial-result-title">
    <h3 id="neuraxial-result-title">Tempo de suspensão para bloqueio de neuroeixo</h3>
    <div data-neuraxial-result aria-live="polite"></div>
  </section>`;

  const form = host.querySelector('form');
  const input = form.querySelector('input');
  const result = host.querySelector('[data-neuraxial-result]');
  const labels = medications.map(medication => ({
    medication,
    names: [medication.name, ...medication.aliases, ...medication.presentations.map(([name]) => name)].map(normalizeName)
  }));
  const document = host.ownerDocument;

  function appendText(parent, tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    parent.append(element);
    return element;
  }

  function showMedication(medication, query = '') {
    result.replaceChildren();
    appendText(result, 'h4', medication.name);
    const intervals = document.createElement('dl');
    const references = new Set(medication.scenarios.map(scenario => scenario.reference));
    for (const scenario of medication.scenarios) {
      const condition = appendText(intervals, 'dt', scenario.condition);
      if (references.size > 1) appendText(condition, 'small', scenario.reference.title);
      appendText(intervals, 'dd', scenario.interval);
    }
    result.append(intervals);
    if (medication.note) appendText(result, 'p', medication.note);
    const sources = document.createElement('ul');
    for (const reference of references) {
      const entry = document.createElement('li');
      const source = appendText(entry, 'a', reference.title);
      source.href = reference.url;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      sources.append(entry);
    }
    result.append(sources);

    const presentations = document.createElement('details');
    presentations.className = 'neuraxial-presentations';
    appendText(presentations, 'summary', 'Apresentações no Brasil');
    const productList = document.createElement('dl');
    const selectedProduct = medication.presentations.find(([name]) => normalizeName(name) === query);
    const products = selectedProduct
      ? [selectedProduct, ...medication.presentations.filter(product => product !== selectedProduct)]
      : medication.presentations;
    for (const [name, forms] of products) {
      const title = appendText(productList, 'dt', name);
      if (normalizeName(name) === query) title.dataset.matchedProduct = '';
      appendText(productList, 'dd', forms.join(' · '));
    }
    if (products.length) presentations.append(productList);
    else appendText(presentations, 'p', 'Nenhuma apresentação localizada na lista consultada.');
    const registry = appendText(presentations, 'a', 'CMED e registros ativos da Anvisa · nov. 2026');
    registry.href = 'https://www.gov.br/anvisa/pt-br/assuntos/medicamentos/cmed/precos';
    registry.target = '_blank';
    registry.rel = 'noopener noreferrer';
    result.append(presentations);
  }

  function search() {
    result.replaceChildren();
    const query = normalizeName(input.value);
    if (!query) return;
    const matches = labels.filter(entry => entry.names.some(name => name === query));
    if (matches.length === 1) {
      showMedication(matches[0].medication, query);
      return;
    }
    const suggestions = matches.length ? matches : labels.filter(entry => entry.names.some(name => name.startsWith(query)));
    if (!suggestions.length) {
      appendText(result, 'p', 'Medicação sem referência nesta base.');
      return;
    }
    appendText(result, 'p', 'Selecione o princípio ativo.');
    for (const {medication} of suggestions.slice(0, 10)) {
      const option = appendText(result, 'button', medication.name);
      option.type = 'button';
      option.className = 'secondary-button';
      option.onclick = () => {
        input.value = medication.name;
        showMedication(medication);
        input.focus();
      };
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    search();
  };
  input.oninput = search;
}
