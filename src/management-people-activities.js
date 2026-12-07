export const peopleActivitiesHash = '#/management/area-gestao-de-pessoas/atividades';

export function mountPeopleActivityMenu(root, {
  evaluationHref = '', current, onRecords
}) {
  root.innerHTML = '<nav id="management-people-items" aria-label="Atividades de Gestão de Pessoas">' +
    (evaluationHref ? '<a class="secondary-button" data-people-evaluation>DESEMPENHO FUNCIONAL</a>' : '') +
    '<button class="secondary-button" type="button" data-people-records>ATIVIDADES DA ÁREA</button></nav>';
  const records = root.querySelector('[data-people-records]');
  const evaluation = root.querySelector('[data-people-evaluation]');
  if (evaluation) evaluation.href = evaluationHref;
  const openRecords = () => { if (current()) onRecords(); };
  records.addEventListener('click', openRecords);
  return () => records.removeEventListener('click', openRecords);
}
