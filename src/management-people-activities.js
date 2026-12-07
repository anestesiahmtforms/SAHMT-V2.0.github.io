import {mountVaccinationEntry} from './vaccination-entry.js';

export const peopleActivitiesHash = '#/management/area-gestao-de-pessoas/atividades';

export function mountPeopleActivityMenu(root, {
  evaluationHref = '', current, onRecords, onManualOpen, onManualBack, manualOptions
}) {
  root.innerHTML = '<nav id="management-people-items" aria-label="Atividades de Gestão de Pessoas">' +
    (evaluationHref ? '<a class="secondary-button" data-people-evaluation>DESEMPENHO FUNCIONAL</a>' : '') +
    '<div data-people-manual></div>' +
    '<button class="secondary-button" type="button" data-people-records>ATIVIDADES DA ÁREA</button></nav>';
  const records = root.querySelector('[data-people-records]');
  const evaluation = root.querySelector('[data-people-evaluation]');
  if (evaluation) evaluation.href = evaluationHref;
  const openRecords = () => { if (current()) onRecords(); };
  records.addEventListener('click', openRecords);
  const manual = mountVaccinationEntry(root, {
    ...manualOptions, manualOnly:true, launcherHost:root.querySelector('[data-people-manual]'),
    valid:current, onOpen:onManualOpen, onBack:onManualBack
  });
  const cleanup = () => {
    records.removeEventListener('click', openRecords);
    manual();
  };
  cleanup.goBack = () => current() && manual.goBack();
  return cleanup;
}
