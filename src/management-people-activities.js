import {mountVaccinationEntry} from './vaccination-entry.js';

export const peopleActivitiesHash = '#/management/area-gestao-de-pessoas/atividades';

export function mountPeopleActivityMenu(root, {
  evaluationHref = '', expanded = false, current, onRecords, onManualOpen, onManualBack, manualOptions
}) {
  root.innerHTML = '<button class="primary-button" type="button" data-people-activities aria-controls="management-people-items" aria-expanded="false">NOVA ATIVIDADE</button>' +
    '<nav id="management-people-items" aria-label="Atividades de Gestão de Pessoas" hidden>' +
    (evaluationHref ? '<a class="secondary-button" data-people-evaluation>DESEMPENHO FUNCIONAL</a>' : '') +
    '<div data-people-manual></div>' +
    '<button class="secondary-button" type="button" data-people-records>ATIVIDADES DA ÁREA</button></nav>';
  const launcher = root.querySelector('[data-people-activities]');
  const items = root.querySelector('#management-people-items');
  const records = root.querySelector('[data-people-records]');
  const evaluation = root.querySelector('[data-people-evaluation]');
  if (evaluation) evaluation.href = evaluationHref;
  const setExpanded = open => {
    launcher.setAttribute('aria-expanded', String(open));
    items.hidden = !open;
  };
  const toggle = () => { if (current()) setExpanded(items.hidden); };
  const openRecords = () => { if (current()) onRecords(); };
  launcher.addEventListener('click', toggle);
  records.addEventListener('click', openRecords);
  setExpanded(expanded);
  const manual = mountVaccinationEntry(root, {
    ...manualOptions, manualOnly:true, launcherHost:root.querySelector('[data-people-manual]'),
    valid:current, onOpen:onManualOpen, onBack:onManualBack
  });
  const cleanup = () => {
    launcher.removeEventListener('click', toggle);
    records.removeEventListener('click', openRecords);
    manual();
  };
  cleanup.goBack = () => {
    if (!current()) return false;
    if (manual.goBack()) return true;
    if (items.hidden) return false;
    setExpanded(false);
    launcher.focus();
    return true;
  };
  return cleanup;
}
