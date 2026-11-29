import './frail-ui.css';

// Five FRAIL criteria. DOI 10.1007/s12603-012-0084-2.
const yesNo = [['Sim', 1], ['Não', 0]];
const criteria = [
  {
    id: 'fatigue', title: 'Fadiga',
    question: 'Com que frequência sentiu cansaço nas últimas 4 semanas?',
    options: [['Todo o tempo', 1], ['Na maior parte do tempo', 1], ['Em parte do tempo', 0], ['Por pouco tempo', 0], ['Nunca', 0]]
  },
  {
    id: 'resistance', title: 'Resistência',
    question: 'É difícil subir 10 degraus sem parar, sem apoio ou ajuda?',
    options: yesNo
  },
  {
    id: 'ambulation', title: 'Deambulação',
    question: 'É difícil andar cerca de 2 quarteirões sem apoio ou ajuda?',
    options: yesNo
  },
  {
    id: 'illnesses', title: 'Doenças',
    question: 'Quantos destes diagnósticos médicos tem?',
    options: [['0 a 4', 0], ['5 ou mais', 1]]
  },
  {
    id: 'weight', title: 'Perda de peso',
    question: 'Perdeu 5% ou mais do peso nos últimos 12 meses?',
    options: yesNo
  }
];

const conditions = 'Hipertensão, diabetes, câncer (exceto câncer de pele de menor gravidade), doença pulmonar crônica, infarto, insuficiência cardíaca congestiva, angina, asma, artrite, AVC e doença renal.';

export function mountFrailScale(host) {
  const rows = criteria.map(({id, title, question, options}) => `<tr>
    <th scope="row" id="frail-${id}"><strong>${title}</strong><span>${question}</span>
      ${id === 'illnesses' ? '<details><summary>Diagnósticos considerados</summary><p>' + conditions + '</p></details>' : ''}
    </th>
    <td>${id === 'fatigue' ? `<select name="${id}" aria-labelledby="frail-${id}">
      <option value="" disabled selected>Selecionar</option>
      ${options.map(([label, points]) => `<option value="${points}">${label}</option>`).join('')}
    </select>` : `<div class="frail-choices" role="group" aria-labelledby="frail-${id}">
      ${options.map(([label, points]) => `<label><input type="radio" name="${id}" value="${points}"><span>${label}</span></label>`).join('')}
    </div>`}</td>
  </tr>`).join('');

  host.innerHTML = `<form class="frail-scale">
    <table aria-label="Escala FRAIL">
      <thead><tr><th scope="col">Critério</th><th scope="col">Resposta</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="frail-result">
      <div><label for="frail-output">Resultado</label><output id="frail-output" aria-live="polite">—</output></div>
      <button type="reset" class="secondary-button">Limpar</button>
    </div>
  </form>`;

  const form = host.querySelector('form');
  const result = form.querySelector('output');
  const reset = form.querySelector('[type="reset"]');
  reset.disabled = true;

  form.addEventListener('change', () => {
    const answers = criteria.map(({id}) => form.elements.namedItem(id).value);
    reset.disabled = answers.every(answer => answer === '');
    if (answers.some(answer => answer === '')) return;
    const points = answers.reduce((sum, answer) => sum + Number(answer), 0);
    const label = points === 0 ? 'ROBUSTO' : points < 3 ? 'PRÉ-FRÁGIL' : 'FRÁGIL';
    result.dataset.score = String(points);
    result.textContent = label + ' · ' + points + '/5';
  });

  form.addEventListener('reset', () => {
    result.textContent = '—';
    delete result.dataset.score;
    reset.disabled = true;
  });
}
