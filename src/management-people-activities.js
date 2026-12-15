export const peopleActivitiesHash = '#/management/area-gestao-de-pessoas/atividades';

export function mountPeopleActivityMenu(root, {
  evaluationHref = '', current, onRecords, onCards
}) {
  root.innerHTML = '<nav id="management-people-items" aria-label="Atividades de Gestão de Pessoas">' +
    (onCards ? '<button class="primary-button" type="button" data-community-card-open aria-haspopup="dialog">CARTÕES E HOMENAGENS</button>' : '') +
    (evaluationHref ? '<a class="secondary-button" data-people-evaluation>DESEMPENHO FUNCIONAL</a>' : '') +
    (onRecords ? '<button class="secondary-button" type="button" data-people-records>ATIVIDADES DA ÁREA</button>' : '') + '</nav>';
  const cards = root.querySelector('[data-community-card-open]');
  const records = root.querySelector('[data-people-records]');
  const evaluation = root.querySelector('[data-people-evaluation]');
  if (evaluation) evaluation.href = evaluationHref;
  const openRecords = () => { if (current()) onRecords(); };
  const openCards = () => { if (current()) onCards(); };
  cards?.addEventListener('click', openCards);
  records?.addEventListener('click', openRecords);
  return () => {
    cards?.removeEventListener('click', openCards);
    records?.removeEventListener('click', openRecords);
  };
}
